/**
 * Timer display component — shows elapsed time and start/stop controls.
 */

import { LitElement, html, css } from 'lit';
import { property, state } from 'lit/decorators.js';

import { safeCustomElement } from '~/lib/safe-custom-element';
import { sendMessage } from '~/lib/messages';
import { activeTimesheet } from '~/lib/storage';

import type { TimesheetEntry } from '~/lib/api/types';

@safeCustomElement('kimai-timer')
export class KimaiTimer extends LitElement {
  static styles = css`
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

  @property({ type: Number }) projectId?: number;
  @property({ type: Number }) activityId?: number;
  @property({ type: String }) description = '';

  @state() private _activeEntry: TimesheetEntry | null = null;
  @state() private _elapsed = 0;
  @state() private _loading = false;
  @state() private _error = '';

  private _intervalId: ReturnType<typeof setInterval> | null = null;
  private _unwatchStorage: (() => void) | null = null;

  override connectedCallback() {
    super.connectedCallback();
    this._watchActiveTimesheet();
    this._refreshActiveTimesheets();
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this._clearInterval();
    if (this._unwatchStorage) {
      this._unwatchStorage();
      this._unwatchStorage = null;
    }
  }

  private _watchActiveTimesheet() {
    const unwatch = activeTimesheet.watch((entry) => {
      this._activeEntry = entry;
      if (entry) {
        this._startTicking(entry.begin);
      } else {
        this._clearInterval();
        this._elapsed = 0;
      }
    });
    this._unwatchStorage = unwatch;
  }

  private async _refreshActiveTimesheets() {
    const result = await sendMessage({ type: 'GetActiveTimesheets' });
    if (result.data && result.data.length > 0 && result.data[0]) {
      this._activeEntry = result.data[0];
      this._startTicking(result.data[0].begin);
    }
  }

  private _startTicking(beginIso: string) {
    this._clearInterval();
    const beginMs = new Date(beginIso).getTime();

    const tick = () => {
      this._elapsed = Math.floor((Date.now() - beginMs) / 1000);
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

  private async _handleStart() {
    if (!this.projectId || !this.activityId) {
      this._error = 'Select a project and activity first';
      return;
    }

    this._loading = true;
    this._error = '';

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
  }

  private async _handleStop() {
    if (!this._activeEntry) return;

    this._loading = true;
    this._error = '';

    const result = await sendMessage({
      type: 'StopTimer',
      id: this._activeEntry.id,
    });

    this._loading = false;

    if (result.error) {
      this._error = result.error;
    }
  }

  private _formatTime(totalSeconds: number): string {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  render() {
    const isActive = this._activeEntry !== null;

    return html`
      <span class="timer-display ${isActive ? 'active' : 'idle'}">
        ${this._formatTime(this._elapsed)}
      </span>

      ${this._activeEntry?.description
        ? html`<span class="description">${this._activeEntry.description}</span>`
        : null}
      ${isActive
        ? html`
            <button class="btn-stop" ?disabled=${this._loading} @click=${this._handleStop}>
              Stop
            </button>
          `
        : html`
            <button class="btn-start" ?disabled=${this._loading} @click=${this._handleStart}>
              Start
            </button>
          `}
      ${this._error ? html`<span class="error">${this._error}</span>` : null}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'kimai-timer': KimaiTimer;
  }
}
