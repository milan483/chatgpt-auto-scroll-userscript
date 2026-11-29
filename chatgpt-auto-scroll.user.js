// ==UserScript==
// @name         ChatGPT Auto Scroll to Bottom
// @namespace    https://github.com/milan483/chatgpt-auto-scroll-userscript
// @version      1.0.0
// @description  Automatically scrolls to the latest message when opening a ChatGPT conversation.
// @homepageURL  https://github.com/milan483/chatgpt-auto-scroll-userscript
// @supportURL   https://github.com/milan483/chatgpt-auto-scroll-userscript/issues
// @downloadURL  https://raw.githubusercontent.com/milan483/chatgpt-auto-scroll-userscript/main/chatgpt-auto-scroll.user.js
// @updateURL    https://raw.githubusercontent.com/milan483/chatgpt-auto-scroll-userscript/main/chatgpt-auto-scroll.user.js
// @match        https://chatgpt.com/*
// @match        https://chat.openai.com/*
// @run-at       document-start
// @grant        none
// @noframes
// @license      MIT
// ==/UserScript==

(() => {
    "use strict";

    const BUTTON_SELECTOR = 'button[aria-label="Scroll to bottom"]';
    const INITIAL_DELAY_MS = 450;
    const RETRY_INTERVAL_MS = 250;
    const MAX_WAIT_MS = 8_000;

    let currentConversationRoute = getConversationRoute();
    let attemptTimer = null;
    let attemptGeneration = 0;
    let routeObserver = null;
    let routeCheckQueued = false;

    function getConversationRoute() {
        const pathname = window.location.pathname;

        // Supports /c/{conversation-id} and /g/{gpt-id}/c/{conversation-id}.
        return /^\/(?:g\/[^/]+\/)?c\/[^/]+(?:\/.*)?$/.test(pathname)
            ? pathname
            : null;
    }

    function isUsableButton(button) {
        if (!button || !button.isConnected || button.disabled) {
            return false;
        }

        if (
            button.getAttribute("aria-hidden") === "true" ||
            button.getAttribute("aria-disabled") === "true"
        ) {
            return false;
        }

        if (button.getClientRects().length === 0) {
            return false;
        }

        const style = window.getComputedStyle(button);
        return (
            style.display !== "none" &&
            style.visibility !== "hidden" &&
            style.visibility !== "collapse"
        );
    }

    function cancelPendingAttempt() {
        attemptGeneration += 1;

        if (attemptTimer !== null) {
            window.clearTimeout(attemptTimer);
            attemptTimer = null;
        }
    }

    function scheduleScroll(route) {
        cancelPendingAttempt();

        const generation = attemptGeneration;
        const deadline = Date.now() + MAX_WAIT_MS;

        function attempt() {
            if (
                generation !== attemptGeneration ||
                route !== currentConversationRoute
            ) {
                return;
            }

            attemptTimer = null;

            // Check the deadline before looking for a button so retries cannot
            // click after the bounded wait has expired.
            if (Date.now() >= deadline) {
                return;
            }

            const button = document.querySelector(BUTTON_SELECTOR);

            if (isUsableButton(button)) {
                button.click();
                return;
            }

            attemptTimer = window.setTimeout(attempt, RETRY_INTERVAL_MS);
        }

        attemptTimer = window.setTimeout(attempt, INITIAL_DELAY_MS);
    }

    function checkForRouteChange() {
        const nextRoute = getConversationRoute();

        if (nextRoute === currentConversationRoute) {
            return;
        }

        currentConversationRoute = nextRoute;

        if (nextRoute) {
            scheduleScroll(nextRoute);
        } else {
            cancelPendingAttempt();
        }
    }

    function installHistoryHooks() {
        for (const method of ["pushState", "replaceState"]) {
            const original = window.history[method];

            if (typeof original !== "function") {
                continue;
            }

            const wrapped = function (...args) {
                const result = Reflect.apply(original, this, args);
                queueRouteCheck();
                return result;
            };

            try {
                window.history[method] = wrapped;
            } catch {
                // The MutationObserver and popstate listener remain as fallbacks.
            }
        }
    }

    function queueRouteCheck() {
        if (routeCheckQueued) {
            return;
        }

        routeCheckQueued = true;

        Promise.resolve().then(() => {
            routeCheckQueued = false;
            checkForRouteChange();
        });
    }

    function installRouteObserver() {
        if (routeObserver || !document.documentElement) {
            return;
        }

        routeObserver = new MutationObserver(queueRouteCheck);
        routeObserver.observe(document.documentElement, {
            childList: true,
            subtree: true
        });
    }

    function waitForDocumentElement() {
        if (document.documentElement) {
            installRouteObserver();
            return;
        }

        const documentObserver = new MutationObserver(() => {
            if (!document.documentElement) {
                return;
            }

            documentObserver.disconnect();
            installRouteObserver();
            checkForRouteChange();
        });

        documentObserver.observe(document, { childList: true });
    }

    installHistoryHooks();
    window.addEventListener("popstate", queueRouteCheck);
    waitForDocumentElement();

    // Also handle a conversation loaded directly, rather than reached by navigation.
    if (currentConversationRoute) {
        scheduleScroll(currentConversationRoute);
    }
})();
