import { HttpError } from './errors.js';

/**
 * Tạo metadata phân trang chuẩn khớp `PaginationMetaSchema`.
 *
 * @param {number} page
 * @param {number} pageSize
 * @param {number} total
 */
export function buildPaginationMeta(page, pageSize, total) {
  const safeTotal = Number(total) || 0;
  return {
    page,
    pageSize,
    total: safeTotal,
    totalPages: safeTotal === 0 ? 0 : Math.ceil(safeTotal / pageSize),
  };
}

/**
 * Ánh xạ chuỗi `sort` (ví dụ `-createdAt`, `name`) sang `{ column, direction }`
 * chỉ cho phép các cột nằm trong bảng ánh xạ whitelist `columnMap` (chống SQL Injection).
 *
 * @param {string | undefined} sort
 * @param {Record<string, string>} columnMap
 * @param {{ column: string, direction: 'asc' | 'desc' }} fallback
 */
export function resolveSort(sort, columnMap, fallback) {
  if (!sort) return fallback;
  const desc = sort.startsWith('-');
  const key = desc ? sort.slice(1) : sort;
  const column = Object.hasOwn(columnMap, key) ? columnMap[key] : undefined;
  if (!column) {
    throw new HttpError(422, 'VALIDATION_ERROR', 'Trường sắp xếp không hợp lệ', [
      { field: 'sort', message: `Không hỗ trợ sắp xếp theo "${sort}"` },
    ]);
  }
  return { column, direction: desc ? 'desc' : 'asc' };
}

/** Escape ký tự đại diện LIKE/ILIKE (`%`, `_`, `\`) để tránh wildcard injection. */
export function escapeLikePattern(value) {
  return String(value).replace(/[\\%_]/g, '\\$&');
}
