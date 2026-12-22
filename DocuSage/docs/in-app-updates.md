# Updates

DocuSage asks GitHub for the newest release shortly after it starts and every
six hours. When there is one, a small card offers **Open download page**. You
run the installer yourself. Chats, files and models are kept. You can also
check in **Settings → About & updates**.

Offline-only mode turns these checks off.

## Why updates are not installed in place

Installing without asking is only safe when each release is signed. The signing
key is not set up for this repository, so the app links to the release page
instead. The release workflow already signs and verifies installers when the key
is present:

- `TAURI_SIGNING_PRIVATE_KEY`: contents of the private key file
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: its password, or empty

The matching public key is in `src-tauri/tauri.conf.json` under
`plugins.updater`. Never commit the private key.

## Releasing

1. Set the same version in `package.json`, `src-tauri/Cargo.toml` and
   `src-tauri/tauri.conf.json`.
2. Add `docs/releases/vX.Y.Z.md`.
3. Merge to `main`.

The **Auto Release on Version Bump** workflow creates the tag, builds and tests
both Windows installers, and publishes them with `SHA256SUMS.txt`.
