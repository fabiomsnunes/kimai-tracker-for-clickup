/**
 * Kimai REST API type definitions.
 *
 * These types map to the Kimai API v1 response shapes.
 * See: https://www.kimai.org/documentation/rest-api.html
 */

// ---------------------------------------------------------------------------
// Generic result wrapper — used for all API calls crossing context boundaries
// ---------------------------------------------------------------------------

export interface ApiResult<T> {
  data?: T;
  error?: string;
}

// ---------------------------------------------------------------------------
// Ping / Version
// ---------------------------------------------------------------------------

export interface PingResponse {
  message: string;
}

export interface VersionResponse {
  version: string;
  versionId: number;
  candidate: string | null;
  semver: string;
  name: string;
  copyright: string;
}

// ---------------------------------------------------------------------------
// Customer
// ---------------------------------------------------------------------------

export interface Customer {
  id: number;
  name: string;
  number: string | null;
  comment: string | null;
  visible: boolean;
  company: string | null;
  color: string | null;
}

// ---------------------------------------------------------------------------
// Project
// ---------------------------------------------------------------------------

export interface Project {
  id: number;
  name: string;
  customer: number;
  comment: string | null;
  visible: boolean;
  globalActivities: boolean;
  color: string | null;
  /** Visible meta fields (custom fields added by Kimai plugins). */
  metaFields?: MetaField[];
}

// ---------------------------------------------------------------------------
// Activity
// ---------------------------------------------------------------------------

export interface Activity {
  id: number;
  name: string;
  project: number | null;
  comment: string | null;
  visible: boolean;
  color: string | null;
  /** Visible meta fields (custom fields added by Kimai plugins). */
  metaFields?: MetaField[];
}

/** A Kimai meta field as the API returns it. */
export interface MetaField {
  name: string;
  value: string | null;
}

// ---------------------------------------------------------------------------
// Tag
// ---------------------------------------------------------------------------

export interface Tag {
  id: number;
  name: string;
  visible: boolean;
  color: string | null;
}

// ---------------------------------------------------------------------------
// Timesheet
// ---------------------------------------------------------------------------

export interface TimesheetEntry {
  id: number;
  begin: string;
  end: string | null;
  duration: number | null;
  description: string | null;
  project: number;
  activity: number;
  tags: string[];
  user: number;
  exported: boolean;
  billable: boolean;
}

export interface TimesheetCreateRequest {
  begin: string;
  project: number;
  activity: number;
  description?: string;
  tags?: string; // Kimai expects a comma-separated string, not an array
}

// ---------------------------------------------------------------------------
// Timer Template
// ---------------------------------------------------------------------------

/**
 * A user-defined "task-unrelated" timer template.
 *
 * Templates allow starting a timesheet entry for a fixed
 * project/activity combination with a single click, without
 * needing to select customer/project/activity manually.
 * They are stored in sync storage so they travel across devices.
 */
export interface TimerTemplate {
  /** Unique identifier (UUID-like, generated on creation) */
  id: string;
  /** Human-readable label shown in the widget and settings */
  name: string;
  /** Kimai customer ID */
  customerId: number;
  /** Human-readable customer name (for display only) */
  customerName: string;
  /** Kimai project ID */
  projectId: number;
  /** Human-readable project name (for display only) */
  projectName: string;
  /** Kimai activity ID */
  activityId: number;
  /** Human-readable activity name (for display only) */
  activityName: string;
  /** Optional default description pre-filled when starting */
  description?: string;
  /** Optional default tags (comma-separated) pre-filled when starting */
  tags?: string;
}

// ---------------------------------------------------------------------------
// Recent Tracking
// ---------------------------------------------------------------------------

/** How a tracking was started — used to filter recent trackings display. */
export type TrackingOrigin = 'manual' | 'template' | 'issue';

/**
 * A recently completed timesheet entry, enriched with human-readable
 * names and origin information.
 *
 * Stored in local storage to enable "quick re-start" from the widget
 * and popup without re-selecting customer/project/activity.
 */
export interface RecentTracking {
  /** Kimai project ID */
  projectId: number;
  /** Human-readable project name (for display only) */
  projectName: string;
  /** Kimai activity ID */
  activityId: number;
  /** Human-readable activity name (for display only) */
  activityName: string;
  /** Description used for the timesheet entry */
  description: string;
  /** Tags (comma-separated) used for the timesheet entry */
  tags: string;
  /** How this tracking was originally started */
  origin: TrackingOrigin;
  /** ISO-8601 timestamp of when this tracking was last used */
  lastUsed: string;
}

/**
 * Default maximum number of recent trackings to remember when the user
 * has not customised the setting.
 *
 * The actual cap is configurable per user (see `maxRecentTrackings`
 * in storage). The hard upper bound below prevents storage abuse even
 * if the stored value is corrupted.
 */
export const DEFAULT_MAX_RECENT_TRACKINGS = 10;

/** Minimum number of recent trackings the user can configure. */
export const MIN_RECENT_TRACKINGS = 3;

/**
 * Absolute upper bound on the number of recent trackings, regardless of
 * what the user (or a corrupted storage value) requests. Guards against
 * unbounded growth of `browser.storage.local`.
 */
export const MAX_RECENT_TRACKINGS_HARD_LIMIT = 50;

// ---------------------------------------------------------------------------
// Pagination metadata (from response headers)
// ---------------------------------------------------------------------------

export interface PaginationMeta {
  totalCount: number;
  totalPages: number;
  currentPage: number;
  pageSize: number;
}

// ---------------------------------------------------------------------------
// API query parameters
// ---------------------------------------------------------------------------

export interface CustomerQuery {
  visible?: '1' | '2' | '3';
  term?: string;
  page?: number;
  size?: number;
}

export interface ProjectQuery {
  customer?: number;
  visible?: '1' | '2' | '3';
  term?: string;
  page?: number;
  size?: number;
}

export interface ActivityQuery {
  project?: number;
  visible?: '1' | '2' | '3';
  term?: string;
  page?: number;
  size?: number;
}

export interface TagQuery {
  name?: string;
}

export interface TagCreateRequest {
  name: string;
  visible?: boolean;
  color?: string;
}

export interface TimesheetQuery {
  page?: number;
  size?: number;
  active?: '1';
  user?: 'all';
}
