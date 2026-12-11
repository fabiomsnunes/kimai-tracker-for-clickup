import { describe, expect, it } from 'vitest';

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
