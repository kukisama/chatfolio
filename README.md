# Chatfolio — Chat to HTML

Export saved Copilot conversations as standalone HTML. The document works offline and preserves Markdown, code highlighting and copying, embedded screenshots, and expandable tool steps. Tool inputs and outputs are optional.

| Choose your workflow | Where to get it |
| --- | --- |
| **VS Code extension** — select a conversation and export in the sidebar | [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=KukisamaTeam.chatfolio) |
| **Chatfolio CLI** — let an AI agent or script list local sessions and export by exact ID to HTML without opening VS Code | [GitHub Releases](https://github.com/kukisama/chatfolio/releases) · [CLI usage](cli/README.md) |

The two downloads are separate. The extension does not require the CLI or a separate Node.js install. When available in Releases, `chatfolio-cli-win-x64.zip` includes Node.js: extract the whole folder and run `chatfolio.cmd`.

## VS Code quick start

1. Open **Chatfolio** in the VS Code Activity Bar.
2. In **Chat History**, click the export icon beside a session, or right-click it and choose **Export as HTML…**.
3. Choose whether to include tool receipts, then save the HTML.

The menu belongs to the **Chatfolio sidebar**, not the built-in Copilot chat list. Chat History shows top-level VS Code chats and locally saved Copilot CLI sessions, including CLI sessions hosted by VS Code and sessions started in another folder. When available, CLI entries use the title from the built-in Sessions list. Look for the terminal icon and `CLI` label; ordinary VS Code chats use a speech-bubble icon. Derived VS Code child sessions are hidden. No proposed API, Python, sign-in, or network request is required by Chatfolio. **Open Session File…** accepts a saved VS Code `.json` / `.jsonl` or Copilot CLI `events.jsonl`. Sessions without local transcripts cannot be exported.

## Copilot 聊天记录导出

打开 VS Code 活动栏的 **Chatfolio**，在「聊天记录」列表点会话旁的导出按钮，或右键选择「导出为 HTML…」。导出的单文件可以离线打开。普通 VS Code 聊天使用气泡图标；Copilot CLI 会话使用终端图标和 `CLI` 标签，包括由 VS Code 托管、从其他文件夹启动的本地会话。CLI 条目优先使用内置「会话」列表的标题；没有本地日志的会话不会出现在导出列表中。派生的 VS Code 子会话不会重复显示。列表中找不到时，也可以直接打开本地会话文件。

打开 Chatfolio 时仅在本机读取会话索引和标题；导出时读取你选择的会话正文。不上传、不执行聊天里的命令、不覆盖现有文件。用户正文、回复和截图也可能包含敏感信息；在分享前请检查。Chatfolio is an independent extension, not affiliated with GitHub or Microsoft.

## 命令行：方便 AI 批量导出

从 [GitHub Releases](https://github.com/kukisama/chatfolio/releases) 获取 Windows x64 便携包（若该版本已提供），完整解压即可用，不必安装 VS Code 或 Node.js。AI 可以先用 `chatfolio.cmd list --json` 找到本地会话 ID，再用 `chatfolio.cmd export` 指定会话和输出目录；每个会话保留为一份独立 HTML。[参数与示例](cli/README.md)包含按 ID 批量导出、按日志文件导出和 JSON 文件清单。CLI 默认不导出工具载荷，但不会脱敏聊天正文或截图，分享前仍需检查。

## Build from source

From the repository root, using Node.js 22 or newer:

```powershell
npm --prefix vscode-chat-html ci
npm --prefix vscode-chat-html test
npm --prefix vscode-chat-html run package
```

Build output and VSIX go under `target/` (ignored by Git). Use **Extensions: Install from VSIX…** to install the generated package. The exporter runs in the desktop VS Code extension host; VS Code for the Web is not supported.

## Release the extension and CLI together

Use the same source revision and release version for both downloads, but build and distribute them separately:

1. Install build dependencies and run the tests and VSIX packaging commands above.
2. Build the Windows x64 CLI with `pwsh -NoProfile -File cli/package-win.ps1`. Extract the ZIP into a fresh folder and smoke-test `list --json` and an HTML export with no system Node on `PATH`.
3. Check that the VSIX contains no CLI or bundled Node runtime. Publish the VSIX to Marketplace, and attach `target/chatfolio-cli-win-x64.zip` to the corresponding GitHub Release with its SHA-256. Only list platforms actually built and tested.