import React, { useState, useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { useSettings } from '../contexts/SettingsContext';
import { useScrollLock } from '../hooks/useScrollLock';

type ThemeType = "aqua" | "green" | "amber" | "pink" | "red" | "neon" | "toxic" | "sunset" | "matrix";
type VisualizerMode = "bars" | "wave" | "multiwave" | "fade" | "scale" | "aurora" | "stars" | "hex" | "vinyl" | "halo" | "off";

interface TerminalProps {
  isVisible: boolean;
  player: any;
  songs: any[];
  onClose: () => void;
  onSystemCrash: () => void;
}

interface HistoryItem {
  id: string;
  type: 'command' | 'response' | 'error' | 'system';
  text: string;
}

export function Terminal({ isVisible, player, songs, onClose, onSystemCrash }: TerminalProps) {
  const [history, setHistory] = useState<HistoryItem[]>([
    { id: 'init-0', type: 'system', text: '███████╗██████╗  ██████╗ ███╗   ██╗████████╗ ██████╗ ' },
    { id: 'init-1', type: 'system', text: '██╔════╝██╔══██╗██╔═══██╗████╗  ██║╚══██╔══╝██╔═══██╗' },
    { id: 'init-2', type: 'system', text: '█████╗  ██████╔╝██║   ██║██╔██╗ ██║   ██║   ██║   ██║' },
    { id: 'init-3', type: 'system', text: '██╔══╝  ██╔══██╗██║   ██║██║╚██╗██║   ██║   ██║   ██║' },
    { id: 'init-4', type: 'system', text: '██║     ██║  ██║╚██████╔╝██║ ╚████║   ██║   ╚██████╔╝' },
    { id: 'init-5', type: 'system', text: '╚═╝     ╚═╝  ╚═╝ ╚═════╝ ╚═╝  ╚═══╝   ╚═╝    ╚═════╝ ' },
    { id: 'init-6', type: 'system', text: ' ' },
    { id: 'init-7', type: 'system', text: 'Fronto Music Terminal v1.0.0. Type "help" for a list of available commands.' }
  ]);
  const [input, setInput] = useState('');
  const [commandHistory, setCommandHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const keystrokeCtxRef = useRef<AudioContext | null>(null);
  const timeoutsRef = useRef<number[]>([]);
  const { setTheme, setVisualizerMode, zenMode, setZenMode, matrixBg, setMatrixBg } = useSettings();

  useScrollLock(isVisible);

  useEffect(() => {
    const timers = timeoutsRef.current;
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      if (keystrokeCtxRef.current && keystrokeCtxRef.current.state !== 'closed') {
        keystrokeCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    if (isVisible) {
      setTimeout(() => inputRef.current?.focus(), 50);
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isVisible, history]);

  const addHistory = (type: HistoryItem['type'], text: string) => {
    setHistory(prev => [...prev, { id: Math.random().toString(36).substring(2, 9), type, text }]);
  };

  const handleCommand = (cmd: string) => {
    const trimmedCmd = cmd.trim();
    if (!trimmedCmd) return;

    addHistory('command', `dev@fronto:~$ ${trimmedCmd}`);
    setCommandHistory(prev => [trimmedCmd, ...prev]);
    setHistoryIndex(-1);

    const parts = trimmedCmd.split(' ');
    const mainCommand = parts[0].toLowerCase();
    const args = parts.slice(1);

    switch (mainCommand) {
      case 'help':
        addHistory('response', 'Available commands:');
        addHistory('response', '  play            - Resume playback');
        addHistory('response', '  pause           - Pause playback');
        addHistory('response', '  next            - Skip to next track');
        addHistory('response', '  prev            - Skip to previous track');
        addHistory('response', '  vol <0-100>     - Set volume level');
        addHistory('response', '  theme <name>    - Change theme (aqua, green, amber, pink, red, neon, toxic, sunset, matrix)');
        addHistory('response', '  vis <mode>      - Change visualizer (bars, wave, multiwave, aurora, stars, hex, vinyl, halo, fade, scale, off)');
        addHistory('response', '  zen             - Toggle Zen Mode (Focus Mode)');
        addHistory('response', '  matrix          - Toggle Matrix background rain');
        addHistory('response', '  ls / list       - List all songs in the current playlist');
        addHistory('response', '  nowplaying / np - Show current playing track info');
        addHistory('response', '  clear           - Clear terminal history');
        addHistory('response', '  exit / quit     - Close terminal');
        addHistory('system',   ' ');
        addHistory('system',   '  [!] WARNING: Root privileges are active. Do NOT use destructive commands');
        addHistory('system',   '               like "sudo rm -rf /" - system crash is imminent.');
        addHistory('system',   '  [!] NOTICE: Admin panel login requires SSH ("ssh admin").');
        break;

      case 'play':
        player.play();
        addHistory('response', '▶ Playback resumed.');
        break;

      case 'pause':
        player.pause();
        addHistory('response', '⏸ Playback paused.');
        break;

      case 'next':
        player.next();
        addHistory('response', '⏭ Skipped to next track.');
        break;

      case 'prev':
        player.prev();
        addHistory('response', '⏮ Skipped to previous track.');
        break;

      case 'vol':
      case 'volume':
        if (args.length === 0) {
          addHistory('response', `Current volume: ${player.volume}%`);
        } else {
          const v = parseInt(args[0], 10);
          if (isNaN(v) || v < 0 || v > 100) {
            addHistory('error', 'Invalid volume. Use a number between 0 and 100.');
          } else {
            player.setVolume(v);
            addHistory('response', `Volume set to ${v}%`);
          }
        }
        break;

      case 'theme':
        if (args.length === 0) {
          addHistory('error', 'Please specify a theme name.');
        } else {
          const validThemes = ["aqua", "green", "amber", "pink", "red", "neon", "toxic", "sunset", "matrix"];
          if (validThemes.includes(args[0].toLowerCase())) {
            setTheme(args[0].toLowerCase() as ThemeType);
            addHistory('response', `Theme changed to '${args[0].toLowerCase()}'.`);
          } else {
            addHistory('error', `Invalid theme. Available: ${validThemes.join(', ')}`);
          }
        }
        break;

      case 'vis':
      case 'visualizer':
        if (args.length === 0) {
          addHistory('error', 'Please specify a visualizer mode.');
        } else {
          const validVis = ["bars", "wave", "multiwave", "fade", "scale", "aurora", "stars", "hex", "vinyl", "halo", "off"];
          if (validVis.includes(args[0].toLowerCase())) {
            setVisualizerMode(args[0].toLowerCase() as VisualizerMode);
            addHistory('response', `Visualizer mode changed to '${args[0].toLowerCase()}'.`);
          } else {
            addHistory('error', `Invalid visualizer. Available: ${validVis.join(', ')}`);
          }
        }
        break;

      case 'matrix':
        setMatrixBg(!matrixBg);
        addHistory('response', `Matrix Rain Background ${!matrixBg ? 'ACTIVATED' : 'DEACTIVATED'}.`);
        break;

      case 'zen':
        setZenMode(!zenMode);
        addHistory('response', `Zen Mode ${!zenMode ? 'ACTIVATED' : 'DEACTIVATED'}.`);
        break;

      case 'ls':
      case 'list':
        if (songs.length === 0) {
          addHistory('response', 'Playlist is empty.');
        } else {
          addHistory('response', `Playlist (${songs.length} tracks):`);
          songs.forEach((song, i) => {
            const isPlaying = player.index === i ? '* ' : '  ';
            addHistory('response', `${isPlaying}${(i + 1).toString().padStart(3, '0')}. ${song.title} - ${song.artist}`);
          });
        }
        break;

      case 'nowplaying':
      case 'np':
        if (songs.length === 0 || !songs[player.index]) {
          addHistory('response', 'Nothing is currently playing.');
        } else {
          const song = songs[player.index];
          addHistory('response', `Currently Playing: ${song.title} by ${song.artist}`);
          addHistory('response', `Status: ${player.playing ? 'Playing' : 'Paused'}`);
        }
        break;

      case 'clear':
        setHistory([]);
        break;

      case 'exit':
      case 'quit':
        onClose();
        break;

      case 'sudo':
        if (args.join(' ') === 'rm -rf /') {
          addHistory('error', 'FATAL ERROR: ROOT DIRECTORY DELETION INITIATED...');
          const crashTimer = window.setTimeout(() => {
            onSystemCrash();
            onClose();
          }, 1000);
          timeoutsRef.current.push(crashTimer);
        } else {
          addHistory('error', 'Permission denied.');
        }
        break;

      case 'ssh':
      case 'hack':
      case 'login': {
        const target = args[0] || 'admin@fronto-server';
        addHistory('response', `Initiating secure connection to ${target}...`);

        timeoutsRef.current.push(
          window.setTimeout(() => addHistory('system', 'Bypassing Node-1 firewall [||||      ] 42%'), 1000),
          window.setTimeout(() => addHistory('system', 'Bypassing Node-1 firewall [||||||||||] 100%'), 2200),
          window.setTimeout(() => addHistory('system', `Attempting Dictionary Attack on ${target}...`), 3000),
          window.setTimeout(() => addHistory('error', 'ACCESS DENIED: Unauthorized Intrusion Detected.'), 4800),
          window.setTimeout(() => addHistory('error', 'SECURITY COUNTERMEASURES ACTIVATED. IP Logged.'), 5500)
        );
        break;
      }

      default:
        addHistory('error', `Command not found: ${mainCommand}. Type "help" for available commands.`);
        break;
    }
  };

  const playKeystroke = () => {
    try {
      if (!keystrokeCtxRef.current || keystrokeCtxRef.current.state === 'closed') {
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        keystrokeCtxRef.current = new AudioContextClass();
      }
      const audioCtx = keystrokeCtxRef.current;
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      const oscillator = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();
      oscillator.type = 'square';
      oscillator.frequency.setValueAtTime(100 + Math.random() * 50, audioCtx.currentTime);
      oscillator.frequency.exponentialRampToValueAtTime(40, audioCtx.currentTime + 0.05);
      gainNode.gain.setValueAtTime(0.05, audioCtx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.05);
      oscillator.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      oscillator.start();
      oscillator.stop(audioCtx.currentTime + 0.05);
    } catch {}
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // Play sound on any normal key or specific actions
    if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Enter') {
      playKeystroke();
    }

    if (e.key === 'Enter') {
      handleCommand(input);
      setInput('');
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (historyIndex < commandHistory.length - 1) {
        const nextIndex = historyIndex + 1;
        setHistoryIndex(nextIndex);
        setInput(commandHistory[nextIndex]);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIndex > 0) {
        const nextIndex = historyIndex - 1;
        setHistoryIndex(nextIndex);
        setInput(commandHistory[nextIndex]);
      } else if (historyIndex === 0) {
        setHistoryIndex(-1);
        setInput('');
      }
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    } else if (e.key === ' ') {
      const commands = ['help', 'play', 'pause', 'next', 'prev', 'vol', 'theme', 'vis', 'visualizer', 'zen', 'matrix', 'ls', 'list', 'nowplaying', 'np', 'ssh', 'hack', 'login', 'clear', 'exit', 'quit'];
      const themes = ["aqua", "green", "amber", "pink", "red", "neon", "toxic", "sunset", "matrix"];
      const visModes = ["bars", "wave", "multiwave", "fade", "scale", "aurora", "stars", "hex", "vinyl", "halo", "off"];
      
      const parts = input.split(' ');
      if (parts.length === 1) {
        // Only autocomplete if input is not empty and not an exact match already
        if (input.length > 0 && !commands.includes(input.toLowerCase())) {
          const match = commands.find(c => c.startsWith(input.toLowerCase()));
          if (match) {
            e.preventDefault();
            setInput(match + ' ');
          }
        }
      } else if (parts.length === 2) {
        const cmd = parts[0].toLowerCase();
        let match = undefined;
        if (cmd === 'theme') {
          match = themes.find(t => t.startsWith(parts[1].toLowerCase()));
        } else if (cmd === 'vis' || cmd === 'visualizer') {
          match = visModes.find(v => v.startsWith(parts[1].toLowerCase()));
        }
        
        if (match && parts[1].length > 0 && match !== parts[1].toLowerCase()) {
          e.preventDefault();
          setInput(cmd + ' ' + match + ' ');
        }
      }
    }
  };

  const handleInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInput(e.target.value);
  };

  return (
    <div
      role={isVisible ? 'dialog' : undefined}
      aria-modal={isVisible ? true : undefined}
      aria-label="System Terminal"
      aria-hidden={!isVisible}
      onClick={() => inputRef.current?.focus()}
      className={`fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[95vw] max-w-6xl h-[75vh] bg-black/85 backdrop-blur-md z-[9999] border-2 border-[var(--accent)] font-mono text-sm overflow-hidden flex flex-col transition-all duration-300 ease-out shadow-[0_0_50px_rgba(var(--accent-rgb),0.5)] ${
        isVisible ? 'opacity-100 scale-100 pointer-events-auto visible' : 'opacity-0 scale-95 pointer-events-none invisible'
      }`}
    >
      <div className="flex items-center justify-between px-4 py-2 border-b border-[var(--accent)]/25 bg-black/40 shrink-0">
        <span className="text-[10px] tracking-[0.25em] uppercase text-[var(--accent)]/80 font-bold">
          FRONTO_TERMINAL_V1
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          aria-label="Close terminal"
          className="text-white/60 hover:text-[var(--accent)] transition-colors p-1"
        >
          <X size={14} />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-4 custom-scrollbar flex flex-col justify-end">
        <div>
          {history.map((item) => (
            <div 
              key={item.id} 
              className={`mb-1 whitespace-pre-wrap break-words ${
                item.type === 'error' ? 'text-red-500' : 
                item.type === 'command' ? 'text-white font-bold' : 
                item.type === 'system' ? 'text-gray-400' :
                'text-[var(--accent)] drop-shadow-[0_0_8px_rgba(var(--accent-rgb),0.5)]'
              }`}
            >
              {item.text}
            </div>
          ))}
          <div ref={bottomRef} />
        </div>
      </div>
      <div className="p-4 border-t border-[rgba(var(--accent-rgb),0.2)] bg-black/20 flex items-center gap-2 relative">
        <span className="text-[var(--accent)] font-bold drop-shadow-[0_0_5px_rgba(var(--accent-rgb),0.8)] whitespace-nowrap">dev@fronto:~$</span>
        <div className="flex-1 relative h-[1.5em] flex items-center overflow-hidden">
          <input
            ref={inputRef}
            type="text"
            aria-label="Terminal command input"
            value={input}
            onChange={handleInput}
            onKeyDown={handleKeyDown}
            className="w-full bg-transparent outline-none border-none text-[var(--accent)] focus:ring-0 p-0 font-bold drop-shadow-[0_0_5px_rgba(var(--accent-rgb),0.5)] z-10"
            spellCheck="false"
            autoComplete="off"
            disabled={!isVisible}
          />
        </div>
      </div>
    </div>
  );
}
