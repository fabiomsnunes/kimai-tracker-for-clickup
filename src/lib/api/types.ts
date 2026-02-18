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

export interface TimesheetQuery {
  page?: number;
  size?: number;
  active?: '1';
  user?: 'all';
}
