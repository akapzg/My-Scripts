# Shadowrocket Config & ChinaGov Ruleset — Maintenance & Handoff Guide

## 1. Overview & Release Checklist

- **Target files** (paths frozen — do not move or rename):
  - `shadowrocket_rules.conf` (`update-url`: `https://raw.githubusercontent.com/akapzg/My-Scripts/main/shadowrocket_rules.conf`).
  - `ChinaGov.list` (referenced by `shadowrocket_rules.conf` via `https://raw.githubusercontent.com/akapzg/My-Scripts/main/ChinaGov.list`).
  - `rules/RiskControl.list` (shared with `rules/nikki.yaml`, referenced via `https://raw.githubusercontent.com/akapzg/My-Scripts/main/rules/RiskControl.list`).
- **Required release workflow**:
  1. Inspect `git status --short` and `git diff` before editing or committing.
  2. Verify `[General]`, `[Proxy]`, `[Proxy Group]`, `[Rule]`, `[Host]`, `[URL Rewrite]`, `[MITM]` headers remain intact, regex filters are valid, and `[Proxy]` contains **only** comments (no secrets or nodes).
  3. Stage **only** the files modified for the current task (`shadowrocket_rules.conf`, `ChinaGov.list`, and/or `rules/RiskControl.list`).
  4. Commit and push to `origin main`.
- **Post-push CDN cache notice**:
  - `raw.githubusercontent.com` returns `Cache-Control: max-age=300` (5-minute cache).
  - After pushing, remind the user to wait up to 5 minutes before tapping **Update** in Shadowrocket (or check **Edit Plain Text** in Shadowrocket to confirm the updated line has arrived).

## 2. Architecture

- **Public repo separation**:
  - `[Proxy]` stays empty/comment-only; subscription links and self-hosted nodes live exclusively in the user's Shadowrocket client.
- **Three-track `[Proxy Group]` design (two layers)**:
  - **Top layer (11 `select` business groups, ordered by usage frequency)**:
    - **核心高频**: `默认代理` (defaults to `延迟最低`, placed first with `select=0`; includes `DIRECT` for one-tap overseas/travel mode), `AI`, `风控服务` (both default to `自建节点` via `select=0`; high IP-purity, latency-tolerant services: `PayPal`, `Reddit`, plus shared `rules/RiskControl.list` covering `Amazon` retail domains and AU banking/shopping/gov `DOMAIN-SUFFIX` rules for `Wise`, `ING`, `ANZ`, Big 4 AU banks, `Coles`/`Flybuys`, `Woolworths`/`Everyday`, `AusPost`, `gov.au`).
    - **影音娱乐**: `YouTube`, `流媒体` (`Netflix`, `Disney+`, `Max`, `Spotify`), `TikTok` (all default to `默认代理` via `select=0`; `TikTok` also includes `DIRECT` for travel mode).
    - **回国服务 (default `DIRECT`)**: `政务服务` (fallback option `大陆节点`), `哔哩哔哩`.
    - **低频默认**: `苹果服务` (default `DIRECT`), `微软服务`, `游戏平台` (both default to `默认代理` via `select=0`).
  - **Bottom layer (9 node pools)**:
    - `延迟最低` (`url-test`): flat combined regex matching all self-hosted nodes (`(?i:^self-)`) + SG + JP + TW directly (HK excluded for TikTok compatibility; avoids nested `url-test` quirks).
    - `自建节点` (`select`): manually selects among self-hosted nodes matching `(?i)^self-`.
    - `大陆节点` (`select`): matches mainland return nodes while excluding `CN2`.
    - 6 airport region groups (`url-test`): `香港节点`, `台湾节点`, `日本节点`, `新加坡节点`, `澳洲节点`, `美国节点` (all exclude `^self-`).
  - Note: all `select` business groups except `哔哩哔哩` and `政务服务` include `自建节点` as an option.
- **Blacklist fallback `[Rule]` funnel (top-to-bottom, first match wins)**:
  1. **LAN & government priority**: `iab0x00/ProxyRules` `LAN.txt` + `DOMAIN-SUFFIX,ts.net` + `DOMAIN-SUFFIX,home.arpa` `-> DIRECT`, `ChinaGov.list -> 政务服务`.
  2. **自建纯净轨**: `iab0x00/ProxyRules` `AI.txt -> AI`, `Repcz/Tool` `PayPal.list` / `Reddit.list` + shared `rules/RiskControl.list` (Amazon retail + AU banking/shopping/gov domains) `-> 风控服务`.
  3. **机场高速轨 & mixed services**: `Repcz/Tool` `Netflix.list` / `Disney.list` / `HBO.list` (plus `litix.io`, `discomax.com`, `brightline.tv`) / `Spotify.list -> 流媒体`, `YouTube.list -> YouTube`, `TikTok.list -> TikTok`, `ACL4SSR/ACL4SSR` `SteamCN.list -> DIRECT` (above `Game.list`), `Game.list -> 游戏平台`, `Github.list -> 默认代理`, `Microsoft.list -> 微软服务`, `Apple.list -> 苹果服务`, `Bilibili.list -> 哔哩哔哩`.
  4. **Domestic direct fallback**: `iab0x00/ProxyRules` `cn_domain.txt -> DIRECT`, `GEOIP,CN,DIRECT`.
  5. **Final catch-all**: `FINAL,默认代理` (absorbs Telegram, WhatsApp, Google, Twitter, Facebook, etc. with auto-failover via `延迟最低`).
- **Special handling**:
  - `[Host]` pins `*.apple.com` and `*.icloud.com` to `server:system` for optimal domestic Apple CDN selection.
  - `[URL Rewrite]` + `[MITM]` are scoped strictly to `*.google.cn` (302 redirect from `g.cn` / `google.cn` to `www.google.com`).

## 3. Invariants & Pitfalls (Do Not Regress)

1. **Defaulting a `select` group to a sub-group**:
   - In Shadowrocket, `policy-select-name` does **not** reliably match sub-group names and silently falls back to index `0` on config update.
   - To default a `select` group to a sub-group (`默认代理 -> 延迟最低`, `AI/风控服务 -> 自建节点`, `流媒体/YouTube/TikTok/微软服务/游戏平台 -> 默认代理`), place that sub-group **first** in the candidate list and use `select=0` instead of `policy-select-name`.
2. **Self-hosted vs. airport node isolation & flat `延迟最低`**:
   - `延迟最低` uses a flat combined `policy-regex-filter` (`(?i:^self-)` + SG + JP + TW; HK excluded so `TikTok` can safely default to `默认代理`) rather than nested `url-test` groups for Shadowrocket compatibility.
   - `自建节点` uses `select` with `policy-regex-filter=(?i)^self-` (manual selection among all self-hosted nodes prefixed with `self-`, case-insensitive, so region-sensitive services do not auto-flap when traveling).
   - All 6 airport region groups (`香港节点`, `台湾节点`, `日本节点`, `新加坡节点`, `澳洲节点`, `美国节点`) **must** keep the negative lookahead excluding `^self-` (case-insensitive) so self-hosted nodes are never mixed into airport pools.
   - Use letter-only boundaries (`(?<![A-Za-z])CODE(?![A-Za-z])` / `(?<![a-z])au(?![a-z])` / `(?<![a-z])cn(?![a-z]|2)`) on ASCII region codes so numbered names like `AU01`/`CN01`/`HK01` match while uppercase words like `PLUS`/`NETWORK`/`CUSTOM`/`AUTO`/`CNN` do not.
   - `大陆节点` **must** keep `(?<![a-z])cn(?![a-z]|2)` so overseas `CN2` / `CN2 GIA` lines are excluded.
   - Never add bare single-character tokens (`|港`, `|日`, `|美`) to region regexes — they false-match unrelated node names (e.g., expiration/status lines).
3. **Latency test stability**:
   - Keep `interval=600,tolerance=50,timeout=5` on all `url-test` groups (never `tolerance=0`). A 50ms threshold prevents constant IP flapping and account risk-control triggers while staying responsive to outages.
4. **DNS hygiene**:
   - Keep `dns-server` DoH-only (`https://223.5.5.5/dns-query,https://1.12.12.12/dns-query`) for GeoIP/non-direct resolution.
   - Keep `dns-direct-system = true` so `DIRECT` domain rules use the current network/router DHCP DNS (preserving LAN router overrides and optimal local CDN selection).
   - Keep plain UDP resolvers in `fallback-dns-server` (`223.5.5.5,119.29.29.29,system`).
   - Never mix plain UDP IPs into `dns-server` — UDP almost always wins the race and defeats DoH.
5. **Rule order, active upstreams & iOS 50MB NetworkExtension memory limit**:
   - Keep `LAN.txt,DIRECT` (+ `DOMAIN-SUFFIX,ts.net,DIRECT`, `DOMAIN-SUFFIX,home.arpa,DIRECT`) at the very top of active `[Rule]` entries.
   - Keep `SteamCN.list,DIRECT` strictly **above** `Game.list,游戏平台` so domestic Steam downloads do not consume proxy traffic.
   - Do **not** revert to `blackmatrix7/ios_rule_script` (archived 2026-10-27).
   - Do **not** use `Repcz/Tool`'s `Lan.list` (its `IP-CIDR`/`IP-CIDR6` entries omit `no-resolve`, which would cause DNS leaks at the top of `[Rule]`) or `Repcz/Tool`'s `ChinaDomain.list` (contains `tiktok.com` and `USER-AGENT,TikTok*`).
   - Do **not** use an `Amazon.list` under `风控服务` that bundles `cloudfront.net`, `amazonaws.com`, or AWS `IP-CIDR` ranges — keep the explicit Amazon retail `DOMAIN-SUFFIX` rules in `rules/RiskControl.list`.
   - Keep total remote rule count compact to stay well inside iOS's 50MB NetworkExtension memory limit.
   - Do **not** re-add rule-sets already covered by `Game.list` (`Sony`, `Nintendo`, `Epic`, `Steam`) or `cn_domain.txt` (`NetEaseMusic`, `Baidu`, `DouBan`, `WeChat`, `Sina`, `Zhihu`, `XiaoHongShu`, `DouYin` when routed to `DIRECT`), and avoid re-adding default-proxy groups (`Google`, `Facebook`, `Twitter`, `Telegram`, `Global`) that are intentionally absorbed by `FINAL,默认代理`.
6. **Apple Continuity / Universal Clipboard & iCloud protection**:
   - Keep `skip-proxy` (`*.local`, RFC1918 ranges) and `tun-excluded-routes` (RFC1918, `169.254.0.0/16`, `224.0.0.0/4`, `ff02::fb/128`).
   - Keep `苹果服务` defaulting to `DIRECT` and `[Host]` `*.apple.com` / `*.icloud.com = server:system`.
   - **Never** add Apple or iCloud domains to `[MITM]`; keep `[MITM]` `hostname` scoped strictly to `*.google.cn`.
7. **`ChinaGov.list` deduplication**:
   - `DOMAIN-SUFFIX,gov.cn` already matches all `*.gov.cn` subdomains. Do **not** add redundant `*.gov.cn` entries or suffixes already matched by an existing `DOMAIN-KEYWORD`; only add non-`gov.cn` domains or `DOMAIN-KEYWORD` rules.
8. **Shadowrocket client behavior reminders**:
   - Rules and proxy groups only apply when Global Routing is set to **Config** (not Proxy).
   - Keep **Include All Networks** disabled in Shadowrocket Settings → Tunnel so AirDrop / Universal Clipboard peer-to-peer traffic is not blocked.
