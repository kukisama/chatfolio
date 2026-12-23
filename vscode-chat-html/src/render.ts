import { createHash } from 'node:crypto';
import { open, unlink } from 'node:fs/promises';
import { extname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import MarkdownIt from 'markdown-it';
import highlight from 'highlight.js';
import { array, isRecord, loadSession, record, text, type RecordData, type Session } from './session.ts';
import { interaction, style } from './theme.ts';

const html = (value: string) => value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
const teaser = (value: unknown) => text(value).replace(/data:image\/[^\s,)]*;base64,[A-Za-z0-9+/=%_-]+/gi, '[图片]').trim().replace(/\s+/g, ' ');
const toolKinds = new Set(['toolInvocation', 'toolInvocationSerialized']);
const ignoredKinds = new Set(['thinking', 'undoStop', 'codeblockUri', 'mcpServersStarting']);
const scriptHash = createHash('sha256').update(interaction).digest('base64');

function codeBlock(code: string, lang = ''): string {
    const safeLang = /^[\w+.-]{1,40}$/.test(lang) ? lang : '';
    let codeHtml = html(code);
    if (safeLang && code.length <= 128 * 1024 && highlight.getLanguage(safeLang)) {
        codeHtml = highlight.highlight(code, { language: safeLang, ignoreIllegals: true }).value;
    }
    return `<div class="code-block"><div class="code-bar"><span>${html(safeLang || '文本')}</span><button class="copy-code" type="button" aria-live="polite" hidden>复制代码</button></div><pre><code>${codeHtml}</code></pre></div>\n`;
}

const MiB = 1024 ** 2;
function imageRenderer() {
    let remaining = 32 * MiB;
    const signatures: Record<string, RegExp> = {
        'image/png': /^\x89PNG\r\n\x1a\n/, 'image/jpeg': /^\xff\xd8\xff/,
        'image/gif': /^GIF8[79]a/, 'image/webp': /^RIFF[\s\S]{4}WEBP/,
    };
    return (data: unknown, mime: unknown, label: string) => {
        const limit = Math.min(remaining, 8 * MiB);
        if (typeof data === 'string' && typeof mime === 'string' && Object.hasOwn(signatures, mime) &&
            data.length > 0 && data.length <= 4 * Math.ceil(limit / 3) && /^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
            const bytes = Buffer.from(data, 'base64');
            if (bytes.length <= limit && bytes.toString('base64') === data && signatures[mime].test(bytes.subarray(0, 12).toString('latin1'))) {
                remaining -= bytes.length;
                return `<img class="chat-image" src="data:${mime};base64,${data}" alt="${html(label)}" loading="lazy">`;
            }
        }
        return `<span class="muted">[图片未嵌入：${html(label)}]</span>`;
    };
}

function markdown(image: ReturnType<typeof imageRenderer>) {
    const md = new MarkdownIt('commonmark', { html: false }).enable(['table', 'strikethrough']);
    md.validateLink = () => true;
    md.renderer.rules.link_open = (tokens, i) => {
        const href = text(tokens[i].attrGet('href'));
        if (/^https?:\/\/[^/\s]+/i.test(href)) return `<a href="${html(href)}" rel="noreferrer noopener">`;
        return '<a class="local-link" title="本地或内部链接，未激活">';
    };
    md.renderer.rules.image = (tokens, i) => {
        const token = tokens[i];
        const match = /^data:(image\/[\w.+-]+);base64,(.*)$/i.exec(text(token.attrGet('src')));
        return image(match?.[2], match?.[1], token.content || '图片');
    };
    md.renderer.rules.fence = md.renderer.rules.code_block = (tokens, i) =>
        codeBlock(tokens[i].content, tokens[i].info.trim().split(/\s+/, 1)[0]);
    md.renderer.rules.table_open = () => '<div class="table-scroll"><table>\n';
    md.renderer.rules.table_close = () => '</table></div>\n';
    return (value: string) => md.render(value);
}

function details(anchor: string, caption: string, body: string, kind = '') {
    return `<details class="disclosure ${kind}"><summary><span>${caption}</span></summary><div class="detail-body" id="${anchor}">${body}</div></details>`;
}
function reference(value: unknown): string {
    if (typeof value === 'string') return value.slice(0, 300);
    if (!isRecord(value)) return '';
    for (const key of ['name', 'fullName', 'path', 'uri', 'reference', 'value']) {
        const label = reference(value[key]);
        if (label) return label;
    }
    return text(value.kind).slice(0, 80);
}
function dateLabel(value: unknown): string {
    const input = typeof value === 'number' || typeof value === 'string' ? value : '';
    if (!input) return '';
    const date = new Date(input);
    if (Number.isNaN(date.getTime())) return text(value);
    return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'medium', hour12: false }).format(date);
}

function valueBlock(value: unknown) {
    if (typeof value === 'string') {
        try { JSON.parse(value); } catch { return codeBlock(value); }
        return codeBlock(value, 'json');
    }
    return codeBlock(JSON.stringify(value, null, 2) ?? '', 'json');
}

function toolPayload(tool: RecordData, image: ReturnType<typeof imageRenderer>, id: string): string {
    const result = record(tool.resultDetails), specific = record(tool.toolSpecificData);
    const inputs = [[result, 'input'], [specific, 'rawInput'], [specific, 'commandLine']] as const;
    const inputBlocks = inputs.filter(([obj, key]) => Object.hasOwn(obj, key)).map(([obj, key]) => valueBlock(obj[key]));
    const blocks = [];
    if (Object.hasOwn(result, 'cliResult')) {
        const cli = result.cliResult;
        const preferred = isRecord(cli) ? ['structuredContent', 'content', 'detailedContent'].find(key => cli[key] != null) : undefined;
        if (preferred && isRecord(cli)) {
            blocks.push(valueBlock(cli[preferred]));
            const seen = new Set([JSON.stringify(cli[preferred])]);
            const extras = [];
            for (const [key, value] of Object.entries(cli)) {
                const encoded = JSON.stringify(value);
                if (value == null || seen.has(encoded)) continue;
                seen.add(encoded);
                extras.push(`<h5>${html(key)}</h5>${valueBlock(value)}`);
            }
            if (extras.length) blocks.push(details(`${id}-representations`, '其他回执格式', extras.join('')));
        } else blocks.push(valueBlock(cli));
    }
    if (Object.hasOwn(result, 'output')) {
        const items = array(result.output);
        for (const value of items.length ? items : [result.output]) {
            const item = record(value);
            blocks.push(item.type === 'embed' && text(item.mimeType).startsWith('image/')
                ? image(item.value, item.mimeType, '工具输出图片') : valueBlock(value));
        }
    }
    for (const [obj, key] of [[result, 'mcpOutput'], [specific, 'terminalCommandOutput'], [specific, 'result']] as const) {
        if (Object.hasOwn(obj, key)) blocks.push(valueBlock(obj[key]));
    }
    if (tool.resultError && tool.resultError !== true) blocks.push(valueBlock(tool.resultError));
    const section = (kind: string, label: string, parts: string[]) => parts.length
        ? `<section class="tool-payload ${kind}"><h4>${label}</h4>${parts.join('')}</section>` : '';
    return section('tool-input', '输入', inputBlocks) + section('tool-output', '输出', blocks);
}

export interface ExportOptions { includeTools?: boolean; title?: string }

export function* renderSession(session: Session, options: ExportOptions = {}): Generator<string> {
    const image = imageRenderer(), md = markdown(image);
    const turns = session.requests.filter(isRecord).filter(req => !req.hiddenFromTranscript && !text(req.message).trimStart().startsWith('[Terminal UUID notification:'));
    const title = html(text(session.customTitle || session.title) || options.title || turns.map(req => teaser(req.message)).find(Boolean)?.slice(0, 80) || 'VS Code 聊天');
    const number = (i: number) => String(i).padStart(2, '0');
    yield `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; script-src 'sha256-${scriptHash}'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${title}</title><style>${style}</style></head><body><div class="masthead"><div class="masthead-inner"><span class="brand"><span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v11H9l-5 4zM8 9h8m-8 3h5"/></svg></span>聊天归档</span><span class="offline">离线副本</span></div></div><div class="shell">
<header class="hero"><div class="kicker">${html(text(session.sourceLabel) || 'VS CODE / COPILOT')}</div><h1>${title}</h1><div class="session-meta meta"><span class="count">${turns.length} 轮对话</span><span>${html(dateLabel(session.creationDate))}</span><span>${options.includeTools ? '含工具回执' : '不含工具回执'}</span></div></header>
<aside class="rail"><details class="outline" open><summary>轮次目录</summary><nav aria-label="轮次目录"><ol>${turns.map((req, i) => `<li><a href="#turn-${i+1}"><span class="nav-number">${number(i+1)}</span><span class="nav-label">${html(teaser(req.message).slice(0, 100) || '（无文字提问）')}</span></a></li>`).join('')}</ol></nav></details></aside><main>`;

    for (const [index, req] of turns.entries()) {
        const n = index + 1, turn = `turn-${n}`;
        const variables = array(record(req.variableData).variables);
        const attachments = variables.filter(isRecord).filter(item => item.kind === 'image')
            .map(item => image(record(item.value).$base64, item.mimeType, text(item.name) || '聊天附件')).join('');
        const refs = [...new Set([...variables, ...array(req.contentReferences)].map(reference).filter(Boolean))];
        yield `<article id="${turn}"><div class="user-message"><div class="turn-head"><span class="round">${number(n)}</span><strong>提问</strong><span class="meta">${html(dateLabel(req.timestamp))}</span><a class="permalink" href="#${turn}" aria-label="第 ${n} 轮链接"># 本轮</a></div><div class="prompt">${md(text(req.message))}${attachments}</div>`;
        if (refs.length) yield details(`${turn}-refs`, `上下文与引用（${refs.length}）`, `<ul>${refs.map(ref => `<li>${html(ref)}</li>`).join('')}</ul>`);
        const parts = Array.isArray(req.response) ? req.response : req.response == null ? [] : [req.response];
        const tools = new Map<string, number>(), children = new Map<number, number[]>();
        let count = 0;
        for (const [i, raw] of parts.entries()) {
            const part = record(raw);
            if (!toolKinds.has(text(part.kind))) continue;
            count++;
            if (part.toolCallId) tools.set(text(part.toolCallId), i+1);
        }
        for (const [i, raw] of parts.entries()) {
            const parent = tools.get(text(record(raw).subAgentInvocationId));
            if (parent !== undefined && parent !== i+1) {
                const group = children.get(parent) ?? [];
                group.push(i+1);
                children.set(parent, group);
            }
        }
        yield `</div><div class="turn-head answer-head"><span class="assistant-mark" aria-hidden="true">✦</span><strong>Copilot</strong><span class="answer-meta meta"><span>${html(text(req.modelId))}</span>${count ? `<span>${count} 次工具调用</span>` : ''}</span></div><div class="response">`;
        let fragments: string[] = [], steps: [number, string][] = [];
        const flush = () => {
            if (!steps.length) return '';
            const group = details(`${turn}-steps-${steps[0][0]}`, `执行步骤 · ${steps.length} 次调用`, steps.map(([, value]) => value).join(''), 'steps');
            steps = [];
            return group;
        };
        for (const [i, raw] of parts.entries()) {
            const part = record(raw), kind = text(part.kind), slot = i+1, block = `${turn}-part-${slot}`;
            if (ignoredKinds.has(kind)) continue;
            if (!toolKinds.has(kind) && steps.length) yield flush();
            if (!kind || kind === 'markdownContent' || kind === 'cliMarkdown') {
                if (kind === 'cliMarkdown' && fragments.length) fragments.push('\n\n');
                fragments.push(text(raw));
                continue;
            }
            if (fragments.length) { yield md(fragments.join('')); fragments = []; }
            if (toolKinds.has(kind)) {
                const key = text(part.toolId) || '工具';
                const title = teaser(part.pastTenseMessage || part.invocationMessage);
                const caption = title.length > 150 ? title.slice(0, 150) + '…' : title || key;
                const status = part.resultError || record(part.resultDetails).isError ? '失败' : part.isComplete ? '已完成' : '未记录完成';
                const source = record(part.source);
                const server = text(part.mcpServer || (source.type === 'mcp' && (source.label || source.name)));
                const parent = tools.get(text(part.subAgentInvocationId));
                const related = (children.get(slot) ?? []).map(child => `<a href="#${turn}-part-${child}">步骤 ${child}</a>`).join(' · ');
                const child = parent !== undefined && parent !== slot;
                let body = `<p class="meta">${html(key)} · ${status} · <a href="#${block}">此工具链接</a></p>`;
                if (child) body += `<p><a href="#${turn}-part-${parent}">上级工具调用</a></p>`;
                if (related) body += `<p>关联子步骤：${related}</p>`;
                body += options.includeTools ? toolPayload(part, image, block) || '<p class="muted">源记录未保存输入或输出。</p>'
                    : '<p class="muted">此导出未包含工具输入和输出。</p>';
                const badge = server ? `<span class="tool-state">${html(server)} · MCP</span>` : '';
                steps.push([slot, details(block, `${html(caption)} ${badge}<span class="tool-state">${status}</span>`, body, child ? 'tool child' : 'tool')]);
            } else if (kind === 'modelNotice') {
                yield `<p class="meta">${html(text(part))}${part.reason ? ` · ${html(text(part.reason))}` : ''}</p>`;
            } else if (['inlineReference', 'reference', 'textEditGroup'].includes(kind)) {
                const ref = reference(part.name || part.inlineReference || part.reference || part.uri);
                if (ref) yield `<p class="meta">${kind === 'textEditGroup' ? '文件编辑' : '引用'}：<code>${html(ref)}</code></p>`;
            } else if (['progressMessage', 'progressTaskSerialized', 'warning', 'confirmation'].includes(kind)) {
                const body = text(part.content || part.message || part.title);
                if (body) yield details(block, '进度或提示', md(body));
            } else yield `<p class="meta">未转换的 VS Code 组件：${html(kind)}</p>`;
        }
        if (steps.length) yield flush();
        if (fragments.length) yield md(fragments.join(''));
        const error = text(record(req.result).errorDetails);
        if (error) yield details(`${turn}-error`, '回复出错', md(error));
        if (!parts.length) yield '<p class="muted">没有保存的回复内容。</p>';
        yield '</div></article>\n';
    }
    yield `<footer class="end-note muted">记录结束 · ${turns.length} 轮对话</footer></main></div><script>${interaction}</script></body></html>\n`;
}

export async function exportHtml(source: string, destination: string, options: ExportOptions = {}): Promise<void> {
    if (extname(destination).toLowerCase() !== '.html') throw new Error('输出路径必须以 .html 结尾。');
    const session = await loadSession(source);
    const output = await open(destination, 'wx');
    try {
        await pipeline(Readable.from(renderSession(session, options)), output.createWriteStream());
    } catch (error) {
        await output.close().catch(() => {});
        await unlink(destination).catch(() => {});
        throw error;
    }
}