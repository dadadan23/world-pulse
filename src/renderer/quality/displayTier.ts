/** Startup capability check that picks a display tier (SPEC-384 sections 2 and 6.1, option B). */

export type DisplayTier = 'floor' | 'recommended' | 'showpiece';

export interface DeviceCapabilities {
  /** Unmasked WebGL renderer string; null when the browser hides it. */
  renderer: string | null;
  cores?: number;
  /** `navigator.deviceMemory` in GB; Chromium only. */
  memoryGb?: number;
  /** Screen size in physical pixels. */
  screenWidth: number;
  screenHeight: number;
  maxTextureSize: number;
}

const SOFTWARE = /swiftshader|llvmpipe|software|basic render/i;
const LOW_POWER = /videocore|v3d|mali|adreno.*\b[345]\d\d\b|intel.*\bhd graphics/i;
const SHOWPIECE =
  /apple m\d+ (pro|max|ultra)|geforce (rtx|gtx 16[68]0|gtx 10[78]0)|radeon (rx [679]\d{3}|pro)/i;
const CAPABLE = /apple m\d|iris|geforce|radeon|quadro|intel.*arc/i;

/**
 * Masked (including Safari's generic `Apple GPU`) or unknown renderer strings fall back on the CPU: Recommended needs at least 8 logical
 * cores and, where reported, 8 GB of memory. Anything less is treated as Floor, because starting
 * low on a fast machine only costs resolution while starting high on a slow one stutters.
 */
export function detectDisplayTier(device: DeviceCapabilities): DisplayTier {
  const { renderer, cores = 0, memoryGb, screenWidth, screenHeight, maxTextureSize } = device;
  if (maxTextureSize > 0 && maxTextureSize < 4096) return 'floor';
  if (renderer) {
    if (SOFTWARE.test(renderer) || LOW_POWER.test(renderer)) return 'floor';
    const is4k = Math.max(screenWidth, screenHeight) >= 3840;
    if (SHOWPIECE.test(renderer)) return is4k ? 'showpiece' : 'recommended';
    if (CAPABLE.test(renderer)) return 'recommended';
  }
  return cores >= 8 && (memoryGb === undefined || memoryGb >= 8) ? 'recommended' : 'floor';
}

/** Test-only override, `?tier=floor|recommended|showpiece`. Not shown in the UI. */
export function parseTierOverride(search: string): DisplayTier | null {
  const value = new URLSearchParams(search).get('tier');
  return value === 'floor' || value === 'recommended' || value === 'showpiece' ? value : null;
}

function probeWebGl(): Pick<DeviceCapabilities, 'renderer' | 'maxTextureSize'> {
  const unknown = { renderer: null, maxTextureSize: 0 };
  if (typeof WebGL2RenderingContext === 'undefined') return unknown;
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return unknown;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : null;
  const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return { renderer, maxTextureSize };
}

const override = typeof window === 'undefined' ? null : parseTierOverride(window.location.search);
let detected: DisplayTier | null = null;

/** The tier for this session: probed once, on first use. */
export function getDisplayTier(): DisplayTier {
  if (override) return override;
  detected ??= detectDisplayTier({
    ...probeWebGl(),
    cores: navigator.hardwareConcurrency,
    memoryGb: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
    screenWidth: window.screen.width * window.devicePixelRatio,
    screenHeight: window.screen.height * window.devicePixelRatio,
  });
  return detected;
}
