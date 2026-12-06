/**
 * Track dialog — plain HTML dialog with manual Shadow DOM for tracking issues.
 *
 * Creates a full-screen overlay with cascading customer/project/activity
 * dropdowns, tag input with autocomplete, and start/cancel buttons.
 */

import { sendMessage } from '~/lib/messages';
import { LOG_PREFIX } from './constants';

import type { TrackingSettings } from '~/lib/patterns/types';
import type { Customer, Project, Activity } from '~/lib/api/types';
import type { ContentScriptCtx } from './types';

/**
 * CSS for the track dialog. Used inside a Shadow Root for style isolation.
 */
const DIALOG_CSS = `
  :host {
    all: initial;
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 2147483647;
    font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
    font-size: 13px;
    color-scheme: light;
  }
  *, *::before, *::after {
    color-scheme: light;
  }
  .overlay {
    position: fixed;
    top: 0; left: 0; right: 0; bottom: 0;
    background: rgba(0,0,0,0.4);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .dialog {
    background: white;
    border-radius: 12px;
    box-shadow: 0 8px 32px rgba(0,0,0,0.18), 0 2px 8px rgba(0,0,0,0.1);
    width: 380px;
    max-width: 90vw;
    overflow: hidden;
    color: #1e293b;
  }
  .dialog-header {
    padding: 14px 18px;
    background: #1e293b;
    color: white;
  }
  .dialog-header h3 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }
  .issue-info {
    margin-top: 6px;
    font-size: 12px;
    color: #94a3b8;
    line-height: 1.4;
  }
  .issue-id {
    color: #60a5fa;
    font-weight: 500;
  }
  .dialog-body {
    padding: 16px 18px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .saved-info {
    background: #f0fdf4;
    border: 1px solid #bbf7d0;
    border-radius: 6px;
    padding: 10px 12px;
    font-size: 12px;
    color: #166534;
    line-height: 1.5;
  }
  .saved-label {
    font-weight: 600;
    margin-bottom: 4px;
  }
  .saved-detail {
    color: #15803d;
  }
  .change-link {
    color: #2563eb;
    cursor: pointer;
    font-size: 12px;
    text-decoration: underline;
    background: none;
    border: none;
    padding: 0;
    font-family: inherit;
  }
  .change-link:hover { color: #1d4ed8; }
  label {
    display: flex;
    flex-direction: column;
    gap: 3px;
    color: #475569;
    font-weight: 500;
    font-size: 13px;
  }
  select {
    padding: 7px 10px;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    font-size: 13px;
    background: white;
    color: #1e293b;
  }
  select:focus {
    outline: none;
    border-color: #3b82f6;
    box-shadow: 0 0 0 2px rgba(59,130,246,0.2);
  }
  select:disabled {
    opacity: 0.5;
    background: #f1f5f9;
  }
  .tags-container {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 4px;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    background: white;
    min-height: 34px;
    align-items: center;
    cursor: text;
    font-size: 13px;
  }
  .tags-container:focus-within {
    border-color: #3b82f6;
    box-shadow: 0 0 0 2px rgba(59,130,246,0.2);
  }
  .tag-chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 8px;
    background: #e2e8f0;
    border-radius: 12px;
    color: #334155;
    font-size: 12px;
    white-space: nowrap;
  }
  .tag-chip-remove {
    cursor: pointer;
    color: #94a3b8;
    font-size: 14px;
    line-height: 1;
    background: none;
    border: none;
    padding: 0;
    font-family: inherit;
  }
  .tag-chip-remove:hover { color: #ef4444; }
  .tag-text-input {
    border: none;
    outline: none;
    flex: 1;
    min-width: 80px;
    padding: 4px;
    font-size: 13px;
    font-family: inherit;
    color: #1e293b;
    background: white;
  }
  .tag-suggestions {
    position: absolute;
    left: 0;
    right: 0;
    background: white;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.1);
    max-height: 150px;
    overflow-y: auto;
    z-index: 10;
    margin-top: 2px;
  }
  .tag-suggestion {
    padding: 6px 10px;
    cursor: pointer;
    font-size: 13px;
    color: #1e293b;
  }
  .tag-suggestion:hover { background: #f1f5f9; }
  .tags-wrapper {
    position: relative;
  }
  .dialog-footer {
    padding: 12px 18px;
    display: flex;
    gap: 8px;
    justify-content: flex-end;
    border-top: 1px solid #e2e8f0;
  }
  button.btn {
    border: none;
    border-radius: 6px;
    padding: 8px 16px;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    transition: background-color 0.15s ease;
  }
  .btn-start {
    background: #22c55e;
    color: white;
  }
  .btn-start:hover { background: #16a34a; }
  .btn-start:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .btn-cancel {
    background: #f1f5f9;
    color: #475569;
  }
  .btn-cancel:hover { background: #e2e8f0; }
  .error-msg {
    color: #ef4444;
    font-size: 12px;
  }
  .loading-msg {
    color: #94a3b8;
    font-size: 12px;
    font-style: italic;
  }
`;

/** The host element for the currently open dialog (if any). */
let activeDialogHost: HTMLElement | null = null;

/** Close the currently open track dialog. */
export function closeTrackDialog(): void {
  if (activeDialogHost) {
    activeDialogHost.remove();
    activeDialogHost = null;
  }
}

/**
 * Handle confirmed tracking settings from the dialog.
 * Sends StartTrackItem to background and closes the dialog.
 */
export async function handleTrackConfirm(
  issueId: string,
  issueTitle: string,
  settings: TrackingSettings,
  contextUrl?: string,
): Promise<void> {
  const pageUrl = window.location.href;

  const result = await sendMessage({
    type: 'StartTrackItem',
    pageUrl,
    issueId,
    issueTitle,
    settings,
    contextUrl,
  });

  if (result.error) {
    console.error(`${LOG_PREFIX} Failed to start tracking:`, result.error);
  } else {
    console.log(`${LOG_PREFIX} Started tracking: ${issueId} ${issueTitle}`);
  }

  closeTrackDialog();
}

/**
 * Show the tracking dialog as a plain HTML overlay inside a manual Shadow Root.
 *
 * The dialog uses cascading dropdowns for customer/project/activity selection,
 * with pre-filled values from a URL pattern match when available.
 */
export async function showTrackDialog(
  _ctx: ContentScriptCtx,
  issueId: string,
  issueTitle: string,
  initial: Partial<TrackingSettings> | null = null,
  contextUrl?: string,
): Promise<void> {
  // Close any previously open dialog
  closeTrackDialog();

  // Complete settings show as a summary; partial ones (a project without its activity) prefill the dropdowns.
  const complete = !!(initial?.customerId && initial.projectId && initial.activityId);
  const savedSettings: Partial<TrackingSettings> | null = initial;

  // Create host element with Shadow Root
  const host = document.createElement('div');
  host.id = 'kimai-track-dialog-host';
  const shadow = host.attachShadow({ mode: 'open' });

  // Inject styles
  const styleEl = document.createElement('style');
  styleEl.textContent = DIALOG_CSS;
  shadow.appendChild(styleEl);

  // Build the dialog DOM
  const overlay = document.createElement('div');
  overlay.className = 'overlay';

  const dialog = document.createElement('div');
  dialog.className = 'dialog';

  // --- Header ---
  const header = document.createElement('div');
  header.className = 'dialog-header';
  const headerTitle = document.createElement('h3');
  headerTitle.textContent = 'Start Time Tracking';
  const issueInfo = document.createElement('div');
  issueInfo.className = 'issue-info';
  const issueIdSpan = document.createElement('span');
  issueIdSpan.className = 'issue-id';
  issueIdSpan.textContent = issueId;
  issueInfo.appendChild(issueIdSpan);
  issueInfo.appendChild(document.createTextNode(` ${issueTitle}`));
  header.appendChild(headerTitle);
  header.appendChild(issueInfo);

  // --- Body ---
  const body = document.createElement('div');
  body.className = 'dialog-body';

  // --- Footer ---
  const footer = document.createElement('div');
  footer.className = 'dialog-footer';

  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'btn btn-cancel';
  cancelBtn.textContent = 'Cancel';
  cancelBtn.addEventListener('click', () => closeTrackDialog());

  const startBtn = document.createElement('button');
  startBtn.className = 'btn btn-start';
  startBtn.textContent = 'Start Tracking';
  startBtn.disabled = true;

  footer.appendChild(cancelBtn);
  footer.appendChild(startBtn);

  dialog.appendChild(header);
  dialog.appendChild(body);
  dialog.appendChild(footer);
  overlay.appendChild(dialog);
  shadow.appendChild(overlay);

  // Close on overlay background click
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeTrackDialog();
  });

  // Close on Escape key
  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeTrackDialog();
  });
  overlay.setAttribute('tabindex', '-1');

  // Prevent keyboard events from leaking to the host page
  for (const eventName of ['keydown', 'keyup', 'keypress'] as const) {
    host.addEventListener(eventName, (e) => e.stopPropagation());
  }

  document.body.appendChild(host);
  activeDialogHost = host;
  overlay.focus();

  // --- Selection state ---
  let selectedCustomerId: number | null = savedSettings?.customerId ?? null;
  let selectedCustomerName = savedSettings?.customerName ?? '';
  let selectedProjectId: number | null = savedSettings?.projectId ?? null;
  let selectedProjectName = savedSettings?.projectName ?? '';
  let selectedActivityId: number | null = savedSettings?.activityId ?? null;
  let selectedActivityName = savedSettings?.activityName ?? '';
  let selectedTags: string[] = savedSettings?.tags ? [...savedSettings.tags] : [];

  function updateStartButton() {
    startBtn.disabled = !(selectedCustomerId && selectedProjectId && selectedActivityId);
  }

  startBtn.addEventListener('click', () => {
    if (!selectedCustomerId || !selectedProjectId || !selectedActivityId) return;

    const settings: TrackingSettings = {
      customerId: selectedCustomerId,
      customerName: selectedCustomerName,
      projectId: selectedProjectId,
      projectName: selectedProjectName,
      activityId: selectedActivityId,
      activityName: selectedActivityName,
      tags: selectedTags.length > 0 ? [...selectedTags] : undefined,
    };

    void handleTrackConfirm(issueId, issueTitle, settings, contextUrl);
  });

  // --- Render body based on saved settings ---
  if (complete) {
    renderSavedView();
  } else {
    renderDropdownView();
  }

  function renderSavedView() {
    body.textContent = '';

    const info = document.createElement('div');
    info.className = 'saved-info';
    const savedLabel = document.createElement('div');
    savedLabel.className = 'saved-label';
    savedLabel.textContent = 'Previously used settings';
    const savedDetail = document.createElement('div');
    savedDetail.className = 'saved-detail';
    let summaryText = `${selectedCustomerName} / ${selectedProjectName} / ${selectedActivityName}`;
    if (selectedTags.length > 0) {
      summaryText += ` · Tags: ${selectedTags.join(', ')}`;
    }
    savedDetail.textContent = summaryText;
    info.appendChild(savedLabel);
    info.appendChild(savedDetail);
    body.appendChild(info);

    const changeLink = document.createElement('button');
    changeLink.className = 'change-link';
    changeLink.textContent = 'Change customer / project / activity / tags';
    changeLink.addEventListener('click', () => renderDropdownView());
    body.appendChild(changeLink);

    updateStartButton();
  }

  /** Create a placeholder <option> element for a select dropdown. */
  function createPlaceholderOption(text: string): HTMLOptionElement {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = text;
    return opt;
  }

  /** Reset a select element to show only a placeholder option. */
  function resetSelect(select: HTMLSelectElement, placeholder: string): void {
    select.textContent = '';
    select.appendChild(createPlaceholderOption(placeholder));
  }

  function renderDropdownView() {
    body.textContent = '';

    // Customer dropdown
    const customerLabel = document.createElement('label');
    customerLabel.textContent = 'Customer';
    const customerSelect = document.createElement('select');
    resetSelect(customerSelect, '-- Select customer --');
    customerLabel.appendChild(customerSelect);
    body.appendChild(customerLabel);

    // Project dropdown
    const projectLabel = document.createElement('label');
    projectLabel.textContent = 'Project';
    const projectSelect = document.createElement('select');
    resetSelect(projectSelect, '-- Select project --');
    projectSelect.disabled = true;
    projectLabel.appendChild(projectSelect);
    body.appendChild(projectLabel);

    // Activity dropdown
    const activityLabel = document.createElement('label');
    activityLabel.textContent = 'Activity';
    const activitySelect = document.createElement('select');
    resetSelect(activitySelect, '-- Select activity --');
    activitySelect.disabled = true;
    activityLabel.appendChild(activitySelect);
    body.appendChild(activityLabel);

    // Tags input
    const tagsLabel = document.createElement('label');
    tagsLabel.textContent = 'Tags';
    const tagsWrapper = document.createElement('div');
    tagsWrapper.className = 'tags-wrapper';
    const tagsContainer = document.createElement('div');
    tagsContainer.className = 'tags-container';
    const tagTextInput = document.createElement('input');
    tagTextInput.type = 'text';
    tagTextInput.className = 'tag-text-input';
    tagTextInput.placeholder = 'Add tags...';
    const tagSuggestionsEl = document.createElement('div');
    tagSuggestionsEl.className = 'tag-suggestions';
    tagSuggestionsEl.style.display = 'none';

    // Render existing (pre-filled) tag chips
    function renderTagChips() {
      Array.from(tagsContainer.children).forEach((child) => {
        if (child !== tagTextInput) tagsContainer.removeChild(child);
      });
      for (let i = 0; i < selectedTags.length; i++) {
        const name = selectedTags[i] ?? '';
        const chip = document.createElement('span');
        chip.className = 'tag-chip';
        chip.textContent = name;
        const removeBtn = document.createElement('button');
        removeBtn.className = 'tag-chip-remove';
        removeBtn.textContent = '\u00D7';
        removeBtn.title = `Remove tag ${name}`;
        const idx = i;
        removeBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          selectedTags = selectedTags.filter((_, j) => j !== idx);
          renderTagChips();
        });
        chip.appendChild(removeBtn);
        tagsContainer.insertBefore(chip, tagTextInput);
      }
      tagTextInput.placeholder = selectedTags.length === 0 ? 'Add tags...' : '';
    }

    tagsContainer.appendChild(tagTextInput);
    renderTagChips();

    let tagDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    let lastFetchedSuggestions: string[] = [];

    function hideSuggestions() {
      tagSuggestionsEl.style.display = 'none';
      tagSuggestionsEl.textContent = '';
    }

    function showTagSuggestions(suggestions: string[]) {
      lastFetchedSuggestions = suggestions;
      tagSuggestionsEl.textContent = '';
      if (suggestions.length === 0) {
        hideSuggestions();
        return;
      }
      for (const s of suggestions) {
        const div = document.createElement('div');
        div.className = 'tag-suggestion';
        div.textContent = s;
        div.addEventListener('mousedown', () => {
          if (!selectedTags.includes(s)) {
            selectedTags = [...selectedTags, s];
            renderTagChips();
          }
          tagTextInput.value = '';
          hideSuggestions();
          tagTextInput.focus();
        });
        tagSuggestionsEl.appendChild(div);
      }
      tagSuggestionsEl.style.display = '';
    }

    tagTextInput.addEventListener('input', () => {
      const term = tagTextInput.value.trim();
      if (tagDebounceTimer) clearTimeout(tagDebounceTimer);
      if (!term) {
        lastFetchedSuggestions = [];
        hideSuggestions();
        return;
      }
      tagDebounceTimer = setTimeout(async () => {
        const result = await sendMessage({ type: 'FindTags', name: term });
        if (result.data) {
          const suggestions = result.data
            .map((t) => t.name)
            .filter((n) => !selectedTags.includes(n));
          showTagSuggestions(suggestions);
        }
      }, 300);
    });

    tagTextInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const val = tagTextInput.value.trim();
        if (val && !selectedTags.includes(val)) {
          const isExisting = lastFetchedSuggestions.includes(val);
          if (isExisting) {
            selectedTags = [...selectedTags, val];
            renderTagChips();
            tagTextInput.value = '';
            hideSuggestions();
          } else {
            // Tag doesn't exist — create it first
            tagTextInput.disabled = true;
            tagTextInput.placeholder = 'Creating tag...';
            void sendMessage({ type: 'CreateTag', data: { name: val, visible: true } })
              .then((result) => {
                if (result.error) {
                  console.warn(
                    '[kimai-bp:content] Failed to create tag, adding locally:',
                    result.error,
                  );
                }
              })
              .catch((err: unknown) => {
                console.warn(
                  '[kimai-bp:content] Error creating tag:',
                  err instanceof Error ? err.message : err,
                );
              })
              .finally(() => {
                tagTextInput.disabled = false;
                tagTextInput.placeholder = '';
                if (!selectedTags.includes(val)) {
                  selectedTags = [...selectedTags, val];
                  renderTagChips();
                }
                tagTextInput.value = '';
                hideSuggestions();
                tagTextInput.focus();
              });
          }
        } else {
          tagTextInput.value = '';
          hideSuggestions();
        }
      } else if (e.key === 'Backspace' && !tagTextInput.value && selectedTags.length > 0) {
        selectedTags = selectedTags.slice(0, -1);
        renderTagChips();
      } else if (e.key === 'Escape') {
        hideSuggestions();
      }
    });

    tagTextInput.addEventListener('blur', () => {
      setTimeout(() => hideSuggestions(), 200);
    });

    tagsContainer.addEventListener('click', () => tagTextInput.focus());
    tagsWrapper.appendChild(tagsContainer);
    tagsWrapper.appendChild(tagSuggestionsEl);
    tagsLabel.appendChild(tagsWrapper);
    body.appendChild(tagsLabel);

    // Error display
    const errorEl = document.createElement('div');
    errorEl.className = 'error-msg';
    errorEl.style.display = 'none';
    body.appendChild(errorEl);

    function showError(msg: string) {
      errorEl.textContent = msg;
      errorEl.style.display = 'block';
    }

    // Fetch and populate customers
    void (async () => {
      resetSelect(customerSelect, 'Loading...');
      const result = await sendMessage({ type: 'FetchCustomers' });
      if (result.error) {
        showError(result.error);
        resetSelect(customerSelect, '-- Select customer --');
        return;
      }
      const customers: Customer[] = result.data ?? [];
      resetSelect(customerSelect, '-- Select customer --');
      for (const c of customers) {
        const opt = document.createElement('option');
        opt.value = String(c.id);
        opt.textContent = c.name;
        if (c.id === selectedCustomerId) opt.selected = true;
        customerSelect.appendChild(opt);
      }

      // If pre-selected, fetch projects
      if (selectedCustomerId) {
        await fetchProjects(selectedCustomerId, customers);
      }
    })();

    customerSelect.addEventListener('change', () => {
      const val = customerSelect.value;
      if (!val) {
        selectedCustomerId = null;
        selectedCustomerName = '';
        selectedProjectId = null;
        selectedProjectName = '';
        selectedActivityId = null;
        selectedActivityName = '';
        resetSelect(projectSelect, '-- Select project --');
        projectSelect.disabled = true;
        resetSelect(activitySelect, '-- Select activity --');
        activitySelect.disabled = true;
        updateStartButton();
        return;
      }
      selectedCustomerId = Number(val);
      const opt = customerSelect.options[customerSelect.selectedIndex];
      selectedCustomerName = opt?.textContent ?? '';
      selectedProjectId = null;
      selectedProjectName = '';
      selectedActivityId = null;
      selectedActivityName = '';
      resetSelect(activitySelect, '-- Select activity --');
      activitySelect.disabled = true;
      updateStartButton();
      void fetchProjects(selectedCustomerId, []);
    });

    async function fetchProjects(customerId: number, _customers: Customer[]) {
      resetSelect(projectSelect, 'Loading...');
      projectSelect.disabled = true;
      const result = await sendMessage({ type: 'FetchProjects', customer: customerId });
      if (result.error) {
        showError(result.error);
        resetSelect(projectSelect, '-- Select project --');
        return;
      }
      const projects: Project[] = result.data ?? [];
      resetSelect(projectSelect, '-- Select project --');
      projectSelect.disabled = false;
      for (const p of projects) {
        const opt = document.createElement('option');
        opt.value = String(p.id);
        opt.textContent = p.name;
        if (p.id === selectedProjectId) opt.selected = true;
        projectSelect.appendChild(opt);
      }

      // If pre-selected, fetch activities
      if (selectedProjectId) {
        await fetchActivities(selectedProjectId);
      }
    }

    projectSelect.addEventListener('change', () => {
      const val = projectSelect.value;
      if (!val) {
        selectedProjectId = null;
        selectedProjectName = '';
        selectedActivityId = null;
        selectedActivityName = '';
        resetSelect(activitySelect, '-- Select activity --');
        activitySelect.disabled = true;
        updateStartButton();
        return;
      }
      selectedProjectId = Number(val);
      const opt = projectSelect.options[projectSelect.selectedIndex];
      selectedProjectName = opt?.textContent ?? '';
      selectedActivityId = null;
      selectedActivityName = '';
      updateStartButton();
      void fetchActivities(selectedProjectId);
    });

    async function fetchActivities(projectId: number) {
      resetSelect(activitySelect, 'Loading...');
      activitySelect.disabled = true;
      const result = await sendMessage({ type: 'FetchActivities', project: projectId });
      if (result.error) {
        showError(result.error);
        resetSelect(activitySelect, '-- Select activity --');
        return;
      }
      const activities: Activity[] = result.data ?? [];
      resetSelect(activitySelect, '-- Select activity --');
      activitySelect.disabled = false;
      for (const a of activities) {
        const opt = document.createElement('option');
        opt.value = String(a.id);
        opt.textContent = a.name;
        if (a.id === selectedActivityId) opt.selected = true;
        activitySelect.appendChild(opt);
      }

      // If pre-selected from saved settings, ensure button is enabled
      if (selectedActivityId) {
        updateStartButton();
      }
    }

    activitySelect.addEventListener('change', () => {
      const val = activitySelect.value;
      if (!val) {
        selectedActivityId = null;
        selectedActivityName = '';
        updateStartButton();
        return;
      }
      selectedActivityId = Number(val);
      const opt = activitySelect.options[activitySelect.selectedIndex];
      selectedActivityName = opt?.textContent ?? '';
      updateStartButton();
    });

    updateStartButton();
  }
}
