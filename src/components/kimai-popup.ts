/**
 * Popup component — quick actions and timer display in the extension popup.
 *
 * Vanilla HTMLElement implementation (no Lit dependency).
 */

import { sendMessage } from '~/lib/messages';
import { activeTimesheet, kimaiBaseUrl, recentTrackings, timerTemplates } from '~/lib/storage';

import type { RecentTracking, TimesheetEntry, TimerTemplate } from '~/lib/api/types';
import type { TaskSelection } from './kimai-task-picker';

import './kimai-timer';
import './kimai-task-picker';
import './kimai-tag-input';

const POPUP_STYLES = `
  :host {
    display: block;
  }

  .header {
    background: #1e293b;
    color: white;
    padding: 12px 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .header-title {
    font-size: 15px;
    font-weight: 600;
  }

  .header-link {
    color: #94a3b8;
    text-decoration: none;
    font-size: 12px;
    cursor: pointer;
  }

  .header-link:hover {
    color: white;
  }

  .body {
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .timer-section {
    padding-bottom: 12px;
    border-bottom: 1px solid #e2e8f0;
  }

  .not-configured {
    padding: 24px 16px;
    text-align: center;
    color: #64748b;
    font-size: 13px;
  }

  .not-configured a {
    color: #3b82f6;
    text-decoration: none;
    font-weight: 500;
    cursor: pointer;
  }

  .not-configured a:hover {
    text-decoration: underline;
  }

  .status {
    font-size: 12px;
    color: #94a3b8;
    text-align: center;
    padding-top: 8px;
  }

  .status.connected {
    color: #22c55e;
  }

  .status.error {
    color: #ef4444;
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

  .settings-link {
    display: block;
    text-align: center;
    padding: 8px;
    color: #64748b;
    text-decoration: none;
    font-size: 12px;
    border-top: 1px solid #e2e8f0;
    cursor: pointer;
  }

  .settings-link:hover {
    color: #3b82f6;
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
    transition: background-color 0.15s ease, border-color 0.15s ease;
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
    max-width: 90px;
  }

  .template-btn-error {
    font-size: 11px;
    color: #ef4444;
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
`;

export class KimaiPopup extends HTMLElement {
  private _configured = false;
  private _connectionStatus: 'checking' | 'connected' | 'error' = 'checking';
  private _activeEntry: TimesheetEntry | null = null;
  private _projectId: number | null = null;
  private _activityId: number | null = null;
  private _description = '';
  private _tags: string[] = [];
  private _templates: TimerTemplate[] = [];
  private _recentTrackings: RecentTracking[] = [];
  private _hasActiveTimer = false;
  private _templateErrors: Map<string, string> = new Map();
  private _recentErrors: Map<number, string> = new Map();
  private _templatesExpanded = true;
  private _recentExpanded = true;

  private _unwatchStorage: (() => void) | null = null;
  private _unwatchTemplates: (() => void) | null = null;
  private _unwatchActiveTimerForTemplates: (() => void) | null = null;
  private _unwatchRecentTrackings: (() => void) | null = null;

  // DOM references (only available when configured)
  private _contentRoot!: HTMLElement;
  private _timerEl: HTMLElement | null = null;
  private _taskPickerEl: HTMLElement | null = null;
  private _textarea: HTMLTextAreaElement | null = null;
  private _tagInputEl: HTMLElement | null = null;
  private _statusEl: HTMLDivElement | null = null;
  private _templateButtonsContainer: HTMLDivElement | null = null;
  private _templatesSection: HTMLDivElement | null = null;
  private _recentSection: HTMLDivElement | null = null;
  private _recentButtonsContainer: HTMLDivElement | null = null;
  private _quickStartSection: HTMLDivElement | null = null;

  // Bound handlers
  private _boundOnTaskSelected = this._onTaskSelected.bind(this);
  private _boundOnDescriptionInput = this._onDescriptionInput.bind(this);
  private _boundOnTagsChanged = this._onTagsChanged.bind(this);
  private _boundOpenOptions = this._openOptions.bind(this);

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }

  async connectedCallback(): Promise<void> {
    const shadow = this.shadowRoot!;

    // Styles
    const style = document.createElement('style');
    style.textContent = POPUP_STYLES;
    shadow.appendChild(style);

    // Content root — will be rebuilt on state changes
    this._contentRoot = document.createElement('div');
    shadow.appendChild(this._contentRoot);

    // Check configuration
    const baseUrl = await kimaiBaseUrl.getValue();
    this._configured = !!baseUrl;

    if (this._configured) {
      this._checkConnection();
    }

    this._unwatchStorage = activeTimesheet.watch((entry) => {
      this._activeEntry = entry;
    });

    const current = await activeTimesheet.getValue();
    this._activeEntry = current;

    // Load templates and watch for changes
    const templates = await timerTemplates.getValue();
    this._templates = templates;
    this._hasActiveTimer = current !== null;

    this._unwatchTemplates = timerTemplates.watch((tpls) => {
      this._templates = tpls;
      this._renderTemplateButtons();
    });
    this._unwatchActiveTimerForTemplates = activeTimesheet.watch((entry) => {
      this._hasActiveTimer = entry !== null;
      this._renderTemplateButtons();
      this._renderRecentButtons();
    });

    // Load recent trackings via message (returns filtered list)
    void this._loadRecentTrackings();
    this._unwatchRecentTrackings = recentTrackings.watch(() => {
      void this._loadRecentTrackings();
    });

    // Build initial DOM
    this._render();
  }

  disconnectedCallback(): void {
    if (this._unwatchStorage) {
      this._unwatchStorage();
      this._unwatchStorage = null;
    }
    if (this._unwatchTemplates) {
      this._unwatchTemplates();
      this._unwatchTemplates = null;
    }
    if (this._unwatchActiveTimerForTemplates) {
      this._unwatchActiveTimerForTemplates();
      this._unwatchActiveTimerForTemplates = null;
    }
    if (this._unwatchRecentTrackings) {
      this._unwatchRecentTrackings();
      this._unwatchRecentTrackings = null;
    }
    this._removeListeners();
  }

  private _removeListeners(): void {
    if (this._taskPickerEl) {
      this._taskPickerEl.removeEventListener(
        'task-selected',
        this._boundOnTaskSelected as EventListener,
      );
    }
    if (this._textarea) {
      this._textarea.removeEventListener('input', this._boundOnDescriptionInput);
    }
    if (this._tagInputEl) {
      this._tagInputEl.removeEventListener(
        'tags-changed',
        this._boundOnTagsChanged as EventListener,
      );
    }
  }

  private async _checkConnection(): Promise<void> {
    this._connectionStatus = 'checking';
    this._updateStatus();
    const result = await sendMessage({ type: 'TestConnection' });
    this._connectionStatus = result.error ? 'error' : 'connected';
    this._updateStatus();
  }

  private _onTaskSelected(e: CustomEvent<TaskSelection>): void {
    this._projectId = e.detail.projectId;
    this._activityId = e.detail.activityId;
    this._syncTimerProperties();
  }

  private _onDescriptionInput(e: Event): void {
    const textarea = e.target as HTMLTextAreaElement;
    this._description = textarea.value;
    this._syncTimerProperties();
  }

  private _onTagsChanged(e: CustomEvent<string[]>): void {
    this._tags = e.detail;
    this._syncTimerProperties();
  }

  private _openOptions(): void {
    browser.runtime.openOptionsPage();
  }

  private _syncTimerProperties(): void {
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
  }

  private _updateStatus(): void {
    if (!this._statusEl) return;
    this._statusEl.className = 'status';
    if (this._connectionStatus !== 'checking') {
      this._statusEl.classList.add(this._connectionStatus);
    }
    switch (this._connectionStatus) {
      case 'checking':
        this._statusEl.textContent = 'Checking connection...';
        break;
      case 'connected':
        this._statusEl.textContent = 'Connected';
        break;
      case 'error':
        this._statusEl.textContent = 'Connection failed';
        break;
    }
  }

  private _render(): void {
    // Clean up existing listeners before rebuilding
    this._removeListeners();

    // Clear content root
    this._contentRoot.textContent = '';

    if (!this._configured) {
      this._renderNotConfigured();
    } else {
      this._renderConfigured();
    }
  }

  private _renderNotConfigured(): void {
    // Header (no settings link)
    const header = document.createElement('div');
    header.className = 'header';

    const headerTitle = document.createElement('span');
    headerTitle.className = 'header-title';
    headerTitle.textContent = 'Kimai';
    header.appendChild(headerTitle);

    // Not configured message
    const notConfigured = document.createElement('div');
    notConfigured.className = 'not-configured';

    const p1 = document.createElement('p');
    p1.textContent = 'Not configured yet.';

    const p2 = document.createElement('p');
    const link = document.createElement('a');
    link.href = '#';
    link.textContent = 'Open Settings';
    link.addEventListener('click', this._boundOpenOptions);
    p2.appendChild(link);
    p2.appendChild(document.createTextNode(' to set your Kimai URL and API token.'));

    notConfigured.appendChild(p1);
    notConfigured.appendChild(p2);

    this._contentRoot.appendChild(header);
    this._contentRoot.appendChild(notConfigured);
  }

  private _renderConfigured(): void {
    // Header with settings link
    const header = document.createElement('div');
    header.className = 'header';

    const headerTitle = document.createElement('span');
    headerTitle.className = 'header-title';
    headerTitle.textContent = 'Kimai';

    const settingsLink = document.createElement('a');
    settingsLink.className = 'header-link';
    settingsLink.href = '#';
    settingsLink.textContent = 'Settings';
    settingsLink.addEventListener('click', this._boundOpenOptions);

    header.appendChild(headerTitle);
    header.appendChild(settingsLink);

    // Body
    const body = document.createElement('div');
    body.className = 'body';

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
    this._taskPickerEl.addEventListener(
      'task-selected',
      this._boundOnTaskSelected as EventListener,
    );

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
    this._tagInputEl.addEventListener('tags-changed', this._boundOnTagsChanged as EventListener);
    tagsSection.appendChild(tagsLabel);
    tagsSection.appendChild(this._tagInputEl);

    // Status
    this._statusEl = document.createElement('div');
    this._statusEl.className = 'status';
    this._updateStatus();

    // Assemble body
    body.appendChild(this._quickStartSection);
    body.appendChild(timerSection);
    body.appendChild(this._taskPickerEl);
    body.appendChild(descSection);
    body.appendChild(tagsSection);
    body.appendChild(this._statusEl);

    this._contentRoot.appendChild(header);
    this._contentRoot.appendChild(body);

    // Sync timer properties with current state
    this._syncTimerProperties();

    // Render template and recent buttons with current state
    this._renderTemplateButtons();
    this._renderRecentButtons();
  }

  private _renderTemplateButtons(): void {
    if (!this._templatesSection || !this._templateButtonsContainer) return;

    if (this._templates.length === 0) {
      this._templatesSection.style.display = 'none';
      this._updateQuickStartVisibility();
      return;
    }
    this._templatesSection.style.display = '';
    this._updateQuickStartVisibility();

    // Rebuild buttons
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

      const errMsg = this._templateErrors.get(template.id);
      if (errMsg) {
        const err = document.createElement('div');
        err.className = 'template-btn-error';
        err.textContent = errMsg;
        this._templateButtonsContainer.appendChild(err);
      }
    }
  }

  private async _startFromTemplate(id: string, btn: HTMLButtonElement): Promise<void> {
    btn.disabled = true;
    this._templateErrors.delete(id);
    this._renderTemplateButtons();

    const result = await sendMessage({ type: 'StartTimerFromTemplate', id });

    if (result.error) {
      this._templateErrors.set(id, result.error);
      this._renderTemplateButtons();
    }
  }

  // ---------------------------------------------------------------------------
  // Recent trackings
  // ---------------------------------------------------------------------------

  private async _loadRecentTrackings(): Promise<void> {
    const result = await sendMessage({ type: 'GetRecentTrackings' });
    if (result.data) {
      this._recentTrackings = result.data;
      this._renderRecentButtons();
    }
  }

  private _renderRecentButtons(): void {
    if (!this._recentSection || !this._recentButtonsContainer) return;

    if (this._recentTrackings.length === 0) {
      this._recentSection.style.display = 'none';
      this._updateQuickStartVisibility();
      return;
    }
    this._recentSection.style.display = '';
    this._updateQuickStartVisibility();

    // Rebuild buttons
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
      this._recentButtonsContainer!.appendChild(btn);

      const errMsg = this._recentErrors.get(index);
      if (errMsg) {
        const err = document.createElement('div');
        err.className = 'template-btn-error';
        err.textContent = errMsg;
        this._recentButtonsContainer!.appendChild(err);
      }
    });
  }

  private async _startFromRecent(index: number, btn: HTMLButtonElement): Promise<void> {
    btn.disabled = true;
    this._recentErrors.delete(index);
    this._renderRecentButtons();

    const result = await sendMessage({ type: 'StartTimerFromRecent', index });

    if (result.error) {
      this._recentErrors.set(index, result.error);
      this._renderRecentButtons();
    }
  }

  private _updateQuickStartVisibility(): void {
    if (!this._quickStartSection) return;
    const hasTemplates = this._templates.length > 0;
    const hasRecent = this._recentTrackings.length > 0;
    this._quickStartSection.style.display = hasTemplates || hasRecent ? '' : 'none';
  }
}

if (
  typeof customElements !== 'undefined' &&
  customElements !== null &&
  !customElements.get('kimai-popup')
) {
  customElements.define('kimai-popup', KimaiPopup);
}

declare global {
  interface HTMLElementTagNameMap {
    'kimai-popup': KimaiPopup;
  }
}
