import { generateKeyPairSync } from 'node:crypto';
import {
  S2S_AUDIENCES,
  S2S_SCOPES,
  createServiceAuthenticator,
  createServiceCredentials,
} from '@cinema/shared-schemas/s2s';
import request from 'supertest';
import { createCheckoutTokens } from '../src/modules/payments/checkout-token.js';

const apiKey = 'test-internal-api-key-at-least-32-bytes';
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const ALL_SCOPES = [S2S_SCOPES.PAYMENT_READ, S2S_SCOPES.PAYMENT_WRITE, S2S_SCOPES.PAYMENT_REFUND].join(' ');

export const credentials = createServiceCredentials({ apiKey, privateKey });
export const serviceAuth = createServiceAuthenticator({ apiKey, publicKey, audience: S2S_AUDIENCES.PAYMENT });
export const checkoutTokens = createCheckoutTokens({ secret: 'test-checkout-token-secret-at-least-32-bytes' });

/** Client đóng vai Core API: mọi request kèm sẵn API key và Service Token hợp lệ. */
export async function internalClient(app, { audience = S2S_AUDIENCES.PAYMENT, scope = ALL_SCOPES } = {}) {
  return request.agent(app).set(await credentials.headers({ audience, scope }));
}
