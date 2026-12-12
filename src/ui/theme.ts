/**
 * Shared look: the green of the extension's icon, rounded cards, and the
 * browser's light or dark theme (prefers-color-scheme), switching on its own.
 */

export const THEME = `
  :host, .kt {
    color-scheme: light dark;
    --kt-bg: #f4f5f2;
    --kt-card: #ffffff;
    --kt-raised: #ffffff;
    --kt-line: #dfe2dc;
    --kt-line-soft: #eceee9;
    --kt-hover: #f0f2ee;
    --kt-text: #1c211d;
    --kt-soft: #4a524c;
    --kt-muted: #848c86;
    --kt-accent: #16a34a;
    --kt-accent-strong: #15803d;
    --kt-accent-soft: #e8f6ec;
    --kt-on-accent: #ffffff;
    --kt-stop: #dc2626;
    --kt-stop-soft: #fdecec;
    --kt-shadow: 0 10px 30px rgba(20, 30, 22, .14);
    --kt-radius: 10px;
    font: 13.5px/1.45 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    color: var(--kt-text);
  }
  @media (prefers-color-scheme: dark) {
    :host, .kt {
      --kt-bg: #121513;
      --kt-card: #1b1f1c;
      --kt-raised: #232824;
      --kt-line: #2e342f;
      --kt-line-soft: #262b27;
      --kt-hover: #252a26;
      --kt-text: #e8ece9;
      --kt-soft: #b7bfb9;
      --kt-muted: #7f8982;
      --kt-accent: #22c55e;
      --kt-accent-strong: #4ade80;
      --kt-accent-soft: #163222;
      --kt-on-accent: #07130b;
      --kt-stop: #ef4444;
      --kt-stop-soft: #3a1d1d;
      --kt-shadow: 0 10px 30px rgba(0, 0, 0, .5);
    }
  }
  :where(.kt, :host) * { box-sizing: border-box; }
  /* The icon's K is dark: give it a light face on a dark page. */
  @media (prefers-color-scheme: dark) { .kt-logo { background: #f4f5f2; border-radius: 50%; } }
  /* Zero specificity, so each component's own colour wins. */
  :where(.kt, :host) :where(button, input, textarea) { font: inherit; color: inherit; }
  .kt-input {
    width: 100%; min-width: 0; padding: 9px 12px; border: 1px solid var(--kt-line); border-radius: 8px;
    background: var(--kt-card); outline: none; transition: border-color .12s, box-shadow .12s;
  }
  .kt-input:focus { border-color: var(--kt-accent); box-shadow: 0 0 0 3px var(--kt-accent-soft); }
  .kt-input::placeholder { color: var(--kt-muted); }
  .kt-btn {
    padding: 8px 16px; border: 0; border-radius: 8px; background: var(--kt-accent); color: var(--kt-on-accent);
    font-weight: 600; cursor: pointer; white-space: nowrap;
  }
  .kt-btn:hover { background: var(--kt-accent-strong); }
  .kt-btn:disabled { opacity: .5; cursor: default; }
  .kt-link { border: 0; border-radius: 6px; background: none; padding: 6px 8px; color: var(--kt-soft); cursor: pointer; }
  .kt-link:hover { background: var(--kt-hover); color: var(--kt-text); }
  .kt-link.danger { color: var(--kt-stop); }
  .kt-link.danger:hover { background: var(--kt-stop-soft); }
  .kt-dot { display: inline-block; width: 8px; height: 8px; border-radius: 3px; margin-right: 6px; vertical-align: 0; flex: none; }
  :where(.kt, :host) :focus-visible { outline: 2px solid var(--kt-accent); outline-offset: 2px; }

  /* Pickers: a field-like button that opens a searchable list under it. */
  .kt-picker { position: relative; min-width: 0; }
  .kt-field {
    display: flex; align-items: center; gap: 6px; width: 100%; min-height: 38px; padding: 7px 12px;
    border: 1px solid var(--kt-line); border-radius: 8px; background: var(--kt-card); cursor: pointer; text-align: left;
  }
  .kt-field:hover { border-color: var(--kt-muted); }
  .kt-field .kt-value { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .kt-field .kt-placeholder { color: var(--kt-muted); }
  .kt-field .kt-caret { display: grid; color: var(--kt-muted); }
  .kt-menu {
    position: absolute; z-index: 20; top: calc(100% + 4px); left: 0; min-width: 100%; width: max(100%, 330px); max-height: 300px; display: flex;
    flex-direction: column; background: var(--kt-raised); border: 1px solid var(--kt-line); border-radius: var(--kt-radius);
    box-shadow: var(--kt-shadow); overflow: hidden;
  }
  .kt-right .kt-menu { left: auto; right: 0; }
  .kt-menu .kt-search { margin: 8px; width: auto; padding: 7px 10px; }
  .kt-menu .kt-options { overflow-y: auto; padding-bottom: 6px; }
  .kt-group { padding: 8px 12px 4px; color: var(--kt-muted); font-size: 11px; font-weight: 600; letter-spacing: .03em; }
  .kt-option {
    display: flex; align-items: center; gap: 6px; width: 100%; padding: 7px 12px; border: 0; background: none;
    text-align: left; cursor: pointer;
  }
  .kt-option:hover, .kt-option.kt-active { background: var(--kt-accent-soft); }
  .kt-option .kt-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .kt-option.kt-task { padding-left: 32px; color: var(--kt-soft); }
  .kt-option .kt-count { color: var(--kt-muted); font-size: 12px; }
  .kt-option .kt-check { width: 16px; color: var(--kt-accent); font-weight: 700; }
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
  back: svg('<path d="M15 18l-6-6 6-6"/>'),
  trash: svg(
    '<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M9 7V4h6v3"/>',
  ),
  stop: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2.5"/></svg>',
  play: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.9l10.4-6.5a1 1 0 0 0 0-1.8L9.5 4.6A1 1 0 0 0 8 5.5z"/></svg>',
};
