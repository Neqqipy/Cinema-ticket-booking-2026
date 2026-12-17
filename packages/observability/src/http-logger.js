import { pinoHttp } from 'pino-http';
import { sanitizeUrl } from './logger.js';
import { REQUEST_ID_HEADER, resolveRequestId, runWithRequestContext } from './request-context.js';

const pathOf = (url = '') => url.split('?', 1)[0];

function levelFor(_req, res, err) {
  if (err || res.statusCode >= 500) return 'error';
  if (res.statusCode >= 400) return 'warn';
  return 'info';
}

/**
 * Middleware Express: gắn `x-request-id` (dùng lại mã nhận được hoặc sinh mới), trả lại mã đó
 * trong header phản hồi, ghi 1 dòng log JSON khi request kết thúc, đồng thời mở ngữ cảnh
 * AsyncLocalStorage để `getRequestId()`, `getLogger()` và HTTP client đọc được mã.
 *
 * Sau middleware này: `req.id` là mã truy vết, `req.log` là logger đã gắn `requestId`.
 *
 * @param {object} options
 * @param {import('pino').Logger} options.logger Logger tạo bởi `createLogger`
 * @param {string[]} [options.ignorePaths] Đường dẫn không ghi log tự động (mặc định health check)
 */
export function requestLogger({ logger, ignorePaths = ['/health'] }) {
  if (!logger) throw new TypeError('requestLogger cần logger (tạo bằng createLogger)');

  const httpLogger = pinoHttp({
    logger,
    quietReqLogger: true,
    customAttributeKeys: { reqId: 'requestId' },
    genReqId(req, res) {
      const id = resolveRequestId(req.headers[REQUEST_ID_HEADER]);
      res.setHeader(REQUEST_ID_HEADER, id);
      return id;
    },
    autoLogging: { ignore: (req) => ignorePaths.includes(pathOf(req.url)) },
    customLogLevel: levelFor,
    serializers: {
      req(req) {
        req.url = sanitizeUrl(req.url);
        return req;
      },
    },
  });

  return function requestLoggerMiddleware(req, res, next) {
    httpLogger(req, res, () => runWithRequestContext({ requestId: req.id, logger: req.log }, next));
  };
}
