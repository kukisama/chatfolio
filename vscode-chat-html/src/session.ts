import { createReadStream } from 'node:fs';
import { lstat, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { createInterface } from 'node:readline';

export type RecordData = Record<string, unknown>;
export type Session = RecordData & { requests: unknown[] };
export const isRecord = (value: unknown): value is RecordData => !!value && typeof value === 'object' && !Array.isArray(value);
export const record = (value: unknown): RecordData => isRecord(value) ? value : {};
export const array = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
export function text(value: unknown): string {
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) return value.map(text).filter(Boolean).join('\n');
    if (isRecord(value)) return text(value.value || value.text || value.message);
    return '';
}

interface Target { id: string; kind: 'vscode' | 'cli'; title: string }
interface FileUri { scheme: string; fsPath: string }

export function parseTarget(arg: unknown): Target | undefined {
    const session = record(record(arg).session ?? arg);
    const uri = record(session.resource ?? session.uri);
    if (typeof uri.path !== 'string' || !/^\/[\w-]+$/.test(uri.path)) return;
    let id = uri.path.slice(1);
    let kind: Target['kind'];
    if (uri.scheme === 'vscode-chat-session' && uri.authority === 'local') {
        const bytes = Buffer.from(id, 'base64url');
        if (bytes.toString('base64url') !== id) return;
        id = bytes.toString('utf8');
        kind = 'vscode';
    } else if (['copilotcli', 'copilot', 'agent-host-copilotcli'].includes(String(uri.scheme)) && !uri.authority) {
        kind = 'cli';
    } else return;
    if (!/^(?:chat-[0-9]+|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(id)) return;
    return { id, kind, title: text(session.label) || id };
}

async function isFile(file: string): Promise<boolean> {
    try { return (await lstat(file)).isFile(); }
    catch (error) {
        if (!['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
        return false;
    }
}

export async function findSource(target: Target, context: { storageUri?: FileUri; globalStorageUri: FileUri }, home = homedir()) {
    if (target.kind === 'cli') {
        const file = join(home, '.copilot', 'session-state', target.id, 'events.jsonl');
        return await isFile(file) ? file : undefined;
    }
    for (const uri of [context.storageUri, context.globalStorageUri]) {
        if (uri?.scheme !== 'file') continue;
        for (const suffix of ['.jsonl', '.json']) {
            const file = join(dirname(uri.fsPath), 'chatSessions', target.id + suffix);
            if (await isFile(file)) return file;
        }
    }
}

// Older records may contain literal line breaks in strings. Repair strings only,
// not the JSON structure, and never skip a damaged record.
function parseRecord(raw: string): unknown {
    try { return JSON.parse(raw); } catch (original) {
        const repaired = raw.replace(/"(?:[^"\\]|\\[\s\S])*"/g, quoted =>
            quoted.replace(/[\x00-\x1f]/g, ch => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`));
        if (repaired === raw) throw original;
        return JSON.parse(repaired);
    }
}

async function* records(file: string): AsyncGenerator<[number, RecordData]> {
    const input = createReadStream(file, { encoding: 'utf8' });
    const lines = createInterface({ input, crlfDelay: Infinity });
    let number = 0, start = 0, pending = '';
    try {
        for await (let line of lines) {
            if (++number === 1) line = line.replace(/^\uFEFF/, '');
            if (pending && /^\s*\{\s*"(?:kind|type)"\s*:/.test(line)) throw new Error(`JSONL 第 ${start} 行记录不完整。`);
            if (!pending && !line.trim()) continue;
            if (!pending) start = number;
            pending += line;
            let parsed: unknown;
            try { parsed = parseRecord(pending); } catch { pending += '\n'; continue; }
            if (!isRecord(parsed)) throw new Error(`JSONL 第 ${start} 行不是对象。`);
            yield [start, parsed];
            pending = '';
        }
        if (pending) throw new Error(`JSONL 第 ${start} 行记录不完整。`);
    } finally {
        lines.close();
        input.destroy();
    }
}

function pathKey(node: unknown, key: unknown): key is string | number {
    return Array.isArray(node) ? typeof key === 'number' && Number.isSafeInteger(key) && key >= 0 && key < node.length
        : isRecord(node) && typeof key === 'string' && !['__proto__', 'constructor', 'prototype'].includes(key);
}
function get(node: unknown, key: unknown): unknown {
    if (!pathKey(node, key) || !Object.hasOwn(node as object, key)) throw new Error();
    return (node as RecordData)[String(key)];
}

function replay(state: unknown, entry: RecordData): unknown {
    if (entry.kind === 0 && isRecord(entry.v)) return entry.v;
    if (!Array.isArray(entry.k)) throw new Error();
    if (entry.kind === 1 && entry.k.length) {
        const node = entry.k.slice(0, -1).reduce(get, state);
        const key: unknown = entry.k.at(-1);
        if (!pathKey(node, key)) throw new Error();
        const obj = node as RecordData;
        if (Object.hasOwn(entry, 'v')) obj[String(key)] = entry.v;
        else if (Array.isArray(node)) obj[String(key)] = null;
        else delete obj[String(key)];
    } else if (entry.kind === 2) {
        const node = entry.k.reduce(get, state);
        const values = Object.hasOwn(entry, 'v') ? entry.v : [];
        if (!Array.isArray(node) || !Array.isArray(values)) throw new Error();
        if (Object.hasOwn(entry, 'i')) {
            const index = entry.i;
            if (typeof index !== 'number' || !Number.isSafeInteger(index) || index < 0 || index > node.length) throw new Error();
            node.length = index;
        }
        for (const value of values) node.push(value);
    } else throw new Error();
    return state;
}

function cliReader() {
    const state: Session = { requests: [], sourceLabel: 'VS CODE / COPILOT CLI' };
    let request: (RecordData & { response: RecordData[] }) | undefined;
    let routing: RecordData | undefined;
    const calls = new Map<string, { part: RecordData; result: RecordData }>();
    function push(event: RecordData) {
        const data = record(event.data);
        const call = text(data.toolCallId);
        switch (event.type) {
            case 'session.start': state.creationDate ??= data.startTime || event.timestamp; break;
            case 'session.auto_mode_resolved': routing = data; break;
            case 'user.message':
                request = { message: data.content || '', timestamp: event.timestamp, response: [] };
                state.requests.push(request);
                break;
            case 'assistant.message':
                if (!request) break;
                if (routing?.chosenModel) request.response.push({ kind: 'modelNotice', value: `自动选择模型：${text(routing.chosenModel)}`, reason: routing.selectionReason });
                routing = undefined;
                if (data.model) request.modelId = data.model;
                if (data.content) request.response.push({ kind: 'cliMarkdown', value: data.content });
                break;
            case 'tool.execution_start': {
                if (!request) break;
                const result: RecordData = {};
                if ('arguments' in data) result.input = data.arguments;
                const part = { kind: 'toolInvocationSerialized', toolCallId: call, toolId: data.mcpToolName || data.toolName,
                    mcpServer: data.mcpServerName || data.mcpConfigServerName, invocationMessage: data.toolTitle,
                    subAgentInvocationId: data.parentToolCallId ?? data.subAgentInvocationId, resultDetails: result };
                request.response.push(part);
                if (call) calls.set(call, { part, result });
                break;
            }
            case 'tool.execution_complete': {
                const entry = calls.get(call);
                if (!entry) break;
                calls.delete(call);
                entry.part.isComplete = true;
                if ('result' in data) entry.result.cliResult = data.result;
                if (data.success === false) entry.part.resultError = data.error || true;
                break;
            }
        }
    }
    return { state, push };
}

export async function loadSession(file: string): Promise<Session> {
    let state: unknown;
    if (extname(file).toLowerCase() === '.json') {
        state = JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
    } else if (extname(file).toLowerCase() === '.jsonl') {
        let cli: ReturnType<typeof cliReader> | undefined;
        for await (const [line, entry] of records(file)) {
            if (state === undefined && typeof entry.type === 'string' && !('kind' in entry)) {
                cli = cliReader();
                state = cli.state;
            }
            if (cli) cli.push(entry);
            else {
                try { state = replay(state, entry); }
                catch { throw new Error(`不支持的 JSONL 更新（第 ${line} 行）。`); }
            }
        }
    }
    if (!isRecord(state) || !Array.isArray(state.requests)) throw new Error('不是受支持的聊天会话文件。');
    return state as Session;
}