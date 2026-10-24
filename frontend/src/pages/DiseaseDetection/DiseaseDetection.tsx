import React, { useEffect, useRef, useState } from 'react';
import { useIonRouter, useIonViewWillEnter } from '@ionic/react';
import Footer from '../../components/Footer';
import PageHeader from '../../components/PageHeader';
import API, { apiError } from '../../services/api';
import { timeAgo } from '../../utils/format';
import './DiseaseDetection.css';

export const LAST_RESULT_KEY = 'fa:lastDiseaseResult';

interface Scan {
  _id: string;
  disease: string;
  crop?: string;
  severity?: string;
  confidence?: number;
  healthy?: boolean;
  createdAt: string;
}

const TIPS = [
  { icon: '☀️', text: 'Use natural daylight — avoid flash and harsh shadows' },
  { icon: '🍃', text: 'Fill the frame with one affected leaf' },
  { icon: '🎯', text: 'Keep the camera steady so spots are sharp' },
  { icon: '🔍', text: 'Show both healthy and diseased parts of the leaf' },
];

/** Downscales the photo to a small JPEG data URL so the report can be restored after a refresh */
const toPreview = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 720 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read this image'));
    };
    img.src = url;
  });

const DiseaseDetection: React.FC = () => {
  const router = useIonRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState<Scan[]>([]);

  const loadHistory = () =>
    API.get<Scan[]>('/disease/history')
      .then((r) => setHistory(r.data))
      .catch(() => undefined);

  useEffect(() => {
    loadHistory();
  }, []);

  useIonViewWillEnter(() => {
    loadHistory();
  });

  const pick = (capture: boolean) => {
    const input = fileInputRef.current;
    if (!input) return;
    if (capture) input.setAttribute('capture', 'environment');
    else input.removeAttribute('capture');
    input.value = '';
    input.click();
  };

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setError('');
    if (!/^image\/(jpe?g|png|webp)$/i.test(file.type)) {
      setError('Please choose a JPG, PNG or WebP photo.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('This photo is larger than 15 MB. Please choose a smaller one.');
      return;
    }

    let image = '';
    try {
      image = await toPreview(file);
      setPreview(image);
    } catch (e) {
      setError((e as Error).message);
      return;
    }

    const formData = new FormData();
    formData.append('image', file);

    try {
      setAnalyzing(true);
      const res = await API.post('/disease/detect', formData, { timeout: 60000 });
      const result = { ...(res.data as object), image, scannedAt: new Date().toISOString() };
      sessionStorage.setItem(LAST_RESULT_KEY, JSON.stringify(result));
      router.push('/disease-result', 'forward');
      setPreview('');
    } catch (err) {
      setError(apiError(err, 'Detection failed. Please try another photo.'));
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="fa-page dd-page">
      <PageHeader title="Disease Detection" subtitle="AI leaf scan for 38 crop diseases" />

      <div className="fa-container fa-container-narrow">
        <section className="fa-card dd-upload">
          {preview ? (
            <div className="dd-preview">
              <img src={preview} alt="Selected leaf" />
              {analyzing && (
                <div className="dd-scanning">
                  <div className="dd-scanline" />
                  <span className="fa-spinner" />
                  <span>Analysing leaf…</span>
                </div>
              )}
            </div>
          ) : (
            <div className="dd-drop">
              <div className="dd-drop-icon">🌿</div>
              <h2 className="dd-title">Scan a crop leaf</h2>
              <p className="dd-sub">Take a clear photo of an affected leaf. The AI identifies the disease and suggests treatment.</p>
            </div>
          )}

          {error && (
            <div className="fa-alert error dd-error">
              <span>⚠️</span>
              <div>{error}</div>
            </div>
          )}

          <div className="dd-buttons">
            <button type="button" className="fa-btn fa-btn-primary" onClick={() => pick(true)} disabled={analyzing}>
              📷 Take photo
            </button>
            <button type="button" className="fa-btn fa-btn-outline" onClick={() => pick(false)} disabled={analyzing}>
              🖼️ Upload from gallery
            </button>
          </div>

          <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFile} hidden />
        </section>

        <div className="fa-section-title">Tips for an accurate result</div>
        <div className="dd-tips">
          {TIPS.map((t) => (
            <div key={t.text} className="dd-tip">
              <span className="dd-tip-icon">{t.icon}</span>
              <span>{t.text}</span>
            </div>
          ))}
        </div>

        {history.length > 0 && (
          <>
            <div className="fa-section-title">Your recent scans</div>
            <div className="fa-card dd-history">
              {history.slice(0, 8).map((s) => (
                <div key={s._id} className="dd-history-row">
                  <span className={`dd-history-dot ${s.healthy ? 'ok' : /severe/i.test(s.severity || '') ? 'bad' : 'warn'}`} />
                  <div className="dd-history-body">
                    <span className="dd-history-name">{s.disease}</span>
                    <span className="dd-history-meta">
                      {[s.crop, s.severity && !s.healthy ? `${s.severity} severity` : null, timeAgo(s.createdAt)].filter(Boolean).join(' · ')}
                    </span>
                  </div>
                  {s.confidence !== undefined && <span className="fa-badge">{Math.round(s.confidence)}%</span>}
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      <Footer />
    </div>
  );
};

export default DiseaseDetection;
