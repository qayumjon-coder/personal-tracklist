import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  Activity,
  ArrowRight,
  Ban,
  BarChart3,
  Check,
  CircleDot,
  Disc3,
  Hexagon,
  Maximize2,
  RotateCcw,
  Sparkles,
  Star,
  Waves,
  Wind,
  X,
} from "lucide-react";
import { useSettings } from "../contexts/SettingsContext";
import { useScrollLock } from "../hooks/useScrollLock";
import { useSoundEffects } from "../hooks/useSoundEffects";

interface SettingsProps {
  isOpen: boolean;
  onClose: () => void;
}

type Theme = "aqua" | "green" | "amber" | "pink" | "red" | "neon" | "toxic" | "sunset" | "matrix";

const VISUALIZER_OPTIONS = [
  { id: "bars", Icon: BarChart3 },
  { id: "wave", Icon: Activity },
  { id: "multiwave", Icon: Waves },
  { id: "fade", Icon: Sparkles },
  { id: "scale", Icon: Maximize2 },
  { id: "aurora", Icon: Wind },
  { id: "stars", Icon: Star },
  { id: "hex", Icon: Hexagon },
  { id: "vinyl", Icon: Disc3 },
  { id: "halo", Icon: CircleDot },
  { id: "off", Icon: Ban },
] as const;

interface CyberToggleProps {
  label: string;
  subtitle: string;
  enabled: boolean;
  onToggle: () => void;
  onHover?: () => void;
}

function CyberToggle({ label, subtitle, enabled, onToggle, onHover }: CyberToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={onToggle}
      onMouseEnter={onHover}
      className="w-full text-left flex items-center justify-between group cursor-pointer py-2 px-2.5 border border-transparent hover:border-white/10 hover:bg-white/[0.03] transition-colors"
    >
      <div className="flex flex-col gap-0.5 pr-2">
        <span
          className={`text-[11px] tracking-widest font-bold transition-colors ${
            enabled ? "text-white" : "text-white/75 group-hover:text-white"
          }`}
        >
          {label}
        </span>
        <span className="text-[10px] text-white/50 tracking-wide leading-snug">{subtitle}</span>
      </div>
      <div
        className={`w-10 h-5 border flex items-center p-0.5 transition-colors shrink-0 ${
          enabled ? "border-[var(--text-primary)] bg-[var(--text-primary)]/10" : "border-white/20"
        }`}
      >
        <div
          className={`w-3 h-3 transition-all duration-300 ${
            enabled
              ? "translate-x-5 bg-[var(--text-primary)] shadow-[0_0_8px_var(--text-primary)]"
              : "translate-x-0 bg-white/30 shadow-none"
          }`}
        />
      </div>
    </button>
  );
}

function SectionHeader({ label, index }: { label: string; index: string }) {
  return (
    <div className="flex items-center gap-2 mb-3 pb-2 border-b border-[var(--text-secondary)]/20">
      <span className="text-[9px] text-[var(--accent)]/60 font-mono">{index}</span>
      <div className="h-1 w-1 bg-[var(--text-primary)]" />
      <h3 className="text-[var(--text-secondary)] text-[10px] font-bold uppercase tracking-[0.28em] font-mono">
        {label}
      </h3>
    </div>
  );
}

export function Settings({ isOpen, onClose }: SettingsProps) {
  const navigate = useNavigate();
  const {
    theme, setTheme,
    language, setLanguage,
    soundEnabled, setSoundEnabled,
    visualizerMode, setVisualizerMode,
    autoplay, setAutoplay,
    scanlines, setScanlines,
    grid, setGrid,
    matrixBg, setMatrixBg,
    setZenMode,
    crossfade, setCrossfade,
    progressBarMode, setProgressBarMode,
    t,
  } = useSettings();

  const { playClick, playHover } = useSoundEffects();
  const playClickRef = useRef(playClick);
  useEffect(() => {
    playClickRef.current = playClick;
  }, [playClick]);
  const [confirmReset, setConfirmReset] = useState(false);
  const resetTimerRef = useRef<number | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useScrollLock(isOpen);

  const handleClose = useCallback(() => {
    setConfirmReset(false);
    if (resetTimerRef.current) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) {
      if (previousFocusRef.current && document.contains(previousFocusRef.current)) {
        previousFocusRef.current.focus();
      }
      previousFocusRef.current = null;
      return;
    }

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        playClickRef.current();
        handleClose();
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isOpen, handleClose]);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const handleResetClick = () => {
    playClick();
    if (!confirmReset) {
      setConfirmReset(true);
      if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = window.setTimeout(() => {
        setConfirmReset(false);
        resetTimerRef.current = null;
      }, 3000);
      return;
    }

    if (resetTimerRef.current) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    setConfirmReset(false);

    const settingsKeys = [
      "theme", "language", "soundEnabled", "visualizerMode",
      "autoplay", "scanlines", "grid", "matrixBg",
      "zenMode", "crossfade", "progressBarMode",
    ];
    settingsKeys.forEach((k) => localStorage.removeItem(k));

    setTheme("aqua");
    setLanguage("en");
    setSoundEnabled(true);
    setVisualizerMode("bars");
    setAutoplay(true);
    setScanlines(true);
    setGrid(true);
    setMatrixBg(false);
    setZenMode(false);
    setCrossfade(2);
    setProgressBarMode("standard");

    toast.success(t("reset_done"));
  };

  if (!isOpen) return null;

  const getGradient = (th: Theme) => {
    switch (th) {
      case "neon": return "linear-gradient(135deg, #00FFFF 50%, #FF00FF 50%)";
      case "toxic": return "linear-gradient(135deg, #00FF00 50%, #9D00FF 50%)";
      case "sunset": return "linear-gradient(135deg, #FFCC00 50%, #FF0066 50%)";
      case "matrix": return "linear-gradient(135deg, #00FF00 50%, #003300 50%)";
      case "aqua": return "#00FFFF";
      case "green": return "#00FF00";
      case "amber": return "#FFB000";
      case "pink": return "#FF00FF";
      case "red": return "#FF0000";
      default: return "#00FFFF";
    }
  };

  const themeNames: Record<Theme, string> = {
    aqua: "AQUA", green: "GREEN", amber: "AMBER", pink: "PINK",
    red: "RED", neon: "NEON", toxic: "TOXIC", sunset: "SUNSET", matrix: "MATRIX",
  };

  const hotkeysList = [
    { key: "Space", action: t("hk_play_pause") },
    { key: "← / →", action: t("hk_prev_next") },
    { key: "↑ / ↓", action: t("hk_volume") },
    { key: "M", action: t("hk_mute") },
    { key: "S", action: t("hk_shuffle") },
    { key: "R", action: t("hk_repeat") },
    { key: "Z", action: t("hk_zen") },
    { key: "F / Ctrl+K", action: t("hk_search") },
    { key: "Ctrl + `", action: t("hk_terminal") },
    { key: "H / ?", action: t("hk_hotkeys") },
    { key: "Esc", action: t("hk_esc") },
  ];

  const activeVisDescKey = `vis_desc_${visualizerMode}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("system_config")}
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          playClick();
          handleClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="relative w-full max-w-6xl bg-[var(--bg-main)] border border-[var(--text-primary)] shadow-[0_0_50px_rgba(0,0,0,0.6),0_0_90px_rgba(var(--accent-rgb),0.08)] animate-in zoom-in-95 duration-200 outline-none flex flex-col max-h-[90vh]"
      >
        {/* Decorative Corner Accents */}
        <div className="absolute -top-[1px] -left-[1px] w-4 h-4 border-t-2 border-l-2 border-[var(--text-primary)] z-50 pointer-events-none" />
        <div className="absolute -top-[1px] -right-[1px] w-4 h-4 border-t-2 border-r-2 border-[var(--text-primary)] z-50 pointer-events-none" />
        <div className="absolute -bottom-[1px] -left-[1px] w-4 h-4 border-b-2 border-l-2 border-[var(--text-primary)] z-50 pointer-events-none" />
        <div className="absolute -bottom-[1px] -right-[1px] w-4 h-4 border-b-2 border-r-2 border-[var(--text-primary)] z-50 pointer-events-none" />

        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-7 py-4 border-b border-[var(--text-secondary)]/25 shrink-0">
          <div className="flex flex-col">
            <h2 className="text-lg sm:text-xl font-black font-mono text-[var(--text-primary)] tracking-tight flex items-center gap-2 uppercase">
              <span className="animate-pulse">_</span>
              {t("system_config")}
            </h2>
            <span className="text-[10px] font-mono text-white/45 tracking-widest mt-0.5">
              MODULE_ID: CFG-882 // v2.1
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={handleResetClick}
              onMouseEnter={playHover}
              className={`flex items-center gap-1.5 text-[10px] font-mono border px-3 py-1.5 transition-all uppercase tracking-wider ${
                confirmReset
                  ? "border-red-400 bg-red-500/20 text-red-300 shadow-[0_0_12px_rgba(248,113,113,0.25)]"
                  : "text-white/60 hover:text-red-300 border-white/15 hover:border-red-400/50"
              }`}
              title={confirmReset ? t("reset_confirm") : t("reset_all")}
            >
              <RotateCcw size={12} className={confirmReset ? "animate-spin" : ""} />
              <span>{confirmReset ? t("reset_confirm") : t("reset_all")}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                playClick();
                handleClose();
              }}
              onMouseEnter={playHover}
              aria-label={t("close_settings_aria")}
              className="text-white/65 hover:text-[var(--text-primary)] hover:bg-white/5 border border-transparent hover:border-white/15 transition-colors p-2"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Scrollable 3-Column Open Body */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-5 sm:p-7">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-7 font-mono">

            {/* COLUMN 1: Audio & Playback */}
            <div className="space-y-6">
              <div className="space-y-1.5">
                <SectionHeader label={t("audio_modules")} index="01" />
                <div className="space-y-1">
                  <CyberToggle
                    label={t("haptic_label")}
                    subtitle={t("haptic_sub")}
                    enabled={soundEnabled}
                    onToggle={() => {
                      playClick();
                      setSoundEnabled(!soundEnabled);
                    }}
                    onHover={playHover}
                  />
                  <CyberToggle
                    label={t("autoflow_label")}
                    subtitle={t("autoflow_sub")}
                    enabled={autoplay}
                    onToggle={() => {
                      playClick();
                      setAutoplay(!autoplay);
                    }}
                    onHover={playHover}
                  />
                </div>

                {/* Crossfade */}
                <div className="pt-3 px-2.5">
                  <div className="flex justify-between items-start mb-2">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[11px] tracking-widest font-bold text-white">
                        {t("crossfade_label")}
                      </span>
                      <span className="text-[10px] text-white/50 tracking-wide">
                        {t("crossfade_sub")}
                      </span>
                    </div>
                    <span className="text-[11px] text-[var(--accent)] font-bold shrink-0 ml-2">
                      {crossfade === 0 ? t("off") : `${crossfade}s`}
                    </span>
                  </div>
                  <div
                    role="radiogroup"
                    aria-label={t("crossfade_label")}
                    className="grid grid-cols-4 border border-white/15 divide-x divide-white/15"
                  >
                    {[0, 2, 3, 5].map((sec) => {
                      const active = crossfade === sec;
                      return (
                        <button
                          key={sec}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => {
                            playClick();
                            setCrossfade(sec);
                          }}
                          onMouseEnter={playHover}
                          className={`py-2 text-[10px] font-bold uppercase transition-colors ${
                            active
                              ? "bg-[var(--text-primary)] text-black"
                              : "text-white/70 hover:text-white hover:bg-white/5"
                          }`}
                        >
                          {sec === 0 ? t("off") : `${sec}s`}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Progress Bar Style */}
                <div className="pt-4 px-2.5">
                  <div className="flex flex-col gap-0.5 mb-2">
                    <span className="text-[11px] tracking-widest font-bold text-white">
                      {t("progress_style")}
                    </span>
                    <span className="text-[10px] text-white/50 tracking-wide">
                      {t("progress_style_sub")}
                    </span>
                  </div>
                  <div
                    role="radiogroup"
                    aria-label={t("progress_style")}
                    className="grid grid-cols-3 border border-white/15 divide-x divide-white/15"
                  >
                    {(["standard", "waveform", "halo"] as const).map((styleMode) => {
                      const active = progressBarMode === styleMode;
                      const labelKey =
                        styleMode === "standard"
                          ? "progress_standard"
                          : styleMode === "waveform"
                          ? "progress_waveform"
                          : "progress_halo";
                      return (
                        <button
                          key={styleMode}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => {
                            playClick();
                            setProgressBarMode(styleMode);
                          }}
                          onMouseEnter={playHover}
                          className={`py-2 px-1.5 text-[10px] font-bold uppercase tracking-wider transition-colors ${
                            active
                              ? "bg-[var(--text-primary)] text-black"
                              : "text-white/70 hover:text-white hover:bg-white/5"
                          }`}
                        >
                          {t(labelKey)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* COLUMN 2: Visual Modules & Engine */}
            <div className="space-y-5">
              <div className="space-y-1.5">
                <SectionHeader label={t("visual_modules")} index="02" />
                <div className="space-y-1">
                  <CyberToggle
                    label={t("scan_label")}
                    subtitle={t("scan_sub")}
                    enabled={scanlines}
                    onToggle={() => {
                      playClick();
                      setScanlines(!scanlines);
                    }}
                    onHover={playHover}
                  />
                  <CyberToggle
                    label={t("grid_label")}
                    subtitle={t("grid_sub")}
                    enabled={grid}
                    onToggle={() => {
                      playClick();
                      const nextGrid = !grid;
                      setGrid(nextGrid);
                      if (nextGrid) setMatrixBg(false);
                    }}
                    onHover={playHover}
                  />
                  <CyberToggle
                    label={t("matrix_bg")}
                    subtitle={t("matrix_sub")}
                    enabled={matrixBg}
                    onToggle={() => {
                      playClick();
                      const nextMatrix = !matrixBg;
                      setMatrixBg(nextMatrix);
                      if (nextMatrix) setGrid(false);
                    }}
                    onHover={playHover}
                  />
                </div>

                {/* Visualizer Engine */}
                <div className="pt-3 px-2.5">
                  <div className="flex flex-col gap-0.5 mb-2">
                    <span className="text-[11px] tracking-widest font-bold text-white">
                      {t("visual_engine")}
                    </span>
                    <span className="text-[10px] text-white/50 tracking-wide">
                      {t("visual_engine_sub")}
                    </span>
                  </div>
                  <div
                    role="radiogroup"
                    aria-label={t("visual_engine")}
                    className="grid grid-cols-2 sm:grid-cols-3 border border-white/15 divide-x divide-y divide-white/15"
                  >
                    {VISUALIZER_OPTIONS.map(({ id, Icon }) => {
                      const active = visualizerMode === id;
                      const labelText = id === "hex" ? "HEX GRID" : t(id);
                      return (
                        <button
                          key={id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => {
                            playClick();
                            setVisualizerMode(id);
                          }}
                          onMouseEnter={playHover}
                          className={`flex items-center justify-center gap-1.5 px-1.5 py-2 text-[9px] font-bold tracking-tight uppercase transition-colors ${
                            id === "off" ? "col-span-2 sm:col-span-2 " : ""
                          }${
                            active
                              ? "bg-[var(--text-primary)] text-black"
                              : "text-white/75 hover:text-white hover:bg-white/5"
                          }`}
                        >
                          <Icon size={11} className="shrink-0" />
                          <span className="truncate">{labelText}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Live 1-line description of selected visualizer */}
                  <div className="mt-2 px-2.5 py-1.5 border border-white/10 bg-black/40 text-[10px] text-white/65 tracking-wide leading-snug">
                    <span className="text-[var(--accent)] font-bold mr-1.5">&gt;</span>
                    {t(activeVisDescKey)}
                  </div>
                </div>
              </div>
            </div>

            {/* COLUMN 3: Color Scheme, Language, Hotkeys & Admin */}
            <div className="space-y-5 md:col-span-2 lg:col-span-1">
              {/* Color Scheme */}
              <div>
                <SectionHeader label={t("color_scheme")} index="03" />
                <div
                  role="radiogroup"
                  aria-label={t("color_scheme")}
                  className="grid grid-cols-3 gap-2"
                >
                  {(["aqua", "green", "amber", "pink", "red", "neon", "toxic", "sunset", "matrix"] as Theme[]).map((c) => {
                    const active = theme === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        aria-label={themeNames[c]}
                        onClick={() => {
                          playClick();
                          setTheme(c);
                        }}
                        onMouseEnter={playHover}
                        className={`group relative h-12 w-full border transition-all duration-200 overflow-hidden ${
                          active
                            ? "border-[var(--text-primary)] shadow-[0_0_14px_rgba(var(--accent-rgb),0.45)]"
                            : "border-white/20 hover:border-white/60"
                        }`}
                      >
                        <div
                          className={`absolute inset-1 transition-opacity duration-200 ${
                            active ? "opacity-95" : "opacity-55 group-hover:opacity-85"
                          }`}
                          style={{ background: getGradient(c) }}
                        />
                        {active && (
                          <div className="absolute top-1.5 right-1.5 w-3.5 h-3.5 bg-black/80 border border-white/50 flex items-center justify-center">
                            <Check size={9} className="text-white" />
                          </div>
                        )}
                        <span className="absolute bottom-1 left-1 right-1 py-0.5 bg-black/75 text-white text-[8px] font-mono font-bold tracking-wider text-center leading-none">
                          {themeNames[c]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Language Selector */}
              <div>
                <SectionHeader label={t("language")} index="04" />
                <div
                  role="radiogroup"
                  aria-label={t("language")}
                  className="grid grid-cols-2 gap-2.5"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={language === "en"}
                    onClick={() => {
                      playClick();
                      setLanguage("en");
                    }}
                    onMouseEnter={playHover}
                    className={`py-2.5 px-3 border text-[10px] font-bold tracking-widest transition-all flex flex-col items-center gap-0.5 ${
                      language === "en"
                        ? "border-[var(--text-primary)] bg-[var(--text-primary)] text-black"
                        : "border-white/20 text-white/80 hover:border-white/50 hover:text-white"
                    }`}
                  >
                    <span>LINK_EN</span>
                    <span className={`text-[8px] tracking-wider ${language === "en" ? "text-black/65" : "text-white/45"}`}>
                      English
                    </span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={language === "uz"}
                    onClick={() => {
                      playClick();
                      setLanguage("uz");
                    }}
                    onMouseEnter={playHover}
                    className={`py-2.5 px-3 border text-[10px] font-bold tracking-widest transition-all flex flex-col items-center gap-0.5 ${
                      language === "uz"
                        ? "border-[var(--text-primary)] bg-[var(--text-primary)] text-black"
                        : "border-white/20 text-white/80 hover:border-white/50 hover:text-white"
                    }`}
                  >
                    <span>LINK_UZ</span>
                    <span className={`text-[8px] tracking-wider ${language === "uz" ? "text-black/65" : "text-white/45"}`}>
                      O&apos;zbekcha
                    </span>
                  </button>
                </div>
              </div>

              {/* Keyboard Shortcuts */}
              <div>
                <SectionHeader label={t("hotkeys_section")} index="05" />
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 px-1">
                  {hotkeysList.map(({ key, action }, idx) => (
                    <div
                      key={key}
                      className={`flex items-center justify-between gap-1.5 py-0.5 ${
                        idx === hotkeysList.length - 1 ? "col-span-2 pt-1 border-t border-white/10 mt-0.5" : ""
                      }`}
                    >
                      <span className="text-[10px] text-white/80 tracking-tight truncate">
                        {action}
                      </span>
                      <kbd className="text-[8px] text-[var(--accent)] font-mono border border-white/15 px-1.5 py-0.5 bg-white/[0.04] shrink-0">
                        {key}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>

              {/* Admin Link */}
              <div>
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    handleClose();
                    navigate("/admin");
                  }}
                  onMouseEnter={playHover}
                  className="w-full flex items-center justify-between group px-3.5 py-2.5 border border-white/15 hover:border-[var(--accent)]/60 hover:bg-[var(--accent)]/10 transition-all text-left"
                >
                  <span className="text-[10px] text-white group-hover:text-[var(--accent)] font-bold tracking-[0.22em] uppercase transition-colors">
                    {t("access_admin")}
                  </span>
                  <ArrowRight
                    size={14}
                    className="text-white/50 group-hover:text-[var(--accent)] group-hover:translate-x-0.5 transition-all"
                  />
                </button>
              </div>
            </div>

          </div>
        </div>

        {/* Sticky Footer */}
        <div className="px-5 sm:px-7 py-3.5 bg-[var(--bg-main)] border-t border-[var(--text-secondary)]/25 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 text-[10px] font-mono text-white/50 tracking-wider">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-pulse" />
            <span>{t("auto_saved")}</span>
          </div>

          <button
            type="button"
            onClick={() => {
              playClick();
              handleClose();
            }}
            onMouseEnter={playHover}
            className="w-full sm:w-auto sm:min-w-[220px] py-2.5 px-6 border border-[var(--text-primary)] text-[var(--text-primary)] hover:bg-[var(--text-primary)] hover:text-black transition-all font-black uppercase tracking-[0.3em] hover:shadow-[0_0_24px_rgba(var(--accent-rgb),0.45)] group text-xs font-mono"
          >
            <span className="opacity-45 group-hover:opacity-100">{"[ "}</span>
            {t("apply_exit")}
            <span className="opacity-45 group-hover:opacity-100">{" ]"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
