/**
 * DOM utility: wait for a CSS selector to appear.
 */

import { deepQuerySelectorAll } from '~/lib/profiles/matcher';
import { LOG_PREFIX } from './constants';

import type { ContentScriptCtx } from './types';

/**
 * Wait for a CSS selector to appear in the DOM.
 * Resolves immediately if the element already exists.
 * Uses a MutationObserver that disconnects once the element is found
 * or the content script is invalidated. Times out after 15 seconds.
 */
export function waitForSelector(ctx: ContentScriptCtx, selector: string): Promise<void> {
  return new Promise((resolve) => {
    if (deepQuerySelectorAll(document, selector).length > 0) {
      resolve();
      return;
    }

    const TIMEOUT_MS = 15_000;
    let settled = false;

    const observer = new MutationObserver(() => {
      if (deepQuerySelectorAll(document, selector).length > 0) {
        settled = true;
        observer.disconnect();
        resolve();
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });

    // Timeout fallback — scan with whatever is available
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        observer.disconnect();
        console.warn(`${LOG_PREFIX} Timed out waiting for "${selector}" — scanning anyway`);
        resolve();
      }
    }, TIMEOUT_MS);

    ctx.onInvalidated(() => {
      if (!settled) {
        settled = true;
        observer.disconnect();
        clearTimeout(timer);
        resolve();
      }
    });
  });
}
