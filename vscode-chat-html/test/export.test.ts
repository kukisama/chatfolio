import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { exportHtml, renderSession } from '../src/render.ts';
import { formatRelativeTime, listHistory } from '../src/history.ts';
import { findSource, loadSession, parseTarget, type Session } from '../src/session.ts';

const id = 'bbbbbbbb-0000-4000-8000-000000000002';
const gif = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

test('lists indexed top-level sessions with VS Code titles and relative dates', async () => {
    const root = await mkdtemp(join(tmpdir(), 'chat-history-'));
    try {
        const workspace = join(root, 'workspace');
        const sessions = join(workspace, 'chatSessions');
        const storage = join(workspace, 'KukisamaTeam.chatfolio');
        const globalStorage = join(root, 'global', 'KukisamaTeam.chatfolio');
        const child = 'aaaaaaaa-0000-4000-8000-000000000001';
        const orphan = 'aaaaaaaa-0000-4000-8000-000000000003';
        await mkdir(sessions, { recursive: true });
        await mkdir(storage);
        await mkdir(globalStorage, { recursive: true });
        for (const name of [id, child, orphan]) await writeFile(join(sessions, `${name}.jsonl`), JSON.stringify({kind: 0, v: {customTitle: 'journal title'}}));
        const database = new DatabaseSync(join(workspace, 'state.vscdb'));
        database.exec('CREATE TABLE ItemTable (key TEXT PRIMARY KEY, value BLOB)');
        database.prepare('INSERT INTO ItemTable VALUES (?, ?)').run('chat.ChatSessionStore.index', JSON.stringify({entries: {
            [id]: {sessionId: id, title: 'Top-level question', lastMessageDate: 1_700_000_000_000},
            [child]: {sessionId: child, title: '已派生: Top-level question', lastMessageDate: 1_700_000_100_000},
        }}));
        database.close();
        const rows = await listHistory({storageUri: {scheme: 'file', fsPath: storage}, globalStorageUri: {scheme: 'file', fsPath: globalStorage}}, [], root);
        assert.deepEqual(rows.map(({id: session, title, modified}) => ({session, title, modified})), [
            {session: id, title: 'Top-level question', modified: 1_700_000_000_000},
        ]);
        assert.equal(formatRelativeTime(1_700_000_000_000, 1_700_000_000_000 + 33 * 60_000, 'zh-CN'), '33分钟前');
        assert.equal(formatRelativeTime(1_700_000_000_000, 1_700_000_000_000 + 8 * 86_400_000, 'zh-CN'), '1周前');
    } finally { await rm(root, { recursive: true, force: true }); }
});

test('fallback history still hides explicitly derived journal titles', async () => {
    const root = await mkdtemp(join(tmpdir(), 'chat-history-fallback-'));
    try {
        const workspace = join(root, 'workspace');
        const sessions = join(workspace, 'chatSessions');
        const storage = join(workspace, 'KukisamaTeam.chatfolio');
        const globalStorage = join(root, 'global', 'KukisamaTeam.chatfolio');
        const child = 'aaaaaaaa-0000-4000-8000-000000000001';
        await mkdir(sessions, { recursive: true });
        await mkdir(storage);
        await mkdir(globalStorage, { recursive: true });
        await writeFile(join(sessions, `${id}.jsonl`), JSON.stringify({kind: 0, v: {customTitle: 'Top-level question'}}));
        await writeFile(join(sessions, `${child}.jsonl`), JSON.stringify({kind: 0, v: {customTitle: 'Forked: Top-level question'}}));
        const rows = await listHistory({storageUri: {scheme: 'file', fsPath: storage}, globalStorageUri: {scheme: 'file', fsPath: globalStorage}}, [], root);
        assert.deepEqual(rows.map(row => row.title), ['Top-level question']);
    } finally { await rm(root, { recursive: true, force: true }); }
});

test('lists all Copilot CLI sessions without requiring an open workspace', async () => {
    const root = await mkdtemp(join(tmpdir(), 'chat-history-cli-'));
    try {
        const workspace = join(root, 'workspace');
        const storage = join(workspace, 'KukisamaTeam.chatfolio');
        const globalStorage = join(root, 'global', 'KukisamaTeam.chatfolio');
        const indexed = 'aaaaaaaa-0000-4000-8000-000000000001';
        const fallback = 'aaaaaaaa-0000-4000-8000-000000000003';
        const sessions = join(root, '.copilot', 'session-state');
        await mkdir(storage, { recursive: true });
        await mkdir(globalStorage, { recursive: true });
        await mkdir(join(sessions, indexed), { recursive: true });
        await mkdir(join(sessions, fallback), { recursive: true });
        await writeFile(join(sessions, indexed, 'events.jsonl'), [
            {type: 'session.start', data: {context: {cwd: join(root, 'somewhere-else')}}},
            {type: 'user.message', data: {content: 'Raw indexed title'}},
        ].map(row => JSON.stringify(row)).join('\n'));
        await writeFile(join(sessions, fallback, 'events.jsonl'), [
            {type: 'session.start', data: {}},
            {type: 'user.message', data: {content: 'Fallback title\nMore detail'}},
        ].map(row => JSON.stringify(row)).join('\n'));
        for (const id of [indexed, fallback]) await utimes(join(sessions, id, 'events.jsonl'), 1_700_000_000, 1_700_000_000);
        const database = new DatabaseSync(join(root, '.copilot', 'session-store.db'));
        database.exec(`CREATE TABLE sessions (
            id TEXT PRIMARY KEY, summary TEXT, updated_at TEXT
        )`);
        database.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(indexed, 'Indexed title\nIgnored detail', '2026-12-24T08:00:00.000Z');
        database.close();

        const rows = await listHistory({storageUri: {scheme: 'file', fsPath: storage},
            globalStorageUri: {scheme: 'file', fsPath: globalStorage}}, [], root);
        assert.deepEqual(rows.map(({id: session, title, kind}) => ({session, title, kind})), [
            {session: indexed, title: 'Indexed title', kind: 'cli'},
            {session: fallback, title: 'Fallback title', kind: 'cli'},
        ]);
    } finally { await rm(root, { recursive: true, force: true }); }
});

test('matches VS Code Copilot CLI titles to local journals without duplicating sessions', async () => {
    const root = await mkdtemp(join(tmpdir(), 'chat-history-agent-host-'));
    try {
        const workspace = join(root, 'workspace');
        const global = join(root, 'global');
        const hosted = 'aaaaaaaa-0000-4000-8000-000000000001';
        const globalOnly = 'aaaaaaaa-0000-4000-8000-000000000002';
        const missing = 'aaaaaaaa-0000-4000-8000-000000000003';
        const localOnly = 'aaaaaaaa-0000-4000-8000-000000000004';
        const old = 1_700_000_000_000;
        const source = (id: string) => join(root, '.copilot', 'session-state', id, 'events.jsonl');
        for (const id of [hosted, globalOnly, localOnly]) {
            await mkdir(join(root, '.copilot', 'session-state', id), { recursive: true });
            await writeFile(source(id), JSON.stringify({type: 'user.message', data: {content: 'Fallback prompt'}}));
            await utimes(source(id), old / 1000, old / 1000);
        }
        const sqlite = (directory: string, values: Record<string, unknown>) => {
            const db = new DatabaseSync(join(directory, 'state.vscdb'));
            try {
                db.exec('CREATE TABLE ItemTable (key TEXT PRIMARY KEY, value TEXT)');
                for (const [key, value] of Object.entries(values)) {
                    db.prepare('INSERT INTO ItemTable VALUES (?, ?)').run(key, JSON.stringify(value));
                }
            } finally { db.close(); }
        };
        await mkdir(workspace);
        await mkdir(global);
        const host = (id: string, summary: string, scheme = 'ahp-session') => ({
            provider: 'copilotcli', session: `${scheme}:/${id}`, summary, modifiedTime: old + 2_000,
        });
        sqlite(global, {
            'localAgentHost.cachedSessions.v4': [host(globalOnly, 'Legacy title', 'copilotcli')],
            'localAgentHost.cachedSessions.v5': [host(hosted, 'Agent host cached title'), host(globalOnly, 'Global CLI title'),
                host(missing, 'Missing local journal')],
        });
        const row = (id: string, label: string, resource = `agent-host-copilotcli:/${id}`, providerType = 'agent-host-copilotcli') => ({
            providerType, resource, label, timing: { created: old + 3_000, lastRequestStarted: old + 4_000, lastRequestEnded: old + 5_000 },
        });
        sqlite(workspace, { 'agentSessions.model.cache': [
            row(hosted, 'Visible VS Code label'),
            row(localOnly, 'Remote title', `agent-host-copilotcli://other/${localOnly}`),
            row(localOnly, 'Cloud title', `agent-host-copilotcli:/${localOnly}`, 'copilot-cloud-agent'),
            row(localOnly, 'Invalid URI', `copilotcli:/../${localOnly}`, 'copilotcli'),
            row(localOnly, 'Wrong provider', `copilotcli:/${localOnly}`),
        ] });

        const globalStorageUri = {scheme: 'vscode-userdata', fsPath: join(global, 'chatfolio')};
        const rows = await listHistory({storageUri: {scheme: 'file', fsPath: join(workspace, 'chatfolio')}, globalStorageUri}, [], root);
        assert.deepEqual(rows.map(({id, title, source, modified, kind}) => ({id, title, source, modified, kind})), [
            {id: hosted, title: 'Visible VS Code label', source: source(hosted), modified: old + 5_000, kind: 'cli'},
            {id: globalOnly, title: 'Global CLI title', source: source(globalOnly), modified: old + 2_000, kind: 'cli'},
            {id: localOnly, title: 'Fallback prompt', source: source(localOnly), modified: old, kind: 'cli'},
        ]);
        const noWorkspace = await listHistory({globalStorageUri}, [], root);
        assert.equal(noWorkspace.find(item => item.id === hosted)?.title, 'Agent host cached title');
        assert.deepEqual((await loadSession(rows[0].source)).requests.map(request => (request as {message: string}).message), ['Fallback prompt']);
    } finally { await rm(root, { recursive: true, force: true }); }
});

test('takes the right-click item, not selection or unrecognized resources', async () => {
    const root = await mkdtemp(join(tmpdir(), 'chat-test-'));
    try {
        const resource = { scheme: 'vscode-chat-session', authority: 'local', path: '/' + Buffer.from(id).toString('base64url') };
        const target = parseTarget({session: {resource, label: 'Same name'}, sessions: [{ label: 'Same name' }]});
        assert.deepEqual(target, { id, title: 'Same name', kind: 'vscode' });
        assert.equal(parseTarget({ resource: { ...resource, path: '/Li4' } }), undefined);
        assert.equal(parseTarget({ resource: { ...resource, authority: 'remote' } }), undefined);
        assert.equal(parseTarget({ resource: { scheme: 'copilotcli', authority: '', path: '/' + id } })?.id, id);
        const context = { storageUri: { scheme: 'file', fsPath: join(root, 'plugin') }, globalStorageUri: { scheme: 'file', fsPath: join(root, 'global', 'plugin') } };
        const directory = join(root, 'chatSessions');
        await mkdir(directory);
        await writeFile(join(directory, 'chat-3.jsonl'), 'another session');
        assert.equal(await findSource(target!, context), undefined);
        const file = join(directory, id + '.jsonl');
        await writeFile(file, 'target');
        assert.equal(await findSource(target!, context), file);
    } finally { await rm(root, { recursive: true, force: true }); }
});

test('replays VS Code journal, repairs literal newline and rejects damaged or unsafe updates', async () => {
    const root = await mkdtemp(join(tmpdir(), 'chat-test-'));
    try {
        const path = join(root, 'local.jsonl');
        const lines = [
            {kind: 0, v: {requests: [], customTitle: 'old'}},
            {kind: 2, k: ['requests'], v: [{message: 'hello', response: ['old']}]},
            {kind: 1, k: ['customTitle']},
            {kind: 2, k: ['requests', 0, 'response'], i: 0},
            {kind: 2, k: ['requests', 0, 'response'], v: ['new\nmessage', 'old']},
            {kind: 2, k: ['requests', 0, 'response'], i: 1, v: ['end']},
        ];
        const source = '\uFEFF' + lines.map(row => JSON.stringify(row).replaceAll('\\n', '\n')).join('\r\n');
        await writeFile(path, source);
        assert.deepEqual(await loadSession(path), { requests: [{message: 'hello', response: ['new\nmessage', 'end']}] });
        assert.equal(await readFile(path, 'utf8'), source);
        await writeFile(path, source + '\n{"kind":2,');
        await assert.rejects(loadSession(path), /记录不完整/);
        await writeFile(path, source + '\n{"kind":1,"k":["__proto__"],"v":{"unsafe":true}}');
        await assert.rejects(loadSession(path), /不支持的 JSONL 更新/);
    } finally { await rm(root, { recursive: true, force: true }); }
});

test('exports CLI tool payloads only when selected and never overwrites a destination', async () => {
    const root = await mkdtemp(join(tmpdir(), 'chat-test-'));
    try {
        const source = join(root, 'events.jsonl');
        const destination = join(root, 'out.html');
        const events = [
            {type: 'session.start', data: {sessionId: id}},
            {type: 'user.message', data: {content: 'MCP test'}},
            {type: 'tool.execution_start', data: {toolCallId: 'one', mcpToolName: 'lookup', mcpServerName: 'Fixture', arguments: {ticket: 'PRIVATE-TICKET'}}},
            {type: 'tool.execution_complete', data: {toolCallId: 'one', success: false, result: {structuredContent: {state: 'PRIVATE-STATE'}, content: 'PRIVATE-TEXT'}}},
            {type: 'assistant.message', data: {content: 'Result'}},
        ];
        await writeFile(source, events.map(row => JSON.stringify(row)).join('\n'));
        await exportHtml(source, destination);
        const shared = await readFile(destination, 'utf8');
        assert.doesNotMatch(shared, /PRIVATE-/);
        await assert.rejects(exportHtml(source, destination, {includeTools: true}), {code: 'EEXIST'});
        assert.equal(await readFile(destination, 'utf8'), shared);
        const full = [...renderSession(await loadSession(source), {includeTools: true})].join('');
        for (const match of ['tool-payload tool-input', 'tool-payload tool-output', 'PRIVATE-TICKET', 'PRIVATE-STATE', 'PRIVATE-TEXT', 'Fixture · MCP', '失败']) assert.ok(full.includes(match), match);
    } finally { await rm(root, { recursive: true, force: true }); }
});

test('retains layout, code, fragments, images and only the fixed offline script', () => {
    const session: Session = { requests: [{
        message: `![inline](data:image/gif;base64,${gif}) ![remote](https://example.test/image.gif)`,
        variableData: { variables: [{kind: 'image', name: 'attachment', mimeType: 'image/gif', value: {$base64: gif}}] },
        response: [
            {value: '[unsafe](javascript:alert%281%29) [file](file:///a) <script>X</script>\n\n```python\nif 1 < 2:\n\tprint("<tag>&")  \n```'},
            {kind: 'toolInvocationSerialized', toolId: 'parent', toolCallId: 'parent'},
            {kind: 'toolInvocationSerialized', toolId: 'child', subAgentInvocationId: 'parent'},
        ],
    }] };
    const page = [...renderSession(session)].join('');
    for (const marker of ['class="user-message"', 'class="response"', 'hljs-keyword', 'class="copy-code"', 'href="#turn-1-part-3"', 'href="#turn-1-part-2"']) assert.ok(page.includes(marker), marker);
    assert.equal(page.split(`src="data:image/gif;base64,${gif}"`).length - 1, 2);
    assert.doesNotMatch(page, /(?:src="http|href="javascript:|href="file:|<script>X)/);
    const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    assert.equal(scripts.length, 1);
    assert.ok(page.includes(`script-src 'sha256-${createHash('sha256').update(scripts[0][1]).digest('base64')}'`));
});