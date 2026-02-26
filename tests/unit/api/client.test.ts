/**
 * Unit tests for the Kimai API client.
 *
 * Uses simple fetch mocks to verify request construction and response handling.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock the storage module before importing the client
vi.mock('~/lib/storage', () => ({
  kimaiBaseUrl: {
    getValue: vi.fn().mockResolvedValue('https://kimai.example.com'),
  },
  kimaiApiToken: {
    getValue: vi.fn().mockResolvedValue('test-api-token-123'),
  },
}));

// Import client after mocks are set up
import * as client from '~/lib/api/client';
import { kimaiBaseUrl, kimaiApiToken } from '~/lib/storage';

// Type the mocked storage for per-test overrides
const mockedBaseUrl = vi.mocked(kimaiBaseUrl);
const mockedApiToken = vi.mocked(kimaiApiToken);

describe('Kimai API Client', () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    // Reset storage mocks to defaults
    mockedBaseUrl.getValue.mockResolvedValue('https://kimai.example.com');
    mockedApiToken.getValue.mockResolvedValue('test-api-token-123');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  // -----------------------------------------------------------------------
  // Helper to create mock Response
  // -----------------------------------------------------------------------

  function mockResponse(data: unknown, status = 200): Response {
    return {
      ok: status >= 200 && status < 300,
      status,
      json: () => Promise.resolve(data),
      text: () => Promise.resolve(JSON.stringify(data)),
      headers: new Headers(),
    } as unknown as Response;
  }

  // -----------------------------------------------------------------------
  // ping
  // -----------------------------------------------------------------------

  describe('ping', () => {
    it('should call GET /api/ping with correct headers', async () => {
      fetchSpy.mockResolvedValue(mockResponse({ message: 'pong' }));

      const result = await client.ping();

      expect(fetchSpy).toHaveBeenCalledOnce();
      const [url, options] = fetchSpy.mock.calls[0] as [string, RequestInit];

      expect(url).toBe('https://kimai.example.com/api/ping');
      expect(options.method).toBe('GET');
      expect(options.headers).toEqual(
        expect.objectContaining({
          Authorization: 'Bearer test-api-token-123',
          'Content-Type': 'application/json',
          Accept: 'application/json',
        }),
      );
      expect(result).toEqual({ data: { message: 'pong' } });
    });

    it('should return error when API returns non-OK status', async () => {
      fetchSpy.mockResolvedValue(mockResponse('Unauthorized', 401));

      const result = await client.ping();

      expect(result.error).toContain('401');
      expect(result.data).toBeUndefined();
    });

    it('should return error when fetch throws', async () => {
      fetchSpy.mockRejectedValue(new Error('Network failure'));

      const result = await client.ping();

      expect(result.error).toBe('Network failure');
      expect(result.data).toBeUndefined();
    });
  });

  // -----------------------------------------------------------------------
  // Configuration errors
  // -----------------------------------------------------------------------

  describe('configuration', () => {
    it('should return error when base URL is not configured', async () => {
      mockedBaseUrl.getValue.mockResolvedValue('');

      const result = await client.ping();

      expect(result.error).toContain('not configured');
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('should return error when API token is not configured', async () => {
      mockedApiToken.getValue.mockResolvedValue('');

      const result = await client.ping();

      expect(result.error).toContain('not configured');
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('should strip trailing slashes from base URL', async () => {
      mockedBaseUrl.getValue.mockResolvedValue('https://kimai.example.com///');
      fetchSpy.mockResolvedValue(mockResponse({ message: 'pong' }));

      await client.ping();

      const [url] = fetchSpy.mock.calls[0] as [string];
      expect(url).toBe('https://kimai.example.com/api/ping');
    });
  });

  // -----------------------------------------------------------------------
  // getCustomers
  // -----------------------------------------------------------------------

  describe('getCustomers', () => {
    it('should call GET /api/customers', async () => {
      const customers = [{ id: 1, name: 'Acme Corp', visible: true }];
      fetchSpy.mockResolvedValue(mockResponse(customers));

      const result = await client.getCustomers();

      const [url] = fetchSpy.mock.calls[0] as [string];
      expect(url).toBe('https://kimai.example.com/api/customers');
      expect(result.data).toEqual(customers);
    });

    it('should pass query parameters', async () => {
      fetchSpy.mockResolvedValue(mockResponse([]));

      await client.getCustomers({ term: 'acme', visible: '1' });

      const [url] = fetchSpy.mock.calls[0] as [string];
      const parsed = new URL(url);
      expect(parsed.searchParams.get('term')).toBe('acme');
      expect(parsed.searchParams.get('visible')).toBe('1');
    });
  });

  // -----------------------------------------------------------------------
  // getProjects
  // -----------------------------------------------------------------------

  describe('getProjects', () => {
    it('should filter by customer ID', async () => {
      fetchSpy.mockResolvedValue(mockResponse([]));

      await client.getProjects({ customer: 42 });

      const [url] = fetchSpy.mock.calls[0] as [string];
      const parsed = new URL(url);
      expect(parsed.searchParams.get('customer')).toBe('42');
    });
  });

  // -----------------------------------------------------------------------
  // getActivities
  // -----------------------------------------------------------------------

  describe('getActivities', () => {
    it('should filter by project ID', async () => {
      fetchSpy.mockResolvedValue(mockResponse([]));

      await client.getActivities({ project: 7 });

      const [url] = fetchSpy.mock.calls[0] as [string];
      const parsed = new URL(url);
      expect(parsed.searchParams.get('project')).toBe('7');
    });
  });

  // -----------------------------------------------------------------------
  // startTimesheet
  // -----------------------------------------------------------------------

  describe('startTimesheet', () => {
    it('should POST to /api/timesheets with body', async () => {
      const entry = {
        id: 1,
        begin: '2026-02-15T10:00:00',
        end: null,
        duration: null,
        project: 5,
        activity: 3,
        description: 'Working on feature',
        tags: [],
        user: 1,
        exported: false,
        billable: true,
      };
      fetchSpy.mockResolvedValue(mockResponse(entry));

      const result = await client.startTimesheet({
        begin: '2026-02-15T10:00:00',
        project: 5,
        activity: 3,
        description: 'Working on feature',
      });

      const [url, options] = fetchSpy.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://kimai.example.com/api/timesheets');
      expect(options.method).toBe('POST');
      expect(JSON.parse(options.body as string)).toEqual({
        begin: '2026-02-15T10:00:00',
        project: 5,
        activity: 3,
        description: 'Working on feature',
      });
      expect(result.data).toEqual(entry);
    });
  });

  // -----------------------------------------------------------------------
  // stopTimesheet
  // -----------------------------------------------------------------------

  describe('stopTimesheet', () => {
    it('should PATCH /api/timesheets/{id}/stop', async () => {
      const stoppedEntry = {
        id: 42,
        begin: '2026-02-15T10:00:00',
        end: '2026-02-15T11:30:00',
        duration: 5400,
        project: 5,
        activity: 3,
        description: 'Done',
        tags: [],
        user: 1,
        exported: false,
        billable: true,
      };
      fetchSpy.mockResolvedValue(mockResponse(stoppedEntry));

      const result = await client.stopTimesheet(42);

      const [url, options] = fetchSpy.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://kimai.example.com/api/timesheets/42/stop');
      expect(options.method).toBe('PATCH');
      expect(result.data).toEqual(stoppedEntry);
    });
  });

  // -----------------------------------------------------------------------
  // restartTimesheet
  // -----------------------------------------------------------------------

  describe('restartTimesheet', () => {
    it('should PATCH /api/timesheets/{id}/restart with copy=all', async () => {
      fetchSpy.mockResolvedValue(
        mockResponse({
          id: 43,
          begin: '2026-02-15T12:00:00',
          end: null,
          duration: null,
          project: 5,
          activity: 3,
          description: 'Restarted',
          tags: [],
          user: 1,
          exported: false,
          billable: true,
        }),
      );

      await client.restartTimesheet(42);

      const [url, options] = fetchSpy.mock.calls[0] as [string, RequestInit];
      const parsed = new URL(url);
      expect(parsed.pathname).toBe('/api/timesheets/42/restart');
      expect(parsed.searchParams.get('copy')).toBe('all');
      expect(options.method).toBe('PATCH');
    });
  });

  // -----------------------------------------------------------------------
  // getActiveTimesheets
  // -----------------------------------------------------------------------

  describe('getActiveTimesheets', () => {
    it('should call GET /api/timesheets/active', async () => {
      fetchSpy.mockResolvedValue(mockResponse([]));

      const result = await client.getActiveTimesheets();

      const [url] = fetchSpy.mock.calls[0] as [string];
      expect(url).toBe('https://kimai.example.com/api/timesheets/active');
      expect(result.data).toEqual([]);
    });
  });

  // -----------------------------------------------------------------------
  // findTags
  // -----------------------------------------------------------------------

  describe('findTags', () => {
    it('should call GET /api/tags/find with name param', async () => {
      const tagObjects = [
        { id: 1, name: 'frontend', visible: true, color: null },
        { id: 2, name: 'feature', visible: true, color: null },
      ];
      fetchSpy.mockResolvedValue(mockResponse(tagObjects));

      const result = await client.findTags({ name: 'fe' });

      const [url] = fetchSpy.mock.calls[0] as [string];
      const parsed = new URL(url);
      expect(parsed.pathname).toBe('/api/tags/find');
      expect(parsed.searchParams.get('name')).toBe('fe');
      expect(result.data).toEqual(tagObjects);
    });
  });

  // -----------------------------------------------------------------------
  // createTag
  // -----------------------------------------------------------------------

  describe('createTag', () => {
    it('should call POST /api/tags with tag data', async () => {
      const createdTag = { id: 10, name: 'new-tag', visible: true, color: null };
      fetchSpy.mockResolvedValue(mockResponse(createdTag));

      const result = await client.createTag({ name: 'new-tag' });

      const [url, options] = fetchSpy.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://kimai.example.com/api/tags');
      expect(options.method).toBe('POST');
      expect(JSON.parse(options.body as string)).toEqual({ name: 'new-tag' });
      expect(result.data).toEqual(createdTag);
    });

    it('should return error when tag creation fails', async () => {
      fetchSpy.mockResolvedValue(
        new Response('Validation failed', { status: 400, statusText: 'Bad Request' }),
      );

      const result = await client.createTag({ name: '' });

      expect(result.error).toBeDefined();
      expect(result.data).toBeUndefined();
    });
  });
});
