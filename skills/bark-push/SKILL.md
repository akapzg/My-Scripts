---
name: bark-push
description: "Use when asked for Bark alerts. Use the saved endpoint."
version: 1.0.0
author: akapzg, Hermes Agent
license: MIT
platforms: [linux, macos]
metadata:
  hermes:
    tags: [notifications, bark]
    related_skills: []
---

# Bark Push

## When to Use

Use this skill when the operator asks to send a Bark notification or integrate a service with Bark (e.g. 「接入我的 Bark 推送」). Only send or configure notifications within the operator's request. Loading this skill never sends anything.

## Setup / 配置

1. Copy or install the entire `bark-push` directory, including `scripts/` and `references/`, into the agent's skills directory. In Hermes, use `~/.hermes/skills/bark-push/` on the default profile. Enable auto-load in your agent separately if desired; preserve existing entries.
2. On the machine and under the user that runs the sender, create `~/.config/hermes-bark/bark-url` (owned by that user, mode `0600`). Store one line: the HTTPS device endpoint shown by your Bark app, with no message path or query (e.g. `https://bark.example.invalid/YOUR_DEVICE_KEY`). Use your configured server, whether public or self-hosted. Provision the actual address through a secret manager or a private local editor; this repository intentionally ships no credentials.
3. From the installed skill directory run `python3 scripts/bark_send.py --check`. This validates the local credential without network access or sending a notification.

## Send / 发送

Use `terminal` to invoke `scripts/bark_send.py` with a JSON object on stdin. Read [Bark API](references/bark-api.md) for format examples, fields, and compatibility. Never put the actual device URL or key in chat, command arguments, repo files, or request logs. If the credential is missing, don't guess or silently choose a different server.

```sh
printf '%s\n' '{"title":"Bark test / 测试","body":"Test notification / 不是故障告警","group":"Operations"}' | python3 scripts/bark_send.py
```

For service integration, provision the device endpoint with the service's credential mechanism (e.g. systemd `LoadCredential=` with a root-only source) and test from the machine sending the alert. Use state transitions to avoid repeated alerts; include the source, target, and time. Label reachability failures as such rather than claiming a crash. Never create a production outage to test delivery.

Verify HTTP 200 and JSON `code: 200` before reporting server acceptance; this does not prove the phone displayed the message.
