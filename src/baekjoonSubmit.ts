// Baekjoon Online Judge (acmicpc.net) submission support.
//
// The code is filled into the submit form in the user's own logged-in tab and
// the page's own submit button is pressed. CAPTCHAs are never bypassed: if the
// page shows a Turnstile challenge, we wait until it has been completed.

import log from './log';

declare const browser: any;

export const isBaekjoonProblem = (problemUrl: string) => {
    try {
        const host = new URL(problemUrl).hostname;
        return host === 'acmicpc.net' || host === 'www.acmicpc.net';
    } catch {
        return false;
    }
};

/** Map a problem page URL to its submit page URL (always on www). */
export const getBaekjoonSubmitUrl = (problemUrl: string): string | null => {
    let path: string;
    try {
        path = new URL(problemUrl).pathname;
    } catch {
        return null;
    }
    const base = 'https://www.acmicpc.net';
    let m = path.match(/^\/problem\/(\d+)\/?$/);
    if (m) return `${base}/submit/${m[1]}`;
    m = path.match(/^\/contest\/problem\/(\d+)\/(\d+)\/?$/);
    if (m) return `${base}/contest/submit/${m[1]}/${m[2]}`;
    m = path.match(/^\/submit\/(\d+)\/?$/);
    if (m) return `${base}/submit/${m[1]}`;
    m = path.match(/^\/contest\/submit\/(\d+)\/(\d+)\/?$/);
    if (m) return `${base}/contest/submit/${m[1]}/${m[2]}`;
    return null;
};

/**
 * Patterns for BOJ language names (option text), keyed by the Codeforces
 * compiler id that CPH sends. The first option matching the first pattern wins.
 */
const CPP17 = [/^C\+\+17$/i, /^C\+\+20$/i, /^C\+\+\d*$/i];
const CPP20 = [/^C\+\+20$/i, /^C\+\+17$/i, /^C\+\+\d*$/i];
const PYTHON = [/^Python 3$/i, /^Python/i];
const PYPY = [/^PyPy3$/i, /^PyPy/i];
const JAVA = [/^Java 11$/i, /^Java\s?\d+$/i, /^Java/i];
const ID_TO_PATTERNS: Record<number, RegExp[]> = {
    54: CPP17,
    50: CPP17,
    42: CPP17,
    61: CPP17,
    59: CPP17,
    2: CPP17,
    89: CPP20,
    91: CPP20,
    52: [/^C\+\+17 \(Clang\)$/i, /Clang/i, ...CPP17],
    43: [/^C11$/i, /^C99$/i, /^C\d*$/i],
    65: [/^C#/i],
    79: [/^C#/i],
    9: [/^C#/i],
    28: [/^D$/i, /^D\b/i],
    87: JAVA,
    60: JAVA,
    36: JAVA,
    83: [/^Kotlin \(JVM\)$/i, /^Kotlin/i],
    88: [/^Kotlin \(JVM\)$/i, /^Kotlin/i],
    19: [/^OCaml/i],
    3: [/Pascal/i],
    4: [/Pascal/i],
    51: [/Pascal/i],
    13: [/^Perl/i],
    6: [/^PHP/i],
    34: [/^node\.js$/i, /JavaScript/i],
    55: [/^node\.js$/i, /JavaScript/i],
    40: PYPY,
    41: PYPY,
    70: PYPY,
    31: PYTHON,
    7: PYTHON,
    67: [/^Ruby/i],
    32: [/^Go$/i, /^Go\b/i],
    75: [/^Rust 2021$/i, /^Rust/i],
    98: [/^Rust 2021$/i, /^Rust/i],
    20: [/^Scala/i],
    12: [/^Haskell/i],
};

/**
 * Runs inside the BOJ submit page (MAIN world). Must be self-contained: it is
 * serialized and injected, so it cannot reference anything outside itself.
 */
const fillBaekjoonForm = (
    sourceCode: string,
    patterns: [string, string][],
): string => {
    // Firefox content scripts see the page through Xray wrappers.
    const page: any = (window as any).wrappedJSObject ?? window;

    const form = document.getElementById('submit_form') as HTMLFormElement;
    const select = document.querySelector(
        'select[name="language"]',
    ) as HTMLSelectElement | null;
    const cmEl = document.querySelector('.CodeMirror') as any;
    const textarea = document.querySelector(
        'textarea[name="source"]',
    ) as HTMLTextAreaElement | null;
    const submitBtn = (document.getElementById('submit_button') ??
        form?.querySelector(
            'button[type="submit"], input[type="submit"]',
        )) as HTMLElement | null;

    if (!select || !submitBtn || (!cmEl && !textarea)) {
        alert(
            'CPH Submit: could not find the Baekjoon submit form. Make sure you are logged in and can submit to this problem.',
        );
        return 'no-form';
    }

    const options = Array.from(select.options);
    let chosen: HTMLOptionElement | undefined;
    for (const [src, flags] of patterns) {
        const re = new RegExp(src, flags);
        chosen = options.find((o) => re.test(o.text.trim()));
        if (chosen) break;
    }
    if (chosen) {
        select.value = chosen.value;
        // BOJ uses the jQuery "chosen" plugin for this select.
        if (page.jQuery) {
            page.jQuery(select)
                .val(chosen.value)
                .trigger('chosen:updated')
                .trigger('change');
        } else {
            select.dispatchEvent(new Event('change', { bubbles: true }));
        }
    }

    const cm = cmEl ? (cmEl.wrappedJSObject ?? cmEl).CodeMirror : null;
    if (cm) {
        cm.setValue(sourceCode);
        cm.save?.();
    }
    if (textarea) {
        textarea.value = sourceCode;
    }

    if (!chosen) {
        alert(
            'CPH Submit: could not find a matching Baekjoon language. Please select it manually and submit.',
        );
        return 'no-language';
    }

    // BOJ uses invisible reCAPTCHA v3: the page's own click handler requests
    // the token, so its (always empty) g-recaptcha-response field must not be
    // waited on. Only a Cloudflare Turnstile widget, if one ever appears, is
    // waited for until the browser/user completes it. Nothing is bypassed.
    const started = Date.now();
    const timer = setInterval(() => {
        const turnstile = document.querySelector(
            'input[name="cf-turnstile-response"]',
        ) as HTMLInputElement | null;
        if (!turnstile || turnstile.value) {
            clearInterval(timer);
            submitBtn.click();
        } else if (Date.now() - started > 5 * 60 * 1000) {
            clearInterval(timer);
        }
    }, 500);
    submitBtn.scrollIntoView({ block: 'center' });
    return 'ok';
};

export const handleBaekjoonSubmit = async (
    languageId: number,
    sourceCode: string,
    problemUrl: string,
) => {
    log('Handling Baekjoon submit for', problemUrl);

    const submitUrl = getBaekjoonSubmitUrl(problemUrl);
    if (!submitUrl) {
        log('Unrecognized Baekjoon URL', problemUrl);
        return;
    }

    const patterns: [string, string][] = (ID_TO_PATTERNS[languageId] ?? []).map(
        (re) => [re.source, re.flags],
    );

    const tab = await chrome.tabs.create({ active: true, url: submitUrl });
    const tabId = tab.id as number;
    chrome.windows.update(tab.windowId, { focused: true });

    chrome.tabs.onUpdated.addListener(
        function listener(updatedTabId, changeInfo) {
            if (updatedTabId !== tabId || changeInfo.status !== 'complete') {
                return;
            }
            chrome.tabs.onUpdated.removeListener(listener);

            // Give the page's own scripts (CodeMirror, chosen) time to init.
            setTimeout(async () => {
                if (
                    typeof browser !== 'undefined' &&
                    typeof browser.tabs?.executeScript === 'function'
                ) {
                    await browser.tabs.executeScript(tabId, {
                        code: `(${fillBaekjoonForm.toString()})(${JSON.stringify(
                            sourceCode,
                        )}, ${JSON.stringify(patterns)});`,
                    });
                } else {
                    await chrome.scripting.executeScript({
                        target: { tabId, allFrames: false },
                        world: 'MAIN',
                        func: fillBaekjoonForm,
                        args: [sourceCode, patterns],
                    });
                }
                log('Baekjoon form filled');
            }, 1500);
        },
    );
};
