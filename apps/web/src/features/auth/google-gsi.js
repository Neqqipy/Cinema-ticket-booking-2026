const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

let gsiScriptPromise = null;

export function getGoogleClientId() {
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();
}

/** Tải script Google Identity Services một lần duy nhất khi người dùng bấm đăng nhập Google. */
export function loadGoogleIdentityScript() {
  if (globalThis.google?.accounts?.oauth2?.initCodeClient) {
    return Promise.resolve(globalThis.google);
  }
  if (gsiScriptPromise) return gsiScriptPromise;

  gsiScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(globalThis.google), { once: true });
      existing.addEventListener(
        'error',
        () => {
          gsiScriptPromise = null;
          reject(new Error('Không thể tải dịch vụ đăng nhập Google. Vui lòng thử lại.'));
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (globalThis.google?.accounts?.oauth2?.initCodeClient) {
        resolve(globalThis.google);
      } else {
        gsiScriptPromise = null;
        reject(new Error('Dịch vụ đăng nhập Google chưa sẵn sàng. Vui lòng thử lại.'));
      }
    };
    script.onerror = () => {
      script.remove();
      gsiScriptPromise = null;
      reject(new Error('Không thể tải dịch vụ đăng nhập Google. Vui lòng kiểm tra kết nối mạng.'));
    };
    document.head.appendChild(script);
  });

  return gsiScriptPromise;
}

/**
 * Mở cửa sổ bật lên Google OAuth 2.0 (`ux_mode: 'popup'`, `redirect_uri: 'postmessage'`)
 * và trả về mã ủy quyền `code` để backend xác thực.
 */
export async function requestGoogleAuthCode(clientId) {
  const google = await loadGoogleIdentityScript();
  const initCodeClient = google?.accounts?.oauth2?.initCodeClient;
  if (typeof initCodeClient !== 'function') {
    throw new Error('Dịch vụ đăng nhập Google chưa sẵn sàng. Vui lòng thử lại.');
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      fn(value);
    };

    const client = initCodeClient({
      client_id: clientId,
      scope: 'openid email profile',
      ux_mode: 'popup',
      callback: (response) => {
        if (response?.code) {
          finish(resolve, response.code);
          return;
        }
        if (response?.error === 'access_denied') {
          finish(reject, new Error('Bạn đã hủy đăng nhập bằng Google.'));
          return;
        }
        finish(reject, new Error('Không thể xác thực tài khoản Google. Vui lòng thử lại.'));
      },
      error_callback: (error) => {
        if (error?.type === 'popup_closed') {
          finish(reject, new Error('Bạn đã hủy đăng nhập bằng Google.'));
          return;
        }
        if (error?.type === 'popup_failed_to_open') {
          finish(reject, new Error('Trình duyệt đang chặn cửa sổ bật lên. Vui lòng cho phép popup và thử lại.'));
          return;
        }
        finish(reject, new Error('Không thể mở cửa sổ đăng nhập Google. Vui lòng thử lại.'));
      },
    });

    client.requestCode();
  });
}
