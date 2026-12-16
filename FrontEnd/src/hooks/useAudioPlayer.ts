import { useEffect, useRef, useState, useCallback } from "react";
import { useSettings } from "../contexts/SettingsContext";
import { incrementPlayCount } from "../services/musicApi";
import type { Song } from "../types/Song";
import { toast } from "sonner";

export type RepeatMode = "off" | "one" | "all";
export type AudioEffect =
  | "none"
  | "underwater"
  | "radio"
  | "8d"
  | "bass-boost"
  | "echo"
  | "slowed-reverb"
  | "nightcore";

function createHallImpulse(
  ctx: AudioContext,
  durationSec = 2.6,
  decay = 2.4,
  attackSec = 0
): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const attackSamples = Math.min(length, Math.floor(ctx.sampleRate * attackSec));
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const attackEnv = attackSamples > 0 && i < attackSamples ? i / attackSamples : 1;
      const tailEnv = Math.pow(1 - i / length, decay);
      data[i] = (Math.random() * 2 - 1) * attackEnv * tailEnv;
    }
  }
  return impulse;
}

function fetchVoidImpulse(
  ctx: AudioContext,
  convolver: ConvolverNode,
  activeCtxRef: { current: AudioContext | null },
  stateRef: { current: 'idle' | 'loading' | 'loaded' }
) {
  if (stateRef.current !== 'idle') return;
  stateRef.current = 'loading';
  const irUrl = `${import.meta.env.BASE_URL}audio/void-ir.wav`;
  fetch(irUrl)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.arrayBuffer();
    })
    .then((arr) => ctx.decodeAudioData(arr))
    .then((decoded) => {
      if (activeCtxRef.current === ctx) {
        convolver.buffer = decoded;
        stateRef.current = 'loaded';
      }
    })
    .catch((err) => {
      console.warn("Void IR load failed, keeping synthetic fallback:", err);
      stateRef.current = 'idle';
    });
}

function setAudioPreservesPitch(audio: HTMLAudioElement, preserve: boolean) {
  const anyAudio = audio as HTMLAudioElement & {
    preservesPitch?: boolean;
    mozPreservesPitch?: boolean;
    webkitPreservesPitch?: boolean;
  };
  if ('preservesPitch' in anyAudio) anyAudio.preservesPitch = preserve;
  if ('mozPreservesPitch' in anyAudio) anyAudio.mozPreservesPitch = preserve;
  if ('webkitPreservesPitch' in anyAudio) anyAudio.webkitPreservesPitch = preserve;
}

export function useAudioPlayer(songs: { url: string; id?: number; title?: string; artist?: string; coverUrl?: string }[]) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolumeState] = useState(70);
  const [isMuted, setIsMuted] = useState(false);
  const [duration, setDuration] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>("off");
  const [audioError, setAudioError] = useState<string | null>(null);
  const [sleepTimerSeconds, setSleepTimerSeconds] = useState<number | null>(null);
  const [sleepTimerMode, setSleepTimerMode] = useState<'time' | 'end-of-track' | null>(null);
  const [playbackRate, setPlaybackRateState] = useState(() => {
    const saved = localStorage.getItem('fronto_playback_rate');
    return saved ? parseFloat(saved) : 1;
  });
  // Queue: songs to play next (session-only, not persisted)
  const [queue, setQueue] = useState<Song[]>([]);

  const { autoplay, crossfade } = useSettings();

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const previousVolumeRef = useRef(70);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const [analyserState, setAnalyserState] = useState<AnalyserNode | null>(null);
  const setupContextRef = useRef<() => void>(() => {});
  const countedSongIdRef = useRef<number | null>(null);
  const songsRef = useRef(songs);
  const indexRef = useRef(index);
  const shuffleRef = useRef(shuffle);
  const crossfadeTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const historyRef = useRef<number[]>([]);
  const nextRef = useRef<() => void>(() => {});
  const prevRef = useRef<() => void>(() => {});

  useEffect(() => { songsRef.current = songs; }, [songs]);
  useEffect(() => { indexRef.current = index; }, [index]);
  useEffect(() => { shuffleRef.current = shuffle; }, [shuffle]);

  // Equalizer State
  const [eq, setEq] = useState({ bass: 0, mid: 0, treble: 0 });
  const bassFilterRef = useRef<BiquadFilterNode | null>(null);
  const midFilterRef = useRef<BiquadFilterNode | null>(null);
  const trebleFilterRef = useRef<BiquadFilterNode | null>(null);

  // FX State
  const [activeEffect, setActiveEffectState] = useState<AudioEffect>("none");
  const activeEffectRef = useRef<AudioEffect>("none");
  const preFxRateRef = useRef<number | null>(null);
  const effectNodesRef = useRef<{
    underwater: BiquadFilterNode | null;
    radio: BiquadFilterNode | null;
    panner: StereoPannerNode | null;
    eightDLowpass: BiquadFilterNode | null;
    eightDReverb: ConvolverNode | null;
    eightDReverbGain: GainNode | null;
    bassBoost: BiquadFilterNode | null;
    voidDryGain: GainNode | null;
    voidPreDelay: DelayNode | null;
    voidHighpass: BiquadFilterNode | null;
    voidLowpass: BiquadFilterNode | null;
    voidConvolver: ConvolverNode | null;
    voidWetGain: GainNode | null;
    reverbConvolver: ConvolverNode | null;
    reverbLowpass: BiquadFilterNode | null;
    reverbWetGain: GainNode | null;
    nightcoreShelf: BiquadFilterNode | null;
  }>({
    underwater: null,
    radio: null,
    panner: null,
    eightDLowpass: null,
    eightDReverb: null,
    eightDReverbGain: null,
    bassBoost: null,
    voidDryGain: null,
    voidPreDelay: null,
    voidHighpass: null,
    voidLowpass: null,
    voidConvolver: null,
    voidWetGain: null,
    reverbConvolver: null,
    reverbLowpass: null,
    reverbWetGain: null,
    nightcoreShelf: null,
  });
  const pannerRafRef = useRef<number | null>(null);
  const voidIrStateRef = useRef<'idle' | 'loading' | 'loaded'>('idle');

  // 1. Initialize Audio Element and Context
  useEffect(() => {
    const audio = new Audio();
    audio.crossOrigin = "anonymous";
    audioRef.current = audio;

    const setupContext = () => {
      if (audioContextRef.current) return;
      try {
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        const ctx = new AudioContextClass();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;

        const bassFilter = ctx.createBiquadFilter();
        bassFilter.type = 'lowshelf';
        bassFilter.frequency.value = 250;
        bassFilter.gain.value = 0;

        const midFilter = ctx.createBiquadFilter();
        midFilter.type = 'peaking';
        midFilter.frequency.value = 1000;
        midFilter.Q.value = 1;
        midFilter.gain.value = 0;

        const trebleFilter = ctx.createBiquadFilter();
        trebleFilter.type = 'highshelf';
        trebleFilter.frequency.value = 4000;
        trebleFilter.gain.value = 0;

        // FX Nodes
        const underwater = ctx.createBiquadFilter();
        underwater.type = 'lowpass';
        underwater.frequency.value = 300;

        const radio = ctx.createBiquadFilter();
        radio.type = 'bandpass';
        radio.frequency.value = 1500;
        radio.Q.value = 1.5;

        const panner = ctx.createStereoPanner();
        const eightDLowpass = ctx.createBiquadFilter();
        eightDLowpass.type = 'lowpass';
        eightDLowpass.frequency.value = 20000;
        
        const eightDReverb = ctx.createConvolver();
        eightDReverb.buffer = createHallImpulse(ctx, 0.85, 3.2);
        const eightDReverbGain = ctx.createGain();
        eightDReverbGain.gain.value = 0.18;
        
        const bassBoost = ctx.createBiquadFilter();
        bassBoost.type = 'lowshelf';
        bassBoost.frequency.value = 150;
        bassBoost.gain.value = 15;

        const voidDryGain = ctx.createGain();
        voidDryGain.gain.value = 0.78;
        const voidPreDelay = ctx.createDelay();
        voidPreDelay.delayTime.value = 0.055; // Clearer separation before studio plate blooms
        const voidHighpass = ctx.createBiquadFilter();
        voidHighpass.type = 'highpass';
        voidHighpass.frequency.value = 140; // Keep sub-bass tight and clean
        const voidLowpass = ctx.createBiquadFilter();
        voidLowpass.type = 'lowpass';
        voidLowpass.frequency.value = 4200; // More airy studio plate presence without harshness
        const voidConvolver = ctx.createConvolver();
        voidConvolver.buffer = createHallImpulse(ctx, 3.6, 2.5, 0.055); // Instant fallback until real IR loads
        const voidWetGain = ctx.createGain();
        voidWetGain.gain.value = 0.75;
        fetchVoidImpulse(ctx, voidConvolver, audioContextRef, voidIrStateRef);

        const reverbConvolver = ctx.createConvolver();
        reverbConvolver.buffer = createHallImpulse(ctx, 2.6, 2.4);
        const reverbLowpass = ctx.createBiquadFilter();
        reverbLowpass.type = 'lowpass';
        reverbLowpass.frequency.value = 3800;
        const reverbWetGain = ctx.createGain();
        reverbWetGain.gain.value = 0.48;

        const nightcoreShelf = ctx.createBiquadFilter();
        nightcoreShelf.type = 'highshelf';
        nightcoreShelf.frequency.value = 4500;
        nightcoreShelf.gain.value = 4;

        const source = ctx.createMediaElementSource(audio);
        source.connect(bassFilter);
        bassFilter.connect(midFilter);
        midFilter.connect(trebleFilter);
        trebleFilter.connect(analyser); // Default route
        analyser.connect(ctx.destination);

        audioContextRef.current = ctx;
        analyserRef.current = analyser;
        setAnalyserState(analyser);
        bassFilterRef.current = bassFilter;
        midFilterRef.current = midFilter;
        trebleFilterRef.current = trebleFilter;
        effectNodesRef.current = { 
          underwater, radio, panner, eightDLowpass, eightDReverb, eightDReverbGain, 
          bassBoost, voidDryGain, voidPreDelay, voidHighpass, voidLowpass, voidConvolver, voidWetGain,
          reverbConvolver, reverbLowpass, reverbWetGain, nightcoreShelf
        };
      } catch (e) {
        console.error("Audio Context Error:", e);
      }
    };

    setupContextRef.current = setupContext;

    const handlePlay = () => { setPlaying(true); setAudioError(null); };
    const handlePause = () => setPlaying(false);
    const handleError = () => {
      if (!audio.src || audio.src === window.location.href || audio.src.endsWith('/')) {
        return; // Ignore error caused by emptying the src
      }
      // Ignore Abort errors (code 1) which happen when switching tracks rapidly
      if (audio.error && audio.error.code === 1) {
        return;
      }
      // Retry logic for potential Chrome CORS cache bug or stale cached media
      if (audio.error && (audio.error.code === 3 || audio.error.code === 4)) {
        if (audio.src.startsWith('http') && !audio.src.includes('?cb=')) {
          console.warn("Retrying with cache buster due to error:", audio.error);
          const separator = audio.src.includes('?') ? '&' : '?';
          audio.src = audio.src + separator + 'cb=' + Date.now();
          audio.load();
          audio.play().catch(console.error);
          return;
        }
      }

      console.error("Audio Element Error:", audio.error);
      setPlaying(false);
      setAudioError('AUDIO PLAYBACK FAILED. THE FILE MAY BE CORRUPTED OR UNSUPPORTED.');
    };
    const handleTimeUpdate = () => {
      const currentSong = songsRef.current[indexRef.current];
      // 15 Second Tracking logic for Trends
      if (
        audio.currentTime >= 15 &&
        currentSong?.id &&
        typeof currentSong.id === 'number' &&
        currentSong.id > 0 &&
        countedSongIdRef.current !== currentSong.id
      ) {
        countedSongIdRef.current = currentSong.id as number;
        incrementPlayCount(countedSongIdRef.current).catch(console.error);
      }
    };
    const handleLoadedMetadata = () => {
      setDuration(audio.duration);
    };

    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('error', handleError);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);

    return () => {
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('error', handleError);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.pause();
      audio.src = "";
      if (pannerRafRef.current) cancelAnimationFrame(pannerRafRef.current);
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        audioContextRef.current.close().catch(console.error);
      }
    };
  }, []);

  // Apply playback rate & pitch-preserve mode
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = playbackRate;
    const isPitchShiftFx = activeEffect === 'slowed-reverb' || activeEffect === 'nightcore';
    setAudioPreservesPitch(audio, !isPitchShiftFx);
  }, [playbackRate, activeEffect]);

  const setPlaybackRate = (rate: number) => {
    const clamped = Math.round(rate * 10) / 10; // round to 1 decimal
    setPlaybackRateState(clamped);
    localStorage.setItem('fronto_playback_rate', String(clamped));
    if (audioRef.current) audioRef.current.playbackRate = clamped;
  };

  // 2. Safety: Keep index in bounds and Reset tracker
  useEffect(() => {
    if (songs.length > 0 && index >= songs.length) {
      setIndex(songs.length - 1);
    }
    countedSongIdRef.current = null; // Reset tracker when song changes
  }, [songs.length, index]);

  const currentTrackUrlRef = useRef<string | null>(null);

  // 3. Handle Source / Playback state
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (songs.length === 0) {
      if (!audio.paused) audio.pause();
      audio.src = "";
      setPlaying(false);
      currentTrackUrlRef.current = null;
      return;
    }

    if (!songs[index]) return;

    const targetUrl = songs[index].url;

    // Change source only if URL changes
    if (currentTrackUrlRef.current !== targetUrl) {
      currentTrackUrlRef.current = targetUrl;
      
      const targetVol = isMuted ? 0 : volume / 100;
      audio.src = targetUrl;
      audio.load();

      if (crossfadeTimerRef.current) {
        clearInterval(crossfadeTimerRef.current);
        crossfadeTimerRef.current = null;
      }

      if (crossfade > 0 && playing) {
        audio.volume = 0;
        let fadeStep = 0;
        const fadeSteps = 10;
        const fadeInterval = (crossfade * 1000) / fadeSteps;
        crossfadeTimerRef.current = setInterval(() => {
          fadeStep++;
          if (audioRef.current) {
            audioRef.current.volume = Math.min(targetVol, (fadeStep / fadeSteps) * targetVol);
          }
          if (fadeStep >= fadeSteps && crossfadeTimerRef.current) {
            clearInterval(crossfadeTimerRef.current);
            crossfadeTimerRef.current = null;
          }
        }, fadeInterval);
      } else {
        audio.volume = targetVol;
      }
    }

    // Handle play/pause state independently
    if (playing) {
      // Only attempt to play if it's currently paused
      if (audio.paused) {
        const playPromise = audio.play();
        if (playPromise !== undefined) {
          playPromise.catch(error => {
            // Ignore AbortError caused by rapid track switching
            if (error.name !== 'AbortError') {
              console.warn("Playback prevented:", error);
              setPlaying(false);
              if (error.name === 'NotAllowedError') {
                toast.info('Brauzer avtomatik ijroni chekladi. Davom etish uchun Play tugmasini bosing.');
              }
            }
          });
        }
      }
    } else {
      if (!audio.paused) {
        audio.pause();
      }
    }

    // Media Session API - Update Metadata
    if ('mediaSession' in navigator && songs[index]) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: songs[index].title,
        artist: songs[index].artist || 'Unknown Artist',
        album: 'Fronto OS',
        artwork: [
          { src: songs[index].coverUrl || '/default-cover.png', sizes: '512x512', type: 'image/png' }
        ]
      });
    }

    return () => {
      if (crossfadeTimerRef.current) {
        clearInterval(crossfadeTimerRef.current);
        crossfadeTimerRef.current = null;
      }
    };
  }, [index, songs, playing]);

  // Media Session API - Action Handlers
  useEffect(() => {
    if ('mediaSession' in navigator) {
      navigator.mediaSession.setActionHandler('play', () => setPlaying(true));
      navigator.mediaSession.setActionHandler('pause', () => setPlaying(false));
      navigator.mediaSession.setActionHandler('previoustrack', () => {
        prevRef.current();
      });
      navigator.mediaSession.setActionHandler('nexttrack', () => {
        nextRef.current();
      });
    }
    return () => {
      if ('mediaSession' in navigator) {
        navigator.mediaSession.setActionHandler('play', null);
        navigator.mediaSession.setActionHandler('pause', null);
        navigator.mediaSession.setActionHandler('previoustrack', null);
        navigator.mediaSession.setActionHandler('nexttrack', null);
      }
    };
  }, []);


  // 4. Handle End of Track
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    // Use native looping for 'one' to avoid play/pause race conditions
    audio.loop = (repeat === 'one');

    const onEnded = () => {
      // Sleep Timer 'end-of-track' mode
      if (sleepTimerMode === 'end-of-track') {
        setPlaying(false);
        setSleepTimerMode(null);
        setSleepTimerSeconds(null);
        return;
      }

      // If repeat is 'one', native loop handles it, but just in case:
      if (repeat === 'one') return;

      if (autoplay || repeat === 'all') {
        if (songs.length > 1 || repeat === 'all') {
          nextRef.current();
        } else {
          setPlaying(false);
        }
      } else {
        setPlaying(false);
      }
    };

    audio.addEventListener('ended', onEnded);
    return () => audio.removeEventListener('ended', onEnded);
  }, [repeat, songs.length, autoplay, sleepTimerMode]);

  // 5. Volume Sync
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : volume / 100;
    }
  }, [volume, isMuted]);

  // 6. Sleep Timer countdown & soft fade-out (use refs to avoid recreating interval every second)
  const volumeRef = useRef(volume);
  const isMutedRef = useRef(isMuted);
  useEffect(() => { volumeRef.current = volume; }, [volume]);
  useEffect(() => { isMutedRef.current = isMuted; }, [isMuted]);

  useEffect(() => {
    if (sleepTimerMode !== 'time') return;

    const timer = setInterval(() => {
      setSleepTimerSeconds(prev => {
        if (prev === null || prev <= 1) {
          setPlaying(false);
          setSleepTimerMode(null);
          if (audioRef.current) audioRef.current.volume = isMutedRef.current ? 0 : volumeRef.current / 100;
          return null;
        }
        const nextSec = prev - 1;
        // Fade out in last 10 seconds
        if (nextSec <= 10 && audioRef.current && !isMutedRef.current) {
          audioRef.current.volume = Math.max(0, (volumeRef.current / 100) * (nextSec / 10));
        }
        return nextSec;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [sleepTimerMode]);

  // Public Methods
  const ensureAudioContext = useCallback(async () => {
    setupContextRef.current();
    if (audioContextRef.current?.state === 'suspended') {
      await audioContextRef.current.resume().catch(() => {});
    }
  }, []);

  const play = async () => {
    await ensureAudioContext();
    setPlaying(true);
  };

  const pause = () => setPlaying(false);

  const toggleMute = () => {
    if (isMuted) {
      setVolume(previousVolumeRef.current);
      setIsMuted(false);
    } else {
      previousVolumeRef.current = volume;
      setVolume(0);
      setIsMuted(true);
    }
  };

  const setVolume = (val: number) => {
    const v = Math.max(0, Math.min(100, val));
    setVolumeState(v);
    if (v > 0) setIsMuted(false);
  };

  const seek = (val: number) => {
    if (audioRef.current && isFinite(audioRef.current.duration)) {
      audioRef.current.currentTime = (val / 100) * audioRef.current.duration;
    }
  };

  const getRandomIndex = (currIdx: number, total: number) => {
    if (total <= 1) return 0;
    let nextIdx = Math.floor(Math.random() * total);
    if (nextIdx === currIdx) {
      nextIdx = (nextIdx + 1) % total;
    }
    return nextIdx;
  };

  const next = () => {
    if (songs.length === 0) return;
    void ensureAudioContext();
    // If there's something in the queue, play that first
    if (queue.length > 0) {
      const [nextSong, ...rest] = queue;
      setQueue(rest);
      // Find the song in the main songs array and jump to it
      const idx = songs.findIndex(s => s.id === nextSong.id);
      historyRef.current.push(index);
      if (historyRef.current.length > 50) historyRef.current.shift();
      if (idx !== -1) {
        setIndex(idx);
      } else {
        // Song not in current playlist — just advance normally
        setIndex(prev => (prev + 1) % songs.length);
      }
      setPlaying(true);
      return;
    }

    historyRef.current.push(index);
    if (historyRef.current.length > 50) historyRef.current.shift();

    if (shuffle) {
      setIndex(getRandomIndex(index, songs.length));
    } else {
      setIndex(prev => (prev + 1) % songs.length);
    }
    setPlaying(true);
  };

  const prev = () => {
    if (songs.length === 0) return;
    void ensureAudioContext();
    if (shuffle && historyRef.current.length > 0) {
      const lastIdx = historyRef.current.pop()!;
      if (lastIdx >= 0 && lastIdx < songs.length) {
        setIndex(lastIdx);
        setPlaying(true);
        return;
      }
    }
    setIndex(prev => (prev === 0 ? songs.length - 1 : prev - 1));
    setPlaying(true);
  };

  useEffect(() => {
    nextRef.current = next;
    prevRef.current = prev;
  });

  const setBass = (val: number) => {
    setupContextRef.current();
    if (bassFilterRef.current) bassFilterRef.current.gain.value = val;
    setEq(prev => ({ ...prev, bass: val }));
  };
  const setMid = (val: number) => {
    setupContextRef.current();
    if (midFilterRef.current) midFilterRef.current.gain.value = val;
    setEq(prev => ({ ...prev, mid: val }));
  };
  const setTreble = (val: number) => {
    setupContextRef.current();
    if (trebleFilterRef.current) trebleFilterRef.current.gain.value = val;
    setEq(prev => ({ ...prev, treble: val }));
  };

  const setEffect = (effect: AudioEffect) => {
    setupContextRef.current();
    const prevEffect = activeEffectRef.current;
    activeEffectRef.current = effect;
    setActiveEffectState(effect);

    const isPitchPreset = effect === 'slowed-reverb' || effect === 'nightcore';
    const wasPitchPreset = prevEffect === 'slowed-reverb' || prevEffect === 'nightcore';

    if (isPitchPreset) {
      if (!wasPitchPreset) {
        preFxRateRef.current = playbackRate;
      }
      setPlaybackRate(effect === 'slowed-reverb' ? 0.8 : 1.2);
      if (audioRef.current) setAudioPreservesPitch(audioRef.current, false);
    } else if (wasPitchPreset) {
      const restoreRate = preFxRateRef.current ?? 1;
      preFxRateRef.current = null;
      setPlaybackRate(restoreRate);
      if (audioRef.current) setAudioPreservesPitch(audioRef.current, true);
    }

    const ctx = audioContextRef.current;
    const eqOut = trebleFilterRef.current;
    const analyser = analyserRef.current;
    const fx = effectNodesRef.current;

    if (!ctx || !eqOut || !analyser) return;

    // Disconnect eqOut from everything
    eqOut.disconnect();

    // Disconnect all fx nodes to clean up previous routes
    if (fx.underwater) fx.underwater.disconnect();
    if (fx.radio) fx.radio.disconnect();
    if (fx.panner) fx.panner.disconnect();
    if (fx.eightDLowpass) fx.eightDLowpass.disconnect();
    if (fx.eightDReverb) fx.eightDReverb.disconnect();
    if (fx.eightDReverbGain) fx.eightDReverbGain.disconnect();
    if (fx.bassBoost) fx.bassBoost.disconnect();
    if (fx.voidDryGain) fx.voidDryGain.disconnect();
    if (fx.voidPreDelay) fx.voidPreDelay.disconnect();
    if (fx.voidHighpass) fx.voidHighpass.disconnect();
    if (fx.voidLowpass) fx.voidLowpass.disconnect();
    if (fx.voidConvolver) fx.voidConvolver.disconnect();
    if (fx.voidWetGain) fx.voidWetGain.disconnect();
    if (fx.reverbConvolver) fx.reverbConvolver.disconnect();
    if (fx.reverbLowpass) fx.reverbLowpass.disconnect();
    if (fx.reverbWetGain) fx.reverbWetGain.disconnect();
    if (fx.nightcoreShelf) fx.nightcoreShelf.disconnect();
    
    // Stop 8D animation frame
    if (pannerRafRef.current) {
      cancelAnimationFrame(pannerRafRef.current);
      pannerRafRef.current = null;
    }

    // Route based on effect
    switch (effect) {
      case "none":
        eqOut.connect(analyser);
        break;
      case "underwater":
        eqOut.connect(fx.underwater!);
        fx.underwater!.connect(analyser);
        break;
      case "radio":
        eqOut.connect(fx.radio!);
        fx.radio!.connect(analyser);
        break;
      case "8d": {
        eqOut.connect(fx.panner!);
        fx.panner!.connect(fx.eightDLowpass!);
        fx.eightDLowpass!.connect(analyser);

        // Subtle diffused room ambience (ConvolverNode, no discrete delay feedback)
        if (fx.eightDReverb && fx.eightDReverbGain) {
          fx.eightDLowpass!.connect(fx.eightDReverb);
          fx.eightDReverb.connect(fx.eightDReverbGain);
          fx.eightDReverbGain.connect(analyser);
        }

        const startTime = ctx.currentTime;
        const panLoop = () => {
           if (fx.panner && fx.eightDLowpass && audioContextRef.current) {
             const elapsed = audioContextRef.current.currentTime - startTime;
             // Pan left to right smoothly
             fx.panner.pan.value = Math.sin(elapsed * Math.PI / 4);

             // Depth (Front to Back): subtle high-frequency rolloff when behind head
             const depth = Math.cos(elapsed * Math.PI / 4);
             const minFreq = 3200;
             const maxFreq = 20000;
             fx.eightDLowpass.frequency.value = minFreq + ((depth + 1) / 2) * (maxFreq - minFreq);
           }
           pannerRafRef.current = requestAnimationFrame(panLoop);
        };
        panLoop();
        break;
      }
      case "bass-boost":
        eqOut.connect(fx.bassBoost!);
        fx.bassBoost!.connect(analyser);
        break;
      case "echo":
        if (fx.voidDryGain && fx.voidPreDelay && fx.voidHighpass && fx.voidLowpass && fx.voidConvolver && fx.voidWetGain) {
          if (voidIrStateRef.current === 'idle') {
            fetchVoidImpulse(ctx, fx.voidConvolver, audioContextRef, voidIrStateRef);
          }

          // Balanced crisp dry signal
          eqOut.connect(fx.voidDryGain);
          fx.voidDryGain.connect(analyser);

          // Real studio plate Impulse Response (pre-delayed & band-shaped)
          eqOut.connect(fx.voidPreDelay);
          fx.voidPreDelay.connect(fx.voidHighpass);
          fx.voidHighpass.connect(fx.voidLowpass);
          fx.voidLowpass.connect(fx.voidConvolver);
          fx.voidConvolver.connect(fx.voidWetGain);
          fx.voidWetGain.connect(analyser);
        } else {
          eqOut.connect(analyser);
        }
        break;
      case "slowed-reverb":
        eqOut.connect(analyser); // Warm dry
        if (fx.reverbConvolver && fx.reverbLowpass && fx.reverbWetGain) {
          eqOut.connect(fx.reverbConvolver);
          fx.reverbConvolver.connect(fx.reverbLowpass);
          fx.reverbLowpass.connect(fx.reverbWetGain);
          fx.reverbWetGain.connect(analyser);
        }
        break;
      case "nightcore":
        if (fx.nightcoreShelf) {
          eqOut.connect(fx.nightcoreShelf);
          fx.nightcoreShelf.connect(analyser);
        } else {
          eqOut.connect(analyser);
        }
        break;
    }
  };

  const addToQueue = useCallback((song: Song) => {
    setQueue(prev => [...prev, song]);
  }, []);

  const removeFromQueue = useCallback((index: number) => {
    setQueue(prev => prev.filter((_, i) => i !== index));
  }, []);

  const clearQueue = useCallback(() => setQueue([]), []);

  const setSleepTimer = useCallback((val: number | 'end-of-track' | null) => {
    if (val === null) {
      setSleepTimerSeconds(null);
      setSleepTimerMode(null);
      if (audioRef.current) audioRef.current.volume = isMuted ? 0 : volume / 100;
      return;
    }
    if (val === 'end-of-track') {
      setSleepTimerMode('end-of-track');
      setSleepTimerSeconds(null);
      return;
    }
    // val is in minutes
    setSleepTimerMode('time');
    setSleepTimerSeconds(val * 60);
  }, [volume, isMuted]);

  const addSleepTime = useCallback((additionalSeconds: number) => {
    setSleepTimerMode('time');
    setSleepTimerSeconds(prev => (prev === null ? additionalSeconds : Math.max(0, prev + additionalSeconds)));
  }, []);

  const sleepTimer = sleepTimerMode === 'end-of-track'
    ? 'END'
    : (sleepTimerSeconds !== null ? Math.ceil(sleepTimerSeconds / 60) : null);

  // Sync MediaSession API metadata, playback state, position & OS media keys
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

    const currentSong = songs[index];
    if (!currentSong) {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = 'none';
      return;
    }

    const rawCover = currentSong.coverUrl || '/default-cover.png';
    let resolvedCover = rawCover;
    try {
      resolvedCover = new URL(rawCover, window.location.origin).href;
    } catch {
      resolvedCover = `${window.location.origin}/default-cover.png`;
    }

    if (typeof MediaMetadata !== 'undefined') {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentSong.title || 'Unknown Track',
        artist: currentSong.artist || 'Unknown Artist',
        album: 'Fronto Music',
        artwork: [
          { src: resolvedCover, sizes: '512x512', type: 'image/jpeg' },
        ],
      });
    }

    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';

    const audio = audioRef.current;
    if (audio && isFinite(audio.duration) && audio.duration > 0 && 'setPositionState' in navigator.mediaSession) {
      try {
        navigator.mediaSession.setPositionState({
          duration: audio.duration,
          playbackRate: audio.playbackRate || 1,
          position: Math.min(audio.duration, Math.max(0, audio.currentTime || 0)),
        });
      } catch {
        // Ignore transient position errors before metadata stabilizes
      }
    }
  }, [songs, index, playing, duration, playbackRate]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;

    const actions: Array<[MediaSessionAction, MediaSessionActionHandler | null]> = [
      ['play', () => { ensureAudioContext(); setPlaying(true); setAudioError(null); }],
      ['pause', () => { setPlaying(false); }],
      ['previoustrack', () => { prevRef.current(); }],
      ['nexttrack', () => { nextRef.current(); }],
      ['seekbackward', (details) => {
        const audio = audioRef.current;
        if (!audio) return;
        audio.currentTime = Math.max(0, audio.currentTime - (details.seekOffset || 10));
      }],
      ['seekforward', (details) => {
        const audio = audioRef.current;
        if (!audio || !isFinite(audio.duration)) return;
        audio.currentTime = Math.min(audio.duration, audio.currentTime + (details.seekOffset || 10));
      }],
      ['seekto', (details) => {
        const audio = audioRef.current;
        if (!audio || details.seekTime === undefined || !isFinite(audio.duration)) return;
        audio.currentTime = Math.max(0, Math.min(audio.duration, details.seekTime));
      }],
    ];

    actions.forEach(([action, handler]) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Ignore unsupported MediaSession actions on specific browsers
      }
    });

    return () => {
      actions.forEach(([action]) => {
        try {
          ms.setActionHandler(action, null);
        } catch {
          // Ignore cleanup errors
        }
      });
    };
  }, [ensureAudioContext]);

  return {
    index, playing, volume, isMuted, duration,
    shuffle, repeat, audioError, play, pause, next, prev, setVolume, toggleMute,
    seek, toggleShuffle: () => setShuffle(!shuffle),
    toggleRepeat: () => setRepeat(r => r === "off" ? "all" : r === "all" ? "one" : "off"),
    selectSong: (i: number) => {
      ensureAudioContext();
      setIndex(i);
      setPlaying(true);
      setAudioError(null);
    },
    setSleepTimer,
    sleepTimer,
    sleepTimerSeconds,
    sleepTimerMode,
    addSleepTime,
    analyser: analyserState,
    audioRef,
    eq,
    setBass,
    setMid,
    setTreble,
    activeEffect,
    setEffect,
    playbackRate,
    setPlaybackRate,
    queue,
    addToQueue,
    removeFromQueue,
    clearQueue,
  };
}
