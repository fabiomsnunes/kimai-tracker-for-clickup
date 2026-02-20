/**
 * Main widget component — the floating overlay injected into web pages.
 *
 * Combines kimai-timer, kimai-task-picker, and kimai-tag-input into a
 * collapsible panel with drag-to-reposition support.
 *
 * Vanilla HTMLElement implementation (no Lit dependency).
 */

import { lastUsedTags, recentTrackings, timerTemplates, activeTimesheet } from '~/lib/storage';
import { sendMessage } from '~/lib/messages';

import type { RecentTracking, TimerTemplate } from '~/lib/api/types';
import type { TaskSelection } from './kimai-task-picker';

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

  .minimized .widget-container {
    width: auto;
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

  .templates-empty {
    font-size: 12px;
    color: #94a3b8;
    font-style: italic;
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
`;

export class KimaiWidget extends HTMLElement {
  private _collapsed = false;
  private _projectId: number | null = null;
  private _activityId: number | null = null;
  private _description = '';
  private _tags: string[] = [];
  private _templates: TimerTemplate[] = [];
  private _recentTrackings: RecentTracking[] = [];
  private _templateErrors: Map<string, string> = new Map();
  private _recentErrors: Map<number, string> = new Map();
  private _hasActiveTimer = false;
  private _templatesExpanded = true;
  private _recentExpanded = true;
  private _unwatchTemplates: (() => void) | null = null;
  private _unwatchActiveTimesheet: (() => void) | null = null;
  private _unwatchRecentTrackings: (() => void) | null = null;

  // DOM references
  private _collapseBtn!: HTMLButtonElement;
  private _body!: HTMLDivElement;
  private _timerEl!: HTMLElement;
  private _taskPickerEl!: HTMLElement;
  private _textarea!: HTMLTextAreaElement;
  private _tagInputEl!: HTMLElement;
  private _quickStartSection!: HTMLDivElement;
  private _templatesSection!: HTMLDivElement;
  private _templateButtonsContainer!: HTMLDivElement;
  private _recentSection!: HTMLDivElement;
  private _recentButtonsContainer!: HTMLDivElement;

  // Arrow function fields used as event listeners — own properties set during
  // class-field initialization, capturing `this` via closure. This avoids
  // any prototype method lookup (which is unreliable in Firefox during the
  // custom element upgrade reaction). Never use .bind() on prototype methods
  // here; the upgrade path can run the constructor before prototype methods
  // are accessible via `this`. See #7.
  private readonly _boundOnTaskSelected: EventListener = (e) => {
    const { projectId, activityId } = (e as CustomEvent<TaskSelection>).detail;
    this._projectId = projectId;
    this._activityId = activityId;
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
      const tagInput = this._tagInputEl as unknown as { value: string[] };
      tagInput.value = [...tags];
      this._syncTimerProperties();
    });

    // Load templates and watch for changes
    void timerTemplates.getValue().then((templates) => {
      this._templates = templates;
      this._renderTemplateButtons();
    });
    this._unwatchTemplates = timerTemplates.watch((templates) => {
      this._templates = templates;
      this._renderTemplateButtons();
    });

    // Watch active timesheet to enable/disable template and recent buttons
    void activeTimesheet.getValue().then((entry) => {
      this._hasActiveTimer = entry !== null;
      this._renderTemplateButtons();
      this._renderRecentButtons();
    });
    this._unwatchActiveTimesheet = activeTimesheet.watch((entry) => {
      this._hasActiveTimer = entry !== null;
      this._renderTemplateButtons();
      this._renderRecentButtons();
    });

    // Load recent trackings via message (returns filtered list)
    void this._loadRecentTrackings();
    this._unwatchRecentTrackings = recentTrackings.watch(() => {
      void this._loadRecentTrackings();
    });
  }

  disconnectedCallback(): void {
    this._collapseBtn.removeEventListener('click', this._boundToggleCollapse);
    this._textarea.removeEventListener('input', this._boundOnDescriptionInput);
    this._taskPickerEl.removeEventListener('task-selected', this._boundOnTaskSelected);
    this._tagInputEl.removeEventListener('tags-changed', this._boundOnTagsChanged);
    if (this._unwatchTemplates) {
      this._unwatchTemplates();
      this._unwatchTemplates = null;
    }
    if (this._unwatchActiveTimesheet) {
      this._unwatchActiveTimesheet();
      this._unwatchActiveTimesheet = null;
    }
    if (this._unwatchRecentTrackings) {
      this._unwatchRecentTrackings();
      this._unwatchRecentTrackings = null;
    }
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

    // Quick Start section — wraps both Templates and Recent dropdowns
    this._quickStartSection = document.createElement('div');
    this._quickStartSection.className = 'quick-start-section';
    this._quickStartSection.style.display = 'none';

    // Templates dropdown
    this._templatesSection = document.createElement('div');
    this._templatesSection.style.display = 'none';

    const templatesToggle = document.createElement('button');
    templatesToggle.className = 'quick-start-toggle';
    const templatesLabel = document.createElement('span');
    templatesLabel.className = 'quick-start-label';
    templatesLabel.textContent = 'Templates';
    const templatesChevron = document.createElement('span');
    templatesChevron.className = `quick-start-chevron${this._templatesExpanded ? ' expanded' : ''}`;
    templatesChevron.textContent = '\u25BC';
    templatesToggle.appendChild(templatesLabel);
    templatesToggle.appendChild(templatesChevron);
    templatesToggle.addEventListener('click', () => {
      this._templatesExpanded = !this._templatesExpanded;
      templatesChevron.className = `quick-start-chevron${this._templatesExpanded ? ' expanded' : ''}`;
      this._renderTemplateButtons();
    });

    this._templateButtonsContainer = document.createElement('div');
    this._templateButtonsContainer.className = 'template-buttons quick-start-body';

    this._templatesSection.appendChild(templatesToggle);
    this._templatesSection.appendChild(this._templateButtonsContainer);

    // Recent trackings dropdown
    this._recentSection = document.createElement('div');
    this._recentSection.style.display = 'none';

    const recentToggle = document.createElement('button');
    recentToggle.className = 'quick-start-toggle';
    const recentLabel = document.createElement('span');
    recentLabel.className = 'quick-start-label';
    recentLabel.textContent = 'Recent';
    const recentChevron = document.createElement('span');
    recentChevron.className = `quick-start-chevron${this._recentExpanded ? ' expanded' : ''}`;
    recentChevron.textContent = '\u25BC';
    recentToggle.appendChild(recentLabel);
    recentToggle.appendChild(recentChevron);
    recentToggle.addEventListener('click', () => {
      this._recentExpanded = !this._recentExpanded;
      recentChevron.className = `quick-start-chevron${this._recentExpanded ? ' expanded' : ''}`;
      this._renderRecentButtons();
    });

    this._recentButtonsContainer = document.createElement('div');
    this._recentButtonsContainer.className = 'template-buttons quick-start-body';

    this._recentSection.appendChild(recentToggle);
    this._recentSection.appendChild(this._recentButtonsContainer);

    this._quickStartSection.appendChild(this._templatesSection);
    this._quickStartSection.appendChild(this._recentSection);

    // Timer section
    const timerSection = document.createElement('div');
    timerSection.className = 'timer-section';

    this._timerEl = document.createElement('kimai-timer');
    timerSection.appendChild(this._timerEl);

    // Task picker
    this._taskPickerEl = document.createElement('kimai-task-picker');
    this._taskPickerEl.addEventListener('task-selected', this._boundOnTaskSelected);

    // Description section
    const descSection = document.createElement('div');

    const descLabel = document.createElement('div');
    descLabel.className = 'section-label';
    descLabel.textContent = 'Description';

    this._textarea = document.createElement('textarea');
    this._textarea.className = 'description-input';
    this._textarea.rows = 2;
    this._textarea.placeholder = 'What are you working on?';
    this._textarea.value = this._description;
    this._textarea.addEventListener('input', this._boundOnDescriptionInput);

    descSection.appendChild(descLabel);
    descSection.appendChild(this._textarea);

    // Tags section
    const tagsSection = document.createElement('div');

    const tagsLabel = document.createElement('div');
    tagsLabel.className = 'section-label';
    tagsLabel.textContent = 'Tags';

    this._tagInputEl = document.createElement('kimai-tag-input');
    this._tagInputEl.addEventListener('tags-changed', this._boundOnTagsChanged);
    tagsSection.appendChild(tagsLabel);
    tagsSection.appendChild(this._tagInputEl);

    // Assemble body
    this._body.appendChild(this._quickStartSection);
    this._body.appendChild(timerSection);
    this._body.appendChild(this._taskPickerEl);
    this._body.appendChild(descSection);
    this._body.appendChild(tagsSection);

    // Assemble container
    container.appendChild(header);
    container.appendChild(this._body);

    shadow.appendChild(container);

    // Sync timer properties
    this._syncTimerProperties();
  };

  private readonly _syncTimerProperties = () => {
    if (!this._timerEl) return;
    const timer = this._timerEl as unknown as {
      projectId?: number;
      activityId?: number;
      description: string;
      tags: string[];
    };
    timer.projectId = this._projectId ?? undefined;
    timer.activityId = this._activityId ?? undefined;
    timer.description = this._description;
    timer.tags = this._tags;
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
    // Show/hide templates section
    if (this._templates.length === 0) {
      this._templatesSection.style.display = 'none';
      this._updateQuickStartVisibility();
      return;
    }
    this._templatesSection.style.display = '';
    this._updateQuickStartVisibility();

    // Clear and rebuild buttons
    while (this._templateButtonsContainer.firstChild) {
      this._templateButtonsContainer.removeChild(this._templateButtonsContainer.firstChild);
    }

    if (!this._templatesExpanded) {
      this._templateButtonsContainer.classList.add('collapsed');
      return;
    }
    this._templateButtonsContainer.classList.remove('collapsed');

    for (const template of this._templates) {
      const btn = document.createElement('button');
      btn.className = 'template-btn';
      btn.title = `Start: ${template.projectName} / ${template.activityName}`;
      btn.disabled = this._hasActiveTimer;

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
      btn.addEventListener('click', () => void this._startFromTemplate(template.id, btn));
      this._templateButtonsContainer.appendChild(btn);

      // Show error below the button if there is one
      const errMsg = this._templateErrors.get(template.id);
      if (errMsg) {
        const err = document.createElement('div');
        err.className = 'template-btn-error';
        err.textContent = errMsg;
        this._templateButtonsContainer.appendChild(err);
      }
    }
  };

  private readonly _startFromTemplate = async (id: string, btn: HTMLButtonElement) => {
    btn.disabled = true;
    // Clear any previous error for this template
    this._templateErrors.delete(id);
    this._renderTemplateButtons();

    const result = await sendMessage({ type: 'StartTimerFromTemplate', id });

    if (result.error) {
      this._templateErrors.set(id, result.error);
      this._renderTemplateButtons();
    }
    // On success the activeTimesheet watcher will fire and disable all template buttons
  };

  // ---------------------------------------------------------------------------
  // Recent trackings
  // ---------------------------------------------------------------------------

  private readonly _loadRecentTrackings = async () => {
    const result = await sendMessage({ type: 'GetRecentTrackings' });
    if (result.data) {
      this._recentTrackings = result.data;
      this._renderRecentButtons();
    }
  };

  private readonly _renderRecentButtons = () => {
    if (this._recentTrackings.length === 0) {
      this._recentSection.style.display = 'none';
      this._updateQuickStartVisibility();
      return;
    }
    this._recentSection.style.display = '';
    this._updateQuickStartVisibility();

    // Clear and rebuild buttons
    while (this._recentButtonsContainer.firstChild) {
      this._recentButtonsContainer.removeChild(this._recentButtonsContainer.firstChild);
    }

    if (!this._recentExpanded) {
      this._recentButtonsContainer.classList.add('collapsed');
      return;
    }
    this._recentButtonsContainer.classList.remove('collapsed');

    this._recentTrackings.forEach((tracking, index) => {
      const btn = document.createElement('button');
      btn.className = 'template-btn';
      btn.title = `Start: ${tracking.projectName} / ${tracking.activityName}${tracking.description ? ` — ${tracking.description}` : ''}`;
      btn.disabled = this._hasActiveTimer;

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
      btn.addEventListener('click', () => void this._startFromRecent(index, btn));
      this._recentButtonsContainer.appendChild(btn);

      const errMsg = this._recentErrors.get(index);
      if (errMsg) {
        const err = document.createElement('div');
        err.className = 'template-btn-error';
        err.textContent = errMsg;
        this._recentButtonsContainer.appendChild(err);
      }
    });
  };

  private readonly _startFromRecent = async (index: number, btn: HTMLButtonElement) => {
    btn.disabled = true;
    this._recentErrors.delete(index);
    this._renderRecentButtons();

    const result = await sendMessage({ type: 'StartTimerFromRecent', index });

    if (result.error) {
      this._recentErrors.set(index, result.error);
      this._renderRecentButtons();
    }
  };

  private readonly _updateQuickStartVisibility = () => {
    const hasTemplates = this._templates.length > 0;
    const hasRecent = this._recentTrackings.length > 0;
    this._quickStartSection.style.display = hasTemplates || hasRecent ? '' : 'none';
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
