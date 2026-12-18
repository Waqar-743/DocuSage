# In-app updates

DocuSage checks for a new release on startup (after ~4 s) and every 6 hours.
When one exists, a small card offers **Update now**: the installer is downloaded,
its signature verified, installed in place (Windows NSIS, passive mode) and the
app restarts. Nothing needs to be uninstalled; chats, documents and models stay.
Users can also check manually in **Settings → About & Updates**.

## How it works

- `src-tauri/tauri.conf.json` → `plugins.updater` holds the **public** key and
  the endpoint `https://github.com/Waqar-743/DocuSage/releases/latest/download/latest.json`.
- `bundle.createUpdaterArtifacts: true` makes `tauri build` emit a `.sig` next
  to each installer.
- `.github/workflows/build-release.yml` signs the build with the
  `TAURI_SIGNING_PRIVATE_KEY` secret and uploads `latest.json` + `.sig` files
  with the release.
- If the signed manifest cannot be reached, the app falls back to the GitHub
  releases API and offers a one-click download of the installer instead.

## One-time setup (repository owner)

1. Add these repository secrets (Settings → Secrets and variables → Actions):
   - `TAURI_SIGNING_PRIVATE_KEY`: contents of the private key file
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: its password (empty if none)
2. Never commit the private key. If it is lost, generate a new pair with
   `npx tauri signer generate -w ~/.tauri/docusage.key`, put the new `.pub`
   contents into `plugins.updater.pubkey`, and ship that release manually once.

## Releasing

Bump the version in `package.json`, `src-tauri/Cargo.toml` and
`src-tauri/tauri.conf.json`, add `docs/releases/vX.Y.Z.md`, and merge to
`main`. The **Auto Release on Version Bump** workflow then creates the
`vX.Y.Z` tag and publishes the release with its installers; no manual tag push
is needed. Pushing a tag yourself still works too. If the signing secret is
missing, the installers are still published, but in-app updates for that
release fall back to the Download update link.

## Previewing the UI

`npm run dev`, then open `http://localhost:1420/?desktop-preview&update-preview`
to simulate an available update in the browser.
