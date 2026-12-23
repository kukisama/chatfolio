import { lstat, open, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { record, text } from './session.ts';

interface FileUri { scheme: string; fsPath: string }
export interface HistoryItem { id: string; title: string; source: string; modified: number; kind: 'vscode' | 'cli' }
interface SessionMetadata { title: string; modified: number; derived: boolean }
const sessionId = /^(?:chat-[0-9]+|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
const derivedTitle = /^\s*(?:已派生|forked|derived)\s*[:：]/i;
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

function sessionIndex(storageUri?: FileUri): Map<string, SessionMetadata> | undefined {
    if (!storageUri || storageUri.scheme !== 'file') return undefined;
    let database: DatabaseSync | undefined;
    try {
        database = new DatabaseSync(join(dirname(storageUri.fsPath), 'state.vscdb'), { readOnly: true });
        const row = database.prepare('SELECT value FROM ItemTable WHERE key = ?').get('chat.ChatSessionStore.index') as { value?: unknown } | undefined;
        if (typeof row?.value !== 'string') return undefined;
        const entries = record(JSON.parse(row.value)).entries;
        if (!entries || typeof entries !== 'object' || Array.isArray(entries)) return undefined;
        const result = new Map<string, SessionMetadata>();
        for (const value of Object.values(record(entries))) {
            const item = record(value);
            const id = text(item.sessionId);
            const title = text(item.title).trim();
            const modified = typeof item.lastMessageDate === 'number' ? item.lastMessageDate : 0;
            if (sessionId.test(id) && title && Number.isFinite(modified) && modified > 0) {
                result.set(id, { title, modified, derived: derivedTitle.test(title) });
            }
        }
        return result;
    } catch { return undefined; }
    finally { database?.close(); }
}

export function formatRelativeTime(value: number, now = Date.now(), locale?: string): string {
    const elapsed = Math.max(0, now - value);
    if (elapsed < 60_000) return /^zh(?:-|$)/i.test(locale ?? '') ? '刚刚' : 'now';
    const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
        ['year', 365 * 86_400_000], ['month', 30 * 86_400_000], ['week', 7 * 86_400_000],
        ['day', 86_400_000], ['hour', 3_600_000], ['minute', 60_000],
    ];
    const [unit, size] = units.find(([, threshold]) => elapsed >= threshold)!;
    return new Intl.RelativeTimeFormat(locale, { numeric: 'always' }).format(-Math.floor(elapsed / size), unit);
}

export async function listHistory(context: { storageUri?: FileUri; globalStorageUri: FileUri }, workspacePaths: string[], home = homedir()): Promise<HistoryItem[]> {
    const rows: HistoryItem[] = [], seen = new Set<string>(), index = sessionIndex(context.storageUri);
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
                const metadata = index?.get(match[1]);
                if (index && (!metadata || metadata.derived)) continue;
                const resolvedTitle = metadata?.title || (title ? text(JSON.parse(title)) : '') || match[1];
                if (derivedTitle.test(resolvedTitle)) continue;
                rows.push({ id: match[1], source, kind: 'vscode', modified: metadata?.modified || info.mtimeMs,
                    title: resolvedTitle });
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