// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { isTaskRunning, readTask } from '~/lib/clickup';

const page = (html: string) => {
  document.body.innerHTML = html;
  return document;
};

describe('readTask', () => {
  it('reads ID, title, the last list in the breadcrumbs and the tags', () => {
    const doc = page(`
      <div id="timeTrackingItem" data-task-id="123abc" data-task-name="Fix the checkout"></div>
      <nav data-test="task-view-header__breadcrumbs">
        <a href="https://app.clickup.com/2450702/v/s/2490248/1">Space</a>
        <a href="https://app.clickup.com/2450702/v/li/6201045">Tasks</a>
        <a href="https://app.clickup.com/2450702/v/li/17352239">2iBi</a>
      </nav>
      <div data-test="task-hero-section__tags">
        <span class="cu-cf-value-tag__text">dev</span><span class="cu-cf-value-tag__text"> dev </span>
      </div>`);
    expect(readTask(doc)).toEqual({
      id: '123abc',
      title: 'Fix the checkout',
      listUrl: 'https://app.clickup.com/2450702/v/li/17352239',
      tags: ['dev'],
    });
  });

  it('gives nothing outside a task view', () => {
    expect(readTask(page('<div>List view</div>'))).toBeNull();
  });

  it('has no list when the breadcrumbs carry none', () => {
    const doc = page('<div id="timeTrackingItem" data-task-id="1" data-task-name="T"></div>');
    expect(readTask(doc)?.listUrl).toBeNull();
  });
});

describe('isTaskRunning', () => {
  it('matches the task ID in the description', () => {
    expect(isTaskRunning('Fix the checkout | #123abc', '123abc')).toBe(true);
    expect(isTaskRunning('Something else | #999', '123abc')).toBe(false);
    expect(isTaskRunning(null, '123abc')).toBe(false);
  });
  it('recognises timers started by the first version, and not a longer ID', () => {
    expect(isTaskRunning('123abc Fix the checkout', '123abc')).toBe(true);
    expect(isTaskRunning('Fix | #123abcd', '123abc')).toBe(false);
  });
});
