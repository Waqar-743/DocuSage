<p align="center">
  <img src="public/media/docusage-logo.png" alt="DocuSage logo" width="112" />
</p>

<h1 align="center">DocuSage Application</h1>

<p align="center">
  <strong>React 19, TypeScript and Tauri v2 desktop assistant with local search and optional external chat.</strong>
</p>

<p align="center">
  <a href="https://waqar-743.github.io/DocuSage/">Website</a>
  &nbsp; | &nbsp;
  <a href="https://github.com/Waqar-743/DocuSage/releases/latest">Download Latest Release</a>
  &nbsp; | &nbsp;
  <a href="https://github.com/Waqar-743/DocuSage">Repository</a>
</p>

## Product Preview

<p align="center">
  <img src="public/media/desktop-dark.webp" alt="DocuSage dark mode desktop workspace" width="100%" />
</p>

<p align="center">
  <img src="public/media/desktop-models.webp" alt="DocuSage Offline models catalog" width="100%" />
</p>

Import and keyword search run locally. Built-in GGUF inference uses a separate worker. Saving an enabled service lets DocuSage send questions, earlier messages and text from attached files (sometimes whole documents) to that address. Existing 3.0.0 services get a one-time notice. Messages then go straight through unless you turn on **Ask me before every online message** in Settings → Online services. Backups are plaintext. See the root privacy section for network controls.

## v3 development status

The [progress report](docs/planning/PROGRESS.md) tracks release checks and the [desktop contract](docs/planning/FRONTEND_CONTRACT.md) describes available commands. The desktop interface is being integrated separately. Keep the original workspace when testing upgrades. Export newer conversations before going back to an earlier version. A prior version cannot see later edits or deletions in the new index.

For a PDF with missing text, check the flagged pages against the original. Run OCR with a trusted local tool and import a searchable copy. An empty search result cannot establish that a clause is absent.

## Quick Commands

```bash
npm install          # Install frontend dependencies
npm run dev          # Run website preview in browser (?desktop-preview=1 for desktop UI preview)
npm test             # Run Vitest unit & UI regression tests
npm run build        # Build production website
npm run build:desktop # Build desktop-only frontend bundle
npm run tauri dev    # Launch Tauri desktop app in dev mode
npm run tauri build  # Build native desktop installers
```

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Alt + Space` | Toggle Spotlight assistant globally |
| `Ctrl + K` | Open Command Palette |
| `Ctrl + N` | New chat |
| `Ctrl + Shift + V` | Quote clipboard into prompt |
| `Shift + -` / `Shift + +` | Increase / decrease window transparency (`Ctrl + Shift + +/-` while typing) |
| `Ctrl + /` | Open shortcuts modal |
| `Escape` | Close active modal or hide Spotlight |

For the full installation guide, privacy model, and architecture overview, see the [root README](../README.md).
