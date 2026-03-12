/**
 * Timer template manager component — allows users to create, edit, and
 * delete task-unrelated timer templates used in the toolbar widget.
 *
 * Each template stores a name, customer, project, activity, and optional
 * default description/tags. Templates are started with a single click from
 * the widget, without needing to select customer/project/activity manually.
 *
 * Vanilla HTMLElement implementation (no Lit dependency).
 */

import { sendMessage } from '~/lib/messages';
import { kimaiBaseUrl, kimaiApiToken } from '~/lib/storage';

import type { TimerTemplate, Customer, Project, Activity } from '~/lib/api/types';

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
    margin-bottom: 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .template-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-bottom: 16px;
  }

  .template-card {
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    padding: 14px;
    transition: border-color 0.15s ease;
  }

  .template-card:hover {
    border-color: #cbd5e1;
  }

  .template-name {
    font-size: 14px;
    font-weight: 600;
    color: #1e293b;
    margin-bottom: 6px;
  }

  .template-details {
    font-size: 12px;
    color: #64748b;
    line-height: 1.6;
    margin-bottom: 8px;
  }

  .template-details .label {
    color: #94a3b8;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }

  .template-details .value {
    color: #334155;
  }

  .template-actions {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .empty-state {
    text-align: center;
    padding: 20px;
    color: #94a3b8;
    font-size: 13px;
  }

  /* Form card */
  .form-card {
    background: white;
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    padding: 16px;
    margin-top: 8px;
  }

  .form-title {
    font-size: 14px;
    font-weight: 600;
    color: #1e293b;
    margin-bottom: 14px;
  }

  .form-fields {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .field label {
    font-size: 12px;
    font-weight: 500;
    color: #475569;
  }

  .field input,
  .field select,
  .field textarea {
    padding: 7px 10px;
    border: 1px solid #cbd5e1;
    border-radius: 5px;
    font-size: 13px;
    font-family: inherit;
    color: #1e293b;
    background: white;
  }

  .field input:focus,
  .field select:focus,
  .field textarea:focus {
    outline: none;
    border-color: #3b82f6;
    box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.2);
  }

  .field select:disabled {
    opacity: 0.5;
    background: #f1f5f9;
    cursor: not-allowed;
  }

  .field textarea {
    resize: vertical;
  }

  .form-actions {
    display: flex;
    gap: 8px;
    margin-top: 14px;
  }

  button {
    padding: 5px 14px;
    border: none;
    border-radius: 5px;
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

  .btn-danger {
    background: #fef2f2;
    color: #dc2626;
    border: 1px solid #fecaca;
  }

  .btn-danger:hover {
    background: #fee2e2;
  }

  .btn-small {
    padding: 3px 10px;
    font-size: 11px;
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

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export class KimaiTemplateManager extends HTMLElement {
  private _templates: TimerTemplate[] = [];
  private _customers: Customer[] = [];
  private _projects: Project[] = [];
  private _activities: Activity[] = [];
  private _editingId: string | null = null;
  private _statusMessage = '';

  // DOM references
  private _shadow: ShadowRoot;
  private _templateList!: HTMLDivElement;
  private _formCard!: HTMLDivElement;
  private _statusEl!: HTMLDivElement;
  private _addBtn!: HTMLButtonElement;

  // Form field references
  private _nameInput!: HTMLInputElement;
  private _customerSelect!: HTMLSelectElement;
  private _projectSelect!: HTMLSelectElement;
  private _activitySelect!: HTMLSelectElement;
  private _descriptionInput!: HTMLTextAreaElement;
  private _tagsInput!: HTMLInputElement;

  constructor() {
    super();
    this._shadow = this.attachShadow({ mode: 'open' });
    this._buildDOM();
  }

  async connectedCallback() {
    await this._loadTemplates();
    await this._loadCustomers();
  }

  // ---------------------------------------------------------------------------
  // DOM construction
  // ---------------------------------------------------------------------------

  private _buildDOM() {
    const style = document.createElement('style');
    style.textContent = STYLES;
    this._shadow.appendChild(style);

    // Section title row
    const sectionTitle = document.createElement('div');
    sectionTitle.className = 'section-title';
    const titleSpan = document.createElement('span');
    titleSpan.textContent = 'Timer Templates';
    this._addBtn = document.createElement('button');
    this._addBtn.className = 'btn-primary btn-small';
    this._addBtn.textContent = '+ New Template';
    this._addBtn.addEventListener('click', () => this._openCreateForm());
    sectionTitle.appendChild(titleSpan);
    sectionTitle.appendChild(this._addBtn);
    this._shadow.appendChild(sectionTitle);

    // Template list
    this._templateList = document.createElement('div');
    this._templateList.className = 'template-list';
    this._shadow.appendChild(this._templateList);

    // Form card (hidden by default)
    this._formCard = this._buildFormCard();
    this._formCard.style.display = 'none';
    this._shadow.appendChild(this._formCard);

    // Status message
    this._statusEl = document.createElement('div');
    this._statusEl.className = 'status-message hidden';
    this._shadow.appendChild(this._statusEl);
  }

  private _buildFormCard(): HTMLDivElement {
    const card = document.createElement('div');
    card.className = 'form-card';

    const formTitle = document.createElement('div');
    formTitle.className = 'form-title';
    formTitle.textContent = 'New Template';
    card.appendChild(formTitle);

    const fields = document.createElement('div');
    fields.className = 'form-fields';

    // Name
    const nameField = this._makeFieldWrapper();
    nameField.appendChild(this._makeLabel('Template Name *'));
    this._nameInput = document.createElement('input');
    this._nameInput.type = 'text';
    this._nameInput.placeholder = 'e.g. Stand-up, Code Review, Admin';
    nameField.appendChild(this._nameInput);
    fields.appendChild(nameField);

    // Customer
    const customerField = this._makeFieldWrapper();
    customerField.appendChild(this._makeLabel('Customer *'));
    this._customerSelect = document.createElement('select');
    this._customerSelect.appendChild(this._makePlaceholderOption('— Select customer —'));
    this._customerSelect.addEventListener('change', () => void this._onCustomerChange());
    customerField.appendChild(this._customerSelect);
    fields.appendChild(customerField);

    // Project (disabled until customer chosen)
    const projectField = this._makeFieldWrapper();
    projectField.appendChild(this._makeLabel('Project *'));
    this._projectSelect = document.createElement('select');
    this._projectSelect.disabled = true;
    this._projectSelect.appendChild(this._makePlaceholderOption('— Select project —'));
    this._projectSelect.addEventListener('change', () => void this._onProjectChange());
    projectField.appendChild(this._projectSelect);
    fields.appendChild(projectField);

    // Activity (disabled until project chosen)
    const activityField = this._makeFieldWrapper();
    activityField.appendChild(this._makeLabel('Activity *'));
    this._activitySelect = document.createElement('select');
    this._activitySelect.disabled = true;
    this._activitySelect.appendChild(this._makePlaceholderOption('— Select activity —'));
    activityField.appendChild(this._activitySelect);
    fields.appendChild(activityField);

    // Description
    const descField = this._makeFieldWrapper();
    descField.appendChild(this._makeLabel('Default Description (optional)'));
    this._descriptionInput = document.createElement('textarea');
    this._descriptionInput.rows = 2;
    this._descriptionInput.placeholder = 'Pre-filled description when starting this template';
    descField.appendChild(this._descriptionInput);
    fields.appendChild(descField);

    // Tags
    const tagsField = this._makeFieldWrapper();
    tagsField.appendChild(this._makeLabel('Default Tags (optional, comma-separated)'));
    this._tagsInput = document.createElement('input');
    this._tagsInput.type = 'text';
    this._tagsInput.placeholder = 'e.g. internal, meeting';
    tagsField.appendChild(this._tagsInput);
    fields.appendChild(tagsField);

    card.appendChild(fields);

    // Actions
    const formActions = document.createElement('div');
    formActions.className = 'form-actions';

    const saveBtn = document.createElement('button');
    saveBtn.className = 'btn-primary';
    saveBtn.textContent = 'Save Template';
    saveBtn.addEventListener('click', () => void this._saveTemplate());

    const cancelBtn = document.createElement('button');
    cancelBtn.className = 'btn-secondary';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', () => this._closeForm());

    formActions.appendChild(saveBtn);
    formActions.appendChild(cancelBtn);
    card.appendChild(formActions);

    return card;
  }

  private _makeFieldWrapper(): HTMLDivElement {
    const div = document.createElement('div');
    div.className = 'field';
    return div;
  }

  private _makeLabel(text: string): HTMLLabelElement {
    const label = document.createElement('label');
    label.textContent = text;
    return label;
  }

  private _makePlaceholderOption(text: string): HTMLOptionElement {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = text;
    return opt;
  }

  // ---------------------------------------------------------------------------
  // Data loading
  // ---------------------------------------------------------------------------

  private async _loadTemplates() {
    const result = await sendMessage({ type: 'GetTimerTemplates' });
    if (result.data) {
      this._templates = result.data;
    }
    this._renderTemplateList();
  }

  private async _loadCustomers() {
    // Skip API call when extension is not yet configured (e.g. first install).
    const baseUrl = await kimaiBaseUrl.getValue();
    const token = await kimaiApiToken.getValue();
    if (!baseUrl || !token) return;

    const result = await sendMessage({ type: 'FetchCustomers' });
    if (result.data) {
      this._customers = result.data;
    }
  }

  // ---------------------------------------------------------------------------
  // Cascade change handlers
  // ---------------------------------------------------------------------------

  private async _onCustomerChange() {
    const customerId = Number(this._customerSelect.value);

    this._projectSelect.disabled = true;
    this._clearOptions(this._projectSelect);
    this._activitySelect.disabled = true;
    this._clearOptions(this._activitySelect);

    if (!customerId) return;

    const result = await sendMessage({ type: 'FetchProjects', customer: customerId });
    if (result.data) {
      this._projects = result.data;
      for (const project of result.data) {
        const opt = document.createElement('option');
        opt.value = String(project.id);
        opt.textContent = project.name;
        this._projectSelect.appendChild(opt);
      }
      this._projectSelect.disabled = false;
    }
  }

  private async _onProjectChange() {
    const projectId = Number(this._projectSelect.value);

    this._activitySelect.disabled = true;
    this._clearOptions(this._activitySelect);

    if (!projectId) return;

    const result = await sendMessage({ type: 'FetchActivities', project: projectId });
    if (result.data) {
      this._activities = result.data;
      for (const activity of result.data) {
        const opt = document.createElement('option');
        opt.value = String(activity.id);
        opt.textContent = activity.name;
        this._activitySelect.appendChild(opt);
      }
      this._activitySelect.disabled = false;
    }
  }

  /** Remove all options except the first placeholder. */
  private _clearOptions(select: HTMLSelectElement) {
    while (select.options.length > 1) {
      select.remove(1);
    }
  }

  // ---------------------------------------------------------------------------
  // Form lifecycle
  // ---------------------------------------------------------------------------

  private _openCreateForm() {
    this._editingId = null;
    this._nameInput.value = '';
    this._descriptionInput.value = '';
    this._tagsInput.value = '';

    this._populateCustomerDropdown();
    this._clearOptions(this._projectSelect);
    this._projectSelect.value = '';
    this._projectSelect.disabled = true;
    this._clearOptions(this._activitySelect);
    this._activitySelect.value = '';
    this._activitySelect.disabled = true;

    const formTitle = this._formCard.querySelector('.form-title');
    if (formTitle) formTitle.textContent = 'New Template';

    this._formCard.style.display = '';
    this._addBtn.disabled = true;
    this._nameInput.focus();
  }

  private async _openEditForm(template: TimerTemplate) {
    this._editingId = template.id;
    this._nameInput.value = template.name;
    this._descriptionInput.value = template.description ?? '';
    this._tagsInput.value = template.tags ?? '';

    const formTitle = this._formCard.querySelector('.form-title');
    if (formTitle) formTitle.textContent = 'Edit Template';

    // Populate customer and select
    this._populateCustomerDropdown(template.customerId);

    // Load and populate projects for the saved customer
    const projectsResult = await sendMessage({
      type: 'FetchProjects',
      customer: template.customerId,
    });
    this._clearOptions(this._projectSelect);
    this._projectSelect.disabled = true;
    if (projectsResult.data) {
      this._projects = projectsResult.data;
      for (const project of projectsResult.data) {
        const opt = document.createElement('option');
        opt.value = String(project.id);
        opt.textContent = project.name;
        this._projectSelect.appendChild(opt);
      }
      this._projectSelect.disabled = false;
      this._projectSelect.value = String(template.projectId);
    }

    // Load and populate activities for the saved project
    const activitiesResult = await sendMessage({
      type: 'FetchActivities',
      project: template.projectId,
    });
    this._clearOptions(this._activitySelect);
    this._activitySelect.disabled = true;
    if (activitiesResult.data) {
      this._activities = activitiesResult.data;
      for (const activity of activitiesResult.data) {
        const opt = document.createElement('option');
        opt.value = String(activity.id);
        opt.textContent = activity.name;
        this._activitySelect.appendChild(opt);
      }
      this._activitySelect.disabled = false;
      this._activitySelect.value = String(template.activityId);
    }

    this._formCard.style.display = '';
    this._addBtn.disabled = true;
    this._nameInput.focus();
  }

  private _populateCustomerDropdown(selectedId?: number) {
    this._clearOptions(this._customerSelect);
    for (const customer of this._customers) {
      const opt = document.createElement('option');
      opt.value = String(customer.id);
      opt.textContent = customer.name;
      this._customerSelect.appendChild(opt);
    }
    if (selectedId !== undefined) {
      this._customerSelect.value = String(selectedId);
    }
  }

  private _closeForm() {
    this._formCard.style.display = 'none';
    this._editingId = null;
    this._addBtn.disabled = false;
  }

  // ---------------------------------------------------------------------------
  // Save / delete
  // ---------------------------------------------------------------------------

  private async _saveTemplate() {
    const name = this._nameInput.value.trim();
    const customerId = Number(this._customerSelect.value);
    const projectId = Number(this._projectSelect.value);
    const activityId = Number(this._activitySelect.value);

    if (!name) {
      this._showStatus('error', 'Template name is required.');
      return;
    }
    if (!customerId) {
      this._showStatus('error', 'Please select a customer.');
      return;
    }
    if (!projectId) {
      this._showStatus('error', 'Please select a project.');
      return;
    }
    if (!activityId) {
      this._showStatus('error', 'Please select an activity.');
      return;
    }

    const customer = this._customers.find((c) => c.id === customerId);
    const project = this._projects.find((p) => p.id === projectId);
    const activity = this._activities.find((a) => a.id === activityId);

    if (!customer || !project || !activity) {
      this._showStatus('error', 'Invalid selection — please try again.');
      return;
    }

    const template: TimerTemplate = {
      id: this._editingId ?? this._generateId(),
      name,
      customerId,
      customerName: customer.name,
      projectId,
      projectName: project.name,
      activityId,
      activityName: activity.name,
      description: this._descriptionInput.value.trim() || undefined,
      tags: this._tagsInput.value.trim() || undefined,
    };

    const result = await sendMessage({ type: 'SaveTimerTemplate', template });

    if (result.error) {
      this._showStatus('error', `Failed to save: ${result.error}`);
    } else {
      this._templates = result.data ?? this._templates;
      this._showStatus('success', `Template "${name}" saved.`);
      this._closeForm();
      this._renderTemplateList();
    }
  }

  private async _deleteTemplate(id: string, name: string) {
    const result = await sendMessage({ type: 'DeleteTimerTemplate', id });
    if (result.error) {
      this._showStatus('error', `Failed to delete: ${result.error}`);
    } else {
      this._showStatus('success', `Deleted template "${name}".`);
      await this._loadTemplates();
    }
  }

  private _generateId(): string {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------

  private _buildTemplateCard(template: TimerTemplate): HTMLDivElement {
    const card = document.createElement('div');
    card.className = 'template-card';

    const nameEl = document.createElement('div');
    nameEl.className = 'template-name';
    nameEl.textContent = template.name;
    card.appendChild(nameEl);

    const details = document.createElement('div');
    details.className = 'template-details';

    const addRow = (labelText: string, valueText: string) => {
      const row = document.createElement('div');
      const lbl = document.createElement('span');
      lbl.className = 'label';
      lbl.textContent = labelText + ' ';
      const val = document.createElement('span');
      val.className = 'value';
      val.textContent = valueText;
      row.appendChild(lbl);
      row.appendChild(val);
      details.appendChild(row);
    };

    addRow('Customer', template.customerName);
    addRow('Project', template.projectName);
    addRow('Activity', template.activityName);
    if (template.description) addRow('Description', template.description);
    if (template.tags) addRow('Tags', template.tags);

    card.appendChild(details);

    const actions = document.createElement('div');
    actions.className = 'template-actions';

    const editBtn = document.createElement('button');
    editBtn.className = 'btn-secondary btn-small';
    editBtn.textContent = 'Edit';
    editBtn.addEventListener('click', () => void this._openEditForm(template));

    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'btn-danger btn-small';
    deleteBtn.textContent = 'Delete';
    deleteBtn.addEventListener(
      'click',
      () => void this._deleteTemplate(template.id, template.name),
    );

    actions.appendChild(editBtn);
    actions.appendChild(deleteBtn);
    card.appendChild(actions);

    return card;
  }

  private _renderTemplateList() {
    while (this._templateList.firstChild) {
      this._templateList.removeChild(this._templateList.firstChild);
    }

    if (this._templates.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'No templates yet. Click "+ New Template" to create a quick-start timer.';
      this._templateList.appendChild(empty);
    } else {
      for (const t of this._templates) {
        this._templateList.appendChild(this._buildTemplateCard(t));
      }
    }
  }

  private _showStatus(type: 'success' | 'error', message: string) {
    this._statusMessage = message;
    this._statusEl.className = `status-message ${type}`;
    this._statusEl.textContent = message;
    setTimeout(() => {
      if (this._statusMessage === message) {
        this._statusEl.className = 'status-message hidden';
        this._statusEl.textContent = '';
        this._statusMessage = '';
      }
    }, 4000);
  }
}

if (
  typeof customElements !== 'undefined' &&
  customElements !== null &&
  !customElements.get('kimai-template-manager')
) {
  customElements.define('kimai-template-manager', KimaiTemplateManager);
}

declare global {
  interface HTMLElementTagNameMap {
    'kimai-template-manager': KimaiTemplateManager;
  }
}
