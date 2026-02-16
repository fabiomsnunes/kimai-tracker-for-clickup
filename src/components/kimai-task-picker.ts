/**
 * Task picker component — cascading customer > project > activity selectors.
 *
 * Dispatches custom events when selections change so parent components
 * can update the timer with the chosen project/activity.
 */

import { LitElement, html, css } from 'lit';
import { state } from 'lit/decorators.js';

import { safeCustomElement } from '~/lib/safe-custom-element';
import { sendMessage } from '~/lib/messages';

import type { Customer, Project, Activity } from '~/lib/api/types';

export interface TaskSelection {
  customerId: number | null;
  projectId: number | null;
  activityId: number | null;
}

@safeCustomElement('kimai-task-picker')
export class KimaiTaskPicker extends LitElement {
  static styles = css`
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

  @state() private _customers: Customer[] = [];
  @state() private _projects: Project[] = [];
  @state() private _activities: Activity[] = [];

  @state() private _selectedCustomerId: number | null = null;
  @state() private _selectedProjectId: number | null = null;
  @state() private _selectedActivityId: number | null = null;

  @state() private _loadingCustomers = false;
  @state() private _loadingProjects = false;
  @state() private _loadingActivities = false;

  @state() private _error = '';

  override connectedCallback() {
    super.connectedCallback();
    this._fetchCustomers();
  }

  private async _fetchCustomers() {
    this._loadingCustomers = true;
    this._error = '';

    const result = await sendMessage({ type: 'FetchCustomers' });

    this._loadingCustomers = false;

    if (result.error) {
      this._error = result.error;
      return;
    }

    this._customers = result.data ?? [];
  }

  private async _fetchProjects(customerId: number) {
    this._loadingProjects = true;
    this._projects = [];
    this._activities = [];
    this._selectedProjectId = null;
    this._selectedActivityId = null;

    const result = await sendMessage({ type: 'FetchProjects', customer: customerId });

    this._loadingProjects = false;

    if (result.error) {
      this._error = result.error;
      return;
    }

    this._projects = result.data ?? [];
  }

  private async _fetchActivities(projectId: number) {
    this._loadingActivities = true;
    this._activities = [];
    this._selectedActivityId = null;

    const result = await sendMessage({ type: 'FetchActivities', project: projectId });

    this._loadingActivities = false;

    if (result.error) {
      this._error = result.error;
      return;
    }

    this._activities = result.data ?? [];
  }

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

  render() {
    return html`
      <label>
        Customer
        ${this._loadingCustomers
          ? html`<span class="loading">Loading...</span>`
          : html`
              <select @change=${this._onCustomerChange}>
                <option value="">-- Select customer --</option>
                ${this._customers.map(
                  (c) =>
                    html`<option value=${c.id} ?selected=${c.id === this._selectedCustomerId}>
                      ${c.name}
                    </option>`,
                )}
              </select>
            `}
      </label>

      <label>
        Project
        ${this._loadingProjects
          ? html`<span class="loading">Loading...</span>`
          : html`
              <select ?disabled=${!this._selectedCustomerId} @change=${this._onProjectChange}>
                <option value="">-- Select project --</option>
                ${this._projects.map(
                  (p) =>
                    html`<option value=${p.id} ?selected=${p.id === this._selectedProjectId}>
                      ${p.name}
                    </option>`,
                )}
              </select>
            `}
      </label>

      <label>
        Activity
        ${this._loadingActivities
          ? html`<span class="loading">Loading...</span>`
          : html`
              <select ?disabled=${!this._selectedProjectId} @change=${this._onActivityChange}>
                <option value="">-- Select activity --</option>
                ${this._activities.map(
                  (a) =>
                    html`<option value=${a.id} ?selected=${a.id === this._selectedActivityId}>
                      ${a.name}
                    </option>`,
                )}
              </select>
            `}
      </label>

      ${this._error ? html`<span class="error">${this._error}</span>` : null}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'kimai-task-picker': KimaiTaskPicker;
  }
}
