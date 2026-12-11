import { describe, expect, it, vi } from 'vitest';

// api.ts reads the URL and token from extension storage, which tests do not have.
vi.mock('@wxt-dev/storage', () => ({
  storage: {
    defineItem: <T>(_key: string, options: { defaultValue: T }) => ({
      getValue: async () => options.defaultValue,
      setValue: async () => undefined,
      watch: () => () => undefined,
    }),
  },
}));

import { ALLOWED_PATHS, kimaiError } from '~/lib/api';

describe('kimaiError', () => {
  it("gives Kimai's validation messages, however deep", () => {
    const body = JSON.stringify({
      code: 400,
      message: 'Validation Failed',
      errors: {
        children: { end: { errors: ['End date must not be earlier then start date.'] }, begin: {} },
      },
    });
    expect(kimaiError(400, body)).toBe('End date must not be earlier then start date.');
  });
  it('falls back to the message, then the status', () => {
    expect(kimaiError(404, JSON.stringify({ message: 'Not found' }))).toBe('Not found');
    expect(kimaiError(502, '<html>')).toBe('Kimai answered 502');
  });
});

describe('ALLOWED_PATHS', () => {
  it('lets through timesheets and lookups only', () => {
    for (const path of [
      '/timesheets',
      '/timesheets/active',
      '/timesheets/12/stop',
      '/projects',
      '/tags',
    ]) {
      expect(ALLOWED_PATHS.test(path)).toBe(true);
    }
    for (const path of ['/users', '/timesheets/12/export', '/projects/1', '/config/i18n']) {
      expect(ALLOWED_PATHS.test(path)).toBe(false);
    }
  });
});
