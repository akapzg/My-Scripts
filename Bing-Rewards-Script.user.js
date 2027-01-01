// ==UserScript==
// @name         Microsoft Bing Rewards Script by AKAPZG
// @namespace    https://github.com/AKAPZG
// @version      2.0.22
// @description  Automatically completes Microsoft Rewards Daily Set, Explore on Bing, Keep Earning, daily searches, and Claim Points.
// @author       AKAPZG
// @license      MIT
// @match        https://www.bing.com/*
// @match        https://cn.bing.com/*
// @match        https://rewards.bing.com/*
// @icon         https://www.bing.com/favicon.ico
// @downloadURL  https://raw.githubusercontent.com/akapzg/My-Scripts/main/Bing-Rewards-Script.user.js
// @updateURL    https://raw.githubusercontent.com/akapzg/My-Scripts/main/Bing-Rewards-Script.user.js
// @run-at       document-end
// @grant        GM_registerMenuCommand
// @grant        GM_addStyle
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_xmlhttpRequest
// @grant        GM_openInTab
// @grant        window.close
// ==/UserScript==

// Quick Reference:
// - Auto-run URL: https://rewards.bing.com/dashboard?runMode=auto&runKey=1362311 (auto-closes tab 15s after finishing).
// - Modes: PC defaults to full flow (Daily Set -> Explore on Bing -> Keep Earning -> 30 Searches -> Claim Points);
//          Mobile defaults to 30 searches only. Menu also provides "Start Daily & Claim Only" and "Start Searches Only".
// - Requirements: English Rewards UI only; works in Chrome/Chromium/Firefox (PC/Docker) and iPhone Safari (search only).
//                 NOT supported in Microsoft Edge (Edge blocks extensions on rewards.bing.com).
// - Chromium/Docker tip: Allow third-party cookies on rewards.bing.com & www.bing.com; keep pop-ups blocked (uses GM_openInTab).

(function () {
    'use strict';

    const isTopFrame = window.top === window.self;
    const isRewardsHost = location.hostname === 'rewards.bing.com';
    const isBingHost = location.hostname === 'www.bing.com' || location.hostname === 'cn.bing.com';

    // Only run in the top frame
    if (!isTopFrame) {
        return;
    }

    const searchHost = 'https://www.bing.com';
    const rewardsDashboardUrl = 'https://rewards.bing.com/dashboard';
    const rewardsEarnUrl = 'https://rewards.bing.com/earn';
    const exploreEntryUrl = 'https://www.bing.com/?form=ML2PCR&OCID=ML2PCR&PUBL=RewardsDO&CREA=ML2PCR&PC=ML2PCR&rwAutoFlyout=exb';

    const searchTimes = 30; // Total number of searches (PC and Mobile)
    const searchDelaySecondsMin = 15;
    const searchDelaySecondsMax = 30;
    const searchDelaySecondsFirst = 3;
    const exploreEntryDelaySeconds = 3;
    const clickTaskDelaySecondsMin = 5;
    const clickTaskDelaySecondsMax = 8;
    const closeTaskCardDelaySeconds = 5;
    const autoCloseTabDelaySeconds = 15;

    const searchSafeDelayTimes = 4;
    const searchSafeDelaySeconds = 0 * 60;

    const stateTTLMs = 30 * 60 * 1000; // 30 minutes
    const domWaitTimeoutMs = 8000; // 8 seconds
    const earnDomWaitTimeoutMs = 20000; // 20 seconds for /earn cold load
    const maxEarnRetries = 1;
    const loginWaitTimeoutMs = 20000; // 20 seconds for /dashboard login & cold hydration
    const maxLoginRetries = 1;
    const claimWaitTimeoutMs = 20000; // 20 seconds for /dashboard Ready to claim hydration
    const maxClaimRetries = 1;

    const startBtn = true;
    const startBtnText = 'Start Tasks';

    const countKey = 'count'; // Legacy key cleared on stop
    const keywordsKey = 'search';
    const searchParamKey = 'param';
    const stateKey = 'rewards_task_state_v2';
    const exploreAttemptsKey = 'rewards_explore_attempts_v2';
    const runLogsKey = 'rewards_run_logs_v1';
    const masterTabKey = 'rewards_master_run_id_v1';
    const maxStoredRuns = 3;

    const currentYear = new Date().getFullYear();

    // Default keywords list customized for interests
    const defaultKeywords = [
        // Music & Digital Products
        'High-fidelity audio headphones review',
        'Digital Audio Workstation (DAW) software comparison',
        'Vinyl record collecting community Australia',
        'How to build a guitar pedalboard',
        'Comparing studio monitor speakers for home setup',
        `Best lossless audio streaming services ${currentYear}`,
        'Latest flagship smartphone reviews',
        'Building a custom mechanical keyboard',

        // NAS & PC Hardware
        'Building a home NAS with TrueNAS Scale',
        'Synology vs QNAP NAS for Plex server',
        'Benefits of a modular ATX 3.0 power supply',
        'RAID 5 vs RAID 6 performance and reliability',
        'Using Docker on a home NAS',
        `Best hard drives for NAS storage ${currentYear}`,
        'Next generation CPU and GPU rumors',

        // Car Enthusiast
        'Turbocharger vs Supercharger differences explained',
        'Car power-to-weight ratio calculator',
        'How dual-clutch transmissions work',
        'JDM car import laws Western Australia',
        'Classic Holden and Ford muscle car restoration',
        'Formula 1 aerodynamic concepts',
        'Perth cars and coffee events',
        'Off-road 4x4 accessories for Toyota Hilux',

        // Gaming
        'Upcoming open-world RPG games for PC',
        'Building a high refresh rate 1440p gaming PC',
        'History of the soulslike video game genre',
        'Best cooperative board games for adults',
        'Reviews of PlayStation 5 exclusives',
        'Valorant Champions Tour APAC league',
        'How to reduce input lag for competitive gaming',
        "Baldur's Gate 3 build guides",

        // Civil Engineering in Australia (Perth/WA focus)
        'Engineers Australia (EA) accreditation process',
        'National Engineering Register (NER) requirements',
        'Australian Height Datum (AHD) Perth',
        'Building Code of Australia (BCA/NCC) updates',
        'AutoCAD vs BricsCAD for civil design',
        'Geotechnical site investigation procedures',
        'Sustainable infrastructure and green construction',
        `Major infrastructure projects in Perth ${currentYear}`,
        'METRONET rail project progress',
        'Structural analysis of concrete structures',
        'Stormwater drainage design Main Roads WA',
        'Project management in the construction industry',
        'Career pathways for Chartered Civil Engineers in Australia',
        'Use of Building Information Modeling (BIM) on WA projects',
        'AS 3600 Concrete Structures standard'
    ];

    const wordPool = [...new Set(defaultKeywords
        .join(' ')
        .toLowerCase()
        .replace(/[^\w\s]/g, '')
        .split(' ')
        .filter(word => word.length > 2)
    )];

    // 2/3-candidate keyword dictionary for common Explore on Bing cards
    const exploreKeywordTemplates = [
        { pattern: /flower|send a smile|bouquet/i, candidates: ['flower delivery near me', 'send fresh flowers online'] },
        { pattern: /restaurant|too tired to cook|dining|eat out/i, candidates: ['best restaurants near me', 'dinner restaurants near me'] },
        { pattern: /translate|translation/i, candidates: ['translate hello to spanish', 'english to french translation'] },
        { pattern: /videogame|video game|gaming/i, candidates: ['popular pc videogames', 'upcoming video games releases'] },
        { pattern: /credit card|swipe smart/i, candidates: ['best rewards credit cards', 'credit cards', 'compare credit cards'] },
        { pattern: /credit|know your score/i, candidates: ['credit report', 'free credit report', 'credit score check'] },
        { pattern: /mattress|sleep better/i, candidates: ['best mattress', 'top rated mattresses', 'mattress reviews'] },
        { pattern: /treat your pet|pet|furry friend/i, candidates: ['pet supplies', 'dog food and toys', 'pet store near me'] },
        { pattern: /weather|prepare for the weather/i, candidates: ['weather', 'weather forecast', 'upcoming weather'] },
        { pattern: /flight|airline|airfare/i, candidates: ['cheap flights to sydney', 'compare flight prices online'] },
        { pattern: /hotel|stay|accommodation|vacation|places to stay/i, candidates: ['hotels near me', 'best hotels to stay', 'book a hotel'] },
        { pattern: /resort|all-inclusive|relax completely/i, candidates: ['all-inclusive resorts', 'best all-inclusive resorts', 'all-inclusive resort getaway'] },
        { pattern: /jewelry|jewellery|shine bright|necklace|bracelet/i, candidates: ['jewelry store near me', 'buy jewelry online', 'gold necklace jewelry'] },
        { pattern: /recipe|cook|dinner|meal/i, candidates: ['easy weeknight dinner recipes', 'healthy chicken dinner recipes'] },
        { pattern: /movie|cinema|film|showtime/i, candidates: ['new movies in theaters', 'movie showtimes near me'] },
        { pattern: /lyric|music|song|playlist/i, candidates: ['top pop song lyrics', 'trending songs this week'] },
        { pattern: /cruise|set sail/i, candidates: ['cruise deals', 'cruise vacation destinations', 'best cruise deals'] },
        { pattern: /haircare|fragrance|beauty|skincare|freshen up your routine/i, candidates: ['haircare product', 'beauty and haircare products', 'fragrance products'] },
        { pattern: /cell phone|mobile plan|phone plan|talk, text, save/i, candidates: ['cell phone plans', 'best cell phone plans', 'compare mobile phone plans'] },
        { pattern: /internet plan|broadband|fiber internet|wi-?fi plan/i, candidates: ['internet plans', 'best internet plans near me', 'compare home internet plans'] },
        { pattern: /rental car|car rental|rent a car|drive your way/i, candidates: ['rental cars', 'rental cars near me', 'car rental deals'] },
        { pattern: /savings account|checking.*account|bank smarter|bank account/i, candidates: ['savings accounts options', 'checking and savings accounts', 'best savings account rates'] },
        { pattern: /concert|catch the show|live show|event tickets/i, candidates: ['concert tickets', 'concert tickets near me', 'upcoming concerts near me'] },
        { pattern: /airport parking|park with ease|parking/i, candidates: ['airport parking', 'airport parking rates', 'cheap airport parking near me'] },
        { pattern: /streaming|stream your favorites|tv bundle/i, candidates: ['streaming platforms', 'best streaming services', 'streaming bundles'] },
        { pattern: /coupon|promo code|save more today/i, candidates: ['coupon codes', 'promo codes and discounts', 'online discount codes'] },
        { pattern: /new and used car|used car|hit the road|buy a car|car deals/i, candidates: ['used cars for sale', 'new and used cars for sale', 'used cars near me'] },
        { pattern: /home upgrade|upgrade your space|home improvement|remodel|renovation/i, candidates: ['home upgrade', 'home improvement tools', 'home renovation ideas'] },
        { pattern: /shopping list|find deals on bing|shopping|bargain/i, candidates: ['shopping list milk', 'grocery shopping list', 'online shopping deals today'] },
        { pattern: /insurance|protect what matters/i, candidates: ['best insurance plans', 'car insurance quotes', 'home insurance plans'] },
        { pattern: /loan|mortgage|plan your future/i, candidates: ['personal loans', 'student loan options', 'compare personal and student loans'] },
        { pattern: /symptom|health condition|feeling symptoms|illness|disease/i, candidates: ['health condition symptoms', 'flu symptoms', 'cold symptoms'] },
        { pattern: /workout|fitness|exercise|health/i, candidates: ['30 minute home workout', 'beginner strength training routine'] },
        { pattern: /time zone|what time is it/i, candidates: ['current time in tokyo', 'current time in london', 'time in new york'] },
        { pattern: /stock|how's the economy|share price/i, candidates: ['msft stock price', 'aapl stock price', 'nvda stock price'] },
        { pattern: /currency|exchange|market|finance/i, candidates: ['usd to aud exchange rate', 'sp 500 stock market today'] },
        { pattern: /sport|match|score|schedule|who won|team won|recent game/i, candidates: ['nba game scores', 'premier league match results', 'afl game scores'] },
        { pattern: /news|headline|breaking/i, candidates: ['world news headlines today', 'latest technology news'] },
        { pattern: /coffee|cafe|directions|map/i, candidates: ['coffee shops near me', 'best cafes nearby'] },
        { pattern: /\bbooks\b|\bnovel\b|\bauthor\b|\bebook\b|read a book|find a book|book review/i, candidates: ['bestselling fiction books', 'popular mystery book reviews'] },
        { pattern: /define|dictionary|meaning|word/i, candidates: ['define serendipity', 'dictionary word of the day'] },
        { pattern: /job|career|resume|interview/i, candidates: ['resume writing tips', 'common job interview questions'] }
    ];

    let delayTimer = null;
    let scrollTimer = null;
    let activeWaitCancel = null;
    let lastKnownPath = location.pathname;

    // --- STYLES ---
    if (isTopFrame) {
        GM_addStyle(`
            #reward-task {
                position: fixed; top: 0; left: 0; right: 0; bottom: 0;
                background: rgba(0, 0, 0, 0.4); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
                z-index: 99999; display: flex; align-items: center; justify-content: center;
                font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
                animation: fadeIn 0.3s ease;
            }
            #reward-task.pass-through {
                background: rgba(0, 0, 0, 0.15);
                backdrop-filter: none; -webkit-backdrop-filter: none;
                pointer-events: none;
            }
            #reward-task.pass-through .reward-task-content {
                pointer-events: auto;
            }
            @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
            #reward-task .reward-task-content {
                width: 90%; max-width: 400px; padding: 24px;
                background: rgba(255, 255, 255, 0.9);
                backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);
                border: 1px solid rgba(255, 255, 255, 0.3);
                border-radius: 24px; color: #1a1a1a;
                box-shadow: 0 20px 40px rgba(0,0,0,0.2);
                transform: translateY(0); transition: 0.3s;
            }
            #reward-task .reward-task-content h2 { margin: 0 0 16px; font-size: 20px; font-weight: 600; color: #0078d4; }
            #reward-task .item-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; gap: 12px; }
            #reward-task .label { color: #666; font-size: 14px; flex-shrink: 0; }
            #reward-task .value { font-weight: 600; font-size: 15px; text-align: right; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
            #reward-task .progress-container { width: 100%; height: 6px; background: rgba(0,0,0,0.05); border-radius: 3px; margin: 20px 0; overflow: hidden; }
            #reward-task .progress-bar { height: 100%; background: linear-gradient(90deg, #0078d4, #00bcf2); width: 0%; transition: width 1s linear; }
            #reward-task .btn-wrap { display: flex; justify-content: flex-end; margin-top: 10px; }
            .reward-task-btn {
                cursor: pointer; border: none; font-weight: 600; padding: 10px 20px;
                font-size: 14px; border-radius: 12px; transition: all 0.2s;
                background: #0078d4; color: white; box-shadow: 0 4px 12px rgba(0, 120, 212, 0.3);
            }
            .reward-task-btn:hover { transform: translateY(-2px); box-shadow: 0 6px 16px rgba(0, 120, 212, 0.4); background: #0086ed; }
            .reward-task-btn:active { transform: translateY(0); }
            .reward-task-btn.warning { background: #ff4d4f; box-shadow: 0 4px 12px rgba(255, 77, 79, 0.3); }
            .reward-task-btn.warning:hover { background: #ff7875; }

            #reward-task-start {
                position: fixed !important;
                bottom: 76px !important;
                right: 24px !important;
                z-index: 9999 !important;
                padding: 12px 24px !important;
                border-radius: 30px !important;
                box-shadow: 0 8px 24px rgba(0, 120, 212, 0.4) !important;
                margin: 0 !important;
            }

            #reward-log-modal {
                position: fixed; top: 0; left: 0; right: 0; bottom: 0;
                background: rgba(0, 0, 0, 0.45); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
                z-index: 100000; display: flex; align-items: center; justify-content: center;
                font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
            }
            .reward-log-box {
                width: 92%; max-width: 640px; max-height: 80vh; padding: 20px;
                background: rgba(255, 255, 255, 0.96); color: #1a1a1a;
                border-radius: 20px; box-shadow: 0 20px 40px rgba(0, 0, 0, 0.25);
                display: flex; flex-direction: column;
            }
            .reward-log-box h2 { margin: 0; font-size: 18px; font-weight: 600; color: #0078d4; }
            .reward-log-pre {
                flex: 1; overflow: auto; background: #111827; color: #e5e7eb;
                padding: 12px; border-radius: 12px; font-size: 12px; line-height: 1.5;
                white-space: pre-wrap; word-break: break-word; margin: 12px 0;
                font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
            }
            .reward-log-actions { display: flex; gap: 8px; justify-content: flex-end; }
            .reward-task-btn.secondary { background: #6b7280; box-shadow: 0 4px 12px rgba(107, 114, 128, 0.25); }
            .reward-task-btn.secondary:hover { background: #4b5563; }

            @media screen and (max-width: 768px) {
                #reward-task-start {
                    bottom: calc(76px + env(safe-area-inset-bottom)) !important;
                    right: 20px !important;
                    box-shadow: 0 8px 32px rgba(0, 120, 212, 0.5) !important;
                }
            }
        `);
    }

    // --- UTILITIES ---

    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

    const getTodayString = () => {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };

    const formatTime = (date = new Date()) => {
        return [
            String(date.getHours()).padStart(2, '0'),
            String(date.getMinutes()).padStart(2, '0'),
            String(date.getSeconds()).padStart(2, '0'),
        ].join(':');
    };

    const formatDateTime = (date = new Date()) => {
        const ymd = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
        return `${ymd} ${formatTime(date)}`;
    };

    const getRunLogs = () => {
        const raw = GM_getValue(runLogsKey, []);
        return Array.isArray(raw) ? raw : [];
    };

    const startRunLog = (mode, autoRun) => {
        const runs = getRunLogs();
        runs.push({
            id: String(Date.now()),
            startedAt: formatDateTime(),
            mode,
            autoRun: Boolean(autoRun),
            entries: [`${formatTime()} [start] mode=${mode} autoRun=${Boolean(autoRun)} url=${location.hostname}${location.pathname}`],
        });
        while (runs.length > maxStoredRuns) {
            runs.shift();
        }
        GM_setValue(runLogsKey, runs);
    };

    const appendRunLog = (tag, message) => {
        console.log('[Rewards Script]', `[${tag}]`, message);
        const runs = getRunLogs();
        if (runs.length === 0) return;
        const current = runs[runs.length - 1];
        if (!Array.isArray(current.entries)) {
            current.entries = [];
        }
        if (current.entries.length < 60) {
            current.entries.push(`${formatTime()} [${tag}] ${message}`);
            GM_setValue(runLogsKey, runs);
        }
    };

    const formatAllRunLogs = () => {
        const runs = getRunLogs();
        if (runs.length === 0) {
            return 'No run logs recorded yet.';
        }
        return runs.slice().reverse().map((run, idx) => {
            const header = `=== Run #${runs.length - idx}: ${run.startedAt} (mode=${run.mode}, autoRun=${run.autoRun}) ===`;
            const lines = Array.isArray(run.entries) ? run.entries : [];
            return [header, ...lines].join('\n');
        }).join('\n\n');
    };

    const isMobileDevice = () => {
        return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.innerWidth < 768;
    };

    const isRewardsEntryPath = (pathname = location.pathname) => {
        return pathname.startsWith('/dashboard') || pathname.startsWith('/earn');
    };

    const isAutoRunRequest = () => {
        const params = new URLSearchParams(location.search);
        return params.get('runMode') === 'auto' && params.get('runKey') === '1362311';
    };

    const randomInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

    const normalizeText = text => (text || '').replace(/\s+/g, ' ').trim();

    const generateRandomString = length => {
        const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
        let result = '';
        for (let i = 0; i < length; i++) {
            result += characters.charAt(Math.floor(Math.random() * characters.length));
        }
        return result;
    };

    const waitForCondition = async (predicate, timeoutMs = domWaitTimeoutMs, intervalMs = 300) => {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() <= deadline) {
            const result = predicate();
            if (result) {
                return result;
            }
            await sleep(intervalMs);
        }
        return null;
    };

    // --- STATE MANAGEMENT ---

    const loadState = () => {
        const state = GM_getValue(stateKey, null);
        if (!state || !state.phase) {
            return null;
        }
        if (!state.updatedAt || Date.now() - state.updatedAt > stateTTLMs) {
            GM_setValue(stateKey, null);
            return null;
        }
        return state;
    };

    const saveState = state => {
        state.updatedAt = Date.now();
        GM_setValue(stateKey, state);
    };

    const createInitialState = (mode, autoRun = false) => ({
        mode,
        autoRun: Boolean(autoRun),
        runId: `${Date.now()}_${generateRandomString(6)}`,
        phase: 'collect_dashboard',
        loginRetries: 0,
        earnRetries: 0,
        claimRetries: 0,
        keepEarningRunning: false,
        dailySetQueue: [],
        dailySetTotal: 0,
        exploreQueue: [],
        exploreTotal: 0,
        currentExplore: null,
        keepEarningQueue: [],
        keepEarningTotal: 0,
        searchCount: 0,
        updatedAt: Date.now(),
    });

    const markMasterTab = runId => {
        if (!runId) return;
        try {
            sessionStorage.setItem(masterTabKey, runId);
        } catch (_) {}
    };

    const isMasterTab = runId => {
        if (!runId) return true;
        try {
            return sessionStorage.getItem(masterTabKey) === runId;
        } catch (_) {
            return true;
        }
    };

    const appendChildTabHash = href => {
        try {
            const url = new URL(href, location.origin);
            if (url.hostname !== 'rewards.bing.com') {
                return url.toString();
            }
            const cleanHash = (url.hash || '').replace(/^#/, '');
            url.hash = cleanHash ? `${cleanHash}&rw_child=1` : 'rw_child=1';
            return url.toString();
        } catch (_) {
            return href;
        }
    };

    const isChildTabMarker = () => /(?:#|&)rw_child=1\b/i.test(location.hash || '');

    // --- DOM & KEYWORD HELPERS ---

    const findSection = name => {
        const target = name.toLowerCase();
        const disclosures = document.querySelectorAll('div.react-aria-Disclosure');
        for (const disclosure of disclosures) {
            const heading = disclosure.querySelector('h2.text-sectionHeader, h2');
            if (heading && normalizeText(heading.textContent).toLowerCase() === target) {
                return disclosure;
            }
        }
        return null;
    };

    const isCardActionable = card => {
        if (!card) return false;
        if (card.getAttribute('aria-disabled') === 'true' || card.hasAttribute('data-disabled')) {
            return false;
        }
        const text = normalizeText(card.textContent);
        if (/unlocks tomorrow/i.test(text) || /\bcompleted\b/i.test(text)) {
            return false;
        }
        if (card.querySelector('.bg-statusSuccessRewardsBg')) {
            return false;
        }
        const pointsPill = card.querySelector('.bg-statusInformativeTintBg');
        if (!pointsPill) {
            return false;
        }
        return /^\+\d+$/.test(normalizeText(pointsPill.textContent));
    };

    const getCardDetails = card => {
        const title = normalizeText(card.querySelector('p.text-globalBody2Strong')?.textContent || '');
        const description = normalizeText(card.querySelector('p.text-fgCtrlNeutralSecondaryRest')?.textContent || '');
        const href = card.getAttribute('href') || '';
        return { title, description, href };
    };

    const isAllowedBingUrl = href => /^https:\/\/(www|cn|rewards)\.bing\.com\//i.test(href || '');

    const sectionHasCards = sectionName => {
        const section = findSection(sectionName);
        if (!section) return false;
        return section.querySelectorAll('[role="group"] a, [role="group"] [role="link"]').length > 0;
    };

    const ensureSectionExpanded = sectionName => {
        const section = findSection(sectionName);
        if (!section) return false;
        const toggleBtn = section.querySelector('button[aria-expanded="false"]');
        if (toggleBtn) {
            triggerReactPress(toggleBtn, false);
            return true;
        }
        return false;
    };

    const triggerReactPress = (element, preventDefaultNavigation = false) => {
        if (!element) return;
        try {
            element.scrollIntoView({ block: 'center', behavior: 'instant' });
        } catch (_) {
            element.scrollIntoView({ block: 'center' });
        }

        const rect = element.getBoundingClientRect();
        const clientX = Math.round(rect.left + rect.width / 2);
        const clientY = Math.round(rect.top + rect.height / 2);

        const preventOnce = e => {
            e.preventDefault();
        };
        if (preventDefaultNavigation) {
            window.addEventListener('click', preventOnce, { once: true });
        }

        const basePointer = {
            bubbles: true,
            cancelable: true,
            composed: true,
            view: window,
            pointerId: 1,
            pointerType: 'mouse',
            isPrimary: true,
            button: 0,
            width: 1,
            height: 1,
            clientX,
            clientY,
            screenX: clientX,
            screenY: clientY,
        };
        const baseMouse = {
            bubbles: true,
            cancelable: true,
            composed: true,
            view: window,
            button: 0,
            detail: 1,
            clientX,
            clientY,
            screenX: clientX,
            screenY: clientY,
        };

        try {
            if (typeof PointerEvent === 'function') {
                element.dispatchEvent(new PointerEvent('pointerdown', { ...basePointer, buttons: 1, pressure: 0.5 }));
            }
            element.dispatchEvent(new MouseEvent('mousedown', { ...baseMouse, buttons: 1 }));
            if (typeof PointerEvent === 'function') {
                element.dispatchEvent(new PointerEvent('pointerup', { ...basePointer, buttons: 0, pressure: 0 }));
            }
            element.dispatchEvent(new MouseEvent('mouseup', { ...baseMouse, buttons: 0 }));
            element.dispatchEvent(new MouseEvent('click', { ...baseMouse, buttons: 0 }));
        } finally {
            if (preventDefaultNavigation) {
                window.removeEventListener('click', preventOnce);
            }
        }
    };

    const isUnsupportedKeepEarningCard = ({ title, description, href }) => {
        const text = `${title || ''} ${description || ''}`;
        if (/bing image creator|image creator|set as wallpaper/i.test(text)) {
            return true;
        }
        if (/[?&]form=airwpc\b/i.test(href || '')) {
            return true;
        }
        return false;
    };

    const collectActionableLinkElements = sectionName => {
        const section = findSection(sectionName);
        if (!section) return [];
        const links = section.querySelectorAll('[role="group"] a[href]');
        const items = [];
        const isKeepEarning = sectionName.toLowerCase() === 'keep earning';
        for (const link of links) {
            if (!isCardActionable(link)) continue;
            const { title, description, href } = getCardDetails(link);
            if (!isAllowedBingUrl(href)) continue;
            if (isKeepEarning && isUnsupportedKeepEarningCard({ title, description, href })) continue;
            items.push({ element: link, title: title || sectionName, href });
        }
        return items;
    };

    const getExploreAttemptCount = title => {
        const today = getTodayString();
        const data = GM_getValue(exploreAttemptsKey, { date: today, counts: {} });
        if (!data || data.date !== today || !data.counts) {
            return 0;
        }
        const key = normalizeText(title).toLowerCase();
        return data.counts[key] || 0;
    };

    const recordExploreAttempt = title => {
        const today = getTodayString();
        const raw = GM_getValue(exploreAttemptsKey, null);
        const data = raw && raw.date === today && raw.counts ? raw : { date: today, counts: {} };
        const key = normalizeText(title).toLowerCase();
        data.counts[key] = (data.counts[key] || 0) + 1;
        GM_setValue(exploreAttemptsKey, data);
    };

    const resolveExploreKeyword = (title, description, attemptCount = getExploreAttemptCount(title)) => {
        const combined = `${title || ''} ${description || ''}`.trim();
        for (const entry of exploreKeywordTemplates) {
            if (entry.pattern.test(combined)) {
                return entry.candidates[attemptCount % entry.candidates.length];
            }
        }

        const cleanedDesc = normalizeText(description)
            .replace(/^search\s+(on|using)\s+bing\s+(for|to)\s+(?:(?:a|an|the)\s+)?/i, '')
            .replace(/\bnear you\b/gi, 'near me')
            .replace(/\byour\b/gi, 'my')
            .replace(/[.!?]+$/, '')
            .trim();

        const cleanedTitle = normalizeText(title).replace(/[.!?]+$/, '').trim();
        if (attemptCount % 2 === 1 && cleanedTitle) {
            return cleanedTitle;
        }
        return cleanedDesc || cleanedTitle || 'bing trending news';
    };

    const collectExploreCards = () => {
        const section = findSection('explore on bing');
        if (!section) return { items: [], elements: [] };
        const cards = section.querySelectorAll('[role="group"] a, [role="group"] [role="link"]');
        const items = [];
        const elements = [];
        for (const card of cards) {
            if (!isCardActionable(card)) continue;
            const { title, description, href } = getCardDetails(card);
            if (!title) continue;
            items.push({
                title,
                description,
                entryUrl: isAllowedBingUrl(href) ? href : exploreEntryUrl,
                keyword: resolveExploreKeyword(title, description),
            });
            elements.push(card);
        }
        return { items, elements };
    };

    const findReadyToClaimButton = () => {
        const mainButtons = document.querySelectorAll('main button');
        const buttons = mainButtons.length ? mainButtons : document.querySelectorAll('button');
        for (const btn of buttons) {
            if (/ready to claim/i.test(normalizeText(btn.textContent))) {
                return btn;
            }
        }
        return null;
    };

    const getPendingClaimPoints = btn => {
        const pointsText = btn?.querySelector('p.text-pageHeader')?.textContent || btn?.textContent || '0';
        const match = normalizeText(pointsText).replace(/,/g, '').match(/\d+/);
        return match ? parseInt(match[0], 10) : 0;
    };

    const isDashboardLoggedInDom = () => {
        return Boolean(
            findSection('daily set') ||
            findReadyToClaimButton() ||
            document.querySelector('main a[href="/redeem"], main a[href*="/redeem"]')
        );
    };

    const isEarnLoggedInDom = () => {
        return Boolean(findSection('explore on bing') || findSection('keep earning'));
    };

    // --- TIMERS & HUMAN SIMULATION ---

    const clearDelayTimer = () => {
        if (activeWaitCancel) {
            activeWaitCancel();
            activeWaitCancel = null;
        }
        if (delayTimer) {
            clearInterval(delayTimer);
            delayTimer = null;
        }
    };

    const stopWorkers = () => {
        clearDelayTimer();
        if (scrollTimer) {
            clearInterval(scrollTimer);
            scrollTimer = null;
        }
    };

    const waitSeconds = (seconds, onTick = null) => {
        if (seconds <= 0) return Promise.resolve(true);
        return new Promise(resolve => {
            clearDelayTimer();
            const endAt = Date.now() + seconds * 1000;
            let lastRemain = seconds;
            let settled = false;

            const finish = ok => {
                if (settled) return;
                settled = true;
                activeWaitCancel = null;
                if (delayTimer) {
                    clearInterval(delayTimer);
                    delayTimer = null;
                }
                resolve(ok);
            };
            activeWaitCancel = () => finish(false);

            delayTimer = setInterval(() => {
                const remain = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
                if (remain !== lastRemain) {
                    lastRemain = remain;
                    if (typeof onTick === 'function') {
                        onTick(remain);
                    }
                }
                if (Date.now() >= endAt) {
                    finish(true);
                }
            }, 250);
        });
    };

    const pretendHuman = () => {
        if (scrollTimer) {
            clearInterval(scrollTimer);
            scrollTimer = null;
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });

        let ticks = 120;
        scrollTimer = setInterval(() => {
            ticks--;
            if (ticks <= 0 || document.documentElement.scrollTop >= document.documentElement.scrollHeight - document.documentElement.clientHeight) {
                clearInterval(scrollTimer);
                scrollTimer = null;
                window.scrollTo({ top: 0, behavior: 'smooth' });
                return;
            }
            const number = Math.floor(Math.random() * 10) + 1;
            if (number < 3) {
                window.scrollTo({ top: document.documentElement.scrollTop - 200, behavior: 'smooth' });
            } else if (number > 5) {
                window.scrollTo({ top: document.documentElement.scrollTop + 100, behavior: 'smooth' });
            }
        }, 500);
    };

    // --- KEYWORD GENERATOR ---

    const generateKeywordList = size => {
        if (size <= 0) return [];
        const generatedKeywords = [];
        for (let i = 0; i < size; i++) {
            if (Math.random() < 0.7) {
                generatedKeywords.push(defaultKeywords[Math.floor(Math.random() * defaultKeywords.length)]);
            } else {
                const wordCount = Math.floor(Math.random() * 3) + 2;
                const newPhrase = [];
                for (let j = 0; j < wordCount; j++) {
                    newPhrase.push(wordPool[Math.floor(Math.random() * wordPool.length)]);
                }
                generatedKeywords.push(newPhrase.join(' '));
            }
        }
        return [...new Set(generatedKeywords)];
    };

    const getSearchInfo = () => {
        return new Promise((resolve, reject) => {
            const today = new Date();
            today.setHours(0, 0, 0, 0);

            const saveConfig = GM_getValue(keywordsKey);
            if (saveConfig && saveConfig.time === today.getTime() && saveConfig.keywords.length > 0) {
                const keyword = saveConfig.keywords[0];
                saveConfig.keywords.splice(0, 1);
                GM_setValue(keywordsKey, saveConfig);
                resolve(keyword);
                return;
            }

            const keywords = generateKeywordList(100);
            if (keywords && keywords.length > 0) {
                const keyword = keywords[0];
                keywords.splice(0, 1);
                GM_setValue(keywordsKey, {
                    time: today.getTime(),
                    source: 0,
                    keywords: keywords,
                });
                resolve(keyword);
            } else {
                reject(new Error('Default keyword list is empty.'));
            }
        });
    };

    const buildSearchUrl = keyword => {
        const queryInput = document.getElementById('sb_form_q');
        const pq = queryInput ? encodeURIComponent(queryInput.value) || '' : '';
        const param = `?q=${encodeURIComponent(keyword)}&form=QBLH&sp=-1&lq=0&pq=${pq}&sc=0-0&qs=n&sk=&cvid=${generateRandomString(32)}&brs=1`;
        GM_setValue(searchParamKey, param);
        return `${searchHost}/search${param}`;
    };

    const submitBingSearchBox = keyword => {
        const form = document.getElementById('sb_form');
        const input = document.getElementById('sb_form_q');
        if (form && input) {
            input.focus();
            input.value = keyword;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
            try {
                if (typeof form.requestSubmit === 'function') {
                    form.requestSubmit();
                } else {
                    form.submit();
                }
            } catch (_) {
                form.submit();
            }
            setTimeout(() => {
                location.href = buildSearchUrl(keyword);
            }, 3000);
            return true;
        }
        location.href = buildSearchUrl(keyword);
        return false;
    };

    // --- UI: FLOATING BUTTON & TASK CARD ---

    const removeTaskCard = () => {
        clearDelayTimer();
        const taskCard = document.getElementById('reward-task');
        if (taskCard) {
            taskCard.remove();
        }
    };

    const showTaskCard = ({
        progressText = '-',
        statusText = 'Running...',
        delayText = '',
        delaySeconds = 0,
        isCompleted = false,
        autoClose = false,
        passThrough = false,
        onFinish = null,
    }) => {
        removeTaskCard();

        const root = document.createElement('div');
        root.id = 'reward-task';
        if (passThrough) root.className = 'pass-through';

        const content = document.createElement('div');
        content.className = 'reward-task-content';

        const heading = document.createElement('h2');
        heading.textContent = 'Rewards Task';
        content.appendChild(heading);

        const makeRow = (labelText, valueId, valueText) => {
            const row = document.createElement('div');
            row.className = 'item-row';
            const label = document.createElement('span');
            label.className = 'label';
            label.textContent = labelText;
            const value = document.createElement('span');
            value.className = 'value';
            value.id = valueId;
            value.textContent = valueText;
            row.append(label, value);
            return row;
        };

        content.appendChild(makeRow('Progress', 'reward-task-progress', progressText));
        content.appendChild(makeRow('Status', 'reward-task-status', statusText));

        const progressContainer = document.createElement('div');
        progressContainer.className = 'progress-container';
        const progressBarEl = document.createElement('div');
        progressBarEl.id = 'reward-progress-bar';
        progressBarEl.className = 'progress-bar';
        progressContainer.appendChild(progressBarEl);
        content.appendChild(progressContainer);

        const defaultCompletedDelayText = (autoClose && autoCloseTabDelaySeconds > 0)
            ? `Closing tab in ${autoCloseTabDelaySeconds}s`
            : 'Closing soon';

        const footerRow = document.createElement('div');
        footerRow.className = 'item-row';
        const delayEl = document.createElement('span');
        delayEl.id = 'reward-task-delay';
        delayEl.className = 'value';
        delayEl.style.cssText = 'font-size: 13px; color: #888;';
        delayEl.textContent = delayText || (isCompleted ? defaultCompletedDelayText : (delaySeconds > 0 ? `Next step in ${delaySeconds}s` : 'Working...'));

        const btnWrap = document.createElement('div');
        btnWrap.className = 'btn-wrap';
        const btnStop = document.createElement('button');
        btnStop.id = 'reward-task-stop';
        btnStop.type = 'button';
        btnStop.className = 'reward-task-btn warning';
        btnStop.textContent = isCompleted ? 'Close' : 'Stop';
        btnWrap.appendChild(btnStop);

        footerRow.append(delayEl, btnWrap);
        content.appendChild(footerRow);
        root.appendChild(content);
        document.body.appendChild(root);

        btnStop.onclick = () => {
            if (loadState()) {
                appendRunLog('stop', 'Stopped by user (card button)');
            }
            stop();
            removeTaskCard();
        };

        if (isCompleted) {
            const bar = document.getElementById('reward-progress-bar');
            if (bar) bar.style.width = '100%';
            if (autoClose && autoCloseTabDelaySeconds > 0) {
                waitSeconds(autoCloseTabDelaySeconds, remain => {
                    const domDelay = document.getElementById('reward-task-delay');
                    if (domDelay) {
                        domDelay.textContent = remain > 0 ? `Closing tab in ${remain}s` : 'Closing tab...';
                    }
                }).then(completed => {
                    if (!completed) return;
                    removeTaskCard();
                    try {
                        window.close();
                    } catch (_) {}
                });
                return;
            }
            if (closeTaskCardDelaySeconds > 0) {
                setTimeout(() => {
                    removeTaskCard();
                }, closeTaskCardDelaySeconds * 1000);
            }
            return;
        }

        if (delaySeconds > 0 && typeof onFinish === 'function') {
            const totalDelay = delaySeconds;
            const progressBar = document.getElementById('reward-progress-bar');
            waitSeconds(delaySeconds, remain => {
                const domDelay = document.getElementById('reward-task-delay');
                if (domDelay) {
                    domDelay.textContent = remain > 0 ? `Next step in ${remain}s` : 'Navigating...';
                }
                if (progressBar) {
                    const percent = ((totalDelay - remain) / totalDelay) * 100;
                    progressBar.style.width = `${percent}%`;
                }
            }).then(completed => {
                if (!completed) return;
                const statusDom = document.getElementById('reward-task-status');
                if (statusDom) statusDom.textContent = 'Navigating...';
                if (progressBar) progressBar.style.width = '100%';
                onFinish();
            });
        }
    };

    const showRunLogsModal = () => {
        const existing = document.getElementById('reward-log-modal');
        if (existing) existing.remove();

        const formattedText = formatAllRunLogs();
        console.log('[Rewards Script] Run Logs:\n' + formattedText);

        const modal = document.createElement('div');
        modal.id = 'reward-log-modal';

        const box = document.createElement('div');
        box.className = 'reward-log-box';

        const title = document.createElement('h2');
        title.textContent = `Rewards Run Logs (Last ${maxStoredRuns})`;

        const pre = document.createElement('pre');
        pre.className = 'reward-log-pre';
        pre.textContent = formattedText;

        const actions = document.createElement('div');
        actions.className = 'reward-log-actions';

        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'reward-task-btn';
        copyBtn.textContent = 'Copy';
        copyBtn.onclick = async () => {
            const textToCopy = pre.textContent || '';
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(textToCopy);
                } else {
                    throw new Error('Clipboard API unavailable');
                }
            } catch (_) {
                const ta = document.createElement('textarea');
                ta.value = textToCopy;
                ta.style.cssText = 'position: fixed; opacity: 0; pointer-events: none;';
                document.body.appendChild(ta);
                ta.select();
                try {
                    document.execCommand('copy');
                } catch (__) {}
                ta.remove();
            }
            copyBtn.textContent = 'Copied!';
            setTimeout(() => {
                copyBtn.textContent = 'Copy';
            }, 1500);
        };

        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'reward-task-btn secondary';
        clearBtn.textContent = 'Clear';
        clearBtn.onclick = () => {
            GM_setValue(runLogsKey, []);
            pre.textContent = 'No run logs recorded yet.';
        };

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'reward-task-btn warning';
        closeBtn.textContent = 'Close';
        closeBtn.onclick = () => modal.remove();

        modal.onclick = e => {
            if (e.target === modal) modal.remove();
        };

        actions.append(copyBtn, clearBtn, closeBtn);
        box.append(title, pre, actions);
        modal.appendChild(box);
        document.body.appendChild(modal);
    };

    const syncStartButton = () => {
        if (!isTopFrame || !isRewardsHost) return;
        const existing = document.getElementById('reward-task-start');
        const shouldShow = startBtn && isRewardsEntryPath() && !loadState();

        if (!shouldShow) {
            if (existing) existing.remove();
            return;
        }
        if (existing) return;

        const btn = document.createElement('button');
        btn.textContent = startBtnText;
        btn.id = 'reward-task-start';
        btn.type = 'button';
        btn.classList.add('reward-task-btn');
        btn.onclick = () => {
            start();
        };
        document.body.appendChild(btn);
    };

    const watchRewardsSpaRoutes = () => {
        if (!isTopFrame || !isRewardsHost) return;
        const wrapHistory = method => {
            const original = history[method];
            history[method] = function (...args) {
                const res = original.apply(this, args);
                setTimeout(syncStartButton, 100);
                return res;
            };
        };
        wrapHistory('pushState');
        wrapHistory('replaceState');
        window.addEventListener('popstate', () => setTimeout(syncStartButton, 100));
        setInterval(() => {
            if (location.pathname !== lastKnownPath) {
                lastKnownPath = location.pathname;
                syncStartButton();
            }
        }, 1000);
    };

    // --- CORE FLOW CONTROL ---

    const stop = () => {
        GM_setValue(countKey, 0);
        GM_setValue(stateKey, null);
        stopWorkers();
        syncStartButton();
    };

    const finishTask = (state, { progressText, statusText, delayText = '' }) => {
        const shouldAutoClose = Boolean(state && state.autoRun);
        appendRunLog('finish', `${progressText} | ${statusText} | autoClose=${shouldAutoClose}`);
        stop();
        showTaskCard({
            progressText,
            statusText,
            delayText,
            isCompleted: true,
            autoClose: shouldAutoClose,
        });
    };

    const start = (forcedMode = null, autoRun = false) => {
        const mode = forcedMode || (isMobileDevice() ? 'search_only' : 'full');
        GM_setValue(countKey, 0);
        const state = createInitialState(mode, autoRun);
        saveState(state);
        markMasterTab(state.runId);
        startRunLog(mode, autoRun);
        syncStartButton();

        if (isRewardsHost && location.pathname.startsWith('/dashboard')) {
            handleCollectDashboard(state);
            return;
        }
        if (isRewardsHost && location.pathname.startsWith('/earn') && mode === 'search_only') {
            handleCollectDashboard(state, true);
            return;
        }
        location.href = rewardsDashboardUrl;
    };

    const advanceToExploreOrNext = state => {
        if (state.exploreQueue.length > 0) {
            const next = state.exploreQueue.shift();
            state.phase = 'run_explore_entry';
            state.currentExplore = {
                ...next,
                index: state.exploreTotal - state.exploreQueue.length,
            };
            saveState(state);
            location.href = next.entryUrl || exploreEntryUrl;
            return;
        }
        state.phase = 'run_keep_earning';
        saveState(state);
        location.href = rewardsEarnUrl;
    };

    const advanceToKeepEarningOrSearches = state => {
        if (state.mode !== 'daily_only' && state.searchCount < searchTimes) {
            appendRunLog('search', `Starting regular searches from ${state.searchCount}/${searchTimes}`);
            state.phase = 'run_searches';
            saveState(state);
            triggerRegularSearch(state);
            return;
        }
        advanceToClaimOrComplete(state);
    };

    const advanceToClaimOrComplete = state => {
        if (state.mode === 'full' || state.mode === 'daily_only') {
            state.phase = 'run_claim';
            saveState(state);
            location.href = rewardsDashboardUrl;
            return;
        }
        finishTask(state, {
            progressText: `${searchTimes} / ${searchTimes}`,
            statusText: 'Completed',
        });
    };

    const triggerRegularSearch = state => {
        getSearchInfo().then(keyword => {
            state.searchCount += 1;
            state.phase = 'run_searches';
            saveState(state);
            location.href = buildSearchUrl(keyword);
        }).catch(err => {
            finishTask(state, {
                progressText: `${state.searchCount} / ${searchTimes}`,
                statusText: 'Stopped (Keyword Error)',
                delayText: err.message,
            });
        });
    };

    // --- PHASE HANDLERS (TOP FRAME) ---

    const runPressAndOpenTasks = async (typeLabel, items, sectionName = '') => {
        for (let i = 0; i < items.length; i++) {
            if (!loadState()) return false;
            const item = items[i];
            showTaskCard({
                progressText: `${typeLabel} ${i + 1} / ${items.length}`,
                statusText: item.title,
                delayText: 'Triggering task...',
            });

            let targetEl = item.element;
            if ((!targetEl || !targetEl.isConnected) && sectionName) {
                const fresh = collectActionableLinkElements(sectionName).find(
                    c => c.title === item.title && c.href === item.href
                );
                if (fresh) {
                    targetEl = fresh.element;
                }
            }
            if (targetEl && targetEl.isConnected) {
                triggerReactPress(targetEl, true);
            }
            await sleep(1500);
            if (!loadState()) return false;

            let openedTab = null;
            if (typeof GM_openInTab === 'function' && isAllowedBingUrl(item.href)) {
                openedTab = GM_openInTab(appendChildTabHash(item.href), { active: true, insert: true, setParent: true });
            }

            const dwellSeconds = randomInt(clickTaskDelaySecondsMin, clickTaskDelaySecondsMax);
            const domDelay = document.getElementById('reward-task-delay');
            if (domDelay) domDelay.textContent = `Next step in ${dwellSeconds}s`;

            const completed = await waitSeconds(dwellSeconds, remain => {
                const d = document.getElementById('reward-task-delay');
                if (d) d.textContent = remain > 0 ? `Next step in ${remain}s` : 'Closing tab...';
                const p = document.getElementById('reward-progress-bar');
                if (p) p.style.width = `${((dwellSeconds - remain) / dwellSeconds) * 100}%`;
            });

            try {
                if (openedTab && typeof openedTab.close === 'function') {
                    openedTab.close();
                }
            } catch (_) {}

            if (!completed || !loadState()) return false;
            await sleep(500);
        }
        return true;
    };

    const runKeepEarningFromDom = async (state, keepEarningCards) => {
        appendRunLog('keep', `KeepEarning=${keepEarningCards.length}${keepEarningCards.length ? ' [' + keepEarningCards.map(c => c.title).join(', ') + ']' : ''}`);
        if (keepEarningCards.length > 0) {
            markMasterTab(state.runId);
            state.phase = 'run_keep_earning';
            state.keepEarningRunning = true;
            state.keepEarningTotal = keepEarningCards.length;
            saveState(state);

            const completed = await runPressAndOpenTasks('Keep Earning', keepEarningCards, 'keep earning');
            if (!completed || !loadState()) return;
        }

        const latest = loadState();
        if (!latest) return;
        latest.keepEarningRunning = false;
        advanceToKeepEarningOrSearches(latest);
    };

    const handleCollectDashboard = async (state, allowEarnPage = false) => {
        if (!isRewardsHost || (!location.pathname.startsWith('/dashboard') && !(allowEarnPage && location.pathname.startsWith('/earn')))) {
            location.href = rewardsDashboardUrl;
            return;
        }

        markMasterTab(state.runId);

        const retryCount = state.loginRetries || 0;
        showTaskCard({
            progressText: 'Login Check',
            statusText: retryCount > 0
                ? `Verifying Rewards session (retry ${retryCount}/${maxLoginRetries})...`
                : 'Verifying Rewards session...',
            delayText: 'Please wait',
        });

        const loggedIn = await waitForCondition(
            () => {
                if (!loadState()) return 'stopped';
                return (allowEarnPage && location.pathname.startsWith('/earn'))
                    ? (sectionHasCards('explore on bing') || sectionHasCards('keep earning'))
                    : isDashboardLoggedInDom();
            },
            loginWaitTimeoutMs
        );

        const latestState = loadState();
        if (!latestState || loggedIn === 'stopped') return; // Stopped by user

        if (!loggedIn) {
            const currentRetries = latestState.loginRetries || 0;
            if (currentRetries < maxLoginRetries) {
                latestState.loginRetries = currentRetries + 1;
                saveState(latestState);
                appendRunLog(
                    'dashboard',
                    `Login check timed out (${Math.round(loginWaitTimeoutMs / 1000)}s); reloading (retry ${latestState.loginRetries}/${maxLoginRetries})`
                );
                showTaskCard({
                    progressText: 'Login Check',
                    statusText: 'Session still loading, reloading...',
                    delayText: `Retry ${latestState.loginRetries}/${maxLoginRetries}`,
                });
                location.href = rewardsDashboardUrl;
                return;
            }
            appendRunLog(
                'dashboard',
                `Login check failed after ${currentRetries} retry (${Math.round(loginWaitTimeoutMs / 1000)}s each) | path=${location.pathname} title="${normalizeText(document.title).slice(0, 60)}"`
            );
            finishTask(latestState, {
                progressText: 'Stopped',
                statusText: 'Not logged in',
                delayText: 'Sign in to Microsoft Rewards first',
            });
            return;
        }

        if (latestState.mode === 'search_only') {
            appendRunLog('dashboard', 'Login verified; mode=search_only -> bing.com');
            latestState.phase = 'run_searches';
            saveState(latestState);
            location.href = `${searchHost}/`;
            return;
        }

        if (!sectionHasCards('daily set')) {
            await waitForCondition(() => !loadState() || sectionHasCards('daily set'), 6000);
        }
        await sleep(1000);
        if (!loadState()) return;

        const dailySetCards = collectActionableLinkElements('daily set');
        appendRunLog('dashboard', `DailySet=${dailySetCards.length}${dailySetCards.length ? ' [' + dailySetCards.map(c => c.title).join(', ') + ']' : ''}`);

        if (dailySetCards.length > 0) {
            latestState.phase = 'run_daily_set';
            latestState.dailySetTotal = dailySetCards.length;
            saveState(latestState);

            const completed = await runPressAndOpenTasks('Daily Set', dailySetCards, 'daily set');
            if (!completed || !loadState()) return;
        }

        const latest = loadState();
        if (!latest) return;
        latest.phase = 'collect_earn';
        saveState(latest);
        location.href = rewardsEarnUrl;
    };

    const handleCollectEarn = async state => {
        if (!isRewardsHost || !location.pathname.startsWith('/earn')) {
            location.href = rewardsEarnUrl;
            return;
        }

        const earnRetryCount = state.earnRetries || 0;
        showTaskCard({
            progressText: 'Collecting',
            statusText: earnRetryCount > 0
                ? `Scanning Explore & Keep earning (retry ${earnRetryCount}/${maxEarnRetries})...`
                : 'Scanning Explore & Keep earning...',
            delayText: 'Please wait',
        });

        let hydrated = await waitForCondition(
            () => {
                if (!loadState()) return 'stopped';
                return sectionHasCards('explore on bing') && sectionHasCards('keep earning');
            },
            earnDomWaitTimeoutMs
        );
        if (!loadState() || hydrated === 'stopped') return;

        const bothReady = Boolean(hydrated);
        if (!bothReady) {
            const expandedExplore = ensureSectionExpanded('explore on bing');
            const expandedKeep = ensureSectionExpanded('keep earning');
            if (expandedExplore || expandedKeep) {
                appendRunLog('earn', 'Expanded collapsed /earn section(s)');
            }
            hydrated = await waitForCondition(
                () => {
                    if (!loadState()) return 'stopped';
                    return sectionHasCards('explore on bing') || sectionHasCards('keep earning');
                },
                4000
            );
            if (!loadState() || hydrated === 'stopped') return;
        }

        const latestState = loadState();
        if (!latestState) return;

        const exploreReady = sectionHasCards('explore on bing');
        const keepReady = sectionHasCards('keep earning');
        if (!exploreReady && !keepReady) {
            const currentRetries = latestState.earnRetries || 0;
            if (currentRetries < maxEarnRetries) {
                latestState.earnRetries = currentRetries + 1;
                saveState(latestState);
                appendRunLog(
                    'earn',
                    `Earn cards empty after ${Math.round(earnDomWaitTimeoutMs / 1000)}s (headings=${isEarnLoggedInDom()}); reloading (retry ${latestState.earnRetries}/${maxEarnRetries})`
                );
                showTaskCard({
                    progressText: 'Collecting',
                    statusText: 'Earn cards still loading, reloading...',
                    delayText: `Retry ${latestState.earnRetries}/${maxEarnRetries}`,
                });
                location.href = rewardsEarnUrl;
                return;
            }
            if (!isEarnLoggedInDom()) {
                appendRunLog('earn', 'Earn page unavailable');
                finishTask(latestState, {
                    progressText: 'Stopped',
                    statusText: 'Earn page unavailable',
                    delayText: 'Check login status and retry',
                });
                return;
            }
            appendRunLog(
                'earn',
                `Earn cards still empty after ${currentRetries} retry | path=${location.pathname} title="${normalizeText(document.title).slice(0, 60)}"`
            );
        }

        await sleep(1000);
        if (!loadState()) return;

        const { items: exploreItems, elements: exploreElements } = collectExploreCards();
        const keepEarningCards = collectActionableLinkElements('keep earning');
        appendRunLog(
            'earn',
            `bothReady=${bothReady} exploreDom=${sectionHasCards('explore on bing')} keepDom=${sectionHasCards('keep earning')} foundExplore=${exploreItems.length} foundKeep=${keepEarningCards.length}`
        );
        if (exploreItems.length > 0) {
            appendRunLog('earn', 'Explore queue: ' + exploreItems.map(item => `"${item.title}" -> "${item.keyword}"`).join('; '));
            for (const el of exploreElements) {
                triggerReactPress(el, true);
                await sleep(300);
                if (!loadState()) return;
            }
            await sleep(1000);
            if (!loadState()) return;
            appendRunLog('earn', `Pressed ${exploreElements.length} Explore card(s) on /earn`);
        }

        latestState.exploreQueue = exploreItems;
        latestState.exploreTotal = exploreItems.length;
        latestState.keepEarningTotal = keepEarningCards.length;
        saveState(latestState);

        if (exploreItems.length > 0) {
            advanceToExploreOrNext(latestState);
            return;
        }

        await runKeepEarningFromDom(latestState, keepEarningCards);
    };

    const handleKeepEarningOnEarn = async state => {
        if (!isRewardsHost || !location.pathname.startsWith('/earn')) {
            location.href = rewardsEarnUrl;
            return;
        }

        showTaskCard({
            progressText: 'Keep Earning',
            statusText: 'Scanning Keep earning tasks...',
            delayText: 'Please wait',
        });

        await waitForCondition(() => sectionHasCards('keep earning'), earnDomWaitTimeoutMs);
        await sleep(1000);
        if (!loadState()) return;

        const keepEarningCards = collectActionableLinkElements('keep earning');

        await runKeepEarningFromDom(state, keepEarningCards);
    };

    const handleExploreEntryPage = state => {
        if (!isBingHost || !state.currentExplore) {
            advanceToKeepEarningOrSearches(state);
            return;
        }
        const index = state.currentExplore.index || 1;
        showTaskCard({
            progressText: `Explore ${index} / ${state.exploreTotal}`,
            statusText: `Preparing: ${state.currentExplore.title}`,
            delaySeconds: exploreEntryDelaySeconds,
            onFinish: () => {
                const latest = loadState();
                if (!latest) return;
                executeExploreSearch(latest);
            },
        });
    };

    const executeExploreSearch = state => {
        const current = state.currentExplore;
        if (!current) {
            advanceToKeepEarningOrSearches(state);
            return;
        }
        const hasForm = Boolean(document.getElementById('sb_form') && document.getElementById('sb_form_q'));
        appendRunLog('explore', `${current.index}/${state.exploreTotal} "${current.title}" -> "${current.keyword}" (via=${hasForm ? 'sb_form' : 'url'})`);
        recordExploreAttempt(current.title);
        state.searchCount += 1;
        state.phase = 'run_explore_search';
        saveState(state);
        submitBingSearchBox(current.keyword);
    };

    const handleExploreSearchPage = state => {
        if (!isBingHost) {
            advanceToExploreOrNext(state);
            return;
        }
        const index = state.currentExplore ? state.currentExplore.index : 1;
        const delay = randomInt(searchDelaySecondsMin, searchDelaySecondsMax) + (state.searchCount % searchSafeDelayTimes !== 1 ? 0 : searchSafeDelaySeconds);

        const progressLabel = state.mode === 'daily_only'
            ? `Explore ${index} / ${state.exploreTotal}`
            : `Explore ${index} / ${state.exploreTotal} · Search ${state.searchCount} / ${searchTimes}`;

        pretendHuman();
        showTaskCard({
            progressText: progressLabel,
            statusText: state.currentExplore ? state.currentExplore.title : 'Explore Search',
            delaySeconds: delay,
            onFinish: () => {
                const latest = loadState();
                if (!latest) return;
                latest.currentExplore = null;
                advanceToExploreOrNext(latest);
            },
        });
    };

    const handleRegularSearchPage = state => {
        if (!isBingHost) {
            location.href = `${searchHost}/`;
            return;
        }

        if (state.searchCount >= searchTimes) {
            appendRunLog('search', `Completed ${state.searchCount}/${searchTimes} searches`);
            const finalDwell = randomInt(clickTaskDelaySecondsMin, clickTaskDelaySecondsMax);
            pretendHuman();
            showTaskCard({
                progressText: `${state.searchCount} / ${searchTimes}`,
                statusText: 'Finishing final search...',
                delaySeconds: finalDwell,
                onFinish: () => {
                    const latest = loadState();
                    if (!latest) return;
                    advanceToClaimOrComplete(latest);
                },
            });
            return;
        }

        const delay = state.searchCount === 0
            ? searchDelaySecondsFirst
            : randomInt(searchDelaySecondsMin, searchDelaySecondsMax) + (state.searchCount % searchSafeDelayTimes !== 0 ? 0 : searchSafeDelaySeconds);

        if (state.searchCount > 0) {
            pretendHuman();
        }

        showTaskCard({
            progressText: `${state.searchCount} / ${searchTimes}`,
            statusText: state.searchCount === 0 ? 'Starting searches...' : 'Waiting...',
            delaySeconds: delay,
            onFinish: () => {
                const latest = loadState();
                if (!latest) return;
                triggerRegularSearch(latest);
            },
        });
    };

    const findClaimActionButton = () => {
        const dialogs = document.querySelectorAll('[role="dialog"]');
        for (const dialog of dialogs) {
            const buttons = dialog.querySelectorAll('button');
            for (const btn of buttons) {
                if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') continue;
                if (/claim points/i.test(normalizeText(btn.textContent))) {
                    return btn;
                }
            }
        }
        return null;
    };

    const handleClaimPhase = async state => {
        if (!isRewardsHost || !location.pathname.startsWith('/dashboard')) {
            location.href = rewardsDashboardUrl;
            return;
        }

        const claimRetryCount = state.claimRetries || 0;
        showTaskCard({
            progressText: 'Claim Points',
            statusText: claimRetryCount > 0
                ? `Checking Ready to claim (retry ${claimRetryCount}/${maxClaimRetries})...`
                : 'Checking Ready to claim...',
            delayText: 'Please wait',
        });

        const claimCardBtn = await waitForCondition(() => {
            if (!loadState()) return 'stopped';
            const btn = findReadyToClaimButton();
            return btn && getPendingClaimPoints(btn) > 0 ? btn : null;
        }, claimWaitTimeoutMs);
        const latestState = loadState();
        if (!latestState || claimCardBtn === 'stopped') return;

        if (!claimCardBtn) {
            const rawBtn = findReadyToClaimButton();
            const rawPoints = rawBtn ? getPendingClaimPoints(rawBtn) : null;
            const currentRetries = latestState.claimRetries || 0;
            if (currentRetries < maxClaimRetries) {
                latestState.claimRetries = currentRetries + 1;
                saveState(latestState);
                appendRunLog(
                    'claim',
                    `No pending points yet (${Math.round(claimWaitTimeoutMs / 1000)}s, btnFound=${Boolean(rawBtn)}, rawPoints=${rawPoints}); reloading (retry ${latestState.claimRetries}/${maxClaimRetries})`
                );
                showTaskCard({
                    progressText: 'Claim Points',
                    statusText: 'Refreshing Ready to claim...',
                    delayText: `Retry ${latestState.claimRetries}/${maxClaimRetries}`,
                });
                location.href = rewardsDashboardUrl;
                return;
            }
            appendRunLog(
                'claim',
                `No pending claim points found after ${currentRetries} retry (btnFound=${Boolean(rawBtn)}, rawPoints=${rawPoints})`
            );
            finishTask(latestState, {
                progressText: 'All Done',
                statusText: 'Completed (No pending points)',
            });
            return;
        }

        await sleep(1500);
        if (!loadState()) return;

        const latestCardBtn = findReadyToClaimButton() || claimCardBtn;
        const pendingPoints = getPendingClaimPoints(latestCardBtn);
        appendRunLog('claim', `Ready to claim points: ${pendingPoints}`);

        showTaskCard({
            progressText: `+${pendingPoints} pts`,
            statusText: 'Opening Claim drawer...',
            delayText: 'Claiming points...',
            passThrough: true,
        });

        let claimActionBtn = null;
        for (let attempt = 1; attempt <= 3; attempt++) {
            const freshCardBtn = findReadyToClaimButton();
            if (freshCardBtn) {
                triggerReactPress(freshCardBtn, false);
            }
            claimActionBtn = await waitForCondition(findClaimActionButton, 2000, 250);
            if (!loadState()) return;
            if (claimActionBtn) break;
            appendRunLog('claim', `Claim drawer retry attempt: ${attempt}`);
        }

        if (!claimActionBtn) {
            appendRunLog('claim', 'Claim button unavailable after retries');
            finishTask(latestState, {
                progressText: 'All Done',
                statusText: 'Completed (Claim button unavailable)',
            });
            return;
        }

        await sleep(500);
        if (!loadState()) return;

        triggerReactPress(claimActionBtn, false);
        appendRunLog('claim', 'Clicked Claim points button');
        await sleep(2500);
        if (!loadState()) return;

        const stillThere = findClaimActionButton();
        if (stillThere) {
            triggerReactPress(stillThere, false);
            appendRunLog('claim', 'Retried Claim points button');
            await sleep(2500);
            if (!loadState()) return;
        }

        const closeBtn = document.querySelector('[role="dialog"] button[aria-label="Close"], [role="dialog"] button[slot="close"]');
        if (closeBtn) {
            triggerReactPress(closeBtn, false);
        }

        finishTask(latestState, {
            progressText: `Claimed +${pendingPoints}`,
            statusText: 'Completed',
        });
    };

    // --- MENU REGISTRATION ---

    const registerMenuCommand = () => {
        GM_registerMenuCommand('Start Tasks', () => start());
        GM_registerMenuCommand('Start Daily & Claim Only', () => start('daily_only'));
        GM_registerMenuCommand('Start Searches Only', () => start('search_only'));
        GM_registerMenuCommand('View Run Logs', () => showRunLogsModal());
        GM_registerMenuCommand('Stop', () => {
            if (loadState()) {
                appendRunLog('stop', 'Stopped by user (menu)');
            }
            stop();
            removeTaskCard();
        });
    };

    // --- SCRIPT ENTRY POINT ---

    registerMenuCommand();

    if (isChildTabMarker()) {
        return; // Child tab opened by GM_openInTab
    }

    if (isRewardsHost) {
        syncStartButton();
        watchRewardsSpaRoutes();
    }

    const activeState = loadState();
    if (activeState) {
        switch (activeState.phase) {
            case 'collect_dashboard':
                handleCollectDashboard(activeState);
                break;
            case 'collect_earn':
                handleCollectEarn(activeState);
                break;
            case 'run_daily_set':
                if (isBingHost || (isRewardsHost && activeState.runId && !isMasterTab(activeState.runId))) {
                    return; // Child tab opened by GM_openInTab; master tab on /dashboard manages progression
                }
                handleCollectDashboard(activeState);
                break;
            case 'run_explore_entry':
                handleExploreEntryPage(activeState);
                break;
            case 'run_explore_search':
                handleExploreSearchPage(activeState);
                break;
            case 'run_keep_earning':
                if (isBingHost || (isRewardsHost && activeState.keepEarningRunning && activeState.runId && !isMasterTab(activeState.runId))) {
                    return; // Child tab opened by GM_openInTab; master tab on /earn manages progression
                }
                handleKeepEarningOnEarn(activeState);
                break;
            case 'run_searches':
                handleRegularSearchPage(activeState);
                break;
            case 'run_claim':
                handleClaimPhase(activeState);
                break;
            default:
                stop();
                break;
        }
        return;
    }

    if (isAutoRunRequest()) {
        start(null, true);
    }
})();
