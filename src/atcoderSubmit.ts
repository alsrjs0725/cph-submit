// AtCoder submission support.
//
// The code is filled into the submit form on the task page in the user's own
// logged-in tab. Cloudflare Turnstile is never bypassed: we only wait until the
// browser itself has issued a token (or the user has completed the challenge)
// and then press the page's own submit button.

import log from './log';

declare const browser: any;

export const isAtCoderProblem = (problemUrl: string) => {
    try {
        return new URL(problemUrl).hostname === 'atcoder.jp';
    } catch {
        return false;
    }
};

/**
 * Patterns for AtCoder language names, keyed by the Codeforces compiler id
 * that CPH sends. The first dropdown option matching the first pattern wins.
 */
const CPP = [/^C\+\+\s?\d+ \(GCC/i, /^C\+\+/i];
const PYTHON = [/^Python \(CPython 3/i, /^Python/i];
const PYPY = [/^Python \(PyPy 3/i, /PyPy/i];
const ID_TO_PATTERNS: Record<number, RegExp[]> = {
    54: CPP,
    50: CPP,
    42: CPP,
    61: CPP,
    89: CPP,
    91: CPP,
    59: CPP,
    2: CPP,
    52: [/^C\+\+.*Clang/i, ...CPP],
    65: [/^C#/],
    79: [/^C#/],
    9: [/^C#/],
    28: [/^D \(/],
    87: [/^Java\s?\d/i, /^Java\b/i],
    60: [/^Java\s?\d/i, /^Java\b/i],
    36: [/^Java\s?\d/i, /^Java\b/i],
    83: [/^Kotlin/i],
    88: [/^Kotlin/i],
    19: [/^OCaml/i],
    3: [/Pascal/i],
    4: [/Pascal/i],
    51: [/Pascal/i],
    13: [/^Perl/i],
    6: [/^PHP/i],
    34: [/^JavaScript \(Node/i, /^JavaScript/i],
    55: [/^JavaScript \(Node/i, /^JavaScript/i],
    40: PYPY,
    41: PYPY,
    70: PYPY,
    31: PYTHON,
    7: PYTHON,
    67: [/^Ruby/i],
    43: [/^C\d* \(GCC/i, /^C\d* \(/i],
    32: [/^Go \(/i],
    75: [/^Rust/i],
    98: [/^Rust/i],
    20: [/^Scala/i],
    12: [/^Haskell/i],
};

/**
 * Runs inside the AtCoder task page. Must be self-contained: it is
 * serialized and injected, so it cannot reference anything outside itself.
 */
const fillAtCoderForm = (
    sourceCode: string,
    patterns: [string, string][],
): string => {
    // Firefox content scripts see the page through Xray wrappers.
    const page: any = (window as any).wrappedJSObject ?? window;

    const select = document.querySelector(
        'select[name="data.LanguageId"]',
    ) as HTMLSelectElement | null;
    const editorEl = document.querySelector('#editor, .ace_editor');
    const textarea = document.querySelector(
        'textarea[name="sourceCode"]',
    ) as HTMLTextAreaElement | null;
    const submitBtn = document.getElementById('submit') as HTMLElement | null;

    if (!select || !submitBtn || (!editorEl && !textarea)) {
        alert(
            'CPH Submit: could not find the AtCoder submit form. Make sure you are logged in and the contest is open for submissions.',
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
    if (!chosen) {
        alert(
            'CPH Submit: could not find a matching AtCoder language. Please select it manually and submit.',
        );
    } else {
        select.value = chosen.value;
        // select2 listens through jQuery; fall back to a native event.
        if (page.jQuery) {
            page.jQuery(select).val(chosen.value).trigger('change');
        } else {
            select.dispatchEvent(new Event('change', { bubbles: true }));
        }
    }

    if (page.ace && editorEl) {
        page.ace.edit(editorEl).setValue(sourceCode, -1);
    }
    if (textarea) {
        textarea.value = sourceCode;
    }

    if (!chosen) return 'no-language';

    // Wait for the Turnstile token the browser issues (the user may have to
    // complete the challenge), then press the page's submit button.
    const started = Date.now();
    const timer = setInterval(() => {
        const token = document.querySelector(
            'input[name="cf-turnstile-response"]',
        ) as HTMLInputElement | null;
        if (!token || token.value) {
            clearInterval(timer);
            submitBtn.click();
        } else if (Date.now() - started > 5 * 60 * 1000) {
            clearInterval(timer);
        }
    }, 500);
    submitBtn.scrollIntoView({ block: 'center' });
    return 'ok';
};

export const handleAtCoderSubmit = async (
    languageId: number,
    sourceCode: string,
    problemUrl: string,
) => {
    log('Handling AtCoder submit for', problemUrl);

    const patterns: [string, string][] = (ID_TO_PATTERNS[languageId] ?? []).map(
        (re) => [re.source, re.flags],
    );

    const tab = await chrome.tabs.create({ active: true, url: problemUrl });
    const tabId = tab.id as number;
    chrome.windows.update(tab.windowId, { focused: true });

    chrome.tabs.onUpdated.addListener(
        function listener(updatedTabId, changeInfo) {
            if (updatedTabId !== tabId || changeInfo.status !== 'complete') {
                return;
            }
            chrome.tabs.onUpdated.removeListener(listener);

            // Give the page's own scripts (Ace, select2) time to initialize.
            setTimeout(async () => {
                if (
                    typeof browser !== 'undefined' &&
                    typeof browser.tabs?.executeScript === 'function'
                ) {
                    await browser.tabs.executeScript(tabId, {
                        code: `(${fillAtCoderForm.toString()})(${JSON.stringify(
                            sourceCode,
                        )}, ${JSON.stringify(patterns)});`,
                    });
                } else {
                    await chrome.scripting.executeScript({
                        target: { tabId, allFrames: false },
                        world: 'MAIN',
                        func: fillAtCoderForm,
                        args: [sourceCode, patterns],
                    });
                }
                log('AtCoder form filled');
            }, 1500);
        },
    );
};
