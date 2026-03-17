/**
 * Content script — detects platform profiles and injects tracking widgets.
 *
 * When a matching profile is found for the current domain:
 * - Uses CSS selectors to detect trackable items (issues, tasks)
 * - Injects a compact tracking button next to each item
 *
 * When debug mode is active and a debug profile matches:
 * - The debug profile takes priority over all installed profiles
 * - Matched elements are highlighted with colored debug overlays
 *
 * When no profile matches:
 * - Does nothing (the global floating widget fallback was removed; see #7)
 *
 * Uses WXT's createShadowRootUi() for complete style isolation.
 * Never calls the Kimai API directly — all communication goes through
 * messages to the background service worker.
 *
 * This file is a thin orchestrator. The heavy lifting lives in:
 * - ~/lib/content/track-button.ts  — button injection, click handling, state
 * - ~/lib/content/track-dialog.ts  — cascading dropdown dialog (Shadow DOM)
 * - ~/lib/content/debug-overlays.ts — debug overlay visualisation
 * - ~/lib/content/wait-for-selector.ts — DOM readiness helper
 */

import { sendMessage } from '~/lib/messages';
import { matchPage } from '~/lib/profiles/matcher';
import { activeTimesheet } from '~/lib/storage';
import { LOG_PREFIX } from '~/lib/content/constants';
import { waitForSelector } from '~/lib/content/wait-for-selector';
import { removeDebugOverlays, applyDebugOverlays } from '~/lib/content/debug-overlays';
import {
  setContentScriptCtx,
  injectTrackButton,
  updateTrackButtonState,
} from '~/lib/content/track-button';

import type { InstalledProfile } from '~/lib/profiles/types';

type ContentScriptCtx = InstanceType<typeof ContentScriptContext>;

export default defineContentScript({
  matches: ['<all_urls>'],

  async main(ctx) {
    console.log(`${LOG_PREFIX} Content script loaded`);

    // Store ctx so track button click handlers can use it for dialog mounting
    setContentScriptCtx(ctx);

    // Use the debug-aware profile lookup (checks debug profile first)
    const hostname = window.location.hostname;
    const result = await sendMessage({ type: 'GetProfileForDomainWithDebug', hostname });

    if (result.data && result.data.profile) {
      const { profile, isDebug } = result.data;

      if (isDebug) {
        console.log(`${LOG_PREFIX} DEBUG profile matched: "${profile.definition.name}"`);
      } else {
        console.log(`${LOG_PREFIX} Profile matched: "${profile.definition.name}"`);
      }

      await injectProfileWidgets(ctx, profile, isDebug);
    } else {
      // No profile matched — do nothing. The global floating widget is no
      // longer injected on every unmatched page; it served as a development
      // scaffold but is not appropriate as a production fallback on arbitrary
      // sites. See #7.
      console.log(`${LOG_PREFIX} No profile matched, skipping`);
    }
  },
});

// ---------------------------------------------------------------------------
// Profile-based widget injection
// ---------------------------------------------------------------------------

/**
 * Inject tracking buttons next to detected items using profile CSS selectors.
 * Also re-scans on SPA navigation events.
 *
 * When isDebug is true, adds visual debug overlays to matched elements.
 */
async function injectProfileWidgets(
  ctx: ContentScriptCtx,
  profile: InstalledProfile,
  isDebug: boolean,
): Promise<void> {
  // Wait for the gate element before scanning. SPA pages (GitLab) may not
  // have rendered items yet when the content script first runs.
  const gateSelectors = profile.definition.selectors.map((s) => s.isSupported).join(',');
  await waitForSelector(ctx, gateSelectors);
  // Extra delay for SPA rendering of child elements (issueId, issueTitle, etc.)
  await new Promise((r) => setTimeout(r, 500));

  if (isDebug) {
    // Debug mode: one-shot scan. No MutationObserver — overlays modify
    // the DOM which would cause an infinite loop.
    runScan(profile, isDebug, null);
    ctx.onInvalidated(() => {
      removeDebugOverlays();
    });
    return;
  }

  // MutationObserver for dynamic content.  We disconnect it while
  // injecting track buttons so our own DOM changes don't trigger re-scans
  // (which would cause the Lit _$Ev lifecycle error).
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const observer = new MutationObserver(() => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      runScan(profile, isDebug, observer);
      // Schedule a delayed re-scan: SPA frameworks (e.g. GitLab's Vue) often
      // render containers first, then populate child content asynchronously.
      // The first scan may find empty containers; the retry catches the
      // fully-rendered content (e.g. sidebar detail panels).
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = setTimeout(() => {
        runScan(profile, isDebug, observer);
      }, 800);
    }, 300);
  });

  const startObserving = () => {
    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });
  };

  // Initial scan (non-debug) — DOM should be ready after waitForSelector + delay
  runScan(profile, isDebug, observer);

  // Re-scan on SPA navigation (WXT's location change event)
  ctx.addEventListener(window, 'wxt:locationchange', () => {
    console.log(`${LOG_PREFIX} SPA navigation detected, re-scanning`);
    // Small delay to let the page render
    setTimeout(() => runScan(profile, isDebug, observer), 500);
  });

  // Start watching for DOM mutations
  startObserving();

  // Watch for active timesheet changes to update all track button states
  const unwatchStorage = activeTimesheet.watch(() => {
    const buttons = document.querySelectorAll<HTMLButtonElement>('.kimai-track-btn');
    for (const btn of buttons) {
      void updateTrackButtonState(btn);
    }
  });

  ctx.onInvalidated(() => {
    observer.disconnect();
    if (debounceTimer) clearTimeout(debounceTimer);
    if (retryTimer) clearTimeout(retryTimer);
    unwatchStorage();
  });
}

/**
 * Scan the page for trackable items and inject buttons where needed.
 *
 * In non-debug mode, the MutationObserver is disconnected before injecting
 * track buttons and reconnected afterwards. This prevents our own DOM
 * changes from triggering re-scans.
 */
function runScan(
  profile: InstalledProfile,
  isDebug: boolean,
  observer: MutationObserver | null,
): void {
  const matchResult = matchPage(profile);

  if (isDebug) {
    // Debug mode: show visual overlays only — no track buttons.
    // Injecting Lit components during rapid re-scans causes lifecycle errors.
    applyDebugOverlays(profile, matchResult);
    return;
  }

  if (!matchResult) return;

  // Disconnect the observer while we modify the DOM to avoid self-triggered
  // re-scans (inserting track button elements fires mutations).
  observer?.disconnect();

  for (const item of matchResult.items) {
    injectTrackButton(item);
  }

  // Reconnect the observer after injection is complete
  observer?.observe(document.body, {
    childList: true,
    subtree: true,
  });
}
