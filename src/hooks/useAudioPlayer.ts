import { useCallback, useEffect, useRef, useState } from 'react';
import { LiveAudioFrame } from '../types';

export function useAudioPlayer() {
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const freqDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const bufferSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const activeBufferRef = useRef<AudioBuffer | null>(null);
  const startedAtRef = useRef(0);
  const offsetSecRef = useRef(0);
  const playingRef = useRef(false);

  const liveFrameRef = useRef<LiveAudioFrame>({
    bass: 0,
    mid: 0,
    treble: 0,
    energy: 0,
    beat: 0,
    currentTime: 0,
    duration: 0,
    playing: false,
  });

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const ensureAudioContext = useCallback((): AudioContext => {
    if (!audioCtxRef.current) {
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.78;
      analyser.connect(ctx.destination);
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      freqDataRef.current = new Uint8Array(analyser.frequencyBinCount);
    }
    if (audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  }, []);

  const stop = useCallback((resetOffset?: number) => {
    if (bufferSourceRef.current) {
      try {
        bufferSourceRef.current.stop();
      } catch {
        // already stopped
      }
      bufferSourceRef.current.disconnect();
      bufferSourceRef.current = null;
    }
    if (typeof resetOffset === 'number') {
      offsetSecRef.current = resetOffset;
      liveFrameRef.current.currentTime = resetOffset;
      setCurrentTime(resetOffset);
    } else if (audioCtxRef.current) {
      offsetSecRef.current = Math.min(
        activeBufferRef.current?.duration ?? 0,
        offsetSecRef.current + (audioCtxRef.current.currentTime - startedAtRef.current)
      );
    }
    playingRef.current = false;
    setIsPlaying(false);
  }, []);

  const play = useCallback(
    (fromSec?: number) => {
      const buf = activeBufferRef.current;
      if (!buf) return;
      const ctx = ensureAudioContext();
      const analyser = analyserRef.current!;

      if (bufferSourceRef.current) {
        try {
          bufferSourceRef.current.stop();
        } catch {
          // ignore
        }
        bufferSourceRef.current.disconnect();
      }

      const startOffset = Math.max(0, Math.min(buf.duration - 0.05, fromSec ?? offsetSecRef.current));
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(analyser);
      src.start(0, startOffset);

      bufferSourceRef.current = src;
      offsetSecRef.current = startOffset;
      startedAtRef.current = ctx.currentTime;
      liveFrameRef.current.currentTime = startOffset;
      liveFrameRef.current.duration = buf.duration;
      playingRef.current = true;
      setIsPlaying(true);
      setCurrentTime(startOffset);
    },
    [ensureAudioContext]
  );

  const togglePlay = useCallback(() => {
    if (playingRef.current) stop();
    else play();
  }, [play, stop]);

  const seek = useCallback(
    (targetSec: number) => {
      if (playingRef.current) {
        play(targetSec);
      } else {
        offsetSecRef.current = targetSec;
        liveFrameRef.current.currentTime = targetSec;
        setCurrentTime(targetSec);
      }
    },
    [play]
  );

  const setBuffer = useCallback(
    (buf: AudioBuffer) => {
      stop(0);
      activeBufferRef.current = buf;
      setDuration(buf.duration);
      liveFrameRef.current.duration = buf.duration;
    },
    [stop]
  );

  const decodeArrayBuffer = useCallback(
    async (data: ArrayBuffer): Promise<AudioBuffer> => {
      const ctx = ensureAudioContext();
      return await ctx.decodeAudioData(data);
    },
    [ensureAudioContext]
  );

  const decodeAudioFile = useCallback(
    async (file: File): Promise<AudioBuffer> => {
      const arrayBuf = await file.arrayBuffer();
      return await decodeArrayBuffer(arrayBuf);
    },
    [decodeArrayBuffer]
  );

  // Zero-GC frame reader invoked by the Three.js rAF loop
  const getLiveFrame = useCallback((): LiveAudioFrame => {
    const frame = liveFrameRef.current;
    const analyser = analyserRef.current;
    const bins = freqDataRef.current;
    const buf = activeBufferRef.current;

    if (playingRef.current && audioCtxRef.current && buf) {
      const elapsed = audioCtxRef.current.currentTime - startedAtRef.current;
      frame.currentTime = offsetSecRef.current + elapsed;
      frame.duration = buf.duration;
      frame.playing = true;
      if (frame.currentTime >= buf.duration) {
        stop(0);
      }
    } else {
      frame.playing = false;
    }

    if (analyser && bins && playingRef.current) {
      analyser.getByteFrequencyData(bins);
      let bass = 0;
      let mid = 0;
      let treble = 0;
      for (let i = 0; i < 12; i++) bass += bins[i];
      for (let i = 12; i < 64; i++) mid += bins[i];
      for (let i = 64; i < Math.min(180, bins.length); i++) treble += bins[i];
      const bNorm = bass / (12 * 255);
      const mNorm = mid / (52 * 255);
      const tNorm = treble / (Math.max(1, Math.min(180, bins.length) - 64) * 255);
      frame.bass = bNorm;
      frame.mid = mNorm;
      frame.treble = tNorm;
      frame.energy = bNorm * 0.45 + mNorm * 0.35 + tNorm * 0.2;
      frame.beat = Math.max(0, bNorm - 0.42) * 1.8;
    } else {
      frame.bass *= 0.9;
      frame.mid *= 0.9;
      frame.treble *= 0.9;
      frame.energy *= 0.9;
      frame.beat *= 0.85;
    }
    return frame;
  }, [stop]);

  // Sync UI scrubber softly
  useEffect(() => {
    const id = window.setInterval(() => {
      if (playingRef.current) {
        setCurrentTime(Math.min(liveFrameRef.current.duration, liveFrameRef.current.currentTime));
      }
    }, 120);
    return () => window.clearInterval(id);
  }, []);

  return {
    isPlaying,
    currentTime,
    duration,
    play,
    stop,
    togglePlay,
    seek,
    setBuffer,
    decodeArrayBuffer,
    decodeAudioFile,
    getLiveFrame,
    activeBufferRef,
  };
}
