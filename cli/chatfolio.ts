import { lstat, mkdir, readdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { listHistory, type HistoryItem } from '../vscode-chat-html/src/history.ts';
import { exportHtml } from '../vscode-chat-html/src/render.ts';

const help = `Chatfolio CLI — local Copilot chat export

  chatfolio list [--workspace PATH] [--user-data PATH] [--json]
  chatfolio export --session [cli:|vscode:]ID [--session ID ...] --out DIR
                   [--workspace PATH] [--user-data PATH] [--include-tools] [--json]
  chatfolio export --file PATH --out FILE.html [--include-tools] [--json]

Session exports use <source>-<id>.html in DIR. No files are overwritten.
Tool payloads are omitted by default; chat text and images are not redacted.
--workspace filters VS Code sessions only; Copilot CLI history stays global.
`;

class UsageError extends Error {}

function defaultUserData(home: string): string {
    if (process.platform === 'win32') return join(process.env.APPDATA || join(home, 'AppData', 'Roaming'), 'Code', 'User');
    if (process.platform === 'darwin') return join(home, 'Library', 'Application Support', 'Code', 'User');
    return join(process.env.XDG_CONFIG_HOME || join(home, '.config'), 'Code', 'User');
}

async function childDirectories(path: string) {
    try { return (await readdir(path, { withFileTypes: true })).filter(entry => entry.isDirectory()); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []; throw error; }
}

function local(path: string) { return { scheme: 'file', fsPath: path }; }

async function discover(userData: string, home: string, workspace?: string): Promise<HistoryItem[]> {
    const globalStorageUri = local(join(userData, 'globalStorage', 'chatfolio'));
    const storage = join(userData, 'workspaceStorage');
    const rows = new Map<string, HistoryItem>();
    const add = (items: HistoryItem[]) => {
        for (const item of items) {
            const key = `${item.kind}:${item.id.toLowerCase()}`;
            if (!rows.has(key) || rows.get(key)!.modified < item.modified) rows.set(key, item);
        }
    };
    const globals = await listHistory({ globalStorageUri }, [], home);
    add(workspace ? globals.filter(row => row.kind === 'cli') : globals);
    for (const dir of await childDirectories(storage)) {
        const path = join(storage, dir.name);
        if (workspace) {
            try {
                const meta = JSON.parse(await readFile(join(path, 'workspace.json'), 'utf8')) as { folder?: string; workspace?: string };
                const uri = meta.folder || meta.workspace;
                if (!uri?.startsWith('file:')) continue;
                const key = (p: string) => process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p);
                if (key(fileURLToPath(uri)) !== key(workspace)) continue;
            } catch (error) {
                const code = (error as NodeJS.ErrnoException).code;
                if (!(error instanceof SyntaxError || error instanceof TypeError || code === 'ENOENT')) throw error;
                continue;
            }
        }
        add(await listHistory({ storageUri: local(join(path, 'chatfolio')), globalStorageUri }, [], home, { workspaceOnly: true }));
    }
    return [...rows.values()].sort((a, b) => b.modified - a.modified || a.id.localeCompare(b.id) || a.kind.localeCompare(b.kind));
}

async function ensureAbsent(path: string) {
    try { await lstat(path); } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error; }
    throw new Error(`Destination already exists: ${path}`);
}

async function main() {
    const [command, ...args] = process.argv.slice(2);
    if (!command || command === '--help' || command === 'help') { process.stdout.write(help); return; }
    if (command !== 'list' && command !== 'export') throw new UsageError(`Unknown command: ${command}`);
    let parsed;
    try {
        parsed = parseArgs({ args, options: {
            help: { type: 'boolean' }, json: { type: 'boolean' },
            workspace: { type: 'string' }, 'user-data': { type: 'string' },
            ...(command === 'export' ? {
                session: { type: 'string', multiple: true }, file: { type: 'string' },
                out: { type: 'string' }, 'include-tools': { type: 'boolean' },
            } : {}),
        } });
    } catch (error) { throw new UsageError((error as Error).message); }
    const v = parsed.values;
    if (v.help) { process.stdout.write(help); return; }
    const home = homedir();
    const list = () => discover(resolve(v['user-data'] ?? defaultUserData(home)), home, v.workspace);
    if (command === 'list') {
        const sessions = (await list()).map(({ id, title, kind, modified }) => ({ id, title, kind, modified: new Date(modified).toISOString() }));
        if (v.json) console.log(JSON.stringify({ sessions }));
        else for (const item of sessions) console.log(`${item.kind}:${item.id}\t${item.modified}\t${item.title}`);
        return;
    }

    if (!v.out || Boolean(v.file) === Boolean(v.session?.length)) throw new UsageError('Provide --out and exactly one of --file or --session.');
    if (v.file && (v.workspace || v['user-data'])) throw new UsageError('--workspace and --user-data only apply to session lookup.');
    const out = resolve(v.out);
    let files: { id?: string; kind?: string; source: string; destination: string }[];
    if (v.file) {
        if (!/\.html$/i.test(out)) throw new UsageError('--file requires an .html destination.');
        files = [{ source: resolve(v.file), destination: out }];
    } else {
        const ids = v.session!;
        if (ids.some(id => !/^(?:(?:cli|vscode):)?(?:chat-\d+|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.test(id))) throw new UsageError('Use an exact session ID from list.');
        const sessions = await list();
        files = ids.map(value => {
            const [prefix, suffix] = value.toLowerCase().split(':');
            const matches = sessions.filter(row => row.id.toLowerCase() === (suffix ?? prefix) && (!suffix || row.kind === prefix));
            if (matches.length !== 1) throw new Error(matches.length ? `Ambiguous session: ${value}; specify cli: or vscode:.` : `Session not found: ${value}`);
            const { id, kind, source } = matches[0];
            return { id, kind, source, destination: join(out, `${kind}-${id}.html`) };
        });
    }
    if (new Set(files.map(file => file.destination)).size !== files.length) throw new UsageError('Duplicate session requested.');
    for (const file of files) await ensureAbsent(file.destination);
    await mkdir(dirname(files[0].destination), { recursive: true });
    const exported = [];
    for (const { id, kind, source, destination } of files) {
        try { await exportHtml(source, destination, { includeTools: v['include-tools'] }); }
        catch (error) {
            if (exported.length && v.json) console.log(JSON.stringify({ files: exported, partial: true }));
            throw error;
        }
        exported.push({ id, kind, path: destination });
        if (!v.json) console.log(destination);
    }
    if (v.json) console.log(JSON.stringify({ files: exported }));
}

void main().catch((error: unknown) => {
    console.error(`chatfolio: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = error instanceof UsageError ? 2 : 1;
});