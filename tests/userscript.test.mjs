import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { test } from "node:test";

const source = readFileSync(
    new URL("../chatgpt-auto-scroll.user.js", import.meta.url),
    "utf8"
);

class FakeClock {
    constructor() {
        this.now = 0;
        this.nextId = 1;
        this.tasks = new Map();
    }

    setTimeout = (callback, delay = 0) => {
        const id = this.nextId++;
        this.tasks.set(id, {
            at: this.now + Number(delay),
            callback
        });
        return id;
    };

    clearTimeout = (id) => {
        this.tasks.delete(id);
    };

    tick(milliseconds) {
        const target = this.now + milliseconds;

        while (true) {
            let nextId = null;
            let nextTask = null;

            for (const [id, task] of this.tasks) {
                if (
                    task.at <= target &&
                    (
                        nextTask === null ||
                        task.at < nextTask.at ||
                        (task.at === nextTask.at && id < nextId)
                    )
                ) {
                    nextId = id;
                    nextTask = task;
                }
            }

            if (nextTask === null) {
                break;
            }

            this.tasks.delete(nextId);
            this.now = nextTask.at;
            nextTask.callback();
        }

        this.now = target;
    }
}

function makeButton({
    connected = true,
    disabled = false,
    visible = true,
    attributes = {},
    style = {}
} = {}) {
    const attributeMap = new Map(Object.entries(attributes));

    return {
        isConnected: connected,
        disabled,
        visible,
        style: {
            display: "block",
            visibility: "visible",
            ...style
        },
        clicks: 0,
        getAttribute(name) {
            return attributeMap.has(name) ? attributeMap.get(name) : null;
        },
        setAttribute(name, value) {
            attributeMap.set(name, value);
        },
        removeAttribute(name) {
            attributeMap.delete(name);
        },
        getClientRects() {
            return this.visible ? [{}] : [];
        },
        click() {
            this.clicks += 1;
        }
    };
}

function createHarness(pathname = "/", {
    historyHooksWritable = true,
    documentReady = true
} = {}) {
    const clock = new FakeClock();
    const listeners = new Map();
    const observers = [];
    let button = null;

    const location = { pathname };

    const history = {
        pushState(_state, _title, url) {
            if (url !== undefined && url !== null) {
                location.pathname = new URL(String(url), "https://chatgpt.com").pathname;
            }
        },
        replaceState(_state, _title, url) {
            if (url !== undefined && url !== null) {
                location.pathname = new URL(String(url), "https://chatgpt.com").pathname;
            }
        }
    };

    if (!historyHooksWritable) {
        Object.defineProperty(history, "pushState", { writable: false });
        Object.defineProperty(history, "replaceState", { writable: false });
    }

    const window = {
        location,
        history,
        setTimeout: clock.setTimeout,
        clearTimeout: clock.clearTimeout,
        getComputedStyle(target) {
            return target.style;
        },
        addEventListener(type, callback) {
            const callbacks = listeners.get(type) ?? [];
            callbacks.push(callback);
            listeners.set(type, callbacks);
        }
    };

    class FakeMutationObserver {
        constructor(callback) {
            this.callback = callback;
            this.disconnected = false;
            observers.push(this);
        }

        observe(target, options) {
            this.target = target;
            this.options = options;
        }

        disconnect() {
            this.disconnected = true;
        }

        trigger() {
            if (!this.disconnected) {
                this.callback([], this);
            }
        }
    }

    const document = {
        documentElement: documentReady ? {} : null,
        querySelector(selector) {
            assert.equal(selector, 'button[aria-label="Scroll to bottom"]');
            return button;
        }
    };

    runInNewContext(source, {
        window,
        document,
        MutationObserver: FakeMutationObserver,
        Date: { now: () => clock.now },
        Promise
    });

    return {
        clock,
        window,
        document,
        observers,
        setButton(nextButton) {
            button = nextButton;
        },
        dispatch(type) {
            for (const callback of listeners.get(type) ?? []) {
                callback();
            }
        }
    };
}

async function flushMicrotasks() {
    await Promise.resolve();
}

test("scrolls a directly opened conversation after the initial delay", () => {
    const harness = createHarness("/c/conversation-1");
    const button = makeButton();
    harness.setButton(button);

    harness.clock.tick(449);
    assert.equal(button.clicks, 0);

    harness.clock.tick(1);
    assert.equal(button.clicks, 1);
});

test("retries while the scroll button has not been rendered yet", () => {
    const harness = createHarness("/c/conversation-1");

    harness.clock.tick(450);
    const button = makeButton();
    harness.setButton(button);
    harness.clock.tick(250);

    assert.equal(button.clicks, 1);
});

test("retries until the scroll button becomes enabled", () => {
    const harness = createHarness("/c/conversation-1");
    const button = makeButton({ disabled: true });
    harness.setButton(button);

    harness.clock.tick(450);
    assert.equal(button.clicks, 0);

    button.disabled = false;
    harness.clock.tick(250);
    assert.equal(button.clicks, 1);
});

test("rejects unusable buttons and retries when they become usable", () => {
    const unusableStates = [
        { attributes: { "aria-disabled": "true" } },
        { attributes: { "aria-hidden": "true" } },
        { connected: false },
        { visible: false },
        { style: { display: "none" } },
        { style: { visibility: "hidden" } },
        { style: { visibility: "collapse" } }
    ];

    for (const state of unusableStates) {
        const harness = createHarness("/c/conversation-1");
        const button = makeButton(state);
        harness.setButton(button);

        harness.clock.tick(450);
        assert.equal(button.clicks, 0);

        button.isConnected = true;
        button.visible = true;
        button.style.display = "block";
        button.style.visibility = "visible";
        button.removeAttribute("aria-disabled");
        button.removeAttribute("aria-hidden");

        harness.clock.tick(250);
        assert.equal(button.clicks, 1);
    }
});

test("detects GPT conversation routes reached through pushState", async () => {
    const harness = createHarness("/");
    const button = makeButton();
    harness.setButton(button);

    harness.window.history.pushState(
        {},
        "",
        "/g/gpt-example/c/conversation-2"
    );
    await flushMicrotasks();

    harness.clock.tick(450);
    assert.equal(button.clicks, 1);
});

test("replaceState cancels the old route attempt and schedules the new route", async () => {
    const harness = createHarness("/c/old-conversation");
    const button = makeButton();
    harness.setButton(button);

    harness.clock.tick(200);
    harness.window.history.replaceState({}, "", "/c/new-conversation");
    await flushMicrotasks();

    harness.clock.tick(250);
    assert.equal(button.clicks, 0);

    harness.clock.tick(200);
    assert.equal(button.clicks, 1);
});

test("navigation away from a conversation cancels its pending attempt", async () => {
    const harness = createHarness("/c/conversation-1");
    const button = makeButton();
    harness.setButton(button);

    harness.clock.tick(200);
    harness.window.history.pushState({}, "", "/");
    await flushMicrotasks();

    harness.clock.tick(2_000);
    assert.equal(button.clicks, 0);
});

test("popstate navigation into a conversation is detected", async () => {
    const harness = createHarness("/");
    const button = makeButton();
    harness.setButton(button);

    harness.window.location.pathname = "/c/back-navigation";
    harness.dispatch("popstate");
    await flushMicrotasks();

    harness.clock.tick(450);
    assert.equal(button.clicks, 1);
});

test("waits for documentElement before installing the route observer", () => {
    const harness = createHarness("/c/conversation-1", { documentReady: false });
    const button = makeButton();
    harness.setButton(button);

    assert.equal(harness.observers.length, 1);
    assert.equal(harness.observers[0].target, harness.document);

    harness.document.documentElement = {};
    harness.observers[0].trigger();

    assert.equal(harness.observers[0].disconnected, true);
    assert.equal(harness.observers.length, 2);
    assert.equal(harness.observers[1].target, harness.document.documentElement);

    harness.clock.tick(450);
    assert.equal(button.clicks, 1);
});

test("MutationObserver remains a fallback when history hooks cannot be installed", async () => {
    const harness = createHarness("/", { historyHooksWritable: false });
    const button = makeButton();
    harness.setButton(button);

    harness.window.location.pathname = "/c/observer-navigation";
    harness.observers[0].trigger();
    await flushMicrotasks();

    harness.clock.tick(450);
    assert.equal(button.clicks, 1);
});

test("does not click a button after the maximum wait has expired", () => {
    const harness = createHarness("/c/conversation-1");
    const button = makeButton();

    harness.clock.tick(8_000);
    harness.setButton(button);
    harness.clock.tick(250);

    assert.equal(button.clicks, 0);
});

test("does nothing outside a conversation route", () => {
    const harness = createHarness("/");
    const button = makeButton();
    harness.setButton(button);

    harness.clock.tick(10_000);
    assert.equal(button.clicks, 0);
});

test("does not schedule a second click for the same route", async () => {
    const harness = createHarness("/c/conversation-1");
    const button = makeButton();
    harness.setButton(button);

    harness.clock.tick(450);
    assert.equal(button.clicks, 1);

    harness.observers[0].trigger();
    await flushMicrotasks();
    harness.clock.tick(1_000);

    assert.equal(button.clicks, 1);
});

test("userscript metadata is scoped and requests no privileged access", () => {
    assert.match(source, /@match\s+https:\/\/chatgpt\.com\/\*/);
    assert.match(source, /@match\s+https:\/\/chat\.openai\.com\/\*/);
    const grantLines = source.match(/^\s*\/\/\s*@grant\s+.+$/gm) ?? [];
    assert.deepEqual(grantLines.map((line) => line.trim().split(/\s+/).at(-1)), ["none"]);
    assert.match(source, /@noframes/);
    assert.match(source, /@updateURL\s+https:\/\/raw\.githubusercontent\.com\/milan483\/chatgpt-auto-scroll-userscript\/main\/chatgpt-auto-scroll\.user\.js/);
    assert.match(source, /@downloadURL\s+https:\/\/raw\.githubusercontent\.com\/milan483\/chatgpt-auto-scroll-userscript\/main\/chatgpt-auto-scroll\.user\.js/);
    assert.doesNotMatch(source, /@connect\b|GM_[A-Za-z0-9_]+|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|\bfetch\s*\(/);
});
