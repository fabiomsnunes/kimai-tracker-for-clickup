/**
 * Main widget component — the floating overlay injected into web pages.
 *
 * Combines kimai-timer, kimai-task-picker, and kimai-tag-input into a
 * collapsible panel with drag-to-reposition support.
 */

import { LitElement, html, css } from 'lit';
import { state } from 'lit/decorators.js';

import { safeCustomElement } from '~/lib/safe-custom-element';

import type { TaskSelection } from './kimai-task-picker';

// Ensure sub-components are registered
import './kimai-timer';
import './kimai-task-picker';
import './kimai-tag-input';

@safeCustomElement('kimai-widget')
export class KimaiWidget extends LitElement {
  static styles = css`
    :host {
      display: block;
      position: fixed;
      bottom: 20px;
      right: 20px;
      z-index: 2147483647;
      font-family:
        'Segoe UI',
        system-ui,
        -apple-system,
        sans-serif;
    }

    .widget-container {
      background: white;
      border-radius: 12px;
      box-shadow:
        0 4px 24px rgba(0, 0, 0, 0.12),
        0 1px 4px rgba(0, 0, 0, 0.08);
      overflow: hidden;
      width: 320px;
      transition: all 0.2s ease;
    }

    .widget-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 14px;
      background: #1e293b;
      color: white;
      cursor: move;
      user-select: none;
    }

    .widget-title {
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.3px;
    }

    .widget-controls {
      display: flex;
      gap: 6px;
    }

    .widget-btn {
      background: none;
      border: none;
      color: #94a3b8;
      cursor: pointer;
      font-size: 16px;
      padding: 2px;
      line-height: 1;
      transition: color 0.15s ease;
    }

    .widget-btn:hover {
      color: white;
    }

    .widget-body {
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .widget-body.collapsed {
      display: none;
    }

    .timer-section {
      padding-bottom: 12px;
      border-bottom: 1px solid #e2e8f0;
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

    .minimized .widget-container {
      width: auto;
    }
  `;

  @state() private _collapsed = false;
  @state() private _projectId: number | null = null;
  @state() private _activityId: number | null = null;
  @state() private _description = '';

  private _onTaskSelected(e: CustomEvent<TaskSelection>) {
    this._projectId = e.detail.projectId;
    this._activityId = e.detail.activityId;
  }

  private _onDescriptionInput(e: Event) {
    const textarea = e.target as HTMLTextAreaElement;
    this._description = textarea.value;
  }

  private _toggleCollapse() {
    this._collapsed = !this._collapsed;
  }

  render() {
    return html`
      <div class="widget-container">
        <div class="widget-header">
          <span class="widget-title">Kimai</span>
          <div class="widget-controls">
            <button
              class="widget-btn"
              @click=${this._toggleCollapse}
              title=${this._collapsed ? 'Expand' : 'Collapse'}
            >
              ${this._collapsed ? '+' : '-'}
            </button>
          </div>
        </div>

        <div class="widget-body ${this._collapsed ? 'collapsed' : ''}">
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
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'kimai-widget': KimaiWidget;
  }
}
