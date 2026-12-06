/**
 * Options/settings page component — configure Kimai URL and API token.
 */

import { sendMessage } from '~/lib/messages';
import { kimaiBaseUrl, kimaiApiToken, debugMode, pinBannerDismissed } from '~/lib/storage';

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
  private _pinBannerEl: HTMLDivElement | null = null;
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

      .pin-banner {
        background: #eff6ff;
        border: 1px solid #bfdbfe;
        border-radius: 10px;
        padding: 14px 16px;
        margin-bottom: 16px;
        display: flex;
        align-items: flex-start;
        gap: 12px;
        font-size: 13px;
        color: #1e40af;
        line-height: 1.5;
      }

      .pin-banner-icon {
        flex-shrink: 0;
        font-size: 20px;
        line-height: 1;
        margin-top: 2px;
      }

      .pin-banner-text {
        flex: 1;
      }

      .pin-banner-text strong {
        font-weight: 600;
      }

      .pin-banner-dismiss {
        flex-shrink: 0;
        background: none;
        border: none;
        color: #93c5fd;
        font-size: 16px;
        cursor: pointer;
        padding: 2px;
        line-height: 1;
        transition: color 0.15s ease;
      }

      .pin-banner-dismiss:hover {
        color: #1e40af;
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

      .card-footer {
        padding: 12px 20px;
        border-top: 1px solid #e2e8f0;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 16px;
        background: #f8fafc;
        border-radius: 0 0 12px 12px;
      }

      .card-footer a {
        font-size: 12px;
        color: #64748b;
        text-decoration: none;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        transition: color 0.15s ease;
      }

      .card-footer a:hover {
        color: #3b82f6;
      }

      .card-footer .separator {
        width: 1px;
        height: 12px;
        background: #cbd5e1;
      }

      .card-footer svg {
        width: 14px;
        height: 14px;
        fill: currentColor;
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

    // Card footer with project links
    const cardFooter = document.createElement('div');
    cardFooter.className = 'card-footer';

    const projectLink = document.createElement('a');
    projectLink.href = 'https://github.com/fabiomsnunes/kimai-tracker-for-clickup';
    projectLink.target = '_blank';
    projectLink.rel = 'noopener noreferrer';
    const projectIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    projectIcon.setAttribute('viewBox', '0 0 380 380');
    projectIcon.setAttribute('aria-hidden', 'true');
    const projectPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    projectPath.setAttribute('fill', 'currentColor');
    projectPath.setAttribute(
      'd',
      'M282.83 170.73l-.27-.69-26.14-68.22a6.81 6.81 0 00-2.69-3.24 7 7 0 00-8 .43 7 7 0 00-2.32 3.52l-17.65 54H154.29l-17.65-54A6.86 6.86 0 00134.32 99a7 7 0 00-8-.43 6.87 6.87 0 00-2.69 3.24L97.44 170l-.26.69a48.54 48.54 0 0016.1 56.07l.09.07.24.17 39.82 29.82 19.7 14.91 12 9.06a8.07 8.07 0 009.76 0l12-9.06 19.7-14.91 40.06-30 .1-.08a48.56 48.56 0 0016.08-56.04z',
    );
    projectIcon.appendChild(projectPath);
    projectLink.appendChild(projectIcon);
    const projectText = document.createElement('span');
    projectText.textContent = 'Project';
    projectLink.appendChild(projectText);
    cardFooter.appendChild(projectLink);

    const separator = document.createElement('span');
    separator.className = 'separator';
    cardFooter.appendChild(separator);

    const issuesLink = document.createElement('a');
    issuesLink.href = 'https://github.com/fabiomsnunes/kimai-tracker-for-clickup/issues';
    issuesLink.target = '_blank';
    issuesLink.rel = 'noopener noreferrer';
    const issuesIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    issuesIcon.setAttribute('viewBox', '0 0 16 16');
    issuesIcon.setAttribute('aria-hidden', 'true');
    const issuesPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    issuesPath.setAttribute(
      'd',
      'M8 1.5a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM0 8a8 8 0 1116 0A8 8 0 010 8zm9-3a1 1 0 11-2 0 1 1 0 012 0zM6.92 7.42a.75.75 0 01.59-.92c.49-.07.99.2 1.19.66l.66 1.3-.01.01c.17.33.06.74-.26.93a.67.67 0 01-.93-.26L7.5 8.12v2.13a.75.75 0 01-1.5 0V7.75c0-.17.06-.34.17-.47a.93.93 0 01.75-.36z',
    );
    issuesIcon.appendChild(issuesPath);
    issuesLink.appendChild(issuesIcon);
    const issuesText = document.createElement('span');
    issuesText.textContent = 'Report an Issue';
    issuesLink.appendChild(issuesText);
    cardFooter.appendChild(issuesLink);

    card.appendChild(cardFooter);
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

    // Check if we should show the pin-to-toolbar banner
    void this._checkPinState();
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

  // ---------------------------------------------------------------------------
  // Pin-to-toolbar banner
  // ---------------------------------------------------------------------------

  private async _checkPinState(): Promise<void> {
    const result = await sendMessage({ type: 'GetPinState' });
    if (!result.data) return;

    const { isPinned, bannerDismissed } = result.data;

    // Show banner if: not dismissed AND (not pinned OR pin state unknown).
    // isPinned === null means the browser doesn't support getUserSettings
    // (Firefox), so we show the banner once regardless.
    if (!bannerDismissed && isPinned !== true) {
      this._renderPinBanner();
    }
  }

  private _renderPinBanner(): void {
    if (this._pinBannerEl) return; // Already rendered

    const banner = document.createElement('div');
    banner.className = 'pin-banner';

    const icon = document.createElement('span');
    icon.className = 'pin-banner-icon';
    icon.textContent = '\uD83D\uDCCC'; // pushpin emoji

    const text = document.createElement('div');
    text.className = 'pin-banner-text';
    const strong = document.createElement('strong');
    strong.textContent = 'Pin this extension to your toolbar';
    text.appendChild(strong);
    text.appendChild(
      document.createTextNode(
        ' for quick access to time tracking. Click the extensions menu (puzzle piece icon) in your browser toolbar and pin Kimai Time Tracker.',
      ),
    );

    const dismissBtn = document.createElement('button');
    dismissBtn.className = 'pin-banner-dismiss';
    dismissBtn.textContent = '\u2715'; // X character
    dismissBtn.title = 'Dismiss';
    dismissBtn.addEventListener('click', () => void this._dismissPinBanner());

    banner.appendChild(icon);
    banner.appendChild(text);
    banner.appendChild(dismissBtn);

    // Insert before the first child (the card) in the shadow root
    this._shadow.insertBefore(banner, this._shadow.querySelector('.card'));
    this._pinBannerEl = banner;
  }

  private async _dismissPinBanner(): Promise<void> {
    await pinBannerDismissed.setValue(true);
    if (this._pinBannerEl) {
      this._pinBannerEl.remove();
      this._pinBannerEl = null;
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
