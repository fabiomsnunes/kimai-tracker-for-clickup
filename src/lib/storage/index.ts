/**
 * WXT storage definitions for cross-context persistence.
 *
 * All persistent state is defined here using @wxt-dev/storage.
 * Values sync automatically between background, content scripts, and popup.
 */

import { storage } from '@wxt-dev/storage';

import type { TimesheetEntry, Customer, Project, Activity } from '~/lib/api/types';

// ---------------------------------------------------------------------------
// User settings (persisted in browser.storage.sync)
// ---------------------------------------------------------------------------

/** Base URL of the Kimai instance (e.g. "https://kimai.example.com") */
export const kimaiBaseUrl = storage.defineItem<string>('sync:kimaiBaseUrl', {
  defaultValue: '',
});

/** API token for authentication */
export const kimaiApiToken = storage.defineItem<string>('sync:kimaiApiToken', {
  defaultValue: '',
});

// ---------------------------------------------------------------------------
// Cached data (persisted in browser.storage.local)
// ---------------------------------------------------------------------------

/** Cached customer list */
export const cachedCustomers = storage.defineItem<Customer[]>('local:cachedCustomers', {
  defaultValue: [],
});

/** Cached project list */
export const cachedProjects = storage.defineItem<Project[]>('local:cachedProjects', {
  defaultValue: [],
});

/** Cached activity list */
export const cachedActivities = storage.defineItem<Activity[]>('local:cachedActivities', {
  defaultValue: [],
});

// ---------------------------------------------------------------------------
// Active timer state (persisted in browser.storage.local)
// ---------------------------------------------------------------------------

/** Currently active timesheet entry (running timer), or null */
export const activeTimesheet = storage.defineItem<TimesheetEntry | null>('local:activeTimesheet', {
  defaultValue: null,
});

// ---------------------------------------------------------------------------
// UI preferences (persisted in browser.storage.sync)
// ---------------------------------------------------------------------------

/** Whether the floating widget is visible on the current page */
export const widgetVisible = storage.defineItem<boolean>('sync:widgetVisible', {
  defaultValue: true,
});
