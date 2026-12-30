# OpenWrt Nikki (Mihomo) Unified Config — Deployment & Maintenance Guide

## 1. Overview & URLs

- **Unified config** (path frozen once published):
  - `rules/nikki.yaml`: `https://raw.githubusercontent.com/akapzg/My-Scripts/main/rules/nikki.yaml`
- **Shared ruleset** (reused with Shadowrocket):
  - `ChinaGov.list`: `https://raw.githubusercontent.com/akapzg/My-Scripts/main/ChinaGov.list`
- **Design**: Mirror of `shadowrocket_rules.conf`'s 3-track / 11-business-group / 9-node-pool architecture, adapted for OpenWrt `nikki` (`TPROXY` + firewall DNS hijack + `direct-nameserver: [system]`) using low-memory MetaCubeX `.mrs` binary rule-providers.
- **Public repo hygiene**: Keep `proxies: []`, leave `proxy-providers` commented out, and never commit airport subscriptions, self-hosted node addresses/keys, or personal LAN domains.

## 2. Recommended OpenWrt Nikki Settings (LuCI)

1. **Proxy mode**: `TPROXY` (TCP + UDP).
2. **DNS hijacking**: Keep Nikki's default firewall (`nftables`) DNS hijacking **enabled** (intercepts LAN clients' port 53 traffic to Mihomo `:1053` while Nikki natively bypasses `dnsmasq`, `ntp`, and `logd` processes).
   - **CRITICAL**: Keep OpenWrt `dnsmasq` on `127.0.0.1:53` with its default WAN PPPoE/DHCP ISP upstream. **Do NOT** point `dnsmasq`'s upstream to Mihomo `:1053` — combining that with `direct-nameserver: [system]` creates a `dnsmasq → Mihomo → dnsmasq` loop.
3. **Access control (PT / NAS bypass)**: Add your NAS LAN IP or MAC address to Nikki's bypass list so BT/PT bulk traffic never enters Mihomo (`nftables` bypasses it directly, saving CPU and preventing Tracker IP conflicts).
4. **Mixin override**: Do **not** enable Nikki's "overwrite DNS servers" if you want `rules/nikki.yaml`'s `direct-nameserver: [system]` and `nameserver-policy` to take effect verbatim.

## 3. Local Mixin (混入) Template

Store secrets and site-specific LAN domains strictly in each router's local Nikki Mixin (survives remote config updates):

```yaml
# 1. Airport subscription(s)
proxy-providers:
  airport:
    type: http
    url: "https://YOUR_AIRPORT_SUBSCRIPTION_URL"
    interval: 86400
    health-check:
      enable: true
      url: https://www.gstatic.com/generate_204
      interval: 600

# 2. Optional self-hosted nodes (named to match (?i)^self-)
proxies:
  - name: "self-au-01"
    type: vless
    server: YOUR_SERVER
    port: 443
    uuid: YOUR_UUID
    tls: true
    # ...protocol-specific fields...

# 3. Local LAN domains hijacked by OpenWrt dnsmasq (replace placeholders)
dns:
  fake-ip-filter:
    - "+.your-lan-domain.example"
  nameserver-policy:
    "rule-set:private-domain":
      - system
    "rule-set:apple-domain":
      - system
    "rule-set:china-domain":
      - system
    "+.your-lan-domain.example":
      - system

# 4. Prepend local domain DIRECT rule (verify merge behavior in your Nikki version;
#    if your Mixin replaces rather than prepends rules, use Nikki's Rule Mixin UI)
rules:
  - DOMAIN-SUFFIX,your-lan-domain.example,DIRECT
```

> Note: Confirm whether your Nikki version merges or overwrites list fields (`fake-ip-filter`, `rules`) in Mixin. If it overwrites lists, configure the local `DOMAIN-SUFFIX` rule in Nikki's dedicated **Rule (规则混入)** / prepend UI instead of pasting a raw `rules:` block.

## 4. Mainland China vs. Overseas Router Policy Matrix

With `profile.store-selected: true`, both routers subscribe to the **same** `rules/nikki.yaml` and remember their panel choices across reboots:

| Group | Mainland China Router (default out of the box) | Overseas Router (flip once in dashboard) |
| --- | --- | --- |
| `默认代理` | `自动优选` (`self-*` + SG + JP + TW; no HK) | `DIRECT` |
| `TikTok` | `默认代理` | Follow `默认代理` (`DIRECT`) |
| `AI` | `自建节点` (clean self-hosted IP) | `DIRECT` (switch to US/JP/HK if needed) |
| `纯净IP` | `自建节点` (PayPal, Amazon retail, Reddit, AU banks/groceries/`gov.au`) | `DIRECT` (local residential IP) |
| `流媒体` | `默认代理` (switch region as needed) | `默认代理` or pick region |
| `政务服务` | `DIRECT` | `大陆节点` (when accessing CN gov sites) |
| `哔哩哔哩` | `DIRECT` | `DIRECT` or `大陆节点` (for CN-locked videos) |
| `YouTube` / `微软服务` / `游戏平台` | `默认代理` | Follow `默认代理` (`DIRECT`) |

## 5. Invariants & Pitfalls

1. **Go RE2 regex compatibility**: Mihomo uses Go's RE2 engine, which does **not** support lookaheads (`(?!...)`) or lookbehinds (`(?<!...)`). Always use `filter` + `exclude-filter` instead:
   - All 6 airport region pools (`香港节点`, `台湾节点`, `日本节点`, `新加坡节点`, `澳洲节点`, `美国节点`) exclude `(?i)^self-` via `exclude-filter`.
   - `大陆节点` excludes `(?i)CN2` via `exclude-filter`.
   - In YAML double-quoted strings, write `\\b` so YAML parses literal `\b` for RE2.
2. **Flat `自动优选`**: Combine `(?i:^self-)` + SG + JP + TW (HK excluded so `TikTok` can safely default to `默认代理`) in one `filter` string instead of nesting `url-test` groups.
3. **DNS loop prevention**: `direct-nameserver: [system]` relies on Nikki's `nftables` bypass for `dnsmasq`. Never point `dnsmasq` upstream to Mihomo `:1053` simultaneously.
4. **Keep `Amazon` rule-set out of `纯净IP`**: Use the 8 explicit Amazon retail `DOMAIN-SUFFIX` rules (never `geosite:amazon` / `Amazon.list`), so unrelated AWS/CloudFront CDN traffic is not siphoned onto self-hosted VPSes.
5. **Rule ordering**: Keep `private-domain` / `private-ip` at the top, `steam-cn-domain` strictly above `games-domain`, and `MATCH,默认代理` last.
6. **Post-push CDN cache**: Wait up to 5 minutes (`raw.githubusercontent.com` `max-age=300`) before updating the subscription in Nikki.

## 6. Sub-Store Cloudflare Template (`rules/substore-mihomo.yaml`)

- **Raw URL**: `https://raw.githubusercontent.com/akapzg/My-Scripts/main/rules/substore-mihomo.yaml`
- **Target**: `mihomo` (also works for Clash Verge / Stash; Shadowrocket exports raw node URIs only and should continue subscribing to `shadowrocket_rules.conf`).
- **Why a separate template from `rules/nikki.yaml`**:
  - Sub-Store Cloudflare (`v1.3.1`) expands `filter` server-side and strips the `filter` field while keeping `include-all: true` and ignoring `exclude-filter`. Using `rules/nikki.yaml` directly would inject every node into every region pool.
  - Sub-Store Cloudflare's `compileRegex` only parses a leading `(?i)` and runs V8 JS `RegExp`, so inline `(?i:...)` fails. `rules/substore-mihomo.yaml` omits `proxies` / `include-all` / `exclude-filter` and uses pure JS `RegExp` filters instead.
  - Sub-Store outputs only `mixed-port`, `allow-lan`, `mode`, `log-level`, `dns`, `sniffer`, `proxies`, `proxy-groups`, `rule-providers`, and `rules`. On OpenWrt Nikki, Nikki's defaults/Mixin supply `tproxy-port`, `ipv6`, `store-selected`, and private LAN domains.
- **Import steps**:
  1. Download `rules/substore-mihomo.yaml`.
  2. In Sub-Store Cloudflare, open **设置 → 规则模板 → 文件导入** and select the file (target: `mihomo`), then save.
  3. Bind the template to your collection and copy the generated `mihomo` subscription link into Nikki / Clash Verge / Stash.
- **Sync rule**: Whenever editing routing rules, `rule-providers`, or `proxy-groups` in `rules/nikki.yaml`, apply the matching change to `rules/substore-mihomo.yaml` (keeping `filter` syntax V8 JS-compatible).

