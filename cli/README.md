# Chatfolio CLI

Use the CLI when an AI agent or script needs to select exact local chat sessions and export them without using the VS Code sidebar. Look for `chatfolio-cli-win-x64.zip` under the matching version in [GitHub Releases](https://github.com/kukisama/chatfolio/releases), or build it locally with the instructions below if no asset is available.

Optional, local-only companion to the VS Code extension. For the Windows x64 portable ZIP, extract the whole folder and run `chatfolio.cmd`; the required Node.js runtime is included. No installation, PATH changes, or running VS Code is needed. For the JS-only build, use Node.js **22.13 or later** on `PATH` and run `chatfolio.cmd` on Windows or `node chatfolio.cjs` on Linux or macOS. The JS bundle uses no VS Code API.

From the repository root, build with `npm --prefix vscode-chat-html ci` followed by `node cli/build.mjs`. The bundle is in `target/chatfolio-cli/` and is not part of the VSIX.

To build the Windows x64 portable ZIP instead, run `pwsh -NoProfile -File cli/package-win.ps1` after installing build dependencies. It verifies the official Node.js archive against the published SHA-256 checksum, includes its license, and writes `target/chatfolio-cli-win-x64.zip` separately from the VSIX.

Examples from the built folder (Windows):

```powershell
.\chatfolio.cmd list --json
.\chatfolio.cmd export --session 'cli:<id>' --session 'vscode:<id>' --out .\exports --json
.\chatfolio.cmd export --file .\events.jsonl --out .\chat.html
```

Quote paths with spaces; replace the example IDs before running. Specify `--workspace` with an absolute folder or `.code-workspace` path to filter VS Code history (Copilot CLI history remains global). Use `--user-data` for a nondefault VS Code `User` directory. Only locally saved sessions are exportable. Export accepts exact IDs, not titles or ID prefixes; use `cli:` or `vscode:` to resolve cross-source ambiguity.

For automation, read `sessions` from `list --json`, select the records you want, and pass each `kind:id` as a separate `--session` argument. Read the resulting `files` array from `export --json` for the exact output paths; do not infer file names from chat titles.

Batch export preserves the requested session order and writes one `<source>-<id>.html` per session. Existing files are never overwritten. `--json` writes a file manifest to stdout; runtime errors go to stderr with exit code 1, usage errors with exit code 2. If a later export fails, already completed files remain and the JSON manifest reports them as partial.

`--include-tools` opts in to tool inputs and outputs. Even without it, exported text and images may contain sensitive information; this command does **not** redact or publish anything. Review HTML before sharing. Source sessions are never modified.