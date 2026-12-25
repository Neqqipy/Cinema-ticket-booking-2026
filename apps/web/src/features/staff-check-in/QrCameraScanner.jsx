import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Loader2, ScanLine } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const SCAN_INTERVAL_MS = 180;
const DUPLICATE_SCAN_COOLDOWN_MS = 2500;

function mapCameraErrorMessage(err) {
  const name = err?.name ?? '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Trình duyệt đã từ chối quyền camera. Vui lòng cấp quyền hoặc dùng ô nhập mã đặt chỗ dự phòng.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Không tìm thấy camera khả dụng trên thiết bị. Hãy dùng ô nhập mã hoặc máy quét cầm tay.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Camera đang được ứng dụng khác sử dụng. Vui lòng đóng ứng dụng đó rồi thử lại.';
  }
  return 'Không thể khởi động camera (yêu cầu HTTPS hoặc localhost). Hãy dùng ô nhập mã dự phòng.';
}

async function createQrDecoder() {
  if (typeof window !== 'undefined' && typeof window.BarcodeDetector === 'function') {
    try {
      const supported =
        typeof window.BarcodeDetector.getSupportedFormats === 'function'
          ? await window.BarcodeDetector.getSupportedFormats()
          : ['qr_code'];
      if (supported.includes('qr_code')) {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        return async (video, canvas) => {
          const results = await detector.detect(video);
          const first = results?.find((item) => typeof item?.rawValue === 'string' && item.rawValue.trim());
          if (first) {
            return first.rawValue.trim();
          }
          if (!canvas) return null;
          return null;
        };
      }
    } catch {
      // Fallback sang jsQR nếu BarcodeDetector khởi tạo thất bại trên trình duyệt.
    }
  }

  const { default: jsQR } = await import('jsqr');
  return async (video, canvas) => {
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height || !canvas) {
      return null;
    }
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      return null;
    }
    ctx.drawImage(video, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    const decoded = jsQR(imageData.data, width, height, { inversionAttempts: 'dontInvert' });
    return decoded?.data ? decoded.data.trim() : null;
  };
}

/**
 * Khung quét mã QR qua camera thiết bị (tùy chọn bật/tắt, hỗ trợ BarcodeDetector và fallback jsQR).
 */
export function QrCameraScanner({ onScan, isBusy = false }) {
  const [cameraState, setCameraState] = useState('idle'); // 'idle' | 'starting' | 'active' | 'error'
  const [cameraError, setCameraError] = useState('');

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const mountedRef = useRef(true);
  const lastScannedRef = useRef({ value: '', at: 0 });
  const isBusyRef = useRef(isBusy);
  const onScanRef = useRef(onScan);

  useEffect(() => {
    isBusyRef.current = isBusy;
  }, [isBusy]);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  const stopCamera = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (mountedRef.current) {
      setCameraState('idle');
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) {
          track.stop();
        }
      }
    };
  }, []);

  const startCamera = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('Trình duyệt không hỗ trợ truy cập camera. Hãy dùng ô nhập mã đặt chỗ bên trên.');
      setCameraState('error');
      return;
    }

    setCameraError('');
    setCameraState('starting');

    try {
      const [stream, decodeFrame] = await Promise.all([
        navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        }),
        createQrDecoder(),
      ]);

      if (!mountedRef.current) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        return;
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }

      setCameraState('active');

      const scanLoop = async () => {
        if (!mountedRef.current || !streamRef.current) {
          return;
        }
        const video = videoRef.current;
        if (video && video.readyState >= 2 && !isBusyRef.current) {
          try {
            const rawValue = await decodeFrame(video, canvasRef.current);
            if (rawValue) {
              const now = Date.now();
              const isDuplicate =
                lastScannedRef.current.value === rawValue &&
                now - lastScannedRef.current.at < DUPLICATE_SCAN_COOLDOWN_MS;
              if (!isDuplicate) {
                lastScannedRef.current = { value: rawValue, at: now };
                onScanRef.current?.(rawValue);
              }
            }
          } catch {
            // Bỏ qua lỗi giải mã từng khung hình và tiếp tục quét khung kế tiếp.
          }
        }
        if (mountedRef.current && streamRef.current) {
          timerRef.current = setTimeout(scanLoop, SCAN_INTERVAL_MS);
        }
      };

      timerRef.current = setTimeout(scanLoop, SCAN_INTERVAL_MS);
    } catch (err) {
      if (!mountedRef.current) {
        return;
      }
      stopCamera();
      setCameraError(mapCameraErrorMessage(err));
      setCameraState('error');
    }
  }, [stopCamera]);

  const isRunning = cameraState === 'starting' || cameraState === 'active';

  return (
    <div className="space-y-3 rounded-xl border border-dashed border-border bg-secondary/35 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
          <ScanLine className="size-4 text-primary" aria-hidden="true" />
          <span>Quét mã QR bằng camera</span>
        </div>

        <Button
          type="button"
          variant={isRunning ? 'outline' : 'secondary'}
          size="sm"
          className="h-11 min-w-[10.5rem] px-4 text-sm font-semibold"
          onClick={isRunning ? stopCamera : startCamera}
          disabled={cameraState === 'starting'}
        >
          {cameraState === 'starting' ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              <span>Đang mở camera...</span>
            </>
          ) : isRunning ? (
            <>
              <CameraOff className="size-4" aria-hidden="true" />
              <span>Tắt camera</span>
            </>
          ) : (
            <>
              <Camera className="size-4" aria-hidden="true" />
              <span>Bật camera quét QR</span>
            </>
          )}
        </Button>
      </div>

      <div
        className={cn('relative overflow-hidden rounded-lg border border-border bg-zinc-950', !isRunning && 'hidden')}
      >
        <video
          ref={videoRef}
          muted
          playsInline
          aria-label="Khung hình camera quét mã QR vé"
          className="aspect-video w-full object-cover"
        />
        <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
          <div className="size-40 rounded-2xl border-2 border-primary/85 shadow-[0_0_0_9999px_rgba(9,9,11,0.38)] sm:size-44" />
        </div>
        <div className="absolute inset-x-0 bottom-0 bg-zinc-950/75 px-3 py-1.5 text-center text-xs font-medium text-white">
          {isBusy ? 'Đang xác thực vé...' : 'Đưa mã QR vào giữa khung hình để soát vé tự động'}
        </div>
      </div>

      {cameraState === 'error' && cameraError ? (
        <p role="alert" className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground">
          {cameraError}
        </p>
      ) : null}

      {cameraState === 'idle' ? (
        <p className="text-xs leading-relaxed text-muted-foreground">
          Nếu thiết bị không có camera hoặc dùng máy quét cầm tay USB, nhân viên quét/nhập trực tiếp vào ô mã phía trên.
        </p>
      ) : null}
    </div>
  );
}
