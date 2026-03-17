/**
 * DOM utility: wait for a CSS selector to appear.
 */

import { deepQuerySelectorAll } from '~/lib/profiles/matcher';
import { LOG_PREFIX } from './constants';

import type { ContentScriptCtx } from './types';

/**
 * How long to wait for the gate selector before giving up.
 *
 * On matching SPA pages (e.g. GitLab issue pages), the gate element
 * typically appears within 1-2 seconds. 5 seconds is generous enough
 * to cover slow connections / heavy pages while avoiding the previous
 * 15-second penalty on every non-issue page of a matched domain
 * (login pages, settings, dashboards, etc.).
 */
const TIMEOUT_MS = 5_000;

/**
 * Wait for a CSS selector to appear in the DOM.
 * Resolves immediately if the element already exists.
 * Uses a MutationObserver that disconnects once the element is found
 * or the content script is invalidated. Times out after {@link TIMEOUT_MS}.
 *
 * A timeout is *not* an error — it is the normal outcome on pages where
 * the domain matches a profile but the page has no trackable items
 * (e.g. login pages, settings, dashboards). The log is therefore emitted
 * at `debug` level, not `warn`.
 */
export function waitForSelector(ctx: ContentScriptCtx, selector: string): Promise<void> {
  return new Promise((resolve) => {
    if (deepQuerySelectorAll(document, selector).length > 0) {
      resolve();
      return;
    }

    let settled = false;

    const observer = new MutationObserver(() => {
      if (deepQuerySelectorAll(document, selector).length > 0) {
        settled = true;
        observer.disconnect();
        resolve();
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });

    // Timeout fallback — scan with whatever is available.
    // This is expected on non-issue pages of matched domains.
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        observer.disconnect();
        console.debug(
          `${LOG_PREFIX} Gate selector not found after ${String(TIMEOUT_MS)}ms — page has no trackable items`,
        );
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
