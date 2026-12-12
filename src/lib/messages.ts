/**
 * Messages from the popup, the options page and the ClickUp page to the background.
 */

import type { ApiResult, Method, Params, Timesheet } from './api';
import type { ListLink } from './resolve';
import type { TrackerActivity, TrackerProject } from './tracker';

export interface Lookups {
  projects: TrackerProject[];
  activities: TrackerActivity[];
  tags: string[];
  /** ClickUp lists linked in Kimai's meta field. */
  lists: ListLink[];
}

/** What a task's list resolves to. `complete` means it can start without asking. */
export interface Resolved {
  projectId: number | null;
  activityId: number | null;
  tags: string[];
  complete: boolean;
}

export interface TaskStart {
  taskId: string;
  title: string;
  listUrl: string | null;
  projectId: number;
  activityId: number;
  tags: string[];
  /** Picked in the dialog: saved as the list's tags for its next tasks. */
  listTags?: string[];
  /** Picked in the dialog: link the list to this project in Kimai, for every browser. */
  linkList?: boolean;
}

export type Message =
  | { type: 'Api'; method: Method; path: string; params?: Params; body?: unknown }
  | { type: 'Lookups'; fresh?: boolean }
  | { type: 'ResolveTask'; listUrl: string | null; tags: string[] }
  | { type: 'StartTask'; task: TaskStart }
  | { type: 'StopActive' }
  | { type: 'TestConnection' }
  | { type: 'LinkList'; listId: string; projectId: number; activityId: number | null }
  | { type: 'UnlinkList'; listId: string };

export type Responses = {
  Api: ApiResult<unknown>;
  Lookups: ApiResult<Lookups>;
  ResolveTask: ApiResult<Resolved>;
  StartTask: ApiResult<Timesheet>;
  StopActive: ApiResult<null>;
  TestConnection: ApiResult<string>;
  LinkList: ApiResult<null>;
  UnlinkList: ApiResult<null>;
};

export function send<M extends Message>(message: M): Promise<Responses[M['type']]> {
  return browser.runtime.sendMessage(message) as Promise<Responses[M['type']]>;
}

/** An API call from a page; throws Kimai's message when it refuses. */
export async function api<T>(
  method: Method,
  path: string,
  params?: Params,
  body?: unknown,
): Promise<T> {
  const result = await send({ type: 'Api', method, path, params, body });
  if (result.error !== undefined) throw new Error(result.error);
  return result.data as T;
}
