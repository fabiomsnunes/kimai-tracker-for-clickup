/**
 * Recent tracking logic — extracted from background.ts for testability.
 *
 * Records completed timesheet entries as recent trackings and provides
 * filtered retrieval that excludes issue-originated and template-matching entries.
 */

import type { Activity, Project, RecentTracking, TimerTemplate, TrackingOrigin } from './api/types';
import {
  DEFAULT_MAX_RECENT_TRACKINGS,
  MAX_RECENT_TRACKINGS_HARD_LIMIT,
  MIN_RECENT_TRACKINGS,
} from './api/types';

// ---------------------------------------------------------------------------
// Pure / injectable logic
// ---------------------------------------------------------------------------

/**
 * Deduplication key for a recent tracking entry.
 * Same project + activity + description = same tracking.
 */
export function dedupeKey(t: RecentTracking): string {
  return `${t.projectId}:${t.activityId}:${t.description}`;
}

/**
 * Input for creating a new recent tracking entry from a stopped timesheet.
 */
export interface TrackingInput {
  project: number;
  activity: number;
  description: string | null;
  tags: string[];
}

/**
 * Builds a {@link RecentTracking} record from raw timesheet data,
 * resolving project/activity names from cached data.
 *
 * Falls back to `"Project #<id>"` / `"Activity #<id>"` when the
 * item is not found in the cache.
 */
export function buildRecentTracking(
  entry: TrackingInput,
  origin: TrackingOrigin,
  projects: Project[],
  activities: Activity[],
  now: Date = new Date(),
): RecentTracking {
  const project = projects.find((p) => p.id === entry.project);
  const activity = activities.find((a) => a.id === entry.activity);

  return {
    projectId: entry.project,
    projectName: project?.name ?? `Project #${entry.project}`,
    activityId: entry.activity,
    activityName: activity?.name ?? `Activity #${entry.activity}`,
    description: entry.description ?? '',
    tags: entry.tags.join(','),
    origin,
    lastUsed: now.toISOString(),
  };
}

/**
 * Merges a new tracking into an existing list, deduplicating by
 * project+activity+description and capping at the supplied `max`
 * (clamped to a safe range — see {@link clampMaxRecentTrackings}).
 *
 * If a duplicate exists, the old entry is removed and the new one
 * is prepended (most-recent-first).
 */
export function mergeRecentTracking(
  tracking: RecentTracking,
  existing: RecentTracking[],
  max: number,
): RecentTracking[] {
  const cap = clampMaxRecentTrackings(max);
  const key = dedupeKey(tracking);
  const filtered = existing.filter((t) => dedupeKey(t) !== key);
  return [tracking, ...filtered].slice(0, cap);
}

/**
 * Truncates an existing list of recent trackings so it does not exceed
 * `max` entries (clamped to a safe range). Returns the same reference
 * when no truncation is needed, so callers can cheaply detect changes
 * via identity comparison.
 */
export function truncateRecentTrackings(list: RecentTracking[], max: number): RecentTracking[] {
  const cap = clampMaxRecentTrackings(max);
  return list.length > cap ? list.slice(0, cap) : list;
}

/**
 * Normalises a user-supplied "max recent trackings" value into the
 * supported range.
 *
 * Falls back to {@link DEFAULT_MAX_RECENT_TRACKINGS} for:
 * - non-finite numbers (`NaN`, `Infinity`)
 * - values below {@link MIN_RECENT_TRACKINGS}
 *
 * Clamps values above {@link MAX_RECENT_TRACKINGS_HARD_LIMIT} to that limit.
 * Non-integers are floored.
 */
export function clampMaxRecentTrackings(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_MAX_RECENT_TRACKINGS;
  const floored = Math.floor(value);
  if (floored < MIN_RECENT_TRACKINGS) return DEFAULT_MAX_RECENT_TRACKINGS;
  if (floored > MAX_RECENT_TRACKINGS_HARD_LIMIT) return MAX_RECENT_TRACKINGS_HARD_LIMIT;
  return floored;
}

/**
 * Filters recent trackings to exclude:
 * 1. Those originated from issue widgets (`origin === 'issue'`).
 * 2. Those that duplicate a timer template (same project + activity + description).
 */
export function filterRecentTrackings(
  trackings: RecentTracking[],
  templates: TimerTemplate[],
): RecentTracking[] {
  return trackings.filter((tracking) => {
    // Exclude issue-originated trackings
    if (tracking.origin === 'issue') return false;

    // Exclude trackings that match a template (same project + activity + description)
    const matchesTemplate = templates.some(
      (tpl) =>
        tpl.projectId === tracking.projectId &&
        tpl.activityId === tracking.activityId &&
        (tpl.description ?? '') === tracking.description,
    );
    if (matchesTemplate) return false;

    return true;
  });
}
