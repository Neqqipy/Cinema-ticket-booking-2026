import { ServiceAuthError } from '@cinema/shared-schemas/s2s';
import { HttpError } from './errors.js';

/**
 * Middleware chỉ cho dịch vụ nội bộ đi qua (API key + Service Token Ed25519 đúng `scope`); sai trả 401.
 *
 * @param {ReturnType<import('@cinema/shared-schemas/s2s').createServiceAuthenticator>} serviceAuth
 * @param {string} scope
 */
export function requireService(serviceAuth, scope) {
  return async function requireServiceMiddleware(req, _res, next) {
    try {
      await serviceAuth.authenticate(req.headers, scope);
    } catch (err) {
      if (err instanceof ServiceAuthError) throw new HttpError(401, err.code, err.message);
      throw err;
    }
    next();
  };
}
