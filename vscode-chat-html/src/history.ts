import { lstat, open, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { record, text } from './session.ts';

interface FileUri { scheme: string; fsPath: string }
export interface HistoryItem { id: string; title: string; source: string; modified: number; kind: 'vscode' | 'cli' }
const sessionId = /^(?:chat-[0-9]+|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
const normalized = (path: string) => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);

async function entries(dir: string) {
    try { return await readdir(dir, { withFileTypes: true }); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; return []; }
}

async function head(path: string) {
    const file = await open(path, 'r');
    try {
        const bytes = Buffer.allocUnsafe(128 * 1024);
        const { bytesRead } = await file.read(bytes);
        return bytes.subarray(0, bytesRead).toString('utf8').replace(/^\uFEFF/, '');
    } finally { await file.close(); }
}

function parseLine(line: string) { try { return record(JSON.parse(line)); } catch { return {}; } }

export async function listHistory(context: { storageUri?: FileUri; globalStorageUri: FileUri }, workspacePaths: string[], home = homedir()): Promise<HistoryItem[]> {
    const rows: HistoryItem[] = [], seen = new Set<string>();
    for (const uri of [context.storageUri, context.globalStorageUri]) {
        if (uri?.scheme !== 'file') continue;
        const directory = join(dirname(uri.fsPath), 'chatSessions');
        const files = (await entries(directory)).sort((a, b) => Number(b.name.endsWith('.jsonl')) - Number(a.name.endsWith('.jsonl')));
        for (const file of files) {
            const match = /^(.+)\.jsonl?$/.exec(file.name);
            if (!file.isFile() || !match || !sessionId.test(match[1]) || seen.has(match[1])) continue;
            const source = join(directory, file.name);
            try {
                const info = await lstat(source);
                if (!info.isFile()) continue;
                const raw = await head(source);
                const title = raw.match(/"customTitle"\s*:\s*("(?:[^"\\]|\\.)*")/)?.[1];
                rows.push({ id: match[1], source, kind: 'vscode', modified: info.mtimeMs,
                    title: (title ? text(JSON.parse(title)) : '') || match[1] });
                seen.add(match[1]);
            } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
        }
    }
    const scopes = new Set(workspacePaths.map(normalized));
    if (scopes.size) {
        const directory = join(home, '.copilot', 'session-state');
        for (const dir of await entries(directory)) {
            if (!dir.isDirectory() || !sessionId.test(dir.name)) continue;
            const source = join(directory, dir.name, 'events.jsonl');
            try {
                const info = await lstat(source);
                if (!info.isFile()) continue;
                const lines = (await head(source)).split(/\r?\n/);
                const start = parseLine(lines[0]);
                const cwd = text(record(record(start.data).context).cwd);
                if (start.type !== 'session.start' || !cwd || !scopes.has(normalized(cwd))) continue;
                const match = lines.find(line => /"type"\s*:\s*"user\.message"/.test(line));
                const title = match ? text(record(parseLine(match).data).content).split(/\r?\n/, 1)[0].slice(0, 100) : '';
                rows.push({ id: dir.name, source, kind: 'cli', modified: info.mtimeMs, title: title || basename(dir.name) });
            } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
        }
    }
    return rows.sort((a, b) => b.modified - a.modified || a.id.localeCompare(b.id));
}