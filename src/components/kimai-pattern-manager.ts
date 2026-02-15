/**
 * URL pattern manager component — allows users to view, delete, and
 * propagate (inherit upstream) stored URL tracking patterns.
 */

import { LitElement, html, css, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import { sendMessage } from '~/lib/messages';
import { generatePatterns } from '~/lib/patterns/matcher';
import type { UrlPatternEntry } from '~/lib/patterns/types';

@customElement('kimai-pattern-manager')
export class KimaiPatternManager extends LitElement {
  static styles = css`
    :host {
      display: block;
    }

    .section-title {
      font-size: 15px;
      font-weight: 600;
      color: #1e293b;
      margin-bottom: 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .pattern-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .pattern-card {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 14px;
      transition: border-color 0.15s ease;
    }

    .pattern-card:hover {
      border-color: #cbd5e1;
    }

    .pattern-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 8px;
    }

    .pattern-url {
      font-size: 13px;
      font-weight: 600;
      color: #1e293b;
      word-break: break-all;
      line-height: 1.4;
    }

    .pattern-settings {
      font-size: 12px;
      color: #64748b;
      line-height: 1.5;
      margin-bottom: 8px;
    }

    .pattern-settings .label {
      color: #94a3b8;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }

    .pattern-settings .value {
      color: #334155;
    }

    .pattern-meta {
      font-size: 11px;
      color: #94a3b8;
      margin-bottom: 10px;
    }

    .pattern-actions {
      display: flex;
      gap: 8px;
      align-items: center;
      flex-wrap: wrap;
    }

    button {
      padding: 4px 12px;
      border: none;
      border-radius: 4px;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      transition: background-color 0.15s ease;
    }

    .btn-danger {
      background: #fef2f2;
      color: #dc2626;
      border: 1px solid #fecaca;
    }

    .btn-danger:hover {
      background: #fee2e2;
    }

    .btn-secondary {
      background: #e2e8f0;
      color: #334155;
    }

    .btn-secondary:hover {
      background: #cbd5e1;
    }

    .btn-small {
      padding: 2px 8px;
      font-size: 11px;
    }

    .btn-icon {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .inherit-section {
      margin-top: 8px;
      padding: 10px;
      background: #f0f9ff;
      border: 1px solid #bfdbfe;
      border-radius: 6px;
    }

    .inherit-label {
      font-size: 11px;
      color: #2563eb;
      font-weight: 500;
      margin-bottom: 6px;
    }

    .inherit-targets {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .inherit-target {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 4px 8px;
      background: white;
      border: 1px solid #e2e8f0;
      border-radius: 4px;
      font-size: 12px;
    }

    .inherit-target-url {
      color: #475569;
      word-break: break-all;
      flex: 1;
    }

    .inherit-target .exists-badge {
      font-size: 10px;
      color: #d97706;
      background: #fef3c7;
      padding: 1px 6px;
      border-radius: 8px;
      white-space: nowrap;
    }

    .btn-copy {
      background: #dbeafe;
      color: #2563eb;
      border: 1px solid #bfdbfe;
      white-space: nowrap;
    }

    .btn-copy:hover {
      background: #bfdbfe;
    }

    .empty-state {
      text-align: center;
      padding: 20px;
      color: #94a3b8;
      font-size: 13px;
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
  `;

  @state() private _patterns: UrlPatternEntry[] = [];
  @state() private _expandedPattern: string | null = null;
  @state() private _statusMessage = '';
  @state() private _statusType: 'success' | 'error' = 'success';

  override async connectedCallback() {
    super.connectedCallback();
    await this._loadPatterns();
  }

  private async _loadPatterns() {
    const result = await sendMessage({ type: 'GetUrlPatterns' });
    if (result.data) {
      // Sort by pattern alphabetically for stable display
      this._patterns = [...result.data].sort((a, b) => a.pattern.localeCompare(b.pattern));
    }
  }

  private async _deletePattern(pattern: string) {
    this._statusMessage = '';
    const result = await sendMessage({ type: 'DeleteUrlPattern', pattern });
    if (result.error) {
      this._statusType = 'error';
      this._statusMessage = `Failed to delete: ${result.error}`;
    } else {
      this._statusType = 'success';
      this._statusMessage = `Deleted pattern: ${pattern}`;
      this._expandedPattern = null;
      await this._loadPatterns();
    }
  }

  private async _copyUpstream(sourcePattern: string, targetPattern: string) {
    this._statusMessage = '';
    const result = await sendMessage({
      type: 'CopyUrlPatternUp',
      pattern: sourcePattern,
      targetPattern,
    });
    if (result.error) {
      this._statusType = 'error';
      this._statusMessage = `Failed to copy: ${result.error}`;
    } else {
      this._statusType = 'success';
      this._statusMessage = `Copied settings to: ${targetPattern}`;
      this._expandedPattern = null;
      await this._loadPatterns();
    }
  }

  private _toggleInherit(pattern: string) {
    this._expandedPattern = this._expandedPattern === pattern ? null : pattern;
  }

  /**
   * Compute the upstream (less specific) URL patterns that settings
   * could be inherited to. Uses generatePatterns on the stored pattern
   * itself — since the stored pattern looks like "https://host/path",
   * generatePatterns removes segments from the right, producing all
   * valid parent patterns.
   */
  private _getUpstreamTargets(pattern: string): string[] {
    // generatePatterns strips the last segment and walks up.
    // For pattern "https://host/a/b/c", it produces:
    //   ["https://host/a/b", "https://host/a", "https://host"]
    // All of these are valid upstream targets.
    return generatePatterns(pattern);
  }

  private _formatDate(isoString: string): string {
    try {
      return new Date(isoString).toLocaleString();
    } catch {
      return isoString;
    }
  }

  private _renderPattern(entry: UrlPatternEntry) {
    const { pattern, settings, lastUsed } = entry;
    const isExpanded = this._expandedPattern === pattern;
    const upstreamTargets = isExpanded ? this._getUpstreamTargets(pattern) : [];
    const existingPatterns = new Set(this._patterns.map((p) => p.pattern));

    return html`
      <div class="pattern-card">
        <div class="pattern-header">
          <span class="pattern-url">${pattern}</span>
          <button
            class="btn-danger btn-small"
            title="Delete this pattern"
            @click=${() => this._deletePattern(pattern)}
          >
            Delete
          </button>
        </div>

        <div class="pattern-settings">
          <span class="label">Customer</span>
          <span class="value">${settings.customerName}</span>
          &nbsp;&rarr;&nbsp;
          <span class="label">Project</span>
          <span class="value">${settings.projectName}</span>
          &nbsp;&rarr;&nbsp;
          <span class="label">Activity</span>
          <span class="value">${settings.activityName}</span>
        </div>

        <div class="pattern-meta">Last used: ${this._formatDate(lastUsed)}</div>

        <div class="pattern-actions">
          ${upstreamTargets.length > 0
            ? html`
                <button
                  class="btn-secondary btn-small btn-icon"
                  @click=${() => this._toggleInherit(pattern)}
                >
                  ${isExpanded ? 'Cancel' : 'Inherit upstream'}
                </button>
              `
            : html`
                <button
                  class="btn-secondary btn-small btn-icon"
                  @click=${() => this._toggleInherit(pattern)}
                >
                  Inherit upstream
                </button>
              `}
        </div>

        ${isExpanded && upstreamTargets.length > 0
          ? html`
              <div class="inherit-section">
                <div class="inherit-label">Copy settings to a parent pattern:</div>
                <div class="inherit-targets">
                  ${upstreamTargets.map(
                    (target) => html`
                      <div class="inherit-target">
                        <span class="inherit-target-url">${target}</span>
                        ${existingPatterns.has(target)
                          ? html`<span class="exists-badge">exists</span>`
                          : nothing}
                        <button
                          class="btn-copy btn-small"
                          @click=${() => this._copyUpstream(pattern, target)}
                        >
                          ${existingPatterns.has(target) ? 'Overwrite' : 'Copy'}
                        </button>
                      </div>
                    `,
                  )}
                </div>
              </div>
            `
          : nothing}
        ${isExpanded && upstreamTargets.length === 0
          ? html`
              <div class="inherit-section">
                <div class="inherit-label">
                  This pattern is already at the domain root. No upstream patterns available.
                </div>
              </div>
            `
          : nothing}
      </div>
    `;
  }

  render() {
    return html`
      <div class="section-title">
        <span>URL Pattern Settings</span>
      </div>

      <div class="pattern-list">
        ${this._patterns.length === 0
          ? html`<div class="empty-state">
              No URL patterns stored yet. Start tracking an item to create one.
            </div>`
          : this._patterns.map((p) => this._renderPattern(p))}
      </div>

      ${this._statusMessage
        ? html`<div class="status-message ${this._statusType}">${this._statusMessage}</div>`
        : nothing}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'kimai-pattern-manager': KimaiPatternManager;
  }
}
