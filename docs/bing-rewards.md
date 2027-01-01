# Bing Rewards Script — Maintenance & Handoff Guide

## 1. Overview & Release Checklist

- **Target file**: `Bing-Rewards-Script.user.js` (current version: `v2.0.22`).
- **Update URL**: `https://raw.githubusercontent.com/akapzg/My-Scripts/main/Bing-Rewards-Script.user.js` (do not move or rename).
- **Required release workflow**:
  1. Bump `// @version` in the userscript header.
  2. Run syntax check: `node --check Bing-Rewards-Script.user.js`.
  3. Run a quick Node assertion script whenever `exploreKeywordTemplates` or DOM/state logic changes.
  4. Verify `git status --short` and `git diff`, then stage **only** `Bing-Rewards-Script.user.js`.
  5. Commit and push to `origin main`.

## 2. Architecture & Device Modes

- **Cross-domain state machine**: persisted via `GM_setValue('rewards_task_state_v2', ...)` with a 30-minute TTL (`stateTTLMs`).
- **Strict PC execution order** (`mode=full`):
  1. `Daily set` (`rewards.bing.com/dashboard`)
  2. `Explore on Bing` (`rewards.bing.com/earn` -> `www.bing.com`, counts toward the 30-search quota)
  3. `Keep earning` (`rewards.bing.com/earn`)
  4. `Regular searches` (`30/30` total on `www.bing.com`)
  5. `Claim points` (`rewards.bing.com/dashboard`)
- **Device split**: PC/Docker Chromium defaults to `full`; mobile (`isMobileDevice()`) defaults to `search_only` (30 searches only).
- **Tampermonkey menu commands**: `Start Tasks`, `Start Daily & Claim Only`, `Start Searches Only`, `View Run Logs`, `Stop`.
- **Auto-run trigger**: `https://rewards.bing.com/dashboard?runMode=auto&runKey=1362311` (auto-closes tab 15s after completion **only** when `autoRun=true`; manual runs stay open).
- **Logs**: `GM_setValue('rewards_run_logs_v1', ...)` stores the last 3 runs, viewable in-page via `View Run Logs`.
- **Browser & locale support**:
  - Supported: Chrome / Chromium / Firefox (PC & Docker) and iPhone Safari (`search_only`).
  - **NOT supported**: Microsoft Edge (Edge hard-blocks third-party extensions on `rewards.bing.com` at the browser kernel level).
  - **English Rewards UI only** (`Daily set`, `Explore on Bing`, `Keep earning`, `Ready to claim`, `Claim points`).

## 3. Verified Rewards DOM & CSP Rules

Microsoft Rewards (`/dashboard` and `/earn`) runs **Next.js App Router + React Aria + Tailwind CSS** (not legacy `mee-card` / `/api/getuserinfo`):

- **Section containers**: `div.react-aria-Disclosure` with heading `h2.text-sectionHeader, h2` matching `"Daily set"`, `"Explore on Bing"`, or `"Keep earning"` (case-insensitive).
- **Card status & pills**:
  - Actionable uncompleted: `.bg-statusInformativeTintBg` pill matching `/^\+\d+$/`, no `aria-disabled="true"` / `data-disabled`, no `"Unlocks tomorrow"` / `"Completed"`, no `.bg-statusSuccessRewardsBg`.
  - Completed: `.bg-statusSuccessRewardsBg` green pill + `"Completed"`.
  - Locked: `aria-disabled="true"`, `data-disabled="true"`, `"Unlocks tomorrow"`.
  - Non-point promo cards: no `.bg-statusInformativeTintBg` pill (filtered out automatically).
- **Claim flow**:
  - Trigger button: `<button>` inside `<main>` whose text matches `/ready to claim/i`; pending points come from `p.text-pageHeader`.
  - Drawer: `<section role="dialog">` (query `[role="dialog"]`, not `div[role="dialog"]`) containing a `<button>` matching `/claim points/i`.
- **CSP constraints (mandatory)**:
  - **TrustedHTML**: `rewards.bing.com` enforces Trusted Types. NEVER use `innerHTML` or `insertAdjacentHTML`; build all UI with `document.createElement` + `textContent`.
  - **No `blob:` Web Workers**: `rewards.bing.com` CSP blocks `blob:` workers. All delays must use wall-clock `Date.now()` `setInterval` timers.

## 4. Invariants & Pitfalls (Do Not Regress)

1. **Explore on Bing activation**:
   - Press each unlocked card (`triggerReactPress(el, true)`) on `/earn` before navigating away.
   - Visit the `ML2PCR` landing URL (`rwAutoFlyout=exb`) for 3s, then submit via the native `<form id="sb_form">` (`<textarea id="sb_form_q">`).
   - Do **NOT** re-introduce clicking `#id_rh_w` or interacting with the `#rewid-f` flyout iframe (CSP errors and wasted latency).
2. **`exploreKeywordTemplates` ordering & regex hygiene**:
   - Place **specific** patterns before **broad** patterns:
     - `credit card` / `swipe smart` BEFORE `credit` / `know your score`
     - `symptom` / `health condition` BEFORE `workout|fitness|exercise|health`
     - `stock` / `how's the economy` BEFORE `currency|exchange|market|finance`
     - `cruise`, `rental car`, `coupon`, `new and used car`, `home upgrade`, `airport parking`, `streaming` BEFORE `shopping list|find deals on bing|shopping|bargain`
     - `resort` / `all-inclusive` / `relax completely` under hotel/travel
   - Avoid bare words that collide across categories: `deal`, `discount`, `book` (verb `"to book..."`), `time` (`showtime`), `read`.
   - Keep book matching tightened to `\bbooks\b|\bnovel\b|\bauthor\b|\bebook\b|read a book|find a book|book review`.
   - Fallback regex must preserve leading words like `art` (`^search\s+(on|using)\s+bing\s+(for|to)\s+(?:(?:a|an|the)\s+)?`).
3. **Child-tab isolation** (`v2.0.18`):
   - `GM_openInTab` appends `#rw_child=1` (`appendChildTabHash`) and entry point exits early on `isChildTabMarker()`.
   - Master tab records `runId` in `sessionStorage` (`rewards_master_run_id_v1`) so `rewards.bing.com` task tabs (e.g., `Turn referrals into rewards`) cannot race the master tab during `run_daily_set` or `run_keep_earning` (gated by `keepEarningRunning`).
4. **Cold-load waits & retries** (`v2.0.12` / `v2.0.18`):
   - `/dashboard` login check: `loginWaitTimeoutMs = 20000` + `maxLoginRetries = 1` auto-reload + 6s wait for `Daily set` cards + diagnostic `path`/`title` logging on failure.
   - `/earn` scan: `earnDomWaitTimeoutMs = 20000` + auto-expand `button[aria-expanded="false"]` + `maxEarnRetries = 1` auto-reload when both sections are empty.
   - `/claim`: `claimWaitTimeoutMs = 20000` + `maxClaimRetries = 1` auto-reload + `btnFound`/`rawPoints` diagnostics + 1.5s hydration settle + 3 drawer-open retries + 1 Claim-button retry.
5. **Browser popup & cookie requirement**:
   - Keep **Pop-ups blocked** (`Continue blocking`) so native `_blank` does not duplicate `GM_openInTab` tabs.
   - Allow **third-party cookies** on `rewards.bing.com` and `www.bing.com`.
6. **React Aria press coordinates & Keep earning filtering** (`v2.0.22`):
   - React Aria `usePress` (`data-react-aria-pressable="true"`) checks `isOverTarget(e, target)` on `pointerup` before firing `onPress` (`POST /earn` Server Action). `triggerReactPress` must scroll synchronously (`behavior: 'instant'`), compute bounding-rect center `clientX`/`clientY`, and pass `pointerId: 1`, `pointerType: 'mouse'`, `buttons`, and `detail: 1`.
   - `runPressAndOpenTasks` re-resolves disconnected card elements after Next.js Server Action DOM updates.
   - `isUnsupportedKeepEarningCard` filters out Bing Image Creator / AI wallpaper tasks (`form=airwpc`, `"Image Creator"`, `"Set as wallpaper"`).
   - `appendChildTabHash` only appends `#rw_child=1` to `rewards.bing.com` URLs (`www.bing.com` / `cn.bing.com` child tabs already exit early via `isBingHost`).

## 5. Routine Maintenance SOP

- **Checking new Explore tasks (from screenshot or text)**:
  1. Extract each card's exact `title` and `description`.
  2. Run a Node one-liner evaluating `const exploreKeywordTemplates = [...]` from `Bing-Rewards-Script.user.js` against every card (including the fallback cleaner).
  3. Flag any false matches or awkward fallbacks; add specific patterns above conflicting broader rules.
  4. Bump `@version`, re-run `node --check` + assertions, commit & push only `Bing-Rewards-Script.user.js`.
- **Diagnosing run logs**:
  - `[dashboard]`: check login timeout/reload retries and whether `DailySet=` printed twice (child-tab race).
  - `[earn]`: check `bothReady`, `exploreDom`, `keepDom`, `foundExplore`, `foundKeep`, and any reload retry.
  - `[explore]`: confirm `(via=sb_form)` and matched keywords.
  - `[claim]`: check `btnFound`, `rawPoints`, drawer retry attempts, and `Claimed +N`.

## 6. Private Deployment Notes

See the restricted Google Drive folder `My-Scripts` referenced in [`AGENTS.md`](../AGENTS.md) for Docker Chromium, host `crontab`, and account scheduling notes. Never copy private values into this document.
