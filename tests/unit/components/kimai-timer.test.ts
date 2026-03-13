/**
 * Unit tests for the KimaiTimer web component.
 *
 * Tests time formatting, rendering states, and user interactions.
 */

// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock dependencies before importing the component
vi.mock('~/lib/messages', () => ({
  sendMessage: vi.fn().mockResolvedValue({ data: [] }),
}));

vi.mock('~/lib/storage', () => ({
  activeTimesheet: {
    watch: vi.fn().mockReturnValue(() => {}),
    getValue: vi.fn().mockResolvedValue(null),
  },
  kimaiBaseUrl: {
    getValue: vi.fn().mockResolvedValue(''),
  },
  kimaiApiToken: {
    getValue: vi.fn().mockResolvedValue(''),
  },
}));

vi.mock('~/lib/utils', () => ({
  formatDateForKimai: vi.fn().mockReturnValue('2025-03-13T10:00:00'),
}));

import { KimaiTimer } from '~/components/kimai-timer';
import { activeTimesheet, kimaiBaseUrl, kimaiApiToken } from '~/lib/storage';
import { sendMessage } from '~/lib/messages';

const mockedActiveTimesheet = vi.mocked(activeTimesheet);
const mockedBaseUrl = vi.mocked(kimaiBaseUrl);
const mockedApiToken = vi.mocked(kimaiApiToken);
// Use type assertion to simplify mock typing — sendMessage has complex
// overloaded return types but we only care about the shape for testing.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mockedSendMessage = sendMessage as unknown as ReturnType<typeof vi.fn<any>>;

describe('KimaiTimer', () => {
  let timer: KimaiTimer;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();

    // Reset mocks to defaults
    mockedActiveTimesheet.watch.mockReturnValue(() => {});
    mockedActiveTimesheet.getValue.mockResolvedValue(null);
    mockedBaseUrl.getValue.mockResolvedValue('');
    mockedApiToken.getValue.mockResolvedValue('');
    mockedSendMessage.mockResolvedValue({ data: [] });

    timer = new KimaiTimer();
    document.body.appendChild(timer);
  });

  afterEach(() => {
    timer.remove();
    vi.useRealTimers();
  });

  // -------------------------------------------------------------------------
  // Time formatting (via _formatTime arrow field)
  // -------------------------------------------------------------------------

  /** Get the watch callback registered by the most recently created timer. */
  function getWatchCallback(): (entry: unknown) => void {
    const calls = mockedActiveTimesheet.watch.mock.calls;
    return calls[calls.length - 1]![0] as (entry: unknown) => void;
  }

  /** Simulate an active timesheet entry arriving via the storage watcher. */
  function simulateActiveEntry(begin: string, now: number, description = '') {
    vi.setSystemTime(now);
    getWatchCallback()({
      id: 1,
      begin,
      end: null,
      duration: null,
      description,
      project: 1,
      activity: 1,
      tags: [],
      user: 1,
      exported: false,
      billable: true,
    });
  }

  describe('time formatting', () => {
    it('should display 00:00:00 when idle', () => {
      const display = timer.shadowRoot!.querySelector('.timer-display')!;
      expect(display.textContent).toBe('00:00:00');
    });

    it('should display elapsed time when active', () => {
      const begin = '2025-03-13T10:00:00Z';
      const now = new Date('2025-03-13T10:01:01Z').getTime();

      simulateActiveEntry(begin, now, 'Test task');

      const display = timer.shadowRoot!.querySelector('.timer-display')!;
      expect(display.textContent).toBe('00:01:01');
    });

    it('should format hours correctly', () => {
      const begin = '2025-03-13T10:00:00Z';
      const now = new Date('2025-03-13T11:01:01Z').getTime();

      simulateActiveEntry(begin, now);

      const display = timer.shadowRoot!.querySelector('.timer-display')!;
      expect(display.textContent).toBe('01:01:01');
    });
  });

  // -------------------------------------------------------------------------
  // Render state
  // -------------------------------------------------------------------------

  describe('render state', () => {
    it('should show Start button when idle', () => {
      const button = timer.shadowRoot!.querySelector('button')!;
      expect(button.textContent).toBe('Start');
      expect(button.className).toBe('btn-start');
    });

    it('should show Stop button when active', () => {
      simulateActiveEntry('2025-03-13T10:00:00Z', new Date('2025-03-13T10:00:05Z').getTime());

      const button = timer.shadowRoot!.querySelector('button')!;
      expect(button.textContent).toBe('Stop');
      expect(button.className).toBe('btn-stop');
    });

    it('should apply active class to timer display when running', () => {
      simulateActiveEntry('2025-03-13T10:00:00Z', new Date('2025-03-13T10:00:05Z').getTime());

      const display = timer.shadowRoot!.querySelector('.timer-display')!;
      expect(display.className).toContain('active');
    });

    it('should apply idle class to timer display when stopped', () => {
      const display = timer.shadowRoot!.querySelector('.timer-display')!;
      expect(display.className).toContain('idle');
    });

    it('should show description when active entry has one', () => {
      simulateActiveEntry(
        '2025-03-13T10:00:00Z',
        new Date('2025-03-13T10:00:05Z').getTime(),
        'Working on issue #42',
      );

      const desc = timer.shadowRoot!.querySelector('.description')!;
      expect(desc.textContent).toBe('Working on issue #42');
      expect((desc as HTMLElement).style.display).not.toBe('none');
    });

    it('should hide description when no active entry', () => {
      const desc = timer.shadowRoot!.querySelector('.description')!;
      expect((desc as HTMLElement).style.display).toBe('none');
    });

    it('should reset to idle state when timer stops', () => {
      // Start
      simulateActiveEntry(
        '2025-03-13T10:00:00Z',
        new Date('2025-03-13T10:00:05Z').getTime(),
        'Test',
      );

      // Stop
      getWatchCallback()(null);

      const display = timer.shadowRoot!.querySelector('.timer-display')!;
      const button = timer.shadowRoot!.querySelector('button')!;

      expect(display.textContent).toBe('00:00:00');
      expect(display.className).toContain('idle');
      expect(button.textContent).toBe('Start');
    });
  });

  // -------------------------------------------------------------------------
  // Start validation
  // -------------------------------------------------------------------------

  describe('start validation', () => {
    it('should show error when starting without project and activity', async () => {
      const button = timer.shadowRoot!.querySelector('button')!;
      button.click();

      // Let async handler complete
      await vi.advanceTimersByTimeAsync(0);

      const error = timer.shadowRoot!.querySelector('.error')! as HTMLElement;
      expect(error.textContent).toBe('Select a project and activity first');
      expect(error.style.display).not.toBe('none');
    });

    it('should send StartTimer message when project and activity are set', async () => {
      mockedSendMessage.mockResolvedValue({ data: { id: 1, begin: '2025-03-13T10:00:00' } });

      timer.projectId = 5;
      timer.activityId = 10;
      timer.description = 'Test description';

      const button = timer.shadowRoot!.querySelector('button')!;
      button.click();

      await vi.advanceTimersByTimeAsync(0);

      expect(mockedSendMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'StartTimer',
          data: expect.objectContaining({
            project: 5,
            activity: 10,
            description: 'Test description',
          }),
        }),
      );
    });

    it('should disable button while loading', async () => {
      // Make sendMessage hang to keep loading state
      mockedSendMessage.mockReturnValue(new Promise(() => {}));

      timer.projectId = 5;
      timer.activityId = 10;

      const button = timer.shadowRoot!.querySelector('button')!;
      button.click();

      // Give the click handler's sync part time to execute
      await vi.advanceTimersByTimeAsync(0);

      expect(button.disabled).toBe(true);
    });

    it('should show error on API failure', async () => {
      mockedSendMessage.mockResolvedValue({ error: 'Server error' });

      timer.projectId = 5;
      timer.activityId = 10;

      const button = timer.shadowRoot!.querySelector('button')!;
      button.click();

      await vi.advanceTimersByTimeAsync(0);

      const error = timer.shadowRoot!.querySelector('.error')! as HTMLElement;
      expect(error.textContent).toBe('Server error');
    });
  });

  // -------------------------------------------------------------------------
  // Timer ticking
  // -------------------------------------------------------------------------

  describe('timer ticking', () => {
    it('should increment elapsed time every second', () => {
      const begin = '2025-03-13T10:00:00Z';
      simulateActiveEntry(begin, new Date(begin).getTime());

      const display = timer.shadowRoot!.querySelector('.timer-display')!;
      expect(display.textContent).toBe('00:00:00');

      // Advance 3 seconds (vi.advanceTimersByTime also advances Date.now)
      vi.advanceTimersByTime(3000);
      expect(display.textContent).toBe('00:00:03');

      // Advance to 1 minute total
      vi.advanceTimersByTime(57000);
      expect(display.textContent).toBe('00:01:00');
    });
  });

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  describe('lifecycle', () => {
    it('should watch activeTimesheet on construction', () => {
      expect(mockedActiveTimesheet.watch).toHaveBeenCalledTimes(1);
    });

    it('should check configuration before refreshing', async () => {
      // Storage returns null → should not call GetActiveTimesheets
      await vi.advanceTimersByTimeAsync(0);

      const calls = mockedSendMessage.mock.calls.filter(
        (c) => (c[0] as { type: string }).type === 'GetActiveTimesheets',
      );
      expect(calls).toHaveLength(0);
    });

    it('should refresh active timesheets when configured', async () => {
      // Need a fresh timer with configured storage
      timer.remove();
      vi.restoreAllMocks();

      mockedActiveTimesheet.watch.mockReturnValue(() => {});
      mockedBaseUrl.getValue.mockResolvedValue('https://kimai.example.com');
      mockedApiToken.getValue.mockResolvedValue('test-token');
      mockedSendMessage.mockResolvedValue({ data: [] });

      timer = new KimaiTimer();
      document.body.appendChild(timer);

      await vi.advanceTimersByTimeAsync(0);

      const calls = mockedSendMessage.mock.calls.filter(
        (c) => (c[0] as { type: string }).type === 'GetActiveTimesheets',
      );
      expect(calls).toHaveLength(1);
    });
  });
});
