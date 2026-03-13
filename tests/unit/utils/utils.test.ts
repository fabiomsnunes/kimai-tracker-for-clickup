/**
 * Unit tests for utility functions.
 */

import { describe, it, expect } from 'vitest';
import { formatDateForKimai } from '~/lib/utils';

describe('formatDateForKimai', () => {
  it('should format a typical date correctly', () => {
    // 2025-03-13 at 14:30:45
    const date = new Date(2025, 2, 13, 14, 30, 45); // month is 0-indexed
    expect(formatDateForKimai(date)).toBe('2025-03-13T14:30:45');
  });

  it('should zero-pad single-digit month, day, hour, minute, second', () => {
    // 2025-01-05 at 03:07:09
    const date = new Date(2025, 0, 5, 3, 7, 9);
    expect(formatDateForKimai(date)).toBe('2025-01-05T03:07:09');
  });

  it('should handle midnight (00:00:00)', () => {
    const date = new Date(2025, 5, 15, 0, 0, 0);
    expect(formatDateForKimai(date)).toBe('2025-06-15T00:00:00');
  });

  it('should handle end of day (23:59:59)', () => {
    const date = new Date(2025, 11, 31, 23, 59, 59);
    expect(formatDateForKimai(date)).toBe('2025-12-31T23:59:59');
  });

  it('should handle February in a leap year', () => {
    const date = new Date(2024, 1, 29, 12, 0, 0);
    expect(formatDateForKimai(date)).toBe('2024-02-29T12:00:00');
  });

  it('should handle January (month 0 internally) correctly', () => {
    const date = new Date(2025, 0, 1, 0, 0, 0);
    expect(formatDateForKimai(date)).toBe('2025-01-01T00:00:00');
  });

  it('should handle December (month 11 internally) correctly', () => {
    const date = new Date(2025, 11, 25, 18, 30, 0);
    expect(formatDateForKimai(date)).toBe('2025-12-25T18:30:00');
  });

  it('should not include timezone information', () => {
    const date = new Date(2025, 6, 4, 10, 15, 30);
    const result = formatDateForKimai(date);
    expect(result).not.toContain('Z');
    expect(result).not.toContain('+');
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
  });
});
