/**
 * Formats a Date as `YYYY-MM-DDTHH:MM:SS` (no timezone) for the Kimai API.
 *
 * Kimai interprets this as the user's configured timezone on the server side.
 */
export function formatDateForKimai(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const h = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const s = String(date.getSeconds()).padStart(2, '0');
  return `${y}-${m}-${d}T${h}:${min}:${s}`;
}

/**
 * Interface for cross-component communication with the KimaiTimer element.
 *
 * Use this when setting properties on a KimaiTimer element obtained via
 * querySelector, rather than inline `as unknown as { ... }` casts.
 */
export interface KimaiTimerElement extends HTMLElement {
  projectId?: number;
  activityId?: number;
  description: string;
  tags: string[];
}

/**
 * Interface for cross-component communication with the KimaiTagInput element.
 *
 * Exposes the `value` property (get/set) for reading and writing the tag list.
 */
export interface KimaiTagInputElement extends HTMLElement {
  value: string[];
}
