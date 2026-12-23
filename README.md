# Chatfolio — Chat to HTML

Export saved Copilot conversations as standalone HTML. The document works offline and preserves Markdown, code highlighting and copying, embedded screenshots, and expandable tool steps. Tool inputs and outputs are optional.

1. Open **Chatfolio** in the VS Code Activity Bar.
2. In **Chat History**, click the export icon beside a session, or right-click it and choose **Export as HTML…**.
3. Choose whether to include tool receipts, then save the HTML.

The menu belongs to the **Chatfolio sidebar**, not the built-in Copilot chat list. Chat History shows top-level question titles and relative dates; derived child sessions are hidden. No proposed API, Python, sign-in, or network request is required by Chatfolio. **Open Session File…** accepts a saved VS Code `.json` / `.jsonl` or Copilot CLI `events.jsonl`. Sessions with no locally saved data cannot be exported.

## Copilot 聊天记录导出

打开 VS Code 活动栏的 **Chatfolio**，在「聊天记录」列表点会话旁的导出按钮，或右键选择「导出为 HTML…」。导出的单文件可以离线打开。列表显示顶级提问名称和相对日期，不显示派生的子会话。列表基于当前配置下的本地会话，格式可能随 Copilot 更新；列表中找不到时可直接打开会话文件。

打开 Chatfolio 时仅在本机读取会话索引和标题；导出时读取你选择的会话正文。不上传、不执行聊天里的命令、不覆盖现有文件。用户正文、回复和截图也可能包含敏感信息；在分享前请检查。Chatfolio is an independent extension, not affiliated with GitHub or Microsoft.

## Build from source

From the repository root, using Node.js 22 or newer:

```powershell
npm --prefix vscode-chat-html ci
npm --prefix vscode-chat-html test
npm --prefix vscode-chat-html run package
```

Build output and VSIX go under `target/` (ignored by Git). Use **Extensions: Install from VSIX…** to install the generated package. The exporter runs in the desktop VS Code extension host; VS Code for the Web is not supported.