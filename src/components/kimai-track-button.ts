/**
 * Inline tracking button component — injected next to detected issues/tasks
 * on pages matched by a platform profile.
 *
 * Shows a compact button with the Kimai logo that, when clicked,
 * dispatches a custom event with the issue ID and title for time tracking.
 */

import { LitElement, html, css } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import { sendMessage } from '~/lib/messages';
import { activeTimesheet } from '~/lib/storage';
import type { TimesheetEntry } from '~/lib/api/types';

@customElement('kimai-track-button')
export class KimaiTrackButton extends LitElement {
  static styles = css`
    :host {
      display: inline-flex;
      align-items: center;
      vertical-align: middle;
    }

    .track-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 8px;
      border: 1px solid #cbd5e1;
      border-radius: 4px;
      background: #f8fafc;
      color: #475569;
      font-size: 12px;
      font-family: inherit;
      cursor: pointer;
      transition: all 0.15s ease;
      white-space: nowrap;
      line-height: 1.4;
    }

    .track-btn:hover {
      background: #e2e8f0;
      border-color: #94a3b8;
    }

    .track-btn.active {
      background: #dcfce7;
      border-color: #86efac;
      color: #16a34a;
    }

    .track-btn.active:hover {
      background: #bbf7d0;
    }

    .track-btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .icon {
      width: 14px;
      height: 14px;
      flex-shrink: 0;
    }

    .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #16a34a;
      animation: pulse 2s ease-in-out infinite;
    }

    @keyframes pulse {
      0%,
      100% {
        opacity: 1;
      }
      50% {
        opacity: 0.4;
      }
    }
  `;

  /** The issue/task ID from the page. */
  @property({ type: String }) issueId = '';

  /** The issue/task title from the page. */
  @property({ type: String }) issueTitle = '';

  @state() private _active = false;
  @state() private _loading = false;
  @state() private _activeEntry: TimesheetEntry | null = null;

  private _unwatchStorage?: () => void;

  override connectedCallback() {
    super.connectedCallback();
    this._unwatchStorage = activeTimesheet.watch((entry) => {
      this._activeEntry = entry;
      this._checkIfTrackingThis();
    });
    void this._initActiveState();
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this._unwatchStorage?.();
  }

  private async _initActiveState() {
    this._activeEntry = await activeTimesheet.getValue();
    this._checkIfTrackingThis();
  }

  private _checkIfTrackingThis() {
    if (!this._activeEntry) {
      this._active = false;
      return;
    }
    // Check if the active timesheet description contains this issue ID
    const desc = this._activeEntry.description ?? '';
    this._active = this.issueId !== '' && desc.includes(this.issueId);
  }

  private async _handleClick() {
    if (this._loading) return;

    this._loading = true;

    if (this._active && this._activeEntry) {
      // Stop the current timer
      const result = await sendMessage({ type: 'StopTimer', id: this._activeEntry.id });
      if (result.error) {
        console.error('[kimai-bp:track-button] Failed to stop timer:', result.error);
      }
    } else {
      // Dispatch event for the parent widget to handle (needs project/activity selection)
      this.dispatchEvent(
        new CustomEvent('track-request', {
          bubbles: true,
          composed: true,
          detail: {
            issueId: this.issueId,
            issueTitle: this.issueTitle,
          },
        }),
      );
    }

    this._loading = false;
  }

  render() {
    return html`
      <button
        class="track-btn ${this._active ? 'active' : ''}"
        ?disabled=${this._loading}
        @click=${this._handleClick}
        title=${this._active
          ? `Stop tracking ${this.issueId}`
          : `Track time for ${this.issueId}: ${this.issueTitle}`}
      >
        ${this._active
          ? html`<span class="dot"></span>`
          : html`
              <svg class="icon" viewBox="0 0 16 16" fill="currentColor">
                <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" stroke-width="1.5" />
                <polygon points="6.5,4.5 12,8 6.5,11.5" />
              </svg>
            `}
        ${this._active ? 'Stop' : 'Track'}
      </button>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'kimai-track-button': KimaiTrackButton;
  }
}
