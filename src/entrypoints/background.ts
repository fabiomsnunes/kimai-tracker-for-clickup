/**
 * Background service worker — single source of truth for API calls and timer state.
 *
 * All Kimai API interactions are routed through this service worker.
 * Content scripts and popup communicate via typed messages.
 */

import * as api from '~/lib/api/client';
import { findMatchingPattern, getSavePattern, savePatternSettings } from '~/lib/patterns/matcher';
import * as profiles from '~/lib/profiles/manager';
import {
  activeTimesheet,
  cachedActivities,
  cachedProjects,
  debugMatchDomain,
  debugMode,
  debugProfileYaml,
  descriptionTemplate,
  installedProfiles,
  kimaiBaseUrl,
  lastUsedTags,
  pinBannerDismissed,
  profileRepositoryUrl,
  recentTrackings,
  timerTemplates,
  urlPatterns,
  widgetVisible,
} from '~/lib/storage';
import { renderDescriptionTemplate, DEFAULT_DESCRIPTION_TEMPLATE } from '~/lib/templates';
import { formatDateForKimai } from '~/lib/utils';

import type { BackgroundMessage, MessageResponseMap } from '~/lib/messages';
import type { RecentTracking, TrackingOrigin } from '~/lib/api/types';
import { MAX_RECENT_TRACKINGS } from '~/lib/api/types';
import type { SettingsExportData } from '~/lib/storage/types';

const LOG_PREFIX = '[kimai-bp:background]';

export default defineBackground(() => {
  console.log(`${LOG_PREFIX} Service worker started`);

  // -------------------------------------------------------------------------
  // First-install: open options page so user can configure the extension
  // -------------------------------------------------------------------------

  browser.runtime.onInstalled.addListener((details) => {
    if (details.reason === 'install') {
      console.log(`${LOG_PREFIX} First install detected — opening options page`);
      browser.runtime.openOptionsPage();
    }
  });

  /**
   * Tracks the origin of the currently active timer so we can record it
   * as a {@link RecentTracking} when the timer is stopped.
   * Reset to `null` after each stop.
   */
  let activeTimerOrigin: TrackingOrigin | null = null;

  // -------------------------------------------------------------------------
  // Message handler
  // -------------------------------------------------------------------------

  browser.runtime.onMessage.addListener(
    (message: unknown, _sender: unknown, sendResponse: (response: unknown) => void) => {
      const msg = message as BackgroundMessage;
      console.log(`${LOG_PREFIX} Received message:`, msg.type);
      handleMessage(msg)
        .then(sendResponse)
        .catch((err: unknown) => {
          console.error(`${LOG_PREFIX} Unhandled error in message handler:`, err);
          sendResponse({ error: err instanceof Error ? err.message : 'Unknown error' });
        });
      // Return true to indicate we will call sendResponse asynchronously.
      // This is required for Chrome's chrome.runtime.onMessage API which
      // does not support returning a Promise from the listener (unlike the
      // Firefox WebExtension polyfill).
      return true;
    },
  );

  /**
   * Records a completed timesheet entry as a recent tracking.
   *
   * Resolves project/activity names from cached data. Deduplicates by
   * project+activity+description combo (updates `lastUsed` if existing).
   * Caps the list at {@link MAX_RECENT_TRACKINGS}.
   */
  async function recordRecentTracking(
    entry: { project: number; activity: number; description: string | null; tags: string[] },
    origin: TrackingOrigin,
  ): Promise<void> {
    try {
      // Resolve human-readable names from cached data
      const projects = await cachedProjects.getValue();
      const activities = await cachedActivities.getValue();

      const project = projects.find((p) => p.id === entry.project);
      const activity = activities.find((a) => a.id === entry.activity);

      const tracking: RecentTracking = {
        projectId: entry.project,
        projectName: project?.name ?? `Project #${entry.project}`,
        activityId: entry.activity,
        activityName: activity?.name ?? `Activity #${entry.activity}`,
        description: entry.description ?? '',
        tags: entry.tags.join(','),
        origin,
        lastUsed: new Date().toISOString(),
      };

      const existing = await recentTrackings.getValue();

      // Deduplicate: same project + activity + description = same tracking
      const dedupeKey = (t: RecentTracking): string =>
        `${t.projectId}:${t.activityId}:${t.description}`;
      const key = dedupeKey(tracking);
      const filtered = existing.filter((t) => dedupeKey(t) !== key);

      // Prepend new entry (most recent first), cap at max
      const updated = [tracking, ...filtered].slice(0, MAX_RECENT_TRACKINGS);
      await recentTrackings.setValue(updated);

      console.log(
        `${LOG_PREFIX} Recorded recent tracking: ${tracking.projectName} / ${tracking.activityName} (${origin})`,
      );
    } catch (err: unknown) {
      console.error(
        `${LOG_PREFIX} Failed to record recent tracking:`,
        err instanceof Error ? err.message : err,
      );
    }
  }

  /**
   * Returns recent trackings filtered to exclude those started via issue
   * widgets and those that duplicate a template (same project + activity +
   * description).
   */
  async function getFilteredRecentTrackings(): Promise<RecentTracking[]> {
    const all = await recentTrackings.getValue();
    const templates = await timerTemplates.getValue();

    return all.filter((tracking) => {
      // Exclude issue-originated trackings
      if (tracking.origin === 'issue') return false;

      // Exclude trackings that match a template (same project + activity + description)
      const matchesTemplate = templates.some(
        (tpl) =>
          tpl.projectId === tracking.projectId &&
          tpl.activityId === tracking.activityId &&
          (tpl.description ?? '') === tracking.description,
      );
      if (matchesTemplate) return false;

      return true;
    });
  }

  // -----------------------------------------------------------------------
  // Individual message handlers
  //
  // Each handler is a named function that processes one message type.
  // The dispatch map at the bottom routes messages to these handlers.
  // -----------------------------------------------------------------------

  // --- API proxies ---

  async function handlePing() {
    return api.ping();
  }

  async function handleGetActiveTimesheets() {
    const result = await api.getActiveTimesheets();
    if (result.data && result.data.length > 0) {
      await activeTimesheet.setValue(result.data[0] ?? null);
    } else if (result.data) {
      await activeTimesheet.setValue(null);
    }
    return result;
  }

  async function handleGetRecentTimesheets(
    message: Extract<BackgroundMessage, { type: 'GetRecentTimesheets' }>,
  ) {
    return api.getRecentTimesheets(message.page, message.size);
  }

  async function handleStartTimer(message: Extract<BackgroundMessage, { type: 'StartTimer' }>) {
    const result = await api.startTimesheet(message.data);
    if (result.data) {
      await activeTimesheet.setValue(result.data);
      activeTimerOrigin = 'manual';
      await lastUsedTags.setValue(message.data.tags ? message.data.tags.split(',') : []);
    }
    return result;
  }

  async function handleStopTimer(message: Extract<BackgroundMessage, { type: 'StopTimer' }>) {
    const stoppedOrigin = activeTimerOrigin ?? 'manual';
    const result = await api.stopTimesheet(message.id);
    if (result.data) {
      await activeTimesheet.setValue(null);
      activeTimerOrigin = null;
      await recordRecentTracking(result.data, stoppedOrigin);
    }
    return result;
  }

  async function handleRestartTimer(message: Extract<BackgroundMessage, { type: 'RestartTimer' }>) {
    const result = await api.restartTimesheet(message.id);
    if (result.data) {
      await activeTimesheet.setValue(result.data);
      activeTimerOrigin = 'manual';
    }
    return result;
  }

  async function handleFetchCustomers(
    message: Extract<BackgroundMessage, { type: 'FetchCustomers' }>,
  ) {
    return api.getCustomers(message.term ? { term: message.term } : undefined);
  }

  async function handleFetchProjects(
    message: Extract<BackgroundMessage, { type: 'FetchProjects' }>,
  ) {
    return api.getProjects(message.customer ? { customer: message.customer } : undefined);
  }

  async function handleFetchActivities(
    message: Extract<BackgroundMessage, { type: 'FetchActivities' }>,
  ) {
    return api.getActivities(message.project ? { project: message.project } : undefined);
  }

  async function handleFindTags(message: Extract<BackgroundMessage, { type: 'FindTags' }>) {
    return api.findTags(message.name ? { name: message.name } : undefined);
  }

  async function handleCreateTag(message: Extract<BackgroundMessage, { type: 'CreateTag' }>) {
    return api.createTag(message.data);
  }

  // --- Profile management ---

  async function handleFetchProfileRegistry() {
    try {
      return { data: await profiles.fetchRegistry() };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to fetch registry' };
    }
  }

  async function handleDownloadProfile(
    message: Extract<BackgroundMessage, { type: 'DownloadProfile' }>,
  ) {
    try {
      return { data: await profiles.downloadProfile(message.entry) };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to download profile' };
    }
  }

  async function handleRemoveProfile(
    message: Extract<BackgroundMessage, { type: 'RemoveProfile' }>,
  ) {
    try {
      await profiles.removeProfile(message.profileId);
      return { data: { removed: true } };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to remove profile' };
    }
  }

  async function handleToggleProfile(
    message: Extract<BackgroundMessage, { type: 'ToggleProfile' }>,
  ) {
    try {
      await profiles.toggleProfile(message.profileId, message.enabled);
      return { data: { toggled: true } };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to toggle profile' };
    }
  }

  async function handleAddCustomDomain(
    message: Extract<BackgroundMessage, { type: 'AddCustomDomain' }>,
  ) {
    try {
      await profiles.addCustomDomain(message.profileId, message.domain);
      return { data: { added: true } };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to add custom domain' };
    }
  }

  async function handleRemoveCustomDomain(
    message: Extract<BackgroundMessage, { type: 'RemoveCustomDomain' }>,
  ) {
    try {
      await profiles.removeCustomDomain(message.profileId, message.domain);
      return { data: { removed: true } };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to remove custom domain' };
    }
  }

  async function handleGetInstalledProfiles() {
    try {
      return { data: await profiles.getInstalledProfiles() };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to get installed profiles' };
    }
  }

  async function handleCheckProfileUpdates() {
    try {
      return { data: await profiles.checkForUpdates() };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to check for profile updates' };
    }
  }

  async function handleGetProfileForDomain(
    message: Extract<BackgroundMessage, { type: 'GetProfileForDomain' }>,
  ) {
    try {
      const profile = await profiles.findProfileForDomain(message.hostname);
      return { data: profile ?? null };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to find profile for domain' };
    }
  }

  // --- Debug mode ---

  async function handleGetDebugMode() {
    try {
      return { data: await profiles.isDebugMode() };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to get debug mode' };
    }
  }

  async function handleSetDebugMode(message: Extract<BackgroundMessage, { type: 'SetDebugMode' }>) {
    try {
      await profiles.setDebugMode(message.enabled);
      return { data: { set: true } };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to set debug mode' };
    }
  }

  async function handleGetDebugProfile() {
    try {
      return { data: await profiles.getDebugProfileYaml() };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to get debug profile' };
    }
  }

  async function handleSaveDebugProfile(
    message: Extract<BackgroundMessage, { type: 'SaveDebugProfile' }>,
  ) {
    try {
      await profiles.saveDebugProfileYaml(message.yaml);
      return { data: { saved: true } };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to save debug profile' };
    }
  }

  async function handleGetDebugMatchDomain() {
    try {
      return { data: await profiles.getDebugMatchDomain() };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to get debug match domain' };
    }
  }

  async function handleSaveDebugMatchDomain(
    message: Extract<BackgroundMessage, { type: 'SaveDebugMatchDomain' }>,
  ) {
    try {
      await profiles.saveDebugMatchDomain(message.domain);
      return { data: { saved: true } };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to save debug match domain' };
    }
  }

  async function handleGetProfileForDomainWithDebug(
    message: Extract<BackgroundMessage, { type: 'GetProfileForDomainWithDebug' }>,
  ) {
    try {
      const result = await profiles.findProfileForDomainWithDebug(message.hostname);
      return { data: { profile: result.profile ?? null, isDebug: result.isDebug } };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to find profile for domain' };
    }
  }

  // --- URL pattern tracking ---

  async function handleLookupUrlPattern(
    message: Extract<BackgroundMessage, { type: 'LookupUrlPattern' }>,
  ) {
    try {
      const stored = await urlPatterns.getValue();
      return { data: findMatchingPattern(message.pageUrl, stored) };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to lookup URL pattern' };
    }
  }

  async function handleStartTrackItem(
    message: Extract<BackgroundMessage, { type: 'StartTrackItem' }>,
  ) {
    const patternKey = getSavePattern(message.pageUrl);
    const storedPatterns = await urlPatterns.getValue();
    const matchedPattern = storedPatterns.find((e) => e.pattern === patternKey);
    const templateStr =
      matchedPattern?.descriptionTemplate ||
      (await descriptionTemplate.getValue()) ||
      DEFAULT_DESCRIPTION_TEMPLATE;

    const description = renderDescriptionTemplate(templateStr, {
      issueId: message.issueId,
      issueTitle: message.issueTitle,
      pageUrl: message.pageUrl,
    });
    const { settings } = message;
    const begin = formatDateForKimai(new Date());

    const startResult = await api.startTimesheet({
      begin,
      project: settings.projectId,
      activity: settings.activityId,
      description,
      tags: settings.tags && settings.tags.length > 0 ? settings.tags.join(',') : undefined,
    });

    if (startResult.data) {
      await activeTimesheet.setValue(startResult.data);
      activeTimerOrigin = 'issue';
      const updated = savePatternSettings(storedPatterns, patternKey, settings);
      await urlPatterns.setValue(updated);
      console.log(`${LOG_PREFIX} Started tracking "${description}" — pattern saved: ${patternKey}`);
    }

    return startResult;
  }

  async function handleGetUrlPatterns() {
    try {
      return { data: await urlPatterns.getValue() };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to get URL patterns' };
    }
  }

  async function handleDeleteUrlPattern(
    message: Extract<BackgroundMessage, { type: 'DeleteUrlPattern' }>,
  ) {
    try {
      const stored = await urlPatterns.getValue();
      const updated = stored.filter((entry) => entry.pattern !== message.pattern);
      await urlPatterns.setValue(updated);
      console.log(`${LOG_PREFIX} Deleted URL pattern: ${message.pattern}`);
      return { data: { deleted: true } };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to delete URL pattern' };
    }
  }

  async function handleCopyUrlPatternUp(
    message: Extract<BackgroundMessage, { type: 'CopyUrlPatternUp' }>,
  ) {
    try {
      const stored = await urlPatterns.getValue();
      const source = stored.find((entry) => entry.pattern === message.pattern);
      if (!source) {
        return { error: `Source pattern not found: ${message.pattern}` };
      }
      const updated = savePatternSettings(stored, message.targetPattern, source.settings);
      await urlPatterns.setValue(updated);
      console.log(
        `${LOG_PREFIX} Copied URL pattern "${message.pattern}" → "${message.targetPattern}"`,
      );
      return { data: { copied: true } };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to copy URL pattern' };
    }
  }

  async function handleUpdatePatternDescriptionTemplate(
    message: Extract<BackgroundMessage, { type: 'UpdatePatternDescriptionTemplate' }>,
  ) {
    try {
      const stored = await urlPatterns.getValue();
      const idx = stored.findIndex((entry) => entry.pattern === message.pattern);
      if (idx < 0) {
        return { error: `Pattern not found: ${message.pattern}` };
      }
      const updated = [...stored];
      const entry = { ...stored[idx]! };
      if (message.descriptionTemplate) {
        entry.descriptionTemplate = message.descriptionTemplate;
      } else {
        delete entry.descriptionTemplate;
      }
      updated[idx] = entry;
      await urlPatterns.setValue(updated);
      console.log(`${LOG_PREFIX} Updated description template for pattern "${message.pattern}"`);
      return { data: { updated: true } };
    } catch (err: unknown) {
      return {
        error: err instanceof Error ? err.message : 'Failed to update pattern description template',
      };
    }
  }

  // --- Timer templates ---

  async function handleGetTimerTemplates() {
    try {
      return { data: await timerTemplates.getValue() };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to get timer templates' };
    }
  }

  async function handleSaveTimerTemplate(
    message: Extract<BackgroundMessage, { type: 'SaveTimerTemplate' }>,
  ) {
    try {
      const existing = await timerTemplates.getValue();
      const idx = existing.findIndex((t) => t.id === message.template.id);
      let updated;
      if (idx >= 0) {
        updated = [...existing];
        updated[idx] = message.template;
      } else {
        updated = [...existing, message.template];
      }
      await timerTemplates.setValue(updated);
      console.log(`${LOG_PREFIX} Saved timer template: ${message.template.name}`);
      return { data: updated };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to save timer template' };
    }
  }

  async function handleDeleteTimerTemplate(
    message: Extract<BackgroundMessage, { type: 'DeleteTimerTemplate' }>,
  ) {
    try {
      const existing = await timerTemplates.getValue();
      const updated = existing.filter((t) => t.id !== message.id);
      await timerTemplates.setValue(updated);
      console.log(`${LOG_PREFIX} Deleted timer template: ${message.id}`);
      return { data: { deleted: true } };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to delete timer template' };
    }
  }

  async function handleStartTimerFromTemplate(
    message: Extract<BackgroundMessage, { type: 'StartTimerFromTemplate' }>,
  ) {
    try {
      const existing = await timerTemplates.getValue();
      const template = existing.find((t) => t.id === message.id);
      if (!template) {
        return { error: `Timer template not found: ${message.id}` };
      }

      const begin = formatDateForKimai(new Date());
      const startResult = await api.startTimesheet({
        begin,
        project: template.projectId,
        activity: template.activityId,
        description: template.description || undefined,
        tags: template.tags || undefined,
      });

      if (startResult.data) {
        await activeTimesheet.setValue(startResult.data);
        activeTimerOrigin = 'template';
        if (template.tags) {
          await lastUsedTags.setValue(template.tags.split(',').map((t) => t.trim()));
        }
        console.log(
          `${LOG_PREFIX} Started timer from template "${template.name}" — entry id: ${startResult.data.id}`,
        );
      }

      return startResult;
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to start timer from template' };
    }
  }

  // --- Recent trackings ---

  async function handleGetRecentTrackings() {
    try {
      return { data: await getFilteredRecentTrackings() };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to get recent trackings' };
    }
  }

  async function handleStartTimerFromRecent(
    message: Extract<BackgroundMessage, { type: 'StartTimerFromRecent' }>,
  ) {
    try {
      const filtered = await getFilteredRecentTrackings();
      const tracking = filtered[message.index];
      if (!tracking) {
        return { error: `Recent tracking not found at index ${message.index}` };
      }

      const begin = formatDateForKimai(new Date());
      const startResult = await api.startTimesheet({
        begin,
        project: tracking.projectId,
        activity: tracking.activityId,
        description: tracking.description || undefined,
        tags: tracking.tags || undefined,
      });

      if (startResult.data) {
        await activeTimesheet.setValue(startResult.data);
        activeTimerOrigin = 'manual';
        if (tracking.tags) {
          await lastUsedTags.setValue(tracking.tags.split(',').map((t) => t.trim()));
        }
        console.log(
          `${LOG_PREFIX} Started timer from recent: ${tracking.projectName} / ${tracking.activityName}`,
        );
      }

      return startResult;
    } catch (err: unknown) {
      return {
        error: err instanceof Error ? err.message : 'Failed to start timer from recent tracking',
      };
    }
  }

  // --- Settings export/import ---

  async function handleExportSettings() {
    try {
      const exportData: SettingsExportData = {
        exportVersion: 1,
        exportedAt: new Date().toISOString(),
        kimaiBaseUrl: await kimaiBaseUrl.getValue(),
        profileRepositoryUrl: await profileRepositoryUrl.getValue(),
        widgetVisible: await widgetVisible.getValue(),
        debugMode: await debugMode.getValue(),
        descriptionTemplate: await descriptionTemplate.getValue(),
        timerTemplates: await timerTemplates.getValue(),
        installedProfiles: await installedProfiles.getValue(),
        urlPatterns: await urlPatterns.getValue(),
        lastUsedTags: await lastUsedTags.getValue(),
        debugProfileYaml: await debugProfileYaml.getValue(),
        debugMatchDomain: await debugMatchDomain.getValue(),
        recentTrackings: await recentTrackings.getValue(),
      };
      console.log(`${LOG_PREFIX} Settings exported at ${exportData.exportedAt}`);
      return { data: exportData };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to export settings' };
    }
  }

  async function handleImportSettings(
    message: Extract<BackgroundMessage, { type: 'ImportSettings' }>,
  ) {
    try {
      const { data } = message;
      if (data.exportVersion !== 1) {
        return { error: `Unsupported export version: ${String(data.exportVersion)}` };
      }

      await kimaiBaseUrl.setValue(data.kimaiBaseUrl);
      await profileRepositoryUrl.setValue(data.profileRepositoryUrl);
      await widgetVisible.setValue(data.widgetVisible);
      await debugMode.setValue(data.debugMode);
      if (data.descriptionTemplate !== undefined) {
        await descriptionTemplate.setValue(data.descriptionTemplate);
      }
      await timerTemplates.setValue(data.timerTemplates);
      await installedProfiles.setValue(data.installedProfiles);
      await urlPatterns.setValue(data.urlPatterns);
      await lastUsedTags.setValue(data.lastUsedTags);
      await debugProfileYaml.setValue(data.debugProfileYaml);
      await debugMatchDomain.setValue(data.debugMatchDomain);
      if (data.recentTrackings) {
        await recentTrackings.setValue(data.recentTrackings);
      }

      console.log(`${LOG_PREFIX} Settings imported (exported at ${data.exportedAt})`);
      return { data: { imported: true } };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to import settings' };
    }
  }

  // --- Pin-to-toolbar ---

  async function handleGetPinState() {
    try {
      const dismissed = await pinBannerDismissed.getValue();
      let isPinned: boolean | null = null;

      try {
        if (typeof browser.action.getUserSettings === 'function') {
          const settings = await browser.action.getUserSettings();
          isPinned = (settings as { isOnToolbar?: boolean }).isOnToolbar ?? null;
        }
      } catch {
        // getUserSettings not available — leave isPinned as null (unknown)
      }

      return { data: { isPinned, bannerDismissed: dismissed } };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to get pin state' };
    }
  }

  async function handleDismissPinBanner() {
    try {
      await pinBannerDismissed.setValue(true);
      console.log(`${LOG_PREFIX} Pin-to-toolbar banner dismissed`);
      return { data: { dismissed: true } };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : 'Failed to dismiss pin banner' };
    }
  }

  // -----------------------------------------------------------------------
  // Message dispatch map
  //
  // Routes each message type to its handler function. TypeScript ensures
  // exhaustiveness: adding a new message type to BackgroundMessage without
  // adding a handler entry causes a compile error.
  // -----------------------------------------------------------------------

  type MessageHandler<T extends BackgroundMessage['type']> = (
    message: Extract<BackgroundMessage, { type: T }>,
  ) => Promise<MessageResponseMap[T]>;

  const handlers: { [T in BackgroundMessage['type']]: MessageHandler<T> } = {
    Ping: handlePing,
    TestConnection: handlePing,
    GetActiveTimesheets: handleGetActiveTimesheets,
    GetRecentTimesheets: handleGetRecentTimesheets,
    StartTimer: handleStartTimer,
    StopTimer: handleStopTimer,
    RestartTimer: handleRestartTimer,
    FetchCustomers: handleFetchCustomers,
    FetchProjects: handleFetchProjects,
    FetchActivities: handleFetchActivities,
    FindTags: handleFindTags,
    CreateTag: handleCreateTag,
    FetchProfileRegistry: handleFetchProfileRegistry,
    DownloadProfile: handleDownloadProfile,
    RemoveProfile: handleRemoveProfile,
    ToggleProfile: handleToggleProfile,
    AddCustomDomain: handleAddCustomDomain,
    RemoveCustomDomain: handleRemoveCustomDomain,
    GetInstalledProfiles: handleGetInstalledProfiles,
    CheckProfileUpdates: handleCheckProfileUpdates,
    GetProfileForDomain: handleGetProfileForDomain,
    GetDebugMode: handleGetDebugMode,
    SetDebugMode: handleSetDebugMode,
    GetDebugProfile: handleGetDebugProfile,
    SaveDebugProfile: handleSaveDebugProfile,
    GetDebugMatchDomain: handleGetDebugMatchDomain,
    SaveDebugMatchDomain: handleSaveDebugMatchDomain,
    GetProfileForDomainWithDebug: handleGetProfileForDomainWithDebug,
    LookupUrlPattern: handleLookupUrlPattern,
    StartTrackItem: handleStartTrackItem,
    GetUrlPatterns: handleGetUrlPatterns,
    DeleteUrlPattern: handleDeleteUrlPattern,
    CopyUrlPatternUp: handleCopyUrlPatternUp,
    UpdatePatternDescriptionTemplate: handleUpdatePatternDescriptionTemplate,
    GetTimerTemplates: handleGetTimerTemplates,
    SaveTimerTemplate: handleSaveTimerTemplate,
    DeleteTimerTemplate: handleDeleteTimerTemplate,
    StartTimerFromTemplate: handleStartTimerFromTemplate,
    GetRecentTrackings: handleGetRecentTrackings,
    StartTimerFromRecent: handleStartTimerFromRecent,
    ExportSettings: handleExportSettings,
    ImportSettings: handleImportSettings,
    GetPinState: handleGetPinState,
    DismissPinBanner: handleDismissPinBanner,
  } as { [T in BackgroundMessage['type']]: MessageHandler<T> };

  async function handleMessage(
    message: BackgroundMessage,
  ): Promise<MessageResponseMap[typeof message.type]> {
    const handler = handlers[message.type];
    if (!handler) {
      console.error(`${LOG_PREFIX} Unknown message type:`, message.type);
      return { error: 'Unknown message type' } as MessageResponseMap[typeof message.type];
    }
    // The handler map is exhaustive by construction (TypeScript enforces all
    // keys are present). The cast is safe because each handler matches its
    // message type via Extract<BackgroundMessage, { type: T }>.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (handler as (msg: BackgroundMessage) => Promise<any>)(message);
  }

  // -------------------------------------------------------------------------
  // Dynamic toolbar icon — reflects active timer state
  // -------------------------------------------------------------------------

  /**
   * Updates the toolbar icon to reflect whether a timer is currently active.
   *
   * - Default icon: green clock outline with dark "K" (no timer running)
   * - Active icon: filled green clock with white "K" (timer running)
   */
  async function updateToolbarIcon(isActive: boolean): Promise<void> {
    const prefix = isActive ? 'icon-active' : 'icon';
    try {
      await browser.action.setIcon({
        path: {
          16: `/${prefix}-16.png`,
          32: `/${prefix}-32.png`,
          48: `/${prefix}-48.png`,
          128: `/${prefix}-128.png`,
        },
      });
      console.log(`${LOG_PREFIX} Toolbar icon updated: ${isActive ? 'active' : 'default'}`);
    } catch (err: unknown) {
      console.error(
        `${LOG_PREFIX} Failed to update toolbar icon:`,
        err instanceof Error ? err.message : err,
      );
    }
  }

  // Watch activeTimesheet storage for changes and update icon accordingly
  activeTimesheet.watch((newValue) => {
    void updateToolbarIcon(newValue !== null);
  });

  // Set initial icon state based on current activeTimesheet value
  void activeTimesheet.getValue().then((current) => {
    void updateToolbarIcon(current !== null);
  });

  // -------------------------------------------------------------------------
  // Periodic active timer check (every 60 seconds)
  // -------------------------------------------------------------------------

  browser.alarms.create('checkActiveTimer', { periodInMinutes: 1 });
  // Check for profile updates every 6 hours
  browser.alarms.create('checkProfileUpdates', { periodInMinutes: 360 });

  browser.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name === 'checkActiveTimer') {
      const result = await api.getActiveTimesheets();
      if (result.data) {
        const active = result.data.length > 0 ? (result.data[0] ?? null) : null;
        await activeTimesheet.setValue(active);
      }
    }

    if (alarm.name === 'checkProfileUpdates') {
      try {
        const updatedIds = await profiles.checkForUpdates();
        if (updatedIds.length > 0) {
          console.log(`${LOG_PREFIX} Auto-updated profiles:`, updatedIds.join(', '));
        }
      } catch (err: unknown) {
        console.error(
          `${LOG_PREFIX} Failed to check for profile updates:`,
          err instanceof Error ? err.message : err,
        );
      }
    }
  });
});
