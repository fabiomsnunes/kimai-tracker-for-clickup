/**
 * URL pattern matching logic.
 *
 * Given a page URL, generates candidate patterns by progressively removing
 * path segments from the end. Looks up stored settings by trying each
 * candidate from most specific to least specific (domain root).
 *
 * Example for URL: https://gitlab.com/group/project/-/issues/42
 *
 * Candidates generated (most specific first):
 *   1. https://gitlab.com/group/project/-/issues   (last segment removed)
 *   2. https://gitlab.com/group/project/-
 *   3. https://gitlab.com/group/project
 *   4. https://gitlab.com/group
 *   5. https://gitlab.com                          (domain root)
 *
 * The first candidate that has stored settings wins.
 */

import type { UrlPatternEntry, TrackingSettings } from './types';

// ---------------------------------------------------------------------------
// Pattern generation
// ---------------------------------------------------------------------------

/**
 * Generate candidate URL patterns for a given page URL.
 *
 * Starts by removing the last path segment (the item-specific part),
 * then progressively removes segments until only the origin remains.
 *
 * Returns patterns from most specific to least specific.
 */
export function generatePatterns(pageUrl: string): string[] {
  let url: URL;
  try {
    url = new URL(pageUrl);
  } catch {
    return [];
  }

  const origin = url.origin;
  const pathname = url.pathname.replace(/\/+$/, ''); // strip trailing slashes

  if (!pathname || pathname === '/') {
    return [origin];
  }

  const segments = pathname.split('/').filter(Boolean);
  const patterns: string[] = [];

  // Start from one segment removed (the item-specific part)
  // and go up to the origin
  for (let i = segments.length - 1; i >= 0; i--) {
    const path = '/' + segments.slice(0, i).join('/');
    patterns.push(origin + (path === '/' ? '' : path));
  }

  // Add origin as the least specific pattern
  if (patterns.length === 0 || patterns[patterns.length - 1] !== origin) {
    patterns.push(origin);
  }

  return patterns;
}

/**
 * Compute the "save pattern" for a URL — the pattern to store settings under
 * when the user confirms tracking settings.
 *
 * This is the most specific pattern: the URL with its last path segment removed.
 * For example, `https://gitlab.com/group/project/-/issues/42` becomes
 * `https://gitlab.com/group/project/-/issues`.
 */
export function getSavePattern(pageUrl: string): string {
  const patterns = generatePatterns(pageUrl);
  // First pattern is the most specific (last segment removed)
  return patterns[0] ?? pageUrl;
}

// ---------------------------------------------------------------------------
// Pattern lookup
// ---------------------------------------------------------------------------

/**
 * Find the best matching stored settings for a given page URL.
 *
 * Walks up the URL path hierarchy from most specific to least specific.
 * Returns the first match found, or null if no stored settings exist.
 */
export function findMatchingPattern(
  pageUrl: string,
  storedPatterns: UrlPatternEntry[],
): UrlPatternEntry | null {
  const candidates = generatePatterns(pageUrl);
  const patternMap = new Map(storedPatterns.map((entry) => [entry.pattern, entry]));

  for (const candidate of candidates) {
    const match = patternMap.get(candidate);
    if (match) {
      return match;
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Pattern save / update
// ---------------------------------------------------------------------------

/**
 * Save or update tracking settings for a URL pattern.
 *
 * If an entry for this pattern already exists, it is replaced.
 * Returns the updated list of all stored patterns.
 */
export function savePatternSettings(
  storedPatterns: UrlPatternEntry[],
  pattern: string,
  settings: TrackingSettings,
): UrlPatternEntry[] {
  const now = new Date().toISOString();
  const filtered = storedPatterns.filter((entry) => entry.pattern !== pattern);
  filtered.push({ pattern, settings, lastUsed: now });
  return filtered;
}
