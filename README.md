<p align="center">
  <img src="DocuSage/src/assets/logo-mark.svg" alt="DocuSage logo" width="112" />
</p>

<h1 align="center">DocuSage</h1>

<p align="center">
  <strong>Ask your files. See the line the answer came from.</strong><br />
  A free Windows app that searches your documents on your own computer. Answer questions offline or choose an online service.
</p>

<p align="center">
  <a href="https://waqar-743.github.io/DocuSage/"><strong>Website</strong></a>
  &nbsp; | &nbsp;
  <a href="https://github.com/Waqar-743/DocuSage/releases/latest"><strong>Download Latest Release</strong></a>
  &nbsp; | &nbsp;
  <a href="DocuSage/docs/releases/v3.0.1.md"><strong>v3.0.1 Release Notes</strong></a>
  &nbsp; | &nbsp;
  <a href="DocuSage/docs/hidden-assistant-mode.md"><strong>Assistant Mode</strong></a>
</p>

<p align="center">
  <a href="https://github.com/Waqar-743/DocuSage/releases">
    <img src="https://img.shields.io/github/downloads/Waqar-743/DocuSage/total?style=for-the-badge&label=Total%20downloads&color=2436B8" alt="Total downloads" />
  </a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Tauri-v2-132f5f?logo=tauri&logoColor=white" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/React-19-168263?logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/Rust-2021-17181b?logo=rust&logoColor=white" alt="Rust 2021" />
  <img src="https://img.shields.io/github/v/release/Waqar-743/DocuSage?color=168263" alt="Latest release" />
</p>

---

## Quick Start (3 Easy Steps)

1. **Install DocuSage:** Download the latest Windows `.exe` or `.msi` installer from [**GitHub Releases**](https://github.com/Waqar-743/DocuSage/releases/latest) and run it.
2. **Choose your AI:**
   - **Local inference** runs with a compatible GGUF model. A new download requires network access. Only catalog entries with pinned checksums can be downloaded.
   - **External chat** requires an enabled profile under **Settings → Online services**. Check the endpoint before saving credentials. Model availability depends on the provider and account.
3. **Ask your files:** Drop a file into the window, or click **Add files**, and start asking questions! Press `Alt+Space` anytime to toggle DocuSage, or `Shift + -` / `Shift + +` to adjust window transparency while reading.

---

## Inside DocuSage

<p align="center">
  <img src="DocuSage/src/site/assets/app-answer.webp" alt="An answer in DocuSage with its quoted passages in the Sources panel" width="100%" />
</p>

### Find passages across your files

<p align="center">
  <img src="DocuSage/src/site/assets/app-find.webp" alt="Find in files showing matching passages with page and line" width="100%" />
</p>

### Optional review with “Ask me before every online message” turned on

<p align="center">
  <img src="DocuSage/src/site/assets/app-approve.webp" alt="The review window listing everything an online request contains" width="100%" />
</p>

### Dark theme

<p align="center">
  <img src="DocuSage/src/site/assets/app-answer-dark.webp" alt="DocuSage in the dark theme" width="100%" />
</p>

---

## Key Features

- **Built-in inference** runs compatible GGUF models in a separate llama.cpp worker. Available memory determines the context limit.
- **Provider profiles** support Gemini, OpenAI, Anthropic, Ollama, LM Studio, OpenRouter and custom OpenAI-compatible endpoints. Check model access with the configured provider.
- **Local passage search:** Drag and drop PDFs, Markdown, TXT, CSV, JSON, HTML, and source code (up to 50 MB). Small single-passage files may use Full Context. Larger files use SQLite FTS5 keyword search. Local semantic packs are disabled.
- **Find and compare:** Search passages across every file, or line up matching passages from two files.
- **Optional review** — Turn on **Ask me before every online message** in Settings → Online services to see each request, leave out earlier messages or cancel.
- **Instant Transparency & 8 High-Contrast Themes:** Switch between 8 solid themes (Obsidian Dark, Studio Light, Cream, Navy Blue, Graphite Dark, Warm Paper, Rose Quartz, Deep Ocean) and tap `Shift + -` / `Shift + +` to adjust whole-app transparency over any window.
- **Clean, Organized Workspace:** Manage conversations in folders, delete chats in one click from the sidebar or chat header, branch any message, compare 2–4 models side-by-side, and search across all chat history.
- **Cursor-Summoned Spotlight & System Tray:** Launch quietly to the tray and summon DocuSage at your cursor with `Alt+Space`.

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Alt + Space` | Summon / hide DocuSage globally (configurable) |
| `Ctrl + K` | Open Command Palette (switch models, themes, or chats) |
| `Ctrl + N` | Start a new chat |
| `Ctrl + Shift + F` | Find in files |
| `Ctrl + Shift + V` | Quote clipboard directly into the prompt |
| `Shift + -` | Increase app transparency (or `Ctrl + Shift + -` while typing) |
| `Shift + +` | Decrease app transparency (or `Ctrl + Shift + +` while typing) |
| `Ctrl + /` | View all keyboard shortcuts |
| `Enter` / `Shift + Enter` | Send message / add a new line |
| `Escape` | Close active modal or hide Spotlight to tray |

---

## Security and privacy

### Verify a Windows download

Download the installer and `SHA256SUMS.txt` from the [same GitHub release](https://github.com/Waqar-743/DocuSage/releases/latest). In PowerShell, open the download folder and run these commands, replacing the example filename with yours.

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath .\DocuSage_3.0.1_x64-setup.exe
Get-Content -LiteralPath .\SHA256SUMS.txt
```

Compare all 64 characters with the entry for your exact filename. Letter case does not matter. If the hashes differ, do not run the installer. A match checks the download against the release files. It does not verify the publisher's identity.

### What stays on your device

- Import and keyword search run locally. Built-in GGUF chat runs on this device. Strict offline mode blocks provider requests including loopback, discovery, downloads, external links and update checks. Other modes allow these network features.
- Saving an enabled online service lets DocuSage send questions, earlier messages, file names and text from attachments (sometimes **whole documents**) to that address. Chat shows the host. Messages go straight through by default in every chat, even after you restart. The service’s retention rules apply. Keys stay in the OS keyring.
- For services already set up in 3.0.0, DocuSage asks once before the first send. A new address needs new permission. You can turn on review for every message in Settings → Online services.
- Local databases and exported backups can contain plaintext paths, questions and quotations. Removing a library entry leaves the original file, chat history and independent backups in place.

---

## Architecture

```mermaid
flowchart LR
    UI[React 19 + TypeScript UI] --> CMD[Tauri v2 Commands]
    CMD --> RUST[Rust Backend]

    DOC[36 File Formats] --> PARSE[Local Extraction & Chunking]
    PARSE --> DB[(SQLite FTS5 and source revisions)]
    QUESTION[User Question] --> SEARCH[Scoped keyword search]
    DB --> SEARCH
    SEARCH --> CONTEXT[Selected Local Context]

    CONTEXT --> LOCAL[Isolated llama.cpp Worker + GGUF]
    CONTEXT --> CHECK[Check service and address permission]
    CHECK --> |Default| REMOTE[Configured provider]
    CHECK --> |Review enabled| REVIEW[Review full request]
    REVIEW --> |Send| REMOTE
    LOCAL --> STREAM[Streamed Answer + Citations]
    REMOTE --> STREAM
    STREAM --> UI

    TRAY[System Tray + Alt+Space] --> UI
```

---

## Build From Source

### Prerequisites

- Windows 10/11, Linux, or macOS
- [Node.js 22.22.2+ or 24.15+](https://nodejs.org/) and npm
- [Rust stable toolchain](https://www.rust-lang.org/tools/install)
- On Windows: [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) (Desktop development with C++) and [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)

```bash
git clone https://github.com/Waqar-743/DocuSage.git
cd DocuSage/DocuSage
npm ci
npm run tauri dev
```

Build production installers:

```bash
cd DocuSage/DocuSage
npm run tauri build
```

Run tests:

```bash
cd DocuSage/DocuSage
npm audit           # Check locked npm dependencies, including build and test tools
npm test            # Frontend Vitest suite
npm run test:web    # Playwright website + accessibility checks
```

---

## Project Structure

```text
DocuSage/
|-- .github/workflows/
|   |-- pages.yml                 # Website build, Playwright verification & GitHub Pages deploy
|   |-- release.yml               # Tag-triggered Windows installer build & GitHub Release publish
|   `-- build-release.yml         # Portable x64 Windows build, GGUF selftest & installer checks
|-- DocuSage/
|   |-- docs/releases/            # Versioned release notes
|   |-- src/
|   |   |-- App.tsx               # Desktop application root
|   |   |-- components/           # Chat, Dashboard, Spotlight, Settings & common UI
|   |   |-- lib/                  # API bridge, model catalog, themes, markdown & migration
|   |   |-- stores/               # Zustand stores (chat, documents, providers, UI)
|   |   `-- site/                 # Public product website and screenshots
|   `-- src-tauri/src/            # Rust backend (assistant, providers, SQLite RAG, isolated llama.cpp worker)
`-- README.md
```
