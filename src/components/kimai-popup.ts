/**
 * Popup component — quick actions and timer display in the extension popup.
 *
 * Vanilla HTMLElement implementation (no Lit dependency).
 */

import { sendMessage } from '~/lib/messages';
import { activeTimesheet, kimaiBaseUrl, lastUsedTags } from '~/lib/storage';

import type { TimesheetEntry } from '~/lib/api/types';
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
`;

export class KimaiPopup extends HTMLElement {
  private _configured = false;
  private _connectionStatus: 'checking' | 'connected' | 'error' = 'checking';
  private _activeEntry: TimesheetEntry | null = null;
  private _projectId: number | null = null;
  private _activityId: number | null = null;
  private _description = '';
  private _tags: string[] = [];

  private _unwatchStorage: (() => void) | null = null;

  // DOM references (only available when configured)
  private _contentRoot!: HTMLElement;
  private _timerEl: HTMLElement | null = null;
  private _taskPickerEl: HTMLElement | null = null;
  private _textarea: HTMLTextAreaElement | null = null;
  private _tagInputEl: HTMLElement | null = null;
  private _statusEl: HTMLDivElement | null = null;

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

    // Load last-used tags to pre-populate the tag input
    this._tags = await lastUsedTags.getValue();

    // Build initial DOM
    this._render();
    // Pre-populate tag input with last-used tags
    this._restoreTagInput();
  }

  disconnectedCallback(): void {
    if (this._unwatchStorage) {
      this._unwatchStorage();
      this._unwatchStorage = null;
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

  private _restoreTagInput(): void {
    if (!this._tagInputEl) return;
    const tagInput = this._tagInputEl as unknown as { value: string[] };
    tagInput.value = [...this._tags];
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
    body.appendChild(timerSection);
    body.appendChild(this._taskPickerEl);
    body.appendChild(descSection);
    body.appendChild(tagsSection);
    body.appendChild(this._statusEl);

    this._contentRoot.appendChild(header);
    this._contentRoot.appendChild(body);

    // Sync timer properties with current state
    this._syncTimerProperties();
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
