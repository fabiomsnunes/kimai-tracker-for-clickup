/**
 * URL pattern matching — barrel exports.
 */

export type { TrackingSettings, UrlPatternEntry } from './types';
export {
  generatePatterns,
  getSavePattern,
  findMatchingPattern,
  savePatternSettings,
} from './matcher';
