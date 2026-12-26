import { useEffect, useState } from 'react';

/** Vẽ ảnh mã QR từ `payload` (tải `qrcode` khi cần). Trả chuỗi rỗng khi chưa có ảnh hoặc không vẽ được. */
export function useQrDataUrl(payload) {
  const [result, setResult] = useState({ payload: '', dataUrl: '' });

  useEffect(() => {
    let active = true;
    if (!payload) return undefined;

    import('qrcode')
      .then((mod) => (mod.default ?? mod).toDataURL(payload, { width: 224, margin: 2, errorCorrectionLevel: 'M' }))
      .catch(() => '')
      .then((dataUrl) => {
        if (active) setResult({ payload, dataUrl });
      });

    return () => {
      active = false;
    };
  }, [payload]);

  return payload && result.payload === payload ? result.dataUrl : '';
}
