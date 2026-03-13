/**
 * Recent tracking logic — extracted from background.ts for testability.
 *
 * Records completed timesheet entries as recent trackings and provides
 * filtered retrieval that excludes issue-originated and template-matching entries.
 */

import type { Activity, Project, RecentTracking, TimerTemplate, TrackingOrigin } from './api/types';
import { MAX_RECENT_TRACKINGS } from './api/types';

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
 * project+activity+description and capping at {@link MAX_RECENT_TRACKINGS}.
 *
 * If a duplicate exists, the old entry is removed and the new one
 * is prepended (most-recent-first).
 */
export function mergeRecentTracking(
  tracking: RecentTracking,
  existing: RecentTracking[],
): RecentTracking[] {
  const key = dedupeKey(tracking);
  const filtered = existing.filter((t) => dedupeKey(t) !== key);
  return [tracking, ...filtered].slice(0, MAX_RECENT_TRACKINGS);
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
