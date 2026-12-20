import { describe, expect, it } from 'vitest';
import {
  ErrorDetailSchema,
  ErrorResponseSchema,
  HealthResponseSchema,
  OpenAPIRegistry,
  OpenApiGeneratorV31,
  PaginationMetaSchema,
  PaginationQuerySchema,
} from '../src/index.js';

describe('@cinema/shared-schemas OpenAPI & common schemas', () => {
  it('ErrorResponseSchema chấp nhận đúng định dạng lỗi chuẩn hóa kèm details', () => {
    const parsed = ErrorResponseSchema.parse({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu gửi lên không hợp lệ',
        details: [{ field: 'email', message: 'Email không hợp lệ' }],
        requestId: 'req-123',
      },
    });

    expect(parsed.error.code).toBe('VALIDATION_ERROR');
    expect(parsed.error.details).toEqual([{ field: 'email', message: 'Email không hợp lệ' }]);
  });

  it('ErrorResponseSchema cho phép bỏ qua details và từ chối code không phải UPPER_SNAKE_CASE', () => {
    const parsed = ErrorResponseSchema.parse({
      error: {
        code: 'NOT_FOUND',
        message: 'Không tìm thấy tài nguyên',
        requestId: 'req-404',
      },
    });
    expect(parsed.error.details).toBeUndefined();

    expect(() =>
      ErrorResponseSchema.parse({
        error: {
          code: 'notFound',
          message: 'Sai chuẩn mã lỗi',
          requestId: 'req-1',
        },
      }),
    ).toThrow();
  });

  it('PaginationQuerySchema áp dụng mặc định và giới hạn cứng pageSize <= 100', () => {
    expect(PaginationQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    expect(PaginationQuerySchema.parse({ page: '2', pageSize: '50' })).toEqual({ page: 2, pageSize: 50 });
    expect(() => PaginationQuerySchema.parse({ pageSize: 101 })).toThrow();
    expect(() => PaginationQuerySchema.parse({ page: 0 })).toThrow();
  });

  it('PaginationMetaSchema chấp nhận các giá trị biên hợp lệ và từ chối dữ liệu sai', () => {
    expect(PaginationMetaSchema.parse({ page: 1, pageSize: 20, total: 0, totalPages: 0 })).toEqual({
      page: 1,
      pageSize: 20,
      total: 0,
      totalPages: 0,
    });
    expect(PaginationMetaSchema.parse({ page: 5, pageSize: 100, total: 500, totalPages: 5 })).toEqual({
      page: 5,
      pageSize: 100,
      total: 500,
      totalPages: 5,
    });

    expect(() => PaginationMetaSchema.parse({ page: 0, pageSize: 20, total: 0, totalPages: 0 })).toThrow();
    expect(() => PaginationMetaSchema.parse({ page: 1, pageSize: 0, total: 0, totalPages: 0 })).toThrow();
    expect(() => PaginationMetaSchema.parse({ page: 1, pageSize: 101, total: 0, totalPages: 0 })).toThrow();
    expect(() => PaginationMetaSchema.parse({ page: 1, pageSize: 20, total: -1, totalPages: 0 })).toThrow();
    expect(() => PaginationMetaSchema.parse({ page: 1, pageSize: 20, total: 0, totalPages: -1 })).toThrow();
    expect(() => PaginationMetaSchema.parse({ page: 1.5, pageSize: 20, total: 10, totalPages: 1 })).toThrow();
  });

  it('sinh được đặc tả OpenAPI 3.1.0 hợp lệ từ Zod 4 schemas', () => {
    const registry = new OpenAPIRegistry();
    registry.register('ErrorDetail', ErrorDetailSchema);
    registry.register('ErrorResponse', ErrorResponseSchema);
    registry.register('HealthResponse', HealthResponseSchema);
    registry.register('PaginationMeta', PaginationMetaSchema);

    const generator = new OpenApiGeneratorV31(registry.definitions);
    const doc = generator.generateDocument({
      openapi: '3.1.0',
      info: { title: 'Test API', version: '0.1.0' },
    });

    expect(doc.openapi).toBe('3.1.0');
    expect(doc.components?.schemas).toHaveProperty('ErrorResponse');
    expect(doc.components?.schemas).toHaveProperty('HealthResponse');
    expect(doc.components?.schemas).toHaveProperty('PaginationMeta');
  });
});
