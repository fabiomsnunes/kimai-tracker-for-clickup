/**
 * "Tracking" settings: one-click start, and the Kimai meta field that maps a
 * grouping link (a ClickUp list) to a project or activity.
 *
 * Vanilla HTMLElement, like `kimai-recent-trackings-settings`.
 */

import { kimaiMetaField, oneClickStart } from '~/lib/storage';

const STYLES = `
  :host {
    display: block;
  }

  .section-title {
    font-size: 15px;
    font-weight: 600;
    color: #1e293b;
    margin-bottom: 4px;
  }

  .description {
    font-size: 12px;
    color: #64748b;
    line-height: 1.6;
    margin-bottom: 12px;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .value-input {
    width: 220px;
    padding: 8px 10px;
    border: 1px solid #d1d5db;
    border-radius: 6px;
    font-family: inherit;
    font-size: 13px;
    color: #1e293b;
    background: #fff;
  }

  .value-input:focus {
    outline: none;
    border-color: #3b82f6;
    box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.15);
  }

  .range-hint {
    font-size: 11px;
    color: #94a3b8;
  }

  .actions {
    display: flex;
    gap: 8px;
    margin-top: 12px;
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

  .status-message {
    padding: 8px 12px;
    border-radius: 6px;
    font-size: 12px;
    margin-top: 10px;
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

  .check {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    color: #334155;
    margin-bottom: 14px;
  }
`;

export class KimaiTrackingSettings extends HTMLElement {
  private _shadow: ShadowRoot;
  private _oneClick!: HTMLInputElement;
  private _field!: HTMLInputElement;
  private _saveBtn!: HTMLButtonElement;
  private _statusEl!: HTMLDivElement;
  private _statusTimer: number | null = null;

  constructor() {
    super();
    this._shadow = this.attachShadow({ mode: 'open' });
  }

  connectedCallback(): void {
    this._render();
    void this._load();
  }

  private _render(): void {
    const style = document.createElement('style');
    style.textContent = STYLES;
    this._shadow.appendChild(style);

    const title = document.createElement('div');
    title.className = 'section-title';
    title.textContent = 'Tracking';
    this._shadow.appendChild(title);

    const desc = document.createElement('div');
    desc.className = 'description';
    desc.textContent =
      'When customer, project and activity are already known for an item, the Track ' +
      'button starts the timer straight away. Alt+click opens the dialog to change them.';
    this._shadow.appendChild(desc);

    const check = document.createElement('label');
    check.className = 'check';
    this._oneClick = document.createElement('input');
    this._oneClick.type = 'checkbox';
    this._oneClick.addEventListener('change', () => void this._saveOneClick());
    check.appendChild(this._oneClick);
    check.appendChild(document.createTextNode('Start with one click'));
    this._shadow.appendChild(check);

    const fieldDesc = document.createElement('div');
    fieldDesc.className = 'description';
    fieldDesc.textContent =
      'Optional: the name of a Kimai project/activity meta field (set visible) that lists ' +
      'the ClickUp list IDs tracked there, comma separated. Tasks in a list found there ' +
      'start on that project and activity without asking. Leave empty to only remember ' +
      'what you pick for each list.';
    this._shadow.appendChild(fieldDesc);

    const row = document.createElement('div');
    row.className = 'row';
    this._field = document.createElement('input');
    this._field.className = 'value-input';
    this._field.placeholder = 'clickup_lists';
    this._field.addEventListener('input', () => {
      this._saveBtn.disabled = false;
    });
    row.appendChild(this._field);
    this._shadow.appendChild(row);

    const actions = document.createElement('div');
    actions.className = 'actions';
    this._saveBtn = document.createElement('button');
    this._saveBtn.className = 'btn-primary';
    this._saveBtn.textContent = 'Save';
    this._saveBtn.disabled = true;
    this._saveBtn.addEventListener('click', () => void this._saveField());
    actions.appendChild(this._saveBtn);
    this._shadow.appendChild(actions);

    this._statusEl = document.createElement('div');
    this._statusEl.className = 'status-message';
    this._statusEl.style.display = 'none';
    this._shadow.appendChild(this._statusEl);
  }

  private async _load(): Promise<void> {
    this._oneClick.checked = await oneClickStart.getValue();
    this._field.value = await kimaiMetaField.getValue();
  }

  private async _saveOneClick(): Promise<void> {
    await oneClickStart.setValue(this._oneClick.checked);
    this._showStatus('Saved.', 'success');
  }

  private async _saveField(): Promise<void> {
    await kimaiMetaField.setValue(this._field.value.trim());
    this._saveBtn.disabled = true;
    this._showStatus('Saved.', 'success');
  }

  private _showStatus(message: string, type: 'success' | 'error'): void {
    this._statusEl.textContent = message;
    this._statusEl.className = `status-message ${type}`;
    this._statusEl.style.display = '';
    if (this._statusTimer !== null) clearTimeout(this._statusTimer);
    this._statusTimer = setTimeout(() => {
      this._statusEl.style.display = 'none';
      this._statusTimer = null;
    }, 3000) as unknown as number;
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('kimai-tracking-settings')) {
  customElements.define('kimai-tracking-settings', KimaiTrackingSettings);
}

declare global {
  interface HTMLElementTagNameMap {
    'kimai-tracking-settings': KimaiTrackingSettings;
  }
}
