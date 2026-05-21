/**
 * Shared logic for the "Quick Start" sections (Templates + Recent Trackings)
 * used by both kimai-popup and kimai-widget.
 *
 * Provides:
 * - Shared CSS styles for quick-start UI
 * - DOM construction helpers
 * - Template/recent button rendering
 * - Start-from-template and start-from-recent logic
 * - Storage watcher setup/teardown
 */

import { sendMessage } from '~/lib/messages';
import { activeTimesheet, recentTrackings, timerTemplates } from '~/lib/storage';

import type { RecentTracking, TimerTemplate } from '~/lib/api/types';
import type { KimaiTimerElement } from '~/lib/utils';
// ─── Shared CSS ────────────────────────────────────────────────────────

/**
 * CSS rules shared between popup and widget for timers, descriptions,
 * quick-start sections, template buttons, and recent buttons.
 */
export const SHARED_STYLES = `
  .timer-section {
    padding-bottom: 12px;
    border-bottom: 1px solid #e2e8f0;
  }

  .description-input {
    width: 100%;
    padding: 6px 8px;
    border: 1px solid #cbd5e1;
    border-radius: 4px;
    font-size: 13px;
    font-family: inherit;
    resize: none;
    box-sizing: border-box;
  }

  .description-input:focus {
    outline: none;
    border-color: #3b82f6;
    box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.2);
  }

  .section-label {
    font-size: 12px;
    font-weight: 500;
    color: #64748b;
    margin-bottom: 4px;
  }

  .templates-section {
    border-bottom: 1px solid #e2e8f0;
    padding-bottom: 12px;
  }

  .templates-section-label {
    font-size: 11px;
    font-weight: 600;
    color: #94a3b8;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    margin-bottom: 8px;
  }

  .template-buttons {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .template-btn {
    display: flex;
    align-items: center;
    width: 100%;
    padding: 7px 10px;
    background: #f1f5f9;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    cursor: pointer;
    font-size: 13px;
    font-family: inherit;
    text-align: left;
    gap: 8px;
    transition:
      background-color 0.15s ease,
      border-color 0.15s ease;
    box-sizing: border-box;
  }

  .template-btn:hover {
    background: #e2e8f0;
    border-color: #cbd5e1;
  }

  .template-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .template-btn-icon {
    flex-shrink: 0;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: #22c55e;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 11px;
    color: white;
    font-weight: 700;
  }

  .template-btn-name {
    flex: 1;
    font-weight: 500;
    color: #1e293b;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .template-btn-detail {
    font-size: 11px;
    color: #94a3b8;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 100px;
  }

  .template-btn-error {
    font-size: 11px;
    color: #ef4444;
    margin-top: 4px;
    padding: 0 10px;
  }

  .quick-start-section {
    border-bottom: 1px solid #e2e8f0;
    padding-bottom: 12px;
  }

  .quick-start-toggle {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    padding: 0;
    background: none;
    border: none;
    cursor: pointer;
    font-family: inherit;
  }

  .quick-start-toggle:hover .quick-start-label {
    color: #64748b;
  }

  .quick-start-label {
    font-size: 11px;
    font-weight: 600;
    color: #94a3b8;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    transition: color 0.15s ease;
  }

  .quick-start-chevron {
    font-size: 10px;
    color: #94a3b8;
    transition: transform 0.15s ease;
  }

  .quick-start-chevron.expanded {
    transform: rotate(180deg);
  }

  .quick-start-body {
    margin-top: 8px;
  }

  .quick-start-body.collapsed {
    display: none;
  }

  .recent-btn-icon {
    flex-shrink: 0;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: #3b82f6;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 11px;
    color: white;
    font-weight: 700;
  }

  /*
   * Issue #38: when the recent-trackings list grows large (the user can
   * configure up to 50 entries), constrain the dropdown's height so it
   * does not push the rest of the popup out of view. Inner list scrolls
   * independently from the outer popup/widget scroll.
   */
  .recent-buttons-scroll {
    max-height: 280px;
    overflow-y: auto;
    /* Slight inset so the scrollbar doesn't visually crowd the buttons. */
    padding-right: 4px;
    /* Smoothen the scrollbar on Firefox. */
    scrollbar-width: thin;
  }
`;

// ─── Shared state interface ────────────────────────────────────────────

/**
 * Mutable state shared between the quick-start controller and the host
 * component. The host component owns this object; the controller reads
 * and writes to it.
 */
export interface QuickStartState {
  templates: TimerTemplate[];
  recentTrackings: RecentTracking[];
  hasActiveTimer: boolean;
  templateErrors: Map<string, string>;
  recentErrors: Map<number, string>;
  templatesExpanded: boolean;
  recentExpanded: boolean;
}

/** Creates a fresh QuickStartState with default values. */
export function createQuickStartState(): QuickStartState {
  return {
    templates: [],
    recentTrackings: [],
    hasActiveTimer: false,
    templateErrors: new Map(),
    recentErrors: new Map(),
    templatesExpanded: true,
    recentExpanded: true,
  };
}

// ─── DOM references returned by the builder ────────────────────────────

export interface QuickStartElements {
  quickStartSection: HTMLDivElement;
  templatesSection: HTMLDivElement;
  templateButtonsContainer: HTMLDivElement;
  recentSection: HTMLDivElement;
  recentButtonsContainer: HTMLDivElement;
}

// ─── DOM construction ──────────────────────────────────────────────────

/**
 * Builds the Quick Start section containing collapsible Templates and
 * Recent dropdowns. Returns the root element and sub-element references.
 */
export function buildQuickStartSection(
  state: QuickStartState,
  renderTemplateButtons: () => void,
  renderRecentButtons: () => void,
  onToggle?: (section: 'templates' | 'recent', expanded: boolean) => void,
): QuickStartElements {
  const quickStartSection = document.createElement('div');
  quickStartSection.className = 'quick-start-section';
  quickStartSection.style.display = 'none';

  // Templates dropdown
  const templatesSection = document.createElement('div');
  templatesSection.style.display = 'none';

  const templatesToggle = document.createElement('button');
  templatesToggle.className = 'quick-start-toggle';
  const templatesLabel = document.createElement('span');
  templatesLabel.className = 'quick-start-label';
  templatesLabel.textContent = 'Templates';
  const templatesChevron = document.createElement('span');
  templatesChevron.className = `quick-start-chevron${state.templatesExpanded ? ' expanded' : ''}`;
  templatesChevron.textContent = '\u25BC';
  templatesToggle.appendChild(templatesLabel);
  templatesToggle.appendChild(templatesChevron);
  templatesToggle.addEventListener('click', () => {
    state.templatesExpanded = !state.templatesExpanded;
    templatesChevron.className = `quick-start-chevron${state.templatesExpanded ? ' expanded' : ''}`;
    renderTemplateButtons();
    onToggle?.('templates', state.templatesExpanded);
  });

  const templateButtonsContainer = document.createElement('div');
  templateButtonsContainer.className = 'template-buttons quick-start-body';

  templatesSection.appendChild(templatesToggle);
  templatesSection.appendChild(templateButtonsContainer);

  // Recent trackings dropdown
  const recentSection = document.createElement('div');
  recentSection.style.display = 'none';

  const recentToggle = document.createElement('button');
  recentToggle.className = 'quick-start-toggle';
  const recentLabel = document.createElement('span');
  recentLabel.className = 'quick-start-label';
  recentLabel.textContent = 'Recent';
  const recentChevron = document.createElement('span');
  recentChevron.className = `quick-start-chevron${state.recentExpanded ? ' expanded' : ''}`;
  recentChevron.textContent = '\u25BC';
  recentToggle.appendChild(recentLabel);
  recentToggle.appendChild(recentChevron);
  recentToggle.addEventListener('click', () => {
    state.recentExpanded = !state.recentExpanded;
    recentChevron.className = `quick-start-chevron${state.recentExpanded ? ' expanded' : ''}`;
    renderRecentButtons();
    onToggle?.('recent', state.recentExpanded);
  });

  const recentButtonsContainer = document.createElement('div');
  recentButtonsContainer.className = 'template-buttons quick-start-body recent-buttons-scroll';

  recentSection.appendChild(recentToggle);
  recentSection.appendChild(recentButtonsContainer);

  quickStartSection.appendChild(templatesSection);
  quickStartSection.appendChild(recentSection);

  return {
    quickStartSection,
    templatesSection,
    templateButtonsContainer,
    recentSection,
    recentButtonsContainer,
  };
}

/**
 * Builds the common form sections (timer, task picker, description, tags)
 * and returns both the container elements and the interactive elements.
 */
export interface FormElements {
  timerSection: HTMLDivElement;
  timerEl: HTMLElement;
  taskPickerEl: HTMLElement;
  descSection: HTMLDivElement;
  textarea: HTMLTextAreaElement;
  tagsSection: HTMLDivElement;
  tagInputEl: HTMLElement;
}

export function buildFormSections(
  description: string,
  onTaskSelected: EventListener,
  onDescriptionInput: EventListener,
  onTagsChanged: EventListener,
): FormElements {
  // Timer section
  const timerSection = document.createElement('div');
  timerSection.className = 'timer-section';
  const timerEl = document.createElement('kimai-timer');
  timerSection.appendChild(timerEl);

  // Task picker
  const taskPickerEl = document.createElement('kimai-task-picker');
  taskPickerEl.addEventListener('task-selected', onTaskSelected);

  // Description section
  const descSection = document.createElement('div');
  const descLabel = document.createElement('div');
  descLabel.className = 'section-label';
  descLabel.textContent = 'Description';
  const textarea = document.createElement('textarea');
  textarea.className = 'description-input';
  textarea.rows = 2;
  textarea.placeholder = 'What are you working on?';
  textarea.value = description;
  textarea.addEventListener('input', onDescriptionInput);
  descSection.appendChild(descLabel);
  descSection.appendChild(textarea);

  // Tags section
  const tagsSection = document.createElement('div');
  const tagsLabel = document.createElement('div');
  tagsLabel.className = 'section-label';
  tagsLabel.textContent = 'Tags';
  const tagInputEl = document.createElement('kimai-tag-input');
  tagInputEl.addEventListener('tags-changed', onTagsChanged);
  tagsSection.appendChild(tagsLabel);
  tagsSection.appendChild(tagInputEl);

  return { timerSection, timerEl, taskPickerEl, descSection, textarea, tagsSection, tagInputEl };
}

// ─── Rendering helpers ─────────────────────────────────────────────────

/** Sync timer element properties from the current form state. */
export function syncTimerProperties(
  timerEl: HTMLElement | null,
  projectId: number | null,
  activityId: number | null,
  description: string,
  tags: string[],
): void {
  if (!timerEl) return;
  const timer = timerEl as KimaiTimerElement;
  timer.projectId = projectId ?? undefined;
  timer.activityId = activityId ?? undefined;
  timer.description = description;
  timer.tags = tags;
}

/** Render template buttons into a container. */
export function renderTemplateButtons(
  state: QuickStartState,
  els: QuickStartElements,
  startFromTemplate: (id: string, btn: HTMLButtonElement) => void,
): void {
  if (state.templates.length === 0) {
    els.templatesSection.style.display = 'none';
    updateQuickStartVisibility(state, els);
    return;
  }
  els.templatesSection.style.display = '';
  updateQuickStartVisibility(state, els);

  // Clear and rebuild buttons
  while (els.templateButtonsContainer.firstChild) {
    els.templateButtonsContainer.removeChild(els.templateButtonsContainer.firstChild);
  }

  if (!state.templatesExpanded) {
    els.templateButtonsContainer.classList.add('collapsed');
    return;
  }
  els.templateButtonsContainer.classList.remove('collapsed');

  for (const template of state.templates) {
    const btn = document.createElement('button');
    btn.className = 'template-btn';
    btn.title = `Start: ${template.projectName} / ${template.activityName}`;
    btn.disabled = state.hasActiveTimer;

    const icon = document.createElement('span');
    icon.className = 'template-btn-icon';
    icon.textContent = '\u25B6';

    const name = document.createElement('span');
    name.className = 'template-btn-name';
    name.textContent = template.name;

    const detail = document.createElement('span');
    detail.className = 'template-btn-detail';
    detail.textContent = template.activityName;

    btn.appendChild(icon);
    btn.appendChild(name);
    btn.appendChild(detail);
    btn.addEventListener('click', () => startFromTemplate(template.id, btn));
    els.templateButtonsContainer.appendChild(btn);

    const errMsg = state.templateErrors.get(template.id);
    if (errMsg) {
      const err = document.createElement('div');
      err.className = 'template-btn-error';
      err.textContent = errMsg;
      els.templateButtonsContainer.appendChild(err);
    }
  }
}

/** Render recent tracking buttons into a container. */
export function renderRecentButtons(
  state: QuickStartState,
  els: QuickStartElements,
  startFromRecent: (index: number, btn: HTMLButtonElement) => void,
): void {
  if (state.recentTrackings.length === 0) {
    els.recentSection.style.display = 'none';
    updateQuickStartVisibility(state, els);
    return;
  }
  els.recentSection.style.display = '';
  updateQuickStartVisibility(state, els);

  // Clear and rebuild buttons
  while (els.recentButtonsContainer.firstChild) {
    els.recentButtonsContainer.removeChild(els.recentButtonsContainer.firstChild);
  }

  if (!state.recentExpanded) {
    els.recentButtonsContainer.classList.add('collapsed');
    return;
  }
  els.recentButtonsContainer.classList.remove('collapsed');

  state.recentTrackings.forEach((tracking, index) => {
    const btn = document.createElement('button');
    btn.className = 'template-btn';
    btn.title = `Start: ${tracking.projectName} / ${tracking.activityName}${tracking.description ? ` — ${tracking.description}` : ''}`;
    btn.disabled = state.hasActiveTimer;

    const icon = document.createElement('span');
    icon.className = 'recent-btn-icon';
    icon.textContent = '\u21BB';

    const name = document.createElement('span');
    name.className = 'template-btn-name';
    name.textContent = tracking.description || tracking.activityName;

    const detail = document.createElement('span');
    detail.className = 'template-btn-detail';
    detail.textContent = tracking.projectName;

    btn.appendChild(icon);
    btn.appendChild(name);
    btn.appendChild(detail);
    btn.addEventListener('click', () => startFromRecent(index, btn));
    els.recentButtonsContainer.appendChild(btn);

    const errMsg = state.recentErrors.get(index);
    if (errMsg) {
      const err = document.createElement('div');
      err.className = 'template-btn-error';
      err.textContent = errMsg;
      els.recentButtonsContainer.appendChild(err);
    }
  });
}

/** Update quick-start wrapper visibility based on whether templates or recent exist. */
export function updateQuickStartVisibility(state: QuickStartState, els: QuickStartElements): void {
  const hasTemplates = state.templates.length > 0;
  const hasRecent = state.recentTrackings.length > 0;
  els.quickStartSection.style.display = hasTemplates || hasRecent ? '' : 'none';
}

// ─── Action handlers ───────────────────────────────────────────────────

/** Start a timer from a template. Shared between popup and widget. */
export async function startFromTemplate(
  id: string,
  btn: HTMLButtonElement,
  state: QuickStartState,
  els: QuickStartElements,
  startHandler: (id: string, btn: HTMLButtonElement) => void,
): Promise<void> {
  btn.disabled = true;
  state.templateErrors.delete(id);
  renderTemplateButtons(state, els, startHandler);

  const result = await sendMessage({ type: 'StartTimerFromTemplate', id });

  if (result.error) {
    state.templateErrors.set(id, result.error);
    renderTemplateButtons(state, els, startHandler);
  }
}

/** Start a timer from a recent tracking. Shared between popup and widget. */
export async function startFromRecent(
  index: number,
  btn: HTMLButtonElement,
  state: QuickStartState,
  els: QuickStartElements,
  recentHandler: (index: number, btn: HTMLButtonElement) => void,
): Promise<void> {
  btn.disabled = true;
  state.recentErrors.delete(index);
  renderRecentButtons(state, els, recentHandler);

  const result = await sendMessage({ type: 'StartTimerFromRecent', index });

  if (result.error) {
    state.recentErrors.set(index, result.error);
    renderRecentButtons(state, els, recentHandler);
  }
}

/** Load filtered recent trackings from the background. */
export async function loadRecentTrackings(
  state: QuickStartState,
  els: QuickStartElements,
  recentHandler: (index: number, btn: HTMLButtonElement) => void,
): Promise<void> {
  const result = await sendMessage({ type: 'GetRecentTrackings' });
  if (result.data) {
    state.recentTrackings = result.data;
    renderRecentButtons(state, els, recentHandler);
  }
}

// ─── Storage watcher setup ─────────────────────────────────────────────

export interface QuickStartWatchers {
  unwatchTemplates: (() => void) | null;
  unwatchActiveTimesheet: (() => void) | null;
  unwatchRecentTrackings: (() => void) | null;
}

/**
 * Sets up storage watchers for templates, active timesheet, and recent
 * trackings. Returns an object with unwatch functions that should be
 * called in disconnectedCallback.
 */
export function setupQuickStartWatchers(
  state: QuickStartState,
  els: QuickStartElements,
  templateStartHandler: (id: string, btn: HTMLButtonElement) => void,
  recentStartHandler: (index: number, btn: HTMLButtonElement) => void,
): QuickStartWatchers {
  const unwatchTemplates = timerTemplates.watch((tpls) => {
    state.templates = tpls;
    renderTemplateButtons(state, els, templateStartHandler);
  });

  const unwatchActiveTimesheet = activeTimesheet.watch((entry) => {
    state.hasActiveTimer = entry !== null;
    renderTemplateButtons(state, els, templateStartHandler);
    renderRecentButtons(state, els, recentStartHandler);
  });

  const unwatchRecentTrackings = recentTrackings.watch(() => {
    void loadRecentTrackings(state, els, recentStartHandler);
  });

  return { unwatchTemplates, unwatchActiveTimesheet, unwatchRecentTrackings };
}

/** Tears down all quick-start watchers. */
export function teardownQuickStartWatchers(watchers: QuickStartWatchers): void {
  if (watchers.unwatchTemplates) {
    watchers.unwatchTemplates();
    watchers.unwatchTemplates = null;
  }
  if (watchers.unwatchActiveTimesheet) {
    watchers.unwatchActiveTimesheet();
    watchers.unwatchActiveTimesheet = null;
  }
  if (watchers.unwatchRecentTrackings) {
    watchers.unwatchRecentTrackings();
    watchers.unwatchRecentTrackings = null;
  }
}
