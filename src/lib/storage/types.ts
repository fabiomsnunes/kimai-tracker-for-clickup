/**
 * Type definitions for settings export/import.
 *
 * The export file contains every user-configurable setting **except** the
 * API token (security). Cached runtime data (customers, projects, activities,
 * active timesheet) is also omitted — it is transient and will be re-fetched.
 */

import type { TimerTemplate, RecentTracking } from '~/lib/api/types';
import type { UrlPatternEntry } from '~/lib/patterns/types';
import type { InstalledProfile } from '~/lib/profiles/types';

/**
 * Shape of the JSON file produced by the settings export feature.
 *
 * The `exportVersion` field allows future migrations if the schema changes.
 */
export interface SettingsExportData {
  /** Schema marker so we can detect the file format and version. */
  exportVersion: 1;
  /** ISO-8601 timestamp of when the export was created. */
  exportedAt: string;
  /** Kimai instance base URL. */
  kimaiBaseUrl: string;
  /** Profile repository URL. */
  profileRepositoryUrl: string;
  /** Whether the floating widget is shown. */
  widgetVisible: boolean;
  /** Debug mode on/off. */
  debugMode: boolean;
  /** Global description template for issue-based tracking. */
  descriptionTemplate?: string;
  /** Timer templates (quick-start presets). */
  timerTemplates: TimerTemplate[];
  /** Installed platform profiles (definitions + user config). */
  installedProfiles: InstalledProfile[];
  /** URL pattern tracking entries. */
  urlPatterns: UrlPatternEntry[];
  /** Last-used tags. */
  lastUsedTags: string[];
  /** Raw YAML content of the debug profile. */
  debugProfileYaml: string;
  /** Debug match domain. */
  debugMatchDomain: string;
  /** Recent trackings for quick re-start (optional for backward compatibility). */
  recentTrackings?: RecentTracking[];
  /**
   * User-configured maximum number of recent trackings to keep
   * (optional for backward compatibility — falls back to the default
   * when missing).
   */
  maxRecentTrackings?: number;
  /** Optional (added after export version 1 shipped): see `kimaiMetaField`. */
  kimaiMetaField?: string;
  /** Optional (added after export version 1 shipped): see `oneClickStart`. */
  oneClickStart?: boolean;
}
