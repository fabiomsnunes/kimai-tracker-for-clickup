/**
 * Profile manager component — allows users to browse, install, configure,
 * and remove platform profiles for task/issue management platforms.
 */

import { LitElement, html, css, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import { sendMessage } from '~/lib/messages';
import type { InstalledProfile, ProfileRegistryEntry } from '~/lib/profiles/types';

@customElement('kimai-profile-manager')
export class KimaiProfileManager extends LitElement {
  static styles = css`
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

    .loading {
      text-align: center;
      padding: 16px;
      color: #94a3b8;
      font-size: 13px;
    }
  `;

  @state() private _installedProfiles: InstalledProfile[] = [];
  @state() private _registryEntries: ProfileRegistryEntry[] = [];
  @state() private _loading = false;
  @state() private _registryLoading = false;
  @state() private _statusMessage = '';
  @state() private _statusType: 'success' | 'error' | 'info' = 'info';
  @state() private _showRegistry = false;
  @state() private _addingDomainFor: string | null = null;
  @state() private _newDomain = '';
  @state() private _operatingOn: string | null = null;

  override async connectedCallback() {
    super.connectedCallback();
    await this._loadInstalledProfiles();
  }

  private async _loadInstalledProfiles() {
    const result = await sendMessage({ type: 'GetInstalledProfiles' });
    if (result.data) {
      this._installedProfiles = result.data;
    }
  }

  private async _fetchRegistry() {
    this._registryLoading = true;
    this._showRegistry = true;
    this._statusMessage = '';

    const result = await sendMessage({ type: 'FetchProfileRegistry' });

    this._registryLoading = false;

    if (result.error) {
      this._statusType = 'error';
      this._statusMessage = `Failed to fetch profiles: ${result.error}`;
    } else if (result.data) {
      this._registryEntries = result.data;
    }
  }

  private async _downloadProfile(entry: ProfileRegistryEntry) {
    this._operatingOn = entry.id;
    this._statusMessage = '';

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
  }

  private async _removeProfile(profileId: string) {
    this._operatingOn = profileId;
    this._statusMessage = '';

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
  }

  private _onNewDomainInput(e: Event) {
    const input = e.target as HTMLInputElement;
    this._newDomain = input.value;
  }

  private _onNewDomainKeydown(e: KeyboardEvent, profileId: string) {
    if (e.key === 'Enter') {
      e.preventDefault();
      void this._addCustomDomain(profileId);
    } else if (e.key === 'Escape') {
      this._addingDomainFor = null;
      this._newDomain = '';
    }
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
      return `${min} – ${max}`;
    }
    return `${min}+`;
  }

  private _renderInstalledProfile(profile: InstalledProfile) {
    const { definition } = profile;
    const allDomains = definition.domains;

    return html`
      <div class="profile-card ${profile.enabled ? '' : 'disabled'}">
        <div class="profile-header">
          <div>
            <span class="profile-name">${definition.name}</span>
            <span class="profile-version">v${definition.profileVersion}</span>
          </div>
          <div class="profile-actions">
            <label class="toggle-switch">
              <input
                type="checkbox"
                .checked=${profile.enabled}
                @change=${() => this._toggleProfile(definition.id, !profile.enabled)}
              />
              <span class="toggle-slider"></span>
            </label>
            <button
              class="btn-danger btn-small"
              ?disabled=${this._operatingOn === definition.id}
              @click=${() => this._removeProfile(definition.id)}
            >
              Remove
            </button>
          </div>
        </div>

        <div class="profile-description">${definition.description}</div>

        <div class="profile-meta">
          <span
            >${definition.platform}
            ${this._formatVersionRange(
              definition.platformVersionMin,
              definition.platformVersionMax,
            )}</span
          >
          <span>Updated: ${new Date(profile.lastUpdated).toLocaleDateString()}</span>
        </div>

        <div class="profile-domains">
          ${allDomains.map((d) => html`<span class="domain-tag">${d}</span>`)}
          ${profile.customDomains.map(
            (d) => html`
              <span class="domain-tag custom">
                ${d}
                <button
                  class="remove-btn"
                  title="Remove custom domain"
                  @click=${() => this._removeCustomDomain(definition.id, d)}
                >
                  x
                </button>
              </span>
            `,
          )}
          <button
            class="btn-secondary btn-small"
            @click=${() => {
              this._addingDomainFor = definition.id;
              this._newDomain = '';
            }}
          >
            + Domain
          </button>
        </div>

        ${this._addingDomainFor === definition.id
          ? html`
              <div class="add-domain-row">
                <input
                  type="text"
                  placeholder="example.com"
                  .value=${this._newDomain}
                  @input=${this._onNewDomainInput}
                  @keydown=${(e: KeyboardEvent) => this._onNewDomainKeydown(e, definition.id)}
                />
                <button
                  class="btn-primary btn-small"
                  @click=${() => this._addCustomDomain(definition.id)}
                >
                  Add
                </button>
              </div>
            `
          : nothing}
      </div>
    `;
  }

  private _renderRegistryEntry(entry: ProfileRegistryEntry) {
    const installed = this._isInstalled(entry.id);

    return html`
      <div class="profile-card">
        <div class="profile-header">
          <div>
            <span class="profile-name">${entry.name}</span>
            <span class="profile-version">v${entry.profileVersion}</span>
          </div>
          <button
            class="btn-primary btn-small"
            ?disabled=${installed || this._operatingOn === entry.id}
            @click=${() => this._downloadProfile(entry)}
          >
            ${installed
              ? 'Installed'
              : this._operatingOn === entry.id
                ? 'Installing...'
                : 'Install'}
          </button>
        </div>
        <div class="profile-description">${entry.description}</div>
        <div class="profile-meta">
          <span
            >${entry.platform}
            ${this._formatVersionRange(entry.platformVersionMin, entry.platformVersionMax)}</span
          >
        </div>
        <div class="profile-domains">
          ${entry.domains.map((d) => html`<span class="domain-tag">${d}</span>`)}
        </div>
      </div>
    `;
  }

  render() {
    return html`
      <!-- Installed Profiles -->
      <div class="section">
        <div class="section-title">
          <span>Installed Profiles</span>
          <div style="display: flex; gap: 8px;">
            <button class="btn-secondary" ?disabled=${this._loading} @click=${this._checkUpdates}>
              ${this._loading ? 'Checking...' : 'Check Updates'}
            </button>
            <button
              class="btn-primary"
              ?disabled=${this._registryLoading}
              @click=${this._fetchRegistry}
            >
              ${this._registryLoading ? 'Loading...' : 'Browse Profiles'}
            </button>
          </div>
        </div>

        <div class="profile-list">
          ${this._installedProfiles.length === 0
            ? html`<div class="empty-state">
                No profiles installed. Click "Browse Profiles" to get started.
              </div>`
            : this._installedProfiles.map((p) => this._renderInstalledProfile(p))}
        </div>
      </div>

      <!-- Available Profiles (from registry) -->
      ${this._showRegistry
        ? html`
            <div class="section">
              <div class="section-title">Available Profiles</div>
              ${this._registryLoading
                ? html`<div class="loading">Loading available profiles...</div>`
                : html`
                    <div class="profile-list">
                      ${this._registryEntries.length === 0
                        ? html`<div class="empty-state">No profiles found in repository.</div>`
                        : this._registryEntries.map((e) => this._renderRegistryEntry(e))}
                    </div>
                  `}
            </div>
          `
        : nothing}
      ${this._statusMessage
        ? html`<div class="status-message ${this._statusType}">${this._statusMessage}</div>`
        : nothing}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'kimai-profile-manager': KimaiProfileManager;
  }
}
