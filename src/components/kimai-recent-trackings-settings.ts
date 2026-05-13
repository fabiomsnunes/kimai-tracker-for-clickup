/**
 * "Recent Trackings" settings component — lets the user configure the
 * maximum number of recent trackings remembered and shown in the
 * Quick Start dropdown of the popup/widget.
 *
 * Issue #38: previously hard-coded at 5, now user-configurable
 * (range MIN_RECENT_TRACKINGS – MAX_RECENT_TRACKINGS_HARD_LIMIT).
 *
 * Vanilla HTMLElement implementation (no Lit dependency), matching the
 * pattern used by `kimai-description-template`.
 */

import {
  DEFAULT_MAX_RECENT_TRACKINGS,
  MAX_RECENT_TRACKINGS_HARD_LIMIT,
  MIN_RECENT_TRACKINGS,
} from '~/lib/api/types';
import { clampMaxRecentTrackings } from '~/lib/recent-trackings';
import { maxRecentTrackings } from '~/lib/storage';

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
    width: 80px;
    padding: 8px 10px;
    border: 1px solid #d1d5db;
    border-radius: 6px;
    font-family: inherit;
    font-size: 13px;
    color: #1e293b;
    background: #fff;
    text-align: right;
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
`;

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export class KimaiRecentTrackingsSettings extends HTMLElement {
  private _shadow: ShadowRoot;
  private _valueInput!: HTMLInputElement;
  private _saveBtn!: HTMLButtonElement;
  private _resetBtn!: HTMLButtonElement;
  private _statusEl!: HTMLDivElement;

  private _savedValue: number = DEFAULT_MAX_RECENT_TRACKINGS;
  private _unwatch: (() => void) | null = null;
  private _statusTimer: number | null = null;

  constructor() {
    super();
    this._shadow = this.attachShadow({ mode: 'open' });
  }

  connectedCallback(): void {
    this._render();
    void this._load();

    // Watch for external changes (e.g. settings import or another tab).
    this._unwatch = maxRecentTrackings.watch((value) => {
      this._savedValue = clampMaxRecentTrackings(value);
      this._valueInput.value = String(this._savedValue);
      this._updateSaveButton();
    });
  }

  disconnectedCallback(): void {
    if (this._unwatch) {
      this._unwatch();
      this._unwatch = null;
    }
    if (this._statusTimer !== null) {
      clearTimeout(this._statusTimer);
      this._statusTimer = null;
    }
  }

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------

  private _render(): void {
    const style = document.createElement('style');
    style.textContent = STYLES;
    this._shadow.appendChild(style);

    // Section title
    const title = document.createElement('div');
    title.className = 'section-title';
    title.textContent = 'Recent Trackings';
    this._shadow.appendChild(title);

    // Description
    const desc = document.createElement('div');
    desc.className = 'description';
    desc.textContent =
      'Set the maximum number of recent timer entries to remember and show in ' +
      'the popup/widget Quick Start dropdown. Lowering this value immediately ' +
      'drops older entries beyond the new limit.';
    this._shadow.appendChild(desc);

    // Row: numeric input + range hint
    const row = document.createElement('div');
    row.className = 'row';

    const label = document.createElement('label');
    label.setAttribute('for', 'max-recent-trackings');
    label.textContent = 'Maximum entries:';
    label.style.fontSize = '13px';
    label.style.color = '#334155';
    row.appendChild(label);

    this._valueInput = document.createElement('input');
    this._valueInput.id = 'max-recent-trackings';
    this._valueInput.className = 'value-input';
    this._valueInput.type = 'number';
    this._valueInput.min = String(MIN_RECENT_TRACKINGS);
    this._valueInput.max = String(MAX_RECENT_TRACKINGS_HARD_LIMIT);
    this._valueInput.step = '1';
    this._valueInput.value = String(this._savedValue);
    this._valueInput.addEventListener('input', () => {
      this._updateSaveButton();
    });
    row.appendChild(this._valueInput);

    const rangeHint = document.createElement('span');
    rangeHint.className = 'range-hint';
    rangeHint.textContent = `(${MIN_RECENT_TRACKINGS}\u2013${MAX_RECENT_TRACKINGS_HARD_LIMIT})`;
    row.appendChild(rangeHint);

    this._shadow.appendChild(row);

    // Actions
    const actions = document.createElement('div');
    actions.className = 'actions';

    this._saveBtn = document.createElement('button');
    this._saveBtn.className = 'btn-primary';
    this._saveBtn.textContent = 'Save';
    this._saveBtn.disabled = true;
    this._saveBtn.addEventListener('click', () => void this._save());
    actions.appendChild(this._saveBtn);

    this._resetBtn = document.createElement('button');
    this._resetBtn.className = 'btn-secondary';
    this._resetBtn.textContent = 'Reset to default';
    this._resetBtn.addEventListener('click', () => {
      this._valueInput.value = String(DEFAULT_MAX_RECENT_TRACKINGS);
      this._updateSaveButton();
    });
    actions.appendChild(this._resetBtn);

    this._shadow.appendChild(actions);

    // Status message
    this._statusEl = document.createElement('div');
    this._statusEl.className = 'status-message';
    this._statusEl.style.display = 'none';
    this._shadow.appendChild(this._statusEl);
  }

  // -------------------------------------------------------------------------
  // Logic
  // -------------------------------------------------------------------------

  private async _load(): Promise<void> {
    const stored = await maxRecentTrackings.getValue();
    this._savedValue = clampMaxRecentTrackings(stored);
    this._valueInput.value = String(this._savedValue);
    this._updateSaveButton();
  }

  private async _save(): Promise<void> {
    const raw = Number(this._valueInput.value);
    if (
      !Number.isFinite(raw) ||
      raw < MIN_RECENT_TRACKINGS ||
      raw > MAX_RECENT_TRACKINGS_HARD_LIMIT
    ) {
      this._showStatus(
        `Value must be a whole number between ${MIN_RECENT_TRACKINGS} and ${MAX_RECENT_TRACKINGS_HARD_LIMIT}.`,
        'error',
      );
      return;
    }
    const clamped = clampMaxRecentTrackings(raw);
    try {
      await maxRecentTrackings.setValue(clamped);
      this._savedValue = clamped;
      this._valueInput.value = String(clamped);
      this._updateSaveButton();
      this._showStatus(`Saved. Now keeping up to ${clamped} recent entries.`, 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      this._showStatus(`Failed to save: ${msg}`, 'error');
    }
  }

  private _updateSaveButton(): void {
    const raw = Number(this._valueInput.value);
    const isValid =
      Number.isFinite(raw) &&
      Number.isInteger(raw) &&
      raw >= MIN_RECENT_TRACKINGS &&
      raw <= MAX_RECENT_TRACKINGS_HARD_LIMIT;
    const hasChanged = isValid && raw !== this._savedValue;
    this._saveBtn.disabled = !hasChanged;
  }

  private _showStatus(message: string, type: 'success' | 'error'): void {
    this._statusEl.textContent = message;
    this._statusEl.className = `status-message ${type}`;
    this._statusEl.style.display = '';
    if (this._statusTimer !== null) {
      clearTimeout(this._statusTimer);
    }
    this._statusTimer = setTimeout(() => {
      this._statusEl.style.display = 'none';
      this._statusTimer = null;
    }, 3000) as unknown as number;
  }
}

// ---------------------------------------------------------------------------
// Custom element registration
// ---------------------------------------------------------------------------

if (
  typeof customElements !== 'undefined' &&
  customElements !== null &&
  !customElements.get('kimai-recent-trackings-settings')
) {
  customElements.define('kimai-recent-trackings-settings', KimaiRecentTrackingsSettings);
}

declare global {
  interface HTMLElementTagNameMap {
    'kimai-recent-trackings-settings': KimaiRecentTrackingsSettings;
  }
}
