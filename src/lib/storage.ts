/**
 * What the extension keeps in the browser. The keys are the ones the first
 * version used, so an update keeps the Kimai URL, the token and the projects
 * already chosen for each ClickUp list.
 */

import { storage } from '@wxt-dev/storage';

import type { Timesheet } from './api';

export const kimaiBaseUrl = storage.defineItem<string>('sync:kimaiBaseUrl', { defaultValue: '' });

export const kimaiApiToken = storage.defineItem<string>('sync:kimaiApiToken', {
  defaultValue: '',
});

/** Meta field of Kimai projects and activities that lists the ClickUp list IDs tracked there. */
export const DEFAULT_META_FIELD = 'clickup_lists';
export const kimaiMetaField = storage.defineItem<string>('sync:kimaiMetaField', {
  defaultValue: DEFAULT_META_FIELD,
});

/** The running timer, kept in step by the background so Track buttons show Stop. */
export const activeTimesheet = storage.defineItem<Timesheet | null>('local:activeTimesheet', {
  defaultValue: null,
});

/** What was picked for a ClickUp list, so its next task starts in one click. */
export interface ListChoice {
  /** The list URL. */
  pattern: string;
  settings: { projectId: number; activityId: number; tags?: string[] };
}

export const listChoices = storage.defineItem<ListChoice[]>('local:urlPatterns', {
  defaultValue: [],
});
