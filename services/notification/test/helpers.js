import { generateKeyPairSync } from 'node:crypto';
import {
  S2S_AUDIENCES,
  S2S_SCOPES,
  createServiceAuthenticator,
  createServiceCredentials,
} from '@cinema/shared-schemas/s2s';
import request from 'supertest';

const apiKey = 'test-internal-api-key-at-least-32-bytes';
const { privateKey, publicKey } = generateKeyPairSync('ed25519');

export const credentials = createServiceCredentials({ apiKey, privateKey });
export const serviceAuth = createServiceAuthenticator({ apiKey, publicKey, audience: S2S_AUDIENCES.NOTIFICATION });

/** Client đóng vai Core API: mọi request kèm sẵn API key và Service Token hợp lệ. */
export async function internalClient(
  app,
  { audience = S2S_AUDIENCES.NOTIFICATION, scope = S2S_SCOPES.NOTIFICATION_SEND } = {},
) {
  return request.agent(app).set(await credentials.headers({ audience, scope }));
}
