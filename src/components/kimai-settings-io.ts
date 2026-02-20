/**
 * Settings import/export component — allows users to export all settings
 * to a JSON file and import them back later or on another device.
 *
 * The export includes everything except the API token (for security).
 * On import, the existing API token is preserved if one is already set.
 *
 * Vanilla HTMLElement implementation (no Lit dependency).
 */

import { sendMessage } from '~/lib/messages';
import { validateExportData } from '~/lib/storage/validation';

import type { SettingsExportData } from '~/lib/storage/types';

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const STYLES = `
  :host {
    display: block;
  }

  .section-title {
    font-size: 15px;
    font-weight: 600;
    color: #1e293b;
    margin-bottom: 12px;
  }

  .description {
    font-size: 12px;
    color: #64748b;
    line-height: 1.6;
    margin-bottom: 16px;
  }

  .actions {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }

  button {
    padding: 7px 16px;
    border: none;
    border-radius: 6px;
    font-size: 12px;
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

  .status-message {
    padding: 8px 12px;
    border-radius: 6px;
    font-size: 12px;
    margin-top: 12px;
  }

  .status-message.success {
    background: #f0fdf4;
    color: #16a34a;
    border: 1px solid #bbf7d0;
  }

  .status-message.error {
    background: #fef2f2;
    color: #dc2626;
    border: 1px solid #fecaca;
  }

  .status-message.info {
    background: #f0f9ff;
    color: #2563eb;
    border: 1px solid #bfdbfe;
  }

  .status-message.hidden {
    display: none;
  }

  /* Hidden file input */
  .file-input {
    display: none;
  }
`;

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export class KimaiSettingsIo extends HTMLElement {
  private _statusMessage = '';
  private _exporting = false;
  private _importing = false;

  // DOM references
  private _shadow: ShadowRoot;
  private _exportBtn!: HTMLButtonElement;
  private _importBtn!: HTMLButtonElement;
  private _fileInput!: HTMLInputElement;
  private _statusEl!: HTMLDivElement;

  constructor() {
    super();
    this._shadow = this.attachShadow({ mode: 'open' });
    this._buildDOM();
  }

  // ---------------------------------------------------------------------------
  // DOM construction
  // ---------------------------------------------------------------------------

  private _buildDOM() {
    const style = document.createElement('style');
    style.textContent = STYLES;
    this._shadow.appendChild(style);

    // Section title
    const sectionTitle = document.createElement('div');
    sectionTitle.className = 'section-title';
    sectionTitle.textContent = 'Settings Backup';
    this._shadow.appendChild(sectionTitle);

    // Description
    const description = document.createElement('div');
    description.className = 'description';
    description.textContent =
      'Export all settings (URL, profiles, URL patterns, templates) to a JSON file ' +
      'for backup or transfer to another browser. The API token is never included in exports. ' +
      'Importing will overwrite all current settings except the API token.';
    this._shadow.appendChild(description);

    // Actions row
    const actions = document.createElement('div');
    actions.className = 'actions';

    this._exportBtn = document.createElement('button');
    this._exportBtn.className = 'btn-primary';
    this._exportBtn.textContent = 'Export Settings';
    this._exportBtn.addEventListener('click', () => void this._exportSettings());
    actions.appendChild(this._exportBtn);

    this._importBtn = document.createElement('button');
    this._importBtn.className = 'btn-secondary';
    this._importBtn.textContent = 'Import Settings';
    this._importBtn.addEventListener('click', () => this._triggerFileInput());
    actions.appendChild(this._importBtn);

    this._shadow.appendChild(actions);

    // Hidden file input for import
    this._fileInput = document.createElement('input');
    this._fileInput.type = 'file';
    this._fileInput.accept = '.json,application/json';
    this._fileInput.className = 'file-input';
    this._fileInput.addEventListener('change', () => void this._handleFileSelected());
    this._shadow.appendChild(this._fileInput);

    // Status message
    this._statusEl = document.createElement('div');
    this._statusEl.className = 'status-message hidden';
    this._shadow.appendChild(this._statusEl);
  }

  // ---------------------------------------------------------------------------
  // Export
  // ---------------------------------------------------------------------------

  private async _exportSettings() {
    this._exporting = true;
    this._updateButtons();
    this._showStatus('info', 'Exporting settings...');

    const result = await sendMessage({ type: 'ExportSettings' });

    if (result.error) {
      this._showStatus('error', `Export failed: ${result.error}`);
      this._exporting = false;
      this._updateButtons();
      return;
    }

    if (!result.data) {
      this._showStatus('error', 'Export returned no data.');
      this._exporting = false;
      this._updateButtons();
      return;
    }

    // Create and download the JSON file
    const json = JSON.stringify(result.data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `kimai-bp-settings-${timestamp}.json`;

    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    this._shadow.appendChild(link);
    link.click();

    // Clean up
    setTimeout(() => {
      URL.revokeObjectURL(url);
      link.remove();
    }, 1000);

    this._showStatus('success', `Settings exported to "${filename}".`);
    this._exporting = false;
    this._updateButtons();
  }

  // ---------------------------------------------------------------------------
  // Import
  // ---------------------------------------------------------------------------

  private _triggerFileInput() {
    // Reset value so re-selecting the same file still triggers change event
    this._fileInput.value = '';
    this._fileInput.click();
  }

  private async _handleFileSelected() {
    const file = this._fileInput.files?.[0];
    if (!file) return;

    this._importing = true;
    this._updateButtons();
    this._showStatus('info', `Reading "${file.name}"...`);

    let parsed: unknown;
    try {
      const text = await file.text();
      parsed = JSON.parse(text) as unknown;
    } catch {
      this._showStatus('error', 'Failed to parse file. Make sure it is valid JSON.');
      this._importing = false;
      this._updateButtons();
      return;
    }

    // Validate structure
    const validationError = validateExportData(parsed);
    if (validationError) {
      this._showStatus('error', `Invalid settings file: ${validationError}`);
      this._importing = false;
      this._updateButtons();
      return;
    }

    const data = parsed as SettingsExportData;

    // Confirm with the user before overwriting
    const exportDate = new Date(data.exportedAt).toLocaleString();
    const confirmed = confirm(
      `This will overwrite all current settings with the backup from ${exportDate}.\n\n` +
        `Source Kimai URL: ${data.kimaiBaseUrl || '(empty)'}\n` +
        `Templates: ${String(data.timerTemplates.length)}\n` +
        `Profiles: ${String(data.installedProfiles.length)}\n` +
        `URL patterns: ${String(data.urlPatterns.length)}\n\n` +
        `Your API token will NOT be changed.\n\n` +
        `Continue?`,
    );

    if (!confirmed) {
      this._showStatus('info', 'Import cancelled.');
      this._importing = false;
      this._updateButtons();
      return;
    }

    const result = await sendMessage({ type: 'ImportSettings', data });

    if (result.error) {
      this._showStatus('error', `Import failed: ${result.error}`);
    } else {
      this._showStatus(
        'success',
        `Settings imported successfully from backup created on ${exportDate}. ` +
          'Reload this page to see the updated settings.',
      );
    }

    this._importing = false;
    this._updateButtons();
  }

  // ---------------------------------------------------------------------------
  // UI helpers
  // ---------------------------------------------------------------------------

  private _updateButtons() {
    const busy = this._exporting || this._importing;
    this._exportBtn.disabled = busy;
    this._importBtn.disabled = busy;
    this._exportBtn.textContent = this._exporting ? 'Exporting...' : 'Export Settings';
    this._importBtn.textContent = this._importing ? 'Importing...' : 'Import Settings';
  }

  private _showStatus(type: 'success' | 'error' | 'info', message: string) {
    this._statusMessage = message;
    this._statusEl.className = `status-message ${type}`;
    this._statusEl.textContent = message;

    // Auto-hide success/info after 8 seconds
    if (type !== 'error') {
      const current = message;
      setTimeout(() => {
        if (this._statusMessage === current) {
          this._statusEl.className = 'status-message hidden';
          this._statusEl.textContent = '';
          this._statusMessage = '';
        }
      }, 8000);
    }
  }
}

if (
  typeof customElements !== 'undefined' &&
  customElements !== null &&
  !customElements.get('kimai-settings-io')
) {
  customElements.define('kimai-settings-io', KimaiSettingsIo);
}

declare global {
  interface HTMLElementTagNameMap {
    'kimai-settings-io': KimaiSettingsIo;
  }
}
