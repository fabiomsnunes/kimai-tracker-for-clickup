/**
 * WXT storage definitions for cross-context persistence.
 *
 * All persistent state is defined here using @wxt-dev/storage.
 * Values sync automatically between background, content scripts, and popup.
 */

import { storage } from '@wxt-dev/storage';

import type {
  TimesheetEntry,
  Customer,
  Project,
  Activity,
  TimerTemplate,
  RecentTracking,
} from '~/lib/api/types';
import { DEFAULT_MAX_RECENT_TRACKINGS } from '~/lib/api/types';
import type { UrlPatternEntry } from '~/lib/patterns/types';
import type { InstalledProfile } from '~/lib/profiles/types';

// ---------------------------------------------------------------------------
// User settings (persisted in browser.storage.sync)
// ---------------------------------------------------------------------------

/** Base URL of the Kimai instance (e.g. "https://kimai.example.com") */
export const kimaiBaseUrl = storage.defineItem<string>('sync:kimaiBaseUrl', {
  defaultValue: '',
});

/** API token for authentication */
export const kimaiApiToken = storage.defineItem<string>('sync:kimaiApiToken', {
  defaultValue: '',
});

/**
 * Name of a Kimai project/activity meta field that lists the context URLs or IDs
 * (a ClickUp list ID, for example) tracked there. Empty means the default name, so
 * a Kimai that already has the field resolves lists without touching the options
 * (an empty value saved by an older version included).
 */
export const DEFAULT_KIMAI_META_FIELD = 'clickup_lists';
export const kimaiMetaField = storage.defineItem<string>('sync:kimaiMetaField', {
  defaultValue: DEFAULT_KIMAI_META_FIELD,
});

/** Start the timer on the first click when customer/project/activity are already known. */
export const oneClickStart = storage.defineItem<boolean>('sync:oneClickStart', {
  defaultValue: true,
});

// ---------------------------------------------------------------------------
// Cached data (persisted in browser.storage.local)
// ---------------------------------------------------------------------------

/** Cached customer list */
export const cachedCustomers = storage.defineItem<Customer[]>('local:cachedCustomers', {
  defaultValue: [],
});

/** Cached project list */
export const cachedProjects = storage.defineItem<Project[]>('local:cachedProjects', {
  defaultValue: [],
});

/** Cached activity list */
export const cachedActivities = storage.defineItem<Activity[]>('local:cachedActivities', {
  defaultValue: [],
});

// ---------------------------------------------------------------------------
// Active timer state (persisted in browser.storage.local)
// ---------------------------------------------------------------------------

/** Currently active timesheet entry (running timer), or null */
export const activeTimesheet = storage.defineItem<TimesheetEntry | null>('local:activeTimesheet', {
  defaultValue: null,
});

// ---------------------------------------------------------------------------
// UI preferences (persisted in browser.storage.sync)
// ---------------------------------------------------------------------------

/** Whether the floating widget is visible on the current page */
export const widgetVisible = storage.defineItem<boolean>('sync:widgetVisible', {
  defaultValue: true,
});

// ---------------------------------------------------------------------------
// Platform profiles (persisted in browser.storage.local)
// ---------------------------------------------------------------------------

/** Installed platform profiles (downloaded from repository and configured by user). */
export const installedProfiles = storage.defineItem<InstalledProfile[]>('local:installedProfiles', {
  defaultValue: [],
});

/**
 * Repository base URL for fetching profiles.
 * Defaults to the project's GitLab raw file URL.
 * Users could override this to point to a fork or mirror.
 */
export const profileRepositoryUrl = storage.defineItem<string>('sync:profileRepositoryUrl', {
  defaultValue:
    'https://raw.githubusercontent.com/fabiomsnunes/kimai-tracker-for-clickup/main/profiles',
});

// ---------------------------------------------------------------------------
// Debug mode (persisted in browser.storage.sync)
// ---------------------------------------------------------------------------

/** Whether debug mode is enabled. Shows debug UI and enables the debug profile. */
export const debugMode = storage.defineItem<boolean>('sync:debugMode', {
  defaultValue: false,
});

/**
 * Raw YAML content of the user-editable debug profile.
 * Only active when debugMode is enabled.
 */
export const debugProfileYaml = storage.defineItem<string>('local:debugProfileYaml', {
  defaultValue: '',
});

/**
 * The domain (hostname) to match the debug profile against.
 * When debug mode is on and this matches the current page's hostname,
 * the debug profile takes priority over all installed profiles.
 */
export const debugMatchDomain = storage.defineItem<string>('local:debugMatchDomain', {
  defaultValue: '',
});

// ---------------------------------------------------------------------------
// Last-used tag selections (persisted in browser.storage.local)
// ---------------------------------------------------------------------------

/**
 * Tags most recently used when starting a timer via the popup or widget.
 * Restored automatically when the popup or widget is next opened.
 */
export const lastUsedTags = storage.defineItem<string[]>('local:lastUsedTags', {
  defaultValue: [],
});

// ---------------------------------------------------------------------------
// Timer templates (persisted in browser.storage.sync)
// ---------------------------------------------------------------------------

/**
 * User-defined task-unrelated timer templates.
 *
 * Each template stores a name, project, activity, and optional default
 * description/tags. Templates can be started with a single click from
 * the toolbar widget. Synced across devices via browser.storage.sync.
 */
export const timerTemplates = storage.defineItem<TimerTemplate[]>('sync:timerTemplates', {
  defaultValue: [],
});

// ---------------------------------------------------------------------------
// Recent trackings (persisted in browser.storage.local)
// ---------------------------------------------------------------------------

/**
 * Recently completed trackings for quick re-start.
 *
 * Entries are added when a timer is stopped. Trackings started via issue
 * widgets or that duplicate a template are filtered out at display time.
 * Capped at the user-configurable {@link maxRecentTrackings} value
 * (default {@link DEFAULT_MAX_RECENT_TRACKINGS}).
 */
export const recentTrackings = storage.defineItem<RecentTracking[]>('local:recentTrackings', {
  defaultValue: [],
});

/**
 * Maximum number of {@link recentTrackings} entries to remember and display
 * in the Quick Start "Recent" dropdown.
 *
 * Synced across devices. Range enforced via `clampMaxRecentTrackings`
 * — see `MIN_RECENT_TRACKINGS` / `MAX_RECENT_TRACKINGS_HARD_LIMIT` for
 * the safe bounds.
 */
export const maxRecentTrackings = storage.defineItem<number>('sync:maxRecentTrackings', {
  defaultValue: DEFAULT_MAX_RECENT_TRACKINGS,
});

// ---------------------------------------------------------------------------
// Quick Start expand/collapse state (persisted in browser.storage.sync)
// ---------------------------------------------------------------------------

/**
 * Whether the Templates dropdown in the popup/widget Quick Start section
 * is expanded. Remembered across popup open/close cycles.
 */
export const templatesExpanded = storage.defineItem<boolean>('sync:templatesExpanded', {
  defaultValue: true,
});

/**
 * Whether the Recent dropdown in the popup/widget Quick Start section
 * is expanded. Remembered across popup open/close cycles.
 */
export const recentExpanded = storage.defineItem<boolean>('sync:recentExpanded', {
  defaultValue: true,
});

// ---------------------------------------------------------------------------
// Onboarding state (persisted in browser.storage.local)
// ---------------------------------------------------------------------------

/**
 * Whether the user has dismissed the pin-to-toolbar banner.
 * Once dismissed, the banner is never shown again.
 */
export const pinBannerDismissed = storage.defineItem<boolean>('local:pinBannerDismissed', {
  defaultValue: false,
});

// ---------------------------------------------------------------------------
// Description template (persisted in browser.storage.sync)
// ---------------------------------------------------------------------------

/**
 * Global description template using Twig-like `{{ variable }}` interpolation.
 *
 * Available variables:
 * - `{{ issueId }}`    — Issue/task identifier extracted from the page
 * - `{{ issueTitle }}` — Issue/task title extracted from the page
 * - `{{ pageUrl }}`    — Full URL of the page where tracking was started
 *
 * Default reproduces the original hardcoded behaviour: `{{ issueId }} {{ issueTitle }}`.
 * Can be overridden per URL pattern via `UrlPatternEntry.descriptionTemplate`.
 */
export const descriptionTemplate = storage.defineItem<string>('sync:descriptionTemplate', {
  defaultValue: '{{ issueId }} {{ issueTitle }}',
});

// ---------------------------------------------------------------------------
// URL pattern tracking settings (persisted in browser.storage.local)
// ---------------------------------------------------------------------------

/**
 * Stored URL pattern entries for remembering customer/project/activity
 * settings per URL path. When starting tracking on a recognized URL pattern,
 * the extension proposes the last-used settings as defaults.
 */
export const urlPatterns = storage.defineItem<UrlPatternEntry[]>('local:urlPatterns', {
  defaultValue: [],
});
