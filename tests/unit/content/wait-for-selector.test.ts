/**
 * Unit tests for the waitForSelector DOM utility.
 */

// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock the matcher module
vi.mock('~/lib/profiles/matcher', () => ({
  deepQuerySelectorAll: vi.fn().mockReturnValue([]),
}));

import { waitForSelector } from '~/lib/content/wait-for-selector';
import { deepQuerySelectorAll } from '~/lib/profiles/matcher';

const mockedDeepQuery = vi.mocked(deepQuerySelectorAll);

/**
 * Create a fake ContentScriptCtx with onInvalidated support.
 */
function createFakeCtx() {
  const invalidateCallbacks: Array<() => void> = [];
  return {
    onInvalidated: (cb: () => void) => {
      invalidateCallbacks.push(cb);
    },
    triggerInvalidation: () => {
      for (const cb of invalidateCallbacks) cb();
    },
  };
}

describe('waitForSelector', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockedDeepQuery.mockReturnValue([]);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('should resolve immediately when element already exists', async () => {
    mockedDeepQuery.mockReturnValue([document.createElement('div')]);

    const ctx = createFakeCtx();
    await waitForSelector(ctx as never, '.existing');

    // Should have been called once to check existence
    expect(mockedDeepQuery).toHaveBeenCalledWith(document, '.existing');
  });

  it('should resolve when element appears via MutationObserver', async () => {
    // Element doesn't exist initially
    mockedDeepQuery.mockReturnValue([]);

    const ctx = createFakeCtx();
    let resolved = false;

    const promise = waitForSelector(ctx as never, '.dynamic').then(() => {
      resolved = true;
    });

    expect(resolved).toBe(false);

    // Simulate the element appearing — MutationObserver callback fires
    // Since jsdom supports MutationObserver, adding a child should trigger it
    mockedDeepQuery.mockReturnValue([document.createElement('div')]);
    const child = document.createElement('div');
    child.className = 'dynamic';
    document.body.appendChild(child);

    // Allow microtasks to flush
    await vi.advanceTimersByTimeAsync(0);
    await promise;

    expect(resolved).toBe(true);
  });

  it('should resolve after timeout if element never appears', async () => {
    mockedDeepQuery.mockReturnValue([]);

    const ctx = createFakeCtx();
    let resolved = false;

    const promise = waitForSelector(ctx as never, '.never-exists').then(() => {
      resolved = true;
    });

    expect(resolved).toBe(false);

    // Advance past the 15-second timeout
    await vi.advanceTimersByTimeAsync(15_000);
    await promise;

    expect(resolved).toBe(true);
  });

  it('should resolve when context is invalidated', async () => {
    mockedDeepQuery.mockReturnValue([]);

    const ctx = createFakeCtx();
    let resolved = false;

    const promise = waitForSelector(ctx as never, '.selector').then(() => {
      resolved = true;
    });

    expect(resolved).toBe(false);

    // Trigger invalidation
    ctx.triggerInvalidation();

    await vi.advanceTimersByTimeAsync(0);
    await promise;

    expect(resolved).toBe(true);
  });
});
