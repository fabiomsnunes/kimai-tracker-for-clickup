/**
 * Timer template CRUD logic — extracted from background.ts for testability.
 *
 * Provides pure functions for upserting and deleting timer templates
 * from an existing array, without any storage dependency.
 */

import type { TimerTemplate } from './api/types';

/**
 * Upserts a timer template into an existing list.
 *
 * - If a template with the same `id` already exists, it is replaced in place.
 * - Otherwise the new template is appended to the end.
 *
 * Returns the updated list (new array — does not mutate the original).
 */
export function upsertTimerTemplate(
  existing: TimerTemplate[],
  template: TimerTemplate,
): TimerTemplate[] {
  const idx = existing.findIndex((t) => t.id === template.id);
  if (idx >= 0) {
    const updated = [...existing];
    updated[idx] = template;
    return updated;
  }
  return [...existing, template];
}

/**
 * Deletes a timer template by `id` from an existing list.
 *
 * Returns the filtered list (new array — does not mutate the original).
 * If no template with the given `id` exists, the returned list is
 * identical to the input.
 */
export function deleteTimerTemplate(existing: TimerTemplate[], id: string): TimerTemplate[] {
  return existing.filter((t) => t.id !== id);
}
