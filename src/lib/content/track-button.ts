/**
 * Track button — inject and manage plain HTML tracking buttons.
 *
 * Creates compact "Track" / "Stop" buttons next to detected items.
 * Handles click events, active state updates, and dialog launching.
 */

import { sendMessage } from '~/lib/messages';
import { activeTimesheet } from '~/lib/storage';
import { LOG_PREFIX } from './constants';
import { handleTrackConfirm, showTrackDialog } from './track-dialog';
import type { TrackingSettings } from '~/lib/patterns/types';

import type { PageMatchItem } from '~/lib/profiles/types';
import type { ContentScriptCtx } from './types';

// ---------------------------------------------------------------------------
// Module-level state
// ---------------------------------------------------------------------------

/** The content script context, stored so the dialog can be mounted. */
let _contentScriptCtx: ContentScriptCtx | null = null;

/** Set the content script context (called once from the orchestrator). */
export function setContentScriptCtx(ctx: ContentScriptCtx): void {
  _contentScriptCtx = ctx;
}

// ---------------------------------------------------------------------------
// Inline tag set — determines button placement strategy
// ---------------------------------------------------------------------------

/**
 * Inline-level and void element tag names.
 * When the widgetAnchor resolves to one of these, the track button is
 * inserted as a sibling (after the element). For block / container
 * elements (div, section, h1 ...) the button is appended as a child.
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

// ---------------------------------------------------------------------------
// Shared stylesheet
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// SVG / DOM helpers
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Button injection
// ---------------------------------------------------------------------------

/**
 * Inject a plain HTML tracking button next to or inside an anchor element.
 *
 * Uses plain DOM elements instead of Lit web components. Lit's internal
 * lifecycle (`_$Ev`) breaks when custom elements are injected directly into
 * the page DOM from a WXT content script due to esbuild's class field
 * compilation overriding Lit's prototype setup.
 */
export function injectTrackButton(item: PageMatchItem): void {
  const anchor = item.anchorElement;

  // Skip if already injected
  if (anchor.querySelector('.kimai-track-btn')) return;
  if (anchor.parentElement?.querySelector('.kimai-track-btn')) return;

  ensureTrackButtonStyles();

  const button = document.createElement('button');
  button.className = 'kimai-track-btn';
  button.dataset['issueId'] = item.issueId;
  button.dataset['issueTitle'] = item.issueTitle;
  if (item.contextUrl) button.dataset['contextUrl'] = item.contextUrl;
  if (item.tags && item.tags.length > 0) button.dataset['tags'] = JSON.stringify(item.tags);
  button.title = `Track time for ${item.issueId}: ${item.issueTitle}`;
  setTrackButtonContent(button, false);

  // Click handler: stop if active, dispatch track-request otherwise
  // stopPropagation + preventDefault prevent the click from reaching
  // host-page handlers (links, overlays, card click targets, etc.)
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    e.preventDefault();
    void handleTrackButtonClick(button, e.altKey);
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
// Click handler + state updates
// ---------------------------------------------------------------------------

/**
 * Handle click on a plain track button. With customer/project/activity already
 * known the timer starts at once; Alt+click always opens the dialog to change them.
 */
async function handleTrackButtonClick(
  button: HTMLButtonElement,
  forceDialog = false,
): Promise<void> {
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
  } else if (_contentScriptCtx) {
    const contextUrl = button.dataset['contextUrl'];
    const tags = button.dataset['tags']
      ? (JSON.parse(button.dataset['tags']) as string[])
      : undefined;
    const resolved = await sendMessage({
      type: 'ResolveTrackSettings',
      pageUrl: window.location.href,
      contextUrl,
      tags,
    });
    const known = resolved.data;
    if (known?.complete && known.oneClick && !forceDialog) {
      await handleTrackConfirm(issueId, issueTitle, known.settings as TrackingSettings, contextUrl);
    } else {
      await showTrackDialog(
        _contentScriptCtx,
        issueId,
        issueTitle,
        known?.settings ?? null,
        contextUrl,
      );
    }
  }

  button.disabled = false;
  void updateTrackButtonState(button);
}

/** Update a track button's visual state based on the active timesheet. */
export async function updateTrackButtonState(button: HTMLButtonElement): Promise<void> {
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
