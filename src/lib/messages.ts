/**
 * Typed message definitions for cross-context communication.
 *
 * All messages between background <-> content script <-> popup
 * go through browser.runtime.sendMessage with these typed schemas.
 */

import type {
  TimesheetEntry,
  Customer,
  Project,
  Activity,
  Tag,
  TagCreateRequest,
  TimesheetCreateRequest,
  TimerTemplate,
  RecentTracking,
  ApiResult,
} from '~/lib/api/types';
import type { TrackingSettings, UrlPatternEntry } from '~/lib/patterns/types';
import type { InstalledProfile, ProfileRegistryEntry } from '~/lib/profiles/types';
import type { SettingsExportData } from '~/lib/storage/types';

// ---------------------------------------------------------------------------
// Message type discriminator
// ---------------------------------------------------------------------------

export type MessageType =
  | 'Ping'
  | 'GetActiveTimesheets'
  | 'GetRecentTimesheets'
  | 'StartTimer'
  | 'StopTimer'
  | 'RestartTimer'
  | 'FetchCustomers'
  | 'FetchProjects'
  | 'FetchActivities'
  | 'FindTags'
  | 'CreateTag'
  | 'TestConnection'
  | 'FetchProfileRegistry'
  | 'DownloadProfile'
  | 'RemoveProfile'
  | 'ToggleProfile'
  | 'AddCustomDomain'
  | 'RemoveCustomDomain'
  | 'GetInstalledProfiles'
  | 'CheckProfileUpdates'
  | 'GetProfileForDomain'
  | 'GetDebugMode'
  | 'SetDebugMode'
  | 'GetDebugProfile'
  | 'SaveDebugProfile'
  | 'GetDebugMatchDomain'
  | 'SaveDebugMatchDomain'
  | 'GetProfileForDomainWithDebug'
  | 'LookupUrlPattern'
  | 'StartTrackItem'
  | 'ResolveTrackSettings'
  | 'GetUrlPatterns'
  | 'DeleteUrlPattern'
  | 'CopyUrlPatternUp'
  | 'UpdatePatternDescriptionTemplate'
  | 'GetTimerTemplates'
  | 'SaveTimerTemplate'
  | 'DeleteTimerTemplate'
  | 'StartTimerFromTemplate'
  | 'GetRecentTrackings'
  | 'StartTimerFromRecent'
  | 'ExportSettings'
  | 'ImportSettings'
  | 'GetPinState'
  | 'DismissPinBanner'
  | 'TrackerRequest';

// ---------------------------------------------------------------------------
// Request messages (sent from content/popup to background)
// ---------------------------------------------------------------------------

export interface PingMessage {
  type: 'Ping';
}

export interface GetActiveTimesheetsMessage {
  type: 'GetActiveTimesheets';
}

export interface GetRecentTimesheetsMessage {
  type: 'GetRecentTimesheets';
  page?: number;
  size?: number;
}

export interface StartTimerMessage {
  type: 'StartTimer';
  data: TimesheetCreateRequest;
}

export interface StopTimerMessage {
  type: 'StopTimer';
  id: number;
}

export interface RestartTimerMessage {
  type: 'RestartTimer';
  id: number;
}

export interface FetchCustomersMessage {
  type: 'FetchCustomers';
  term?: string;
}

export interface FetchProjectsMessage {
  type: 'FetchProjects';
  customer?: number;
}

export interface FetchActivitiesMessage {
  type: 'FetchActivities';
  project?: number;
}

export interface FindTagsMessage {
  type: 'FindTags';
  name?: string;
}

export interface CreateTagMessage {
  type: 'CreateTag';
  data: TagCreateRequest;
}

export interface TestConnectionMessage {
  type: 'TestConnection';
}

// ---------------------------------------------------------------------------
// Profile management messages
// ---------------------------------------------------------------------------

export interface FetchProfileRegistryMessage {
  type: 'FetchProfileRegistry';
}

export interface DownloadProfileMessage {
  type: 'DownloadProfile';
  entry: ProfileRegistryEntry;
}

export interface RemoveProfileMessage {
  type: 'RemoveProfile';
  profileId: string;
}

export interface ToggleProfileMessage {
  type: 'ToggleProfile';
  profileId: string;
  enabled: boolean;
}

export interface AddCustomDomainMessage {
  type: 'AddCustomDomain';
  profileId: string;
  domain: string;
}

export interface RemoveCustomDomainMessage {
  type: 'RemoveCustomDomain';
  profileId: string;
  domain: string;
}

export interface GetInstalledProfilesMessage {
  type: 'GetInstalledProfiles';
}

export interface CheckProfileUpdatesMessage {
  type: 'CheckProfileUpdates';
}

export interface GetProfileForDomainMessage {
  type: 'GetProfileForDomain';
  hostname: string;
}

// ---------------------------------------------------------------------------
// Debug mode messages
// ---------------------------------------------------------------------------

export interface GetDebugModeMessage {
  type: 'GetDebugMode';
}

export interface SetDebugModeMessage {
  type: 'SetDebugMode';
  enabled: boolean;
}

export interface GetDebugProfileMessage {
  type: 'GetDebugProfile';
}

export interface SaveDebugProfileMessage {
  type: 'SaveDebugProfile';
  yaml: string;
}

export interface GetDebugMatchDomainMessage {
  type: 'GetDebugMatchDomain';
}

export interface SaveDebugMatchDomainMessage {
  type: 'SaveDebugMatchDomain';
  domain: string;
}

export interface GetProfileForDomainWithDebugMessage {
  type: 'GetProfileForDomainWithDebug';
  hostname: string;
}

// ---------------------------------------------------------------------------
// URL pattern tracking messages
// ---------------------------------------------------------------------------

export interface LookupUrlPatternMessage {
  type: 'LookupUrlPattern';
  pageUrl: string;
}

export interface StartTrackItemMessage {
  type: 'StartTrackItem';
  /** The page URL where tracking was initiated (for pattern storage). */
  pageUrl: string;
  /** Issue/task ID extracted from the page. */
  issueId: string;
  /** Issue/task title extracted from the page. */
  issueTitle: string;
  /** The confirmed tracking settings (customer/project/activity). */
  settings: TrackingSettings;
  /** The item's grouping link (see ProfileSelectors.contextUrl), which replaces the page URL as the memory key. */
  contextUrl?: string;
}

export interface ResolveTrackSettingsMessage {
  type: 'ResolveTrackSettings';
  pageUrl: string;
  contextUrl?: string;
  /** Tags read from the page; the ones Kimai has replace the remembered tags. */
  tags?: string[];
}

/** What is known before tracking: complete settings start at once, partial ones prefill the dialog. */
export interface ResolvedTrackSettings {
  settings: Partial<TrackingSettings> | null;
  complete: boolean;
  oneClick: boolean;
}

export interface GetUrlPatternsMessage {
  type: 'GetUrlPatterns';
}

export interface DeleteUrlPatternMessage {
  type: 'DeleteUrlPattern';
  /** The exact URL pattern key to delete. */
  pattern: string;
}

export interface CopyUrlPatternUpMessage {
  type: 'CopyUrlPatternUp';
  /** The exact URL pattern key whose settings should be copied upstream. */
  pattern: string;
  /** The target (less specific) URL pattern to copy settings to. */
  targetPattern: string;
}

export interface UpdatePatternDescriptionTemplateMessage {
  type: 'UpdatePatternDescriptionTemplate';
  /** The exact URL pattern key to update. */
  pattern: string;
  /** The new description template string, or empty string to clear the override. */
  descriptionTemplate: string;
}

// ---------------------------------------------------------------------------
// Timer template messages
// ---------------------------------------------------------------------------

export interface GetTimerTemplatesMessage {
  type: 'GetTimerTemplates';
}

export interface SaveTimerTemplateMessage {
  type: 'SaveTimerTemplate';
  /** The full template object to save (create or update by id). */
  template: TimerTemplate;
}

export interface DeleteTimerTemplateMessage {
  type: 'DeleteTimerTemplate';
  /** The id of the template to delete. */
  id: string;
}

export interface StartTimerFromTemplateMessage {
  type: 'StartTimerFromTemplate';
  /** The id of the template to start a timer from. */
  id: string;
}

// ---------------------------------------------------------------------------
// Recent trackings messages
// ---------------------------------------------------------------------------

export interface GetRecentTrackingsMessage {
  type: 'GetRecentTrackings';
}

export interface StartTimerFromRecentMessage {
  type: 'StartTimerFromRecent';
  /** Index into the filtered recent trackings list. */
  index: number;
}

// ---------------------------------------------------------------------------
// Settings export/import messages
// ---------------------------------------------------------------------------

export interface ExportSettingsMessage {
  type: 'ExportSettings';
}

export interface ImportSettingsMessage {
  type: 'ImportSettings';
  /** The full settings export data to restore. */
  data: SettingsExportData;
}

// ---------------------------------------------------------------------------
// Pin-to-toolbar messages
// ---------------------------------------------------------------------------

export interface GetPinStateMessage {
  type: 'GetPinState';
}

export interface DismissPinBannerMessage {
  type: 'DismissPinBanner';
}

/** A Kimai API call from the tracker popup (timesheets and their lookups only). */
export interface TrackerRequestMessage {
  type: 'TrackerRequest';
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  params?: Record<string, string | number | undefined>;
  body?: unknown;
}

// ---------------------------------------------------------------------------
// Union of all request messages
// ---------------------------------------------------------------------------

export type BackgroundMessage =
  | PingMessage
  | GetActiveTimesheetsMessage
  | GetRecentTimesheetsMessage
  | StartTimerMessage
  | StopTimerMessage
  | RestartTimerMessage
  | FetchCustomersMessage
  | FetchProjectsMessage
  | FetchActivitiesMessage
  | FindTagsMessage
  | CreateTagMessage
  | TestConnectionMessage
  | FetchProfileRegistryMessage
  | DownloadProfileMessage
  | RemoveProfileMessage
  | ToggleProfileMessage
  | AddCustomDomainMessage
  | RemoveCustomDomainMessage
  | GetInstalledProfilesMessage
  | CheckProfileUpdatesMessage
  | GetProfileForDomainMessage
  | GetDebugModeMessage
  | SetDebugModeMessage
  | GetDebugProfileMessage
  | SaveDebugProfileMessage
  | GetDebugMatchDomainMessage
  | SaveDebugMatchDomainMessage
  | GetProfileForDomainWithDebugMessage
  | LookupUrlPatternMessage
  | StartTrackItemMessage
  | ResolveTrackSettingsMessage
  | GetUrlPatternsMessage
  | DeleteUrlPatternMessage
  | CopyUrlPatternUpMessage
  | UpdatePatternDescriptionTemplateMessage
  | GetTimerTemplatesMessage
  | SaveTimerTemplateMessage
  | DeleteTimerTemplateMessage
  | StartTimerFromTemplateMessage
  | GetRecentTrackingsMessage
  | StartTimerFromRecentMessage
  | ExportSettingsMessage
  | ImportSettingsMessage
  | GetPinStateMessage
  | DismissPinBannerMessage
  | TrackerRequestMessage;

// ---------------------------------------------------------------------------
// Response types (returned from background to caller)
// ---------------------------------------------------------------------------

export type MessageResponseMap = {
  Ping: ApiResult<{ message: string }>;
  GetActiveTimesheets: ApiResult<TimesheetEntry[]>;
  GetRecentTimesheets: ApiResult<TimesheetEntry[]>;
  StartTimer: ApiResult<TimesheetEntry>;
  StopTimer: ApiResult<TimesheetEntry>;
  RestartTimer: ApiResult<TimesheetEntry>;
  FetchCustomers: ApiResult<Customer[]>;
  FetchProjects: ApiResult<Project[]>;
  FetchActivities: ApiResult<Activity[]>;
  FindTags: ApiResult<Tag[]>;
  CreateTag: ApiResult<Tag>;
  TestConnection: ApiResult<{ message: string }>;
  FetchProfileRegistry: ApiResult<ProfileRegistryEntry[]>;
  DownloadProfile: ApiResult<InstalledProfile>;
  RemoveProfile: ApiResult<{ removed: boolean }>;
  ToggleProfile: ApiResult<{ toggled: boolean }>;
  AddCustomDomain: ApiResult<{ added: boolean }>;
  RemoveCustomDomain: ApiResult<{ removed: boolean }>;
  GetInstalledProfiles: ApiResult<InstalledProfile[]>;
  CheckProfileUpdates: ApiResult<string[]>;
  GetProfileForDomain: ApiResult<InstalledProfile | null>;
  GetDebugMode: ApiResult<boolean>;
  SetDebugMode: ApiResult<{ set: boolean }>;
  GetDebugProfile: ApiResult<string>;
  SaveDebugProfile: ApiResult<{ saved: boolean }>;
  GetDebugMatchDomain: ApiResult<string>;
  SaveDebugMatchDomain: ApiResult<{ saved: boolean }>;
  GetProfileForDomainWithDebug: ApiResult<{ profile: InstalledProfile | null; isDebug: boolean }>;
  LookupUrlPattern: ApiResult<UrlPatternEntry | null>;
  StartTrackItem: ApiResult<TimesheetEntry>;
  ResolveTrackSettings: ApiResult<ResolvedTrackSettings>;
  GetUrlPatterns: ApiResult<UrlPatternEntry[]>;
  DeleteUrlPattern: ApiResult<{ deleted: boolean }>;
  CopyUrlPatternUp: ApiResult<{ copied: boolean }>;
  UpdatePatternDescriptionTemplate: ApiResult<{ updated: boolean }>;
  GetTimerTemplates: ApiResult<TimerTemplate[]>;
  SaveTimerTemplate: ApiResult<TimerTemplate[]>;
  DeleteTimerTemplate: ApiResult<{ deleted: boolean }>;
  StartTimerFromTemplate: ApiResult<TimesheetEntry>;
  GetRecentTrackings: ApiResult<RecentTracking[]>;
  StartTimerFromRecent: ApiResult<TimesheetEntry>;
  ExportSettings: ApiResult<SettingsExportData>;
  ImportSettings: ApiResult<{ imported: boolean }>;
  GetPinState: ApiResult<{ isPinned: boolean | null; bannerDismissed: boolean }>;
  DismissPinBanner: ApiResult<{ dismissed: boolean }>;
  TrackerRequest: ApiResult<unknown>;
};

// ---------------------------------------------------------------------------
// Helper: send a typed message to background and get a typed response
// ---------------------------------------------------------------------------

export async function sendMessage<T extends BackgroundMessage>(
  message: T,
): Promise<MessageResponseMap[T['type']]> {
  return browser.runtime.sendMessage(message) as Promise<MessageResponseMap[T['type']]>;
}
