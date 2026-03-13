/**
 * Description template editor component — allows users to configure
 * the global description template used when starting issue-based tracking.
 *
 * The template uses `{{ variable }}` interpolation with these variables:
 * - `{{ issueId }}`    — Issue/task identifier extracted from the page
 * - `{{ issueTitle }}` — Issue/task title extracted from the page
 * - `{{ pageUrl }}`    — Full URL of the page where tracking was started
 *
 * Vanilla HTMLElement implementation (no Lit dependency).
 */

import { descriptionTemplate } from '~/lib/storage';
import {
  DEFAULT_DESCRIPTION_TEMPLATE,
  TEMPLATE_VARIABLE_NAMES,
  renderDescriptionTemplate,
} from '~/lib/templates';
import type { DescriptionTemplateVars } from '~/lib/templates';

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

  .template-input {
    width: 100%;
    padding: 8px 10px;
    border: 1px solid #d1d5db;
    border-radius: 6px;
    font-family: 'SF Mono', 'Fira Code', 'Fira Mono', Menlo, Consolas, monospace;
    font-size: 13px;
    color: #1e293b;
    background: #fff;
    resize: none;
    line-height: 1.5;
  }

  .template-input:focus {
    outline: none;
    border-color: #3b82f6;
    box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.15);
  }

  .variables {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 8px;
    margin-bottom: 12px;
  }

  .variable-chip {
    display: inline-block;
    padding: 2px 8px;
    background: #eff6ff;
    color: #1d4ed8;
    border: 1px solid #bfdbfe;
    border-radius: 4px;
    font-family: 'SF Mono', 'Fira Code', 'Fira Mono', Menlo, Consolas, monospace;
    font-size: 11px;
    cursor: pointer;
    user-select: none;
    transition: background-color 0.15s ease;
  }

  .variable-chip:hover {
    background: #dbeafe;
  }

  .preview-label {
    font-size: 11px;
    font-weight: 600;
    color: #64748b;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    margin-bottom: 4px;
  }

  .preview {
    padding: 8px 10px;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    font-size: 12px;
    color: #334155;
    line-height: 1.5;
    word-break: break-all;
    min-height: 32px;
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
// Example variables used for the live preview
// ---------------------------------------------------------------------------

const PREVIEW_VARS: DescriptionTemplateVars = {
  issueId: '#5861 in kimai/kimai',
  issueTitle: 'Mandatory sub-activities (multi-select) depending on role or team',
  pageUrl: 'https://github.com/kimai/kimai/issues/5861',
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export class KimaiDescriptionTemplate extends HTMLElement {
  private _shadow: ShadowRoot;
  private _templateInput!: HTMLTextAreaElement;
  private _previewEl!: HTMLDivElement;
  private _saveBtn!: HTMLButtonElement;
  private _resetBtn!: HTMLButtonElement;
  private _statusEl!: HTMLDivElement;

  private _savedValue = DEFAULT_DESCRIPTION_TEMPLATE;
  private _unwatch: (() => void) | null = null;

  constructor() {
    super();
    this._shadow = this.attachShadow({ mode: 'open' });
  }

  connectedCallback(): void {
    this._render();
    void this._load();

    // Watch for external changes (e.g. import or other tab)
    this._unwatch = descriptionTemplate.watch((value) => {
      this._savedValue = value;
      this._templateInput.value = value;
      this._updatePreview();
      this._updateSaveButton();
    });
  }

  disconnectedCallback(): void {
    if (this._unwatch) {
      this._unwatch();
      this._unwatch = null;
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
    title.textContent = 'Description Template';
    this._shadow.appendChild(title);

    // Description
    const desc = document.createElement('div');
    desc.className = 'description';
    desc.textContent =
      'Customise how descriptions are generated when tracking issues. ' +
      'Use {{ variable }} placeholders that will be replaced with actual values. ' +
      'Click a variable chip below to insert it at the cursor position.';
    this._shadow.appendChild(desc);

    // Template input
    this._templateInput = document.createElement('textarea');
    this._templateInput.className = 'template-input';
    this._templateInput.rows = 2;
    this._templateInput.spellcheck = false;
    this._templateInput.value = this._savedValue;
    this._templateInput.addEventListener('input', () => {
      this._updatePreview();
      this._updateSaveButton();
    });
    this._shadow.appendChild(this._templateInput);

    // Variable chips
    const varsContainer = document.createElement('div');
    varsContainer.className = 'variables';
    for (const varName of TEMPLATE_VARIABLE_NAMES) {
      const chip = document.createElement('span');
      chip.className = 'variable-chip';
      chip.textContent = `{{ ${varName} }}`;
      chip.title = `Insert {{ ${varName} }} at cursor`;
      chip.addEventListener('click', () => this._insertVariable(varName));
      varsContainer.appendChild(chip);
    }
    this._shadow.appendChild(varsContainer);

    // Preview label
    const previewLabel = document.createElement('div');
    previewLabel.className = 'preview-label';
    previewLabel.textContent = 'Preview';
    this._shadow.appendChild(previewLabel);

    // Preview
    this._previewEl = document.createElement('div');
    this._previewEl.className = 'preview';
    this._shadow.appendChild(this._previewEl);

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
      this._templateInput.value = DEFAULT_DESCRIPTION_TEMPLATE;
      this._updatePreview();
      this._updateSaveButton();
    });
    actions.appendChild(this._resetBtn);

    this._shadow.appendChild(actions);

    // Status message
    this._statusEl = document.createElement('div');
    this._statusEl.className = 'status-message';
    this._statusEl.style.display = 'none';
    this._shadow.appendChild(this._statusEl);

    this._updatePreview();
  }

  // -------------------------------------------------------------------------
  // Logic
  // -------------------------------------------------------------------------

  private async _load(): Promise<void> {
    const value = await descriptionTemplate.getValue();
    this._savedValue = value;
    this._templateInput.value = value;
    this._updatePreview();
    this._updateSaveButton();
  }

  private async _save(): Promise<void> {
    const value = this._templateInput.value;
    try {
      await descriptionTemplate.setValue(value);
      this._savedValue = value;
      this._updateSaveButton();
      this._showStatus('Template saved.', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      this._showStatus(`Failed to save: ${msg}`, 'error');
    }
  }

  private _insertVariable(varName: string): void {
    const token = `{{ ${varName} }}`;
    const start = this._templateInput.selectionStart;
    const end = this._templateInput.selectionEnd;
    const value = this._templateInput.value;
    this._templateInput.value = value.slice(0, start) + token + value.slice(end);
    const newPos = start + token.length;
    this._templateInput.setSelectionRange(newPos, newPos);
    this._templateInput.focus();
    this._updatePreview();
    this._updateSaveButton();
  }

  private _updatePreview(): void {
    const template = this._templateInput.value;
    const rendered = renderDescriptionTemplate(template, PREVIEW_VARS);
    this._previewEl.textContent = rendered || '(empty)';
  }

  private _updateSaveButton(): void {
    const hasChanged = this._templateInput.value !== this._savedValue;
    this._saveBtn.disabled = !hasChanged;
  }

  private _showStatus(message: string, type: 'success' | 'error'): void {
    this._statusEl.textContent = message;
    this._statusEl.className = `status-message ${type}`;
    this._statusEl.style.display = '';
    setTimeout(() => {
      this._statusEl.style.display = 'none';
    }, 3000);
  }
}

// ---------------------------------------------------------------------------
// Custom element registration
// ---------------------------------------------------------------------------

customElements.define('kimai-description-template', KimaiDescriptionTemplate);
