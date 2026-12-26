'use client';

import { useCallback, useRef } from 'react';

// Cricket sound effects using Web Audio API (no external files needed)
export function useSoundEffects() {
  const audioContextRef = useRef<AudioContext | null>(null);

  const getAudioContext = useCallback(() => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    return audioContextRef.current;
  }, []);

  const playTone = useCallback((frequency: number, duration: number, type: OscillatorType = 'sine', volume: number = 0.3) => {
    try {
      const ctx = getAudioContext();
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);

      oscillator.frequency.value = frequency;
      oscillator.type = type;
      gainNode.gain.setValueAtTime(volume, ctx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + duration);

      oscillator.start(ctx.currentTime);
      oscillator.stop(ctx.currentTime + duration);
    } catch {
      // Audio not available
    }
  }, [getAudioContext]);

  const playFour = useCallback(() => {
    // Two quick ascending tones
    playTone(523, 0.15, 'square', 0.2);
    setTimeout(() => playTone(659, 0.2, 'square', 0.2), 100);
  }, [playTone]);

  const playSix = useCallback(() => {
    // Three ascending triumphant tones
    playTone(523, 0.1, 'square', 0.25);
    setTimeout(() => playTone(659, 0.1, 'square', 0.25), 80);
    setTimeout(() => playTone(784, 0.3, 'square', 0.25), 160);
  }, [playTone]);

  const playWicket = useCallback(() => {
    // Dramatic descending tone
    playTone(600, 0.15, 'sawtooth', 0.2);
    setTimeout(() => playTone(400, 0.15, 'sawtooth', 0.2), 120);
    setTimeout(() => playTone(250, 0.3, 'sawtooth', 0.15), 240);
  }, [playTone]);

  const playDot = useCallback(() => {
    // Soft click
    playTone(300, 0.05, 'sine', 0.1);
  }, [playTone]);

  return { playFour, playSix, playWicket, playDot };
}
