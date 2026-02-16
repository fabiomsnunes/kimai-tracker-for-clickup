/**
 * Timer display component — shows elapsed time and start/stop controls.
 *
 * Vanilla HTMLElement web component (no Lit dependency).
 */

import { sendMessage } from '~/lib/messages';
import { activeTimesheet } from '~/lib/storage';

import type { TimesheetEntry } from '~/lib/api/types';

const STYLES = `
  :host {
    display: flex;
    align-items: center;
    gap: 8px;
    font-family:
      'Segoe UI',
      system-ui,
      -apple-system,
      sans-serif;
    font-size: 14px;
  }

  .timer-display {
    font-variant-numeric: tabular-nums;
    font-size: 18px;
    font-weight: 600;
    min-width: 80px;
    text-align: center;
  }

  .timer-display.active {
    color: #22c55e;
  }

  .timer-display.idle {
    color: #94a3b8;
  }

  button {
    border: none;
    border-radius: 6px;
    padding: 6px 14px;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    transition: background-color 0.15s ease;
  }

  .btn-start {
    background: #22c55e;
    color: white;
  }

  .btn-start:hover {
    background: #16a34a;
  }

  .btn-stop {
    background: #ef4444;
    color: white;
  }

  .btn-stop:hover {
    background: #dc2626;
  }

  button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .description {
    color: #64748b;
    font-size: 12px;
    max-width: 200px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .error {
    color: #ef4444;
    font-size: 12px;
  }
`;

export class KimaiTimer extends HTMLElement {
  /* ── Public properties (set by parent via .propertyName) ── */
  projectId: number | undefined;
  activityId: number | undefined;
  description = '';

  /* ── Internal state ── */
  private _activeEntry: TimesheetEntry | null = null;
  private _elapsed = 0;
  private _loading = false;
  private _error = '';

  private _intervalId: ReturnType<typeof setInterval> | null = null;
  private _unwatchStorage: (() => void) | null = null;

  /* ── Shadow DOM element refs ── */
  private _timerDisplay!: HTMLSpanElement;
  private _descriptionEl!: HTMLSpanElement;
  private _buttonEl!: HTMLButtonElement;
  private _errorEl!: HTMLSpanElement;

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: 'open' });

    // Styles
    const style = document.createElement('style');
    style.textContent = STYLES;
    shadow.appendChild(style);

    // Timer display
    this._timerDisplay = document.createElement('span');
    this._timerDisplay.className = 'timer-display idle';
    this._timerDisplay.textContent = '00:00:00';
    shadow.appendChild(this._timerDisplay);

    // Description (hidden by default)
    this._descriptionEl = document.createElement('span');
    this._descriptionEl.className = 'description';
    this._descriptionEl.style.display = 'none';
    shadow.appendChild(this._descriptionEl);

    // Button
    this._buttonEl = document.createElement('button');
    this._buttonEl.className = 'btn-start';
    this._buttonEl.textContent = 'Start';
    this._buttonEl.addEventListener('click', () => {
      if (this._activeEntry !== null) {
        this._handleStop();
      } else {
        this._handleStart();
      }
    });
    shadow.appendChild(this._buttonEl);

    // Error (hidden by default)
    this._errorEl = document.createElement('span');
    this._errorEl.className = 'error';
    this._errorEl.style.display = 'none';
    shadow.appendChild(this._errorEl);
  }

  connectedCallback() {
    this._watchActiveTimesheet();
    this._refreshActiveTimesheets();
  }

  disconnectedCallback() {
    this._clearInterval();
    if (this._unwatchStorage) {
      this._unwatchStorage();
      this._unwatchStorage = null;
    }
  }

  /* ── Storage watcher ── */

  private _watchActiveTimesheet() {
    const unwatch = activeTimesheet.watch((entry) => {
      this._activeEntry = entry;
      if (entry) {
        this._startTicking(entry.begin);
      } else {
        this._clearInterval();
        this._elapsed = 0;
      }
      this._render();
    });
    this._unwatchStorage = unwatch;
  }

  private async _refreshActiveTimesheets() {
    const result = await sendMessage({ type: 'GetActiveTimesheets' });
    if (result.data && result.data.length > 0 && result.data[0]) {
      this._activeEntry = result.data[0];
      this._startTicking(result.data[0].begin);
      this._render();
    }
  }

  /* ── Timer logic ── */

  private _startTicking(beginIso: string) {
    this._clearInterval();
    const beginMs = new Date(beginIso).getTime();

    const tick = () => {
      this._elapsed = Math.floor((Date.now() - beginMs) / 1000);
      this._render();
    };

    tick();
    this._intervalId = setInterval(tick, 1000);
  }

  private _clearInterval() {
    if (this._intervalId !== null) {
      clearInterval(this._intervalId);
      this._intervalId = null;
    }
  }

  /* ── Event handlers ── */

  private async _handleStart() {
    if (!this.projectId || !this.activityId) {
      this._error = 'Select a project and activity first';
      this._render();
      return;
    }

    this._loading = true;
    this._error = '';
    this._render();

    const now = new Date();
    const begin = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

    const result = await sendMessage({
      type: 'StartTimer',
      data: {
        begin,
        project: this.projectId,
        activity: this.activityId,
        description: this.description || undefined,
      },
    });

    this._loading = false;

    if (result.error) {
      this._error = result.error;
    }

    this._render();
  }

  private async _handleStop() {
    if (!this._activeEntry) return;

    this._loading = true;
    this._error = '';
    this._render();

    const result = await sendMessage({
      type: 'StopTimer',
      id: this._activeEntry.id,
    });

    this._loading = false;

    if (result.error) {
      this._error = result.error;
    }

    this._render();
  }

  /* ── Formatting ── */

  private _formatTime(totalSeconds: number): string {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  /* ── Render (partial DOM updates) ── */

  private _render() {
    const isActive = this._activeEntry !== null;

    // Timer display
    this._timerDisplay.textContent = this._formatTime(this._elapsed);
    this._timerDisplay.className = `timer-display ${isActive ? 'active' : 'idle'}`;

    // Description
    if (this._activeEntry?.description) {
      this._descriptionEl.textContent = this._activeEntry.description;
      this._descriptionEl.style.display = '';
    } else {
      this._descriptionEl.style.display = 'none';
      this._descriptionEl.textContent = '';
    }

    // Button
    if (isActive) {
      this._buttonEl.className = 'btn-stop';
      this._buttonEl.textContent = 'Stop';
    } else {
      this._buttonEl.className = 'btn-start';
      this._buttonEl.textContent = 'Start';
    }
    this._buttonEl.disabled = this._loading;

    // Error
    if (this._error) {
      this._errorEl.textContent = this._error;
      this._errorEl.style.display = '';
    } else {
      this._errorEl.style.display = 'none';
      this._errorEl.textContent = '';
    }
  }
}

if (
  typeof customElements !== 'undefined' &&
  customElements !== null &&
  !customElements.get('kimai-timer')
) {
  customElements.define('kimai-timer', KimaiTimer);
}

declare global {
  interface HTMLElementTagNameMap {
    'kimai-timer': KimaiTimer;
  }
}
