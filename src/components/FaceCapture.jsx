import { useEffect, useRef, useState } from 'react';
import { getFaceDescriptor, loadFaceModels } from '../lib/face.js';

function captureFrame(videoEl) {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = videoEl.videoWidth || 640;
    canvas.height = videoEl.videoHeight || 480;
    canvas.getContext('2d').drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } catch {
    return null;
  }
}

function descriptorDist(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Kamera orqali yuzni skanerlaydi va onScan(descriptor, imageDataUrl) ni chaqiradi.
 * onScan muvaffaqiyatli tugasa, "success" holati ko'rsatiladi.
 * fullscreen: boshlanganda butun ekranqoplab ochiladi.
 * continuous: muvaffaqiyatdan keyin kamera to'xtamay, keyingi yuzni skanerlashda davom etadi.
 */
export default function FaceCapture({
  onScan,
  buttonLabel = 'Face ID skanerlash',
  autoStart = false,
  fullscreen = false,
  continuous = false,
}) {
  const rootRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const stopRef = useRef(false);
  const lastMatchedRef = useRef(null);
  const [status, setStatus] = useState('idle'); // idle | scanning | success | error
  const [message, setMessage] = useState('');
  const [fsActive, setFsActive] = useState(false);

  const stopCamera = () => {
    stopRef.current = true;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const exitFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };

  const stopAll = () => {
    stopCamera();
    exitFullscreen();
    setFsActive(false);
    setStatus('idle');
    setMessage('');
  };

  useEffect(() => stopCamera, []);

  useEffect(() => {
    if (!fsActive) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') stopAll();
    };
    const onFsChange = () => {
      // Brauzer o'zi to'liq ekrandan chiqsa (Esc), skanerlashni ham to'xtatamiz
      if (!document.fullscreenElement) stopAll();
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fsActive]);

  const start = async () => {
    setStatus('scanning');
    setMessage('Kamera ochilmoqda...');
    stopRef.current = false;
    lastMatchedRef.current = null;
    if (fullscreen) {
      setFsActive(true);
      try {
        await rootRef.current?.requestFullscreen?.();
      } catch {
        // Brauzer ruxsat bermasa, qatlam baribir butun ekranni qoplaydi
      }
    }
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Brauzer kamerani qo\'llab-quvvatlamaydi');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: 'user' },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setMessage('Model yuklanmoqda...');
      await loadFaceModels();

      while (!stopRef.current) {
        setStatus('scanning');
        setMessage('Yuzingizni kameraga to\'g\'rilab qarating...');

        const startedAt = Date.now();
        let descriptor = null;
        let missStart = 0;
        while (!stopRef.current && Date.now() - startedAt < 20000) {
          if (videoRef.current && videoRef.current.readyState >= 2) {
            try {
              descriptor = await getFaceDescriptor(videoRef.current);
            } catch {
              descriptor = null;
            }
            if (descriptor) break;
          }
          // Yuz uzoq ko'rinmasa, oldingi qayd etilgan shaxs yana skanerlanishi mumkin
          if (!missStart) missStart = Date.now();
          else if (Date.now() - missStart > 2000) lastMatchedRef.current = null;
          await sleep(250);
        }
        if (stopRef.current) return;
        if (!descriptor) {
          if (!continuous) {
            setStatus('error');
            setMessage('Yuz topilmadi. Yorug\'roq joyda qayta urinib ko\'ring.');
            stopCamera();
            setFsActive(false);
            exitFullscreen();
            return;
          }
          lastMatchedRef.current = null;
          setMessage('Yuz topilmadi. Qayta urinilmoqda...');
          await sleep(400);
          continue;
        }

        // Xuddi shu odam hali ham kamerada turgan bo'lsa, qayta yozmaymiz
        if (continuous && lastMatchedRef.current && descriptorDist(descriptor, lastMatchedRef.current) < 0.45) {
          setStatus('scanning');
          setMessage('Bu odam qayd etildi. Keyingi o\'quvchini kuting...');
          await sleep(400);
          continue;
        }

        setMessage('Yuz aniqlandi. Tekshirilmoqda...');
        const image = videoRef.current ? captureFrame(videoRef.current) : null;
        let result;
        try {
          result = await onScan(descriptor, image);
        } catch (err) {
          if (!continuous) {
            stopCamera();
            setStatus('error');
            setMessage(String(err.message || err));
            setFsActive(false);
            exitFullscreen();
            return;
          }
          setStatus('error');
          setMessage(String(err.message || err) || 'Xatolik. Qayta urinilmoqda...');
          await sleep(1500);
          continue;
        }
        if (stopRef.current) return;

        const ok = result !== false;
        if (ok) {
          lastMatchedRef.current = descriptor;
          setStatus('success');
          setMessage(typeof result === 'string' && result ? result : 'Face ID muvaffaqiyatli!');
        } else {
          setStatus('error');
          setMessage('Yuz mos kelmadi.');
        }

        if (!continuous) {
          stopCamera();
          if (fullscreen) {
            // Natijani ko'rsatish uchun qisqa vaqt to'liq ekranda qoldiramiz
            setTimeout(() => {
              exitFullscreen();
              setFsActive(false);
            }, 1800);
          }
          return;
        }
        await sleep(ok ? 1800 : 1200);
        if (stopRef.current) return;
      }
    } catch (err) {
      stopCamera();
      setStatus('error');
      const m = String(err.message || err);
      setMessage(
        m.includes('NotAllowed') || m.includes('Permission')
          ? 'Kameraga ruxsat berilmadi. Brauzer sozlamalaridan kamera ruxsatini yoqing.'
          : m
      );
      setFsActive(false);
      exitFullscreen();
    }
  };

  useEffect(() => {
    if (autoStart) start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  return (
    <div
      ref={rootRef}
      className={`face-capture ${fsActive ? 'face-fs' : ''}`}
    >
      {fsActive && (
        <div className="face-fs-head">
          <span>Davomat qilish</span>
          <button type="button" className="btn face-fs-close" onClick={stopAll}>Chiqish ✕</button>
        </div>
      )}
      <div className={`face-video-wrap ${status === 'scanning' ? 'active' : ''}`}>
        <video ref={videoRef} playsInline muted />
        {status !== 'scanning' && (
          <div className="face-placeholder">
            <div className="face-icon">🙂</div>
            {status === 'success' && <div className="face-success">✓ Face ID aniqlandi</div>}
          </div>
        )}
        {status === 'scanning' && <div className="face-frame" />}
      </div>
      {message && <div className={`face-msg ${status}`}>{message}</div>}
      {!fsActive && (
        <button type="button" className="btn primary full" onClick={start} disabled={status === 'scanning'}>
          {status === 'scanning' ? 'Skanerlanmoqda...' : status === 'success' ? 'Qayta skanerlash' : buttonLabel}
        </button>
      )}
    </div>
  );
}
