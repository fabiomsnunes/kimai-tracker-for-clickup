/**
 * Debug profile editor component — a YAML editor with live validation,
 * domain input, and template generation for creating/testing profiles locally.
 *
 * Only visible when debug mode is enabled.
 */

import { sendMessage } from '~/lib/messages';
import { parseProfileYaml } from '~/lib/profiles/parser';

const PROFILE_TEMPLATE = `# Debug Profile — edit this YAML to test CSS selectors
# This profile is only active when debug mode is enabled.

id: debug
name: Debug Profile
platform: Custom
platformVersion: "1.0"
profileVersion: "1.0.0"
description: Local debug profile for testing CSS selectors.

domains:
  - example.com

selectors:
  # Gate: if this selector matches, the page has trackable items
  isSupported: ".issue-title"

  # Selector for the issue/task ID text
  issueId: ".issue-id"

  # Selector for the issue/task title text
  issueTitle: ".issue-title"

  # (Optional) Container wrapping a single trackable item
  # itemContainer: ".issue-row"

  # (Optional) Element next to which the tracking widget is injected
  # widgetAnchor: ".issue-actions"
`;

export class KimaiDebugProfileEditor extends HTMLElement {
  private _yaml = '';
  private _domain = '';
  private _saving = false;
  private _validationMessage = '';
  private _validationType: 'error' | 'success' | 'info' = 'info';
  private _parsedSelectors: Record<string, string> | null = null;

  // DOM references
  private _shadow: ShadowRoot;
  private _domainInput!: HTMLInputElement;
  private _yamlTextarea!: HTMLTextAreaElement;
  private _validationEl!: HTMLDivElement;
  private _selectorPreview!: HTMLDivElement;
  private _saveBtn!: HTMLButtonElement;
  private _templateBtn!: HTMLButtonElement;
  private _clearBtn!: HTMLButtonElement;

  constructor() {
    super();
    this._shadow = this.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      :host {
        display: block;
        max-width: 520px;
        width: 100%;
      }

      .card {
        background: white;
        border-radius: 12px;
        box-shadow:
          0 1px 3px rgba(0, 0, 0, 0.08),
          0 4px 16px rgba(0, 0, 0, 0.04);
        overflow: hidden;
        border: 2px solid #f59e0b;
      }

      .card-header {
        background: #78350f;
        color: white;
        padding: 16px 20px;
      }

      .card-title {
        font-size: 18px;
        font-weight: 600;
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .debug-badge {
        background: #f59e0b;
        color: #78350f;
        font-size: 10px;
        font-weight: 700;
        padding: 2px 6px;
        border-radius: 4px;
        text-transform: uppercase;
        letter-spacing: 0.5px;
      }

      .card-subtitle {
        font-size: 12px;
        color: #d6a756;
        margin-top: 4px;
      }

      .card-body {
        padding: 20px;
        display: flex;
        flex-direction: column;
        gap: 16px;
      }

      .field {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      label {
        font-size: 13px;
        font-weight: 500;
        color: #334155;
      }

      .hint {
        font-size: 11px;
        color: #94a3b8;
      }

      input {
        padding: 8px 12px;
        border: 1px solid #cbd5e1;
        border-radius: 6px;
        font-size: 14px;
        font-family: inherit;
      }

      input:focus {
        outline: none;
        border-color: #f59e0b;
        box-shadow: 0 0 0 2px rgba(245, 158, 11, 0.2);
      }

      .yaml-editor {
        width: 100%;
        min-height: 320px;
        padding: 10px 12px;
        border: 1px solid #cbd5e1;
        border-radius: 6px;
        font-size: 13px;
        font-family: 'Cascadia Code', 'Fira Code', 'JetBrains Mono', 'Consolas', monospace;
        line-height: 1.5;
        resize: vertical;
        tab-size: 2;
        box-sizing: border-box;
      }

      .yaml-editor:focus {
        outline: none;
        border-color: #f59e0b;
        box-shadow: 0 0 0 2px rgba(245, 158, 11, 0.2);
      }

      .yaml-editor.has-error {
        border-color: #dc2626;
        box-shadow: 0 0 0 2px rgba(220, 38, 38, 0.15);
      }

      .yaml-editor.is-valid {
        border-color: #16a34a;
        box-shadow: 0 0 0 2px rgba(22, 163, 74, 0.15);
      }

      .validation {
        padding: 8px 12px;
        border-radius: 6px;
        font-size: 12px;
        font-family: 'Cascadia Code', 'Fira Code', monospace;
        white-space: pre-wrap;
        word-break: break-word;
      }

      .validation.error {
        background: #fef2f2;
        color: #dc2626;
        border: 1px solid #fecaca;
      }

      .validation.success {
        background: #f0fdf4;
        color: #16a34a;
        border: 1px solid #bbf7d0;
      }

      .validation.info {
        background: #f0f9ff;
        color: #2563eb;
        border: 1px solid #bfdbfe;
      }

      .validation.hidden {
        display: none;
      }

      .actions {
        display: flex;
        gap: 10px;
        flex-wrap: wrap;
        padding-top: 4px;
      }

      button {
        padding: 8px 18px;
        border: none;
        border-radius: 6px;
        font-size: 13px;
        font-weight: 500;
        cursor: pointer;
        transition: background-color 0.15s ease;
      }

      .btn-primary {
        background: #f59e0b;
        color: #78350f;
      }

      .btn-primary:hover {
        background: #d97706;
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

      .btn-danger {
        background: #fef2f2;
        color: #dc2626;
        border: 1px solid #fecaca;
      }

      .btn-danger:hover {
        background: #fee2e2;
      }

      .selector-preview {
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        border-radius: 6px;
        padding: 12px;
        font-size: 12px;
      }

      .selector-preview.hidden {
        display: none;
      }

      .selector-preview dt {
        font-weight: 600;
        color: #475569;
        margin-top: 8px;
      }

      .selector-preview dt:first-child {
        margin-top: 0;
      }

      .selector-preview dd {
        color: #64748b;
        font-family: 'Cascadia Code', 'Fira Code', monospace;
        margin: 2px 0 0 0;
      }
    `;
    this._shadow.appendChild(style);

    // Build DOM structure
    const card = document.createElement('div');
    card.className = 'card';

    // Card header
    const cardHeader = document.createElement('div');
    cardHeader.className = 'card-header';
    const cardTitle = document.createElement('div');
    cardTitle.className = 'card-title';
    cardTitle.textContent = 'Debug Profile Editor';
    const debugBadge = document.createElement('span');
    debugBadge.className = 'debug-badge';
    debugBadge.textContent = 'Debug';
    cardTitle.appendChild(debugBadge);
    const cardSubtitle = document.createElement('div');
    cardSubtitle.className = 'card-subtitle';
    cardSubtitle.textContent =
      'Edit YAML and test CSS selectors locally before publishing a profile';
    cardHeader.appendChild(cardTitle);
    cardHeader.appendChild(cardSubtitle);
    card.appendChild(cardHeader);

    // Card body
    const cardBody = document.createElement('div');
    cardBody.className = 'card-body';

    // Domain field
    const domainField = document.createElement('div');
    domainField.className = 'field';
    const domainLabel = document.createElement('label');
    domainLabel.setAttribute('for', 'debug-domain');
    domainLabel.textContent = 'Match Domain';
    this._domainInput = document.createElement('input');
    this._domainInput.id = 'debug-domain';
    this._domainInput.type = 'text';
    this._domainInput.placeholder = 'e.g. gitlab.example.com';
    this._domainInput.addEventListener('input', this._onDomainInput.bind(this));
    const domainHint = document.createElement('span');
    domainHint.className = 'hint';
    domainHint.textContent =
      'The hostname to apply this debug profile to (overrides installed profiles)';
    domainField.appendChild(domainLabel);
    domainField.appendChild(this._domainInput);
    domainField.appendChild(domainHint);
    cardBody.appendChild(domainField);

    // YAML editor field
    const yamlField = document.createElement('div');
    yamlField.className = 'field';
    const yamlLabel = document.createElement('label');
    yamlLabel.textContent = 'Profile YAML';
    this._yamlTextarea = document.createElement('textarea');
    this._yamlTextarea.className = 'yaml-editor';
    this._yamlTextarea.spellcheck = false;
    this._yamlTextarea.addEventListener('input', this._onYamlInput.bind(this));
    this._yamlTextarea.addEventListener('keydown', this._onYamlKeydown.bind(this));
    yamlField.appendChild(yamlLabel);
    yamlField.appendChild(this._yamlTextarea);
    cardBody.appendChild(yamlField);

    // Validation message
    this._validationEl = document.createElement('div');
    this._validationEl.className = 'validation hidden';
    cardBody.appendChild(this._validationEl);

    // Selector preview
    this._selectorPreview = document.createElement('div');
    this._selectorPreview.className = 'selector-preview hidden';
    cardBody.appendChild(this._selectorPreview);

    // Actions
    const actions = document.createElement('div');
    actions.className = 'actions';

    this._saveBtn = document.createElement('button');
    this._saveBtn.className = 'btn-primary';
    this._saveBtn.textContent = 'Save Debug Profile';
    this._saveBtn.addEventListener('click', () => void this._save());

    this._templateBtn = document.createElement('button');
    this._templateBtn.className = 'btn-secondary';
    this._templateBtn.textContent = 'Load Template';
    this._templateBtn.addEventListener('click', () => this._loadTemplate());

    this._clearBtn = document.createElement('button');
    this._clearBtn.className = 'btn-danger';
    this._clearBtn.textContent = 'Clear';
    this._clearBtn.addEventListener('click', () => void this._clear());

    actions.appendChild(this._saveBtn);
    actions.appendChild(this._templateBtn);
    actions.appendChild(this._clearBtn);
    cardBody.appendChild(actions);

    card.appendChild(cardBody);
    this._shadow.appendChild(card);
  }

  async connectedCallback() {
    const yamlResult = await sendMessage({ type: 'GetDebugProfile' });
    if (yamlResult.data !== undefined) {
      this._yaml = yamlResult.data;
    }
    if (!this._yaml) {
      this._yaml = PROFILE_TEMPLATE;
    }

    const domainResult = await sendMessage({ type: 'GetDebugMatchDomain' });
    if (domainResult.data !== undefined) {
      this._domain = domainResult.data;
    }

    this._yamlTextarea.value = this._yaml;
    this._domainInput.value = this._domain;

    // Run initial validation
    this._validate();
    this._render();
  }

  private _onYamlInput(e: Event) {
    const textarea = e.target as HTMLTextAreaElement;
    this._yaml = textarea.value;
    this._validate();
    this._render();
  }

  private _onDomainInput(e: Event) {
    const input = e.target as HTMLInputElement;
    this._domain = input.value;
  }

  private _onYamlKeydown(e: KeyboardEvent) {
    // Allow Tab to insert spaces in the YAML editor
    if (e.key === 'Tab') {
      e.preventDefault();
      const textarea = e.target as HTMLTextAreaElement;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      textarea.value = textarea.value.substring(0, start) + '  ' + textarea.value.substring(end);
      textarea.selectionStart = textarea.selectionEnd = start + 2;
      this._yaml = textarea.value;
      this._validate();
      this._render();
    }
  }

  private _validate() {
    if (!this._yaml.trim()) {
      this._validationMessage = '';
      this._validationType = 'info';
      this._parsedSelectors = null;
      return;
    }

    try {
      const definition = parseProfileYaml(this._yaml);
      this._validationType = 'success';
      const versionDisplay = definition.platformVersionMax
        ? `${definition.platformVersionMin} \u2013 ${definition.platformVersionMax}`
        : `${definition.platformVersionMin}+`;
      this._validationMessage = `Valid profile: "${definition.name}" (${definition.platform} ${versionDisplay})`;
      const entries: Array<[string, string]> = definition.selectors.flatMap((sel) => {
        const prefix = sel.context ? `[${sel.context}] ` : '';
        const result: Array<[string, string]> = [
          [`${prefix}isSupported`, sel.isSupported],
          [`${prefix}issueId`, sel.issueId],
          [`${prefix}issueTitle`, sel.issueTitle],
        ];
        if (sel.itemContainer) result.push([`${prefix}itemContainer`, sel.itemContainer]);
        if (sel.widgetAnchor) result.push([`${prefix}widgetAnchor`, sel.widgetAnchor]);
        return result;
      });
      this._parsedSelectors = Object.fromEntries(entries);
    } catch (err: unknown) {
      this._validationType = 'error';
      this._validationMessage = err instanceof Error ? err.message : 'Invalid YAML';
      this._parsedSelectors = null;
    }
  }

  private async _save() {
    this._saving = true;
    this._render();

    await sendMessage({ type: 'SaveDebugProfile', yaml: this._yaml });
    await sendMessage({ type: 'SaveDebugMatchDomain', domain: this._domain });

    this._saving = false;
    this._validationType = 'success';
    this._validationMessage = 'Debug profile saved. Reload the target page to apply.';
    this._render();
  }

  private _loadTemplate() {
    this._yaml = PROFILE_TEMPLATE;
    this._yamlTextarea.value = this._yaml;
    this._validate();
    this._render();
  }

  private async _clear() {
    this._yaml = '';
    this._domain = '';
    this._parsedSelectors = null;
    this._validationMessage = '';
    this._yamlTextarea.value = '';
    this._domainInput.value = '';

    await sendMessage({ type: 'SaveDebugProfile', yaml: '' });
    await sendMessage({ type: 'SaveDebugMatchDomain', domain: '' });

    this._render();
  }

  private _render() {
    const hasError = this._validationType === 'error' && this._yaml.trim() !== '';
    const isValid = this._validationType === 'success' && this._yaml.trim() !== '';

    // Update textarea classes
    this._yamlTextarea.classList.toggle('has-error', hasError);
    this._yamlTextarea.classList.toggle('is-valid', isValid);

    // Update save button
    this._saveBtn.disabled = this._saving || hasError;
    this._saveBtn.textContent = this._saving ? 'Saving...' : 'Save Debug Profile';

    // Update validation message
    if (this._validationMessage) {
      this._validationEl.className = `validation ${this._validationType}`;
      this._validationEl.textContent = this._validationMessage;
    } else {
      this._validationEl.className = 'validation hidden';
      this._validationEl.textContent = '';
    }

    // Update selector preview
    if (this._parsedSelectors) {
      this._selectorPreview.classList.remove('hidden');
      // Clear and rebuild
      while (this._selectorPreview.firstChild) {
        this._selectorPreview.removeChild(this._selectorPreview.firstChild);
      }
      const dl = document.createElement('dl');
      for (const [key, value] of Object.entries(this._parsedSelectors)) {
        const dt = document.createElement('dt');
        dt.textContent = key;
        const dd = document.createElement('dd');
        dd.textContent = value;
        dl.appendChild(dt);
        dl.appendChild(dd);
      }
      this._selectorPreview.appendChild(dl);
    } else {
      this._selectorPreview.classList.add('hidden');
      while (this._selectorPreview.firstChild) {
        this._selectorPreview.removeChild(this._selectorPreview.firstChild);
      }
    }
  }
}

if (
  typeof customElements !== 'undefined' &&
  customElements !== null &&
  !customElements.get('kimai-debug-profile-editor')
) {
  customElements.define('kimai-debug-profile-editor', KimaiDebugProfileEditor);
}

declare global {
  interface HTMLElementTagNameMap {
    'kimai-debug-profile-editor': KimaiDebugProfileEditor;
  }
}
