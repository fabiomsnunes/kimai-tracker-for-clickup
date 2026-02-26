/**
 * Tag autocomplete input component.
 *
 * Provides a text input with autocomplete suggestions from Kimai's tag list.
 * Dispatches 'tags-changed' event when the selected tags change.
 *
 * Vanilla HTMLElement web component (no Lit dependency).
 */

import { sendMessage } from '~/lib/messages';

const STYLES = `
  :host {
    display: block;
    font-family:
      'Segoe UI',
      system-ui,
      -apple-system,
      sans-serif;
    font-size: 13px;
    position: relative;
  }

  .tags-container {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 4px;
    border: 1px solid #cbd5e1;
    border-radius: 4px;
    background: white;
    min-height: 32px;
    align-items: center;
    cursor: text;
  }

  .tags-container:focus-within {
    border-color: #3b82f6;
    box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.2);
  }

  .tag {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 8px;
    background: #e2e8f0;
    border-radius: 12px;
    color: #334155;
    font-size: 12px;
  }

  .tag-remove {
    cursor: pointer;
    color: #94a3b8;
    font-size: 14px;
    line-height: 1;
  }

  .tag-remove:hover {
    color: #ef4444;
  }

  input {
    border: none;
    outline: none;
    flex: 1;
    min-width: 80px;
    padding: 4px;
    font-size: 13px;
  }

  .suggestions {
    position: absolute;
    top: 100%;
    left: 0;
    right: 0;
    background: white;
    border: 1px solid #cbd5e1;
    border-radius: 4px;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
    max-height: 150px;
    overflow-y: auto;
    z-index: 10;
    margin-top: 2px;
  }

  .suggestion {
    padding: 6px 10px;
    cursor: pointer;
  }

  .suggestion:hover {
    background: #f1f5f9;
  }
`;

export class KimaiTagInput extends HTMLElement {
  /* ── Public API ── */

  /**
   * Set the current tag list programmatically (e.g. to pre-populate from storage).
   * Replaces all existing tags and re-renders.
   */
  set value(tags: string[]) {
    this._tags = [...tags];
    this._renderTags();
    // Do not dispatch tags-changed here — this is an external set, not user input.
  }

  /** Get the current tag list. */
  get value(): string[] {
    return [...this._tags];
  }

  /* ── Internal state ── */
  private _tags: string[] = [];
  private _suggestions: string[] = [];
  private _showSuggestions = false;
  private _inputValue = '';

  private _debounceTimer: ReturnType<typeof setTimeout> | null = null;

  /* ── Shadow DOM element refs ── */
  private _container!: HTMLDivElement;
  private _input!: HTMLInputElement;
  private _suggestionsEl!: HTMLDivElement;

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: 'open' });

    // Styles
    const style = document.createElement('style');
    style.textContent = STYLES;
    shadow.appendChild(style);

    // Tags container
    this._container = document.createElement('div');
    this._container.className = 'tags-container';
    this._container.addEventListener('click', () => this._onContainerClick());

    // Input
    this._input = document.createElement('input');
    this._input.type = 'text';
    this._input.placeholder = 'Add tags...';
    this._input.addEventListener('input', (e) => this._onInput(e));
    this._input.addEventListener('keydown', (e) => this._onKeyDown(e));
    this._input.addEventListener('blur', () => {
      setTimeout(() => {
        this._showSuggestions = false;
        this._renderSuggestions();
      }, 200);
    });

    this._container.appendChild(this._input);
    shadow.appendChild(this._container);

    // Suggestions dropdown
    this._suggestionsEl = document.createElement('div');
    this._suggestionsEl.className = 'suggestions';
    this._suggestionsEl.style.display = 'none';
    shadow.appendChild(this._suggestionsEl);
  }

  /* ── Data fetching ── */

  private async _fetchSuggestions(term: string) {
    if (!term) {
      this._suggestions = [];
      this._showSuggestions = false;
      this._renderSuggestions();
      return;
    }

    const result = await sendMessage({ type: 'FindTags', name: term });

    if (result.data) {
      // API returns Tag objects — extract names and filter out already selected tags
      this._suggestions = result.data
        .map((t) => t.name)
        .filter((name) => !this._tags.includes(name));
      this._showSuggestions = this._suggestions.length > 0;
    }

    this._renderSuggestions();
  }

  /* ── Event handlers ── */

  private _onInput(e: Event) {
    const input = e.target as HTMLInputElement;
    this._inputValue = input.value;

    if (this._debounceTimer) {
      clearTimeout(this._debounceTimer);
    }

    this._debounceTimer = setTimeout(() => {
      this._fetchSuggestions(this._inputValue);
    }, 300);
  }

  private _onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Enter' && this._inputValue.trim()) {
      e.preventDefault();
      const tagName = this._inputValue.trim();
      const isExisting = this._suggestions.includes(tagName);
      if (isExisting) {
        this._addTag(tagName);
      } else {
        void this._createAndAddTag(tagName);
      }
    } else if (e.key === 'Backspace' && !this._inputValue && this._tags.length > 0) {
      this._removeTag(this._tags.length - 1);
    } else if (e.key === 'Escape') {
      this._showSuggestions = false;
      this._renderSuggestions();
    }
  }

  private _onContainerClick() {
    this._input.focus();
  }

  /* ── Tag management ── */

  private _addTag(tag: string) {
    if (!this._tags.includes(tag)) {
      this._tags = [...this._tags, tag];
      this._dispatchChange();
    }

    this._inputValue = '';
    this._suggestions = [];
    this._showSuggestions = false;

    // Reset input value in DOM
    this._input.value = '';

    this._renderTags();
    this._renderSuggestions();
  }

  /**
   * Creates a new tag in Kimai via the API, then adds it locally.
   * If the tag already exists (API returns an error), it is still
   * added locally since the name is valid.
   */
  private async _createAndAddTag(tagName: string) {
    // Disable input while creating
    this._input.disabled = true;
    this._input.placeholder = 'Creating tag...';

    try {
      const result = await sendMessage({
        type: 'CreateTag',
        data: { name: tagName, visible: true },
      });
      if (result.error) {
        // Log the error but still add the tag locally — it may already exist
        // or Kimai will create it implicitly when the timesheet is submitted.
        console.warn('[kimai-bp:tag-input] Failed to create tag, adding locally:', result.error);
      }
    } catch (err: unknown) {
      console.warn(
        '[kimai-bp:tag-input] Error creating tag:',
        err instanceof Error ? err.message : err,
      );
    }

    // Re-enable input
    this._input.disabled = false;
    this._input.placeholder = this._tags.length === 0 ? 'Add tags...' : '';

    // Add the tag locally regardless of API result
    this._addTag(tagName);
    this._input.focus();
  }

  private _removeTag(index: number) {
    this._tags = this._tags.filter((_, i) => i !== index);
    this._dispatchChange();
    this._renderTags();
  }

  private _selectSuggestion(tag: string) {
    this._addTag(tag);
    this._input.focus();
  }

  private _dispatchChange() {
    this.dispatchEvent(
      new CustomEvent<string[]>('tags-changed', {
        detail: [...this._tags],
        bubbles: true,
        composed: true,
      }),
    );
  }

  /* ── Render (partial DOM updates) ── */

  private _renderTags() {
    // Remove all tag chips (everything before the input)
    const children = Array.from(this._container.children);
    for (const child of children) {
      if (child !== this._input) {
        this._container.removeChild(child);
      }
    }

    // Re-create tag chips before the input
    for (let i = 0; i < this._tags.length; i++) {
      const tag = this._tags[i] ?? '';

      const tagSpan = document.createElement('span');
      tagSpan.className = 'tag';
      tagSpan.textContent = tag;

      const removeSpan = document.createElement('span');
      removeSpan.className = 'tag-remove';
      removeSpan.textContent = '\u00D7'; // &times;
      const tagIndex = i;
      removeSpan.addEventListener('click', (e) => {
        e.stopPropagation();
        this._removeTag(tagIndex);
      });

      tagSpan.appendChild(removeSpan);
      this._container.insertBefore(tagSpan, this._input);
    }

    // Update placeholder
    this._input.placeholder = this._tags.length === 0 ? 'Add tags...' : '';
  }

  private _renderSuggestions() {
    if (!this._showSuggestions || this._suggestions.length === 0) {
      this._suggestionsEl.style.display = 'none';
      this._suggestionsEl.textContent = '';
      return;
    }

    this._suggestionsEl.textContent = '';

    for (const suggestion of this._suggestions) {
      const div = document.createElement('div');
      div.className = 'suggestion';
      div.textContent = suggestion;
      div.addEventListener('mousedown', () => this._selectSuggestion(suggestion));
      this._suggestionsEl.appendChild(div);
    }

    this._suggestionsEl.style.display = '';
  }
}

if (
  typeof customElements !== 'undefined' &&
  customElements !== null &&
  !customElements.get('kimai-tag-input')
) {
  customElements.define('kimai-tag-input', KimaiTagInput);
}

declare global {
  interface HTMLElementTagNameMap {
    'kimai-tag-input': KimaiTagInput;
  }
}
