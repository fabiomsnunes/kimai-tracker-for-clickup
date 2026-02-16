/**
 * Profile manager component — allows users to browse, install, configure,
 * and remove platform profiles for task/issue management platforms.
 */

import { sendMessage } from '~/lib/messages';
import type { InstalledProfile, ProfileRegistryEntry } from '~/lib/profiles/types';

export class KimaiProfileManager extends HTMLElement {
  private _installedProfiles: InstalledProfile[] = [];
  private _registryEntries: ProfileRegistryEntry[] = [];
  private _loading = false;
  private _registryLoading = false;
  private _statusMessage = '';
  private _statusType: 'success' | 'error' | 'info' = 'info';
  private _showRegistry = false;
  private _addingDomainFor: string | null = null;
  private _newDomain = '';
  private _operatingOn: string | null = null;

  // DOM references
  private _shadow: ShadowRoot;
  private _installedList!: HTMLDivElement;
  private _registrySection!: HTMLDivElement;
  private _registryList!: HTMLDivElement;
  private _registryLoadingEl!: HTMLDivElement;
  private _statusEl!: HTMLDivElement;
  private _checkUpdatesBtn!: HTMLButtonElement;
  private _browseBtn!: HTMLButtonElement;

  constructor() {
    super();
    this._shadow = this.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      :host {
        display: block;
      }

      .section {
        margin-bottom: 24px;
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

      .profile-list {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .profile-card {
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        border-radius: 8px;
        padding: 14px;
        transition: border-color 0.15s ease;
      }

      .profile-card:hover {
        border-color: #cbd5e1;
      }

      .profile-card.disabled {
        opacity: 0.6;
      }

      .profile-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 6px;
      }

      .profile-name {
        font-size: 14px;
        font-weight: 600;
        color: #1e293b;
      }

      .profile-version {
        font-size: 11px;
        color: #94a3b8;
        margin-left: 8px;
      }

      .profile-description {
        font-size: 12px;
        color: #64748b;
        margin-bottom: 8px;
        line-height: 1.4;
      }

      .profile-meta {
        display: flex;
        gap: 12px;
        font-size: 11px;
        color: #94a3b8;
        margin-bottom: 8px;
      }

      .profile-domains {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        margin-bottom: 8px;
      }

      .domain-tag {
        background: #e2e8f0;
        color: #475569;
        font-size: 11px;
        padding: 2px 8px;
        border-radius: 10px;
      }

      .domain-tag.custom {
        background: #dbeafe;
        color: #2563eb;
      }

      .domain-tag .remove-btn {
        background: none;
        border: none;
        color: #94a3b8;
        cursor: pointer;
        font-size: 12px;
        padding: 0 0 0 4px;
        line-height: 1;
      }

      .domain-tag .remove-btn:hover {
        color: #dc2626;
      }

      .profile-actions {
        display: flex;
        gap: 8px;
        align-items: center;
      }

      .add-domain-row {
        display: flex;
        gap: 6px;
        margin-top: 8px;
      }

      .add-domain-row input {
        flex: 1;
        padding: 4px 8px;
        border: 1px solid #cbd5e1;
        border-radius: 4px;
        font-size: 12px;
        font-family: inherit;
      }

      .add-domain-row input:focus {
        outline: none;
        border-color: #3b82f6;
        box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.2);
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
        padding: 2px 8px;
        font-size: 11px;
      }

      .toggle-switch {
        position: relative;
        width: 36px;
        height: 20px;
        flex-shrink: 0;
      }

      .toggle-switch input {
        opacity: 0;
        width: 0;
        height: 0;
      }

      .toggle-slider {
        position: absolute;
        cursor: pointer;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        background-color: #cbd5e1;
        border-radius: 10px;
        transition: 0.2s;
      }

      .toggle-slider::before {
        position: absolute;
        content: '';
        height: 16px;
        width: 16px;
        left: 2px;
        bottom: 2px;
        background-color: white;
        border-radius: 50%;
        transition: 0.2s;
      }

      .toggle-switch input:checked + .toggle-slider {
        background-color: #3b82f6;
      }

      .toggle-switch input:checked + .toggle-slider::before {
        transform: translateX(16px);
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

      .status-message.info {
        background: #f0f9ff;
        color: #2563eb;
        border: 1px solid #bfdbfe;
      }

      .status-message.hidden {
        display: none;
      }

      .loading {
        text-align: center;
        padding: 16px;
        color: #94a3b8;
        font-size: 13px;
      }

      .hidden {
        display: none;
      }
    `;
    this._shadow.appendChild(style);

    // --- Installed Profiles Section ---
    const installedSection = document.createElement('div');
    installedSection.className = 'section';

    const installedTitle = document.createElement('div');
    installedTitle.className = 'section-title';
    const titleSpan = document.createElement('span');
    titleSpan.textContent = 'Installed Profiles';
    const titleActions = document.createElement('div');
    titleActions.style.display = 'flex';
    titleActions.style.gap = '8px';

    this._checkUpdatesBtn = document.createElement('button');
    this._checkUpdatesBtn.className = 'btn-secondary';
    this._checkUpdatesBtn.textContent = 'Check Updates';
    this._checkUpdatesBtn.addEventListener('click', () => void this._checkUpdates());

    this._browseBtn = document.createElement('button');
    this._browseBtn.className = 'btn-primary';
    this._browseBtn.textContent = 'Browse Profiles';
    this._browseBtn.addEventListener('click', () => void this._fetchRegistry());

    titleActions.appendChild(this._checkUpdatesBtn);
    titleActions.appendChild(this._browseBtn);
    installedTitle.appendChild(titleSpan);
    installedTitle.appendChild(titleActions);
    installedSection.appendChild(installedTitle);

    this._installedList = document.createElement('div');
    this._installedList.className = 'profile-list';
    installedSection.appendChild(this._installedList);
    this._shadow.appendChild(installedSection);

    // --- Registry Section (hidden by default) ---
    this._registrySection = document.createElement('div');
    this._registrySection.className = 'section hidden';

    const registryTitle = document.createElement('div');
    registryTitle.className = 'section-title';
    registryTitle.textContent = 'Available Profiles';
    this._registrySection.appendChild(registryTitle);

    this._registryLoadingEl = document.createElement('div');
    this._registryLoadingEl.className = 'loading hidden';
    this._registryLoadingEl.textContent = 'Loading available profiles...';
    this._registrySection.appendChild(this._registryLoadingEl);

    this._registryList = document.createElement('div');
    this._registryList.className = 'profile-list';
    this._registrySection.appendChild(this._registryList);

    this._shadow.appendChild(this._registrySection);

    // --- Status message ---
    this._statusEl = document.createElement('div');
    this._statusEl.className = 'status-message hidden';
    this._shadow.appendChild(this._statusEl);
  }

  async connectedCallback() {
    await this._loadInstalledProfiles();
  }

  private async _loadInstalledProfiles() {
    const result = await sendMessage({ type: 'GetInstalledProfiles' });
    if (result.data) {
      this._installedProfiles = result.data;
    }
    this._renderInstalledList();
  }

  private async _fetchRegistry() {
    this._registryLoading = true;
    this._showRegistry = true;
    this._statusMessage = '';
    this._render();

    const result = await sendMessage({ type: 'FetchProfileRegistry' });

    this._registryLoading = false;

    if (result.error) {
      this._statusType = 'error';
      this._statusMessage = `Failed to fetch profiles: ${result.error}`;
    } else if (result.data) {
      this._registryEntries = result.data;
    }

    this._render();
  }

  private async _downloadProfile(entry: ProfileRegistryEntry) {
    this._operatingOn = entry.id;
    this._statusMessage = '';
    this._render();

    const result = await sendMessage({ type: 'DownloadProfile', entry });

    this._operatingOn = null;

    if (result.error) {
      this._statusType = 'error';
      this._statusMessage = `Failed to install "${entry.name}": ${result.error}`;
    } else {
      this._statusType = 'success';
      this._statusMessage = `Installed "${entry.name}" successfully.`;
      await this._loadInstalledProfiles();
    }

    this._render();
  }

  private async _removeProfile(profileId: string) {
    this._operatingOn = profileId;
    this._statusMessage = '';
    this._render();

    const result = await sendMessage({ type: 'RemoveProfile', profileId });

    this._operatingOn = null;

    if (result.error) {
      this._statusType = 'error';
      this._statusMessage = `Failed to remove profile: ${result.error}`;
    } else {
      this._statusType = 'success';
      this._statusMessage = 'Profile removed.';
      await this._loadInstalledProfiles();
    }

    this._render();
  }

  private async _toggleProfile(profileId: string, enabled: boolean) {
    await sendMessage({ type: 'ToggleProfile', profileId, enabled });
    await this._loadInstalledProfiles();
  }

  private async _addCustomDomain(profileId: string) {
    if (!this._newDomain.trim()) return;

    const result = await sendMessage({
      type: 'AddCustomDomain',
      profileId,
      domain: this._newDomain.trim(),
    });

    if (result.error) {
      this._statusType = 'error';
      this._statusMessage = result.error;
      this._render();
    } else {
      this._newDomain = '';
      this._addingDomainFor = null;
      await this._loadInstalledProfiles();
    }
  }

  private async _removeCustomDomain(profileId: string, domain: string) {
    await sendMessage({ type: 'RemoveCustomDomain', profileId, domain });
    await this._loadInstalledProfiles();
  }

  private async _checkUpdates() {
    this._loading = true;
    this._statusMessage = '';
    this._render();

    const result = await sendMessage({ type: 'CheckProfileUpdates' });

    this._loading = false;

    if (result.error) {
      this._statusType = 'error';
      this._statusMessage = `Update check failed: ${result.error}`;
    } else if (result.data && result.data.length > 0) {
      this._statusType = 'success';
      this._statusMessage = `Updated profiles: ${result.data.join(', ')}`;
      await this._loadInstalledProfiles();
    } else {
      this._statusType = 'info';
      this._statusMessage = 'All profiles are up to date.';
    }

    this._render();
  }

  private _isInstalled(profileId: string): boolean {
    return this._installedProfiles.some((p) => p.definition.id === profileId);
  }

  /**
   * Format a platform version range for display.
   * - Min only: "18.0+"
   * - Min and max: "16.0 – 18.x"
   */
  private _formatVersionRange(min: string, max?: string): string {
    if (max) {
      return `${min} \u2013 ${max}`;
    }
    return `${min}+`;
  }

  private _buildInstalledProfileCard(profile: InstalledProfile): HTMLDivElement {
    const { definition } = profile;
    const allDomains = definition.domains;

    const card = document.createElement('div');
    card.className = `profile-card${profile.enabled ? '' : ' disabled'}`;

    // Header
    const header = document.createElement('div');
    header.className = 'profile-header';

    const nameContainer = document.createElement('div');
    const nameSpan = document.createElement('span');
    nameSpan.className = 'profile-name';
    nameSpan.textContent = definition.name;
    const versionSpan = document.createElement('span');
    versionSpan.className = 'profile-version';
    versionSpan.textContent = `v${definition.profileVersion}`;
    nameContainer.appendChild(nameSpan);
    nameContainer.appendChild(versionSpan);

    const actionsDiv = document.createElement('div');
    actionsDiv.className = 'profile-actions';

    // Toggle switch
    const toggleLabel = document.createElement('label');
    toggleLabel.className = 'toggle-switch';
    const toggleInput = document.createElement('input');
    toggleInput.type = 'checkbox';
    toggleInput.checked = profile.enabled;
    toggleInput.addEventListener(
      'change',
      () => void this._toggleProfile(definition.id, !profile.enabled),
    );
    const toggleSlider = document.createElement('span');
    toggleSlider.className = 'toggle-slider';
    toggleLabel.appendChild(toggleInput);
    toggleLabel.appendChild(toggleSlider);

    // Remove button
    const removeBtn = document.createElement('button');
    removeBtn.className = 'btn-danger btn-small';
    removeBtn.disabled = this._operatingOn === definition.id;
    removeBtn.textContent = 'Remove';
    removeBtn.addEventListener('click', () => void this._removeProfile(definition.id));

    actionsDiv.appendChild(toggleLabel);
    actionsDiv.appendChild(removeBtn);
    header.appendChild(nameContainer);
    header.appendChild(actionsDiv);
    card.appendChild(header);

    // Description
    const desc = document.createElement('div');
    desc.className = 'profile-description';
    desc.textContent = definition.description;
    card.appendChild(desc);

    // Meta
    const meta = document.createElement('div');
    meta.className = 'profile-meta';
    const platformSpan = document.createElement('span');
    platformSpan.textContent = `${definition.platform} ${this._formatVersionRange(definition.platformVersionMin, definition.platformVersionMax)}`;
    const updatedSpan = document.createElement('span');
    updatedSpan.textContent = `Updated: ${new Date(profile.lastUpdated).toLocaleDateString()}`;
    meta.appendChild(platformSpan);
    meta.appendChild(updatedSpan);
    card.appendChild(meta);

    // Domains
    const domainsDiv = document.createElement('div');
    domainsDiv.className = 'profile-domains';

    for (const d of allDomains) {
      const tag = document.createElement('span');
      tag.className = 'domain-tag';
      tag.textContent = d;
      domainsDiv.appendChild(tag);
    }

    for (const d of profile.customDomains) {
      const tag = document.createElement('span');
      tag.className = 'domain-tag custom';
      tag.textContent = d;
      const removeX = document.createElement('button');
      removeX.className = 'remove-btn';
      removeX.title = 'Remove custom domain';
      removeX.textContent = 'x';
      removeX.addEventListener('click', () => void this._removeCustomDomain(definition.id, d));
      tag.appendChild(removeX);
      domainsDiv.appendChild(tag);
    }

    const addDomainBtn = document.createElement('button');
    addDomainBtn.className = 'btn-secondary btn-small';
    addDomainBtn.textContent = '+ Domain';
    addDomainBtn.addEventListener('click', () => {
      this._addingDomainFor = definition.id;
      this._newDomain = '';
      this._renderInstalledList();
    });
    domainsDiv.appendChild(addDomainBtn);
    card.appendChild(domainsDiv);

    // Add domain input row (conditional)
    if (this._addingDomainFor === definition.id) {
      const addRow = document.createElement('div');
      addRow.className = 'add-domain-row';
      const addInput = document.createElement('input');
      addInput.type = 'text';
      addInput.placeholder = 'example.com';
      addInput.value = this._newDomain;
      addInput.addEventListener('input', (e: Event) => {
        const input = e.target as HTMLInputElement;
        this._newDomain = input.value;
      });
      addInput.addEventListener('keydown', (e: KeyboardEvent) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          void this._addCustomDomain(definition.id);
        } else if (e.key === 'Escape') {
          this._addingDomainFor = null;
          this._newDomain = '';
          this._renderInstalledList();
        }
      });
      const addBtn = document.createElement('button');
      addBtn.className = 'btn-primary btn-small';
      addBtn.textContent = 'Add';
      addBtn.addEventListener('click', () => void this._addCustomDomain(definition.id));
      addRow.appendChild(addInput);
      addRow.appendChild(addBtn);
      card.appendChild(addRow);
    }

    return card;
  }

  private _buildRegistryEntryCard(entry: ProfileRegistryEntry): HTMLDivElement {
    const installed = this._isInstalled(entry.id);

    const card = document.createElement('div');
    card.className = 'profile-card';

    // Header
    const header = document.createElement('div');
    header.className = 'profile-header';

    const nameContainer = document.createElement('div');
    const nameSpan = document.createElement('span');
    nameSpan.className = 'profile-name';
    nameSpan.textContent = entry.name;
    const versionSpan = document.createElement('span');
    versionSpan.className = 'profile-version';
    versionSpan.textContent = `v${entry.profileVersion}`;
    nameContainer.appendChild(nameSpan);
    nameContainer.appendChild(versionSpan);

    const installBtn = document.createElement('button');
    installBtn.className = 'btn-primary btn-small';
    installBtn.disabled = installed || this._operatingOn === entry.id;
    installBtn.textContent = installed
      ? 'Installed'
      : this._operatingOn === entry.id
        ? 'Installing...'
        : 'Install';
    installBtn.addEventListener('click', () => void this._downloadProfile(entry));

    header.appendChild(nameContainer);
    header.appendChild(installBtn);
    card.appendChild(header);

    // Description
    const desc = document.createElement('div');
    desc.className = 'profile-description';
    desc.textContent = entry.description;
    card.appendChild(desc);

    // Meta
    const meta = document.createElement('div');
    meta.className = 'profile-meta';
    const platformSpan = document.createElement('span');
    platformSpan.textContent = `${entry.platform} ${this._formatVersionRange(entry.platformVersionMin, entry.platformVersionMax)}`;
    meta.appendChild(platformSpan);
    card.appendChild(meta);

    // Domains
    const domainsDiv = document.createElement('div');
    domainsDiv.className = 'profile-domains';
    for (const d of entry.domains) {
      const tag = document.createElement('span');
      tag.className = 'domain-tag';
      tag.textContent = d;
      domainsDiv.appendChild(tag);
    }
    card.appendChild(domainsDiv);

    return card;
  }

  private _renderInstalledList() {
    // Clear and rebuild
    while (this._installedList.firstChild) {
      this._installedList.removeChild(this._installedList.firstChild);
    }

    if (this._installedProfiles.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'No profiles installed. Click "Browse Profiles" to get started.';
      this._installedList.appendChild(empty);
    } else {
      for (const profile of this._installedProfiles) {
        this._installedList.appendChild(this._buildInstalledProfileCard(profile));
      }
    }
  }

  private _renderRegistryList() {
    // Clear and rebuild
    while (this._registryList.firstChild) {
      this._registryList.removeChild(this._registryList.firstChild);
    }

    if (this._registryEntries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'No profiles found in repository.';
      this._registryList.appendChild(empty);
    } else {
      for (const entry of this._registryEntries) {
        this._registryList.appendChild(this._buildRegistryEntryCard(entry));
      }
    }
  }

  private _render() {
    // Update top-level button states
    this._checkUpdatesBtn.disabled = this._loading;
    this._checkUpdatesBtn.textContent = this._loading ? 'Checking...' : 'Check Updates';
    this._browseBtn.disabled = this._registryLoading;
    this._browseBtn.textContent = this._registryLoading ? 'Loading...' : 'Browse Profiles';

    // Installed list
    this._renderInstalledList();

    // Registry section visibility
    if (this._showRegistry) {
      this._registrySection.classList.remove('hidden');

      if (this._registryLoading) {
        this._registryLoadingEl.classList.remove('hidden');
        this._registryList.classList.add('hidden');
      } else {
        this._registryLoadingEl.classList.add('hidden');
        this._registryList.classList.remove('hidden');
        this._renderRegistryList();
      }
    } else {
      this._registrySection.classList.add('hidden');
    }

    // Status message
    if (this._statusMessage) {
      this._statusEl.className = `status-message ${this._statusType}`;
      this._statusEl.textContent = this._statusMessage;
    } else {
      this._statusEl.className = 'status-message hidden';
      this._statusEl.textContent = '';
    }
  }
}

if (
  typeof customElements !== 'undefined' &&
  customElements !== null &&
  !customElements.get('kimai-profile-manager')
) {
  customElements.define('kimai-profile-manager', KimaiProfileManager);
}

declare global {
  interface HTMLElementTagNameMap {
    'kimai-profile-manager': KimaiProfileManager;
  }
}
