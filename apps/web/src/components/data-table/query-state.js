export const DEFAULT_PAGE = 1;
export const DEFAULT_PAGE_SIZE = 10;
export const DEFAULT_PAGE_SIZE_OPTIONS = [10, 20, 50];
export const MAX_PAGE_SIZE = 100;
export const MAX_SEARCH_LENGTH = 100;
export const MAX_FILTER_LENGTH = 100;

export const SORT_DIRECTIONS = {
  ASC: 'asc',
  DESC: 'desc',
};

const VALID_SORT_DIRECTIONS = new Set(Object.values(SORT_DIRECTIONS));

export const DEFAULT_PARAM_KEYS = {
  page: 'page',
  pageSize: 'pageSize',
  sortBy: 'sortBy',
  sortDir: 'sortDir',
  search: 'q',
};

function toPositiveInteger(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    return null;
  }
  return parsed;
}

/**
 * Normalize custom pageSizeOptions to unique integers strictly within 1..MAX_PAGE_SIZE.
 */
export function normalizePageSizeOptions(pageSizeOptions) {
  if (!Array.isArray(pageSizeOptions)) {
    return DEFAULT_PAGE_SIZE_OPTIONS;
  }
  const safeOptions = [
    ...new Set(pageSizeOptions.map(toPositiveInteger).filter((size) => size !== null && size <= MAX_PAGE_SIZE)),
  ];
  return safeOptions.length > 0 ? safeOptions : DEFAULT_PAGE_SIZE_OPTIONS;
}

function sanitizeText(value, maxLength) {
  if (typeof value !== 'string') {
    return '';
  }
  return value.trim().slice(0, maxLength);
}

function toAllowedSet(values) {
  if (!Array.isArray(values)) {
    return new Set();
  }
  return new Set(values.filter((item) => typeof item === 'string' && item.length > 0));
}

function resolveDefaultSort(defaultSort, allowedSortSet) {
  if (!defaultSort || typeof defaultSort.key !== 'string' || !allowedSortSet.has(defaultSort.key)) {
    return { key: null, direction: null };
  }
  const direction = VALID_SORT_DIRECTIONS.has(defaultSort.direction) ? defaultSort.direction : SORT_DIRECTIONS.ASC;
  return { key: defaultSort.key, direction };
}

/**
 * Parse and validate DataTable state from URLSearchParams using a column sort whitelist.
 */
export function parseDataTableSearchParams(searchParams, config = {}) {
  const {
    defaultPageSize = DEFAULT_PAGE_SIZE,
    pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
    sortableColumns = [],
    defaultSort = null,
    filterDefinitions = {},
    paramKeys = {},
  } = config;

  const keys = { ...DEFAULT_PARAM_KEYS, ...paramKeys };
  const params = searchParams instanceof URLSearchParams ? searchParams : new URLSearchParams(searchParams);

  const page = toPositiveInteger(params.get(keys.page)) ?? DEFAULT_PAGE;

  const normalizedPageSizeOptions = normalizePageSizeOptions(pageSizeOptions);
  const fallbackPageSize = normalizedPageSizeOptions.includes(defaultPageSize)
    ? defaultPageSize
    : normalizedPageSizeOptions[0];
  const parsedPageSize = toPositiveInteger(params.get(keys.pageSize));
  const pageSize =
    parsedPageSize && parsedPageSize <= MAX_PAGE_SIZE && normalizedPageSizeOptions.includes(parsedPageSize)
      ? parsedPageSize
      : fallbackPageSize;

  const allowedSortSet = toAllowedSet(sortableColumns);
  const fallbackSort = resolveDefaultSort(defaultSort, allowedSortSet);

  const rawSortBy = params.get(keys.sortBy);
  const rawSortDir = params.get(keys.sortDir);

  let sort = fallbackSort;
  if (rawSortBy && allowedSortSet.has(rawSortBy)) {
    const direction = VALID_SORT_DIRECTIONS.has(rawSortDir) ? rawSortDir : SORT_DIRECTIONS.ASC;
    sort = { key: rawSortBy, direction };
  }

  const search = sanitizeText(params.get(keys.search) ?? '', MAX_SEARCH_LENGTH);

  const filters = {};
  for (const [filterKey, definition] of Object.entries(filterDefinitions)) {
    const defaultValue = typeof definition?.defaultValue === 'string' ? definition.defaultValue : '';
    const rawValue = params.get(filterKey);
    if (rawValue === null) {
      filters[filterKey] = defaultValue;
      continue;
    }

    const sanitized = sanitizeText(rawValue, MAX_FILTER_LENGTH);
    if (Array.isArray(definition?.allowedValues)) {
      filters[filterKey] = definition.allowedValues.includes(sanitized) ? sanitized : defaultValue;
    } else {
      filters[filterKey] = sanitized || defaultValue;
    }
  }

  return {
    page,
    pageSize,
    sort,
    search,
    filters,
  };
}

/**
 * Build a clean URLSearchParams instance preserving unrelated query parameters.
 */
export function buildDataTableSearchParams(currentParams, nextState, config = {}) {
  const {
    defaultPageSize = DEFAULT_PAGE_SIZE,
    pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
    sortableColumns = [],
    defaultSort = null,
    filterDefinitions = {},
    paramKeys = {},
  } = config;

  const keys = { ...DEFAULT_PARAM_KEYS, ...paramKeys };
  const params = new URLSearchParams(currentParams);

  const normalizedPageSizeOptions = normalizePageSizeOptions(pageSizeOptions);
  const fallbackPageSize = normalizedPageSizeOptions.includes(defaultPageSize)
    ? defaultPageSize
    : normalizedPageSizeOptions[0];

  const page = toPositiveInteger(nextState.page) ?? DEFAULT_PAGE;
  if (page <= DEFAULT_PAGE) {
    params.delete(keys.page);
  } else {
    params.set(keys.page, String(page));
  }

  const parsedPageSize = toPositiveInteger(nextState.pageSize);
  const pageSize =
    parsedPageSize && parsedPageSize <= MAX_PAGE_SIZE && normalizedPageSizeOptions.includes(parsedPageSize)
      ? parsedPageSize
      : fallbackPageSize;
  if (pageSize === fallbackPageSize) {
    params.delete(keys.pageSize);
  } else {
    params.set(keys.pageSize, String(pageSize));
  }

  const allowedSortSet = toAllowedSet(sortableColumns);
  const fallbackSort = resolveDefaultSort(defaultSort, allowedSortSet);
  const nextSortKey = nextState.sort?.key;
  const nextSortDir = nextState.sort?.direction;

  if (
    nextSortKey &&
    allowedSortSet.has(nextSortKey) &&
    VALID_SORT_DIRECTIONS.has(nextSortDir) &&
    !(nextSortKey === fallbackSort.key && nextSortDir === fallbackSort.direction)
  ) {
    params.set(keys.sortBy, nextSortKey);
    params.set(keys.sortDir, nextSortDir);
  } else {
    params.delete(keys.sortBy);
    params.delete(keys.sortDir);
  }

  const search = sanitizeText(nextState.search ?? '', MAX_SEARCH_LENGTH);
  if (search) {
    params.set(keys.search, search);
  } else {
    params.delete(keys.search);
  }

  const nextFilters = nextState.filters ?? {};
  for (const [filterKey, definition] of Object.entries(filterDefinitions)) {
    const defaultValue = typeof definition?.defaultValue === 'string' ? definition.defaultValue : '';
    const candidate = sanitizeText(String(nextFilters[filterKey] ?? ''), MAX_FILTER_LENGTH);
    const isAllowed = !Array.isArray(definition?.allowedValues) || definition.allowedValues.includes(candidate);

    if (candidate && isAllowed && candidate !== defaultValue) {
      params.set(filterKey, candidate);
    } else {
      params.delete(filterKey);
    }
  }

  return params;
}

/**
 * Compute next sort state for a whitelisted column: none -> asc -> desc -> none.
 */
export function getNextSortState(currentSort, columnKey, sortableColumns = []) {
  const allowedSortSet = toAllowedSet(sortableColumns);
  if (!columnKey || !allowedSortSet.has(columnKey)) {
    return currentSort ?? { key: null, direction: null };
  }

  if (currentSort?.key !== columnKey) {
    return { key: columnKey, direction: SORT_DIRECTIONS.ASC };
  }

  if (currentSort.direction === SORT_DIRECTIONS.ASC) {
    return { key: columnKey, direction: SORT_DIRECTIONS.DESC };
  }

  return { key: null, direction: null };
}

/**
 * Calculate pagination boundaries and compact page items (with ellipsis markers).
 */
export function getPaginationMeta({ page = DEFAULT_PAGE, pageSize = DEFAULT_PAGE_SIZE, totalItems = 0 } = {}) {
  const safeTotalItems = Math.max(0, Number.isFinite(totalItems) ? Math.floor(totalItems) : 0);
  const safePageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, toPositiveInteger(pageSize) ?? DEFAULT_PAGE_SIZE));
  const totalPages = Math.max(1, Math.ceil(safeTotalItems / safePageSize));
  const safePage = Math.min(Math.max(DEFAULT_PAGE, toPositiveInteger(page) ?? DEFAULT_PAGE), totalPages);

  const startItem = safeTotalItems === 0 ? 0 : (safePage - 1) * safePageSize + 1;
  const endItem = safeTotalItems === 0 ? 0 : Math.min(safePage * safePageSize, safeTotalItems);

  const pages = buildVisiblePages(safePage, totalPages);

  return {
    page: safePage,
    pageSize: safePageSize,
    totalItems: safeTotalItems,
    totalPages,
    startItem,
    endItem,
    hasPrev: safePage > 1,
    hasNext: safePage < totalPages,
    pages,
  };
}

function buildVisiblePages(currentPage, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const items = [1];
  const windowStart = Math.max(2, currentPage - 1);
  const windowEnd = Math.min(totalPages - 1, currentPage + 1);

  if (windowStart > 2) {
    items.push('ellipsis-left');
  }

  for (let pageNumber = windowStart; pageNumber <= windowEnd; pageNumber += 1) {
    items.push(pageNumber);
  }

  if (windowEnd < totalPages - 1) {
    items.push('ellipsis-right');
  }

  items.push(totalPages);
  return items;
}
