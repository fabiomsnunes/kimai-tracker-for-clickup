/**
 * URL pattern manager component — allows users to view, delete, and
 * propagate (inherit upstream) stored URL tracking patterns.
 */

import { sendMessage } from '~/lib/messages';
import { generatePatterns } from '~/lib/patterns/matcher';
import type { UrlPatternEntry } from '~/lib/patterns/types';

export class KimaiPatternManager extends HTMLElement {
  private _patterns: UrlPatternEntry[] = [];
  private _expandedPattern: string | null = null;
  private _statusMessage = '';
  private _statusType: 'success' | 'error' = 'success';

  // DOM references
  private _shadow: ShadowRoot;
  private _patternList!: HTMLDivElement;
  private _statusEl!: HTMLDivElement;

  constructor() {
    super();
    this._shadow = this.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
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

      .template-override {
        margin-top: 8px;
        padding: 10px;
        background: #fefce8;
        border: 1px solid #fde68a;
        border-radius: 6px;
      }

      .template-override-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 6px;
      }

      .template-override-label {
        font-size: 11px;
        color: #92400e;
        font-weight: 500;
      }

      .template-override input {
        width: 100%;
        padding: 6px 8px;
        border: 1px solid #fde68a;
        border-radius: 4px;
        font-family: 'SF Mono', 'Fira Code', 'Fira Mono', Menlo, Consolas, monospace;
        font-size: 12px;
        color: #1e293b;
        background: #fff;
      }

      .template-override input:focus {
        outline: none;
        border-color: #f59e0b;
        box-shadow: 0 0 0 2px rgba(245, 158, 11, 0.15);
      }

      .template-override input::placeholder {
        color: #94a3b8;
        font-style: italic;
      }

      .template-override-actions {
        display: flex;
        gap: 6px;
        margin-top: 6px;
      }

      .btn-save-template {
        background: #fef3c7;
        color: #92400e;
        border: 1px solid #fde68a;
      }

      .btn-save-template:hover {
        background: #fde68a;
      }

      .btn-clear-template {
        background: #fef2f2;
        color: #dc2626;
        border: 1px solid #fecaca;
      }

      .btn-clear-template:hover {
        background: #fee2e2;
      }

      .template-badge {
        display: inline-block;
        font-size: 10px;
        color: #92400e;
        background: #fef3c7;
        padding: 1px 6px;
        border-radius: 8px;
        margin-left: 6px;
        white-space: nowrap;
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

      .status-message.hidden {
        display: none;
      }
    `;
    this._shadow.appendChild(style);

    // Section title
    const sectionTitle = document.createElement('div');
    sectionTitle.className = 'section-title';
    const titleSpan = document.createElement('span');
    titleSpan.textContent = 'URL Pattern Settings';
    sectionTitle.appendChild(titleSpan);
    this._shadow.appendChild(sectionTitle);

    // Pattern list
    this._patternList = document.createElement('div');
    this._patternList.className = 'pattern-list';
    this._shadow.appendChild(this._patternList);

    // Status message
    this._statusEl = document.createElement('div');
    this._statusEl.className = 'status-message hidden';
    this._shadow.appendChild(this._statusEl);
  }

  async connectedCallback() {
    await this._loadPatterns();
  }

  private async _loadPatterns() {
    const result = await sendMessage({ type: 'GetUrlPatterns' });
    if (result.data) {
      // Sort by pattern alphabetically for stable display
      this._patterns = [...result.data].sort((a, b) => a.pattern.localeCompare(b.pattern));
    }
    this._render();
  }

  private async _deletePattern(pattern: string) {
    this._statusMessage = '';
    const result = await sendMessage({ type: 'DeleteUrlPattern', pattern });
    if (result.error) {
      this._statusType = 'error';
      this._statusMessage = `Failed to delete: ${result.error}`;
      this._renderStatus();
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
      this._renderStatus();
    } else {
      this._statusType = 'success';
      this._statusMessage = `Copied settings to: ${targetPattern}`;
      this._expandedPattern = null;
      await this._loadPatterns();
    }
  }

  private async _updateDescriptionTemplate(pattern: string, template: string) {
    this._statusMessage = '';
    const result = await sendMessage({
      type: 'UpdatePatternDescriptionTemplate',
      pattern,
      descriptionTemplate: template,
    });
    if (result.error) {
      this._statusType = 'error';
      this._statusMessage = `Failed to update template: ${result.error}`;
      this._renderStatus();
    } else {
      this._statusType = 'success';
      this._statusMessage = template
        ? `Description template saved for: ${pattern}`
        : `Description template override cleared for: ${pattern}`;
      await this._loadPatterns();
    }
  }

  private _toggleInherit(pattern: string) {
    this._expandedPattern = this._expandedPattern === pattern ? null : pattern;
    this._renderPatternList();
  }

  /**
   * Compute the upstream (less specific) URL patterns that settings
   * could be inherited to.
   */
  private _getUpstreamTargets(pattern: string): string[] {
    return generatePatterns(pattern);
  }

  private _formatDate(isoString: string): string {
    try {
      return new Date(isoString).toLocaleString();
    } catch {
      return isoString;
    }
  }

  private _buildPatternCard(entry: UrlPatternEntry): HTMLDivElement {
    const { pattern, settings, lastUsed } = entry;
    const isExpanded = this._expandedPattern === pattern;
    const upstreamTargets = isExpanded ? this._getUpstreamTargets(pattern) : [];
    const existingPatterns = new Set(this._patterns.map((p) => p.pattern));

    const card = document.createElement('div');
    card.className = 'pattern-card';

    // Header
    const header = document.createElement('div');
    header.className = 'pattern-header';
    const urlSpan = document.createElement('span');
    urlSpan.className = 'pattern-url';
    urlSpan.textContent = pattern;
    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'btn-danger btn-small';
    deleteBtn.title = 'Delete this pattern';
    deleteBtn.textContent = 'Delete';
    deleteBtn.addEventListener('click', () => void this._deletePattern(pattern));
    header.appendChild(urlSpan);
    header.appendChild(deleteBtn);
    card.appendChild(header);

    // Settings line: Customer -> Project -> Activity
    const settingsDiv = document.createElement('div');
    settingsDiv.className = 'pattern-settings';

    const customerLabel = document.createElement('span');
    customerLabel.className = 'label';
    customerLabel.textContent = 'Customer';
    const customerValue = document.createElement('span');
    customerValue.className = 'value';
    customerValue.textContent = settings.customerName;

    const arrow1 = document.createTextNode(' \u00A0\u2192\u00A0 ');

    const projectLabel = document.createElement('span');
    projectLabel.className = 'label';
    projectLabel.textContent = 'Project';
    const projectValue = document.createElement('span');
    projectValue.className = 'value';
    projectValue.textContent = settings.projectName;

    const arrow2 = document.createTextNode(' \u00A0\u2192\u00A0 ');

    const activityLabel = document.createElement('span');
    activityLabel.className = 'label';
    activityLabel.textContent = 'Activity';
    const activityValue = document.createElement('span');
    activityValue.className = 'value';
    activityValue.textContent = settings.activityName;

    settingsDiv.appendChild(customerLabel);
    settingsDiv.appendChild(customerValue);
    settingsDiv.appendChild(arrow1);
    settingsDiv.appendChild(projectLabel);
    settingsDiv.appendChild(projectValue);
    settingsDiv.appendChild(arrow2);
    settingsDiv.appendChild(activityLabel);
    settingsDiv.appendChild(activityValue);
    card.appendChild(settingsDiv);

    // Meta
    const metaDiv = document.createElement('div');
    metaDiv.className = 'pattern-meta';
    metaDiv.appendChild(document.createTextNode(`Last used: ${this._formatDate(lastUsed)}`));
    if (entry.descriptionTemplate) {
      const badge = document.createElement('span');
      badge.className = 'template-badge';
      badge.textContent = 'custom template';
      metaDiv.appendChild(badge);
    }
    card.appendChild(metaDiv);

    // Description template override section
    const templateSection = document.createElement('div');
    templateSection.className = 'template-override';

    const templateHeader = document.createElement('div');
    templateHeader.className = 'template-override-header';
    const templateLabel = document.createElement('span');
    templateLabel.className = 'template-override-label';
    templateLabel.textContent = 'Description template override';
    templateHeader.appendChild(templateLabel);
    templateSection.appendChild(templateHeader);

    const templateInput = document.createElement('input');
    templateInput.type = 'text';
    templateInput.placeholder = 'Use global template (no override)';
    templateInput.value = entry.descriptionTemplate ?? '';
    templateSection.appendChild(templateInput);

    const templateActions = document.createElement('div');
    templateActions.className = 'template-override-actions';

    const saveTemplateBtn = document.createElement('button');
    saveTemplateBtn.className = 'btn-save-template btn-small';
    saveTemplateBtn.textContent = 'Save';
    saveTemplateBtn.disabled = true;
    saveTemplateBtn.addEventListener('click', () => {
      void this._updateDescriptionTemplate(pattern, templateInput.value.trim());
    });
    templateActions.appendChild(saveTemplateBtn);

    if (entry.descriptionTemplate) {
      const clearTemplateBtn = document.createElement('button');
      clearTemplateBtn.className = 'btn-clear-template btn-small';
      clearTemplateBtn.textContent = 'Clear override';
      clearTemplateBtn.addEventListener('click', () => {
        void this._updateDescriptionTemplate(pattern, '');
      });
      templateActions.appendChild(clearTemplateBtn);
    }

    templateSection.appendChild(templateActions);

    templateInput.addEventListener('input', () => {
      const hasChanged = templateInput.value.trim() !== (entry.descriptionTemplate ?? '');
      saveTemplateBtn.disabled = !hasChanged;
    });

    card.appendChild(templateSection);

    // Actions
    const actionsDiv = document.createElement('div');
    actionsDiv.className = 'pattern-actions';
    const inheritBtn = document.createElement('button');
    inheritBtn.className = 'btn-secondary btn-small btn-icon';
    inheritBtn.textContent = isExpanded ? 'Cancel' : 'Inherit upstream';
    inheritBtn.addEventListener('click', () => this._toggleInherit(pattern));
    actionsDiv.appendChild(inheritBtn);
    card.appendChild(actionsDiv);

    // Inherit section (expanded)
    if (isExpanded) {
      const inheritSection = document.createElement('div');
      inheritSection.className = 'inherit-section';

      if (upstreamTargets.length > 0) {
        const inheritLabel = document.createElement('div');
        inheritLabel.className = 'inherit-label';
        inheritLabel.textContent = 'Copy settings to a parent pattern:';
        inheritSection.appendChild(inheritLabel);

        const targetsDiv = document.createElement('div');
        targetsDiv.className = 'inherit-targets';

        for (const target of upstreamTargets) {
          const targetRow = document.createElement('div');
          targetRow.className = 'inherit-target';

          const targetUrl = document.createElement('span');
          targetUrl.className = 'inherit-target-url';
          targetUrl.textContent = target;
          targetRow.appendChild(targetUrl);

          if (existingPatterns.has(target)) {
            const badge = document.createElement('span');
            badge.className = 'exists-badge';
            badge.textContent = 'exists';
            targetRow.appendChild(badge);
          }

          const copyBtn = document.createElement('button');
          copyBtn.className = 'btn-copy btn-small';
          copyBtn.textContent = existingPatterns.has(target) ? 'Overwrite' : 'Copy';
          copyBtn.addEventListener('click', () => void this._copyUpstream(pattern, target));
          targetRow.appendChild(copyBtn);

          targetsDiv.appendChild(targetRow);
        }

        inheritSection.appendChild(targetsDiv);
      } else {
        const inheritLabel = document.createElement('div');
        inheritLabel.className = 'inherit-label';
        inheritLabel.textContent =
          'This pattern is already at the domain root. No upstream patterns available.';
        inheritSection.appendChild(inheritLabel);
      }

      card.appendChild(inheritSection);
    }

    return card;
  }

  private _renderPatternList() {
    // Clear and rebuild
    while (this._patternList.firstChild) {
      this._patternList.removeChild(this._patternList.firstChild);
    }

    if (this._patterns.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'No URL patterns stored yet. Start tracking an item to create one.';
      this._patternList.appendChild(empty);
    } else {
      for (const p of this._patterns) {
        this._patternList.appendChild(this._buildPatternCard(p));
      }
    }
  }

  private _renderStatus() {
    if (this._statusMessage) {
      this._statusEl.className = `status-message ${this._statusType}`;
      this._statusEl.textContent = this._statusMessage;
    } else {
      this._statusEl.className = 'status-message hidden';
      this._statusEl.textContent = '';
    }
  }

  private _render() {
    this._renderPatternList();
    this._renderStatus();
  }
}

if (
  typeof customElements !== 'undefined' &&
  customElements !== null &&
  !customElements.get('kimai-pattern-manager')
) {
  customElements.define('kimai-pattern-manager', KimaiPatternManager);
}

declare global {
  interface HTMLElementTagNameMap {
    'kimai-pattern-manager': KimaiPatternManager;
  }
}
