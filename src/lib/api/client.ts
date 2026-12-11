/**
 * Typed Kimai API client.
 *
 * This module is ONLY imported in the background service worker.
 * Content scripts and popup communicate with the background via messages.
 */

import { kimaiBaseUrl, kimaiApiToken } from '~/lib/storage';

import type {
  ApiResult,
  PingResponse,
  VersionResponse,
  Customer,
  CustomerQuery,
  Project,
  ProjectQuery,
  Activity,
  ActivityQuery,
  Tag,
  TagQuery,
  TagCreateRequest,
  TimesheetEntry,
  TimesheetCreateRequest,
} from './types';

const LOG_PREFIX = '[kimai-bp:api]';
const API_TIMEOUT_MS = 15_000;
const NOT_CONFIGURED_MSG = 'Kimai URL or API token not configured';

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

async function getConfig(): Promise<{ baseUrl: string; token: string }> {
  const baseUrl = await kimaiBaseUrl.getValue();
  const token = await kimaiApiToken.getValue();

  if (!baseUrl || !token) {
    throw new Error(NOT_CONFIGURED_MSG);
  }

  return {
    baseUrl: baseUrl.replace(/\/+$/, ''),
    token,
  };
}

/**
 * Check whether the extension has a Kimai URL and API token configured.
 * Useful for callers that want to skip API calls early (e.g. on first install
 * before the user has entered credentials).
 */
export async function isConfigured(): Promise<boolean> {
  const baseUrl = await kimaiBaseUrl.getValue();
  const token = await kimaiApiToken.getValue();
  return Boolean(baseUrl && token);
}

function buildUrl(
  baseUrl: string,
  path: string,
  params?: Record<string, string | number | undefined>,
): string {
  const url = new URL(`${baseUrl}/api${path}`);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    }
  }
  return url.toString();
}

async function request<T>(
  method: string,
  path: string,
  params?: Record<string, string | number | undefined>,
  body?: unknown,
): Promise<ApiResult<T>> {
  try {
    const { baseUrl, token } = await getConfig();
    const url = buildUrl(baseUrl, path, params);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), API_TIMEOUT_MS);

    const response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!response.ok) {
      const text = await response.text().catch(() => 'Unknown error');
      console.error(`${LOG_PREFIX} ${method} ${path} failed (${response.status}):`, text);
      return { error: `API error ${response.status}: ${text}` };
    }

    // DELETE answers 204 with no body.
    const text = await response.text();
    const data = (text ? JSON.parse(text) : null) as T;
    return { data };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message === NOT_CONFIGURED_MSG) {
      // Expected during first install before the user enters credentials.
      console.debug(`${LOG_PREFIX} ${method} ${path} skipped: ${message}`);
    } else {
      console.error(`${LOG_PREFIX} ${method} ${path} exception:`, message);
    }
    return { error: message };
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Health check — returns { message: "pong" } */
export async function ping(): Promise<ApiResult<PingResponse>> {
  return request<PingResponse>('GET', '/ping');
}

/** Version info — validates compatibility */
export async function getVersion(): Promise<ApiResult<VersionResponse>> {
  return request<VersionResponse>('GET', '/version');
}

/** List customers */
export async function getCustomers(query?: CustomerQuery): Promise<ApiResult<Customer[]>> {
  return request<Customer[]>('GET', '/customers', query as Record<string, string | number>);
}

/** List projects, optionally filtered by customer */
export async function getProjects(query?: ProjectQuery): Promise<ApiResult<Project[]>> {
  return request<Project[]>('GET', '/projects', query as Record<string, string | number>);
}

/** List activities, optionally filtered by project */
export async function getActivities(query?: ActivityQuery): Promise<ApiResult<Activity[]>> {
  return request<Activity[]>('GET', '/activities', query as Record<string, string | number>);
}

/** Search tags by name prefix */
export async function findTags(query?: TagQuery): Promise<ApiResult<Tag[]>> {
  return request<Tag[]>('GET', '/tags/find', query as Record<string, string>);
}

/** Every tag name. The endpoint returns plain names on some Kimai versions and tag objects on others. */
export async function getTagNames(): Promise<ApiResult<string[]>> {
  const result = await request<(string | Tag)[]>('GET', '/tags');
  if (!result.data) return { error: result.error ?? 'Failed to load tags' };
  return { data: result.data.map((t) => (typeof t === 'string' ? t : t.name)) };
}

/** Create a new tag */
export async function createTag(data: TagCreateRequest): Promise<ApiResult<Tag>> {
  return request<Tag>('POST', '/tags', undefined, data);
}

/** Get currently active timesheets (running timers) */
export async function getActiveTimesheets(): Promise<ApiResult<TimesheetEntry[]>> {
  return request<TimesheetEntry[]>('GET', '/timesheets/active');
}

/** Get recent timesheet entries */
export async function getRecentTimesheets(
  page = 1,
  size = 10,
): Promise<ApiResult<TimesheetEntry[]>> {
  return request<TimesheetEntry[]>('GET', '/timesheets/recent', { page, size });
}

/** Start a new timer (omit `end` to create a running entry) */
export async function startTimesheet(
  data: TimesheetCreateRequest,
): Promise<ApiResult<TimesheetEntry>> {
  return request<TimesheetEntry>('POST', '/timesheets', undefined, data);
}

/** Stop a running timer */
export async function stopTimesheet(id: number): Promise<ApiResult<TimesheetEntry>> {
  return request<TimesheetEntry>('PATCH', `/timesheets/${id}/stop`);
}

/** Restart a previous timer */
export async function restartTimesheet(id: number): Promise<ApiResult<TimesheetEntry>> {
  return request<TimesheetEntry>('PATCH', `/timesheets/${id}/restart`, { copy: 'all' });
}

/** HTTP methods the tracker popup may use on the paths in {@link TRACKER_PATHS}. */
export type TrackerMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

/**
 * Paths the tracker popup may reach through {@link trackerRequest}: timesheets and the
 * lookups to edit them. Nothing else, so a popup bug cannot touch users or settings.
 */
export const TRACKER_PATHS =
  /^\/(timesheets(\/\d+(\/(stop|restart|duplicate))?)?|projects|activities|customers|tags)$/;

/** A request from the tracker popup, limited to {@link TRACKER_PATHS}. */
export async function trackerRequest<T>(
  method: TrackerMethod,
  path: string,
  params?: Record<string, string | number | undefined>,
  body?: unknown,
): Promise<ApiResult<T>> {
  if (!TRACKER_PATHS.test(path)) return { error: `Path not allowed: ${path}` };
  return request<T>(method, path, params, body);
}
