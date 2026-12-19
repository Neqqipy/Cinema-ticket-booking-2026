import { describe, expect, it } from 'vitest';
import {
  buildDataTableSearchParams,
  DEFAULT_PAGE,
  DEFAULT_PAGE_SIZE,
  getNextSortState,
  getPaginationMeta,
  MAX_PAGE_SIZE,
  MAX_SEARCH_LENGTH,
  normalizePageSizeOptions,
  parseDataTableSearchParams,
  SORT_DIRECTIONS,
} from '@/components/data-table/query-state';

const SAMPLE_CONFIG = {
  defaultPageSize: 10,
  pageSizeOptions: [10, 20, 50],
  sortableColumns: ['title', 'startsAt', 'revenueVnd'],
  filterDefinitions: {
    format: { defaultValue: 'all', allowedValues: ['all', 'IMAX', '3D', '2D'] },
    status: { defaultValue: 'all', allowedValues: ['all', 'on_sale', 'scheduled'] },
  },
};

describe('DataTable URL query-state helpers', () => {
  it('parses valid page, pageSize, whitelisted sort, search, and filters', () => {
    const params = new URLSearchParams(
      'page=3&pageSize=20&sortBy=revenueVnd&sortDir=desc&q=Dune&format=IMAX&status=on_sale',
    );

    expect(parseDataTableSearchParams(params, SAMPLE_CONFIG)).toEqual({
      page: 3,
      pageSize: 20,
      sort: { key: 'revenueVnd', direction: SORT_DIRECTIONS.DESC },
      search: 'Dune',
      filters: { format: 'IMAX', status: 'on_sale' },
    });
  });

  it('rejects non-whitelisted sort columns, invalid page numbers, and disallowed filter values', () => {
    const params = new URLSearchParams(
      'page=-2&pageSize=999&sortBy=password_hash;DROP TABLE&sortDir=sideways&format=4DX&status=invalid',
    );

    expect(parseDataTableSearchParams(params, SAMPLE_CONFIG)).toEqual({
      page: DEFAULT_PAGE,
      pageSize: DEFAULT_PAGE_SIZE,
      sort: { key: null, direction: null },
      search: '',
      filters: { format: 'all', status: 'all' },
    });
  });

  it('trims and truncates excessively long search queries', () => {
    const raw = `   ${'a'.repeat(MAX_SEARCH_LENGTH + 40)}   `;
    const parsed = parseDataTableSearchParams(new URLSearchParams({ q: raw }), SAMPLE_CONFIG);
    expect(parsed.search).toHaveLength(MAX_SEARCH_LENGTH);
  });

  it('falls back to defaultSort when URL sortBy is missing or disallowed', () => {
    const configWithDefaultSort = {
      ...SAMPLE_CONFIG,
      defaultSort: { key: 'startsAt', direction: SORT_DIRECTIONS.DESC },
    };

    const parsed = parseDataTableSearchParams(new URLSearchParams('sortBy=evil_column'), configWithDefaultSort);
    expect(parsed.sort).toEqual({ key: 'startsAt', direction: SORT_DIRECTIONS.DESC });
  });

  it('builds clean URLSearchParams while preserving unrelated parameters', () => {
    const current = new URLSearchParams('tab=overview&page=2&sortBy=title&sortDir=asc&format=IMAX');

    const built = buildDataTableSearchParams(
      current,
      {
        page: 1,
        pageSize: 10,
        sort: { key: null, direction: null },
        search: '',
        filters: { format: 'all', status: 'scheduled' },
      },
      SAMPLE_CONFIG,
    );

    expect(built.get('tab')).toBe('overview');
    expect(built.get('page')).toBeNull();
    expect(built.get('pageSize')).toBeNull();
    expect(built.get('sortBy')).toBeNull();
    expect(built.get('sortDir')).toBeNull();
    expect(built.get('format')).toBeNull();
    expect(built.get('status')).toBe('scheduled');
  });

  it('cycles sort state only for whitelisted columns (none -> asc -> desc -> none)', () => {
    const allowed = ['title', 'revenueVnd'];

    expect(getNextSortState({ key: null, direction: null }, 'title', allowed)).toEqual({
      key: 'title',
      direction: SORT_DIRECTIONS.ASC,
    });
    expect(getNextSortState({ key: 'title', direction: SORT_DIRECTIONS.ASC }, 'title', allowed)).toEqual({
      key: 'title',
      direction: SORT_DIRECTIONS.DESC,
    });
    expect(getNextSortState({ key: 'title', direction: SORT_DIRECTIONS.DESC }, 'title', allowed)).toEqual({
      key: null,
      direction: null,
    });
    expect(getNextSortState({ key: 'title', direction: SORT_DIRECTIONS.ASC }, 'unsafe_col', allowed)).toEqual({
      key: 'title',
      direction: SORT_DIRECTIONS.ASC,
    });
  });

  it('computes pagination bounds and compact ellipsis pages accurately', () => {
    expect(getPaginationMeta({ page: 1, pageSize: 10, totalItems: 0 })).toEqual({
      page: 1,
      pageSize: 10,
      totalItems: 0,
      totalPages: 1,
      startItem: 0,
      endItem: 0,
      hasPrev: false,
      hasNext: false,
      pages: [1],
    });

    expect(getPaginationMeta({ page: 5, pageSize: 10, totalItems: 120 })).toEqual({
      page: 5,
      pageSize: 10,
      totalItems: 120,
      totalPages: 12,
      startItem: 41,
      endItem: 50,
      hasPrev: true,
      hasNext: true,
      pages: [1, 'ellipsis-left', 4, 5, 6, 'ellipsis-right', 12],
    });

    // Clamps out-of-range page to totalPages
    expect(getPaginationMeta({ page: 99, pageSize: 10, totalItems: 25 }).page).toBe(3);
  });

  it('enforces MAX_PAGE_SIZE = 100 across custom options, URL parsing, URL building, and pagination meta', () => {
    expect(MAX_PAGE_SIZE).toBe(100);
    expect(normalizePageSizeOptions([0, -5, 10, 50, 100, 200, 500])).toEqual([10, 50, 100]);
    expect(normalizePageSizeOptions([150, 500])).toEqual([10, 20, 50]);

    const customConfig = {
      defaultPageSize: 20,
      pageSizeOptions: [20, 100, 500],
      sortableColumns: ['title'],
    };

    expect(parseDataTableSearchParams(new URLSearchParams('pageSize=500'), customConfig).pageSize).toBe(20);
    expect(parseDataTableSearchParams(new URLSearchParams('pageSize=100'), customConfig).pageSize).toBe(100);

    const built = buildDataTableSearchParams(
      new URLSearchParams(),
      { page: 1, pageSize: 500, sort: { key: null, direction: null }, search: '', filters: {} },
      customConfig,
    );
    expect(built.get('pageSize')).toBeNull();

    const meta = getPaginationMeta({ page: 1, pageSize: 999, totalItems: 250 });
    expect(meta.pageSize).toBe(MAX_PAGE_SIZE);
    expect(meta.totalPages).toBe(3);
  });
});
