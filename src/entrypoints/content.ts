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
 */

import { sendMessage } from '~/lib/messages';
import { matchPage, deepQuerySelectorAll } from '~/lib/profiles/matcher';
import { activeTimesheet } from '~/lib/storage';
import type { InstalledProfile, PageMatchItem, PageMatchResult } from '~/lib/profiles/types';
import type { TrackingSettings } from '~/lib/patterns/types';
import type { Customer, Project, Activity } from '~/lib/api/types';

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

  async main(ctx) {
    console.log(`${LOG_PREFIX} Content script loaded`);

    // Store ctx so track button click handlers can use it for dialog mounting
    contentScriptCtx = ctx;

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
      margin-inline-start: 6px;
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

/** Create a play icon SVG element using DOM APIs. */
function createPlayIcon(): SVGSVGElement {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('fill', 'currentColor');
  const circle = document.createElementNS(SVG_NS, 'circle');
  circle.setAttribute('cx', '8');
  circle.setAttribute('cy', '8');
  circle.setAttribute('r', '7');
  circle.setAttribute('fill', 'none');
  circle.setAttribute('stroke', 'currentColor');
  circle.setAttribute('stroke-width', '1.5');
  const polygon = document.createElementNS(SVG_NS, 'polygon');
  polygon.setAttribute('points', '6.5,4.5 12,8 6.5,11.5');
  svg.appendChild(circle);
  svg.appendChild(polygon);
  return svg;
}

/** Create a pulsing dot span element for the active state. */
function createActiveDot(): HTMLSpanElement {
  const dot = document.createElement('span');
  dot.className = 'kimai-dot';
  return dot;
}

/** Set a track button's content to either "Track" (with play icon) or "Stop" (with dot). */
function setTrackButtonContent(button: HTMLButtonElement, isActive: boolean): void {
  button.textContent = '';
  if (isActive) {
    button.appendChild(createActiveDot());
    button.appendChild(document.createTextNode(' Stop'));
  } else {
    button.appendChild(createPlayIcon());
    button.appendChild(document.createTextNode(' Track'));
  }
}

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
  setTrackButtonContent(button, false);

  // Click handler: stop if active, dispatch track-request otherwise
  // stopPropagation + preventDefault prevent the click from reaching
  // host-page handlers (links, overlays, card click targets, etc.)
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    e.preventDefault();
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

// ---------------------------------------------------------------------------
// Track dialog — plain HTML with manual Shadow DOM
// ---------------------------------------------------------------------------

/**
 * CSS for the track dialog. Used inside a Shadow Root for style isolation.
 */
const DIALOG_CSS = `
  :host {
    all: initial;
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 2147483647;
    font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
    font-size: 13px;
    color-scheme: light;
  }
  *, *::before, *::after {
    color-scheme: light;
  }
  .overlay {
    position: fixed;
    top: 0; left: 0; right: 0; bottom: 0;
    background: rgba(0,0,0,0.4);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .dialog {
    background: white;
    border-radius: 12px;
    box-shadow: 0 8px 32px rgba(0,0,0,0.18), 0 2px 8px rgba(0,0,0,0.1);
    width: 380px;
    max-width: 90vw;
    overflow: hidden;
    color: #1e293b;
  }
  .dialog-header {
    padding: 14px 18px;
    background: #1e293b;
    color: white;
  }
  .dialog-header h3 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }
  .issue-info {
    margin-top: 6px;
    font-size: 12px;
    color: #94a3b8;
    line-height: 1.4;
  }
  .issue-id {
    color: #60a5fa;
    font-weight: 500;
  }
  .dialog-body {
    padding: 16px 18px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .saved-info {
    background: #f0fdf4;
    border: 1px solid #bbf7d0;
    border-radius: 6px;
    padding: 10px 12px;
    font-size: 12px;
    color: #166534;
    line-height: 1.5;
  }
  .saved-label {
    font-weight: 600;
    margin-bottom: 4px;
  }
  .saved-detail {
    color: #15803d;
  }
  .change-link {
    color: #2563eb;
    cursor: pointer;
    font-size: 12px;
    text-decoration: underline;
    background: none;
    border: none;
    padding: 0;
    font-family: inherit;
  }
  .change-link:hover { color: #1d4ed8; }
  label {
    display: flex;
    flex-direction: column;
    gap: 3px;
    color: #475569;
    font-weight: 500;
    font-size: 13px;
  }
  select {
    padding: 7px 10px;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    font-size: 13px;
    background: white;
    color: #1e293b;
  }
  select:focus {
    outline: none;
    border-color: #3b82f6;
    box-shadow: 0 0 0 2px rgba(59,130,246,0.2);
  }
  select:disabled {
    opacity: 0.5;
    background: #f1f5f9;
  }
  .tags-container {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 4px;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    background: white;
    min-height: 34px;
    align-items: center;
    cursor: text;
    font-size: 13px;
  }
  .tags-container:focus-within {
    border-color: #3b82f6;
    box-shadow: 0 0 0 2px rgba(59,130,246,0.2);
  }
  .tag-chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 8px;
    background: #e2e8f0;
    border-radius: 12px;
    color: #334155;
    font-size: 12px;
    white-space: nowrap;
  }
  .tag-chip-remove {
    cursor: pointer;
    color: #94a3b8;
    font-size: 14px;
    line-height: 1;
    background: none;
    border: none;
    padding: 0;
    font-family: inherit;
  }
  .tag-chip-remove:hover { color: #ef4444; }
  .tag-text-input {
    border: none;
    outline: none;
    flex: 1;
    min-width: 80px;
    padding: 4px;
    font-size: 13px;
    font-family: inherit;
    color: #1e293b;
    background: white;
  }
  .tag-suggestions {
    position: absolute;
    left: 0;
    right: 0;
    background: white;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.1);
    max-height: 150px;
    overflow-y: auto;
    z-index: 10;
    margin-top: 2px;
  }
  .tag-suggestion {
    padding: 6px 10px;
    cursor: pointer;
    font-size: 13px;
    color: #1e293b;
  }
  .tag-suggestion:hover { background: #f1f5f9; }
  .tags-wrapper {
    position: relative;
  }
  .dialog-footer {
    padding: 12px 18px;
    display: flex;
    gap: 8px;
    justify-content: flex-end;
    border-top: 1px solid #e2e8f0;
  }
  button.btn {
    border: none;
    border-radius: 6px;
    padding: 8px 16px;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    transition: background-color 0.15s ease;
  }
  .btn-start {
    background: #22c55e;
    color: white;
  }
  .btn-start:hover { background: #16a34a; }
  .btn-start:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .btn-cancel {
    background: #f1f5f9;
    color: #475569;
  }
  .btn-cancel:hover { background: #e2e8f0; }
  .error-msg {
    color: #ef4444;
    font-size: 12px;
  }
  .loading-msg {
    color: #94a3b8;
    font-size: 12px;
    font-style: italic;
  }
`;

/** The host element for the currently open dialog (if any). */
let activeDialogHost: HTMLElement | null = null;

/**
 * Show the tracking dialog as a plain HTML overlay inside a manual Shadow Root.
 *
 * Avoids both:
 * - _$Ev Lit lifecycle errors (no Lit components in page DOM)
 * - CSS security errors (no createShadowRootUi which loads extension CSS)
 *
 * The dialog uses cascading dropdowns for customer/project/activity selection,
 * with pre-filled values from a URL pattern match when available.
 */
async function showTrackDialog(
  _ctx: ContentScriptCtx,
  issueId: string,
  issueTitle: string,
): Promise<void> {
  // Close any previously open dialog
  closeTrackDialog();

  // Lookup stored URL pattern settings
  const pageUrl = window.location.href;
  const lookupResult = await sendMessage({ type: 'LookupUrlPattern', pageUrl });
  const savedSettings: TrackingSettings | null = lookupResult.data?.settings ?? null;

  // Create host element with Shadow Root
  const host = document.createElement('div');
  host.id = 'kimai-track-dialog-host';
  const shadow = host.attachShadow({ mode: 'open' });

  // Inject styles
  const styleEl = document.createElement('style');
  styleEl.textContent = DIALOG_CSS;
  shadow.appendChild(styleEl);

  // Build the dialog DOM
  const overlay = document.createElement('div');
  overlay.className = 'overlay';

  const dialog = document.createElement('div');
  dialog.className = 'dialog';

  // --- Header ---
  const header = document.createElement('div');
  header.className = 'dialog-header';
  const headerTitle = document.createElement('h3');
  headerTitle.textContent = 'Start Time Tracking';
  const issueInfo = document.createElement('div');
  issueInfo.className = 'issue-info';
  const issueIdSpan = document.createElement('span');
  issueIdSpan.className = 'issue-id';
  issueIdSpan.textContent = issueId;
  issueInfo.appendChild(issueIdSpan);
  issueInfo.appendChild(document.createTextNode(` ${issueTitle}`));
  header.appendChild(headerTitle);
  header.appendChild(issueInfo);

  // --- Body ---
  const body = document.createElement('div');
  body.className = 'dialog-body';

  // --- Footer ---
  const footer = document.createElement('div');
  footer.className = 'dialog-footer';

  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'btn btn-cancel';
  cancelBtn.textContent = 'Cancel';
  cancelBtn.addEventListener('click', () => closeTrackDialog());

  const startBtn = document.createElement('button');
  startBtn.className = 'btn btn-start';
  startBtn.textContent = 'Start Tracking';
  startBtn.disabled = true;

  footer.appendChild(cancelBtn);
  footer.appendChild(startBtn);

  dialog.appendChild(header);
  dialog.appendChild(body);
  dialog.appendChild(footer);
  overlay.appendChild(dialog);
  shadow.appendChild(overlay);

  // Close on overlay background click
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeTrackDialog();
  });

  // Close on Escape key
  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeTrackDialog();
  });
  overlay.setAttribute('tabindex', '-1');

  // Prevent keyboard events from leaking to the host page (e.g. GitHub
  // keyboard shortcuts intercepting input while typing in form fields).
  for (const eventName of ['keydown', 'keyup', 'keypress'] as const) {
    host.addEventListener(eventName, (e) => e.stopPropagation());
  }

  document.body.appendChild(host);
  activeDialogHost = host;
  overlay.focus();

  // --- Selection state ---
  let selectedCustomerId: number | null = savedSettings?.customerId ?? null;
  let selectedCustomerName = savedSettings?.customerName ?? '';
  let selectedProjectId: number | null = savedSettings?.projectId ?? null;
  let selectedProjectName = savedSettings?.projectName ?? '';
  let selectedActivityId: number | null = savedSettings?.activityId ?? null;
  let selectedActivityName = savedSettings?.activityName ?? '';
  let selectedTags: string[] = savedSettings?.tags ? [...savedSettings.tags] : [];

  function updateStartButton() {
    startBtn.disabled = !(selectedCustomerId && selectedProjectId && selectedActivityId);
  }

  startBtn.addEventListener('click', () => {
    if (!selectedCustomerId || !selectedProjectId || !selectedActivityId) return;

    const settings: TrackingSettings = {
      customerId: selectedCustomerId,
      customerName: selectedCustomerName,
      projectId: selectedProjectId,
      projectName: selectedProjectName,
      activityId: selectedActivityId,
      activityName: selectedActivityName,
      tags: selectedTags.length > 0 ? [...selectedTags] : undefined,
    };

    void handleTrackConfirm(issueId, issueTitle, settings);
  });

  // --- Render body based on saved settings ---
  if (savedSettings) {
    renderSavedView();
  } else {
    renderDropdownView();
  }

  function renderSavedView() {
    body.textContent = '';

    const info = document.createElement('div');
    info.className = 'saved-info';
    const savedLabel = document.createElement('div');
    savedLabel.className = 'saved-label';
    savedLabel.textContent = 'Previously used settings';
    const savedDetail = document.createElement('div');
    savedDetail.className = 'saved-detail';
    let summaryText = `${selectedCustomerName} / ${selectedProjectName} / ${selectedActivityName}`;
    if (selectedTags.length > 0) {
      summaryText += ` · Tags: ${selectedTags.join(', ')}`;
    }
    savedDetail.textContent = summaryText;
    info.appendChild(savedLabel);
    info.appendChild(savedDetail);
    body.appendChild(info);

    const changeLink = document.createElement('button');
    changeLink.className = 'change-link';
    changeLink.textContent = 'Change customer / project / activity / tags';
    changeLink.addEventListener('click', () => renderDropdownView());
    body.appendChild(changeLink);

    updateStartButton();
  }

  /** Create a placeholder <option> element for a select dropdown. */
  function createPlaceholderOption(text: string): HTMLOptionElement {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = text;
    return opt;
  }

  /** Reset a select element to show only a placeholder option. */
  function resetSelect(select: HTMLSelectElement, placeholder: string): void {
    select.textContent = '';
    select.appendChild(createPlaceholderOption(placeholder));
  }

  function renderDropdownView() {
    body.textContent = '';

    // Customer dropdown
    const customerLabel = document.createElement('label');
    customerLabel.textContent = 'Customer';
    const customerSelect = document.createElement('select');
    resetSelect(customerSelect, '-- Select customer --');
    customerLabel.appendChild(customerSelect);
    body.appendChild(customerLabel);

    // Project dropdown
    const projectLabel = document.createElement('label');
    projectLabel.textContent = 'Project';
    const projectSelect = document.createElement('select');
    resetSelect(projectSelect, '-- Select project --');
    projectSelect.disabled = true;
    projectLabel.appendChild(projectSelect);
    body.appendChild(projectLabel);

    // Activity dropdown
    const activityLabel = document.createElement('label');
    activityLabel.textContent = 'Activity';
    const activitySelect = document.createElement('select');
    resetSelect(activitySelect, '-- Select activity --');
    activitySelect.disabled = true;
    activityLabel.appendChild(activitySelect);
    body.appendChild(activityLabel);

    // Tags input
    const tagsLabel = document.createElement('label');
    tagsLabel.textContent = 'Tags';
    const tagsWrapper = document.createElement('div');
    tagsWrapper.className = 'tags-wrapper';
    const tagsContainer = document.createElement('div');
    tagsContainer.className = 'tags-container';
    const tagTextInput = document.createElement('input');
    tagTextInput.type = 'text';
    tagTextInput.className = 'tag-text-input';
    tagTextInput.placeholder = 'Add tags...';
    const tagSuggestionsEl = document.createElement('div');
    tagSuggestionsEl.className = 'tag-suggestions';
    tagSuggestionsEl.style.display = 'none';

    // Render existing (pre-filled) tag chips
    function renderTagChips() {
      // Remove all chip children (keep only the input)
      Array.from(tagsContainer.children).forEach((child) => {
        if (child !== tagTextInput) tagsContainer.removeChild(child);
      });
      for (let i = 0; i < selectedTags.length; i++) {
        const name = selectedTags[i] ?? '';
        const chip = document.createElement('span');
        chip.className = 'tag-chip';
        chip.textContent = name;
        const removeBtn = document.createElement('button');
        removeBtn.className = 'tag-chip-remove';
        removeBtn.textContent = '\u00D7';
        removeBtn.title = `Remove tag ${name}`;
        const idx = i;
        removeBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          selectedTags = selectedTags.filter((_, j) => j !== idx);
          renderTagChips();
        });
        chip.appendChild(removeBtn);
        tagsContainer.insertBefore(chip, tagTextInput);
      }
      tagTextInput.placeholder = selectedTags.length === 0 ? 'Add tags...' : '';
    }

    tagsContainer.appendChild(tagTextInput);
    renderTagChips();

    let tagDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    let lastFetchedSuggestions: string[] = [];

    function hideSuggestions() {
      tagSuggestionsEl.style.display = 'none';
      tagSuggestionsEl.textContent = '';
    }

    function showTagSuggestions(suggestions: string[]) {
      lastFetchedSuggestions = suggestions;
      tagSuggestionsEl.textContent = '';
      if (suggestions.length === 0) {
        hideSuggestions();
        return;
      }
      for (const s of suggestions) {
        const div = document.createElement('div');
        div.className = 'tag-suggestion';
        div.textContent = s;
        div.addEventListener('mousedown', () => {
          if (!selectedTags.includes(s)) {
            selectedTags = [...selectedTags, s];
            renderTagChips();
          }
          tagTextInput.value = '';
          hideSuggestions();
          tagTextInput.focus();
        });
        tagSuggestionsEl.appendChild(div);
      }
      tagSuggestionsEl.style.display = '';
    }

    tagTextInput.addEventListener('input', () => {
      const term = tagTextInput.value.trim();
      if (tagDebounceTimer) clearTimeout(tagDebounceTimer);
      if (!term) {
        lastFetchedSuggestions = [];
        hideSuggestions();
        return;
      }
      tagDebounceTimer = setTimeout(async () => {
        const result = await sendMessage({ type: 'FindTags', name: term });
        if (result.data) {
          const suggestions = result.data
            .map((t) => t.name)
            .filter((n) => !selectedTags.includes(n));
          showTagSuggestions(suggestions);
        }
      }, 300);
    });

    tagTextInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const val = tagTextInput.value.trim();
        if (val && !selectedTags.includes(val)) {
          const isExisting = lastFetchedSuggestions.includes(val);
          if (isExisting) {
            selectedTags = [...selectedTags, val];
            renderTagChips();
            tagTextInput.value = '';
            hideSuggestions();
          } else {
            // Tag doesn't exist — create it first
            tagTextInput.disabled = true;
            tagTextInput.placeholder = 'Creating tag...';
            void sendMessage({ type: 'CreateTag', data: { name: val, visible: true } })
              .then((result) => {
                if (result.error) {
                  console.warn(
                    '[kimai-bp:content] Failed to create tag, adding locally:',
                    result.error,
                  );
                }
              })
              .catch((err: unknown) => {
                console.warn(
                  '[kimai-bp:content] Error creating tag:',
                  err instanceof Error ? err.message : err,
                );
              })
              .finally(() => {
                tagTextInput.disabled = false;
                tagTextInput.placeholder = '';
                if (!selectedTags.includes(val)) {
                  selectedTags = [...selectedTags, val];
                  renderTagChips();
                }
                tagTextInput.value = '';
                hideSuggestions();
                tagTextInput.focus();
              });
          }
        } else {
          tagTextInput.value = '';
          hideSuggestions();
        }
      } else if (e.key === 'Backspace' && !tagTextInput.value && selectedTags.length > 0) {
        selectedTags = selectedTags.slice(0, -1);
        renderTagChips();
      } else if (e.key === 'Escape') {
        hideSuggestions();
      }
    });

    tagTextInput.addEventListener('blur', () => {
      setTimeout(() => hideSuggestions(), 200);
    });

    tagsContainer.addEventListener('click', () => tagTextInput.focus());
    tagsWrapper.appendChild(tagsContainer);
    tagsWrapper.appendChild(tagSuggestionsEl);
    tagsLabel.appendChild(tagsWrapper);
    body.appendChild(tagsLabel);

    // Error display
    const errorEl = document.createElement('div');
    errorEl.className = 'error-msg';
    errorEl.style.display = 'none';
    body.appendChild(errorEl);

    function showError(msg: string) {
      errorEl.textContent = msg;
      errorEl.style.display = 'block';
    }

    // Fetch and populate customers
    void (async () => {
      resetSelect(customerSelect, 'Loading...');
      const result = await sendMessage({ type: 'FetchCustomers' });
      if (result.error) {
        showError(result.error);
        resetSelect(customerSelect, '-- Select customer --');
        return;
      }
      const customers: Customer[] = result.data ?? [];
      resetSelect(customerSelect, '-- Select customer --');
      for (const c of customers) {
        const opt = document.createElement('option');
        opt.value = String(c.id);
        opt.textContent = c.name;
        if (c.id === selectedCustomerId) opt.selected = true;
        customerSelect.appendChild(opt);
      }

      // If pre-selected, fetch projects
      if (selectedCustomerId) {
        await fetchProjects(selectedCustomerId, customers);
      }
    })();

    customerSelect.addEventListener('change', () => {
      const val = customerSelect.value;
      if (!val) {
        selectedCustomerId = null;
        selectedCustomerName = '';
        selectedProjectId = null;
        selectedProjectName = '';
        selectedActivityId = null;
        selectedActivityName = '';
        resetSelect(projectSelect, '-- Select project --');
        projectSelect.disabled = true;
        resetSelect(activitySelect, '-- Select activity --');
        activitySelect.disabled = true;
        updateStartButton();
        return;
      }
      selectedCustomerId = Number(val);
      const opt = customerSelect.options[customerSelect.selectedIndex];
      selectedCustomerName = opt?.textContent ?? '';
      selectedProjectId = null;
      selectedProjectName = '';
      selectedActivityId = null;
      selectedActivityName = '';
      resetSelect(activitySelect, '-- Select activity --');
      activitySelect.disabled = true;
      updateStartButton();
      void fetchProjects(selectedCustomerId, []);
    });

    async function fetchProjects(customerId: number, _customers: Customer[]) {
      resetSelect(projectSelect, 'Loading...');
      projectSelect.disabled = true;
      const result = await sendMessage({ type: 'FetchProjects', customer: customerId });
      if (result.error) {
        showError(result.error);
        resetSelect(projectSelect, '-- Select project --');
        return;
      }
      const projects: Project[] = result.data ?? [];
      resetSelect(projectSelect, '-- Select project --');
      projectSelect.disabled = false;
      for (const p of projects) {
        const opt = document.createElement('option');
        opt.value = String(p.id);
        opt.textContent = p.name;
        if (p.id === selectedProjectId) opt.selected = true;
        projectSelect.appendChild(opt);
      }

      // If pre-selected, fetch activities
      if (selectedProjectId) {
        await fetchActivities(selectedProjectId);
      }
    }

    projectSelect.addEventListener('change', () => {
      const val = projectSelect.value;
      if (!val) {
        selectedProjectId = null;
        selectedProjectName = '';
        selectedActivityId = null;
        selectedActivityName = '';
        resetSelect(activitySelect, '-- Select activity --');
        activitySelect.disabled = true;
        updateStartButton();
        return;
      }
      selectedProjectId = Number(val);
      const opt = projectSelect.options[projectSelect.selectedIndex];
      selectedProjectName = opt?.textContent ?? '';
      selectedActivityId = null;
      selectedActivityName = '';
      updateStartButton();
      void fetchActivities(selectedProjectId);
    });

    async function fetchActivities(projectId: number) {
      resetSelect(activitySelect, 'Loading...');
      activitySelect.disabled = true;
      const result = await sendMessage({ type: 'FetchActivities', project: projectId });
      if (result.error) {
        showError(result.error);
        resetSelect(activitySelect, '-- Select activity --');
        return;
      }
      const activities: Activity[] = result.data ?? [];
      resetSelect(activitySelect, '-- Select activity --');
      activitySelect.disabled = false;
      for (const a of activities) {
        const opt = document.createElement('option');
        opt.value = String(a.id);
        opt.textContent = a.name;
        if (a.id === selectedActivityId) opt.selected = true;
        activitySelect.appendChild(opt);
      }

      // If pre-selected from saved settings, ensure button is enabled
      if (selectedActivityId) {
        updateStartButton();
      }
    }

    activitySelect.addEventListener('change', () => {
      const val = activitySelect.value;
      if (!val) {
        selectedActivityId = null;
        selectedActivityName = '';
        updateStartButton();
        return;
      }
      selectedActivityId = Number(val);
      const opt = activitySelect.options[activitySelect.selectedIndex];
      selectedActivityName = opt?.textContent ?? '';
      updateStartButton();
    });

    updateStartButton();
  }
}

/** Close the currently open track dialog. */
function closeTrackDialog(): void {
  if (activeDialogHost) {
    activeDialogHost.remove();
    activeDialogHost = null;
  }
}

/**
 * Handle confirmed tracking settings from the dialog.
 * Sends StartTrackItem to background and closes the dialog.
 */
async function handleTrackConfirm(
  issueId: string,
  issueTitle: string,
  settings: TrackingSettings,
): Promise<void> {
  const pageUrl = window.location.href;

  const result = await sendMessage({
    type: 'StartTrackItem',
    pageUrl,
    issueId,
    issueTitle,
    settings,
  });

  if (result.error) {
    console.error(`${LOG_PREFIX} Failed to start tracking:`, result.error);
  } else {
    console.log(`${LOG_PREFIX} Started tracking: ${issueId} ${issueTitle}`);
  }

  closeTrackDialog();
}

// ---------------------------------------------------------------------------
// Track button click handler
// ---------------------------------------------------------------------------

/** The content script context, stored so the dialog can use createShadowRootUi. */
let contentScriptCtx: ContentScriptCtx | null = null;

/** Handle click on a plain track button. */
async function handleTrackButtonClick(button: HTMLButtonElement): Promise<void> {
  const issueId = button.dataset['issueId'] ?? '';
  const issueTitle = button.dataset['issueTitle'] ?? '';
  const isActive = button.dataset['active'] === 'true';

  button.disabled = true;

  if (isActive) {
    // Stop the active timer
    const entry = await activeTimesheet.getValue();
    if (entry) {
      const result = await sendMessage({ type: 'StopTimer', id: entry.id });
      if (result.error) {
        console.error(`${LOG_PREFIX} Failed to stop timer:`, result.error);
      }
    }
  } else if (contentScriptCtx) {
    // Start tracking — show the dialog
    await showTrackDialog(contentScriptCtx, issueId, issueTitle);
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
  setTrackButtonContent(button, isActive);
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
  container.textContent = '';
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
