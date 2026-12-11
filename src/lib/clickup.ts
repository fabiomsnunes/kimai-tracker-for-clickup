/**
 * Reads the open ClickUp task from the page. ClickUp exposes the task ID and name
 * on the element it keeps for time-tracking integrations.
 */

export const SELECTORS = {
  task: '#timeTrackingItem[data-task-id]',
  anchor: '[data-test="task-hero-section__task-id-button"]',
  listLinks: '[data-test="task-view-header__breadcrumbs"] a[href*="/li/"]',
  tags: '[data-test="task-hero-section__tags"] .cu-cf-value-tag__text',
} as const;

export interface ClickUpTask {
  id: string;
  title: string;
  /** The task's list; its extra list when it has one (the last in the breadcrumbs). */
  listUrl: string | null;
  tags: string[];
}

export function readTask(doc: Document): ClickUpTask | null {
  const item = doc.querySelector<HTMLElement>(SELECTORS.task);
  const id = item?.dataset['taskId'];
  if (!item || !id) return null;
  const links = [...doc.querySelectorAll<HTMLAnchorElement>(SELECTORS.listLinks)];
  const last = links[links.length - 1];
  const tags = [...doc.querySelectorAll(SELECTORS.tags)]
    .map((el) => el.textContent?.trim() ?? '')
    .filter(Boolean);
  return {
    id,
    title: item.dataset['taskName'] ?? '',
    listUrl: last
      ? new URL(last.getAttribute('href')!, doc.location?.href ?? 'https://app.clickup.com/').href
      : null,
    tags: [...new Set(tags)],
  };
}

/**
 * Whether the running timer is this task's: its ID appears in the description as a
 * whole word ("Fix login | #86abc123", or "86abc123 Fix login" from the first version).
 */
export const isTaskRunning = (description: string | null | undefined, taskId: string): boolean =>
  !!description &&
  new RegExp(`(^|[^A-Za-z0-9])${taskId.replace(/[^A-Za-z0-9]/g, '\\$&')}($|[^A-Za-z0-9])`).test(
    description,
  );
