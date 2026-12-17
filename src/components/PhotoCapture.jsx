import { useEffect, useRef, useState } from 'react';

function dataUrlToFile(dataUrl, name = 'photo.jpg') {
  const [meta, b64] = dataUrl.split(',');
  const mime = (meta.match(/data:(.*?);/) || [])[1] || 'image/jpeg';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], name, { type: mime });
}

/**
 * Kamera orqali rasm olish yoki fayldan rasm yuklash.
 * onPhoto(file) ni chaqiradi.
 */
export default function PhotoCapture({ onPhoto, label = 'Rasm olish' }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [camera, setCamera] = useState(false);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCamera(false);
  };

  useEffect(() => stopCamera, []);

  const openCamera = async () => {
    setError('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Brauzer kamerani qo'llab-quvvatlamaydi");
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: 'user' },
        audio: false,
      });
      streamRef.current = stream;
      setCamera(true);
      setTimeout(async () => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      }, 50);
    } catch (err) {
      const m = String(err.message || err);
      setError(
        m.includes('NotAllowed') || m.includes('Permission')
          ? 'Kameraga ruxsat berilmadi. Brauzer sozlamalaridan ruxsatni yoqing.'
          : m
      );
    }
  };

  const takePhoto = () => {
    const v = videoRef.current;
    if (!v) return;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth || 640;
    canvas.height = v.videoHeight || 480;
    canvas.getContext('2d').drawImage(v, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    const file = dataUrlToFile(dataUrl, 'photo.jpg');
    setPreview(dataUrl);
    onPhoto(file);
    stopCamera();
  };

  const pickFile = (e) => {
    const file = e.target.files?.[0] || null;
    if (!file) return;
    setPreview(URL.createObjectURL(file));
    onPhoto(file);
  };

  return (
    <div className="photo-capture">
      {camera && (
        <div className="photo-camera">
          <video ref={videoRef} playsInline muted />
          <div className="photo-camera-actions">
            <button type="button" className="btn primary" onClick={takePhoto}>📸 Rasmga olish</button>
            <button type="button" className="btn ghost" onClick={stopCamera}>Bekor qilish</button>
          </div>
        </div>
      )}
      {preview && !camera && <img className="photo-preview" src={preview} alt="Rasm" />}
      <div className="photo-actions">
        {!camera && (
          <button type="button" className="btn ghost" onClick={openCamera}>📷 {label}</button>
        )}
        <label className="btn ghost photo-upload">
          📎 Rasm yuklash
          <input type="file" accept="image/*" onChange={pickFile} />
        </label>
      </div>
      {error && <div className="alert error">{error}</div>}
    </div>
  );
}
