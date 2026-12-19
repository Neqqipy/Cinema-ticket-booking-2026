import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import {
  buildDataTableSearchParams,
  DEFAULT_PAGE,
  DEFAULT_PAGE_SIZE,
  DEFAULT_PAGE_SIZE_OPTIONS,
  getNextSortState,
  parseDataTableSearchParams,
} from '@/components/data-table/query-state';

/**
 * Sync server-side DataTable state (page, pageSize, sort, search, filters) with React Router URL search params.
 */
export function useDataTableUrlState(config = {}) {
  const {
    defaultPageSize = DEFAULT_PAGE_SIZE,
    pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
    sortableColumns = [],
    defaultSort = null,
    filterDefinitions = {},
    paramKeys,
  } = config;

  const [searchParams, setSearchParams] = useSearchParams();

  const normalizedConfig = useMemo(
    () => ({
      defaultPageSize,
      pageSizeOptions,
      sortableColumns,
      defaultSort,
      filterDefinitions,
      paramKeys,
    }),
    [defaultPageSize, pageSizeOptions, sortableColumns, defaultSort, filterDefinitions, paramKeys],
  );

  const state = useMemo(
    () => parseDataTableSearchParams(searchParams, normalizedConfig),
    [searchParams, normalizedConfig],
  );

  const updateState = useCallback(
    (updater, options = {}) => {
      setSearchParams(
        (prev) => {
          const currentState = parseDataTableSearchParams(prev, normalizedConfig);
          const nextState = typeof updater === 'function' ? updater(currentState) : { ...currentState, ...updater };
          return buildDataTableSearchParams(prev, nextState, normalizedConfig);
        },
        { replace: Boolean(options.replace) },
      );
    },
    [normalizedConfig, setSearchParams],
  );

  const setPage = useCallback(
    (page) => {
      updateState((prev) => ({ ...prev, page }), { replace: false });
    },
    [updateState],
  );

  const setPageSize = useCallback(
    (pageSize) => {
      updateState((prev) => ({ ...prev, pageSize, page: DEFAULT_PAGE }), { replace: false });
    },
    [updateState],
  );

  const setSort = useCallback(
    (sort) => {
      updateState((prev) => ({ ...prev, sort, page: DEFAULT_PAGE }), { replace: false });
    },
    [updateState],
  );

  const toggleSort = useCallback(
    (columnKey) => {
      updateState(
        (prev) => ({
          ...prev,
          sort: getNextSortState(prev.sort, columnKey, normalizedConfig.sortableColumns),
          page: DEFAULT_PAGE,
        }),
        { replace: false },
      );
    },
    [normalizedConfig.sortableColumns, updateState],
  );

  const setSearch = useCallback(
    (search) => {
      updateState((prev) => ({ ...prev, search, page: DEFAULT_PAGE }), { replace: true });
    },
    [updateState],
  );

  const setFilter = useCallback(
    (filterKey, value) => {
      updateState(
        (prev) => ({
          ...prev,
          filters: { ...prev.filters, [filterKey]: value },
          page: DEFAULT_PAGE,
        }),
        { replace: false },
      );
    },
    [updateState],
  );

  const resetFilters = useCallback(() => {
    const defaultFilters = {};
    for (const [filterKey, definition] of Object.entries(normalizedConfig.filterDefinitions)) {
      defaultFilters[filterKey] = typeof definition?.defaultValue === 'string' ? definition.defaultValue : '';
    }

    updateState(
      (prev) => ({
        ...prev,
        page: DEFAULT_PAGE,
        search: '',
        filters: defaultFilters,
      }),
      { replace: false },
    );
  }, [normalizedConfig.filterDefinitions, updateState]);

  const hasActiveFilters = useMemo(() => {
    if (state.search.length > 0) {
      return true;
    }
    return Object.entries(normalizedConfig.filterDefinitions).some(([filterKey, definition]) => {
      const defaultValue = typeof definition?.defaultValue === 'string' ? definition.defaultValue : '';
      return state.filters[filterKey] !== defaultValue;
    });
  }, [normalizedConfig.filterDefinitions, state.filters, state.search]);

  const queryParams = useMemo(() => {
    const payload = {
      page: state.page,
      pageSize: state.pageSize,
    };
    if (state.sort.key && state.sort.direction) {
      payload.sortBy = state.sort.key;
      payload.sortDir = state.sort.direction;
    }
    if (state.search) {
      payload.q = state.search;
    }
    for (const [filterKey, value] of Object.entries(state.filters)) {
      const defaultValue =
        typeof normalizedConfig.filterDefinitions[filterKey]?.defaultValue === 'string'
          ? normalizedConfig.filterDefinitions[filterKey].defaultValue
          : '';
      if (value && value !== defaultValue) {
        payload[filterKey] = value;
      }
    }
    return payload;
  }, [normalizedConfig.filterDefinitions, state]);

  return {
    state,
    queryParams,
    hasActiveFilters,
    setPage,
    setPageSize,
    setSort,
    toggleSort,
    setSearch,
    setFilter,
    resetFilters,
  };
}
