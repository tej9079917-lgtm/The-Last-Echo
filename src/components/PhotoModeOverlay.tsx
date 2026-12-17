import React, { useEffect, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  RotateCcw,
  Sliders,
  Sparkles,
  Move3d,
  X,
} from 'lucide-react';
import {
  PHOTO_FILTER_ORDER,
  PHOTO_FILTER_PRESETS,
  computeBokehUniforms,
  type PhotoGridMode,
  type PhotoModeSettings,
} from '../game/systems/PhotoMode';

interface PhotoModeOverlayProps {
  settings: PhotoModeSettings;
  regionLabel: string;
  onUpdateSettings: (patch: Partial<PhotoModeSettings>) => void;
  onResetCamera: () => void;
  onNudgeCamera: (yawDelta: number, pitchDelta: number, zoomDelta?: number) => void;
  onCapturePhoto: () => string | null;
  onExit: () => void;
}

type DockTab = 'lens' | 'filters' | 'camera';

function triggerPngDownload(dataUrl: string): void {
  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '-',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `the-last-echo-photo-${stamp}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export const PhotoModeOverlay: React.FC<PhotoModeOverlayProps> = ({
  settings,
  regionLabel,
  onUpdateSettings,
  onResetCamera,
  onNudgeCamera,
  onCapturePhoto,
  onExit,
}) => {
  const [activeTab, setActiveTab] = useState<DockTab>('lens');
  const [uiHidden, setUiHidden] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [lastCaptureUrl, setLastCaptureUrl] = useState<string | null>(null);

  const bokeh = computeBokehUniforms(settings);
  const preset = PHOTO_FILTER_PRESETS[settings.filter] ?? PHOTO_FILTER_PRESETS.original;

  const handleCapture = () => {
    const dataUrl = onCapturePhoto();
    if (!dataUrl) return;
    setShutterFlash(true);
    setLastCaptureUrl(dataUrl);
    triggerPngDownload(dataUrl);
    window.setTimeout(() => setShutterFlash(false), 180);
  };

  // Keyboard shortcuts strictly for Photo Mode UI (H hides UI, Enter/F12 captures)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyH') {
        e.preventDefault();
        setUiHidden((prev) => !prev);
      } else if (e.code === 'Enter') {
        e.preventDefault();
        const dataUrl = onCapturePhoto();
        if (dataUrl) {
          setShutterFlash(true);
          setLastCaptureUrl(dataUrl);
          triggerPngDownload(dataUrl);
          window.setTimeout(() => setShutterFlash(false), 180);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCapturePhoto]);

  const vignetteCss =
    settings.vignette > 0.01
      ? `radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 40%, ${preset.vignetteColor.replace(
          /1\)$/,
          `${(settings.vignette * 0.85).toFixed(2)})`,
        )} 100%)`
      : 'none';

  return (
    <div
      className="fixed inset-0 z-20 pointer-events-none select-none"
      data-testid="photo-mode-overlay"
    >
      {/* Atmospheric Filter Wash + Optical Vignette (pointer-events-none) */}
      <div
        className="fixed inset-0 pointer-events-none transition-opacity duration-150"
        style={{
          backgroundColor: preset.tintOverlay,
          backgroundImage: vignetteCss,
        }}
        aria-hidden="true"
      />

      {/* Subtle Optical Peripheral Depth Ring Cue when DoF is enabled */}
      {bokeh.enabled && (
        <div
          className="fixed inset-0 pointer-events-none"
          aria-hidden="true"
          style={{
            boxShadow: `inset 0 0 ${Math.round(36 + settings.aperture * 9)}px rgba(4, 10, 16, ${(
              0.16 +
              settings.aperture * 0.025
            ).toFixed(2)})`,
          }}
        />
      )}

      {/* Optional 2.39:1 Anamorphic Cinema Scope Letterbox */}
      {settings.letterbox && (
        <>
          <div
            className="fixed top-0 left-0 right-0 bg-[#05070a] pointer-events-none"
            style={{ height: '10.5vh' }}
            aria-hidden="true"
          />
          <div
            className="fixed bottom-0 left-0 right-0 bg-[#05070a] pointer-events-none"
            style={{ height: '10.5vh' }}
            aria-hidden="true"
          />
        </>
      )}

      {/* Shutter Flash */}
      {shutterFlash && (
        <div
          className="fixed inset-0 bg-white/75 pointer-events-none transition-opacity duration-150"
          aria-hidden="true"
        />
      )}

      {/* Composition Grid Overlay & Viewfinder Corner Brackets */}
      {!uiHidden && settings.gridOverlay === 'thirds' && (
        <div className="fixed inset-0 pointer-events-none" aria-hidden="true">
          <div className="absolute top-0 bottom-0 left-1/3 w-px bg-white/14" />
          <div className="absolute top-0 bottom-0 left-2/3 w-px bg-white/14" />
          <div className="absolute left-0 right-0 top-1/3 h-px bg-white/14" />
          <div className="absolute left-0 right-0 top-2/3 h-px bg-white/14" />
        </div>
      )}

      {!uiHidden && settings.gridOverlay === 'crosshair' && (
        <div
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        >
          <svg width="56" height="56" viewBox="0 0 56 56" fill="none">
            <circle cx="28" cy="28" r="18" stroke="rgba(238,244,249,0.42)" strokeWidth="1" />
            <line x1="28" y1="2" x2="28" y2="15" stroke="rgba(94,234,212,0.75)" strokeWidth="1.2" />
            <line x1="28" y1="41" x2="28" y2="54" stroke="rgba(94,234,212,0.75)" strokeWidth="1.2" />
            <line x1="2" y1="28" x2="15" y2="28" stroke="rgba(94,234,212,0.75)" strokeWidth="1.2" />
            <line x1="41" y1="28" x2="54" y2="28" stroke="rgba(94,234,212,0.75)" strokeWidth="1.2" />
          </svg>
        </div>
      )}

      {/* Minimal Top-Left Optical Readout (Unboxed clean typography, zero pills) */}
      {!uiHidden && (
        <div className="fixed top-4 left-5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-[#e2ecf5] hud-text-shadow pointer-events-none">
          <span className="font-display font-semibold tracking-[0.14em] uppercase text-[#5eead4]">
            Photo Mode
          </span>
          <span className="text-white/35" aria-hidden="true">·</span>
          <span className="text-[#c5d4e2]">{regionLabel}</span>
          <span className="text-white/35" aria-hidden="true">·</span>
          <span className="font-mono-num tabular-nums text-[#eef4f9]">{bokeh.focalLengthMm}mm</span>
          <span className="text-white/35" aria-hidden="true">·</span>
          <span className="font-mono-num tabular-nums text-[#e09f3e]">
            {settings.dofEnabled ? bokeh.fStopLabel : 'DoF Off'}
          </span>
          <span className="text-white/35" aria-hidden="true">·</span>
          <span className="font-mono-num tabular-nums text-[#b5c4d3]">
            Focus {settings.focusDistance.toFixed(1)}m
          </span>
          <span className="text-white/35" aria-hidden="true">·</span>
          <span className="text-[#9fb1c4]">
            {settings.cameraMode === 'orbit' ? 'Orbit Cam' : 'Free Fly'}
          </span>
        </div>
      )}

      {/* Top-Right Quick Exit / Show UI when Controls Hidden */}
      {uiHidden ? (
        <div className="fixed bottom-4 right-5 flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={() => setUiHidden(false)}
            className="h-9 px-3.5 flex items-center gap-1.5 text-xs font-semibold text-[#eef4f9] bg-[#0a0f15]/88 hover:bg-[#16202b] border border-white/15 cursor-pointer whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Show Controls [H]</span>
          </button>
          <button
            type="button"
            onClick={handleCapture}
            className="h-9 px-4 flex items-center gap-1.5 text-xs font-semibold text-[#0a0d11] bg-[#e09f3e] hover:bg-[#efb455] cursor-pointer whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Capture</span>
          </button>
        </div>
      ) : (
        /* UNIFIED COLLAPSIBLE BOTTOM CONTROL DOCK (Zero Viewport Occlusion) */
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 w-[94vw] max-w-[900px] pointer-events-auto">
          {/* Collapse Handle + Primary Dock Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#0a0f15]/94 border border-white/14">
            {/* Segmented Mode Tabs */}
            <div className="flex items-center gap-1" role="tablist" aria-label="Photo Mode Controls">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'lens'}
                onClick={() => {
                  setActiveTab('lens');
                  setDockCollapsed(false);
                }}
                className={`h-8 px-3 flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'lens' && !dockCollapsed
                    ? 'bg-[#1a2634] text-[#5eead4] border border-[#5eead4]/45'
                    : 'text-[#b5c4d3] hover:text-white border border-transparent'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Lens &amp; DoF</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'filters'}
                onClick={() => {
                  setActiveTab('filters');
                  setDockCollapsed(false);
                }}
                className={`h-8 px-3 flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'filters' && !dockCollapsed
                    ? 'bg-[#1a2634] text-[#5eead4] border border-[#5eead4]/45'
                    : 'text-[#b5c4d3] hover:text-white border border-transparent'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Filters &amp; Frame</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'camera'}
                onClick={() => {
                  setActiveTab('camera');
                  setDockCollapsed(false);
                }}
                className={`h-8 px-3 flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'camera' && !dockCollapsed
                    ? 'bg-[#1a2634] text-[#5eead4] border border-[#5eead4]/45'
                    : 'text-[#b5c4d3] hover:text-white border border-transparent'
                }`}
              >
                <Move3d className="w-3.5 h-3.5" />
                <span>Free-Cam</span>
              </button>
            </div>

            {/* Primary Actions */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label={dockCollapsed ? 'Expand Photo Controls' : 'Collapse Photo Controls'}
                onClick={() => setDockCollapsed((c) => !c)}
                className="h-8 px-2.5 flex items-center gap-1 text-xs font-medium text-[#b5c4d3] hover:text-white bg-[#111922] border border-white/12 cursor-pointer whitespace-nowrap"
              >
                {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{dockCollapsed ? 'Expand' : 'Minimize'}</span>
              </button>
              <button
                type="button"
                aria-label="Hide Photo Mode UI (H)"
                title="Hide UI [H]"
                onClick={() => setUiHidden(true)}
                className="h-8 px-2.5 flex items-center gap-1 text-xs font-medium text-[#b5c4d3] hover:text-white bg-[#111922] border border-white/12 cursor-pointer whitespace-nowrap"
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Hide UI</span>
              </button>
              <button
                type="button"
                aria-label="Reset Photo Camera"
                title="Reset Camera & Lens"
                onClick={onResetCamera}
                className="h-8 px-2.5 flex items-center gap-1 text-xs font-medium text-[#b5c4d3] hover:text-white bg-[#111922] border border-white/12 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Reset</span>
              </button>
              <button
                type="button"
                onClick={handleCapture}
                className="h-8 px-3.5 flex items-center gap-1.5 text-xs font-semibold text-[#0a0d11] bg-[#e09f3e] hover:bg-[#efb455] cursor-pointer whitespace-nowrap"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Capture Photo</span>
              </button>
              <button
                type="button"
                aria-label="Exit Photo Mode (Esc)"
                onClick={onExit}
                className="h-8 px-2.5 flex items-center gap-1 text-xs font-semibold text-[#eef4f9] bg-[#1a222d] hover:bg-[#253140] border border-white/15 cursor-pointer whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" />
                <span>Exit</span>
              </button>
            </div>
          </div>

          {/* Dock Tab Content Panel */}
          {!dockCollapsed && (
            <div className="px-4 py-3 bg-[#090d12]/92 border-x border-b border-white/14">
              {activeTab === 'lens' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-2.5">
                  {/* DoF Toggle + Focus Distance */}
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="photo-focus-slider" className="text-[#c8d5e2] font-medium">
                        Focus Distance
                      </label>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num tabular-nums text-[#5eead4]">
                          {settings.focusDistance.toFixed(1)}m
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({ dofEnabled: !settings.dofEnabled })}
                          className={`px-2 py-0.5 text-[11px] font-semibold border cursor-pointer ${
                            settings.dofEnabled
                              ? 'bg-[#5eead4]/18 text-[#5eead4] border-[#5eead4]/50'
                              : 'bg-[#141c25] text-[#8ea0b3] border-white/12'
                          }`}
                        >
                          DoF {settings.dofEnabled ? 'On' : 'Off'}
                        </button>
                      </div>
                    </div>
                    <input
                      id="photo-focus-slider"
                      type="range"
                      min={1.2}
                      max={45}
                      step={0.2}
                      value={settings.focusDistance}
                      onChange={(e) => onUpdateSettings({ focusDistance: parseFloat(e.target.value) })}
                      className="w-full accent-[#5eead4] cursor-pointer"
                    />
                  </div>

                  {/* Aperture / Depth-of-Field Bokeh Strength */}
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="photo-aperture-slider" className="text-[#c8d5e2] font-medium">
                        Aperture (Bokeh)
                      </label>
                      <span className="font-mono-num tabular-nums text-[#e09f3e]">
                        {bokeh.fStopLabel} ({settings.aperture.toFixed(1)})
                      </span>
                    </div>
                    <input
                      id="photo-aperture-slider"
                      type="range"
                      min={0}
                      max={10}
                      step={0.2}
                      value={settings.aperture}
                      disabled={!settings.dofEnabled}
                      onChange={(e) => onUpdateSettings({ aperture: parseFloat(e.target.value) })}
                      className="w-full accent-[#e09f3e] cursor-pointer disabled:opacity-40"
                    />
                  </div>

                  {/* Max Bokeh Blur */}
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="photo-blur-slider" className="text-[#c8d5e2] font-medium">
                        Blur Intensity
                      </label>
                      <span className="font-mono-num tabular-nums text-[#b5c4d3]">
                        {Math.round((settings.maxBlur / 0.025) * 100)}%
                      </span>
                    </div>
                    <input
                      id="photo-blur-slider"
                      type="range"
                      min={0.002}
                      max={0.025}
                      step={0.001}
                      value={settings.maxBlur}
                      disabled={!settings.dofEnabled}
                      onChange={(e) => onUpdateSettings({ maxBlur: parseFloat(e.target.value) })}
                      className="w-full accent-[#5eead4] cursor-pointer disabled:opacity-40"
                    />
                  </div>

                  {/* Field of View */}
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="photo-fov-slider" className="text-[#c8d5e2] font-medium">
                        Field of View
                      </label>
                      <span className="font-mono-num tabular-nums text-[#eef4f9]">
                        {Math.round(settings.fov)}° ({bokeh.focalLengthMm}mm)
                      </span>
                    </div>
                    <input
                      id="photo-fov-slider"
                      type="range"
                      min={28}
                      max={95}
                      step={1}
                      value={settings.fov}
                      onChange={(e) => onUpdateSettings({ fov: parseFloat(e.target.value) })}
                      className="w-full accent-[#5eead4] cursor-pointer"
                    />
                  </div>

                  {/* Camera Roll (Dutch Angle) */}
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="photo-roll-slider" className="text-[#c8d5e2] font-medium">
                        Camera Roll
                      </label>
                      <span className="font-mono-num tabular-nums text-[#eef4f9]">
                        {settings.rollDeg > 0 ? `+${Math.round(settings.rollDeg)}°` : `${Math.round(settings.rollDeg)}°`}
                      </span>
                    </div>
                    <input
                      id="photo-roll-slider"
                      type="range"
                      min={-35}
                      max={35}
                      step={1}
                      value={settings.rollDeg}
                      onChange={(e) => onUpdateSettings({ rollDeg: parseFloat(e.target.value) })}
                      className="w-full accent-[#5eead4] cursor-pointer"
                    />
                  </div>

                  {/* Exposure */}
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="photo-exposure-slider" className="text-[#c8d5e2] font-medium">
                        Exposure
                      </label>
                      <span className="font-mono-num tabular-nums text-[#eef4f9]">
                        {settings.exposure.toFixed(2)} EV
                      </span>
                    </div>
                    <input
                      id="photo-exposure-slider"
                      type="range"
                      min={0.65}
                      max={1.65}
                      step={0.02}
                      value={settings.exposure}
                      onChange={(e) => onUpdateSettings({ exposure: parseFloat(e.target.value) })}
                      className="w-full accent-[#e09f3e] cursor-pointer"
                    />
                  </div>
                </div>
              )}

              {activeTab === 'filters' && (
                <div className="space-y-3">
                  {/* Sci-Fi Filter Presets */}
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                    {PHOTO_FILTER_ORDER.map((fid) => {
                      const f = PHOTO_FILTER_PRESETS[fid];
                      const active = settings.filter === fid;
                      return (
                        <button
                          key={fid}
                          type="button"
                          onClick={() => onUpdateSettings({ filter: fid })}
                          className={`h-9 px-2.5 flex items-center gap-2 text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-[#172532] text-[#eef4f9] border-[#5eead4]'
                              : 'bg-[#0f161f] text-[#a7b9ca] hover:text-white border-white/10'
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 shrink-0 border border-white/25"
                            style={{ backgroundColor: f.swatch }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{f.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Vignette, Film Grain, Grid & Letterbox */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-5 gap-y-2.5 items-center">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-xs">
                        <label htmlFor="photo-vignette-slider" className="text-[#c8d5e2] font-medium">
                          Vignette
                        </label>
                        <span className="font-mono-num tabular-nums text-[#b5c4d3]">
                          {Math.round(settings.vignette * 100)}%
                        </span>
                      </div>
                      <input
                        id="photo-vignette-slider"
                        type="range"
                        min={0}
                        max={1}
                        step={0.04}
                        value={settings.vignette}
                        onChange={(e) => onUpdateSettings({ vignette: parseFloat(e.target.value) })}
                        className="w-full accent-[#5eead4] cursor-pointer"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-xs">
                        <label htmlFor="photo-grain-slider" className="text-[#c8d5e2] font-medium">
                          Film Grain
                        </label>
                        <span className="font-mono-num tabular-nums text-[#b5c4d3]">
                          {Math.round((settings.filmGrain / 0.35) * 100)}%
                        </span>
                      </div>
                      <input
                        id="photo-grain-slider"
                        type="range"
                        min={0}
                        max={0.35}
                        step={0.01}
                        value={settings.filmGrain}
                        onChange={(e) => onUpdateSettings({ filmGrain: parseFloat(e.target.value) })}
                        className="w-full accent-[#5eead4] cursor-pointer"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {(['none', 'thirds', 'crosshair'] as PhotoGridMode[]).map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => onUpdateSettings({ gridOverlay: g })}
                          className={`h-8 px-2.5 text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                            settings.gridOverlay === g
                              ? 'bg-[#172532] text-[#5eead4] border-[#5eead4]/55'
                              : 'bg-[#0f161f] text-[#9fb1c4] border-white/10 hover:text-white'
                          }`}
                        >
                          {g === 'none' ? 'No Grid' : g === 'thirds' ? 'Thirds' : 'Crosshair'}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ letterbox: !settings.letterbox })}
                        className={`h-8 px-2.5 text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                          settings.letterbox
                            ? 'bg-[#e09f3e]/20 text-[#e09f3e] border-[#e09f3e]/60'
                            : 'bg-[#0f161f] text-[#9fb1c4] border-white/10 hover:text-white'
                        }`}
                      >
                        2.39:1 Scope
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'camera' && (
                <div className="flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ cameraMode: 'orbit' })}
                        className={`h-8 px-3 text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                          settings.cameraMode === 'orbit'
                            ? 'bg-[#172532] text-[#5eead4] border-[#5eead4]/55'
                            : 'bg-[#0f161f] text-[#9fb1c4] border-white/10 hover:text-white'
                        }`}
                      >
                        Orbit Around Subject
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ cameraMode: 'free' })}
                        className={`h-8 px-3 text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                          settings.cameraMode === 'free'
                            ? 'bg-[#172532] text-[#5eead4] border-[#5eead4]/55'
                            : 'bg-[#0f161f] text-[#9fb1c4] border-white/10 hover:text-white'
                        }`}
                      >
                        Free-Cam Fly
                      </button>
                    </div>

                    {/* Accessible & Touch-Friendly Free-Cam Rotation & Zoom Nudges */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onNudgeCamera(0.32, 0, 0)}
                        className="h-8 px-2.5 text-xs font-medium text-[#dde6ef] bg-[#111922] hover:bg-[#1c2836] border border-white/12 cursor-pointer"
                      >
                        Rotate Left
                      </button>
                      <button
                        type="button"
                        onClick={() => onNudgeCamera(-0.32, 0, 0)}
                        className="h-8 px-2.5 text-xs font-medium text-[#dde6ef] bg-[#111922] hover:bg-[#1c2836] border border-white/12 cursor-pointer"
                      >
                        Rotate Right
                      </button>
                      <button
                        type="button"
                        onClick={() => onNudgeCamera(0, 0.2, 0)}
                        className="h-8 px-2.5 text-xs font-medium text-[#dde6ef] bg-[#111922] hover:bg-[#1c2836] border border-white/12 cursor-pointer"
                      >
                        Tilt Up
                      </button>
                      <button
                        type="button"
                        onClick={() => onNudgeCamera(0, -0.2, 0)}
                        className="h-8 px-2.5 text-xs font-medium text-[#dde6ef] bg-[#111922] hover:bg-[#1c2836] border border-white/12 cursor-pointer"
                      >
                        Tilt Down
                      </button>
                      <button
                        type="button"
                        onClick={() => onNudgeCamera(0, 0, -0.9)}
                        className="h-8 px-2.5 text-xs font-medium text-[#dde6ef] bg-[#111922] hover:bg-[#1c2836] border border-white/12 cursor-pointer"
                      >
                        Zoom In
                      </button>
                      <button
                        type="button"
                        onClick={() => onNudgeCamera(0, 0, 0.9)}
                        className="h-8 px-2.5 text-xs font-medium text-[#dde6ef] bg-[#111922] hover:bg-[#1c2836] border border-white/12 cursor-pointer"
                      >
                        Zoom Out
                      </button>
                    </div>
                  </div>
                  <div className="text-[11px] text-[#9fb1c4]">
                    Drag viewport to rotate · Scroll wheel to zoom · WASD move / pan · Q / E elevation · Shift fast fly · H hide UI · Esc exit
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Compact Captured Photo Thumbnail Confirmation (Top-Right) */}
      {lastCaptureUrl && !uiHidden && (
        <div className="fixed top-4 right-5 w-48 bg-[#0a0f15]/95 border border-[#5eead4]/45 p-2 shadow-xl pointer-events-auto">
          <img
            src={lastCaptureUrl}
            alt="Captured Photo Mode screenshot preview"
            className="w-full h-24 object-cover border border-white/12"
          />
          <div className="mt-1.5 flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-semibold text-[#5eead4]">Saved PNG</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Download captured photo again"
                onClick={() => triggerPngDownload(lastCaptureUrl)}
                className="p-1 text-[#eef4f9] hover:text-[#5eead4] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Dismiss capture preview"
                onClick={() => setLastCaptureUrl(null)}
                className="p-1 text-[#9fb1c4] hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
