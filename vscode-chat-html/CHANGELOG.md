# Changelog

## 0.4.0

- Document the optional Chatfolio CLI for AI agents and scripts to list local sessions and export HTML without starting VS Code.
- Distribute a separate Windows x64 portable CLI through GitHub Releases. The extension sidebar workflow and runtime requirements are unchanged.

## 0.3.0

- Show locally saved Copilot CLI sessions, including those hosted by VS Code or started outside the current workspace.
- Reuse the visible title from VS Code's Sessions list when it matches a local CLI transcript, with local metadata and event-file fallbacks.
- Show a terminal icon and `CLI` label for Copilot CLI, and a speech-bubble icon for ordinary VS Code chats.

## 0.2.2

- Match the built-in chat list more closely by showing indexed question titles and relative dates without session ID suffixes.
- Hide derived child sessions from Chat History while keeping their top-level conversations available for export.

## 0.2.1

- Add a dedicated Marketplace icon for chat transcripts. The activity bar icon is unchanged.

## 0.2.0

- Added a Chatfolio sidebar with inline and right-click HTML export.
- Uses stable VS Code extension APIs; no proposed API flags or Python are required.
- Supports saved VS Code and Copilot CLI sessions, offline screenshots, syntax highlighting, and optional tool receipts.