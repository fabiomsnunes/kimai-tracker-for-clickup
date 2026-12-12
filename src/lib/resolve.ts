/**
 * Works out customer/project/activity/tags for an item before tracking it,
 * so a known item starts with one click instead of the dialog.
 *
 * Pure functions: the background passes in what it fetched from Kimai.
 */

import type { Activity, MetaField, Project, Timesheet } from './api';

/**
 * A timesheet from `/api/timesheets/recent`, which Kimai returns in its expanded
 * form: project and activity are objects there, not IDs.
 */
export type RecentTimesheet = Omit<Timesheet, 'project' | 'activity'> & {
  project: number | { id: number };
  activity: number | { id: number };
};

const entityId = (value: number | { id: number }): number =>
  typeof value === 'number' ? value : value.id;

/** The project and, when it can tell, the activity a context belongs to. */
export interface MetaMatch {
  projectId: number;
  activityId: number | null;
}

/**
 * The identifiers a context URL can be referred to by in a meta field: the
 * full URL and its last path segment (a ClickUp list URL ends in the list ID).
 */
export function contextKeys(contextUrl: string): string[] {
  const keys = [contextUrl];
  try {
    const last = new URL(contextUrl).pathname.split('/').filter(Boolean).pop();
    if (last) keys.push(last);
  } catch {
    // Not a URL (a selector may yield plain text): the text itself is the key.
  }
  return keys;
}

/** Whether a meta field value (IDs or URLs separated by commas, spaces or new lines) holds one of the keys. */
export function metaHolds(
  fields: MetaField[] | undefined,
  fieldName: string,
  keys: string[],
): boolean {
  const value = fields?.find((f) => f.name === fieldName)?.value;
  if (!value) return false;
  const entries = value.split(/[\s,;]+/).filter(Boolean);
  return entries.some((entry) => keys.includes(entry));
}

/**
 * Find the Kimai project (and activity) whose meta field lists the context.
 * An activity is the more specific match, so it wins over a project.
 */
export function findByMeta(
  projects: Project[],
  activities: Activity[],
  fieldName: string,
  contextUrl: string,
): MetaMatch | null {
  const keys = contextKeys(contextUrl);
  const activity = activities.find(
    (a) => a.project !== null && metaHolds(a.metaFields, fieldName, keys),
  );
  if (activity && activity.project !== null) {
    return { projectId: activity.project, activityId: activity.id };
  }
  const project = projects.find((p) => metaHolds(p.metaFields, fieldName, keys));
  return project ? { projectId: project.id, activityId: null } : null;
}

/**
 * The activity to use for a project when the meta field only named the project:
 * the one last used on it, or the only one available. Null when it is a real choice.
 */
export function pickActivity(
  projectActivities: Activity[],
  recent: RecentTimesheet[],
  projectId: number,
): number | null {
  const available = new Set(projectActivities.map((a) => a.id));
  const lastUsed = recent.find(
    (t) => entityId(t.project) === projectId && available.has(entityId(t.activity)),
  );
  if (lastUsed) return entityId(lastUsed.activity);
  return projectActivities.length === 1 ? (projectActivities[0]?.id ?? null) : null;
}

/** The page's tags that exist in Kimai, spelled as Kimai has them. Never creates a tag. */
export function matchTags(pageTags: string[], kimaiTags: string[]): string[] {
  const byLower = new Map(kimaiTags.map((t) => [t.toLowerCase(), t]));
  const matched = pageTags.map((t) => byLower.get(t.toLowerCase())).filter((t): t is string => !!t);
  return [...new Set(matched)];
}

/** A ClickUp list linked to a Kimai project, or to one of its tasks (activities). */
export interface ListLink {
  listId: string;
  projectId: number;
  activityId: number | null;
}

/** The ClickUp list ID in a pasted list URL (`.../li/123`) or a bare ID; null when there is none. */
export function listIdOf(input: string): string | null {
  const trimmed = input.trim();
  if (/^\d+$/.test(trimmed)) return trimmed;
  return /\/li\/(\d+)/.exec(trimmed)?.[1] ?? null;
}

/** The entries of a meta field value (IDs or URLs separated by commas, spaces or new lines). */
export function metaEntries(fields: MetaField[] | undefined, fieldName: string): string[] {
  const value = fields?.find((f) => f.name === fieldName)?.value ?? '';
  return value.split(/[\s,;]+/).filter(Boolean);
}

/** Every list the meta field links, from tasks first (they are the more precise link). */
export function listLinks(
  projects: Project[],
  activities: Activity[],
  fieldName: string,
): ListLink[] {
  const links: ListLink[] = [];
  const seen = new Set<string>();
  const add = (entry: string, projectId: number, activityId: number | null) => {
    const listId = listIdOf(entry) ?? entry;
    if (seen.has(listId)) return;
    seen.add(listId);
    links.push({ listId, projectId, activityId });
  };
  activities.forEach((a) => {
    if (a.project !== null)
      metaEntries(a.metaFields, fieldName).forEach((e) => add(e, a.project!, a.id));
  });
  projects.forEach((p) => metaEntries(p.metaFields, fieldName).forEach((e) => add(e, p.id, null)));
  return links;
}

/** The meta field value with a list added or taken out, or null when it does not change. */
export function editedMeta(
  fields: MetaField[] | undefined,
  fieldName: string,
  listId: string,
  add: boolean,
): string | null {
  const entries = metaEntries(fields, fieldName);
  const kept = entries.filter((e) => (listIdOf(e) ?? e) !== listId);
  if (add) kept.push(listId);
  return kept.join(',') === entries.join(',') ? null : kept.join(',');
}
