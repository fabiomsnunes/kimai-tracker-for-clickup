/**
 * Tag autocomplete input component.
 *
 * Provides a text input with autocomplete suggestions from Kimai's tag list.
 * Dispatches 'tags-changed' event when the selected tags change.
 */

import { LitElement, html, css } from 'lit';
import { state, query } from 'lit/decorators.js';

import { safeCustomElement } from '~/lib/safe-custom-element';
import { sendMessage } from '~/lib/messages';

@safeCustomElement('kimai-tag-input')
export class KimaiTagInput extends LitElement {
  static styles = css`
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

  @state() private _tags: string[] = [];
  @state() private _suggestions: string[] = [];
  @state() private _showSuggestions = false;
  @state() private _inputValue = '';

  @query('input') private _input!: HTMLInputElement;

  private _debounceTimer: ReturnType<typeof setTimeout> | null = null;

  private async _fetchSuggestions(term: string) {
    if (!term) {
      this._suggestions = [];
      this._showSuggestions = false;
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
  }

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
      this._addTag(this._inputValue.trim());
    } else if (e.key === 'Backspace' && !this._inputValue && this._tags.length > 0) {
      this._removeTag(this._tags.length - 1);
    } else if (e.key === 'Escape') {
      this._showSuggestions = false;
    }
  }

  private _addTag(tag: string) {
    if (!this._tags.includes(tag)) {
      this._tags = [...this._tags, tag];
      this._dispatchChange();
    }

    this._inputValue = '';
    this._suggestions = [];
    this._showSuggestions = false;

    // Reset input value in DOM
    if (this._input) {
      this._input.value = '';
    }
  }

  private _removeTag(index: number) {
    this._tags = this._tags.filter((_, i) => i !== index);
    this._dispatchChange();
  }

  private _selectSuggestion(tag: string) {
    this._addTag(tag);
    this._input?.focus();
  }

  private _onContainerClick() {
    this._input?.focus();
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

  render() {
    return html`
      <div class="tags-container" @click=${this._onContainerClick}>
        ${this._tags.map(
          (tag, i) => html`
            <span class="tag">
              ${tag}
              <span class="tag-remove" @click=${() => this._removeTag(i)}>&times;</span>
            </span>
          `,
        )}
        <input
          type="text"
          placeholder=${this._tags.length === 0 ? 'Add tags...' : ''}
          .value=${this._inputValue}
          @input=${this._onInput}
          @keydown=${this._onKeyDown}
          @blur=${() => setTimeout(() => (this._showSuggestions = false), 200)}
        />
      </div>

      ${this._showSuggestions
        ? html`
            <div class="suggestions">
              ${this._suggestions.map(
                (s) => html`
                  <div class="suggestion" @mousedown=${() => this._selectSuggestion(s)}>${s}</div>
                `,
              )}
            </div>
          `
        : null}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'kimai-tag-input': KimaiTagInput;
  }
}
