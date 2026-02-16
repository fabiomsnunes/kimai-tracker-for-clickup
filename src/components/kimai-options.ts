/**
 * Options/settings page component — configure Kimai URL and API token.
 */

import { sendMessage } from '~/lib/messages';
import { kimaiBaseUrl, kimaiApiToken, debugMode } from '~/lib/storage';

export class KimaiOptions extends HTMLElement {
  private _baseUrl = '';
  private _apiToken = '';
  private _saving = false;
  private _testing = false;
  private _statusMessage = '';
  private _statusType: 'success' | 'error' | 'info' = 'info';
  private _debugMode = false;

  // DOM references
  private _shadow: ShadowRoot;
  private _baseUrlInput!: HTMLInputElement;
  private _apiTokenInput!: HTMLInputElement;
  private _saveBtn!: HTMLButtonElement;
  private _testBtn!: HTMLButtonElement;
  private _statusEl!: HTMLDivElement;
  private _debugCheckbox!: HTMLInputElement;

  constructor() {
    super();
    this._shadow = this.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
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

      .status.hidden {
        display: none;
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
    this._shadow.appendChild(style);

    // Build DOM structure
    const card = document.createElement('div');
    card.className = 'card';

    // Card header
    const cardHeader = document.createElement('div');
    cardHeader.className = 'card-header';
    const cardTitle = document.createElement('div');
    cardTitle.className = 'card-title';
    cardTitle.textContent = 'Kimai Settings';
    const cardSubtitle = document.createElement('div');
    cardSubtitle.className = 'card-subtitle';
    cardSubtitle.textContent = 'Configure your Kimai instance connection';
    cardHeader.appendChild(cardTitle);
    cardHeader.appendChild(cardSubtitle);
    card.appendChild(cardHeader);

    // Card body
    const cardBody = document.createElement('div');
    cardBody.className = 'card-body';

    // Base URL field
    const urlField = document.createElement('div');
    urlField.className = 'field';
    const urlLabel = document.createElement('label');
    urlLabel.setAttribute('for', 'base-url');
    urlLabel.textContent = 'Kimai URL';
    this._baseUrlInput = document.createElement('input');
    this._baseUrlInput.id = 'base-url';
    this._baseUrlInput.type = 'url';
    this._baseUrlInput.placeholder = 'https://kimai.example.com';
    this._baseUrlInput.addEventListener('input', this._onBaseUrlInput.bind(this));
    const urlHint = document.createElement('span');
    urlHint.className = 'hint';
    urlHint.textContent = 'The base URL of your Kimai installation (without /api)';
    urlField.appendChild(urlLabel);
    urlField.appendChild(this._baseUrlInput);
    urlField.appendChild(urlHint);
    cardBody.appendChild(urlField);

    // API Token field
    const tokenField = document.createElement('div');
    tokenField.className = 'field';
    const tokenLabel = document.createElement('label');
    tokenLabel.setAttribute('for', 'api-token');
    tokenLabel.textContent = 'API Token';
    this._apiTokenInput = document.createElement('input');
    this._apiTokenInput.id = 'api-token';
    this._apiTokenInput.type = 'password';
    this._apiTokenInput.placeholder = 'Your Kimai API token';
    this._apiTokenInput.addEventListener('input', this._onApiTokenInput.bind(this));
    const tokenHint = document.createElement('span');
    tokenHint.className = 'hint';
    tokenHint.textContent = 'Generate a token in Kimai under My Profile > API Access';
    tokenField.appendChild(tokenLabel);
    tokenField.appendChild(this._apiTokenInput);
    tokenField.appendChild(tokenHint);
    cardBody.appendChild(tokenField);

    // Actions
    const actions = document.createElement('div');
    actions.className = 'actions';
    this._saveBtn = document.createElement('button');
    this._saveBtn.className = 'btn-primary';
    this._saveBtn.textContent = 'Save';
    this._saveBtn.addEventListener('click', () => void this._save());
    this._testBtn = document.createElement('button');
    this._testBtn.className = 'btn-secondary';
    this._testBtn.textContent = 'Test Connection';
    this._testBtn.addEventListener('click', () => void this._testConnection());
    actions.appendChild(this._saveBtn);
    actions.appendChild(this._testBtn);
    cardBody.appendChild(actions);

    // Status message
    this._statusEl = document.createElement('div');
    this._statusEl.className = 'status hidden';
    cardBody.appendChild(this._statusEl);

    // Debug toggle
    const debugToggle = document.createElement('div');
    debugToggle.className = 'debug-toggle';
    const debugToggleLabel = document.createElement('div');
    debugToggleLabel.className = 'debug-toggle-label';
    const debugLabelText = document.createElement('span');
    debugLabelText.textContent = 'Debug Mode';
    const debugLabelHint = document.createElement('span');
    debugLabelHint.className = 'hint';
    debugLabelHint.textContent = 'Enable to edit and test profile CSS selectors locally';
    debugToggleLabel.appendChild(debugLabelText);
    debugToggleLabel.appendChild(debugLabelHint);
    const toggleSwitch = document.createElement('label');
    toggleSwitch.className = 'toggle-switch';
    this._debugCheckbox = document.createElement('input');
    this._debugCheckbox.type = 'checkbox';
    this._debugCheckbox.addEventListener('change', () => void this._toggleDebugMode());
    const toggleSlider = document.createElement('span');
    toggleSlider.className = 'toggle-slider';
    toggleSwitch.appendChild(this._debugCheckbox);
    toggleSwitch.appendChild(toggleSlider);
    debugToggle.appendChild(debugToggleLabel);
    debugToggle.appendChild(toggleSwitch);
    cardBody.appendChild(debugToggle);

    card.appendChild(cardBody);
    this._shadow.appendChild(card);
  }

  async connectedCallback() {
    this._baseUrl = (await kimaiBaseUrl.getValue()) ?? '';
    this._apiToken = (await kimaiApiToken.getValue()) ?? '';
    this._debugMode = (await debugMode.getValue()) ?? false;

    this._baseUrlInput.value = this._baseUrl;
    this._apiTokenInput.value = this._apiToken;
    this._debugCheckbox.checked = this._debugMode;

    debugMode.watch((value) => {
      this._debugMode = value;
      this._debugCheckbox.checked = value;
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
    this._render();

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
    this._render();
  }

  private async _toggleDebugMode() {
    const newValue = !this._debugMode;
    this._debugMode = newValue;
    this._debugCheckbox.checked = newValue;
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
      this._render();
      return;
    }

    // Save first so the background script has the latest values
    await this._save();

    this._testing = true;
    this._statusType = 'info';
    this._statusMessage = 'Testing connection...';
    this._render();

    const result = await sendMessage({ type: 'TestConnection' });

    this._testing = false;

    if (result.error) {
      this._statusType = 'error';
      this._statusMessage = `Connection failed: ${result.error}`;
    } else {
      this._statusType = 'success';
      this._statusMessage = 'Connection successful! Kimai is reachable.';
    }

    this._render();
  }

  private _render() {
    // Update save button
    this._saveBtn.disabled = this._saving;
    this._saveBtn.textContent = this._saving ? 'Saving...' : 'Save';

    // Update test button
    this._testBtn.disabled = this._testing || this._saving;
    this._testBtn.textContent = this._testing ? 'Testing...' : 'Test Connection';

    // Update status message
    if (this._statusMessage) {
      this._statusEl.className = `status ${this._statusType}`;
      this._statusEl.textContent = this._statusMessage;
    } else {
      this._statusEl.className = 'status hidden';
      this._statusEl.textContent = '';
    }
  }
}

if (
  typeof customElements !== 'undefined' &&
  customElements !== null &&
  !customElements.get('kimai-options')
) {
  customElements.define('kimai-options', KimaiOptions);
}

declare global {
  interface HTMLElementTagNameMap {
    'kimai-options': KimaiOptions;
  }
}
