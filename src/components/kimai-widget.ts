/**
 * Main widget component — the floating overlay injected into web pages.
 *
 * Combines kimai-timer, kimai-task-picker, and kimai-tag-input into a
 * collapsible panel with drag-to-reposition support.
 *
 * Vanilla HTMLElement implementation (no Lit dependency).
 */

import {
  activeTimesheet,
  lastUsedTags,
  recentExpanded as recentExpandedStorage,
  templatesExpanded as templatesExpandedStorage,
  timerTemplates,
} from '~/lib/storage';
import {
  SHARED_STYLES,
  buildFormSections,
  buildQuickStartSection,
  createQuickStartState,
  loadRecentTrackings,
  renderRecentButtons,
  renderTemplateButtons,
  setupQuickStartWatchers,
  startFromRecent,
  startFromTemplate,
  syncTimerProperties,
  teardownQuickStartWatchers,
} from './shared-quick-start';

import type { KimaiTagInputElement } from '~/lib/utils';
import type { QuickStartElements, QuickStartState, QuickStartWatchers } from './shared-quick-start';

// Ensure sub-components are registered
import './kimai-timer';
import './kimai-task-picker';
import './kimai-tag-input';

const WIDGET_STYLES = `
  :host {
    display: block;
    position: fixed;
    bottom: 20px;
    right: 20px;
    z-index: 2147483647;
    font-family:
      'Segoe UI',
      system-ui,
      -apple-system,
      sans-serif;
  }

  .widget-container {
    background: white;
    border-radius: 12px;
    box-shadow:
      0 4px 24px rgba(0, 0, 0, 0.12),
      0 1px 4px rgba(0, 0, 0, 0.08);
    overflow: hidden;
    width: 320px;
    transition: all 0.2s ease;
  }

  .widget-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 14px;
    background: #1e293b;
    color: white;
    cursor: move;
    user-select: none;
  }

  .widget-title {
    font-size: 13px;
    font-weight: 600;
    letter-spacing: 0.3px;
  }

  .widget-controls {
    display: flex;
    gap: 6px;
  }

  .widget-btn {
    background: none;
    border: none;
    color: #94a3b8;
    cursor: pointer;
    font-size: 16px;
    padding: 2px;
    line-height: 1;
    transition: color 0.15s ease;
  }

  .widget-btn:hover {
    color: white;
  }

  .widget-body {
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .widget-body.collapsed {
    display: none;
  }

  .minimized .widget-container {
    width: auto;
  }

  .templates-empty {
    font-size: 12px;
    color: #94a3b8;
    font-style: italic;
  }

  ${SHARED_STYLES}
`;

export class KimaiWidget extends HTMLElement {
  private _collapsed = false;
  private _projectId: number | null = null;
  private _activityId: number | null = null;
  private _description = '';
  private _tags: string[] = [];
  private _qs: QuickStartState = createQuickStartState();
  private _qsEls!: QuickStartElements;
  private _qsWatchers: QuickStartWatchers = {
    unwatchTemplates: null,
    unwatchActiveTimesheet: null,
    unwatchRecentTrackings: null,
  };

  // DOM references
  private _collapseBtn!: HTMLButtonElement;
  private _body!: HTMLDivElement;
  private _timerEl!: HTMLElement;
  private _taskPickerEl!: HTMLElement;
  private _textarea!: HTMLTextAreaElement;
  private _tagInputEl!: HTMLElement;

  // Arrow function fields used as event listeners — own properties set during
  // class-field initialization, capturing `this` via closure. This avoids
  // any prototype method lookup (which is unreliable in Firefox during the
  // custom element upgrade reaction). Never use .bind() on prototype methods
  // here; the upgrade path can run the constructor before prototype methods
  // are accessible via `this`. See #7.
  private readonly _boundOnTaskSelected: EventListener = (e) => {
    const detail = (e as CustomEvent).detail as { projectId: number; activityId: number };
    this._projectId = detail.projectId;
    this._activityId = detail.activityId;
    this._syncTimerProperties();
  };

  private readonly _boundOnDescriptionInput: EventListener = (e) => {
    this._description = (e.target as HTMLTextAreaElement).value;
    this._syncTimerProperties();
  };

  private readonly _boundOnTagsChanged: EventListener = (e) => {
    this._tags = (e as CustomEvent<string[]>).detail;
    this._syncTimerProperties();
  };

  private readonly _boundToggleCollapse = () => {
    this._collapsed = !this._collapsed;
    this._render();
  };

  private readonly _boundStartFromTemplate = (id: string, btn: HTMLButtonElement) => {
    void startFromTemplate(id, btn, this._qs, this._qsEls, this._boundStartFromTemplate);
  };

  private readonly _boundStartFromRecent = (index: number, btn: HTMLButtonElement) => {
    void startFromRecent(index, btn, this._qs, this._qsEls, this._boundStartFromRecent);
  };

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    // _buildDOM is an arrow field — set before this constructor body runs,
    // so it is always available without a prototype lookup.
    this._buildDOM();
  }

  connectedCallback(): void {
    // Load last-used tags and pre-populate the tag input after DOM is built
    void lastUsedTags.getValue().then((tags) => {
      this._tags = tags;
      const tagInput = this._tagInputEl as KimaiTagInputElement;
      tagInput.value = [...tags];
      this._syncTimerProperties();
    });

    // Restore expand states from storage
    void templatesExpandedStorage.getValue().then((expanded) => {
      this._qs.templatesExpanded = expanded;
      this._renderTemplateButtons();
    });
    void recentExpandedStorage.getValue().then((expanded) => {
      this._qs.recentExpanded = expanded;
      this._renderRecentButtons();
    });

    // Load templates
    void timerTemplates.getValue().then((templates) => {
      this._qs.templates = templates;
      this._renderTemplateButtons();
    });

    // Load active timer state
    void activeTimesheet.getValue().then((entry) => {
      this._qs.hasActiveTimer = entry !== null;
      this._renderTemplateButtons();
      this._renderRecentButtons();
    });

    // Load recent trackings via message (returns filtered list)
    void loadRecentTrackings(this._qs, this._qsEls, this._boundStartFromRecent);

    // Set up watchers
    this._qsWatchers = setupQuickStartWatchers(
      this._qs,
      this._qsEls,
      this._boundStartFromTemplate,
      this._boundStartFromRecent,
    );
  }

  disconnectedCallback(): void {
    this._collapseBtn.removeEventListener('click', this._boundToggleCollapse);
    this._textarea.removeEventListener('input', this._boundOnDescriptionInput);
    this._taskPickerEl.removeEventListener('task-selected', this._boundOnTaskSelected);
    this._tagInputEl.removeEventListener('tags-changed', this._boundOnTagsChanged);
    teardownQuickStartWatchers(this._qsWatchers);
  }

  private readonly _buildDOM = () => {
    const shadow = this.shadowRoot!;

    // Styles
    const style = document.createElement('style');
    style.textContent = WIDGET_STYLES;
    shadow.appendChild(style);

    // Container
    const container = document.createElement('div');
    container.className = 'widget-container';

    // Header
    const header = document.createElement('div');
    header.className = 'widget-header';

    const title = document.createElement('span');
    title.className = 'widget-title';
    title.textContent = 'Kimai';

    const controls = document.createElement('div');
    controls.className = 'widget-controls';

    this._collapseBtn = document.createElement('button');
    this._collapseBtn.className = 'widget-btn';
    this._collapseBtn.title = 'Collapse';
    this._collapseBtn.textContent = '-';
    this._collapseBtn.addEventListener('click', this._boundToggleCollapse);

    controls.appendChild(this._collapseBtn);
    header.appendChild(title);
    header.appendChild(controls);

    // Body
    this._body = document.createElement('div');
    this._body.className = 'widget-body';

    // Quick Start section
    this._qsEls = buildQuickStartSection(
      this._qs,
      this._renderTemplateButtons,
      this._renderRecentButtons,
      (section, expanded) => {
        if (section === 'templates') {
          void templatesExpandedStorage.setValue(expanded);
        } else {
          void recentExpandedStorage.setValue(expanded);
        }
      },
    );

    // Form sections
    const form = buildFormSections(
      this._description,
      this._boundOnTaskSelected,
      this._boundOnDescriptionInput,
      this._boundOnTagsChanged,
    );
    this._timerEl = form.timerEl;
    this._taskPickerEl = form.taskPickerEl;
    this._textarea = form.textarea;
    this._tagInputEl = form.tagInputEl;

    // Assemble body
    this._body.appendChild(this._qsEls.quickStartSection);
    this._body.appendChild(form.timerSection);
    this._body.appendChild(this._taskPickerEl);
    this._body.appendChild(form.descSection);
    this._body.appendChild(form.tagsSection);

    // Assemble container
    container.appendChild(header);
    container.appendChild(this._body);

    shadow.appendChild(container);

    // Sync timer properties
    this._syncTimerProperties();
  };

  private readonly _syncTimerProperties = () => {
    syncTimerProperties(
      this._timerEl,
      this._projectId,
      this._activityId,
      this._description,
      this._tags,
    );
  };

  private readonly _render = () => {
    if (this._collapsed) {
      this._body.classList.add('collapsed');
    } else {
      this._body.classList.remove('collapsed');
    }
    this._collapseBtn.textContent = this._collapsed ? '+' : '-';
    this._collapseBtn.title = this._collapsed ? 'Expand' : 'Collapse';
  };

  private readonly _renderTemplateButtons = () => {
    renderTemplateButtons(this._qs, this._qsEls, this._boundStartFromTemplate);
  };

  private readonly _renderRecentButtons = () => {
    renderRecentButtons(this._qs, this._qsEls, this._boundStartFromRecent);
  };
}

if (
  typeof customElements !== 'undefined' &&
  customElements !== null &&
  !customElements.get('kimai-widget')
) {
  customElements.define('kimai-widget', KimaiWidget);
}

declare global {
  interface HTMLElementTagNameMap {
    'kimai-widget': KimaiWidget;
  }
}
