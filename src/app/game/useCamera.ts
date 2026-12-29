// Framkameran via getUserMedia. Status 'failed' betyder att filvalet (input capture) ska användas.
import { useEffect, useRef, useState } from 'react';

export type CameraStatus = 'starting' | 'live' | 'failed';

export function useCamera(active: boolean): { videoRef: React.RefObject<HTMLVideoElement | null>; status: CameraStatus } {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<CameraStatus>('starting');

  useEffect(() => {
    if (!active) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('failed');
      return;
    }
    let stream: MediaStream | null = null;
    let alive = true;
    setStatus('starting');
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false })
      .then(async (s) => {
        if (!alive) return s.getTracks().forEach((tr) => tr.stop());
        stream = s;
        const v = videoRef.current;
        if (!v) return;
        v.srcObject = s;
        await v.play();
        setStatus('live');
      })
      .catch(() => alive && setStatus('failed'));
    return () => {
      alive = false;
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, [active]);

  return { videoRef, status };
}
