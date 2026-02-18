/**
 * Main widget component — the floating overlay injected into web pages.
 *
 * Combines kimai-timer, kimai-task-picker, and kimai-tag-input into a
 * collapsible panel with drag-to-reposition support.
 *
 * Vanilla HTMLElement implementation (no Lit dependency).
 */

import type { TaskSelection } from './kimai-task-picker';

// Ensure sub-components are registered
import './kimai-timer';
import './kimai-task-picker';
import './kimai-tag-input';

const WIDGET_STYLES = `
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

export class KimaiWidget extends HTMLElement {
  private _collapsed = false;
  private _projectId: number | null = null;
  private _activityId: number | null = null;
  private _description = '';

  // DOM references
  private _collapseBtn!: HTMLButtonElement;
  private _body!: HTMLDivElement;
  private _timerEl!: HTMLElement;
  private _taskPickerEl!: HTMLElement;
  private _textarea!: HTMLTextAreaElement;

  // Bound handler references — stored so disconnectedCallback can remove them.
  // Assigned in the constructor (not as class-field initializers) so that
  // `this` and the prototype chain are guaranteed to be intact at bind time.
  private _boundOnTaskSelected!: EventListener;
  private _boundOnDescriptionInput!: EventListener;
  private _boundToggleCollapse!: () => void;

  constructor() {
    super();

    // Bind handlers here — prototype methods are fully available at this point.
    this._boundOnTaskSelected = this._onTaskSelected.bind(this) as EventListener;
    this._boundOnDescriptionInput = this._onDescriptionInput.bind(this) as EventListener;
    this._boundToggleCollapse = this._toggleCollapse.bind(this);

    this.attachShadow({ mode: 'open' });

    // Build DOM immediately in the constructor. The shadow root is ready and
    // all methods are available. This avoids relying on connectedCallback,
    // which can fire on an element that has not yet been fully upgraded in
    // certain Chromium/WXT lifecycle edge cases. See #7.
    this._buildDOM();
  }

  disconnectedCallback(): void {
    this._collapseBtn.removeEventListener('click', this._boundToggleCollapse);
    this._textarea.removeEventListener('input', this._boundOnDescriptionInput);
    this._taskPickerEl.removeEventListener('task-selected', this._boundOnTaskSelected);
  }

  private _buildDOM(): void {
    const shadow = this.shadowRoot!;

    // Styles
    const style = document.createElement('style');
    style.textContent = WIDGET_STYLES;
    shadow.appendChild(style);

    // Container
    const container = document.createElement('div');
    container.className = 'widget-container';

    // Header
    const header = document.createElement('div');
    header.className = 'widget-header';

    const title = document.createElement('span');
    title.className = 'widget-title';
    title.textContent = 'Kimai';

    const controls = document.createElement('div');
    controls.className = 'widget-controls';

    this._collapseBtn = document.createElement('button');
    this._collapseBtn.className = 'widget-btn';
    this._collapseBtn.title = 'Collapse';
    this._collapseBtn.textContent = '-';
    this._collapseBtn.addEventListener('click', this._boundToggleCollapse);

    controls.appendChild(this._collapseBtn);
    header.appendChild(title);
    header.appendChild(controls);

    // Body
    this._body = document.createElement('div');
    this._body.className = 'widget-body';

    // Timer section
    const timerSection = document.createElement('div');
    timerSection.className = 'timer-section';

    this._timerEl = document.createElement('kimai-timer');
    timerSection.appendChild(this._timerEl);

    // Task picker
    this._taskPickerEl = document.createElement('kimai-task-picker');
    this._taskPickerEl.addEventListener('task-selected', this._boundOnTaskSelected);

    // Description section
    const descSection = document.createElement('div');

    const descLabel = document.createElement('div');
    descLabel.className = 'section-label';
    descLabel.textContent = 'Description';

    this._textarea = document.createElement('textarea');
    this._textarea.className = 'description-input';
    this._textarea.rows = 2;
    this._textarea.placeholder = 'What are you working on?';
    this._textarea.value = this._description;
    this._textarea.addEventListener('input', this._boundOnDescriptionInput);

    descSection.appendChild(descLabel);
    descSection.appendChild(this._textarea);

    // Tags section
    const tagsSection = document.createElement('div');

    const tagsLabel = document.createElement('div');
    tagsLabel.className = 'section-label';
    tagsLabel.textContent = 'Tags';

    const tagInput = document.createElement('kimai-tag-input');
    tagsSection.appendChild(tagsLabel);
    tagsSection.appendChild(tagInput);

    // Assemble body
    this._body.appendChild(timerSection);
    this._body.appendChild(this._taskPickerEl);
    this._body.appendChild(descSection);
    this._body.appendChild(tagsSection);

    // Assemble container
    container.appendChild(header);
    container.appendChild(this._body);

    shadow.appendChild(container);

    // Sync timer properties
    this._syncTimerProperties();
  }

  private _onTaskSelected(e: CustomEvent<TaskSelection>): void {
    this._projectId = e.detail.projectId;
    this._activityId = e.detail.activityId;
    this._syncTimerProperties();
  }

  private _onDescriptionInput(e: Event): void {
    const textarea = e.target as HTMLTextAreaElement;
    this._description = textarea.value;
    this._syncTimerProperties();
  }

  private _toggleCollapse(): void {
    this._collapsed = !this._collapsed;
    this._render();
  }

  private _syncTimerProperties(): void {
    if (!this._timerEl) return;
    const timer = this._timerEl as unknown as {
      projectId?: number;
      activityId?: number;
      description: string;
    };
    timer.projectId = this._projectId ?? undefined;
    timer.activityId = this._activityId ?? undefined;
    timer.description = this._description;
  }

  private _render(): void {
    if (this._collapsed) {
      this._body.classList.add('collapsed');
    } else {
      this._body.classList.remove('collapsed');
    }
    this._collapseBtn.textContent = this._collapsed ? '+' : '-';
    this._collapseBtn.title = this._collapsed ? 'Expand' : 'Collapse';
  }
}

if (
  typeof customElements !== 'undefined' &&
  customElements !== null &&
  !customElements.get('kimai-widget')
) {
  customElements.define('kimai-widget', KimaiWidget);
}

declare global {
  interface HTMLElementTagNameMap {
    'kimai-widget': KimaiWidget;
  }
}
