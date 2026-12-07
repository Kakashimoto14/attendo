import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';

const scanIntervalMs = 200;

function cameraErrorMessage(error) {
  switch (error?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Camera access was blocked. Allow camera access for this site in your browser settings, then try again.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No camera was found on this device.';
    case 'NotReadableError':
      return 'The camera is being used by another app. Close it and try again.';
    default:
      return 'The camera could not be started. Try again or use another browser.';
  }
}

// Reads QR codes from the device camera. Uses the native BarcodeDetector where the
// browser provides it and falls back to jsQR (pure JavaScript) everywhere else.
export function QrScanner({ onDetected, paused = false }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const onDetectedRef = useRef(onDetected);
  const pausedRef = useRef(paused);
  const [status, setStatus] = useState({ state: 'starting', message: '' });

  onDetectedRef.current = onDetected;
  pausedRef.current = paused;

  useEffect(() => {
    let stream = null;
    let timerId = 0;
    let stopped = false;
    let detector = null;

    async function decodeFrame() {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || pausedRef.current) return '';
      if (detector) {
        const codes = await detector.detect(video);
        return codes[0]?.rawValue || '';
      }
      const canvas = canvasRef.current;
      const width = video.videoWidth;
      const height = video.videoHeight;
      if (!canvas || !width || !height) return '';
      const scale = Math.min(1, 640 / Math.max(width, height));
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = context.getImageData(0, 0, canvas.width, canvas.height);
      return jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' })?.data || '';
    }

    async function loop() {
      if (stopped) return;
      try {
        const value = await decodeFrame();
        if (value && !pausedRef.current) onDetectedRef.current(value);
      } catch {
        // A single unreadable frame is ignored; scanning continues.
      }
      if (!stopped) timerId = window.setTimeout(loop, scanIntervalMs);
    }

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus({
          state: 'error',
          message: window.isSecureContext
            ? 'This browser cannot open the camera. Use an up-to-date Chrome, Edge, or Safari.'
            : 'The camera requires a secure (HTTPS) connection.'
        });
        return;
      }
      try {
        if ('BarcodeDetector' in window) {
          const formats = await window.BarcodeDetector.getSupportedFormats?.();
          if (!formats || formats.includes('qr_code')) {
            detector = new window.BarcodeDetector({ formats: ['qr_code'] });
          }
        }
      } catch {
        detector = null;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }
        });
        if (stopped) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        const video = videoRef.current;
        video.srcObject = stream;
        await video.play();
        setStatus({ state: 'scanning', message: '' });
        loop();
      } catch (error) {
        if (!stopped) setStatus({ state: 'error', message: cameraErrorMessage(error) });
      }
    }

    start();
    return () => {
      stopped = true;
      window.clearTimeout(timerId);
      stream?.getTracks().forEach(track => track.stop());
    };
  }, []);

  return (
    <div className="student-scanner">
      <div className="student-scanner-frame">
        <video ref={videoRef} muted playsInline aria-label="Camera preview for scanning the attendance QR code" />
        {status.state === 'scanning' && <span className="student-scanner-target" aria-hidden="true" />}
        {status.state === 'starting' && <p className="student-scanner-note" role="status">Starting camera…</p>}
      </div>
      <canvas ref={canvasRef} hidden />
      {status.state === 'error' && <p className="form-note is-error" role="alert">{status.message}</p>}
    </div>
  );
}
