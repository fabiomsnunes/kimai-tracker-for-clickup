/**
 * Unit tests for track button injection and state management.
 */

// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock dependencies before importing
vi.mock('~/lib/messages', () => ({
  sendMessage: vi.fn().mockResolvedValue({ data: null }),
}));

vi.mock('~/lib/storage', () => ({
  activeTimesheet: {
    getValue: vi.fn().mockResolvedValue(null),
  },
}));

vi.mock('~/lib/content/track-dialog', () => ({
  showTrackDialog: vi.fn().mockResolvedValue(undefined),
}));

import {
  injectTrackButton,
  updateTrackButtonState,
  setContentScriptCtx,
} from '~/lib/content/track-button';
import { activeTimesheet } from '~/lib/storage';

import type { PageMatchItem } from '~/lib/profiles/types';
import type { TimesheetEntry } from '~/lib/api/types';

const mockedActiveTimesheet = vi.mocked(activeTimesheet);

/** Create a minimal PageMatchItem for testing. */
function makeItem(
  anchor: Element,
  issueId = '#42',
  issueTitle = 'Fix the bug',
): PageMatchItem {
  return {
    issueId,
    issueTitle,
    containerElement: anchor.parentElement ?? anchor,
    anchorElement: anchor,
  };
}

/** Create a minimal TimesheetEntry for testing. */
function makeEntry(overrides: Partial<TimesheetEntry> = {}): TimesheetEntry {
  return {
    id: 1,
    begin: '2025-03-13T10:00:00',
    end: null,
    duration: null,
    description: null,
    project: 1,
    activity: 1,
    tags: [],
    user: 1,
    exported: false,
    billable: true,
    ...overrides,
  };
}

describe('track-button', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    mockedActiveTimesheet.getValue.mockResolvedValue(null);
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  // -------------------------------------------------------------------------
  // injectTrackButton
  // -------------------------------------------------------------------------

  describe('injectTrackButton', () => {
    it('should inject a button next to an inline element', () => {
      const anchor = document.createElement('span');
      document.body.appendChild(anchor);

      injectTrackButton(makeItem(anchor));

      // Button should be a sibling, not a child (SPAN is inline)
      expect(anchor.querySelector('.kimai-track-btn')).toBeNull();
      const button = document.body.querySelector('.kimai-track-btn');
      expect(button).not.toBeNull();
      expect(button!.textContent).toContain('Track');
    });

    it('should inject a button as child of a block element', () => {
      const anchor = document.createElement('div');
      document.body.appendChild(anchor);

      injectTrackButton(makeItem(anchor));

      // Button should be a child (DIV is block)
      const button = anchor.querySelector('.kimai-track-btn');
      expect(button).not.toBeNull();
    });

    it('should skip injection if button already exists', () => {
      const anchor = document.createElement('div');
      const existingBtn = document.createElement('button');
      existingBtn.className = 'kimai-track-btn';
      anchor.appendChild(existingBtn);
      document.body.appendChild(anchor);

      injectTrackButton(makeItem(anchor));

      // Should still have only one button
      expect(anchor.querySelectorAll('.kimai-track-btn')).toHaveLength(1);
    });

    it('should set data attributes on the button', () => {
      const anchor = document.createElement('div');
      document.body.appendChild(anchor);

      injectTrackButton(makeItem(anchor));

      const button = anchor.querySelector('.kimai-track-btn') as HTMLElement;
      expect(button.dataset['issueId']).toBe('#42');
      expect(button.dataset['issueTitle']).toBe('Fix the bug');
    });

    it('should set a descriptive title attribute', () => {
      const anchor = document.createElement('div');
      document.body.appendChild(anchor);

      injectTrackButton(makeItem(anchor));

      const button = anchor.querySelector('.kimai-track-btn') as HTMLElement;
      expect(button.title).toBe('Track time for #42: Fix the bug');
    });

    it('should inject shared stylesheet once', () => {
      const anchor1 = document.createElement('div');
      const anchor2 = document.createElement('div');
      document.body.appendChild(anchor1);
      document.body.appendChild(anchor2);

      injectTrackButton(makeItem(anchor1, '#1', 'First'));
      injectTrackButton(makeItem(anchor2, '#2', 'Second'));

      const styles = document.querySelectorAll('#kimai-track-btn-styles');
      expect(styles).toHaveLength(1);
    });

    it('should insert button after inline anchor as sibling', () => {
      const parent = document.createElement('div');
      const anchor = document.createElement('a');
      const following = document.createElement('span');
      following.textContent = 'after';
      parent.appendChild(anchor);
      parent.appendChild(following);
      document.body.appendChild(parent);

      injectTrackButton(makeItem(anchor, '#1', 'Test'));

      // Button should be between anchor and following span
      const children = Array.from(parent.children);
      const btnIndex = children.findIndex((c) => c.classList.contains('kimai-track-btn'));
      const anchorIndex = children.indexOf(anchor);
      expect(btnIndex).toBe(anchorIndex + 1);
    });
  });

  // -------------------------------------------------------------------------
  // updateTrackButtonState
  // -------------------------------------------------------------------------

  describe('updateTrackButtonState', () => {
    it('should mark button as active when issueId matches active timesheet', async () => {
      mockedActiveTimesheet.getValue.mockResolvedValue(
        makeEntry({ description: 'Working on #42' }),
      );

      const button = document.createElement('button');
      button.dataset['issueId'] = '#42';
      button.dataset['issueTitle'] = 'Fix the bug';

      await updateTrackButtonState(button);

      expect(button.dataset['active']).toBe('true');
      expect(button.title).toBe('Stop tracking #42');
      expect(button.textContent).toContain('Stop');
    });

    it('should mark button as inactive when issueId does not match', async () => {
      mockedActiveTimesheet.getValue.mockResolvedValue(
        makeEntry({ description: 'Working on #99' }),
      );

      const button = document.createElement('button');
      button.dataset['issueId'] = '#42';
      button.dataset['issueTitle'] = 'Fix the bug';

      await updateTrackButtonState(button);

      expect(button.dataset['active']).toBe('false');
      expect(button.textContent).toContain('Track');
    });

    it('should mark button as inactive when no active timesheet', async () => {
      mockedActiveTimesheet.getValue.mockResolvedValue(null);

      const button = document.createElement('button');
      button.dataset['issueId'] = '#42';
      button.dataset['issueTitle'] = 'Fix the bug';

      await updateTrackButtonState(button);

      expect(button.dataset['active']).toBe('false');
    });

    it('should mark button as inactive when issueId is empty', async () => {
      mockedActiveTimesheet.getValue.mockResolvedValue(
        makeEntry({ description: 'Some task' }),
      );

      const button = document.createElement('button');
      button.dataset['issueId'] = '';

      await updateTrackButtonState(button);

      expect(button.dataset['active']).toBe('false');
    });
  });

  // -------------------------------------------------------------------------
  // setContentScriptCtx
  // -------------------------------------------------------------------------

  describe('setContentScriptCtx', () => {
    it('should accept a content script context without throwing', () => {
      // Just verify it doesn't throw — the ctx is used by click handler internally
      const fakeCtx = { onInvalidated: vi.fn() };
      expect(() => setContentScriptCtx(fakeCtx as never)).not.toThrow();
    });
  });
});
