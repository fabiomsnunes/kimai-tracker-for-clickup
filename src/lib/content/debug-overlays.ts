/**
 * Debug overlay system — highlights matched selectors on the page.
 *
 * Shows two layers of information:
 * 1. Raw selector highlights per context
 * 2. matchPage() results for comparison
 */

import { deepQuerySelectorAll } from '~/lib/profiles/matcher';
import { LOG_PREFIX } from './constants';

import type { InstalledProfile, PageMatchResult } from '~/lib/profiles/types';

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
export function removeDebugOverlays(): void {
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
  container.textContent = '';
  return container;
}

/**
 * Apply debug overlays for all selector contexts in a profile.
 *
 * Shows two layers of information:
 * 1. **Raw selector highlights** — every element matching each selector,
 *    queried independently against the whole document.
 * 2. **matchPage() results** — the actual items the matcher found using
 *    the container-scoped extraction logic.
 */
export function applyDebugOverlays(
  profile: InstalledProfile,
  matchResult: PageMatchResult | null,
): void {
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
