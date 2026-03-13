/**
 * Unit tests for the KimaiTagInput web component.
 *
 * Tests tag management, keyboard interactions, and API integration.
 */

// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock dependencies before importing the component
vi.mock('~/lib/messages', () => ({
  sendMessage: vi.fn().mockResolvedValue({ data: [] }),
}));

import { KimaiTagInput } from '~/components/kimai-tag-input';
import { sendMessage } from '~/lib/messages';

// Use type assertion to simplify mock typing — sendMessage has complex
// overloaded return types but we only care about the shape for testing.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mockedSendMessage = sendMessage as unknown as ReturnType<typeof vi.fn<any>>;

describe('KimaiTagInput', () => {
  let tagInput: KimaiTagInput;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mockedSendMessage.mockResolvedValue({ data: [] });

    tagInput = new KimaiTagInput();
    document.body.appendChild(tagInput);
  });

  afterEach(() => {
    tagInput.remove();
    vi.useRealTimers();
  });

  // -------------------------------------------------------------------------
  // value getter/setter
  // -------------------------------------------------------------------------

  describe('value property', () => {
    it('should return empty array by default', () => {
      expect(tagInput.value).toEqual([]);
    });

    it('should set tags programmatically', () => {
      tagInput.value = ['bug', 'feature'];
      expect(tagInput.value).toEqual(['bug', 'feature']);
    });

    it('should return a copy of the internal tags array', () => {
      tagInput.value = ['bug'];
      const tags = tagInput.value;
      tags.push('feature');
      // Internal state should not be affected
      expect(tagInput.value).toEqual(['bug']);
    });

    it('should render tag chips when value is set', () => {
      tagInput.value = ['bug', 'feature', 'urgent'];
      const chips = tagInput.shadowRoot!.querySelectorAll('.tag');
      expect(chips).toHaveLength(3);
      expect(chips[0]!.textContent).toContain('bug');
      expect(chips[1]!.textContent).toContain('feature');
      expect(chips[2]!.textContent).toContain('urgent');
    });

    it('should not dispatch tags-changed when value is set programmatically', () => {
      const handler = vi.fn();
      tagInput.addEventListener('tags-changed', handler);

      tagInput.value = ['bug'];

      expect(handler).not.toHaveBeenCalled();
    });

    it('should replace all existing tags on set', () => {
      tagInput.value = ['old1', 'old2'];
      tagInput.value = ['new1'];
      expect(tagInput.value).toEqual(['new1']);

      const chips = tagInput.shadowRoot!.querySelectorAll('.tag');
      expect(chips).toHaveLength(1);
    });
  });

  // -------------------------------------------------------------------------
  // Tag addition via keyboard
  // -------------------------------------------------------------------------

  describe('tag addition', () => {
    it('should add a tag when Enter is pressed with an existing suggestion', async () => {
      // Setup: type a term, get suggestions, then press Enter
      const input = tagInput.shadowRoot!.querySelector('input')!;

      // First fetch suggestions for "bug"
      mockedSendMessage.mockResolvedValue({
        data: [{ name: 'bug' }, { name: 'bugfix' }],
      });

      input.value = 'bug';
      input.dispatchEvent(new Event('input'));

      // Advance past debounce
      await vi.advanceTimersByTimeAsync(300);

      // Now press Enter — "bug" matches a suggestion
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

      expect(tagInput.value).toContain('bug');
    });

    it('should create tag via API when not in suggestions', async () => {
      const input = tagInput.shadowRoot!.querySelector('input')!;

      // No suggestions loaded
      input.value = 'new-tag';
      // Set internal state by triggering input event
      input.dispatchEvent(new Event('input'));

      // Press Enter — not in suggestions, should create via API
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

      await vi.advanceTimersByTimeAsync(0);

      expect(mockedSendMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'CreateTag',
          data: { name: 'new-tag', visible: true },
        }),
      );
    });

    it('should prevent duplicate tags', async () => {
      tagInput.value = ['bug'];

      // Simulate adding "bug" again
      mockedSendMessage.mockResolvedValue({
        data: [{ name: 'bug' }],
      });

      const input = tagInput.shadowRoot!.querySelector('input')!;
      input.value = 'bug';
      input.dispatchEvent(new Event('input'));
      await vi.advanceTimersByTimeAsync(300);

      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

      // Should still have only one "bug" tag
      expect(tagInput.value).toEqual(['bug']);
    });

    it('should dispatch tags-changed event when tag is added', async () => {
      const handler = vi.fn();
      tagInput.addEventListener('tags-changed', handler);

      mockedSendMessage.mockResolvedValue({
        data: [{ name: 'bug' }],
      });

      const input = tagInput.shadowRoot!.querySelector('input')!;
      input.value = 'bug';
      input.dispatchEvent(new Event('input'));
      await vi.advanceTimersByTimeAsync(300);

      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

      expect(handler).toHaveBeenCalledTimes(1);
      const event = handler.mock.calls[0]![0] as CustomEvent<string[]>;
      expect(event.detail).toEqual(['bug']);
    });

    it('should clear input after adding a tag', async () => {
      mockedSendMessage.mockResolvedValue({
        data: [{ name: 'bug' }],
      });

      const input = tagInput.shadowRoot!.querySelector('input')!;
      input.value = 'bug';
      input.dispatchEvent(new Event('input'));
      await vi.advanceTimersByTimeAsync(300);

      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

      expect(input.value).toBe('');
    });
  });

  // -------------------------------------------------------------------------
  // Tag removal
  // -------------------------------------------------------------------------

  describe('tag removal', () => {
    it('should remove last tag on Backspace when input is empty', () => {
      tagInput.value = ['bug', 'feature'];

      const input = tagInput.shadowRoot!.querySelector('input')!;
      input.value = '';

      const handler = vi.fn();
      tagInput.addEventListener('tags-changed', handler);

      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace' }));

      expect(tagInput.value).toEqual(['bug']);
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('should not remove tags on Backspace when input has text', () => {
      tagInput.value = ['bug', 'feature'];

      const input = tagInput.shadowRoot!.querySelector('input')!;
      input.value = 'te';

      // Need to update internal _inputValue via input event
      input.dispatchEvent(new Event('input'));

      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace' }));

      expect(tagInput.value).toEqual(['bug', 'feature']);
    });

    it('should remove tag by clicking the x button', () => {
      tagInput.value = ['bug', 'feature', 'urgent'];

      const handler = vi.fn();
      tagInput.addEventListener('tags-changed', handler);

      // Click the remove button on the second tag
      const removeButtons = tagInput.shadowRoot!.querySelectorAll('.tag-remove');
      expect(removeButtons).toHaveLength(3);
      (removeButtons[1] as HTMLElement).click();

      expect(tagInput.value).toEqual(['bug', 'urgent']);
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('should do nothing on Backspace when no tags exist', () => {
      const input = tagInput.shadowRoot!.querySelector('input')!;
      input.value = '';

      // Should not throw
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace' }));

      expect(tagInput.value).toEqual([]);
    });
  });

  // -------------------------------------------------------------------------
  // Suggestions
  // -------------------------------------------------------------------------

  describe('suggestions', () => {
    it('should fetch suggestions after debounce period', async () => {
      const input = tagInput.shadowRoot!.querySelector('input')!;
      input.value = 'bug';
      input.dispatchEvent(new Event('input'));

      // Before debounce — no FindTags call yet
      const callsBefore = mockedSendMessage.mock.calls.filter(
        (c: unknown[]) => (c[0] as { type: string }).type === 'FindTags',
      );
      expect(callsBefore).toHaveLength(0);

      // After debounce
      await vi.advanceTimersByTimeAsync(300);

      const callsAfter = mockedSendMessage.mock.calls.filter(
        (c: unknown[]) => (c[0] as { type: string }).type === 'FindTags',
      );
      expect(callsAfter).toHaveLength(1);
      expect((callsAfter[0]![0] as { name: string }).name).toBe('bug');
    });

    it('should filter out already-selected tags from suggestions', async () => {
      tagInput.value = ['bug'];

      mockedSendMessage.mockResolvedValue({
        data: [{ name: 'bug' }, { name: 'bugfix' }],
      });

      const input = tagInput.shadowRoot!.querySelector('input')!;
      input.value = 'bug';
      input.dispatchEvent(new Event('input'));
      await vi.advanceTimersByTimeAsync(300);

      // Suggestions dropdown should only show "bugfix" (not "bug")
      const suggestions = tagInput.shadowRoot!.querySelectorAll('.suggestion');
      expect(suggestions).toHaveLength(1);
      expect(suggestions[0]!.textContent).toBe('bugfix');
    });

    it('should hide suggestions on Escape', async () => {
      mockedSendMessage.mockResolvedValue({
        data: [{ name: 'bug' }],
      });

      const input = tagInput.shadowRoot!.querySelector('input')!;
      input.value = 'bug';
      input.dispatchEvent(new Event('input'));
      await vi.advanceTimersByTimeAsync(300);

      // Suggestions should be visible
      const suggestionsEl = tagInput.shadowRoot!.querySelector('.suggestions')! as HTMLElement;
      expect(suggestionsEl.style.display).not.toBe('none');

      // Press Escape
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

      expect(suggestionsEl.style.display).toBe('none');
    });

    it('should add tag when clicking a suggestion', async () => {
      mockedSendMessage.mockResolvedValue({
        data: [{ name: 'bug' }, { name: 'bugfix' }],
      });

      const input = tagInput.shadowRoot!.querySelector('input')!;
      input.value = 'bug';
      input.dispatchEvent(new Event('input'));
      await vi.advanceTimersByTimeAsync(300);

      // Click the first suggestion
      const suggestions = tagInput.shadowRoot!.querySelectorAll('.suggestion');
      (suggestions[0] as HTMLElement).dispatchEvent(new Event('mousedown'));

      expect(tagInput.value).toContain('bug');
    });
  });

  // -------------------------------------------------------------------------
  // Resilient tag creation
  // -------------------------------------------------------------------------

  describe('resilient tag creation', () => {
    it('should add tag locally even when API creation fails', async () => {
      mockedSendMessage.mockResolvedValue({ error: 'Validation failed' });

      const input = tagInput.shadowRoot!.querySelector('input')!;
      input.value = 'new-tag';
      input.dispatchEvent(new Event('input'));

      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

      await vi.advanceTimersByTimeAsync(0);

      expect(tagInput.value).toContain('new-tag');
    });

    it('should disable input while creating tag', async () => {
      // Make sendMessage hang to keep loading state
      let resolveMessage: (() => void) | null = null;
      mockedSendMessage.mockReturnValue(
        new Promise<{ data: { name: string } }>((resolve) => {
          resolveMessage = () => resolve({ data: { name: 'new-tag' } });
        }),
      );

      const input = tagInput.shadowRoot!.querySelector('input')!;
      input.value = 'new-tag';
      input.dispatchEvent(new Event('input'));

      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

      await vi.advanceTimersByTimeAsync(0);

      expect(input.disabled).toBe(true);
      expect(input.placeholder).toBe('Creating tag...');

      // Resolve the pending message
      resolveMessage!();
      await vi.advanceTimersByTimeAsync(0);

      expect(input.disabled).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  describe('rendering', () => {
    it('should show placeholder when no tags exist', () => {
      const input = tagInput.shadowRoot!.querySelector('input')!;
      expect(input.placeholder).toBe('Add tags...');
    });

    it('should hide placeholder when tags exist', () => {
      tagInput.value = ['bug'];
      const input = tagInput.shadowRoot!.querySelector('input')!;
      expect(input.placeholder).toBe('');
    });

    it('should include remove button in each tag chip', () => {
      tagInput.value = ['bug', 'feature'];
      const removeButtons = tagInput.shadowRoot!.querySelectorAll('.tag-remove');
      expect(removeButtons).toHaveLength(2);
      // Remove buttons should display the × character
      expect(removeButtons[0]!.textContent).toBe('\u00D7');
    });
  });
});
