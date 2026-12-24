import * as vscode from 'vscode';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { formatRelativeTime, listHistory, type HistoryItem } from './history.ts';

const zh = /^zh(?:-|$)/i.test(vscode.env.language);
const ui = (english: string, chinese: string) => zh ? chinese : english;

class SessionItem extends vscode.TreeItem {
    constructor(readonly entry: HistoryItem) {
        super(entry.title);
        this.id = `${entry.kind}:${entry.id}`;
        this.contextValue = 'chatfolio.session';
        const cli = entry.kind === 'cli';
        this.iconPath = cli
            ? new vscode.ThemeIcon('terminal', new vscode.ThemeColor('terminal.ansiGreen'))
            : new vscode.ThemeIcon('comment-discussion');
        const relative = formatRelativeTime(entry.modified, Date.now(), vscode.env.language);
        this.description = `${cli ? 'CLI · ' : ''}${relative}`;
        this.tooltip = `${entry.title}\n${cli ? 'Copilot CLI' : ui('VS Code Chat', 'VS Code 聊天')} · ${new Date(entry.modified).toLocaleString(vscode.env.language)}`;
    }
}

export function activate(context: vscode.ExtensionContext): void {
    const changed = new vscode.EventEmitter<void>();
    const view = vscode.window.createTreeView('chatfolio.sessions', {
        treeDataProvider: {
            onDidChangeTreeData: changed.event,
            getTreeItem: (item: SessionItem) => item,
            getChildren: async () => {
                try {
                    const folders = (vscode.workspace.workspaceFolders ?? []).filter(folder => folder.uri.scheme === 'file');
                    return (await listHistory(context, folders.map(folder => folder.uri.fsPath))).map(entry => new SessionItem(entry));
                } catch {
                    void vscode.window.showWarningMessage(ui('Chatfolio could not list local sessions. You can open a session file directly.', 'Chatfolio 无法列出本地会话。可直接打开会话文件。'));
                    return [];
                }
            },
        },
    });
    const save = async (source: string, label: string, id?: string) => {
        try {
            const mode = await vscode.window.showQuickPick([
                { label: ui('Messages and tool steps only', '仅正文和工具步骤'), full: false },
                { label: ui('Include tool inputs and outputs', '包含工具输入和输出'), description: ui('Review sensitive data before sharing', '分享前请检查敏感数据'), full: true },
            ], { title: ui('Export as HTML', '导出为 HTML'), placeHolder: label });
            if (!mode) return;
            const title = label.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').slice(0, 80).replace(/[. ]+$/, '') || 'chat';
            const destination = await vscode.window.showSaveDialog({
                title: ui('Save Chat as HTML', '保存聊天为 HTML'),
                defaultUri: vscode.Uri.file(join(homedir(), `${title}${id ? '-' + id.slice(-8) : ''}.html`)),
                filters: { HTML: ['html'] },
            });
            if (!destination) return;
            if (destination.scheme !== 'file') throw new Error(ui('Choose a local file.', '请选择本机文件。'));

            await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: ui('Exporting chat…', '正在导出聊天…') }, async () => {
                const { exportHtml } = await import('./render.ts');
                await exportHtml(source, destination.fsPath, { includeTools: mode.full });
            });
            const open = ui('Open HTML', '打开 HTML');
            if (await vscode.window.showInformationMessage(ui('Chat exported as HTML.', '聊天已导出为 HTML。'), open) === open) await vscode.env.openExternal(destination);
        } catch (error) {
            const message = (error as NodeJS.ErrnoException)?.code === 'EEXIST'
                ? ui('The destination already exists. Choose a new file.', '目标文件已存在，请选择新的文件名。')
                : error instanceof Error ? error.message : String(error);
            void vscode.window.showErrorMessage(`${ui('Export failed: ', '导出聊天失败：')}${message}`);
        }
    };
    context.subscriptions.push(changed, view,
        vscode.commands.registerCommand('chatfolio.refresh', () => changed.fire()),
        vscode.commands.registerCommand('chatfolio.exportSession', (item: unknown) => {
            if (item instanceof SessionItem) return save(item.entry.source, item.entry.title, item.entry.id);
        }),
        vscode.commands.registerCommand('chatfolio.openFile', async () => {
            const chosen = await vscode.window.showOpenDialog({ filters: { 'Chat session': ['json', 'jsonl'] }, canSelectMany: false });
            const source = chosen?.[0];
            if (source?.scheme === 'file') await save(source.fsPath, basename(source.fsPath).replace(/\.jsonl?$/i, ''));
        }));
}