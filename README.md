![Introducing VOLT](https://github.com/VoltLabs-Research/docs.voltcloud.dev/blob/main/public/assets/getting-started/introducing-volt.png?raw=true)

## Self-hosting

Run the full VOLT stack on your own machine. Requires `docker`, `node`, and `curl`.

**Deploy** (interactive — prompts for host, account, team, and cluster):

```bash
curl -fsSL https://raw.githubusercontent.com/voltlabs-research/volt/main/packages/apps/desktop/scripts/deploy.sh | bash
```

**Update** an existing deployment to the latest release (keeps your data):

```bash
curl -fsSL https://raw.githubusercontent.com/voltlabs-research/volt/main/packages/apps/desktop/scripts/deploy.sh | bash -s -- --update
```

### Desktop app

Prefer a one-click setup? Download the desktop app. It runs the whole stack in its window, the same WebAssembly build the browser runs, with no Docker, database or other dependencies to install, and keeps your workspace on your computer:

| System | Download |
|---|---|
| Windows (x64) | [VOLT-Desktop-Windows-x64.exe](https://github.com/VoltLabs-Research/VOLT/releases/latest/download/VOLT-Desktop-Windows-x64.exe) |
| macOS (Apple silicon) | [VOLT-Desktop-macOS-arm64.dmg](https://github.com/VoltLabs-Research/VOLT/releases/latest/download/VOLT-Desktop-macOS-arm64.dmg) |
| Linux (x86_64, any distro) | [VOLT-Desktop-Linux-x86_64.AppImage](https://github.com/VoltLabs-Research/VOLT/releases/latest/download/VOLT-Desktop-Linux-x86_64.AppImage) |
| Debian, Ubuntu (amd64) | [VOLT-Desktop-Linux-amd64.deb](https://github.com/VoltLabs-Research/VOLT/releases/latest/download/VOLT-Desktop-Linux-amd64.deb) |

Every link is the latest release. The Windows installer and the AppImage update themselves. On macOS, and with the `.deb` (`sudo apt install ./VOLT-Desktop-Linux-amd64.deb`), install the next release over the old one. Older versions are on the [releases page](https://github.com/VoltLabs-Research/VOLT/releases).

The installers are not signed yet. On macOS, open the app the first time with right-click → **Open**; on Windows, choose **More info** → **Run anyway** if SmartScreen stops it. An AppImage needs to be made executable first: `chmod +x VOLT-Desktop-Linux-x86_64.AppImage`.

For full documentation, visit [docs.voltcloud.dev](https://docs.voltcloud.dev).