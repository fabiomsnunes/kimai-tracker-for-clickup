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
  TimesheetCreateRequest,
  ApiResult,
} from '~/lib/api/types';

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
  | 'TestConnection';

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

export interface TestConnectionMessage {
  type: 'TestConnection';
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
  | TestConnectionMessage;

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
  TestConnection: ApiResult<{ message: string }>;
};

// ---------------------------------------------------------------------------
// Helper: send a typed message to background and get a typed response
// ---------------------------------------------------------------------------

export async function sendMessage<T extends BackgroundMessage>(
  message: T,
): Promise<MessageResponseMap[T['type']]> {
  return browser.runtime.sendMessage(message) as Promise<MessageResponseMap[T['type']]>;
}
