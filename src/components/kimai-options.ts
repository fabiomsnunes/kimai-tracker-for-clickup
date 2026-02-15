/**
 * Options/settings page component — configure Kimai URL and API token.
 */

import { LitElement, html, css } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import { sendMessage } from '~/lib/messages';
import { kimaiBaseUrl, kimaiApiToken, debugMode } from '~/lib/storage';

@customElement('kimai-options')
export class KimaiOptions extends LitElement {
  static styles = css`
    :host {
      display: block;
      max-width: 520px;
      width: 100%;
    }

    .card {
      background: white;
      border-radius: 12px;
      box-shadow:
        0 1px 3px rgba(0, 0, 0, 0.08),
        0 4px 16px rgba(0, 0, 0, 0.04);
      overflow: hidden;
    }

    .card-header {
      background: #1e293b;
      color: white;
      padding: 16px 20px;
    }

    .card-title {
      font-size: 18px;
      font-weight: 600;
    }

    .card-subtitle {
      font-size: 12px;
      color: #94a3b8;
      margin-top: 4px;
    }

    .card-body {
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    label {
      font-size: 13px;
      font-weight: 500;
      color: #334155;
    }

    .hint {
      font-size: 11px;
      color: #94a3b8;
    }

    input {
      padding: 8px 12px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      font-size: 14px;
      font-family: inherit;
    }

    input:focus {
      outline: none;
      border-color: #3b82f6;
      box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.2);
    }

    .actions {
      display: flex;
      gap: 10px;
      padding-top: 8px;
    }

    button {
      padding: 8px 18px;
      border: none;
      border-radius: 6px;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      transition: background-color 0.15s ease;
    }

    .btn-primary {
      background: #3b82f6;
      color: white;
    }

    .btn-primary:hover {
      background: #2563eb;
    }

    .btn-primary:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .btn-secondary {
      background: #e2e8f0;
      color: #334155;
    }

    .btn-secondary:hover {
      background: #cbd5e1;
    }

    .btn-secondary:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .status {
      padding: 10px 14px;
      border-radius: 6px;
      font-size: 13px;
    }

    .status.success {
      background: #f0fdf4;
      color: #16a34a;
      border: 1px solid #bbf7d0;
    }

    .status.error {
      background: #fef2f2;
      color: #dc2626;
      border: 1px solid #fecaca;
    }

    .status.info {
      background: #f0f9ff;
      color: #2563eb;
      border: 1px solid #bfdbfe;
    }

    .debug-toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 0;
      border-top: 1px solid #e2e8f0;
    }

    .debug-toggle-label {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .debug-toggle-label span {
      font-size: 13px;
      font-weight: 500;
      color: #334155;
    }

    .debug-toggle-label .hint {
      font-size: 11px;
      color: #94a3b8;
    }

    .toggle-switch {
      position: relative;
      width: 40px;
      height: 22px;
      flex-shrink: 0;
    }

    .toggle-switch input {
      opacity: 0;
      width: 0;
      height: 0;
    }

    .toggle-slider {
      position: absolute;
      cursor: pointer;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background-color: #cbd5e1;
      border-radius: 11px;
      transition: 0.2s;
    }

    .toggle-slider::before {
      position: absolute;
      content: '';
      height: 18px;
      width: 18px;
      left: 2px;
      bottom: 2px;
      background-color: white;
      border-radius: 50%;
      transition: 0.2s;
    }

    .toggle-switch input:checked + .toggle-slider {
      background-color: #f59e0b;
    }

    .toggle-switch input:checked + .toggle-slider::before {
      transform: translateX(18px);
    }
  `;

  @state() private _baseUrl = '';
  @state() private _apiToken = '';
  @state() private _saving = false;
  @state() private _testing = false;
  @state() private _statusMessage = '';
  @state() private _statusType: 'success' | 'error' | 'info' = 'info';
  @state() private _debugMode = false;

  override async connectedCallback() {
    super.connectedCallback();
    this._baseUrl = (await kimaiBaseUrl.getValue()) ?? '';
    this._apiToken = (await kimaiApiToken.getValue()) ?? '';
    this._debugMode = (await debugMode.getValue()) ?? false;

    debugMode.watch((value) => {
      this._debugMode = value;
    });
  }

  private _onBaseUrlInput(e: Event) {
    const input = e.target as HTMLInputElement;
    this._baseUrl = input.value;
  }

  private _onApiTokenInput(e: Event) {
    const input = e.target as HTMLInputElement;
    this._apiToken = input.value;
  }

  private async _save() {
    this._saving = true;
    this._statusMessage = '';

    try {
      await kimaiBaseUrl.setValue(this._baseUrl.replace(/\/+$/, ''));
      await kimaiApiToken.setValue(this._apiToken);

      this._statusType = 'success';
      this._statusMessage = 'Settings saved successfully.';
    } catch (err: unknown) {
      this._statusType = 'error';
      this._statusMessage = err instanceof Error ? err.message : 'Failed to save settings.';
    }

    this._saving = false;
  }

  private async _toggleDebugMode() {
    const newValue = !this._debugMode;
    this._debugMode = newValue;
    await sendMessage({ type: 'SetDebugMode', enabled: newValue });
    this.dispatchEvent(
      new CustomEvent('debug-mode-changed', {
        bubbles: true,
        composed: true,
        detail: { enabled: newValue },
      }),
    );
  }

  private async _testConnection() {
    if (!this._baseUrl || !this._apiToken) {
      this._statusType = 'error';
      this._statusMessage = 'Please enter both URL and API token first.';
      return;
    }

    // Save first so the background script has the latest values
    await this._save();

    this._testing = true;
    this._statusType = 'info';
    this._statusMessage = 'Testing connection...';

    const result = await sendMessage({ type: 'TestConnection' });

    this._testing = false;

    if (result.error) {
      this._statusType = 'error';
      this._statusMessage = `Connection failed: ${result.error}`;
    } else {
      this._statusType = 'success';
      this._statusMessage = 'Connection successful! Kimai is reachable.';
    }
  }

  render() {
    return html`
      <div class="card">
        <div class="card-header">
          <div class="card-title">Kimai Settings</div>
          <div class="card-subtitle">Configure your Kimai instance connection</div>
        </div>

        <div class="card-body">
          <div class="field">
            <label for="base-url">Kimai URL</label>
            <input
              id="base-url"
              type="url"
              placeholder="https://kimai.example.com"
              .value=${this._baseUrl}
              @input=${this._onBaseUrlInput}
            />
            <span class="hint">The base URL of your Kimai installation (without /api)</span>
          </div>

          <div class="field">
            <label for="api-token">API Token</label>
            <input
              id="api-token"
              type="password"
              placeholder="Your Kimai API token"
              .value=${this._apiToken}
              @input=${this._onApiTokenInput}
            />
            <span class="hint"> Generate a token in Kimai under My Profile > API Access </span>
          </div>

          <div class="actions">
            <button class="btn-primary" ?disabled=${this._saving} @click=${this._save}>
              ${this._saving ? 'Saving...' : 'Save'}
            </button>
            <button
              class="btn-secondary"
              ?disabled=${this._testing || this._saving}
              @click=${this._testConnection}
            >
              ${this._testing ? 'Testing...' : 'Test Connection'}
            </button>
          </div>

          ${this._statusMessage
            ? html`<div class="status ${this._statusType}">${this._statusMessage}</div>`
            : null}

          <div class="debug-toggle">
            <div class="debug-toggle-label">
              <span>Debug Mode</span>
              <span class="hint"> Enable to edit and test profile CSS selectors locally </span>
            </div>
            <label class="toggle-switch">
              <input type="checkbox" .checked=${this._debugMode} @change=${this._toggleDebugMode} />
              <span class="toggle-slider"></span>
            </label>
          </div>
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'kimai-options': KimaiOptions;
  }
}
