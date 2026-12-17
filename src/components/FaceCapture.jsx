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

/**
 * Kamera orqali yuzni skanerlaydi va onScan(descriptor, imageDataUrl) ni chaqiradi.
 * onScan muvaffaqiyatli tugasa, "success" holati ko'rsatiladi.
 */
export default function FaceCapture({ onScan, buttonLabel = 'Face ID skanerlash', autoStart = false }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const stopRef = useRef(false);
  const [status, setStatus] = useState('idle'); // idle | scanning | success | error
  const [message, setMessage] = useState('');

  const stopCamera = () => {
    stopRef.current = true;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => stopCamera, []);

  const start = async () => {
    setStatus('scanning');
    setMessage('Kamera ochilmoqda...');
    stopRef.current = false;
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
      setMessage('Yuzingizni kameraga to\'g\'rilab qarating...');

      const startedAt = Date.now();
      let descriptor = null;
      while (!stopRef.current && Date.now() - startedAt < 20000) {
        if (videoRef.current && videoRef.current.readyState >= 2) {
          try {
            descriptor = await getFaceDescriptor(videoRef.current);
          } catch {
            descriptor = null;
          }
          if (descriptor) break;
        }
        await new Promise((r) => setTimeout(r, 250));
      }
      if (stopRef.current) return;
      if (!descriptor) {
        setStatus('error');
        setMessage('Yuz topilmadi. Yorug\'roq joyda qayta urinib ko\'ring.');
        stopCamera();
        return;
      }
      setMessage('Yuz aniqlandi. Tekshirilmoqda...');
      const image = videoRef.current ? captureFrame(videoRef.current) : null;
      const result = await onScan(descriptor, image);
      stopCamera();
      if (result === false) {
        setStatus('error');
        setMessage('Yuz mos kelmadi.');
      } else {
        setStatus('success');
        setMessage('Face ID muvaffaqiyatli!');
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
    }
  };

  useEffect(() => {
    if (autoStart) start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  return (
    <div className="face-capture">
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
      <button type="button" className="btn primary full" onClick={start} disabled={status === 'scanning'}>
        {status === 'scanning' ? 'Skanerlanmoqda...' : status === 'success' ? 'Qayta skanerlash' : buttonLabel}
      </button>
    </div>
  );
}
