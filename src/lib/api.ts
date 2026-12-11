/**
 * Kimai REST API, called only from the background service worker (it holds the
 * host permission and the token). Pages reach it through messages.
 */

import { kimaiApiToken, kimaiBaseUrl } from './storage';

export type ApiResult<T> = { data: T; error?: undefined } | { data?: undefined; error: string };

export type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
export type Params = Record<string, string | number | undefined>;

/** A timesheet as the API returns it without `full=true`. */
export interface Timesheet {
  id: number;
  begin: string;
  end: string | null;
  description: string | null;
  project: number;
  activity: number;
  tags: string[];
}

export interface Project {
  id: number;
  name: string;
  customer: number;
  parentTitle?: string;
  color: string | null;
  metaFields?: MetaField[];
}

export interface Activity {
  id: number;
  name: string;
  project: number | null;
  color: string | null;
  metaFields?: MetaField[];
}

export interface MetaField {
  name: string;
  value: string | null;
}

const TIMEOUT_MS = 15_000;

/**
 * Paths a page may reach: timesheets and the lookups to edit them. Nothing else,
 * so a bug in a page cannot touch users, settings or invoices.
 */
export const ALLOWED_PATHS =
  /^\/(timesheets(\/active|\/\d+(\/(stop|restart|duplicate))?)?|projects|activities|tags|ping)$/;

export async function request<T>(
  method: Method,
  path: string,
  params?: Params,
  body?: unknown,
): Promise<ApiResult<T>> {
  const base = (await kimaiBaseUrl.getValue()).replace(/\/+$/, '');
  const token = await kimaiApiToken.getValue();
  if (!base || !token) return { error: 'Set the Kimai URL and API token in the settings' };

  const url = new URL(`${base}/api${path}`);
  Object.entries(params ?? {}).forEach(
    ([k, v]) => v !== undefined && url.searchParams.set(k, String(v)),
  );

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    // DELETE answers 204 with no body.
    const text = await response.text();
    if (!response.ok) return { error: kimaiError(response.status, text) };
    return { data: (text ? JSON.parse(text) : null) as T };
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : 'Kimai did not answer' };
  } finally {
    clearTimeout(timeout);
  }
}

/** Every message in Kimai's nested form errors (`errors.children.end.errors`, `errors.errors`...). */
function formErrors(node: unknown): string[] {
  if (!node || typeof node !== 'object') return [];
  return Object.entries(node).flatMap(([key, value]) =>
    key === 'errors' && Array.isArray(value)
      ? value.filter((v): v is string => typeof v === 'string')
      : formErrors(value),
  );
}

/** Kimai's own message for a refused change ("End date must not be earlier..."), else the status. */
export function kimaiError(status: number, body: string): string {
  try {
    const json = JSON.parse(body) as { message?: string; errors?: unknown };
    const messages = [...new Set(formErrors(json.errors))];
    if (messages.length) return messages.join(' ');
    if (json.message) return json.message;
  } catch {
    // Not JSON: fall through to the status.
  }
  return `Kimai answered ${status}`;
}
