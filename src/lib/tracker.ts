/**
 * Pure helpers for the tracker popup: Clockify-style list of entries by day,
 * labels and the date/time maths of editing an entry.
 *
 * Kimai reads and writes local times in the user's timezone as
 * `YYYY-MM-DDTHH:mm:ss`; the popup uses the browser's clock, which is the same
 * timezone for us.
 */

/** A timesheet as `GET /api/timesheets?full=true` returns it. */
export interface TrackerEntry {
  id: number;
  begin: string;
  end: string | null;
  duration: number | null;
  description: string | null;
  tags: string[];
  activity: { id: number; name: string; project: number | null };
  project: {
    id: number;
    name: string;
    color: string | null;
    'color-safe'?: string;
    customer: { id: number; name: string };
  };
}

/** A project for the pickers, with its customer's name for the label. */
export interface TrackerProject {
  id: number;
  name: string;
  customerName: string;
  color: string | null;
}

/** An activity: a task of one project, or global (`project` null). */
export interface TrackerActivity {
  id: number;
  name: string;
  project: number | null;
}

/** Entries of one day, newest first. */
export interface TrackerDay {
  day: string;
  total: number;
  entries: TrackerEntry[];
}

/** The activity a new entry falls back to: the global "Geral", else the first global one. */
export const GENERAL_ACTIVITY = 'Geral';

export const pad = (n: number): string => String(n).padStart(2, '0');

/** `YYYY-MM-DD` of a date in local time. */
export const ymd = (d: Date): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** `HH:mm` of a date in local time. */
export const hm = (d: Date): string => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** What Kimai expects for begin and end: local time without an offset. */
export const localStamp = (d: Date): string => `${ymd(d)}T${hm(d)}:${pad(d.getSeconds())}`;

/** Seconds as `H:MM:SS`, as Clockify shows durations. */
export function hms(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

export const addDays = (d: Date, days: number): Date => {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + days);
  return copy;
};

/** Seconds an entry lasts, counting a running one up to now. */
export function entrySeconds(entry: TrackerEntry, now: Date = new Date()): number {
  if (entry.end === null) return (now.getTime() - new Date(entry.begin).getTime()) / 1000;
  return entry.duration ?? (new Date(entry.end).getTime() - new Date(entry.begin).getTime()) / 1000;
}

/** Entries grouped by the local day they began on, newest day and entry first. */
export function groupByDay(entries: TrackerEntry[], now: Date = new Date()): TrackerDay[] {
  const days = new Map<string, TrackerEntry[]>();
  for (const entry of entries) {
    const day = ymd(new Date(entry.begin));
    const list = days.get(day) ?? [];
    list.push(entry);
    days.set(day, list);
  }
  return [...days.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([day, list]) => {
      const sorted = [...list].sort((a, b) => b.begin.localeCompare(a.begin));
      return {
        day,
        total: sorted.reduce((sum, e) => sum + entrySeconds(e, now), 0),
        entries: sorted,
      };
    });
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Today", "Yesterday", else "Mon, 8 Dec". */
export function dayTitle(day: string, now: Date = new Date()): string {
  if (day === ymd(now)) return 'Today';
  if (day === ymd(addDays(now, -1))) return 'Yesterday';
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const date = new Date(y, m - 1, d);
  return `${WEEKDAYS[date.getDay()]}, ${d} ${MONTHS[m - 1]}`;
}

/** "Project - Customer"; the ID is added where two projects would read the same. */
export function projectLabels(projects: TrackerProject[]): Map<number, string> {
  const base = (p: TrackerProject) => `${p.name} - ${p.customerName}`;
  const count = new Map<string, number>();
  projects.forEach((p) => count.set(base(p), (count.get(base(p)) ?? 0) + 1));
  return new Map(
    projects.map((p) => [p.id, (count.get(base(p)) ?? 0) > 1 ? `${base(p)} (#${p.id})` : base(p)]),
  );
}

/** The tasks a project can use: its own first, then the global ones, each by name. */
export function tasksOf(
  activities: TrackerActivity[],
  projectId: number | null,
): TrackerActivity[] {
  if (projectId === null) return [];
  return activities
    .filter((a) => a.project === null || a.project === projectId)
    .sort(
      (a, b) =>
        Number(a.project === null) - Number(b.project === null) || a.name.localeCompare(b.name),
    );
}

/** The global activity new entries use when no task is picked. */
export function generalActivity(activities: TrackerActivity[]): TrackerActivity | null {
  const globals = activities.filter((a) => a.project === null);
  return globals.find((a) => a.name === GENERAL_ACTIVITY) ?? globals[0] ?? null;
}

/** The description a ClickUp task is tracked under: the same as the browser tab's title. */
export const taskDescription = (title: string, taskId: string): string => `${title} | #${taskId}`;

/** "a, b ,,c" as Kimai's "a,b,c". */
export const tagString = (value: string): string =>
  value
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
    .join(',');

/**
 * Begin and end for an entry edited to `day` from `begin` to `end` (`HH:mm`).
 * An end before the begin crosses midnight; a running entry has no end.
 */
export function editedTimes(
  day: string,
  begin: string,
  end: string | null,
): { begin: string; end?: string } {
  const result: { begin: string; end?: string } = { begin: `${day}T${begin}:00` };
  if (end !== null) {
    const [y, m, d] = day.split('-').map(Number) as [number, number, number];
    const endDay = end < begin ? addDays(new Date(y, m - 1, d), 1) : new Date(y, m - 1, d);
    result.end = `${ymd(endDay)}T${end}:00`;
  }
  return result;
}
