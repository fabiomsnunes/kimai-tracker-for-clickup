/**
 * Type definitions for URL pattern-based tracking settings.
 *
 * URL patterns allow the extension to remember which customer/project/activity
 * combination the user last used for a given URL path. When starting a new
 * tracking session, the extension walks up the URL path hierarchy to find
 * the most specific stored pattern and proposes those values as defaults.
 */

// ---------------------------------------------------------------------------
// Stored tracking settings for a URL pattern
// ---------------------------------------------------------------------------

/**
 * Tracking settings stored for a URL pattern.
 *
 * Contains the customer/project/activity IDs and their human-readable names
 * (for display in the confirmation dialog without needing to re-fetch from API).
 */
export interface TrackingSettings {
  /** Kimai customer ID. */
  customerId: number;

  /** Customer name (cached for display). */
  customerName: string;

  /** Kimai project ID. */
  projectId: number;

  /** Project name (cached for display). */
  projectName: string;

  /** Kimai activity ID. */
  activityId: number;

  /** Activity name (cached for display). */
  activityName: string;

  /** Tags to include (optional). */
  tags?: string[];
}

/**
 * A URL pattern entry stored in browser.storage.local.
 *
 * The key is a URL pattern (origin + path prefix, e.g.
 * "https://gitlab.com/group/project/-/issues"). The value contains the
 * tracking settings the user last confirmed for that pattern.
 */
export interface UrlPatternEntry {
  /** The URL pattern (origin + path without trailing item-specific segment). */
  pattern: string;

  /** The tracking settings for this pattern. */
  settings: TrackingSettings;

  /** ISO timestamp of when these settings were last used/confirmed. */
  lastUsed: string;

  /**
   * Optional per-pattern description template override.
   * When set, takes priority over the global `descriptionTemplate` setting.
   * Uses the same `{{ variable }}` interpolation syntax.
   */
  descriptionTemplate?: string;
}
