/**
 * Profile page matcher — runs in the content script context.
 *
 * Uses an installed profile's CSS selectors to detect trackable items
 * on the current page and extract issue IDs / titles.
 *
 * Supports Shadow DOM traversal: selectors can match elements inside
 * open Shadow Roots (e.g. GitLab uses Shadow DOM for work item components).
 */

import type { InstalledProfile, PageMatchItem, PageMatchResult, ProfileSelectors } from './types';

const LOG_PREFIX = '[kimai-bp:matcher]';

/**
 * Regex to detect a bare attribute selector: `[attr-name]` without a value
 * constraint. Captures the attribute name.
 *
 * Matches: `[data-work-item-iid]`, `[data-foo]`
 * Does NOT match: `[data-foo="bar"]`, `.class[data-foo]`, `div[data-foo]`
 */
const BARE_ATTR_SELECTOR_RE = /^\[([a-zA-Z][\w-]*)\]$/;

/**
 * Detect a bare attribute segment `[attr]` anywhere in a (single, non-comma)
 * compound selector. This handles selectors like:
 *   `[data-testid="copy-reference-action"][data-clipboard-text]`
 * where we want to extract the value of `data-clipboard-text`.
 *
 * The regex finds `[attr-name]` segments that are NOT followed by any of
 * `=`, `~=`, `|=`, `^=`, `$=`, `*=` (i.e. no value constraint).
 *
 * Returns the LAST bare attribute name found in the selector, since the
 * "extraction target" is typically appended at the end.
 */
function findBareAttribute(singleSelector: string): string | undefined {
  const re = /\[([a-zA-Z][\w-]*)\](?![~|^$*]?=)/g;
  let last: string | undefined;
  let m: RegExpExecArray | null;
  while ((m = re.exec(singleSelector)) !== null) {
    if (m[1]) last = m[1];
  }
  return last;
}

// ---------------------------------------------------------------------------
// Shadow DOM–aware query helpers
// ---------------------------------------------------------------------------

/**
 * Find the first element matching a selector, traversing into open Shadow
 * Roots. Falls back to light-DOM-only search if no Shadow Roots exist.
 */
export function deepQuerySelector(root: Element | Document, selector: string): Element | null {
  // Try light DOM first (fast path)
  const light = root.querySelector(selector);
  if (light) return light;

  // Walk into Shadow Roots
  const walker = document.createTreeWalker(
    root instanceof Document ? root.documentElement : root,
    NodeFilter.SHOW_ELEMENT,
  );

  let node: Node | null = walker.currentNode;
  while (node) {
    if (node instanceof Element && node.shadowRoot) {
      // Cast ShadowRoot to Element: ShadowRoot supports querySelector/querySelectorAll
      // (via ParentNode mixin) which is all we need. Widening the function signature
      // to accept ShadowRoot causes infinite recursion because createTreeWalker on
      // root.host walks back into the same shadow root.
      const found = deepQuerySelector(node.shadowRoot as unknown as Element, selector);
      if (found) return found;
    }
    node = walker.nextNode();
  }

  return null;
}

/**
 * Find all elements matching a selector, traversing into open Shadow Roots.
 */
export function deepQuerySelectorAll(root: Element | Document, selector: string): Element[] {
  const results: Element[] = [...root.querySelectorAll(selector)];

  // Walk the tree looking for shadow roots to search inside
  const walker = document.createTreeWalker(
    root instanceof Document ? root.documentElement : root,
    NodeFilter.SHOW_ELEMENT,
  );

  let node: Node | null = walker.currentNode;
  while (node) {
    if (node instanceof Element && node.shadowRoot) {
      // Cast ShadowRoot to Element: see comment in deepQuerySelector above.
      results.push(...deepQuerySelectorAll(node.shadowRoot as unknown as Element, selector));
    }
    node = walker.nextNode();
  }

  return results;
}

// ---------------------------------------------------------------------------
// Element finding and value extraction
// ---------------------------------------------------------------------------

/**
 * Find the first element matching a selector, checking the scope element
 * itself first, then its descendants (including Shadow DOM).
 */
function findElement(scope: Element, selector: string): Element | null {
  if (scope.matches(selector)) return scope;
  // Search descendants, piercing Shadow Roots
  const light = scope.querySelector(selector);
  if (light) return light;
  return deepQuerySelector(scope, selector);
}

/**
 * Extract a value from an element found by a CSS selector within a scope.
 *
 * Supports comma-separated selector lists — each alternative is tried in
 * order and the first match wins.
 *
 * For each alternative, if it contains a bare attribute segment
 * (e.g. `[data-clipboard-text]` without a value constraint), the matched
 * element's attribute value is returned. Otherwise the element's trimmed
 * text content is returned.
 *
 * This handles selectors like:
 * - `[data-work-item-iid]`  →  getAttribute('data-work-item-iid')
 * - `[data-testid="copy-reference-action"][data-clipboard-text]`
 *     →  getAttribute('data-clipboard-text')
 * - `.issue-title`  →  textContent
 *
 * Search order for the element:
 * 1. The scope element itself (`matches()`)
 * 2. Descendants, including Shadow DOM (`querySelector` + `deepQuerySelector`)
 * 3. For selectors with a bare attribute: ancestors (`closest()`) — handles
 *    DOM structures where the data attribute lives on a wrapper element
 *    *above* the itemContainer.
 */
function extractValue(scope: Element, selectorList: string): string {
  // Split comma-separated selector list and try each alternative
  const alternatives = selectorList.split(',').map((s) => s.trim());

  for (const selector of alternatives) {
    let element = findElement(scope, selector);

    // Detect a bare attribute — works for both simple `[attr]` and compound
    // selectors like `[data-testid="foo"][data-clipboard-text]`.
    const bareAttr = BARE_ATTR_SELECTOR_RE.exec(selector)?.[1] ?? findBareAttribute(selector);

    // For attribute selectors, also search ancestors if not found within scope
    if (!element && bareAttr) {
      element = scope.closest(selector);
    }

    if (!element) continue;

    if (bareAttr) {
      const value = element.getAttribute(bareAttr)?.trim() ?? '';
      if (value) return value;
      continue;
    }

    const text = element.textContent?.trim() ?? '';
    if (text) return text;
  }

  return '';
}

/** The last matching link's absolute href (or text), searching the whole page. */
function extractContextUrl(selector: string | undefined): string | undefined {
  if (!selector) return undefined;
  const matches = deepQuerySelectorAll(document, selector);
  const last = matches[matches.length - 1];
  if (!last) return undefined;
  const href = last instanceof HTMLAnchorElement ? last.href : last.getAttribute('href');
  if (href) return new URL(href, window.location.href).href;
  return last.textContent?.trim() || undefined;
}

/** The trimmed text of every element matching the selector, without duplicates. */
function extractTags(selector: string | undefined): string[] | undefined {
  if (!selector) return undefined;
  const names = deepQuerySelectorAll(document, selector)
    .map((el) => el.textContent?.trim() ?? '')
    .filter(Boolean);
  return [...new Set(names)];
}

/**
 * Find the anchor element for widget injection within a container.
 */
function findAnchor(container: Element, selectors: ProfileSelectors): Element {
  if (selectors.widgetAnchor) {
    const anchor = findElement(container, selectors.widgetAnchor);
    if (anchor) return anchor;
  }

  // Fall back to issueId element, then the container itself
  return findElement(container, selectors.issueId) ?? container;
}

/**
 * Match the current page against a profile's selector contexts.
 *
 * Scans ALL contexts whose `isSupported` gate matches the current page and
 * merges their items. This handles scenarios where multiple contexts are
 * visible simultaneously (e.g. an issue list with a detail sidebar panel).
 *
 * Returns null if no context matches or no trackable items are found.
 */
export function matchPage(profile: InstalledProfile): PageMatchResult | null {
  const { selectors: contexts } = profile.definition;

  const allItems: PageMatchItem[] = [];
  const matchedContexts: string[] = [];

  // Scan every context whose gate matches — collect items from all of them.
  // This handles pages where multiple contexts are visible simultaneously
  // (e.g. GitLab issue list with a detail sidebar panel open).
  for (const selectors of contexts) {
    const supportedElement = deepQuerySelector(document, selectors.isSupported);
    if (!supportedElement) continue;

    const ctxLabel = selectors.context ?? 'default';
    const itemCountBefore = allItems.length;
    console.log(
      `${LOG_PREFIX} Page matched profile "${profile.definition.id}" context "${ctxLabel}" — scanning for items`,
    );

    if (selectors.itemContainer) {
      // Multi-item mode: find all containers and extract data from each
      const containers = deepQuerySelectorAll(document, selectors.itemContainer);

      for (const container of containers) {
        const issueId = extractValue(container, selectors.issueId);
        const issueTitle = extractValue(container, selectors.issueTitle);

        // Skip items where we couldn't extract meaningful data
        if (!issueId && !issueTitle) continue;

        // Skip duplicate items (same container already matched by an earlier context)
        if (allItems.some((existing) => existing.containerElement === container)) continue;

        const anchor = findAnchor(container, selectors);

        allItems.push({
          issueId,
          issueTitle,
          containerElement: container,
          anchorElement: anchor,
          contextUrl: extractContextUrl(selectors.contextUrl),
          tags: extractTags(selectors.tags),
        });
      }
    } else {
      // Single-item mode: treat the whole page as one item
      const issueId = extractValue(document.body, selectors.issueId);
      const issueTitle = extractValue(document.body, selectors.issueTitle);

      if (issueId || issueTitle) {
        // Skip if single-item context already contributed an item
        if (!allItems.some((existing) => existing.containerElement === document.body)) {
          const anchor = deepQuerySelector(document, selectors.issueId) ?? supportedElement;

          allItems.push({
            issueId,
            issueTitle,
            containerElement: document.body,
            anchorElement: anchor,
            contextUrl: extractContextUrl(selectors.contextUrl),
            tags: extractTags(selectors.tags),
          });
        }
      }
    }

    if (allItems.length > itemCountBefore) {
      matchedContexts.push(ctxLabel);
    } else {
      console.log(`${LOG_PREFIX} No new trackable items found in context "${ctxLabel}"`);
    }
  }

  if (allItems.length === 0) return null;

  const contextLabel = matchedContexts.join('+');
  console.log(
    `${LOG_PREFIX} Found ${String(allItems.length)} trackable item(s) in context "${contextLabel}"`,
  );

  return {
    profileId: profile.definition.id,
    context: contextLabel,
    items: allItems,
  };
}
