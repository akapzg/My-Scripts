# AGENTS.md

Repository index and maintenance guardrails for `akapzg/My-Scripts` (public GitHub repo).

## Repository Map

| Path | Purpose | Status |
| --- | --- | --- |
| `Bing-Rewards-Script.user.js` | Tampermonkey script for Microsoft Rewards (`v2.0.21`) | Path frozen (raw `@updateURL`) |
| `youtube-immersive-enhancer.user.js` | Tampermonkey script for YouTube playback & ad/UI cleanup (`v1.7.1`, PC & iPad Safari desktop mode) | Path frozen (raw `@updateURL`) |
| `ChinaGov.list` | Proxy rule list for mainland government/civic domains (referenced by `shadowrocket_rules.conf`) | Path frozen (subscription URL) |
| `shadowrocket_rules.conf` | Shadowrocket configuration & routing rules (references `ChinaGov.list`) | Path frozen (subscription URL) |
| `rules/nikki.yaml` | Unified OpenWrt Nikki (Mihomo) configuration (references `ChinaGov.list`) | Path frozen (subscription URL) |
| `rules/substore-mihomo.yaml` | Sub-Store Cloudflare Mihomo rule template (synced with `rules/nikki.yaml`) | Active template |
| `openwrt-docker-firewall-guide/` | OpenWrt Docker firewall deployment guide | Multi-file guide |
| `skills/` | Agent skills (`bark-push`, `i-have-adhd`, `outlook-graph`) | Skill packages |
| `docs/` | Per-project maintenance & handoff docs | Active docs |

## Hard Guardrails

1. **Freeze published paths**: NEVER move or rename existing root-level `.user.js`, `.list`, or `.conf` files. External Tampermonkey `@updateURL` headers and proxy subscriptions hardcode their raw GitHub URLs.
2. **Scoped commits only**: Always inspect `git status --short` and `git add` only the files modified for the current task. Never delete or reformat unrelated files.
3. **Public repository hygiene**: NEVER commit internal IPs, hostnames, passwords, cookies, tokens, Bark device URLs, airport subscription URLs, self-hosted node addresses/UUIDs/keys (keep `shadowrocket_rules.conf` `[Proxy]` empty), or personal account notes.
4. **Userscript release hygiene**: Whenever editing any `.user.js` file, always bump `// @version` (otherwise Tampermonkey / iPad Safari `@updateURL` will not detect updates) and run a JS syntax check (`node --check <file>` when Node is available).

## Placement Policy for New Scripts & Assets

- **New single-file scripts** (`.user.js`, `.sh`, `.py`): place under `scripts/<name>.<ext>`.
- **New multi-file mini-projects or guides**: create a dedicated folder `<project-name>/` (matching `openwrt-docker-firewall-guide/`).
- **New proxy rule files** (`.list`, `.conf`, `.yaml`): place under `rules/<name>.<ext>`.
- **New Agent skills**: place under `skills/<skill-name>/SKILL.md`.
- **New maintenance docs**: place under `docs/<project-name>.md` only for actively maintained or complex projects; one-off scripts should document usage in header comments.
- **Freeze on publish**: Once a new `.user.js` or rule file is published with a raw subscription/`@updateURL`, freeze its path and add 1 row to the Repository Map above.

## On-Demand Project Docs

- Before editing `Bing-Rewards-Script.user.js`, read [`docs/bing-rewards.md`](docs/bing-rewards.md).
- Before editing `shadowrocket_rules.conf` or `ChinaGov.list`, read [`docs/shadowrocket.md`](docs/shadowrocket.md).
- Before editing `rules/nikki.yaml` or `rules/substore-mihomo.yaml`, read [`docs/nikki.md`](docs/nikki.md).
- Before editing `youtube-immersive-enhancer.user.js`, read [`docs/youtube-immersive-enhancer.md`](docs/youtube-immersive-enhancer.md).
- For all other files, follow the file's own header comments and conventions.

## Private Ops Storage (Google Drive — Restricted)

- **Folder**: `My-Scripts` — https://drive.google.com/drive/folders/1--GOwNxbpY8SAUxPcrG0T57zDMghkjtg (owner-only restricted access).
- **Contents**: `Bing-Rewards-Private-Ops.md` (Docker Chromium setup, host `crontab` trigger script, private host/account notes).
- **Rule**: Access or update this folder only when working on private deployment/scheduling; NEVER copy private values back into this public repository.
