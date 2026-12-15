export type GraphicsQualityPreset = 'ultra_low' | 'low' | 'medium' | 'high';

export interface GraphicsQualityConfig {
  id: GraphicsQualityPreset;
  /** Maximum WebGL pixel ratio (desktop / mobile) */
  maxDprDesktop: number;
  maxDprMobile: number;
  /** Real-time directional shadow map (disabled automatically on software WebGL) */
  shadowsEnabled: boolean;
  shadowMapSize: number;
  /** Fullscreen post-processing render target (astigmatism, distortion pulse, chronos) */
  postProcessing: boolean;
  /** Enable 6-tap astigmatic halo streak inside post shader */
  astigmatism: boolean;
  /** Render the procedural Perlin FBM fog layer in all arenas (false = fog_desert only) */
  fogOverlayAllArenas: boolean;
  /** Render decorative architectural props (plinths, spires, anchors). Columns Zone columns always stay visible. */
  decorativeProps: 'full' | 'plinths_only' | 'off';
  /** Render BackSide ink outlines on standard enemies and Chimera crowns */
  enemyOutlines: boolean;
  /** Render BackSide ink outlines on physical disassembly shards */
  shardOutlines: boolean;
  /** Max shards rendered per geometry shape (cube/wedge/slab/prism) */
  maxShardsPerShape: number;
  /** Fraction of shards spawned by the simulation engine (saves CPU physics on low-end) */
  engineShardScale: number;
  /** Max optical starburst flares rendered per frame */
  maxFlares: number;
  /** Max critical hit popups rendered per frame & whether to allocate per-text gradients */
  maxCritPopups: number;
  critPopupGradients: boolean;
  /** Whether minor non-elite swarm enemies cast ground contact shadows */
  minorContactShadows: boolean;
  /** Floor texture anisotropic filtering cap */
  floorAnisotropy: number;
  /** Max shockwave rings rendered per frame */
  maxRings: number;
  /** Max weapon/motion trail segments rendered per frame */
  maxTrails: number;
  /** Render simplified 2-octave fog shader instead of 4-octave domain-warped FBM */
  fogLowOctave: boolean;
  /** Skip heavy per-pixel floor FBM & 14-step raymarching chasm shader (high keeps full detail) */
  simpleFloorShader: boolean;
  /** Minimum ms interval between 3D renders on ultra-low GPUs (0 = uncapped vsync) */
  minRenderIntervalMs: number;
  /** HUD React state sync cadence in milliseconds (higher saves main-thread CPU on ultra-low) */
  hudSyncMs: number;
}

export const GRAPHICS_QUALITY_ORDER: readonly GraphicsQualityPreset[] = [
  'ultra_low',
  'low',
  'medium',
  'high',
];

export const GRAPHICS_QUALITY_CONFIGS: Record<GraphicsQualityPreset, GraphicsQualityConfig> = {
  ultra_low: {
    id: 'ultra_low',
    maxDprDesktop: 0.55,
    maxDprMobile: 0.5,
    shadowsEnabled: false,
    shadowMapSize: 256,
    postProcessing: false,
    astigmatism: false,
    fogOverlayAllArenas: false,
    decorativeProps: 'plinths_only',
    enemyOutlines: true,
    shardOutlines: false,
    maxShardsPerShape: 4,
    engineShardScale: 0.08,
    maxFlares: 16,
    maxCritPopups: 3,
    critPopupGradients: false,
    minorContactShadows: false,
    floorAnisotropy: 1,
    maxRings: 10,
    maxTrails: 8,
    fogLowOctave: true,
    simpleFloorShader: true,
    minRenderIntervalMs: 30,
    hudSyncMs: 180,
  },
  low: {
    id: 'low',
    maxDprDesktop: 0.72,
    maxDprMobile: 0.68,
    shadowsEnabled: false,
    shadowMapSize: 256,
    postProcessing: false,
    astigmatism: false,
    fogOverlayAllArenas: false,
    decorativeProps: 'plinths_only',
    enemyOutlines: true,
    shardOutlines: false,
    maxShardsPerShape: 10,
    engineShardScale: 0.16,
    maxFlares: 36,
    maxCritPopups: 6,
    critPopupGradients: false,
    minorContactShadows: false,
    floorAnisotropy: 1,
    maxRings: 18,
    maxTrails: 18,
    fogLowOctave: true,
    simpleFloorShader: true,
    minRenderIntervalMs: 0,
    hudSyncMs: 140,
  },
  medium: {
    id: 'medium',
    maxDprDesktop: 0.88,
    maxDprMobile: 0.82,
    shadowsEnabled: false,
    shadowMapSize: 512,
    postProcessing: false,
    astigmatism: false,
    fogOverlayAllArenas: false,
    decorativeProps: 'plinths_only',
    enemyOutlines: true,
    shardOutlines: false,
    maxShardsPerShape: 24,
    engineShardScale: 0.35,
    maxFlares: 80,
    maxCritPopups: 12,
    critPopupGradients: false,
    minorContactShadows: false,
    floorAnisotropy: 1,
    maxRings: 30,
    maxTrails: 36,
    fogLowOctave: true,
    simpleFloorShader: true,
    minRenderIntervalMs: 0,
    hudSyncMs: 110,
  },
  high: {
    id: 'high',
    maxDprDesktop: 1.75,
    maxDprMobile: 1.35,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    postProcessing: true,
    astigmatism: true,
    fogOverlayAllArenas: true,
    decorativeProps: 'full',
    enemyOutlines: true,
    shardOutlines: true,
    maxShardsPerShape: 96,
    engineShardScale: 1.0,
    maxFlares: 240,
    maxCritPopups: 36,
    critPopupGradients: true,
    minorContactShadows: true,
    floorAnisotropy: 4,
    maxRings: 72,
    maxTrails: 110,
    fogLowOctave: false,
    simpleFloorShader: false,
    minRenderIntervalMs: 0,
    hudSyncMs: 85,
  },
};

export const QUALITY_STORAGE_KEY = 'magic_geometry_graphics_quality';
export const AUTO_DOWNGRADE_STORAGE_KEY = 'magic_geometry_auto_downgrade';

export function isGraphicsQualityPreset(v: unknown): v is GraphicsQualityPreset {
  return v === 'ultra_low' || v === 'low' || v === 'medium' || v === 'high';
}

export function getLowerGraphicsQuality(
  current: GraphicsQualityPreset
): GraphicsQualityPreset | null {
  const idx = GRAPHICS_QUALITY_ORDER.indexOf(current);
  if (idx <= 0) return null;
  return GRAPHICS_QUALITY_ORDER[idx - 1];
}

export function getHigherGraphicsQuality(
  current: GraphicsQualityPreset,
  ceiling: GraphicsQualityPreset = 'high'
): GraphicsQualityPreset | null {
  const idx = GRAPHICS_QUALITY_ORDER.indexOf(current);
  const ceilIdx = GRAPHICS_QUALITY_ORDER.indexOf(ceiling);
  if (idx < 0 || idx >= ceilIdx || idx >= GRAPHICS_QUALITY_ORDER.length - 1) return null;
  return GRAPHICS_QUALITY_ORDER[idx + 1];
}

export function detectDefaultGraphicsQuality(
  isSoftwareGl = false,
  isMobile = false
): GraphicsQualityPreset {
  if (isSoftwareGl) return 'low';
  if (typeof navigator !== 'undefined') {
    const cores = navigator.hardwareConcurrency ?? 8;
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
    if (cores <= 2 || mem <= 2) return 'ultra_low';
    if (isMobile || cores <= 4 || mem <= 4) return 'medium';
  }
  return isMobile ? 'medium' : 'high';
}

export function loadSavedGraphicsQuality(): GraphicsQualityPreset {
  if (typeof window !== 'undefined') {
    const raw = localStorage.getItem(QUALITY_STORAGE_KEY);
    if (isGraphicsQualityPreset(raw)) return raw;
    const isMobile =
      Boolean(window.matchMedia?.('(pointer: coarse)').matches) ||
      Math.min(window.innerWidth, window.innerHeight) < 768;
    return detectDefaultGraphicsQuality(false, isMobile);
  }
  return 'high';
}

export function saveGraphicsQuality(preset: GraphicsQualityPreset): void {
  if (typeof window !== 'undefined') {
    localStorage.setItem(QUALITY_STORAGE_KEY, preset);
  }
}

export function loadAutoDowngradeEnabled(): boolean {
  if (typeof window !== 'undefined') {
    const raw = localStorage.getItem(AUTO_DOWNGRADE_STORAGE_KEY);
    if (raw !== null) return raw !== 'false';
  }
  return true;
}

export function saveAutoDowngradeEnabled(enabled: boolean): void {
  if (typeof window !== 'undefined') {
    localStorage.setItem(AUTO_DOWNGRADE_STORAGE_KEY, String(enabled));
  }
}
