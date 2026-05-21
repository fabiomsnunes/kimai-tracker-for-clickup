/**
 * Popup component — quick actions and timer display in the extension popup.
 *
 * Vanilla HTMLElement implementation (no Lit dependency).
 */

import { sendMessage } from '~/lib/messages';
import {
  activeTimesheet,
  kimaiBaseUrl,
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

import type { TimesheetEntry } from '~/lib/api/types';
import type { QuickStartElements, QuickStartState, QuickStartWatchers } from './shared-quick-start';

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

  ${SHARED_STYLES}
`;

export class KimaiPopup extends HTMLElement {
  private _configured = false;
  private _connectionStatus: 'checking' | 'connected' | 'error' = 'checking';
  private _activeEntry: TimesheetEntry | null = null;
  private _projectId: number | null = null;
  private _activityId: number | null = null;
  private _description = '';
  private _tags: string[] = [];
  private _qs: QuickStartState = createQuickStartState();
  private _qsEls: QuickStartElements | null = null;
  private _qsWatchers: QuickStartWatchers = {
    unwatchTemplates: null,
    unwatchActiveTimesheet: null,
    unwatchRecentTrackings: null,
  };

  private _unwatchStorage: (() => void) | null = null;

  // DOM references (only available when configured)
  private _contentRoot!: HTMLElement;
  private _timerEl: HTMLElement | null = null;
  private _taskPickerEl: HTMLElement | null = null;
  private _textarea: HTMLTextAreaElement | null = null;
  private _tagInputEl: HTMLElement | null = null;
  private _statusEl: HTMLDivElement | null = null;

  // Bound handlers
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

  private _boundOpenOptions = this._openOptions.bind(this);

  private readonly _boundStartFromTemplate = (id: string, btn: HTMLButtonElement) => {
    void startFromTemplate(id, btn, this._qs, this._qsEls!, this._boundStartFromTemplate);
  };

  private readonly _boundStartFromRecent = (index: number, btn: HTMLButtonElement) => {
    void startFromRecent(index, btn, this._qs, this._qsEls!, this._boundStartFromRecent);
  };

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

    // Load templates and restore expand states
    const templates = await timerTemplates.getValue();
    this._qs.templates = templates;
    this._qs.hasActiveTimer = current !== null;
    this._qs.templatesExpanded = await templatesExpandedStorage.getValue();
    this._qs.recentExpanded = await recentExpandedStorage.getValue();

    // Build initial DOM
    this._render();

    // Set up watchers after DOM is built (needs _qsEls)
    if (this._qsEls) {
      // Load recent trackings via message (returns filtered list)
      void loadRecentTrackings(this._qs, this._qsEls, this._boundStartFromRecent);

      this._qsWatchers = setupQuickStartWatchers(
        this._qs,
        this._qsEls,
        this._boundStartFromTemplate,
        this._boundStartFromRecent,
      );
    }
  }

  disconnectedCallback(): void {
    if (this._unwatchStorage) {
      this._unwatchStorage();
      this._unwatchStorage = null;
    }
    teardownQuickStartWatchers(this._qsWatchers);
    this._removeListeners();
  }

  private _removeListeners(): void {
    if (this._taskPickerEl) {
      this._taskPickerEl.removeEventListener('task-selected', this._boundOnTaskSelected);
    }
    if (this._textarea) {
      this._textarea.removeEventListener('input', this._boundOnDescriptionInput);
    }
    if (this._tagInputEl) {
      this._tagInputEl.removeEventListener('tags-changed', this._boundOnTagsChanged);
    }
  }

  private async _checkConnection(): Promise<void> {
    this._connectionStatus = 'checking';
    this._updateStatus();
    const result = await sendMessage({ type: 'TestConnection' });
    this._connectionStatus = result.error ? 'error' : 'connected';
    this._updateStatus();
  }

  private _syncTimerProperties(): void {
    syncTimerProperties(
      this._timerEl,
      this._projectId,
      this._activityId,
      this._description,
      this._tags,
    );
  }

  private _openOptions(): void {
    browser.runtime.openOptionsPage();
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

    // Quick Start section
    this._qsEls = buildQuickStartSection(
      this._qs,
      () => renderTemplateButtons(this._qs, this._qsEls!, this._boundStartFromTemplate),
      () => renderRecentButtons(this._qs, this._qsEls!, this._boundStartFromRecent),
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

    // Status
    this._statusEl = document.createElement('div');
    this._statusEl.className = 'status';
    this._updateStatus();

    // Assemble body
    body.appendChild(this._qsEls.quickStartSection);
    body.appendChild(form.timerSection);
    body.appendChild(this._taskPickerEl);
    body.appendChild(form.descSection);
    body.appendChild(form.tagsSection);
    body.appendChild(this._statusEl);

    this._contentRoot.appendChild(header);
    this._contentRoot.appendChild(body);

    // Sync timer properties with current state
    this._syncTimerProperties();

    // Render template and recent buttons with current state
    renderTemplateButtons(this._qs, this._qsEls, this._boundStartFromTemplate);
    renderRecentButtons(this._qs, this._qsEls, this._boundStartFromRecent);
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
