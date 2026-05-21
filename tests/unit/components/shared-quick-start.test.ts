/**
 * Tests for ~/components/shared-quick-start — shared Quick Start UI logic.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

import {
  createQuickStartState,
  buildQuickStartSection,
  buildFormSections,
  syncTimerProperties,
  renderTemplateButtons,
  renderRecentButtons,
  updateQuickStartVisibility,
  teardownQuickStartWatchers,
} from '~/components/shared-quick-start';
import type {
  QuickStartState,
  QuickStartElements,
  QuickStartWatchers,
} from '~/components/shared-quick-start';
import type { RecentTracking, TimerTemplate } from '~/lib/api/types';
import type { KimaiTimerElement } from '~/lib/utils';

// ---------------------------------------------------------------------------
// Setup — suppress sendMessage import side-effects
// ---------------------------------------------------------------------------

vi.mock('~/lib/messages', () => ({
  sendMessage: vi.fn(),
}));

vi.mock('~/lib/storage', () => ({
  activeTimesheet: { watch: vi.fn() },
  recentTrackings: { watch: vi.fn() },
  timerTemplates: { watch: vi.fn() },
  templatesExpanded: { getValue: vi.fn().mockResolvedValue(true), setValue: vi.fn() },
  recentExpanded: { getValue: vi.fn().mockResolvedValue(true), setValue: vi.fn() },
}));

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

function makeTemplate(overrides: Partial<TimerTemplate> = {}): TimerTemplate {
  return {
    id: 'tpl-1',
    name: 'Daily standup',
    customerId: 10,
    customerName: 'Acme',
    projectId: 1,
    projectName: 'Website',
    activityId: 100,
    activityName: 'Development',
    description: 'standup',
    tags: '',
    ...overrides,
  };
}

function makeTracking(overrides: Partial<RecentTracking> = {}): RecentTracking {
  return {
    projectId: 1,
    projectName: 'Website',
    activityId: 100,
    activityName: 'Development',
    description: 'doing stuff',
    tags: 'tag1,tag2',
    origin: 'manual',
    lastUsed: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function buildElements(state: QuickStartState): QuickStartElements {
  return buildQuickStartSection(state, vi.fn(), vi.fn());
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// createQuickStartState
// ---------------------------------------------------------------------------

describe('createQuickStartState', () => {
  it('returns default state with empty collections', () => {
    const state = createQuickStartState();

    expect(state.templates).toEqual([]);
    expect(state.recentTrackings).toEqual([]);
    expect(state.hasActiveTimer).toBe(false);
    expect(state.templateErrors.size).toBe(0);
    expect(state.recentErrors.size).toBe(0);
  });

  it('defaults expanded states to true', () => {
    const state = createQuickStartState();

    expect(state.templatesExpanded).toBe(true);
    expect(state.recentExpanded).toBe(true);
  });

  it('returns independent instances', () => {
    const a = createQuickStartState();
    const b = createQuickStartState();

    a.templates.push(makeTemplate());
    expect(b.templates).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// buildQuickStartSection
// ---------------------------------------------------------------------------

describe('buildQuickStartSection', () => {
  it('returns all expected elements', () => {
    const state = createQuickStartState();
    const els = buildElements(state);

    expect(els.quickStartSection).toBeInstanceOf(HTMLDivElement);
    expect(els.templatesSection).toBeInstanceOf(HTMLDivElement);
    expect(els.templateButtonsContainer).toBeInstanceOf(HTMLDivElement);
    expect(els.recentSection).toBeInstanceOf(HTMLDivElement);
    expect(els.recentButtonsContainer).toBeInstanceOf(HTMLDivElement);
  });

  it('quick-start section starts hidden', () => {
    const state = createQuickStartState();
    const els = buildElements(state);

    expect(els.quickStartSection.style.display).toBe('none');
  });

  it('templates section starts hidden', () => {
    const state = createQuickStartState();
    const els = buildElements(state);

    expect(els.templatesSection.style.display).toBe('none');
  });

  it('recent section starts hidden', () => {
    const state = createQuickStartState();
    const els = buildElements(state);

    expect(els.recentSection.style.display).toBe('none');
  });

  it('templates toggle button fires renderTemplateButtons callback', () => {
    const state = createQuickStartState();
    const renderTplCb = vi.fn();
    const els = buildQuickStartSection(state, renderTplCb, vi.fn());

    // The toggle button is the first child of templatesSection
    const toggleBtn = els.templatesSection.querySelector('button');
    expect(toggleBtn).not.toBeNull();
    toggleBtn!.click();

    // After click, templatesExpanded should toggle
    expect(state.templatesExpanded).toBe(false);
    expect(renderTplCb).toHaveBeenCalledTimes(1);
  });

  it('recent toggle button fires renderRecentButtons callback', () => {
    const state = createQuickStartState();
    const renderRecentCb = vi.fn();
    const els = buildQuickStartSection(state, vi.fn(), renderRecentCb);

    const toggleBtn = els.recentSection.querySelector('button');
    expect(toggleBtn).not.toBeNull();
    toggleBtn!.click();

    expect(state.recentExpanded).toBe(false);
    expect(renderRecentCb).toHaveBeenCalledTimes(1);
  });

  it('calls onToggle with "templates" when templates toggle is clicked', () => {
    const state = createQuickStartState();
    const onToggle = vi.fn();
    const els = buildQuickStartSection(state, vi.fn(), vi.fn(), onToggle);

    const toggleBtn = els.templatesSection.querySelector('button');
    toggleBtn!.click();

    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenCalledWith('templates', false);

    // Toggle again
    toggleBtn!.click();
    expect(onToggle).toHaveBeenCalledTimes(2);
    expect(onToggle).toHaveBeenCalledWith('templates', true);
  });

  it('calls onToggle with "recent" when recent toggle is clicked', () => {
    const state = createQuickStartState();
    const onToggle = vi.fn();
    const els = buildQuickStartSection(state, vi.fn(), vi.fn(), onToggle);

    const toggleBtn = els.recentSection.querySelector('button');
    toggleBtn!.click();

    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenCalledWith('recent', false);
  });

  it('does not throw when onToggle is omitted', () => {
    const state = createQuickStartState();
    const els = buildQuickStartSection(state, vi.fn(), vi.fn());

    const toggleBtn = els.templatesSection.querySelector('button');
    expect(() => toggleBtn!.click()).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// buildFormSections
// ---------------------------------------------------------------------------

describe('buildFormSections', () => {
  it('returns all expected elements', () => {
    const form = buildFormSections('hello', vi.fn(), vi.fn(), vi.fn());

    expect(form.timerSection).toBeInstanceOf(HTMLDivElement);
    expect(form.timerEl).toBeInstanceOf(HTMLElement);
    expect(form.taskPickerEl).toBeInstanceOf(HTMLElement);
    expect(form.descSection).toBeInstanceOf(HTMLDivElement);
    expect(form.textarea).toBeInstanceOf(HTMLTextAreaElement);
    expect(form.tagsSection).toBeInstanceOf(HTMLDivElement);
    expect(form.tagInputEl).toBeInstanceOf(HTMLElement);
  });

  it('sets initial description value', () => {
    const form = buildFormSections('my description', vi.fn(), vi.fn(), vi.fn());
    expect(form.textarea.value).toBe('my description');
  });

  it('creates a kimai-timer custom element', () => {
    const form = buildFormSections('', vi.fn(), vi.fn(), vi.fn());
    expect(form.timerEl.tagName.toLowerCase()).toBe('kimai-timer');
  });

  it('creates a kimai-task-picker custom element', () => {
    const form = buildFormSections('', vi.fn(), vi.fn(), vi.fn());
    expect(form.taskPickerEl.tagName.toLowerCase()).toBe('kimai-task-picker');
  });

  it('creates a kimai-tag-input custom element', () => {
    const form = buildFormSections('', vi.fn(), vi.fn(), vi.fn());
    expect(form.tagInputEl.tagName.toLowerCase()).toBe('kimai-tag-input');
  });

  it('textarea has correct attributes', () => {
    const form = buildFormSections('', vi.fn(), vi.fn(), vi.fn());
    expect(form.textarea.rows).toBe(2);
    expect(form.textarea.placeholder).toBe('What are you working on?');
    expect(form.textarea.className).toBe('description-input');
  });

  it('wires task-selected event on task picker', () => {
    const handler = vi.fn();
    const form = buildFormSections('', handler, vi.fn(), vi.fn());

    form.taskPickerEl.dispatchEvent(new Event('task-selected'));
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('wires input event on textarea', () => {
    const handler = vi.fn();
    const form = buildFormSections('', vi.fn(), handler, vi.fn());

    form.textarea.dispatchEvent(new Event('input'));
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('wires tags-changed event on tag input', () => {
    const handler = vi.fn();
    const form = buildFormSections('', vi.fn(), vi.fn(), handler);

    form.tagInputEl.dispatchEvent(new Event('tags-changed'));
    expect(handler).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// syncTimerProperties
// ---------------------------------------------------------------------------

describe('syncTimerProperties', () => {
  it('sets all properties on the timer element', () => {
    const timerEl = document.createElement('div') as unknown as KimaiTimerElement;
    syncTimerProperties(timerEl as unknown as HTMLElement, 1, 100, 'desc', ['tag1']);

    expect(timerEl.projectId).toBe(1);
    expect(timerEl.activityId).toBe(100);
    expect(timerEl.description).toBe('desc');
    expect(timerEl.tags).toEqual(['tag1']);
  });

  it('converts null projectId/activityId to undefined', () => {
    const timerEl = document.createElement('div') as unknown as KimaiTimerElement;
    syncTimerProperties(timerEl as unknown as HTMLElement, null, null, '', []);

    expect(timerEl.projectId).toBeUndefined();
    expect(timerEl.activityId).toBeUndefined();
  });

  it('does nothing when timerEl is null', () => {
    // Should not throw
    expect(() => syncTimerProperties(null, 1, 100, 'desc', [])).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// renderTemplateButtons
// ---------------------------------------------------------------------------

describe('renderTemplateButtons', () => {
  it('hides templates section when no templates', () => {
    const state = createQuickStartState();
    const els = buildElements(state);

    renderTemplateButtons(state, els, vi.fn());

    expect(els.templatesSection.style.display).toBe('none');
  });

  it('shows templates section when templates exist', () => {
    const state = createQuickStartState();
    state.templates = [makeTemplate()];
    const els = buildElements(state);

    renderTemplateButtons(state, els, vi.fn());

    expect(els.templatesSection.style.display).toBe('');
  });

  it('renders one button per template', () => {
    const state = createQuickStartState();
    state.templates = [
      makeTemplate({ id: 'a', name: 'Template A' }),
      makeTemplate({ id: 'b', name: 'Template B' }),
    ];
    const els = buildElements(state);

    renderTemplateButtons(state, els, vi.fn());

    const buttons = els.templateButtonsContainer.querySelectorAll('button');
    expect(buttons).toHaveLength(2);
  });

  it('disables buttons when timer is active', () => {
    const state = createQuickStartState();
    state.templates = [makeTemplate()];
    state.hasActiveTimer = true;
    const els = buildElements(state);

    renderTemplateButtons(state, els, vi.fn());

    const btn = els.templateButtonsContainer.querySelector('button');
    expect(btn!.disabled).toBe(true);
  });

  it('enables buttons when no timer is active', () => {
    const state = createQuickStartState();
    state.templates = [makeTemplate()];
    state.hasActiveTimer = false;
    const els = buildElements(state);

    renderTemplateButtons(state, els, vi.fn());

    const btn = els.templateButtonsContainer.querySelector('button');
    expect(btn!.disabled).toBe(false);
  });

  it('shows error message for template with error', () => {
    const state = createQuickStartState();
    state.templates = [makeTemplate({ id: 'tpl-1' })];
    state.templateErrors.set('tpl-1', 'Connection failed');
    const els = buildElements(state);

    renderTemplateButtons(state, els, vi.fn());

    const errorEl = els.templateButtonsContainer.querySelector('.template-btn-error');
    expect(errorEl).not.toBeNull();
    expect(errorEl!.textContent).toBe('Connection failed');
  });

  it('collapses button container when not expanded', () => {
    const state = createQuickStartState();
    state.templates = [makeTemplate()];
    state.templatesExpanded = false;
    const els = buildElements(state);

    renderTemplateButtons(state, els, vi.fn());

    expect(els.templateButtonsContainer.classList.contains('collapsed')).toBe(true);
    // No buttons should be rendered when collapsed
    const buttons = els.templateButtonsContainer.querySelectorAll('button');
    expect(buttons).toHaveLength(0);
  });

  it('calls startFromTemplate handler when button is clicked', () => {
    const state = createQuickStartState();
    state.templates = [makeTemplate({ id: 'tpl-42' })];
    const els = buildElements(state);
    const handler = vi.fn();

    renderTemplateButtons(state, els, handler);

    const btn = els.templateButtonsContainer.querySelector('button')!;
    btn.click();

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith('tpl-42', btn);
  });

  it('clears previous buttons before rendering', () => {
    const state = createQuickStartState();
    state.templates = [makeTemplate({ id: 'a' })];
    const els = buildElements(state);

    renderTemplateButtons(state, els, vi.fn());
    expect(els.templateButtonsContainer.querySelectorAll('button')).toHaveLength(1);

    // Change templates and re-render
    state.templates = [makeTemplate({ id: 'x' }), makeTemplate({ id: 'y' })];
    renderTemplateButtons(state, els, vi.fn());
    expect(els.templateButtonsContainer.querySelectorAll('button')).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// renderRecentButtons
// ---------------------------------------------------------------------------

describe('renderRecentButtons', () => {
  it('hides recent section when no recent trackings', () => {
    const state = createQuickStartState();
    const els = buildElements(state);

    renderRecentButtons(state, els, vi.fn());

    expect(els.recentSection.style.display).toBe('none');
  });

  it('shows recent section when trackings exist', () => {
    const state = createQuickStartState();
    state.recentTrackings = [makeTracking()];
    const els = buildElements(state);

    renderRecentButtons(state, els, vi.fn());

    expect(els.recentSection.style.display).toBe('');
  });

  it('renders one button per recent tracking', () => {
    const state = createQuickStartState();
    state.recentTrackings = [
      makeTracking({ description: 'task A' }),
      makeTracking({ description: 'task B' }),
    ];
    const els = buildElements(state);

    renderRecentButtons(state, els, vi.fn());

    const buttons = els.recentButtonsContainer.querySelectorAll('button');
    expect(buttons).toHaveLength(2);
  });

  it('disables buttons when timer is active', () => {
    const state = createQuickStartState();
    state.recentTrackings = [makeTracking()];
    state.hasActiveTimer = true;
    const els = buildElements(state);

    renderRecentButtons(state, els, vi.fn());

    const btn = els.recentButtonsContainer.querySelector('button');
    expect(btn!.disabled).toBe(true);
  });

  it('shows error message for recent tracking with error', () => {
    const state = createQuickStartState();
    state.recentTrackings = [makeTracking()];
    state.recentErrors.set(0, 'Network error');
    const els = buildElements(state);

    renderRecentButtons(state, els, vi.fn());

    const errorEl = els.recentButtonsContainer.querySelector('.template-btn-error');
    expect(errorEl).not.toBeNull();
    expect(errorEl!.textContent).toBe('Network error');
  });

  it('collapses button container when not expanded', () => {
    const state = createQuickStartState();
    state.recentTrackings = [makeTracking()];
    state.recentExpanded = false;
    const els = buildElements(state);

    renderRecentButtons(state, els, vi.fn());

    expect(els.recentButtonsContainer.classList.contains('collapsed')).toBe(true);
    const buttons = els.recentButtonsContainer.querySelectorAll('button');
    expect(buttons).toHaveLength(0);
  });

  it('uses description as button name when present', () => {
    const state = createQuickStartState();
    state.recentTrackings = [makeTracking({ description: 'My task' })];
    const els = buildElements(state);

    renderRecentButtons(state, els, vi.fn());

    const nameEl = els.recentButtonsContainer.querySelector('.template-btn-name');
    expect(nameEl!.textContent).toBe('My task');
  });

  it('falls back to activityName when description is empty', () => {
    const state = createQuickStartState();
    state.recentTrackings = [makeTracking({ description: '', activityName: 'Development' })];
    const els = buildElements(state);

    renderRecentButtons(state, els, vi.fn());

    const nameEl = els.recentButtonsContainer.querySelector('.template-btn-name');
    expect(nameEl!.textContent).toBe('Development');
  });

  it('calls startFromRecent handler with index when button is clicked', () => {
    const state = createQuickStartState();
    state.recentTrackings = [makeTracking()];
    const els = buildElements(state);
    const handler = vi.fn();

    renderRecentButtons(state, els, handler);

    const btn = els.recentButtonsContainer.querySelector('button')!;
    btn.click();

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith(0, btn);
  });
});

// ---------------------------------------------------------------------------
// updateQuickStartVisibility
// ---------------------------------------------------------------------------

describe('updateQuickStartVisibility', () => {
  it('shows quick-start section when templates exist', () => {
    const state = createQuickStartState();
    state.templates = [makeTemplate()];
    const els = buildElements(state);

    updateQuickStartVisibility(state, els);

    expect(els.quickStartSection.style.display).toBe('');
  });

  it('shows quick-start section when recent trackings exist', () => {
    const state = createQuickStartState();
    state.recentTrackings = [makeTracking()];
    const els = buildElements(state);

    updateQuickStartVisibility(state, els);

    expect(els.quickStartSection.style.display).toBe('');
  });

  it('hides quick-start section when both are empty', () => {
    const state = createQuickStartState();
    const els = buildElements(state);

    updateQuickStartVisibility(state, els);

    expect(els.quickStartSection.style.display).toBe('none');
  });

  it('shows when both templates and recent exist', () => {
    const state = createQuickStartState();
    state.templates = [makeTemplate()];
    state.recentTrackings = [makeTracking()];
    const els = buildElements(state);

    updateQuickStartVisibility(state, els);

    expect(els.quickStartSection.style.display).toBe('');
  });
});

// ---------------------------------------------------------------------------
// teardownQuickStartWatchers
// ---------------------------------------------------------------------------

describe('teardownQuickStartWatchers', () => {
  it('calls all unwatch functions', () => {
    const watchers: QuickStartWatchers = {
      unwatchTemplates: vi.fn(),
      unwatchActiveTimesheet: vi.fn(),
      unwatchRecentTrackings: vi.fn(),
    };

    teardownQuickStartWatchers(watchers);

    expect(watchers.unwatchTemplates).toBeNull();
    expect(watchers.unwatchActiveTimesheet).toBeNull();
    expect(watchers.unwatchRecentTrackings).toBeNull();
  });

  it('handles already-null watchers without throwing', () => {
    const watchers: QuickStartWatchers = {
      unwatchTemplates: null,
      unwatchActiveTimesheet: null,
      unwatchRecentTrackings: null,
    };

    expect(() => teardownQuickStartWatchers(watchers)).not.toThrow();
  });

  it('calls each unwatch exactly once', () => {
    const unwatchTpl = vi.fn();
    const unwatchTimer = vi.fn();
    const unwatchRecent = vi.fn();
    const watchers: QuickStartWatchers = {
      unwatchTemplates: unwatchTpl,
      unwatchActiveTimesheet: unwatchTimer,
      unwatchRecentTrackings: unwatchRecent,
    };

    teardownQuickStartWatchers(watchers);

    expect(unwatchTpl).toHaveBeenCalledTimes(1);
    expect(unwatchTimer).toHaveBeenCalledTimes(1);
    expect(unwatchRecent).toHaveBeenCalledTimes(1);
  });
});
