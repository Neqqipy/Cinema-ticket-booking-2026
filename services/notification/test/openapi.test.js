import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { openApiDocument } from '../src/openapi.js';

describe('Đặc tả OpenAPI 3.1', () => {
  it('GET /openapi.json trả đúng tài liệu', async () => {
    const res = await request(createApp()).get('/openapi.json');

    expect(res.status).toBe(200);
    expect(res.body).toEqual(openApiDocument);
    expect(res.body.openapi).toBe('3.1.0');
  });

  it('mô tả đủ các endpoint mà app phục vụ', () => {
    expect(Object.keys(openApiDocument.paths)).toEqual([
      '/health',
      '/api/v1/notifications/email-verification',
      '/api/v1/notifications/booking-confirmation',
      '/api/v1/notifications/booking-cancelled',
      '/api/v1/notifications/booking-refunded',
    ]);
  });

  it('schema body sinh từ Zod giữ cả giới hạn độ dài lẫn định dạng', () => {
    const schema = openApiDocument.components.schemas.EmailVerificationRequest;

    expect(schema.required).toEqual(['to', 'fullName', 'verifyUrl']);
    expect(schema).not.toHaveProperty('additionalProperties');
    expect(schema).not.toHaveProperty('$schema');
    expect(schema.properties.to).toMatchObject({ type: 'string', format: 'email', maxLength: 254 });
    expect(schema.properties.fullName).toMatchObject({ type: 'string', minLength: 2, maxLength: 100 });
    expect(schema.properties.verifyUrl).toMatchObject({ type: 'string', format: 'uri', maxLength: 2048 });
  });

  it('schema lồng nhau của vé bắt buộc đúng trường và không chặn trường lạ', () => {
    const { properties, required } = openApiDocument.components.schemas.BookingConfirmationRequest;

    expect(required).toEqual(['to', 'customerName', 'bookingCode', 'totalAmountVnd', 'qrPayload']);
    expect(properties.ticket.required).toEqual(['movieTitle', 'cinemaName', 'auditoriumName', 'startsAt', 'seats']);
    expect(properties.ticket.properties.concessions.items.required).toEqual(['name', 'quantity']);
    expect(JSON.stringify(properties)).not.toContain('additionalProperties');
  });

  it('mọi $ref đều trỏ tới schema có thật trong components', () => {
    const refs = [...JSON.stringify(openApiDocument).matchAll(/"\$ref":"#\/components\/schemas\/(\w+)"/g)];

    expect(refs.length).toBeGreaterThan(0);
    for (const [, name] of refs) {
      expect(openApiDocument.components.schemas).toHaveProperty(name);
    }
  });

  it('ẩn /openapi.json khi tắt exposeOpenApi (production)', async () => {
    const res = await request(createApp({ exposeOpenApi: false })).get('/openapi.json');

    expect(res.status).toBe(404);
  });
});
