import { lstat, open, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { array, record, text } from './session.ts';

interface FileUri { scheme: string; fsPath: string }
export interface HistoryItem { id: string; title: string; source: string; modified: number; kind: 'vscode' | 'cli' }
interface SessionMetadata { title: string; modified: number }
type HistoryContext = { storageUri?: FileUri; globalStorageUri: FileUri };
const sessionId = /^(?:chat-[0-9]+|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
const derivedTitle = /^\s*(?:已派生|forked|derived)\s*[:：]/i;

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

function isLocalStorage(uri?: FileUri): uri is FileUri {
    // The desktop extension host exposes local profile storage as vscode-userdata.
    return uri?.scheme === 'file' || uri?.scheme === 'vscode-userdata';
}

function storageValues(storageUri: FileUri | undefined, ...keys: string[]): unknown[] {
    if (!isLocalStorage(storageUri)) return [];
    let database: DatabaseSync | undefined;
    try {
        database = new DatabaseSync(join(dirname(storageUri.fsPath), 'state.vscdb'), { readOnly: true });
        const get = database.prepare('SELECT value FROM ItemTable WHERE key = ?');
        return keys.map(key => {
            const value = get.get(key)?.value;
            if (typeof value !== 'string') return undefined;
            try { return JSON.parse(value) as unknown; } catch { return undefined; }
        });
    } catch { return []; }
    finally { database?.close(); }
}

function time(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

function sessionIndex(value: unknown): Map<string, SessionMetadata> | undefined {
    const entries = record(value).entries;
    if (!entries || typeof entries !== 'object' || Array.isArray(entries)) return undefined;
    const result = new Map<string, SessionMetadata>();
    for (const value of Object.values(record(entries))) {
        const item = record(value);
        const id = text(item.sessionId);
        const title = text(item.title).trim();
        const modified = time(item.lastMessageDate);
        if (sessionId.test(id) && title && modified) result.set(id, { title, modified });
    }
    return result;
}

function addCliMetadata(index: Map<string, SessionMetadata>, resource: unknown, scheme: string, title: unknown, modified: number): void {
    // Cache entries are metadata only. Never use them to choose a filesystem path.
    if (typeof resource !== 'string' || !resource.startsWith(`${scheme}:`)) return;
    const id = resource.slice(scheme.length + 1).replace(/^\//, '').toLowerCase();
    if (!sessionId.test(id)) return;
    const previous = index.get(id);
    index.set(id, { title: text(title).trim() || previous?.title || '', modified: Math.max(modified, previous?.modified || 0) });
}

function addAgentHostMetadata(index: Map<string, SessionMetadata>, globalStorageUri: FileUri, workspaceSessions: unknown): void {
    const [legacy, current] = storageValues(globalStorageUri, 'localAgentHost.cachedSessions.v4', 'localAgentHost.cachedSessions.v5');
    for (const [sessions, scheme] of [[legacy, 'copilotcli'], [current, 'ahp-session']] as const) {
        for (const value of array(sessions)) {
            const item = record(value);
            if (item.provider === 'copilotcli') addCliMetadata(index, item.session, scheme, item.summary, time(item.modifiedTime) || time(item.startTime));
        }
    }
    for (const value of array(workspaceSessions)) {
        const item = record(value);
        if (item.providerType !== 'agent-host-copilotcli' && item.providerType !== 'copilotcli') continue;
        const timing = record(item.timing);
        addCliMetadata(index, item.resource, item.providerType, item.label,
            Math.max(time(timing.created), time(timing.lastRequestStarted), time(timing.lastRequestEnded)));
    }
}

function cliIndex(home: string): Map<string, SessionMetadata> {
    const result = new Map<string, SessionMetadata>();
    let database: DatabaseSync | undefined;
    try {
        database = new DatabaseSync(join(home, '.copilot', 'session-store.db'), { readOnly: true });
        const rows = database.prepare('SELECT id, summary, updated_at FROM sessions').all() as Array<{
            id?: unknown; summary?: unknown; updated_at?: unknown;
        }>;
        for (const row of rows) {
            const id = text(row.id);
            const title = text(row.summary).trim().split(/\r?\n/, 1)[0].slice(0, 100);
            const modified = Date.parse(text(row.updated_at));
            if (sessionId.test(id)) result.set(id.toLowerCase(), {
                title,
                modified: time(modified),
            });
        }
    } catch { /* Older CLI versions may not have a session index. */ }
    finally { database?.close(); }
    return result;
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

export async function listHistory(context: HistoryContext, _workspacePaths: string[], home = homedir(), options: { workspaceOnly?: boolean } = {}): Promise<HistoryItem[]> {
    const [chatSessions, agentSessions] = storageValues(context.storageUri, 'chat.ChatSessionStore.index', 'agentSessions.model.cache');
    const rows: HistoryItem[] = [], seen = new Set<string>(), index = sessionIndex(chatSessions);
    for (const uri of options.workspaceOnly ? [context.storageUri] : [context.storageUri, context.globalStorageUri]) {
        if (!isLocalStorage(uri)) continue;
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
                if (index && !metadata) continue;
                const resolvedTitle = metadata?.title || (title ? text(JSON.parse(title)) : '') || match[1];
                if (derivedTitle.test(resolvedTitle)) continue;
                rows.push({ id: match[1], source, kind: 'vscode', modified: metadata?.modified || info.mtimeMs,
                    title: resolvedTitle });
                seen.add(match[1]);
            } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
        }
    }
    if (options.workspaceOnly) return rows;
    const directory = join(home, '.copilot', 'session-state');
    const cliMetadata = cliIndex(home);
    addAgentHostMetadata(cliMetadata, context.globalStorageUri, agentSessions);
    for (const dir of await entries(directory)) {
        if (!dir.isDirectory() || !sessionId.test(dir.name)) continue;
        const source = join(directory, dir.name, 'events.jsonl');
        try {
            const info = await lstat(source);
            if (!info.isFile()) continue;
            const metadata = cliMetadata.get(dir.name.toLowerCase());
            let title = metadata?.title;
            if (!title) {
                const lines = (await head(source)).split(/\r?\n/);
                const match = lines.find(line => /"type"\s*:\s*"user\.message"/.test(line));
                title = match ? text(record(parseLine(match).data).content).trim().split(/\r?\n/, 1)[0].slice(0, 100) : '';
            }
            rows.push({
                id: dir.name,
                source,
                kind: 'cli',
                modified: Math.max(info.mtimeMs, metadata?.modified || 0),
                title: title || basename(dir.name),
            });
        } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
    }
    return rows.sort((a, b) => b.modified - a.modified || a.id.localeCompare(b.id));
}