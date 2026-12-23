import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';

export const adminPricingKeys = {
  all: ['admin-pricing'],
  rules: (params) => [...adminPricingKeys.all, 'rules', params],
  concessions: (params) => [...adminPricingKeys.all, 'concessions', params],
};

export function toPricingSortParam(sortBy, sortDir, fallback = 'format') {
  if (!sortBy || !sortDir) {
    return fallback;
  }
  return sortDir === 'desc' ? `-${sortBy}` : sortBy;
}

export function formatShortTime(timeStr) {
  if (!timeStr) {
    return '--:--';
  }
  return String(timeStr).slice(0, 5);
}

const TRAILING_TIME_RANGE_REGEX = /\s*\(\s*\d{1,2}:\d{2}(?::\d{2})?\s*[-–]\s*\d{1,2}:\d{2}(?::\d{2})?\s*\)\s*$/;

export function formatPricingRuleDisplayName(name) {
  if (!name) {
    return '';
  }
  const cleaned = String(name).replace(TRAILING_TIME_RANGE_REGEX, '').trim();
  return cleaned || String(name).trim();
}

export function fetchPricingRules(params = {}, signal) {
  const { page = 1, pageSize = 10, format, seatType, dayType, isActive, sortBy, sortDir } = params;
  return apiRequest('/pricing-rules', {
    query: {
      page,
      pageSize,
      format,
      seatType,
      dayType,
      isActive,
      sort: toPricingSortParam(sortBy, sortDir, 'format'),
    },
    signal,
  });
}

export function createPricingRule(payload) {
  return apiRequest('/pricing-rules', { method: 'POST', body: payload });
}

export function updatePricingRule(id, payload) {
  return apiRequest(`/pricing-rules/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload });
}

export function deletePricingRule(id) {
  return apiRequest(`/pricing-rules/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function fetchConcessions(params = {}, signal) {
  const { page = 1, pageSize = 10, q, isAvailable, sortBy, sortDir } = params;
  return apiRequest('/concessions', {
    query: {
      page,
      pageSize,
      q,
      isAvailable,
      sort: toPricingSortParam(sortBy, sortDir, 'name'),
    },
    signal,
  });
}

export function createConcession(payload) {
  return apiRequest('/concessions', { method: 'POST', body: payload });
}

export function updateConcession(id, payload) {
  return apiRequest(`/concessions/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload });
}

export function deleteConcession(id) {
  return apiRequest(`/concessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function usePricingRulesQuery(params) {
  return useQuery({
    queryKey: adminPricingKeys.rules(params),
    queryFn: ({ signal }) => fetchPricingRules(params, signal),
    placeholderData: (prev) => prev,
  });
}

export function useCreatePricingRuleMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createPricingRule,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminPricingKeys.all });
    },
  });
}

export function useUpdatePricingRuleMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }) => updatePricingRule(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminPricingKeys.all });
    },
  });
}

export function useDeletePricingRuleMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deletePricingRule,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminPricingKeys.all });
    },
  });
}

export function useConcessionsQuery(params) {
  return useQuery({
    queryKey: adminPricingKeys.concessions(params),
    queryFn: ({ signal }) => fetchConcessions(params, signal),
    placeholderData: (prev) => prev,
  });
}

export function useCreateConcessionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createConcession,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminPricingKeys.all });
    },
  });
}

export function useUpdateConcessionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }) => updateConcession(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminPricingKeys.all });
    },
  });
}

export function useDeleteConcessionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteConcession,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminPricingKeys.all });
    },
  });
}
