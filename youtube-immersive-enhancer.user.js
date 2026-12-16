// ==UserScript==
// @name         YouTube Immersive Enhancer
// @name:zh-CN   YouTube 沉浸式观影增强
// @namespace    https://github.com/AKAPZG
// @version      1.7.1
// @description  Automatically enable theater mode, subtitles, auto-HD, speed through ads, close autoplay, and clean page ads/Shorts/pause overlay.
// @description:zh-CN  自动开启剧场模式、字幕、最高画质、秒跳广告、关闭连播，屏蔽Shorts、暂停推荐遮罩、片尾卡片与页面推广广告。
// @author       AKAPZG
// @license      MIT
// @match        *://*.youtube.com/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=youtube.com
// @downloadURL  https://raw.githubusercontent.com/akapzg/My-Scripts/main/youtube-immersive-enhancer.user.js
// @updateURL    https://raw.githubusercontent.com/akapzg/My-Scripts/main/youtube-immersive-enhancer.user.js
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function() {
    'use strict';

    // ==========================================
    // 配置区域 (可自行修改)
    // ==========================================
    const CONFIG = {
        enableTheater: true,    // 开启剧场模式
        enableCC: true,         // 开启字幕
        autoHD: true,           // 自动最高画质
        preferredSpeed: 1.0,    // 默认播放倍速 (1.0为正常速度, 可改为1.25, 1.5等)
        disableAutoplay: true,  // 关闭自动连播 (倒计时播放下一个视频)
        autoSkipAds: true,      // 自动跳过贴片和横幅广告
        hideShorts: true,       // 隐藏首页、搜索页和侧边栏的 Shorts
        hidePauseOverlay: true, // 隐藏暂停遮罩、片尾推荐卡片、右上角信息卡与水印
        cleanPageAds: true      // 净化视频流、商品栏与侧边栏的静态推广卡片
    };

    // 0. 预设 YouTube 官方剧场模式 Cookie (wide=1)，使页面原生以剧场模式初始化
    if (CONFIG.enableTheater) {
        document.cookie = 'wide=1; domain=.youtube.com; path=/; max-age=31536000; SameSite=Lax';
    }

    // 注入页面净化 CSS 规则 (Shorts、暂停遮罩、片尾干扰、推广卡片)
    // 拆分独立规则块：防止旧版 iPadOS WebKit 或浏览器因单条高级选择器不兼容而丢弃整段规则
    let customCSS = '';

    if (CONFIG.hideShorts) {
        customCSS += `
            /* Block A: 直接标签与属性选择器 (零 :has()，全平台稳定兼容) */
            ytd-reel-shelf-renderer,
            ytd-reel-item-renderer,
            ytm-reel-shelf-renderer,
            ytm-shorts-lockup-view-model,
            ytm-shorts-lockup-view-model-v2,
            ytd-rich-shelf-renderer[is-shorts],
            [is-shorts],
            yt-tab-shape[tab-title="Shorts"],
            a#endpoint[title="Shorts"],
            ytd-game-card-renderer {
                display: none !important;
            }

            /* Block B: 首页/搜索页/播放页容器级隐藏 (严格扁平 :has()，禁止嵌套 :has()) */
            ytd-rich-section-renderer:has(a[href*="/shorts/"]),
            ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-shorts]),
            ytd-rich-section-renderer:has(ytm-shorts-lockup-view-model),
            grid-shelf-view-model:has(a[href*="/shorts/"]),
            grid-shelf-view-model:has(ytm-shorts-lockup-view-model),
            ytd-shelf-renderer:has(a[href*="/shorts/"]),
            ytd-item-section-renderer:has(ytd-reel-shelf-renderer),
            ytd-item-section-renderer:has(grid-shelf-view-model a[href*="/shorts/"]),
            ytd-item-section-renderer:has(ytm-shorts-lockup-view-model),
            ytd-rich-item-renderer:has(a[href*="/shorts/"]),
            ytd-video-renderer:has(a[href*="/shorts/"]),
            ytd-compact-video-renderer:has(a[href*="/shorts/"]),
            yt-lockup-view-model:has(a[href*="/shorts/"]),
            ytd-video-renderer:has(ytd-thumbnail-overlay-time-status-renderer[overlay-style="SHORTS"]),
            ytd-rich-section-renderer:has(a[href*="/playables"]) {
                display: none !important;
            }

            /* Block C: 左侧完整侧栏 / 迷你侧栏 / 移动端底栏 Shorts 入口 */
            ytd-guide-entry-renderer:has(a[title="Shorts"]),
            ytd-guide-entry-renderer:has(a[title*="Shorts"]),
            ytd-guide-entry-renderer:has(a[aria-label*="Shorts"]),
            ytd-guide-entry-renderer:has(a[href*="/shorts"]),
            ytd-mini-guide-entry-renderer:has(a[title="Shorts"]),
            ytd-mini-guide-entry-renderer:has(a[aria-label*="Shorts"]),
            ytd-mini-guide-entry-renderer:has(a[href*="/shorts"]),
            ytm-pivot-bar-item-renderer:has(.pivot-shorts) {
                display: none !important;
            }
        `;
    }

    if (CONFIG.hidePauseOverlay) {
        customCSS += `
            /* 屏蔽暂停遮罩、片尾遮挡画面的推荐卡片(.ytp-ce-element)、右上角推荐气泡与右下角订阅水印 */
            .ytp-pause-overlay,
            .ytp-pause-overlay-container,
            .ytp-ce-element,
            .ytp-cards-teaser,
            .ytp-cards-button,
            .iv-branding,
            .annotation {
                display: none !important;
            }
        `;
    }

    if (CONFIG.cleanPageAds) {
        customCSS += `
            /* 净化页面静态推广、带货商品架、购票横幅、置顶赞助与会员促销弹窗 */
            #player-ads,
            #masthead-ad,
            ytd-ad-slot-renderer,
            ytd-in-feed-ad-layout-renderer,
            ytd-banner-promo-renderer,
            ytd-statement-banner-renderer,
            ytd-merch-shelf-renderer,
            ytd-ticket-shelf-renderer,
            ytd-brand-video-shelf-renderer,
            ytd-brand-video-singleton-renderer,
            ytd-promoted-sparkles-web-renderer,
            ytd-promoted-sparkles-text-search-renderer,
            ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-structured-description-Product"] {
                display: none !important;
            }
        `;
    }

    function injectCSS() {
        if (!customCSS || document.getElementById('yt-immersive-style')) return;
        const target = document.head || document.documentElement;
        if (!target) return;
        const styleNode = document.createElement('style');
        styleNode.id = 'yt-immersive-style';
        styleNode.textContent = customCSS;
        target.appendChild(styleNode);
    }
    injectCSS();
    document.addEventListener('DOMContentLoaded', injectCSS);

    let lastVideoId = null;
    let appliedStates = {};
    let theaterAttempts = 0;
    let theaterCheckPending = false;
    let qualityAttempts = 0;
    let lastViewportWidth = window.innerWidth;
    let wasAdPlaying = false;
    let originalMutedState = false;

    // 触控设备检测 (如 iPad Safari 触屏环境)
    const isTouchDevice = ('ontouchstart' in window)
        || (navigator.maxTouchPoints > 0)
        || (/iPad|iPhone|iPod|Android/i.test(navigator.userAgent));

    /**
     * 查找剧场模式切换按钮
     */
    function findTheaterButton() {
        return document.querySelector('.ytp-size-button')
            || document.querySelector('button[aria-label*="Theater"]')
            || document.querySelector('button[aria-label*="theater"]')
            || document.querySelector('button[aria-label*="剧场"]')
            || document.querySelector('button[aria-label*="劇院"]')
            || document.querySelector('button[data-tooltip-title*="Theater"]')
            || document.querySelector('button[data-tooltip-title*="剧场"]')
            || document.querySelector('button[data-tooltip-title*="劇院"]');
    }

    /**
     * 判断当前视口/布局是否支持剧场模式 (排除 iPad 竖屏/窄分屏下的单列布局)
     */
    function isTheaterAvailable(watchFlexy, sizeButton) {
        return (sizeButton && sizeButton.offsetParent !== null)
            || (watchFlexy && watchFlexy.hasAttribute('is-two-columns_'))
            || window.innerWidth >= 1016;
    }

    /**
     * 检测当前是否处于剧场模式（严格校验 DOM 属性，移除在 iPad 上会误判的宽度比例检测）
     */
    function isInTheaterMode() {
        const watchFlexy = document.querySelector('ytd-watch-flexy');
        if (!watchFlexy) return false;
        return watchFlexy.hasAttribute('theater') || watchFlexy.hasAttribute('full-bleed-player');
    }

    /**
     * 切换剧场模式（每次尝试只执行单一策略，防止同步连发造成开后又关）
     */
    function triggerTheaterMode(attempt) {
        document.cookie = 'wide=1; domain=.youtube.com; path=/; max-age=31536000; SameSite=Lax';

        const watchFlexy = document.querySelector('ytd-watch-flexy');
        const player = document.getElementById('movie_player');
        const sizeButton = findTheaterButton();

        if (attempt === 0) {
            if (sizeButton && sizeButton.offsetParent !== null) {
                sizeButton.click();
                return true;
            }
            if (watchFlexy) {
                watchFlexy.dispatchEvent(new CustomEvent('yt-set-theater-mode-enabled', {
                    detail: { enabled: true },
                    bubbles: true,
                    composed: true
                }));
                return true;
            }
            return false;
        }

        if (attempt === 1) {
            if (sizeButton && sizeButton.offsetParent !== null) {
                // 如果 attempt 0 走的是 Polymer 事件，这里尝试点击按钮；如果 attempt 0 点的按钮，这里补发 Polymer 事件
                if (watchFlexy) {
                    watchFlexy.dispatchEvent(new CustomEvent('yt-set-theater-mode-enabled', {
                        detail: { enabled: true },
                        bubbles: true,
                        composed: true
                    }));
                } else {
                    sizeButton.click();
                }
                return true;
            }
            if (watchFlexy) {
                watchFlexy.dispatchEvent(new CustomEvent('yt-set-theater-mode-enabled', {
                    detail: { enabled: true },
                    bubbles: true,
                    composed: true
                }));
                return true;
            }
            return false;
        }

        if (attempt === 2) {
            if (!isTouchDevice && player) {
                try { player.focus(); } catch (e) {}
                player.dispatchEvent(new KeyboardEvent('keydown', {
                    key: 't',
                    code: 'KeyT',
                    keyCode: 84,
                    which: 84,
                    bubbles: true,
                    cancelable: true
                }));
                return true;
            }
            if (isTouchDevice && sizeButton && sizeButton.offsetParent !== null) {
                ['pointerdown', 'mousedown', 'mouseup', 'click'].forEach(type => {
                    sizeButton.dispatchEvent(new MouseEvent(type, {
                        bubbles: true,
                        cancelable: true,
                        view: window
                    }));
                });
                return true;
            }
            return false;
        }

        // Attempt 3+ 终极兜底
        if (watchFlexy && isTheaterAvailable(watchFlexy, sizeButton)) {
            watchFlexy.theater = true;
            watchFlexy.setAttribute('theater', '');
            watchFlexy.setAttribute('full-bleed-player', '');
            window.dispatchEvent(new Event('resize'));
            return true;
        }

        return false;
    }

    function applyVideoSettings() {
        injectCSS();
        if (!window.location.pathname.startsWith('/watch')) return;

        const urlParams = new URLSearchParams(window.location.search);
        const videoId = urlParams.get('v');
        if (!videoId) return;

        // 如果检测到打开了新的视频，重置状态
        if (lastVideoId !== videoId) {
            lastVideoId = videoId;
            theaterAttempts = 0;
            theaterCheckPending = false;
            qualityAttempts = 0;
            appliedStates = {
                theater: !CONFIG.enableTheater,
                cc: !CONFIG.enableCC,
                quality: !CONFIG.autoHD,
                speed: false, // 倍速每次新视频都需要重新确认
                autoplay: !CONFIG.disableAutoplay
            };
        }

        // 检查是否全部应用完毕，完毕则直接返回以节省性能
        const allApplied = Object.values(appliedStates).every(v => v === true);
        if (allApplied) return;

        // 抓取核心控件
        const watchFlexy = document.querySelector('ytd-watch-flexy');
        const player = document.getElementById('movie_player');
        const video = document.querySelector('video.html5-main-video');

        // 【关键修复】判断视频是否真正开始加载或播放，并排除贴片广告期间的误标记
        // iOS Safari 经常会在用户手动点击播放前，阻止视频的初始化和 UI 的完全渲染
        const isVideoReady = video && video.readyState > 0;
        const isVideoPlaying = video && !video.paused;
        const isAdShowing = player && (player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting'));

        if (watchFlexy && player) {
            
            // 1. 剧场模式 (单策略分步执行 + 互斥锁 + iPad 竖屏等待保护)
            if (!appliedStates.theater && !theaterCheckPending) {
                const sizeButton = findTheaterButton();
                if (isInTheaterMode()) {
                    appliedStates.theater = true;
                } else if (isTheaterAvailable(watchFlexy, sizeButton)) {
                    theaterCheckPending = true;
                    triggerTheaterMode(theaterAttempts);
                    theaterAttempts++;
                    setTimeout(() => {
                        theaterCheckPending = false;
                        if (isInTheaterMode()) {
                            appliedStates.theater = true;
                            console.log('[YouTube 增强] 剧场模式已成功开启');
                        } else if (theaterAttempts >= 5) {
                            appliedStates.theater = true;
                        }
                    }, 500);
                }
            }

            // 2. 关闭连播 (兼容新旧 DOM：aria-checked 在内层，aria-label 在父级 <button>)
            if (!appliedStates.autoplay) {
                const autonavInner = document.querySelector('.ytp-autonav-toggle-button');
                const autonavButton = document.querySelector('button.ytp-autonav-toggle, button[data-tooltip-target-id="ytp-autonav-toggle-button"]')
                    || (autonavInner && autonavInner.closest('button'));
                const targetClickEl = autonavButton || autonavInner;
                if (targetClickEl) {
                    const ariaChecked = (autonavInner && autonavInner.getAttribute('aria-checked'))
                        || targetClickEl.getAttribute('aria-checked');
                    const combinedLabel = [
                        autonavButton && autonavButton.getAttribute('aria-label'),
                        autonavButton && autonavButton.getAttribute('data-tooltip-title'),
                        autonavInner && autonavInner.getAttribute('aria-label'),
                        autonavInner && autonavInner.getAttribute('data-tooltip-title')
                    ].filter(Boolean).join(' ').toLowerCase();

                    const isAutoplayOn = ariaChecked === 'true'
                        || combinedLabel.includes('autoplay is on')
                        || combinedLabel.includes('连播已开启')
                        || combinedLabel.includes('自动播放已开启')
                        || combinedLabel.includes('自動播放已開啟');
                    if (isAutoplayOn) {
                        targetClickEl.click();
                        console.log('[YouTube 增强] 自动连播已关闭');
                    }
                    appliedStates.autoplay = true;
                }
            }

            // 3, 4, 5 的功能强依赖于正片视频流的实际加载 (贴片广告期间跳过，避免误标记)
            // 在 iPad 上，必须等 video 至少 readyState > 0 或正在播放才能有效设置
            if ((isVideoReady || isVideoPlaying) && !isAdShowing) {
                
                // 3. 自动字幕 (修正：先看 aria-pressed，再结合 disabled/tooltip 判断是否真正不可用)
                if (!appliedStates.cc) {
                    const ccButton = document.querySelector('.ytp-subtitles-button');
                    if (ccButton && ccButton.getAttribute('aria-pressed') === 'true') {
                        appliedStates.cc = true;
                    } else if (typeof player.toggleSubtitlesOn === 'function') {
                        player.toggleSubtitlesOn();
                        console.log('[YouTube 增强] 已请求开启字幕 (API)');
                        appliedStates.cc = true;
                    } else if (ccButton) {
                        const ariaLabel = (ccButton.getAttribute('aria-label') || '').toLowerCase();
                        const tooltipTitle = (ccButton.getAttribute('data-tooltip-title') || '').toLowerCase();
                        const isUnavailable = ccButton.disabled
                            || ccButton.getAttribute('aria-disabled') === 'true'
                            || ((ariaLabel.includes('unavailable') || ariaLabel.includes('不可用')) && !tooltipTitle.includes('(c)'));
                        if (isUnavailable) {
                            appliedStates.cc = true;
                        } else {
                            ccButton.click();
                            console.log('[YouTube 增强] 已请求开启字幕 (DOM 点击)');
                            if (!isTouchDevice && ccButton.getAttribute('aria-pressed') !== 'true') {
                                player.dispatchEvent(new KeyboardEvent('keydown', {
                                    key: 'c', code: 'KeyC', keyCode: 67, which: 67,
                                    bubbles: true, cancelable: true
                                }));
                            }
                            appliedStates.cc = true;
                        }
                    }
                }

                // 4. 自动最高画质 (过滤 'auto'，若列表未就绪则重试最多 4 次)
                if (!appliedStates.quality) {
                    const rawLevels = typeof player.getAvailableQualityLevels === 'function'
                        ? player.getAvailableQualityLevels()
                        : [];
                    const concreteLevels = Array.isArray(rawLevels)
                        ? rawLevels.filter(level => level && level !== 'auto')
                        : [];

                    if (concreteLevels.length > 0 || qualityAttempts >= 4) {
                        const targetQuality = concreteLevels.length > 0 ? concreteLevels[0] : 'highres';
                        if (typeof player.setPlaybackQualityRange === 'function') {
                            player.setPlaybackQualityRange(targetQuality, targetQuality);
                        }
                        if (typeof player.setPlaybackQuality === 'function') {
                            player.setPlaybackQuality(targetQuality);
                        }
                        console.log(`[YouTube 增强] 已请求最高画质 (${targetQuality})`);
                        appliedStates.quality = true;
                    } else {
                        qualityAttempts++;
                    }
                }

                // 5. 自动播放倍速 (API + 原生 video 兜底)
                if (!appliedStates.speed) {
                    if (typeof player.setPlaybackRate === 'function') {
                        player.setPlaybackRate(CONFIG.preferredSpeed);
                    }
                    if (video && video.playbackRate !== CONFIG.preferredSpeed) {
                        video.playbackRate = CONFIG.preferredSpeed;
                    }
                    console.log(`[YouTube 增强] 已设置播放倍速为 ${CONFIG.preferredSpeed}x`);
                    appliedStates.speed = true;
                }
            }
        }

        // 绑定原生视频事件（专治 iOS/Safari 延迟加载）
        if (video && !video.dataset.enhancerAttached) {
            video.dataset.enhancerAttached = 'true';
            video.addEventListener('playing', () => {
                applyVideoSettings();
            });
            video.addEventListener('loadedmetadata', () => {
                applyVideoSettings();
            });
        }
    }

    // ==========================================
    // 核心监控与事件驱动
    // ==========================================

    // 1. YouTube 单页 SPA 导航监听 (切视频 0 延迟即时生效)
    document.addEventListener('yt-navigate-finish', () => {
        lastVideoId = null;
        applyVideoSettings();
    });
    window.addEventListener('yt-page-data-updated', () => {
        applyVideoSettings();
    });

    // 2. iPad 旋转横屏 / 分屏窗口拉宽监听 (从窄屏切到宽屏时自动补开剧场模式)
    let resizeTimer = null;
    function handleViewportChange() {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
            const currentWidth = window.innerWidth;
            if (window.location.pathname.startsWith('/watch')
                && CONFIG.enableTheater
                && lastViewportWidth < 1016
                && currentWidth >= 1016
                && !isInTheaterMode()) {
                theaterAttempts = 0;
                theaterCheckPending = false;
                appliedStates.theater = false;
                applyVideoSettings();
            }
            lastViewportWidth = currentWidth;
        }, 350);
    }
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('orientationchange', handleViewportChange);

    // 3. 轻量低频轮询 (每秒一次，全部设置完毕后内部极速 return)
    setInterval(applyVideoSettings, 1000);

    // ==========================================
    // 自动跳过广告 & 弹窗清理逻辑 (独立高频检测)
    // ==========================================
    setInterval(() => {
        if (CONFIG.autoSkipAds) {
            // 1. 尝试点击各类跳过按钮 (兼容新旧类名及插槽)
            const skipButtons = document.querySelectorAll(
                '.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, button.ytp-ad-skip-button, .ytp-ad-skip-button-slot button'
            );
            skipButtons.forEach(btn => {
                if (btn && btn.style.display !== 'none') {
                    btn.click();
                }
            });
            
            const closeButtons = document.querySelectorAll('.ytp-ad-overlay-close-button');
            closeButtons.forEach(btn => {
                if (btn && btn.style.display !== 'none') {
                    btn.click();
                }
            });

            // 2. 不可跳过广告极速快进 (Safari WebKit HLS 安全保护，防止抛错中断后续清理)
            const player = document.getElementById('movie_player');
            const video = document.querySelector('video.html5-main-video');
            if (player && video) {
                const isAdShowing = player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting');
                if (isAdShowing) {
                    if (!wasAdPlaying) {
                        wasAdPlaying = true;
                        originalMutedState = video.muted;
                    }
                    try {
                        video.muted = true;
                    } catch (e) {}
                    try {
                        video.playbackRate = 16;
                    } catch (e) {
                        try { video.playbackRate = 8; } catch (_) {}
                    }
                    try {
                        if (Number.isFinite(video.duration) && video.duration > 0) {
                            video.currentTime = video.duration;
                        }
                    } catch (e) {}
                } else if (wasAdPlaying) {
                    // 广告播放完毕，恢复原声音、倍速，并触发正片设置应用
                    wasAdPlaying = false;
                    try { video.muted = originalMutedState; } catch (e) {}
                    try { video.playbackRate = CONFIG.preferredSpeed; } catch (e) {}
                    appliedStates.quality = !CONFIG.autoHD;
                    appliedStates.speed = false;
                    appliedStates.cc = !CONFIG.enableCC;
                    qualityAttempts = 0;
                    applyVideoSettings();
                }
            }
        }

        // 自动关闭因为强制切换画质导致的 "Experiencing interruptions?" (播放不流畅/中断) 提示
        const toasts = document.querySelectorAll('tp-yt-paper-toast');
        toasts.forEach(toast => {
            if (toast.style.display !== 'none') {
                const text = toast.textContent || '';
                if (text.includes('interruptions') || text.includes('不流畅') || text.includes('中断')) {
                    // 点击内部的按钮或直接隐藏
                    const actionBtn = toast.querySelector('button, yt-button-shape');
                    if (actionBtn) actionBtn.click();
                    toast.style.display = 'none';
                }
            }
        });
    }, 500);

})();
