import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { generateOpenApiDocument } from '../src/openapi/document.js';

describe('OpenAPI 3.1 & Swagger UI (api)', () => {
  const app = createApp();

  it('sinh đặc tả OpenAPI 3.1.0 từ schema Zod với /health, ErrorResponse và bearerAuth', () => {
    const doc = generateOpenApiDocument();

    expect(doc.openapi).toBe('3.1.0');
    expect(doc.info.title).toBe('Cinema Ticket Booking — Core API');
    expect(doc.paths?.['/health']?.get?.operationId).toBe('getHealth');
    expect(doc.paths?.['/health']?.get?.security).toEqual([]);
    expect(doc.components?.schemas).toHaveProperty('HealthResponse');
    expect(doc.components?.schemas).toHaveProperty('ErrorResponse');
    expect(doc.components?.securitySchemes).toHaveProperty('bearerAuth');
    expect(doc.security).toEqual([{ bearerAuth: [] }]);
  });

  it('GET /api-docs không có dấu / cuối chuyển hướng sang /api-docs/', async () => {
    const res = await request(app).get('/api-docs');

    expect(res.status).toBe(301);
    expect(res.headers.location).toBe('/api-docs/');
  });

  it('GET /api-docs/ hiển thị Swagger UI HTML', async () => {
    const res = await request(app).get('/api-docs/');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('swagger-ui');
    expect(res.text).toContain('Cinema Core API');
  });

  it('không mở endpoint raw JSON spec riêng (/api-docs.json trả 404 JSON chuẩn)', async () => {
    const res = await request(app).get('/api-docs.json');

    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
