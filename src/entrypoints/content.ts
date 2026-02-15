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
 * - Shows the global floating Kimai widget as a fallback
 *
 * Uses WXT's createShadowRootUi() for complete style isolation.
 * Never calls the Kimai API directly — all communication goes through
 * messages to the background service worker.
 */

import '~/components/kimai-widget';

import { sendMessage } from '~/lib/messages';
import { matchPage, deepQuerySelectorAll } from '~/lib/profiles/matcher';
import { activeTimesheet } from '~/lib/storage';
import type { InstalledProfile, PageMatchItem, PageMatchResult } from '~/lib/profiles/types';

const LOG_PREFIX = '[kimai-bp:content]';

type ContentScriptCtx = InstanceType<typeof ContentScriptContext>;

/**
 * Wait for a CSS selector to appear in the DOM.
 * Resolves immediately if the element already exists.
 * Uses a MutationObserver that disconnects once the element is found
 * or the content script is invalidated. Times out after 15 seconds.
 */
function waitForSelector(ctx: ContentScriptCtx, selector: string): Promise<void> {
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

export default defineContentScript({
  matches: ['<all_urls>'],
  cssInjectionMode: 'ui',

  async main(ctx) {
    console.log(`${LOG_PREFIX} Content script loaded`);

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
      // No profile — show global floating widget
      console.log(`${LOG_PREFIX} No profile matched, showing global widget`);
      await injectGlobalWidget(ctx);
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

  const observer = new MutationObserver(() => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      runScan(profile, isDebug, observer);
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

/**
 * Inline-level and void element tag names.
 * When the widgetAnchor resolves to one of these, the track button is
 * inserted as a sibling (after the element). For block / container
 * elements (div, section, h1 …) the button is appended as a child.
 */
const INLINE_TAGS = new Set([
  'A',
  'ABBR',
  'ACRONYM',
  'B',
  'BDO',
  'BIG',
  'BR',
  'BUTTON',
  'CITE',
  'CODE',
  'DFN',
  'EM',
  'I',
  'IMG',
  'INPUT',
  'KBD',
  'LABEL',
  'MAP',
  'OBJECT',
  'OUTPUT',
  'Q',
  'SAMP',
  'SELECT',
  'SMALL',
  'SPAN',
  'STRONG',
  'SUB',
  'SUP',
  'TEXTAREA',
  'TIME',
  'TT',
  'VAR',
]);

/**
 * CSS for injected track buttons. Inserted once as a `<style>` tag so all
 * buttons share the same stylesheet without inline style repetition.
 */
const TRACK_BTN_STYLES_ID = 'kimai-track-btn-styles';

function ensureTrackButtonStyles(): void {
  if (document.getElementById(TRACK_BTN_STYLES_ID)) return;

  const style = document.createElement('style');
  style.id = TRACK_BTN_STYLES_ID;
  style.textContent = `
    .kimai-track-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 8px;
      border: 1px solid #cbd5e1;
      border-radius: 4px;
      background: #f8fafc;
      color: #475569;
      font-size: 12px;
      font-family: inherit;
      cursor: pointer;
      white-space: nowrap;
      line-height: 1.4;
      vertical-align: middle;
      transition: all 0.15s ease;
    }
    .kimai-track-btn:hover {
      background: #e2e8f0;
      border-color: #94a3b8;
    }
    .kimai-track-btn[data-active="true"] {
      background: #dcfce7;
      border-color: #86efac;
      color: #16a34a;
    }
    .kimai-track-btn[data-active="true"]:hover {
      background: #bbf7d0;
    }
    .kimai-track-btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .kimai-track-btn .kimai-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #16a34a;
      animation: kimai-pulse 2s ease-in-out infinite;
    }
    @keyframes kimai-pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.4; }
    }
    .kimai-track-btn svg {
      width: 14px;
      height: 14px;
      flex-shrink: 0;
    }
  `;
  document.head.appendChild(style);
}

const PLAY_ICON = `<svg viewBox="0 0 16 16" fill="currentColor">
  <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" stroke-width="1.5"/>
  <polygon points="6.5,4.5 12,8 6.5,11.5"/>
</svg>`;

/**
 * Inject a plain HTML tracking button next to or inside an anchor element.
 *
 * Uses plain DOM elements instead of Lit web components. Lit's internal
 * lifecycle (`_$Ev`) breaks when custom elements are injected directly into
 * the page DOM from a WXT content script due to esbuild's class field
 * compilation overriding Lit's prototype setup.
 */
function injectTrackButton(item: PageMatchItem): void {
  const anchor = item.anchorElement;

  // Skip if already injected
  if (anchor.querySelector('.kimai-track-btn')) return;
  if (anchor.parentElement?.querySelector('.kimai-track-btn')) return;

  ensureTrackButtonStyles();

  const button = document.createElement('button');
  button.className = 'kimai-track-btn';
  button.dataset['issueId'] = item.issueId;
  button.dataset['issueTitle'] = item.issueTitle;
  button.title = `Track time for ${item.issueId}: ${item.issueTitle}`;
  button.innerHTML = `${PLAY_ICON} Track`;

  // Click handler: stop if active, dispatch track-request otherwise
  button.addEventListener('click', () => {
    void handleTrackButtonClick(button);
  });

  if (INLINE_TAGS.has(anchor.tagName)) {
    // Inline / void element — insert as a sibling after the anchor
    if (anchor.nextSibling) {
      anchor.parentNode?.insertBefore(button, anchor.nextSibling);
    } else {
      anchor.parentNode?.appendChild(button);
    }
  } else {
    // Block / container element — append as a child
    anchor.appendChild(button);
  }

  // Check if this issue is currently being tracked
  void updateTrackButtonState(button);

  console.log(`${LOG_PREFIX} Injected track button for ${item.issueId}: ${item.issueTitle}`);
}

/** Handle click on a plain track button. */
async function handleTrackButtonClick(button: HTMLButtonElement): Promise<void> {
  const issueId = button.dataset['issueId'] ?? '';
  const isActive = button.dataset['active'] === 'true';

  button.disabled = true;

  if (isActive) {
    const entry = await activeTimesheet.getValue();
    if (entry) {
      const result = await sendMessage({ type: 'StopTimer', id: entry.id });
      if (result.error) {
        console.error(`${LOG_PREFIX} Failed to stop timer:`, result.error);
      }
    }
  } else {
    // For now, log and let the user know what would be tracked.
    // Full start-timer flow requires project/activity selection.
    console.log(`${LOG_PREFIX} Track requested for: ${issueId}`);
  }

  button.disabled = false;
  void updateTrackButtonState(button);
}

/** Update a track button's visual state based on the active timesheet. */
async function updateTrackButtonState(button: HTMLButtonElement): Promise<void> {
  const issueId = button.dataset['issueId'] ?? '';
  const entry = await activeTimesheet.getValue();
  const desc = entry?.description ?? '';
  const isActive = issueId !== '' && desc.includes(issueId);

  button.dataset['active'] = String(isActive);
  button.title = isActive
    ? `Stop tracking ${issueId}`
    : `Track time for ${issueId}: ${button.dataset['issueTitle'] ?? ''}`;
  button.innerHTML = isActive ? '<span class="kimai-dot"></span> Stop' : `${PLAY_ICON} Track`;
}

// ---------------------------------------------------------------------------
// Debug overlays — highlight matched selectors on the page
// ---------------------------------------------------------------------------

const DEBUG_OVERLAY_ATTR = 'data-kimai-debug';
const DEBUG_CONTAINER_ID = 'kimai-debug-overlays';
const DEBUG_STYLES_ID = 'kimai-debug-styles';

/** Color scheme for different selector types. */
const DEBUG_COLORS: Record<string, { outline: string; bg: string }> = {
  isSupported: { outline: '#16a34a', bg: 'rgba(22, 163, 74, 0.08)' },
  issueId: { outline: '#2563eb', bg: 'rgba(37, 99, 235, 0.08)' },
  issueTitle: { outline: '#9333ea', bg: 'rgba(147, 51, 234, 0.08)' },
  itemContainer: { outline: '#f59e0b', bg: 'rgba(245, 158, 11, 0.06)' },
  widgetAnchor: { outline: '#ef4444', bg: 'rgba(239, 68, 68, 0.08)' },
};

/** Remove all previously applied debug overlays. */
function removeDebugOverlays(): void {
  // Remove data attributes from highlighted elements
  document.querySelectorAll(`[${DEBUG_OVERLAY_ATTR}]`).forEach((el) => {
    el.removeAttribute(DEBUG_OVERLAY_ATTR);
  });

  // Remove the overlay label container
  document.getElementById(DEBUG_CONTAINER_ID)?.remove();

  // Remove injected styles
  document.getElementById(DEBUG_STYLES_ID)?.remove();
}

/**
 * Get or create the overlay container for floating labels.
 * This container is outside the normal page DOM so labels can't interfere
 * with profile CSS selectors.
 */
function getOverlayContainer(): HTMLElement {
  let container = document.getElementById(DEBUG_CONTAINER_ID);
  if (!container) {
    container = document.createElement('div');
    container.id = DEBUG_CONTAINER_ID;
    container.style.cssText =
      'position:absolute;top:0;left:0;pointer-events:none;z-index:2147483646;';
    document.body.appendChild(container);
  }
  // Clear existing labels
  container.innerHTML = '';
  return container;
}

/**
 * Apply debug overlays for all selector contexts in a profile.
 *
 * Shows two layers of information:
 * 1. **Raw selector highlights** — every element matching each selector,
 *    queried independently against the whole document. Useful for verifying
 *    that selectors target the right elements.
 * 2. **matchPage() results** — the actual items the matcher found using
 *    the container-scoped extraction logic. This is what non-debug mode
 *    uses to inject track buttons.
 *
 * If there's a discrepancy (raw selectors find elements but matchPage()
 * finds fewer/no items), it's logged as a warning so profile authors can
 * spot structural issues (e.g. issueId not being a descendant of
 * itemContainer).
 */
function applyDebugOverlays(profile: InstalledProfile, matchResult: PageMatchResult | null): void {
  removeDebugOverlays();

  const { selectors: contexts } = profile.definition;
  const styleRules: string[] = [];
  const overlayContainer = getOverlayContainer();

  // --- Layer 1: Raw selector highlights (per-context) ---

  for (const selectors of contexts) {
    const ctxLabel = selectors.context ?? 'default';

    const selectorTypes: Array<{ selector: string; type: string }> = [
      { selector: selectors.isSupported, type: 'isSupported' },
      { selector: selectors.issueId, type: 'issueId' },
      { selector: selectors.issueTitle, type: 'issueTitle' },
    ];

    if (selectors.itemContainer) {
      selectorTypes.push({ selector: selectors.itemContainer, type: 'itemContainer' });
    }
    if (selectors.widgetAnchor) {
      selectorTypes.push({ selector: selectors.widgetAnchor, type: 'widgetAnchor' });
    }

    const rawCounts: Record<string, number> = {};

    for (const { selector, type } of selectorTypes) {
      const colors = DEBUG_COLORS[type];
      if (!colors) continue;

      // Unique attribute value includes context to avoid collisions
      const attrValue = `${ctxLabel}:${type}`;

      try {
        const elements = deepQuerySelectorAll(document, selector);
        rawCounts[type] = elements.length;

        for (const el of elements) {
          el.setAttribute(DEBUG_OVERLAY_ATTR, attrValue);
        }

        styleRules.push(
          `[${DEBUG_OVERLAY_ATTR}="${attrValue}"] { outline: 2px solid ${colors.outline} !important; background-color: ${colors.bg} !important; }`,
        );

        for (const el of elements) {
          const rect = el.getBoundingClientRect();
          const label = document.createElement('span');
          label.textContent = `${ctxLabel}:${type}`;
          label.style.cssText = [
            'position: absolute',
            `top: ${String(window.scrollY + rect.top - 2)}px`,
            `left: ${String(window.scrollX + rect.right - 2)}px`,
            `background: ${colors.outline}`,
            'color: white',
            'font-size: 10px',
            'font-family: monospace',
            'padding: 1px 5px',
            'border-radius: 2px',
            'pointer-events: none',
            'white-space: nowrap',
            'line-height: 1.4',
          ].join(';');
          overlayContainer.appendChild(label);
        }
      } catch {
        rawCounts[type] = 0;
        console.warn(
          `${LOG_PREFIX} [DEBUG] Invalid CSS selector for "${ctxLabel}:${type}": ${selector}`,
        );
      }
    }

    // Log per-context raw selector summary
    const parts = Object.entries(rawCounts)
      .map(([type, count]) => `${type}: ${String(count)}`)
      .join(', ');
    console.log(`${LOG_PREFIX} [DEBUG] Context "${ctxLabel}" raw selectors — ${parts}`);
  }

  // Inject the style tag
  const style = document.createElement('style');
  style.id = DEBUG_STYLES_ID;
  style.textContent = styleRules.join('\n');
  document.head.appendChild(style);

  // --- Layer 2: matchPage() results (same logic as non-debug mode) ---

  const matchedCount = matchResult?.items.length ?? 0;
  const matchedContext = matchResult?.context ?? 'none';

  if (matchResult) {
    console.log(
      `${LOG_PREFIX} [DEBUG] matchPage() result: context="${matchedContext}", ` +
        `${String(matchedCount)} item(s) found`,
    );
    for (const item of matchResult.items) {
      console.log(`${LOG_PREFIX} [DEBUG]   item: id="${item.issueId}", title="${item.issueTitle}"`);
    }
  } else {
    console.warn(
      `${LOG_PREFIX} [DEBUG] matchPage() returned null — no items would be tracked. ` +
        `Check that issueId/issueTitle elements are descendants of itemContainer.`,
    );
  }
}

// ---------------------------------------------------------------------------
// Global widget fallback (no profile match)
// ---------------------------------------------------------------------------

/** Inject the global floating Kimai widget as an overlay. */
async function injectGlobalWidget(ctx: ContentScriptCtx): Promise<void> {
  const ui = await createShadowRootUi(ctx, {
    name: 'kimai-widget',
    position: 'overlay',
    zIndex: 2147483647,
    onMount(container) {
      const widget = document.createElement('kimai-widget');
      container.appendChild(widget);
      return widget;
    },
    onRemove(widget) {
      widget?.remove();
    },
  });

  ui.mount();
}
