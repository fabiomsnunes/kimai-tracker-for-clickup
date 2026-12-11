/**
 * Shared look, after Clockify's extension: light grey page, white cards with a
 * thin border, blue for start and done, red for a running timer.
 */

export const THEME = `
  :host, .kt {
    --kt-bg: #f2f6f8;
    --kt-card: #fff;
    --kt-line: #c6d2d9;
    --kt-line-soft: #e4eaee;
    --kt-text: #333;
    --kt-muted: #999;
    --kt-blue: #03a9f4;
    --kt-blue-dark: #0288d1;
    --kt-red: #f44336;
    font: 14px/1.4 Roboto, system-ui, -apple-system, 'Segoe UI', sans-serif;
    color: var(--kt-text);
  }
  :where(.kt, :host) * { box-sizing: border-box; }
  /* Zero specificity, so each component's own colour wins. */
  :where(.kt, :host) :where(button, input, textarea) { font: inherit; color: inherit; }
  .kt-input {
    width: 100%; min-width: 0; padding: 9px 12px; border: 1px solid var(--kt-line); border-radius: 2px;
    background: var(--kt-card); outline: none;
  }
  .kt-input:focus { border-color: var(--kt-blue); }
  .kt-input::placeholder { color: var(--kt-muted); }
  .kt-btn {
    padding: 9px 18px; border: 0; border-radius: 2px; background: var(--kt-blue); color: #fff;
    font-weight: 500; letter-spacing: .02em; text-transform: uppercase; cursor: pointer; white-space: nowrap;
  }
  .kt-btn:hover { background: var(--kt-blue-dark); }
  .kt-btn:disabled { opacity: .5; cursor: default; }
  .kt-link { border: 0; background: none; padding: 6px 4px; color: var(--kt-blue); cursor: pointer; }
  .kt-link.danger { color: var(--kt-red); }
  .kt-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 6px; vertical-align: 1px; flex: none; }

  /* Pickers: a field-like button that opens a searchable list under it. */
  .kt-picker { position: relative; min-width: 0; }
  .kt-field {
    display: flex; align-items: center; gap: 6px; width: 100%; min-height: 40px; padding: 8px 12px;
    border: 1px solid var(--kt-line); border-radius: 2px; background: var(--kt-card); cursor: pointer; text-align: left;
  }
  .kt-field:hover { border-color: #a9b8c1; }
  .kt-field .kt-value { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .kt-field .kt-placeholder { color: var(--kt-muted); }
  .kt-field .kt-caret { color: var(--kt-muted); font-size: 10px; }
  .kt-menu {
    position: absolute; z-index: 20; top: calc(100% + 2px); left: 0; min-width: 100%; width: max(100%, 330px); max-height: 300px; display: flex;
    flex-direction: column; background: var(--kt-card); border: 1px solid var(--kt-line); border-radius: 2px;
    box-shadow: 0 4px 14px rgba(0, 0, 0, .12);
  }
  .kt-right .kt-menu { left: auto; right: 0; }
  .kt-menu .kt-search { margin: 8px; width: auto; padding: 7px 10px; }
  .kt-menu .kt-options { overflow-y: auto; padding-bottom: 6px; }
  .kt-group { padding: 8px 12px 4px; color: var(--kt-muted); font-size: 11px; font-weight: 500; text-transform: uppercase; letter-spacing: .04em; }
  .kt-option {
    display: flex; align-items: center; gap: 6px; width: 100%; padding: 7px 12px; border: 0; background: none;
    text-align: left; cursor: pointer;
  }
  .kt-option:hover, .kt-option.kt-active { background: #eaf6fd; }
  .kt-option .kt-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .kt-option.kt-task { padding-left: 32px; color: #555; }
  .kt-option .kt-count { color: var(--kt-muted); font-size: 12px; }
  .kt-option .kt-check { width: 16px; color: var(--kt-blue); font-weight: 700; }
  .kt-empty { padding: 10px 12px; color: var(--kt-muted); }
`;

export const esc = (value: unknown): string =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

/** Kimai's project colour, or a neutral one. */
export const colorOf = (color: string | null | undefined): string => color || '#9e9e9e';

const svg = (path: string) =>
  `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;

export const ICONS = {
  external: svg(
    '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>',
  ),
  settings: svg(
    '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  ),
  play: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.9l10.4-6.5a1 1 0 0 0 0-1.8L9.5 4.6A1 1 0 0 0 8 5.5z"/></svg>',
};
