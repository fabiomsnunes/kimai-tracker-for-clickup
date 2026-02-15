/**
 * Popup component — quick actions and timer display in the extension popup.
 */

import { LitElement, html, css } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import { sendMessage } from '~/lib/messages';
import { activeTimesheet, kimaiBaseUrl } from '~/lib/storage';

import type { TimesheetEntry } from '~/lib/api/types';
import type { TaskSelection } from './kimai-task-picker';

import './kimai-timer';
import './kimai-task-picker';
import './kimai-tag-input';

@customElement('kimai-popup')
export class KimaiPopup extends LitElement {
  static styles = css`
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
    }

    .settings-link:hover {
      color: #3b82f6;
    }
  `;

  @state() private _configured = false;
  @state() private _connectionStatus: 'checking' | 'connected' | 'error' = 'checking';
  @state() private _activeEntry: TimesheetEntry | null = null;
  @state() private _projectId: number | null = null;
  @state() private _activityId: number | null = null;
  @state() private _description = '';

  private _unwatchStorage: (() => void) | null = null;

  override async connectedCallback() {
    super.connectedCallback();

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
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    if (this._unwatchStorage) {
      this._unwatchStorage();
    }
  }

  private async _checkConnection() {
    this._connectionStatus = 'checking';
    const result = await sendMessage({ type: 'TestConnection' });
    this._connectionStatus = result.error ? 'error' : 'connected';
  }

  private _onTaskSelected(e: CustomEvent<TaskSelection>) {
    this._projectId = e.detail.projectId;
    this._activityId = e.detail.activityId;
  }

  private _onDescriptionInput(e: Event) {
    const textarea = e.target as HTMLTextAreaElement;
    this._description = textarea.value;
  }

  private _openOptions() {
    browser.runtime.openOptionsPage();
  }

  render() {
    if (!this._configured) {
      return html`
        <div class="header">
          <span class="header-title">Kimai</span>
        </div>
        <div class="not-configured">
          <p>Not configured yet.</p>
          <p>
            <a href="#" @click=${this._openOptions}>Open Settings</a> to set your Kimai URL and API
            token.
          </p>
        </div>
      `;
    }

    return html`
      <div class="header">
        <span class="header-title">Kimai</span>
        <a class="header-link" href="#" @click=${this._openOptions}>Settings</a>
      </div>

      <div class="body">
        <div class="timer-section">
          <kimai-timer
            .projectId=${this._projectId ?? undefined}
            .activityId=${this._activityId ?? undefined}
            .description=${this._description}
          ></kimai-timer>
        </div>

        <kimai-task-picker @task-selected=${this._onTaskSelected}></kimai-task-picker>

        <div>
          <div class="section-label">Description</div>
          <textarea
            class="description-input"
            rows="2"
            placeholder="What are you working on?"
            .value=${this._description}
            @input=${this._onDescriptionInput}
          ></textarea>
        </div>

        <div>
          <div class="section-label">Tags</div>
          <kimai-tag-input></kimai-tag-input>
        </div>

        <div class="status ${this._connectionStatus}">
          ${this._connectionStatus === 'checking'
            ? 'Checking connection...'
            : this._connectionStatus === 'connected'
              ? 'Connected'
              : 'Connection failed'}
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'kimai-popup': KimaiPopup;
  }
}
