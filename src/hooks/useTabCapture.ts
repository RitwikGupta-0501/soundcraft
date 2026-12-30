import { useCallback, useRef, useState } from 'react';

export type CaptureState = 'idle' | 'recording' | 'decoding' | 'error';

interface UseTabCaptureOptions {
  decodeArrayBuffer: (data: ArrayBuffer) => Promise<AudioBuffer>;
  onCaptured: (buffer: AudioBuffer, suggestedTitle: string) => Promise<void> | void;
  maxSeconds?: number;
}

/**
 * Captures audio from another browser tab via getDisplayMedia + MediaRecorder
 * (works with YouTube, Spotify Web, SoundCloud, etc. — 100% client-side, zero backend).
 */
export function useTabCapture({
  decodeArrayBuffer,
  onCaptured,
  maxSeconds = 12,
}: UseTabCaptureOptions) {
  const [state, setState] = useState<CaptureState>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState('');

  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const cleanup = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
  }, []);

  const stopCapture = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
    } else {
      cleanup();
      setState('idle');
    }
  }, [cleanup]);

  const startCapture = useCallback(async () => {
    setError('');
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setError('Tab audio capture is not supported in this browser.');
      setState('error');
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });

      const audioTracks = displayStream.getAudioTracks();
      if (audioTracks.length === 0) {
        displayStream.getTracks().forEach((t) => t.stop());
        setError('No audio track shared — check "Also share tab audio" in the picker.');
        setState('error');
        return;
      }

      // Stop video track immediately once we have the audio track
      displayStream.getVideoTracks().forEach((t) => t.stop());
      const audioStream = new MediaStream(audioTracks);
      streamRef.current = audioStream;
      chunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';
      const recorder = mimeType ? new MediaRecorder(audioStream, { mimeType }) : new MediaRecorder(audioStream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const blobs = [...chunksRef.current];
        cleanup();
        if (blobs.length === 0) {
          setState('idle');
          return;
        }
        setState('decoding');
        try {
          const blob = new Blob(blobs, { type: recorder.mimeType || 'audio/webm' });
          const ab = await blob.arrayBuffer();
          const decoded = await decodeArrayBuffer(ab);
          setState('idle');
          setElapsedSec(0);
          await onCaptured(decoded, 'Captured Track');
        } catch {
          setError('Could not decode captured tab audio.');
          setState('error');
        }
      };

      recorder.start(250);
      setState('recording');
      setElapsedSec(0);

      const startedAt = performance.now();
      timerRef.current = window.setInterval(() => {
        const sec = Math.floor((performance.now() - startedAt) / 1000);
        setElapsedSec(sec);
        if (sec >= maxSeconds) {
          stopCapture();
        }
      }, 250);
    } catch {
      cleanup();
      setState('idle');
    }
  }, [cleanup, decodeArrayBuffer, maxSeconds, onCaptured, stopCapture]);

  return {
    state,
    elapsedSec,
    maxSeconds,
    error,
    startCapture,
    stopCapture,
  };
}
