# Chatfolio — Chat to HTML

Export saved Copilot conversations as standalone HTML. The document works offline and preserves Markdown, code highlighting and copying, embedded screenshots, and expandable tool steps. Tool inputs and outputs are optional.

**Using an AI agent or script?** The repository also provides an optional [Chatfolio CLI](https://github.com/kukisama/chatfolio/tree/main/cli) to list local sessions and batch-export by ID without opening VS Code. When available, download `chatfolio-cli-win-x64.zip` from [GitHub Releases](https://github.com/kukisama/chatfolio/releases) and extract the whole folder. The Windows x64 ZIP includes its own runtime. The CLI is distributed separately and is not needed for this extension.

1. Open **Chatfolio** in the VS Code Activity Bar.
2. In **Chat History**, click the export icon beside a session, or right-click it and choose **Export as HTML…**.
3. Choose whether to include tool receipts, then save the HTML.

The menu belongs to the **Chatfolio sidebar**, not the built-in Copilot chat list. Chat History shows top-level VS Code chats and locally saved Copilot CLI sessions, including CLI sessions hosted by VS Code and sessions started in another folder. When available, CLI entries use the title from the built-in Sessions list. Look for the terminal icon and `CLI` label; ordinary VS Code chats use a speech-bubble icon. Derived VS Code child sessions are hidden. No proposed API, Python, sign-in, or network request is required by Chatfolio. **Open Session File…** accepts a saved VS Code `.json` / `.jsonl` or Copilot CLI `events.jsonl`. Sessions without local transcripts cannot be exported.

## Copilot 聊天记录导出

如果希望让 AI 或脚本自行导出，仓库另有 [Chatfolio CLI](https://github.com/kukisama/chatfolio/tree/main/cli)：可列出本地会话，按 ID 批量导出 HTML。Windows x64 免安装包若已发布，可从 [GitHub Releases](https://github.com/kukisama/chatfolio/releases) 下载。它不随本插件安装；在 VS Code 侧栏手动导出仍不需要 CLI 或单独安装 Node.js。

打开 VS Code 活动栏的 **Chatfolio**，在「聊天记录」列表点会话旁的导出按钮，或右键选择「导出为 HTML…」。导出的单文件可以离线打开。普通 VS Code 聊天使用气泡图标；Copilot CLI 会话使用终端图标和 `CLI` 标签，包括由 VS Code 托管、从其他文件夹启动的本地会话。CLI 条目优先使用内置「会话」列表的标题；没有本地日志的会话不会出现在导出列表中。派生的 VS Code 子会话不会重复显示。列表中找不到时，也可以直接打开本地会话文件。

打开 Chatfolio 时仅在本机读取会话索引和标题；导出时读取你选择的会话正文。不上传、不执行聊天里的命令、不覆盖现有文件。用户正文、回复和截图也可能包含敏感信息；在分享前请检查。Chatfolio is an independent extension, not affiliated with GitHub or Microsoft.

## Build from source

From the repository root, using Node.js 22 or newer:

```powershell
npm --prefix vscode-chat-html ci
npm --prefix vscode-chat-html test
npm --prefix vscode-chat-html run package
```

Build output and VSIX go under `target/` (ignored by Git). Use **Extensions: Install from VSIX…** to install the generated package. The exporter runs in the desktop VS Code extension host; VS Code for the Web is not supported.