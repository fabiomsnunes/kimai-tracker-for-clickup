/**
 * Task picker component — cascading customer > project > activity selectors.
 *
 * Dispatches custom events when selections change so parent components
 * can update the timer with the chosen project/activity.
 *
 * Vanilla HTMLElement web component (no Lit dependency).
 */

import { sendMessage } from '~/lib/messages';
import { kimaiBaseUrl, kimaiApiToken } from '~/lib/storage';

import type { Customer, Project, Activity } from '~/lib/api/types';

export interface TaskSelection {
  customerId: number | null;
  projectId: number | null;
  activityId: number | null;
}

const STYLES = `
  :host {
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-family:
      'Segoe UI',
      system-ui,
      -apple-system,
      sans-serif;
    font-size: 13px;
  }

  label {
    display: flex;
    flex-direction: column;
    gap: 3px;
    color: #475569;
    font-weight: 500;
  }

  select {
    padding: 6px 8px;
    border: 1px solid #cbd5e1;
    border-radius: 4px;
    font-size: 13px;
    background: white;
    color: #1e293b;
  }

  select:focus {
    outline: none;
    border-color: #3b82f6;
    box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.2);
  }

  select:disabled {
    opacity: 0.5;
    background: #f1f5f9;
  }

  .error {
    color: #ef4444;
    font-size: 12px;
  }

  .loading {
    color: #94a3b8;
    font-size: 12px;
    font-style: italic;
  }
`;

export class KimaiTaskPicker extends HTMLElement {
  /* ── Internal state ── */
  private _customers: Customer[] = [];
  private _projects: Project[] = [];
  private _activities: Activity[] = [];

  private _selectedCustomerId: number | null = null;
  private _selectedProjectId: number | null = null;
  private _selectedActivityId: number | null = null;

  private _loadingCustomers = false;
  private _loadingProjects = false;
  private _loadingActivities = false;

  private _error = '';

  /* ── Shadow DOM element refs ── */
  private _customerLabel!: HTMLLabelElement;
  private _customerLoadingSpan!: HTMLSpanElement;
  private _customerSelect!: HTMLSelectElement;

  private _projectLabel!: HTMLLabelElement;
  private _projectLoadingSpan!: HTMLSpanElement;
  private _projectSelect!: HTMLSelectElement;

  private _activityLabel!: HTMLLabelElement;
  private _activityLoadingSpan!: HTMLSpanElement;
  private _activitySelect!: HTMLSelectElement;

  private _errorEl!: HTMLSpanElement;

  // Arrow field so the Firefox upgrade reaction cannot see an undefined
  // prototype method when the constructor calls it. See #7.
  private readonly _fetchCustomers = async () => {
    // Skip API call when extension is not yet configured (e.g. first install).
    const baseUrl = await kimaiBaseUrl.getValue();
    const token = await kimaiApiToken.getValue();
    if (!baseUrl || !token) {
      this._error = 'Please configure your Kimai URL and API token in the extension settings.';
      this._render();
      return;
    }

    this._loadingCustomers = true;
    this._error = '';
    this._render();

    const result = await sendMessage({ type: 'FetchCustomers' });

    this._loadingCustomers = false;

    if (result.error) {
      this._error = result.error;
      this._render();
      return;
    }

    this._customers = result.data ?? [];
    this._render();
  };

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: 'open' });

    // Styles
    const style = document.createElement('style');
    style.textContent = STYLES;
    shadow.appendChild(style);

    // Customer label + select
    this._customerLabel = document.createElement('label');
    const customerText = document.createTextNode('Customer');
    this._customerLabel.appendChild(customerText);

    this._customerLoadingSpan = document.createElement('span');
    this._customerLoadingSpan.className = 'loading';
    this._customerLoadingSpan.textContent = 'Loading...';
    this._customerLoadingSpan.style.display = 'none';
    this._customerLabel.appendChild(this._customerLoadingSpan);

    this._customerSelect = document.createElement('select');
    this._customerSelect.addEventListener('change', (e) => this._onCustomerChange(e));
    this._customerLabel.appendChild(this._customerSelect);

    shadow.appendChild(this._customerLabel);

    // Project label + select
    this._projectLabel = document.createElement('label');
    const projectText = document.createTextNode('Project');
    this._projectLabel.appendChild(projectText);

    this._projectLoadingSpan = document.createElement('span');
    this._projectLoadingSpan.className = 'loading';
    this._projectLoadingSpan.textContent = 'Loading...';
    this._projectLoadingSpan.style.display = 'none';
    this._projectLabel.appendChild(this._projectLoadingSpan);

    this._projectSelect = document.createElement('select');
    this._projectSelect.addEventListener('change', (e) => this._onProjectChange(e));
    this._projectLabel.appendChild(this._projectSelect);

    shadow.appendChild(this._projectLabel);

    // Activity label + select
    this._activityLabel = document.createElement('label');
    const activityText = document.createTextNode('Activity');
    this._activityLabel.appendChild(activityText);

    this._activityLoadingSpan = document.createElement('span');
    this._activityLoadingSpan.className = 'loading';
    this._activityLoadingSpan.textContent = 'Loading...';
    this._activityLoadingSpan.style.display = 'none';
    this._activityLabel.appendChild(this._activityLoadingSpan);

    this._activitySelect = document.createElement('select');
    this._activitySelect.addEventListener('change', (e) => this._onActivityChange(e));
    this._activityLabel.appendChild(this._activitySelect);

    shadow.appendChild(this._activityLabel);

    // Error
    this._errorEl = document.createElement('span');
    this._errorEl.className = 'error';
    this._errorEl.style.display = 'none';
    shadow.appendChild(this._errorEl);

    // Fetch customers immediately. Done in constructor (not connectedCallback)
    // to avoid Firefox upgrade reaction prototype-lookup failures. See #7.
    this._fetchCustomers();
  }

  /* ── Data fetching ── */

  private async _fetchProjects(customerId: number) {
    this._loadingProjects = true;
    this._projects = [];
    this._activities = [];
    this._selectedProjectId = null;
    this._selectedActivityId = null;
    this._render();

    const result = await sendMessage({ type: 'FetchProjects', customer: customerId });

    this._loadingProjects = false;

    if (result.error) {
      this._error = result.error;
      this._render();
      return;
    }

    this._projects = result.data ?? [];
    this._render();
  }

  private async _fetchActivities(projectId: number) {
    this._loadingActivities = true;
    this._activities = [];
    this._selectedActivityId = null;
    this._render();

    const result = await sendMessage({ type: 'FetchActivities', project: projectId });

    this._loadingActivities = false;

    if (result.error) {
      this._error = result.error;
      this._render();
      return;
    }

    this._activities = result.data ?? [];
    this._render();
  }

  /* ── Event handlers ── */

  private _onCustomerChange(e: Event) {
    const select = e.target as HTMLSelectElement;
    const value = select.value;

    if (!value) {
      this._selectedCustomerId = null;
      this._projects = [];
      this._activities = [];
      this._selectedProjectId = null;
      this._selectedActivityId = null;
      this._dispatchSelection();
      this._render();
      return;
    }

    this._selectedCustomerId = Number(value);
    this._fetchProjects(this._selectedCustomerId);
    this._dispatchSelection();
  }

  private _onProjectChange(e: Event) {
    const select = e.target as HTMLSelectElement;
    const value = select.value;

    if (!value) {
      this._selectedProjectId = null;
      this._activities = [];
      this._selectedActivityId = null;
      this._dispatchSelection();
      this._render();
      return;
    }

    this._selectedProjectId = Number(value);
    this._fetchActivities(this._selectedProjectId);
    this._dispatchSelection();
  }

  private _onActivityChange(e: Event) {
    const select = e.target as HTMLSelectElement;
    const value = select.value;

    this._selectedActivityId = value ? Number(value) : null;
    this._dispatchSelection();
  }

  private _dispatchSelection() {
    const detail: TaskSelection = {
      customerId: this._selectedCustomerId,
      projectId: this._selectedProjectId,
      activityId: this._selectedActivityId,
    };

    this.dispatchEvent(
      new CustomEvent<TaskSelection>('task-selected', {
        detail,
        bubbles: true,
        composed: true,
      }),
    );
  }

  /* ── Helpers ── */

  private _populateSelect(
    select: HTMLSelectElement,
    placeholder: string,
    items: { id: number; name: string }[],
    selectedId: number | null,
  ) {
    // Clear existing options
    select.textContent = '';

    // Placeholder option
    const placeholderOpt = document.createElement('option');
    placeholderOpt.value = '';
    placeholderOpt.textContent = placeholder;
    select.appendChild(placeholderOpt);

    // Data options
    for (const item of items) {
      const opt = document.createElement('option');
      opt.value = String(item.id);
      opt.textContent = item.name;
      if (item.id === selectedId) {
        opt.selected = true;
      }
      select.appendChild(opt);
    }
  }

  /* ── Render (partial DOM updates) ── */

  private _render() {
    // Customer
    if (this._loadingCustomers) {
      this._customerLoadingSpan.style.display = '';
      this._customerSelect.style.display = 'none';
    } else {
      this._customerLoadingSpan.style.display = 'none';
      this._customerSelect.style.display = '';
      this._populateSelect(
        this._customerSelect,
        '-- Select customer --',
        this._customers,
        this._selectedCustomerId,
      );
    }

    // Project
    if (this._loadingProjects) {
      this._projectLoadingSpan.style.display = '';
      this._projectSelect.style.display = 'none';
    } else {
      this._projectLoadingSpan.style.display = 'none';
      this._projectSelect.style.display = '';
      this._populateSelect(
        this._projectSelect,
        '-- Select project --',
        this._projects,
        this._selectedProjectId,
      );
      this._projectSelect.disabled = !this._selectedCustomerId;
    }

    // Activity
    if (this._loadingActivities) {
      this._activityLoadingSpan.style.display = '';
      this._activitySelect.style.display = 'none';
    } else {
      this._activityLoadingSpan.style.display = 'none';
      this._activitySelect.style.display = '';
      this._populateSelect(
        this._activitySelect,
        '-- Select activity --',
        this._activities,
        this._selectedActivityId,
      );
      this._activitySelect.disabled = !this._selectedProjectId;
    }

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
  !customElements.get('kimai-task-picker')
) {
  customElements.define('kimai-task-picker', KimaiTaskPicker);
}

declare global {
  interface HTMLElementTagNameMap {
    'kimai-task-picker': KimaiTaskPicker;
  }
}
