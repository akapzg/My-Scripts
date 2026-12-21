---
name: outlook-graph
description: >-
  Manage personal Microsoft / Outlook.com mail, folders, inbox rules, master categories,
  contacts, and calendars via Microsoft Graph API using device-code OAuth.
  Use when the user asks to inspect, search, organize, categorize, move, delete, or clean up
  Outlook emails, folders, rules, contacts, or calendars.
version: 1.0.0
author: akapzg
license: MIT
platforms: [windows, linux, macos]
metadata:
  hermes:
    tags: [outlook, microsoft-graph, email, calendar, contacts]
    related_skills: []
---

# Outlook Graph

Manage personal Outlook.com mailboxes through Microsoft Graph using a stdlib-only Python CLI (`scripts/outlook_graph.py`) and device-code OAuth. No client secret and no third-party pip packages are required.

## Setup

1. Copy or install the entire `outlook-graph` directory (`SKILL.md`, `scripts/`, `references/`) into your agent's skills directory (for Antigravity global: `~/.gemini/config/skills/outlook-graph/`; for Hermes: `~/.hermes/skills/outlook-graph/`).
2. In Microsoft Entra (`App registrations` -> `New registration`), register a public client app:
   - **Supported account types**: `Personal accounts only`
   - **Redirect URI**: leave blank
   - Under **Authentication -> Advanced settings**: set **Allow public client flows** to `Yes` and save.
   - Copy the **Application (client) ID**. Do NOT create a client secret.
3. Create `~/.config/outlook-graph/config.json` (or override the directory with `OUTLOOK_GRAPH_CONFIG_DIR`):

   ```json
   {
     "client_id": "<YOUR_APPLICATION_CLIENT_ID>",
     "tenant": "consumers"
   }
   ```

   Never commit `config.json`, `device_auth.json`, or `token.json` to any repository.
4. Verify local state without network writes or leaking secrets:

   ```sh
   python scripts/outlook_graph.py check
   ```

5. If unauthenticated or missing scopes, run `auth-start` and ask the user to complete the device login in their browser, then run `auth-complete`:

   ```sh
   python scripts/outlook_graph.py auth-start
   python scripts/outlook_graph.py auth-complete --timeout 30
   ```

   Default scopes: `offline_access User.Read Mail.ReadWrite MailboxSettings.ReadWrite Contacts.ReadWrite Calendars.ReadWrite` (does **not** request `Mail.Send`).

## Workflow & Safety Rules

1. **Read-only audit first**: Always inspect before modifying (`folders list`, `messages list`, `rules list`, `contacts list`, `calendars list`) and present a clear plan with exact counts before moving or changing anything.
2. **Back up before bulk edits**: Run `rules backup <path>` before replacing rules, and pass `--manifest <path>` on `messages move` so every move records both `old_id` and `new_id` for rollback.
3. **Confirm destructive actions**: Always ask explicit user confirmation before deleting messages, contacts, or folders — especially with `--permanent`.
4. **Never expose secrets**: Never print or log `access_token`, `refresh_token`, or `device_code`.
5. **Know Graph quirks**: Before writing rules, batch-moving messages, hiding empty folders, or permanently purging deleted contacts, read [Graph Pitfalls](references/graph-pitfalls.md).

## Common Commands

All commands run relative to the skill directory (replace `python` with `python3` on Linux/macOS if needed):

```sh
# Auth & status
python scripts/outlook_graph.py check
python scripts/outlook_graph.py auth-start [--scope "offline_access User.Read Mail.Read"]
python scripts/outlook_graph.py auth-complete [--timeout 30]

# Folders (PR_ATTR_HIDDEN supported for hide/unhide)
python scripts/outlook_graph.py folders list [--include-hidden]
python scripts/outlook_graph.py folders create "Folder Name"
python scripts/outlook_graph.py folders rename <folder_id> "New Name"
python scripts/outlook_graph.py folders hide <folder_id>
python scripts/outlook_graph.py folders unhide <folder_id>
python scripts/outlook_graph.py folders delete <folder_id> [--force]

# Messages
python scripts/outlook_graph.py messages list [--folder inbox] [--limit 100] [--unread-only]
python scripts/outlook_graph.py messages move --dest "Archive" --id <id1> <id2> [--mark-read] [--manifest move_manifest.json]
python scripts/outlook_graph.py messages delete --ids-file ids.json [--permanent]

# Inbox rules & master categories
python scripts/outlook_graph.py rules list
python scripts/outlook_graph.py rules backup rules_backup.json
python scripts/outlook_graph.py rules create --json-file rule.json
python scripts/outlook_graph.py rules delete <rule_id>
python scripts/outlook_graph.py categories list
python scripts/outlook_graph.py categories create "Action Required" preset0

# Contacts & calendars
python scripts/outlook_graph.py contacts folders
python scripts/outlook_graph.py contacts list [--folder-id <folder_id>]
python scripts/outlook_graph.py contacts delete --ids-file ids.json [--folder-id <folder_id>] [--permanent]
python scripts/outlook_graph.py calendars list
python scripts/outlook_graph.py calendars events [--calendar-id <calendar_id>] [--limit 100]
```

## Verification

- After any bulk move or folder rename, re-run `folders list` and confirm item counts match expectations.
- After creating or updating rules, re-run `rules list` and confirm every rule shows `isEnabled: true` and `hasError: false`.
