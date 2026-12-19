# YouTube Immersive Enhancer — Maintenance & Handoff Guide

## 1. Overview & Release Checklist

- **Target file**: `youtube-immersive-enhancer.user.js` (current version: `v1.7.1`).
- **Update URL**: `https://raw.githubusercontent.com/akapzg/My-Scripts/main/youtube-immersive-enhancer.user.js` (path frozen; never move or rename).
- **Required release workflow**:
  1. Bump `// @version` in the userscript header (required for Tampermonkey / iPad Safari Userscripts `@updateURL` pickup).
  2. Run JS syntax check: `node --check youtube-immersive-enhancer.user.js` (in Linux/cloud containers with Node).
  3. Verify CSS has zero nested `:has(...)` selectors (no `:has(` may contain another `:has(`) and, when a browser/DevTools tool is available, validate all CSS blocks against live `https://www.youtube.com` Homepage, Search, and Watch pages.
  4. Inspect `git status --short` and `git diff`, stage **only** modified files for the task, commit and push to `origin main`.

## 2. Target Environments & Feature Scope

- **Primary targets**: Desktop Chrome/Safari AND **iPad Safari in "Request Desktop Website" mode** (touchscreen, `navigator.maxTouchPoints > 1`, portrait/landscape rotation, Split View / Stage Manager).
- **Active `CONFIG` features**: `enableTheater`, `enableCC`, `autoHD`, `preferredSpeed`, `disableAutoplay`, `autoSkipAds`, `hideShorts`, `hidePauseOverlay`, `cleanPageAds`.
- **Explicit non-goal**: Do **NOT** add iPad Picture-in-Picture (PiP) unless the user explicitly asks (user opted out).

## 3. Verified 2026 YouTube DOM & CSS Notes

- **Theater mode (`ytd-watch-flexy`)**:
  - Active attributes: `theater=""` and `full-bleed-player=""`.
  - Two-column desktop layout attribute: `is-two-columns_=""`; narrow/portrait breakpoint is around `1016px`.
  - Button: `.ytp-size-button` (`aria-label="Theater mode (t)"`, `data-tooltip-title="Theater mode (t)"`; note `button[data-tooltip-target-id="a11y-hint-theater"]` is obsolete/absent in 2026 DOM).
  - Cookie: `wide=1; domain=.youtube.com; path=/; max-age=31536000; SameSite=Lax` set at `@run-at document-start` (re-set every visit to stay within Safari ITP 7-day JS cookie cap).
- **Autoplay toggle**:
  - Inner indicator `.ytp-autonav-toggle-button` carries `aria-checked="true"|"false"` and `aria-label=null`.
  - Parent `<button class="ytp-button ytp-autonav-toggle ...">` (`[data-tooltip-target-id="ytp-autonav-toggle-button"]`) carries `aria-label="Autoplay is on/off"` and `aria-checked=null`.
  - Always inspect both and click the outer `<button>` (`autonavButton || autonavInner`) for reliable Safari WebKit click handling.
- **Subtitles / CC (`.ytp-subtitles-button`)**:
  - Live quirk: YouTube can report `aria-label="Subtitles/closed captions unavailable"` even when captions ARE active (`aria-pressed="true"`, `data-tooltip-title="Subtitles/closed captions (c)"`).
  - Always check `aria-pressed === 'true'` first, and only treat as unavailable if `disabled`, `aria-disabled="true"`, or `unavailable`/`不可用` WITHOUT `(c)` in `data-tooltip-title`.
- **Shorts & Ads (2025-2026 ViewModel DOM)**:
  - Homepage Shorts shelf: `ytd-rich-section-renderer` -> `ytd-rich-shelf-renderer[is-shorts]` -> `ytm-shorts-lockup-view-model` / `ytm-shorts-lockup-view-model-v2`.
  - Search Shorts shelves: `ytd-item-section-renderer` -> `grid-shelf-view-model` -> `ytm-shorts-lockup-view-model`.
  - Sidebar Shorts: collapsed mini-guide `ytd-mini-guide-entry-renderer` has `a#endpoint[title="Shorts"][aria-label="Shorts"][href="/shorts/"]` (attributes are on child `a`, NOT on the renderer); expanded guide `ytd-guide-entry-renderer` has `a#endpoint[title="Shorts"]` with **`href=null`**.
  - Page ads & player overlays: `ytd-ad-slot-renderer`, `ytd-in-feed-ad-layout-renderer`, `#player-ads`, `ytd-ticket-shelf-renderer`, `.ytp-cards-button`, `.ytp-cards-teaser`, `.iv-branding`, `.annotation`.

## 4. Invariants & Pitfalls (Do Not Regress)

1. **NEVER block iPad**: Do not gate theater mode behind `!isMobilePlatform` or `navigator.maxTouchPoints > 1` checks — iPadOS Desktop Website mode reports `MacIntel` + `maxTouchPoints > 1`. Use layout availability (`isTheaterAvailable`) + `resize`/`orientationchange` listener instead.
2. **NEVER nest `:has()` in CSS**: Selectors like `A:has(B:has(C))` throw `SyntaxError` in CSS Selectors Level 4 and cause Chromium & Safari to drop the **entire** comma-separated CSS rule block. Always flatten to `A:has(B C)` and keep `hideShorts` split into independent rule blocks (Block A direct tags with zero `:has()`, Block B feed/search containers, Block C sidebar entries).
3. **NEVER fire multiple theater toggle strategies synchronously**: `triggerTheaterMode(attempt)` must execute at most ONE strategy per attempt, guarded by `theaterCheckPending` across the 500ms settle timeout, otherwise Strategy 1 + Strategy 2 toggle theater ON and immediately back OFF.
4. **NEVER judge theater mode by width ratio**: `player.clientWidth / window.innerWidth > 0.85` causes false positives on iPad layouts; check `ytd-watch-flexy` attributes (`theater` / `full-bleed-player`) strictly.
5. **Ad-time gating & Safari HLS safety**: Never run CC / Auto-HD / Speed while `ad-showing` or `ad-interrupting` is active (otherwise they get marked applied during the pre-roll ad and skipped on the real video). Always wrap `video.playbackRate = 16` (fallback `8`) and `video.currentTime = video.duration` in `try/catch` for Safari WebKit HLS safety, and reset CC/HD/speed state when `wasAdPlaying` ends.
6. **`@run-at document-start` null safety**: Guard `injectCSS()` against `document.head || document.documentElement` being null and re-call idempotently on `DOMContentLoaded` and `applyVideoSettings()`.

## 5. Routine Cloud Maintenance SOP

When Shorts leak or a player toggle breaks after a YouTube update:
1. Inspect the new container/button DOM first.
2. Update the appropriate isolated CSS block (keeping `:has()` strictly flat) or button selector.
3. Bump `// @version` in `youtube-immersive-enhancer.user.js`.
4. Run `node --check youtube-immersive-enhancer.user.js` and validate selectors with zero `SyntaxError`.
5. Stage and push only modified files to `origin main`.
