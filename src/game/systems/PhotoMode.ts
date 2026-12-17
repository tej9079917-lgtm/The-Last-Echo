/**
 * Pure Cinematic Photo Mode Controller & Optical Math.
 * Decoupled from Three.js/DOM so camera movement, orbit math, Depth-of-Field
 * aperture/focus calibration, and sci-fi color filter presets are unit-tested.
 */

export type PhotoFilterId =
  | 'original'
  | 'echo_cyan'
  | 'sector_noir'
  | 'solar_dusk'
  | 'cryo_chrome'
  | 'fracture_amber';

export type PhotoGridMode = 'none' | 'thirds' | 'crosshair';
export type PhotoCamMode = 'orbit' | 'free';

export interface PhotoModeSettings {
  dofEnabled: boolean;
  focusDistance: number; // 1.2 .. 45.0 meters
  aperture: number; // 0.0 .. 10.0 (higher = shallower depth of field / stronger bokeh)
  maxBlur: number; // 0.0 .. 0.025 shader blur cap
  fov: number; // 28 .. 95 degrees
  rollDeg: number; // -35 .. +35 degrees Dutch tilt
  exposure: number; // 0.65 .. 1.65
  vignette: number; // 0.0 .. 1.0
  filmGrain: number; // 0.0 .. 0.35
  filter: PhotoFilterId;
  letterbox: boolean;
  gridOverlay: PhotoGridMode;
  cameraMode: PhotoCamMode;
}

export interface PhotoCameraState {
  x: number;
  y: number;
  z: number;
  yaw: number; // radians
  pitch: number; // radians
  orbitDistance: number; // 1.4 .. 16.0m
  anchorX: number;
  anchorY: number;
  anchorZ: number;
}

export interface PhotoCamMoveInput {
  forward: number; // -1..1
  right: number; // -1..1
  up: number; // -1..1
  yawDelta: number; // radians
  pitchDelta: number; // radians
  zoomDelta: number; // positive = zoom out, negative = zoom in
  fast: boolean;
}

export interface PhotoFilterPreset {
  id: PhotoFilterId;
  label: string;
  swatch: string;
  /** CSS filter string applied for real-time grading & 2D export compositing */
  cssFilter: string;
  /** Subtle RGBA color wash overlaid during capture & live preview */
  tintOverlay: string;
  /** Vignette tint color */
  vignetteColor: string;
}

export const PHOTO_FILTER_PRESETS: Record<PhotoFilterId, PhotoFilterPreset> = {
  original: {
    id: 'original',
    label: 'Original',
    swatch: '#94a3b8',
    cssFilter: 'none',
    tintOverlay: 'rgba(0, 0, 0, 0)',
    vignetteColor: 'rgba(4, 7, 11, 1)',
  },
  echo_cyan: {
    id: 'echo_cyan',
    label: 'Echo Cyan',
    swatch: '#5eead4',
    cssFilter: 'contrast(1.14) saturate(1.18) hue-rotate(-10deg) brightness(1.02)',
    tintOverlay: 'rgba(18, 128, 132, 0.14)',
    vignetteColor: 'rgba(4, 24, 30, 1)',
  },
  sector_noir: {
    id: 'sector_noir',
    label: 'Sector Noir',
    swatch: '#e2e8f0',
    cssFilter: 'grayscale(0.92) contrast(1.34) brightness(0.98)',
    tintOverlay: 'rgba(14, 22, 34, 0.12)',
    vignetteColor: 'rgba(3, 5, 8, 1)',
  },
  solar_dusk: {
    id: 'solar_dusk',
    label: 'Solar Dusk',
    swatch: '#f59e0b',
    cssFilter: 'sepia(0.32) contrast(1.16) saturate(1.28) brightness(1.03)',
    tintOverlay: 'rgba(180, 92, 24, 0.13)',
    vignetteColor: 'rgba(26, 12, 5, 1)',
  },
  cryo_chrome: {
    id: 'cryo_chrome',
    label: 'Cryo Chrome',
    swatch: '#38bdf8',
    cssFilter: 'contrast(1.22) saturate(0.76) hue-rotate(14deg) brightness(1.05)',
    tintOverlay: 'rgba(36, 98, 165, 0.15)',
    vignetteColor: 'rgba(6, 16, 30, 1)',
  },
  fracture_amber: {
    id: 'fracture_amber',
    label: 'Fracture',
    swatch: '#fb7185',
    cssFilter: 'contrast(1.26) saturate(1.32) hue-rotate(-24deg)',
    tintOverlay: 'rgba(135, 36, 62, 0.12)',
    vignetteColor: 'rgba(22, 6, 12, 1)',
  },
};

export const PHOTO_FILTER_ORDER: PhotoFilterId[] = [
  'original',
  'echo_cyan',
  'sector_noir',
  'solar_dusk',
  'cryo_chrome',
  'fracture_amber',
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function createDefaultPhotoSettings(): PhotoModeSettings {
  return {
    dofEnabled: true,
    focusDistance: 4.2,
    aperture: 3.4,
    maxBlur: 0.011,
    fov: 54,
    rollDeg: 0,
    exposure: 1.12,
    vignette: 0.36,
    filmGrain: 0.08,
    filter: 'original',
    letterbox: false,
    gridOverlay: 'thirds',
    cameraMode: 'orbit',
  };
}

export function clampPhotoSettings(
  current: PhotoModeSettings,
  patch: Partial<PhotoModeSettings>,
): PhotoModeSettings {
  return {
    dofEnabled: typeof patch.dofEnabled === 'boolean' ? patch.dofEnabled : current.dofEnabled,
    focusDistance: clamp(
      typeof patch.focusDistance === 'number' ? patch.focusDistance : current.focusDistance,
      1.2,
      45.0,
    ),
    aperture: clamp(typeof patch.aperture === 'number' ? patch.aperture : current.aperture, 0.0, 10.0),
    maxBlur: clamp(typeof patch.maxBlur === 'number' ? patch.maxBlur : current.maxBlur, 0.0, 0.025),
    fov: clamp(typeof patch.fov === 'number' ? patch.fov : current.fov, 28, 95),
    rollDeg: clamp(typeof patch.rollDeg === 'number' ? patch.rollDeg : current.rollDeg, -35, 35),
    exposure: clamp(typeof patch.exposure === 'number' ? patch.exposure : current.exposure, 0.65, 1.65),
    vignette: clamp(typeof patch.vignette === 'number' ? patch.vignette : current.vignette, 0, 1),
    filmGrain: clamp(typeof patch.filmGrain === 'number' ? patch.filmGrain : current.filmGrain, 0, 0.35),
    filter: patch.filter && PHOTO_FILTER_PRESETS[patch.filter] ? patch.filter : current.filter,
    letterbox: typeof patch.letterbox === 'boolean' ? patch.letterbox : current.letterbox,
    gridOverlay: patch.gridOverlay ?? current.gridOverlay,
    cameraMode: patch.cameraMode ?? current.cameraMode,
  };
}

export function createInitialPhotoCamera(
  anchor: { x: number; y: number; z: number },
  playerYaw: number,
  playerPitch: number,
): PhotoCameraState {
  const orbitDistance = 4.2;
  const yaw = playerYaw + 0.42; // Slight dramatic 3/4 hero angle on entry
  const pitch = clamp(playerPitch - 0.12, -0.65, 0.65);
  const cosP = Math.cos(pitch);
  const x = anchor.x + Math.sin(yaw) * cosP * orbitDistance;
  const y = Math.max(anchor.y - 0.75, anchor.y - Math.sin(pitch) * orbitDistance + 0.25);
  const z = anchor.z + Math.cos(yaw) * cosP * orbitDistance;

  return {
    x,
    y,
    z,
    yaw,
    pitch,
    orbitDistance,
    anchorX: anchor.x,
    anchorY: anchor.y,
    anchorZ: anchor.z,
  };
}

/**
 * Advances Photo Mode camera in either Orbit (rotates around Subject 07 / anchor)
 * or Free Fly mode (full 6-DoF movement constrained within a safe tether sphere
 * around the player so the camera never exits streamed level bounds).
 */
export function stepPhotoCamera(
  cam: PhotoCameraState,
  mode: PhotoCamMode,
  input: PhotoCamMoveInput,
  dt: number,
  maxTetherRadius = 22.0,
): PhotoCameraState {
  const next: PhotoCameraState = { ...cam };
  next.yaw += input.yawDelta;
  next.pitch = clamp(next.pitch + input.pitchDelta, -1.32, 1.32);

  const speed = input.fast ? 11.5 : 5.6;
  const sinY = Math.sin(next.yaw);
  const cosY = Math.cos(next.yaw);
  const cosP = Math.cos(next.pitch);
  const sinP = Math.sin(next.pitch);

  if (mode === 'orbit') {
    next.orbitDistance = clamp(next.orbitDistance + input.zoomDelta, 1.4, 16.0);

    // Allow subtle WASD/QE pan of the orbit anchor around the player
    if (Math.abs(input.forward) > 1e-4 || Math.abs(input.right) > 1e-4 || Math.abs(input.up) > 1e-4) {
      const panSpd = speed * 0.65 * dt;
      next.anchorX += (-sinY * input.forward + cosY * input.right) * panSpd;
      next.anchorZ += (-cosY * input.forward - sinY * input.right) * panSpd;
      next.anchorY = clamp(next.anchorY + input.up * panSpd, cam.anchorY - 3.5, cam.anchorY + 8.0);
    }

    next.x = next.anchorX + sinY * cosP * next.orbitDistance;
    next.y = Math.max(0.28, next.anchorY - sinP * next.orbitDistance);
    next.z = next.anchorZ + cosY * cosP * next.orbitDistance;
    return next;
  }

  // Free Fly mode: move directly along camera view forward/right/up vectors
  const fwdX = -sinY * cosP;
  const fwdY = sinP;
  const fwdZ = -cosY * cosP;
  const rightX = cosY;
  const rightZ = -sinY;

  const moveDist = speed * dt;
  next.x += (fwdX * input.forward + rightX * input.right) * moveDist;
  next.y += (fwdY * input.forward + input.up) * moveDist;
  next.z += (fwdZ * input.forward + rightZ * input.right) * moveDist;

  // Scroll wheel gently dollies forward/back in Free mode too
  if (Math.abs(input.zoomDelta) > 1e-4) {
    next.x -= fwdX * input.zoomDelta * 0.7;
    next.y -= fwdY * input.zoomDelta * 0.7;
    next.z -= fwdZ * input.zoomDelta * 0.7;
  }

  // Clamp within tether sphere around anchor & keep above floor
  const dx = next.x - next.anchorX;
  const dy = next.y - next.anchorY;
  const dz = next.z - next.anchorZ;
  const dist = Math.hypot(dx, dy, dz);
  if (dist > maxTetherRadius) {
    const scale = maxTetherRadius / dist;
    next.x = next.anchorX + dx * scale;
    next.y = next.anchorY + dy * scale;
    next.z = next.anchorZ + dz * scale;
  }
  next.y = clamp(next.y, 0.28, next.anchorY + 14.0);
  return next;
}

export interface BokehUniformCalibration {
  enabled: boolean;
  focus: number;
  aperture: number;
  maxblur: number;
  fStopLabel: string;
  focalLengthMm: number;
  /** CSS peripheral blur pixel value for software-WebGL optical depth fallback */
  edgeBlurPx: number;
}

export function computeBokehUniforms(settings: PhotoModeSettings): BokehUniformCalibration {
  const active = settings.dofEnabled && settings.aperture > 0.05;
  // Map 0..10 aperture intensity to cinema f-stop f/16 (sharp) -> f/1.2 (shallow bokeh)
  const fStop = 16.0 * Math.pow(1.2 / 16.0, clamp(settings.aperture, 0, 10) / 10);
  const fStopLabel = fStop < 4 ? `f/${fStop.toFixed(1)}` : `f/${Math.round(fStop)}`;

  // 35mm full-frame equivalent focal length from vertical FOV
  const vFovRad = (clamp(settings.fov, 28, 95) * Math.PI) / 180;
  const focalLengthMm = Math.round(12 / Math.tan(vFovRad * 0.5));

  // Calibrated Three.js BokehPass aperture scale (0.0001 .. 0.0022)
  const bokehAperture = active ? (settings.aperture / 10) * 0.0018 : 0;
  const bokehMaxBlur = active ? clamp(settings.maxBlur * (0.45 + settings.aperture * 0.1), 0.001, 0.024) : 0;
  const edgeBlurPx = active ? Number(((settings.aperture / 10) * 5.2).toFixed(2)) : 0;

  return {
    enabled: active,
    focus: settings.focusDistance,
    aperture: bokehAperture,
    maxblur: bokehMaxBlur,
    fStopLabel,
    focalLengthMm,
    edgeBlurPx,
  };
}

export function buildCompositeCssFilter(settings: PhotoModeSettings): string {
  const preset = PHOTO_FILTER_PRESETS[settings.filter] ?? PHOTO_FILTER_PRESETS.original;
  const parts: string[] = [];
  if (preset.cssFilter !== 'none') {
    parts.push(preset.cssFilter);
  }
  const brightnessRatio = clamp(settings.exposure / 1.12, 0.55, 1.55);
  if (Math.abs(brightnessRatio - 1) > 0.02) {
    parts.push(`brightness(${brightnessRatio.toFixed(2)})`);
  }
  return parts.length > 0 ? parts.join(' ') : 'none';
}
