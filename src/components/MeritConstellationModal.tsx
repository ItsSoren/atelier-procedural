import { AnimatePresence, motion } from 'motion/react';
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CONSTELLATION_EDGES,
  MERIT_KILLS_COST,
  MERIT_MAX_CAPS,
  MERIT_POWERFUL_COST,
  MERIT_SKILLS,
  MERIT_SKILL_ORDER,
  MERIT_TIER_META,
  MERIT_ULTIMATE_COST,
  computeMeritBonuses,
  countSocketedByTier,
  formatSkillLiveEffect,
  formatSkillShortBadge,
  forgeNormalMerit,
  forgePowerfulMerit,
  forgeUltimateMerit,
  getSkillPowerUnits,
  getTotalMeritCounts,
  moveSocketedMeritOrb,
  socketMeritOrb,
  unsocketAllMerits,
  unsocketMeritOrb,
} from '../game/merits';
import {
  CONSTELLATION_UNLOCK_LEVELS,
  getUnlockKey,
  isConstellationSkillUnlocked,
} from '../game/progression';
import {
  WEAPON_DEFS,
  getWeaponBaseText,
  getWeaponUltimateText,
  getWeaponVariantText,
  isCrossBranchUltimate,
} from '../game/catalog';
import {
  MAX_WEAPON_MASTERY_RANK,
  SANCTUARY_WEAPON_EDGES,
  SANCTUARY_WEAPON_NODE_MAP,
  SANCTUARY_WEAPON_NODES,
  SANCTUARY_WEAPON_TIER_ANCHORS,
  getPrerequisiteVariantsForUltimate,
  getUltimateCost,
  getVariantCost,
  getWeaponMasteryBonus,
  getWeaponMasteryRankCost,
  getWeaponNodeUnlockStats,
  getWeaponTreeSummary,
  hasUltimatePrerequisiteMet,
  isDefaultUnlockedUltimate,
  isUltimateUnlocked,
  isVariantUnlocked,
  purchaseWeaponMasteryRank,
  purchaseWeaponUltimate,
  purchaseWeaponVariant,
} from '../game/weaponTree';
import type { MonolithSceneRenderer } from '../game/monolithRenderer';
import type {
  AbilityRarity,
  MeritSkillId,
  MeritStore,
  MeritTier,
  UltimateVariantDef,
  UltimateVariantId,
  WeaponId,
  WeaponTreeStore,
  WeaponVariantDef,
  WeaponVariantId,
} from '../game/types';
import { AstralSkillLogo, MeritOrbVisual } from './AstralIcons';
import { ChromeTiltButton, getRarityChromeTint } from './ChromeTiltCard';
import { gameAudio } from '../game/sound';
import { UiIcon, WeaponIcon } from './MonolithIcons';
import { NotifyBadge, ScrollArea } from './ScrollArea';
import { useTranslation } from '../game/i18n';

export interface SanctuaryAvatarState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  moveAmt: number;
}

interface MeritConstellationModalProps {
  store: MeritStore;
  weaponTree: WeaponTreeStore;
  accountLevel: number;
  unseenKeys?: Set<string>;
  onAcknowledgeKeys?: (keys: string[]) => void;
  rendererRef: RefObject<MonolithSceneRenderer | null>;
  avatarRef: RefObject<SanctuaryAvatarState>;
  onChangeStore: (next: MeritStore) => void;
  onChangeWeaponTree: (next: WeaponTreeStore) => void;
  onActiveSkillChange?: (skillId: MeritSkillId | null) => void;
  onActiveWeaponChange?: (weaponId: WeaponId | null) => void;
  onForgeOrSocketPulse?: (strength?: number) => void;
  onClose: () => void;
}

interface DragState {
  tier: MeritTier;
  source:
    | { kind: 'reserve' }
    | { kind: 'socket'; skillId: MeritSkillId; slotIdx: number };
  startX: number;
  startY: number;
  curX: number;
  curY: number;
  moved: boolean;
}

const SANCTUARY_SPEED = 21.0; // 2x speed vs base Tesseract
const ISO_VERTICAL_COMP = 1.26;
const SANCTUARY_MIN_X = -38;
const SANCTUARY_MAX_X = 112;
const SANCTUARY_MIN_Z = -40;
const SANCTUARY_MAX_Z = 40;

const MERIT_COUNT = MERIT_SKILL_ORDER.length;
const WEAPON_COUNT = SANCTUARY_WEAPON_NODES.length;
const TIER_ANCHOR_COUNT = SANCTUARY_WEAPON_TIER_ANCHORS.length;

// Unified projection coordinate table: [0..9] Merit stars, [10..28] Weapon plinths, [29..30] Wing titles, [31..34] Weapon tier anchors
const ALL_PROJECTED_COORDS: Array<{ worldX: number; worldZ: number; worldY: number }> = [
  ...MERIT_SKILL_ORDER.map((id) => ({
    worldX: MERIT_SKILLS[id].worldX,
    worldZ: MERIT_SKILLS[id].worldZ,
    worldY: 0.28,
  })),
  ...SANCTUARY_WEAPON_NODES.map((n) => ({
    worldX: n.worldX,
    worldZ: n.worldZ,
    worldY: 1.55,
  })),
  { worldX: -20.5, worldZ: -17.5, worldY: 0.15 },
  { worldX: 42.0, worldZ: -35.5, worldY: 0.15 },
  ...SANCTUARY_WEAPON_TIER_ANCHORS.map((a) => ({
    worldX: a.worldX,
    worldZ: a.worldZ,
    worldY: 0.12,
  })),
];

const WEAPON_INDEX_BY_ID = new Map<WeaponId, number>(
  SANCTUARY_WEAPON_NODES.map((n, idx) => [n.weaponId, idx])
);

const RARITY_ACCENT: Record<AbilityRarity, { border: string; badgeBg: string; badgeText: string; labelFr: string; labelEn: string }> = {
  common: {
    border: '#52525B',
    badgeBg: '#F4F4F5',
    badgeText: '#3F3F46',
    labelFr: 'COMMUNE',
    labelEn: 'COMMON',
  },
  rare: {
    border: '#0284C7',
    badgeBg: '#E0F2FE',
    badgeText: '#0369A1',
    labelFr: 'RARE',
    labelEn: 'RARE',
  },
  epic: {
    border: '#7C3AED',
    badgeBg: '#EDE9FE',
    badgeText: '#6D28D9',
    labelFr: 'ÉPIQUE',
    labelEn: 'EPIC',
  },
};

interface MapTreeBranchNode {
  key: string;
  tier: 'root' | 'variant' | 'ultimate';
  worldX: number;
  worldZ: number;
  worldY: number;
  variant?: WeaponVariantDef;
  ultimate?: UltimateVariantDef;
}

interface MapTreeBranchEdge {
  key: string;
  fromKey: string;
  toKey: string;
  variantId?: WeaponVariantId;
  ultimateId?: UltimateVariantId;
}

function buildWeaponMapTreeLayout(weaponId: WeaponId): {
  nodes: MapTreeBranchNode[];
  edges: MapTreeBranchEdge[];
  centerWorldX: number;
  centerWorldZ: number;
} {
  const anchor = SANCTUARY_WEAPON_NODE_MAP[weaponId];
  const def = WEAPON_DEFS[weaponId];
  const variants = def.variants ?? [];
  const ultimates = def.ultimates ?? [];

  const nodes: MapTreeBranchNode[] = [
    {
      key: `root:${weaponId}`,
      tier: 'root',
      worldX: anchor.worldX,
      worldZ: anchor.worldZ,
      worldY: 1.55,
    },
  ];
  const edges: MapTreeBranchEdge[] = [];

  const varSpanZ = variants.length >= 3 ? 9.8 : 8.2;
  variants.forEach((v, vIdx) => {
    const zOff = (vIdx - (variants.length - 1) * 0.5) * varSpanZ;
    const vKey = `var:${v.id}`;
    nodes.push({
      key: vKey,
      tier: 'variant',
      worldX: anchor.worldX + 9.2,
      worldZ: anchor.worldZ + zOff,
      worldY: 0.65,
      variant: v,
    });
    edges.push({
      key: `root->${v.id}`,
      fromKey: `root:${weaponId}`,
      toKey: vKey,
      variantId: v.id,
    });
  });

  const ultSpanZ = ultimates.length >= 5 ? 6.2 : ultimates.length === 4 ? 7.0 : 7.8;
  ultimates.forEach((u, uIdx) => {
    const zOff = (uIdx - (ultimates.length - 1) * 0.5) * ultSpanZ;
    const uKey = `ult:${u.id}`;
    nodes.push({
      key: uKey,
      tier: 'ultimate',
      worldX: anchor.worldX + 19.0,
      worldZ: anchor.worldZ + zOff,
      worldY: 0.65,
      ultimate: u,
    });
  });

  if (variants.length > 0) {
    variants.forEach((v) => {
      v.ultimateIds.forEach((uId) => {
        if (ultimates.some((u) => u.id === uId)) {
          edges.push({
            key: `${v.id}->${uId}`,
            fromKey: `var:${v.id}`,
            toKey: `ult:${uId}`,
            variantId: v.id,
            ultimateId: uId,
          });
        }
      });
    });
  } else {
    ultimates.forEach((u) => {
      edges.push({
        key: `root->${u.id}`,
        fromKey: `root:${weaponId}`,
        toKey: `ult:${u.id}`,
        ultimateId: u.id,
      });
    });
  }

  return {
    nodes,
    edges,
    centerWorldX: anchor.worldX + 8.2,
    centerWorldZ: anchor.worldZ,
  };
}

function PolygonResourceIcon({
  size = 14,
  animate = false,
  className = '',
}: {
  size?: number;
  animate?: boolean;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center justify-center shrink-0 ${animate ? 'poly-spin-3d' : ''} ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
      >
        {/* True 3D Isometric Tetrahedron (Pyramid) Model View */}
        {/* Face 1: Front-Right */}
        <polygon points="16,3 27,24 16,29" fill="#FACC15" fillOpacity="0.55" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        {/* Face 2: Front-Left */}
        <polygon points="16,3 5,24 16,29" fill="#FEF08A" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        {/* Face 3: Top Cap / Highlight */}
        <polygon points="16,3 5,24 27,24" fill="#FFFFFF" fillOpacity="0.38" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        {/* Internal depth vertex edges */}
        <line x1="16" y1="3" x2="16" y2="29" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="5" y1="24" x2="16" y2="29" stroke="currentColor" strokeWidth="1.2" strokeOpacity="0.7" />
        <line x1="27" y1="24" x2="16" y2="29" stroke="currentColor" strokeWidth="1.2" strokeOpacity="0.7" />
      </svg>
    </span>
  );
}

function LockGlyph({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="4" y="9" width="12" height="8.5" rx="1.2" stroke="currentColor" strokeWidth="1.9" />
      <path d="M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9" stroke="currentColor" strokeWidth="1.9" />
    </svg>
  );
}

function formatCompactKills(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 100_000) return `${Math.round(n / 1000)}k`;
  if (n >= 10_000) return `${(n / 1000).toFixed(1)}k`;
  return n.toLocaleString('fr-FR');
}

export function MeritConstellationModal({
  store,
  weaponTree,
  accountLevel,
  unseenKeys,
  onAcknowledgeKeys,
  rendererRef,
  avatarRef,
  onChangeStore,
  onChangeWeaponTree,
  onActiveSkillChange,
  onActiveWeaponChange,
  onForgeOrSocketPulse,
  onClose,
}: MeritConstellationModalProps) {
  const { t, lang } = useTranslation();

  const nodeWrapperElsRef = useRef<Map<MeritSkillId, HTMLDivElement>>(new Map());
  const weaponWrapperElsRef = useRef<Map<WeaponId, HTMLDivElement>>(new Map());
  const treeNodeElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const treeLineElsRef = useRef<Map<string, SVGLineElement>>(new Map());
  const wingLabelElsRef = useRef<[HTMLDivElement | null, HTMLDivElement | null]>([null, null]);
  const tierAnchorElsRef = useRef<Array<HTMLDivElement | null>>([]);
  const lineElsRef = useRef<Map<string, SVGLineElement>>(new Map());
  const weaponLineElsRef = useRef<Map<string, SVGLineElement>>(new Map());
  const tetherLineRef = useRef<SVGLineElement | null>(null);
  const popoverCardRef = useRef<HTMLDivElement | null>(null);
  const socketOrbElsRef = useRef<Map<string, HTMLDivElement>>(new Map());

  const projectedPxRef = useRef<Array<{ x: number; y: number }>>(
    ALL_PROJECTED_COORDS.map(() => ({
      x: typeof window !== 'undefined' ? window.innerWidth * 0.5 : 640,
      y: typeof window !== 'undefined' ? window.innerHeight * 0.5 : 360,
    }))
  );
  const treeProjectedPxRef = useRef<Array<{ x: number; y: number }>>(
    Array.from({ length: 12 }, () => ({ x: 640, y: 360 }))
  );
  const hoverCloseTimerRef = useRef<number | null>(null);

  // Playable 3D Tesseract Sanctuary controls (2x speed WASD/ZQSD/Arrows + drag steer + quick-travel)
  const keysHeldRef = useRef<Set<string>>(new Set());
  const autopilotTargetRef = useRef<{ x: number; z: number } | null>(null);
  const steerPointerRef = useRef<{
    pointerId: number;
    originX: number;
    originY: number;
    curX: number;
    curY: number;
    active: boolean;
  } | null>(null);

  const [pinnedSkill, setPinnedSkill] = useState<MeritSkillId | null>(null);
  const [hoveredSkill, setHoveredSkill] = useState<MeritSkillId | null>(null);
  const [selectedWeapon, setSelectedWeapon] = useState<WeaponId | null>(null);
  const [hoveredWeapon, setHoveredWeapon] = useState<WeaponId | null>(null);
  const [hoveredTreeVariant, setHoveredTreeVariant] = useState<WeaponVariantId | null>(null);
  const [hoveredTreeUlt, setHoveredTreeUlt] = useState<UltimateVariantId | null>(null);
  const [focusedTreeNodeKey, setFocusedTreeNodeKey] = useState<string | null>(null);
  const [nearbyTarget, setNearbyTarget] = useState<
    { kind: 'merit'; id: MeritSkillId } | { kind: 'weapon'; id: WeaponId } | null
  >(null);
  const [activeWing, setActiveWing] = useState<'merits' | 'center' | 'weapons'>('center');

  const [dropHoverSkill, setDropHoverSkill] = useState<MeritSkillId | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [forgeOpen, setForgeOpen] = useState<boolean>(false);
  const [forgeBurstKey, setForgeBurstKey] = useState<{
    normal: number;
    powerful: number;
    ultimate: number;
  }>({ normal: 0, powerful: 0, ultimate: 0 });
  const [toastMsg, setToastMsg] = useState<{ id: number; label: string; accent?: string } | null>(
    null
  );

  // Reset Tesseract smoothly to Sanctuary Plaza center on open
  useEffect(() => {
    if (avatarRef.current) {
      avatarRef.current.x = 0;
      avatarRef.current.z = 0;
      avatarRef.current.vx = 0;
      avatarRef.current.vz = 0;
      avatarRef.current.heading = 0;
      avatarRef.current.moveAmt = 0;
    }
    autopilotTargetRef.current = null;
  }, [avatarRef]);

  const bonuses = useMemo(() => computeMeritBonuses(store, accountLevel), [store, accountLevel]);
  const totalOwnedByTier = useMemo(() => getTotalMeritCounts(store), [store]);
  const treeSummary = useMemo(() => getWeaponTreeSummary(weaponTree), [weaponTree]);

  const totalSocketedCount = useMemo(
    () => MERIT_SKILL_ORDER.reduce((acc, id) => acc + store.sockets[id].length, 0),
    [store]
  );

  const activeSkillId = selectedWeapon
    ? null
    : drag
      ? dropHoverSkill
      : pinnedSkill ?? hoveredSkill;
  const activeWeaponId = selectedWeapon ?? hoveredWeapon;

  useEffect(() => {
    onActiveSkillChange?.(activeSkillId);
  }, [activeSkillId, onActiveSkillChange]);

  useEffect(() => {
    onActiveWeaponChange?.(activeWeaponId);
  }, [activeWeaponId, onActiveWeaponChange]);

  const triggerToast = useCallback((label: string, accent = '#0E0E10') => {
    const id = Date.now() + Math.random();
    setToastMsg({ id, label, accent });
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = window.setTimeout(() => {
      setToastMsg((prev) => (prev && prev.id === toastMsg.id ? null : prev));
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [toastMsg]);

  const glideTo = useCallback((x: number, z: number) => {
    autopilotTargetRef.current = { x, z };
    gameAudio.playUiSelect();
  }, []);

  const activeMapTree = useMemo(
    () => (selectedWeapon ? buildWeaponMapTreeLayout(selectedWeapon) : null),
    [selectedWeapon]
  );

  const openWeaponOnMap = useCallback(
    (weaponId: WeaponId) => {
      setPinnedSkill(null);
      setHoveredSkill(null);
      setHoveredTreeVariant(null);
      setHoveredTreeUlt(null);
      setFocusedTreeNodeKey(`root:${weaponId}`);
      setSelectedWeapon((prev) => {
        const next = prev === weaponId ? null : weaponId;
        if (next) {
          const anchor = SANCTUARY_WEAPON_NODE_MAP[next];
          autopilotTargetRef.current = { x: anchor.worldX + 8.0, z: anchor.worldZ };
        } else {
          setFocusedTreeNodeKey(null);
        }
        return next;
      });
      gameAudio.playUiSelect();
    },
    []
  );

  // 60fps loop: drive Tesseract at 2x speed, project all 3D Merit Stars + Weapon Plinths, sync SVG conduits & orbiting orbs
  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let lastNow = performance.now();
    let hudSyncAccum = 0;

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      const tSec = now / 1000;

      // 1. Update playable 3D Tesseract movement (2x speed, exact isometric vertical compensation)
      const av = avatarRef.current;
      if (av) {
        const keys = keysHeldRef.current;
        let sx = 0;
        let sy = 0;
        if (!forgeOpen) {
          if (keys.has('w') || keys.has('z') || keys.has('arrowup')) sy -= 1;
          if (keys.has('s') || keys.has('arrowdown')) sy += 1;
          if (keys.has('a') || keys.has('q') || keys.has('arrowleft')) sx -= 1;
          if (keys.has('d') || keys.has('arrowright')) sx += 1;
        }

        const sp = steerPointerRef.current;
        if (sx === 0 && sy === 0 && sp && sp.active) {
          const pdx = sp.curX - sp.originX;
          const pdy = sp.curY - sp.originY;
          const pd = Math.hypot(pdx, pdy);
          if (pd > 10) {
            const mag = Math.min(1, pd / 56);
            sx = (pdx / pd) * mag;
            sy = (pdy / pd) * mag;
          }
        }

        let wx = 0;
        let wz = 0;
        if (Math.abs(sx) > 0.01 || Math.abs(sy) > 0.01) {
          autopilotTargetRef.current = null;
          const len = Math.hypot(sx, sy);
          const nx = len > 1 ? sx / len : sx;
          const ny = len > 1 ? sy / len : sy;
          const compY = ny * ISO_VERTICAL_COMP;
          // Exact screen-to-isometric world transform for camera at (+42, +38, +42)
          wx = (nx + compY) * 0.70710678;
          wz = (compY - nx) * 0.70710678;
        } else if (autopilotTargetRef.current) {
          const tx = autopilotTargetRef.current.x - av.x;
          const tz = autopilotTargetRef.current.z - av.z;
          const dist = Math.hypot(tx, tz);
          if (dist < 0.45) {
            autopilotTargetRef.current = null;
          } else {
            const ease = Math.min(1, dist / 3.5);
            wx = (tx / dist) * ease;
            wz = (tz / dist) * ease;
          }
        }

        const targetVx = wx * SANCTUARY_SPEED;
        const targetVz = wz * SANCTUARY_SPEED;
        const smooth = 1 - Math.exp(-14 * dt);
        av.vx += (targetVx - av.vx) * smooth;
        av.vz += (targetVz - av.vz) * smooth;
        av.x = Math.max(SANCTUARY_MIN_X, Math.min(SANCTUARY_MAX_X, av.x + av.vx * dt));
        av.z = Math.max(SANCTUARY_MIN_Z, Math.min(SANCTUARY_MAX_Z, av.z + av.vz * dt));

        const spd = Math.hypot(av.vx, av.vz);
        av.moveAmt = Math.min(1, spd / SANCTUARY_SPEED);
        if (spd > 0.35) {
          av.heading = Math.atan2(av.vz, av.vx);
        }

        // Periodic lightweight HUD proximity & wing indicator check (~10 Hz)
        hudSyncAccum += dt;
        if (hudSyncAccum >= 0.1) {
          hudSyncAccum = 0;
          const wing: 'merits' | 'center' | 'weapons' =
            av.x < -7 ? 'merits' : av.x > 9 ? 'weapons' : 'center';
          setActiveWing((prev) => (prev === wing ? prev : wing));

          let bestDist = 4.6;
          let found: { kind: 'merit'; id: MeritSkillId } | { kind: 'weapon'; id: WeaponId } | null =
            null;
          for (let i = 0; i < MERIT_COUNT; i++) {
            const id = MERIT_SKILL_ORDER[i];
            const d = Math.hypot(av.x - MERIT_SKILLS[id].worldX, av.z - MERIT_SKILLS[id].worldZ);
            if (d < bestDist) {
              bestDist = d;
              found = { kind: 'merit', id };
            }
          }
          for (let i = 0; i < WEAPON_COUNT; i++) {
            const wn = SANCTUARY_WEAPON_NODES[i];
            const d = Math.hypot(av.x - wn.worldX, av.z - wn.worldZ);
            if (d < bestDist) {
              bestDist = d;
              found = { kind: 'weapon', id: wn.weaponId };
            }
          }
          setNearbyTarget((prev) => {
            if (!prev && !found) return prev;
            if (prev && found && prev.kind === found.kind && prev.id === found.id) return prev;
            return found;
          });
        }
      }

      // 2. Project all 3D Merit stars + Weapon plinths + Wing floor titles to viewport pixels
      const projOk = rendererRef.current?.projectConstellationNodes(
        ALL_PROJECTED_COORDS,
        projectedPxRef.current
      );

      if (projOk) {
        const pts = projectedPxRef.current;
        for (let i = 0; i < MERIT_COUNT; i++) {
          const skillId = MERIT_SKILL_ORDER[i];
          const el = nodeWrapperElsRef.current.get(skillId);
          const pt = pts[i];
          if (el && pt) {
            el.style.transform = `translate3d(${pt.x}px, ${pt.y}px, 0)`;
          }
        }

        for (let i = 0; i < WEAPON_COUNT; i++) {
          const wn = SANCTUARY_WEAPON_NODES[i];
          const el = weaponWrapperElsRef.current.get(wn.weaponId);
          const pt = pts[MERIT_COUNT + i];
          if (el && pt) {
            el.style.transform = `translate3d(${pt.x}px, ${pt.y}px, 0)`;
          }
        }

        for (let w = 0; w < 2; w++) {
          const labelEl = wingLabelElsRef.current[w];
          const pt = pts[MERIT_COUNT + WEAPON_COUNT + w];
          if (labelEl && pt) {
            labelEl.style.transform = `translate3d(${pt.x}px, ${pt.y}px, 0)`;
          }
        }

        for (let tIdx = 0; tIdx < TIER_ANCHOR_COUNT; tIdx++) {
          const tierEl = tierAnchorElsRef.current[tIdx];
          const pt = pts[MERIT_COUNT + WEAPON_COUNT + 2 + tIdx];
          if (tierEl && pt) {
            tierEl.style.transform = `translate3d(${pt.x}px, ${pt.y}px, 0)`;
          }
        }

        // Update West Wing Merit Constellation lines
        for (let e = 0; e < CONSTELLATION_EDGES.length; e++) {
          const [a, b] = CONSTELLATION_EDGES[e];
          const lineEl = lineElsRef.current.get(`${a}-${b}`);
          if (!lineEl) continue;
          const idxA = MERIT_SKILL_ORDER.indexOf(a);
          const idxB = MERIT_SKILL_ORDER.indexOf(b);
          const pa = pts[idxA];
          const pb = pts[idxB];
          if (pa && pb) {
            lineEl.setAttribute('x1', String(pa.x));
            lineEl.setAttribute('y1', String(pa.y));
            lineEl.setAttribute('x2', String(pb.x));
            lineEl.setAttribute('y2', String(pb.y));
          }
        }

        // Update East Wing Weapon Tree conduit lines
        for (let e = 0; e < SANCTUARY_WEAPON_EDGES.length; e++) {
          const [a, b] = SANCTUARY_WEAPON_EDGES[e];
          const lineEl = weaponLineElsRef.current.get(`${a}-${b}`);
          if (!lineEl) continue;
          const idxA = WEAPON_INDEX_BY_ID.get(a);
          const idxB = WEAPON_INDEX_BY_ID.get(b);
          if (idxA === undefined || idxB === undefined) continue;
          const pa = pts[MERIT_COUNT + idxA];
          const pb = pts[MERIT_COUNT + idxB];
          if (pa && pb) {
            lineEl.setAttribute('x1', String(pa.x));
            lineEl.setAttribute('y1', String(pa.y));
            lineEl.setAttribute('x2', String(pb.x));
            lineEl.setAttribute('y2', String(pb.y));
          }
        }

        // Update active weapon's in-world branching skill tree nodes & conduits directly on the map
        if (activeMapTree) {
          const tOk = rendererRef.current?.projectConstellationNodes(
            activeMapTree.nodes,
            treeProjectedPxRef.current
          );
          if (tOk) {
            const tPts = treeProjectedPxRef.current;
            const tIdxByKey = new Map<string, number>();
            for (let ti = 0; ti < activeMapTree.nodes.length; ti++) {
              const tn = activeMapTree.nodes[ti];
              tIdxByKey.set(tn.key, ti);
              const el = treeNodeElsRef.current.get(tn.key);
              const pt = tPts[ti];
              if (el && pt) {
                el.style.transform = `translate3d(${pt.x}px, ${pt.y}px, 0)`;
              }
            }
            for (let ei = 0; ei < activeMapTree.edges.length; ei++) {
              const edge = activeMapTree.edges[ei];
              const lEl = treeLineElsRef.current.get(edge.key);
              const iA = tIdxByKey.get(edge.fromKey);
              const iB = tIdxByKey.get(edge.toKey);
              if (lEl && iA !== undefined && iB !== undefined) {
                const pa = tPts[iA];
                const pb = tPts[iB];
                if (pa && pb) {
                  lEl.setAttribute('x1', String(pa.x));
                  lEl.setAttribute('y1', String(pa.y));
                  lEl.setAttribute('x2', String(pb.x));
                  lEl.setAttribute('y2', String(pb.y));
                }
              }
            }
          }
        }

        // Update live optical tether line from hovered/pinned Merit Star to Inspector Card
        if (tetherLineRef.current && popoverCardRef.current && !forgeOpen && !selectedWeapon) {
          let anchorPt: { x: number; y: number } | undefined;
          if (activeSkillId) {
            const idx = MERIT_SKILL_ORDER.indexOf(activeSkillId);
            anchorPt = pts[idx];
          }
          const cardRect = popoverCardRef.current.getBoundingClientRect();
          if (anchorPt && cardRect.width > 0) {
            tetherLineRef.current.setAttribute('x1', String(anchorPt.x));
            tetherLineRef.current.setAttribute('y1', String(anchorPt.y));
            tetherLineRef.current.setAttribute('x2', String(cardRect.left));
            tetherLineRef.current.setAttribute('y2', String(cardRect.top + 48));
          }
        }
      }

      // 3. Orbit socketed Merit orbs with smooth 3D tilted depth
      for (let sIdx = 0; sIdx < MERIT_COUNT; sIdx++) {
        const skillId = MERIT_SKILL_ORDER[sIdx];
        const slots = store.sockets[skillId];
        if (slots.length === 0) continue;
        const count = slots.length;
        const orbitRadiusX = 33;
        const orbitRadiusY = 14.5;
        const tilt = (sIdx % 2 === 0 ? 1 : -1) * 0.24;
        const ct = Math.cos(tilt);
        const st = Math.sin(tilt);
        for (let idx = 0; idx < count; idx++) {
          const el = socketOrbElsRef.current.get(`${skillId}-${idx}`);
          if (!el) continue;
          const baseAng = (idx / count) * Math.PI * 2;
          const ang = reduced ? baseAng : baseAng + tSec * 1.15;
          const rawX = Math.cos(ang) * orbitRadiusX;
          const rawY = Math.sin(ang) * orbitRadiusY;
          const ox = rawX * ct - rawY * st;
          const oy = rawX * st + rawY * ct;
          const zDepth = Math.sin(ang);
          const perspScale = 0.72 + (zDepth + 1) * 0.22;
          const depthOpacity = zDepth < 0 ? 0.52 + (zDepth + 1) * 0.34 : 1;
          el.style.zIndex = zDepth < 0 ? '10' : '30';
          el.style.opacity = depthOpacity.toFixed(2);
          el.style.transform = `translate3d(${(ox - 10).toFixed(2)}px, ${(oy - 10).toFixed(2)}px, 0) scale(${perspScale.toFixed(3)})`;
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [store.sockets, rendererRef, avatarRef, activeSkillId, selectedWeapon, activeMapTree, forgeOpen]);

  // Keyboard movement + Escape + E/Space proximity interaction
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (
        k === 'w' ||
        k === 'a' ||
        k === 's' ||
        k === 'd' ||
        k === 'z' ||
        k === 'q' ||
        k === 'arrowup' ||
        k === 'arrowdown' ||
        k === 'arrowleft' ||
        k === 'arrowright'
      ) {
        if (k.startsWith('arrow')) e.preventDefault();
        keysHeldRef.current.add(k);
        return;
      }

      if ((k === 'e' || k === ' ') && !forgeOpen && nearbyTarget) {
        e.preventDefault();
        if (nearbyTarget.kind === 'weapon') {
          openWeaponOnMap(nearbyTarget.id);
        } else {
          setSelectedWeapon(null);
          setPinnedSkill(nearbyTarget.id);
          gameAudio.playUiSelect();
        }
        return;
      }

      if (e.key === 'Escape') {
        if (forgeOpen) setForgeOpen(false);
        else if (selectedWeapon) setSelectedWeapon(null);
        else if (pinnedSkill) setPinnedSkill(null);
        else onClose();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.key.toLowerCase());
    };

    const onBlur = () => {
      keysHeldRef.current.clear();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [forgeOpen, pinnedSkill, selectedWeapon, nearbyTarget, openWeaponOnMap, onClose]);

  useEffect(() => {
    return () => {
      if (hoverCloseTimerRef.current !== null) {
        window.clearTimeout(hoverCloseTimerRef.current);
      }
    };
  }, []);

  const clearHoverCloseTimer = () => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  };

  const openHoverSkill = (id: MeritSkillId) => {
    clearHoverCloseTimer();
    if (!drag && !selectedWeapon) setHoveredSkill(id);
  };

  const scheduleCloseHoverSkill = () => {
    clearHoverCloseTimer();
    hoverCloseTimerRef.current = window.setTimeout(() => {
      setHoveredSkill(null);
    }, 200);
  };

  const hitTestSkill = (clientX: number, clientY: number): MeritSkillId | null => {
    let bestId: MeritSkillId | null = null;
    let bestDist = 60;
    const pts = projectedPxRef.current;
    for (let i = 0; i < MERIT_COUNT; i++) {
      const id = MERIT_SKILL_ORDER[i];
      const pt = pts[i];
      if (!pt) continue;
      const d = Math.hypot(clientX - pt.x, clientY - pt.y);
      if (d < bestDist) {
        bestDist = d;
        bestId = id;
      }
    }
    return bestId;
  };

  // Drag-and-drop Merit Orbs onto West Wing Merit Stars
  useEffect(() => {
    if (!drag) return;

    const onPointerMove = (e: PointerEvent) => {
      const distMoved = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
      const moved = drag.moved || distMoved > 6;
      setDrag((prev) => (prev ? { ...prev, curX: e.clientX, curY: e.clientY, moved } : null));
      if (moved) {
        setDropHoverSkill(hitTestSkill(e.clientX, e.clientY));
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const targetSkill = hitTestSkill(e.clientX, e.clientY);
      const targetUnlocked = targetSkill
        ? isConstellationSkillUnlocked(targetSkill, accountLevel)
        : false;

      if (drag.source.kind === 'reserve') {
        if (targetSkill && targetUnlocked) {
          onChangeStore(socketMeritOrb(store, targetSkill, drag.tier));
          setSelectedWeapon(null);
          setPinnedSkill(targetSkill);
          onForgeOrSocketPulse?.(0.55);
        } else if (targetSkill && !targetUnlocked) {
          setSelectedWeapon(null);
          setPinnedSkill(targetSkill);
        }
      } else {
        const { skillId: fromId, slotIdx } = drag.source;
        if (!drag.moved) {
          onChangeStore(unsocketMeritOrb(store, fromId, slotIdx));
          onForgeOrSocketPulse?.(0.35);
        } else if (targetSkill && targetSkill !== fromId && targetUnlocked) {
          const targetDef = MERIT_SKILLS[targetSkill];
          if (store.sockets[targetSkill].length < targetDef.maxSlots) {
            onChangeStore(moveSocketedMeritOrb(store, fromId, slotIdx, targetSkill));
            setSelectedWeapon(null);
            setPinnedSkill(targetSkill);
            onForgeOrSocketPulse?.(0.55);
          }
        } else if (!targetSkill) {
          onChangeStore(unsocketMeritOrb(store, fromId, slotIdx));
          onForgeOrSocketPulse?.(0.35);
        }
      }

      setDrag(null);
      setDropHoverSkill(null);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [drag, store, accountLevel, onChangeStore, onForgeOrSocketPulse]);

  // Forge calculations
  const normalCapped = totalOwnedByTier.normal >= MERIT_MAX_CAPS.normal;
  const powerfulCapped = totalOwnedByTier.powerful >= MERIT_MAX_CAPS.powerful;
  const ultimateCapped = totalOwnedByTier.ultimate >= MERIT_MAX_CAPS.ultimate;

  const canForgeNormal = store.killBank >= MERIT_KILLS_COST && !normalCapped;
  const canForgePowerful = store.reserve.normal >= MERIT_POWERFUL_COST && !powerfulCapped;
  const canForgeUltimate = store.reserve.powerful >= MERIT_ULTIMATE_COST && !ultimateCapped;

  const readyNormals = normalCapped
    ? 0
    : Math.min(
        MERIT_MAX_CAPS.normal - totalOwnedByTier.normal,
        Math.floor(store.killBank / MERIT_KILLS_COST)
      );
  const readyPowerfuls = powerfulCapped
    ? 0
    : Math.min(
        MERIT_MAX_CAPS.powerful - totalOwnedByTier.powerful,
        Math.floor(store.reserve.normal / MERIT_POWERFUL_COST)
      );
  const readyUltimates = ultimateCapped
    ? 0
    : Math.min(
        MERIT_MAX_CAPS.ultimate - totalOwnedByTier.ultimate,
        Math.floor(store.reserve.powerful / MERIT_ULTIMATE_COST)
      );
  const totalForgeReady = readyNormals + readyPowerfuls + readyUltimates;

  const killProgressPct = canForgeNormal
    ? 100
    : Math.min(100, (store.killBank / MERIT_KILLS_COST) * 100);
  const normalProgressPct = Math.min(100, (store.reserve.normal / MERIT_POWERFUL_COST) * 100);
  const powerfulProgressPct = Math.min(100, (store.reserve.powerful / MERIT_ULTIMATE_COST) * 100);

  const handleForge = (tier: MeritTier) => {
    if (tier === 'normal' && canForgeNormal) {
      gameAudio.playForge();
      onChangeStore(forgeNormalMerit(store));
      setForgeBurstKey((k) => ({ ...k, normal: k.normal + 1 }));
      triggerToast(lang === 'fr' ? '+1 Orbe Normal forgé !' : '+1 Normal Orb Forged!', '#059669');
      onForgeOrSocketPulse?.(0.6);
    } else if (tier === 'powerful' && canForgePowerful) {
      gameAudio.playForge();
      onChangeStore(forgePowerfulMerit(store));
      setForgeBurstKey((k) => ({ ...k, powerful: k.powerful + 1 }));
      triggerToast(
        lang === 'fr' ? '+1 Orbe Puissant (×4) forgé !' : '+1 Powerful Orb (×4) Forged!',
        '#0284C7'
      );
      onForgeOrSocketPulse?.(0.85);
    } else if (tier === 'ultimate' && canForgeUltimate) {
      gameAudio.playForge();
      onChangeStore(forgeUltimateMerit(store));
      setForgeBurstKey((k) => ({ ...k, ultimate: k.ultimate + 1 }));
      triggerToast(
        lang === 'fr' ? '+1 Orbe Ultime (×8) transcendé !' : '+1 Ultimate Orb (×8) Transcended!',
        '#9333EA'
      );
      onForgeOrSocketPulse?.(1.15);
    }
  };

  // Weapon Skill Tree purchase handlers (shared Mini-Tesseract wallet: store.killBank)
  const handleBuyVariant = (weaponId: WeaponId, variantId: WeaponVariantId) => {
    const res = purchaseWeaponVariant(weaponTree, store, weaponId, variantId);
    if (!res.bought) return;
    gameAudio.playForge();
    onChangeWeaponTree(res.tree);
    onChangeStore(res.meritStore);
    onForgeOrSocketPulse?.(0.75);
    const vDef = WEAPON_DEFS[weaponId].variants?.find((v) => v.id === variantId);
    const vLabel = vDef ? getWeaponVariantText(vDef, lang).name : variantId;
    triggerToast(
      lang === 'fr' ? `Variante débloquée · ${vLabel}` : `Variant unlocked · ${vLabel}`,
      '#4338CA'
    );
  };

  const handleBuyUltimate = (weaponId: WeaponId, ultimateId: UltimateVariantId) => {
    const res = purchaseWeaponUltimate(weaponTree, store, weaponId, ultimateId);
    if (!res.bought) return;
    gameAudio.playUltimate();
    onChangeWeaponTree(res.tree);
    onChangeStore(res.meritStore);
    onForgeOrSocketPulse?.(1.0);
    const uDef = WEAPON_DEFS[weaponId].ultimates?.find((u) => u.id === ultimateId);
    const uLabel = uDef ? getWeaponUltimateText(uDef, lang).name : ultimateId;
    triggerToast(
      lang === 'fr' ? `Ultime débloqué · ${uLabel}` : `Ultimate unlocked · ${uLabel}`,
      '#B45309'
    );
  };

  const handleBuyMastery = (weaponId: WeaponId) => {
    const res = purchaseWeaponMasteryRank(weaponTree, store, weaponId);
    if (!res.bought) return;
    gameAudio.playForge();
    onChangeWeaponTree(res.tree);
    onChangeStore(res.meritStore);
    onForgeOrSocketPulse?.(0.65);
    const nextLv = res.tree.weaponRanks[weaponId] ?? 0;
    const wShort = getWeaponBaseText(WEAPON_DEFS[weaponId], lang).shortName;
    triggerToast(
      `${wShort} · ${lang === 'fr' ? 'Maîtrise' : 'Mastery'} Lv.${nextLv}/${MAX_WEAPON_MASTERY_RANK}`,
      '#0E0E10'
    );
  };

  // Floor pointer steering handlers (drag on empty ground to pilot Tesseract; tapping outside does NOT close open panels)
  const lastCardPointerTypeRef = useRef<string>('mouse');
  const wasFocusedOnDownRef = useRef<boolean>(false);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drag || forgeOpen) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    steerPointerRef.current = {
      pointerId: e.pointerId,
      originX: e.clientX,
      originY: e.clientY,
      curX: e.clientX,
      curY: e.clientY,
      active: true,
    };
    (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const sp = steerPointerRef.current;
    if (!sp || !sp.active || sp.pointerId !== e.pointerId) return;
    sp.curX = e.clientX;
    sp.curY = e.clientY;
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const sp = steerPointerRef.current;
    if (!sp || sp.pointerId !== e.pointerId) return;
    steerPointerRef.current = null;
  };

  const inspectSkillId = selectedWeapon || drag ? null : pinnedSkill ?? hoveredSkill;
  const activeDef = inspectSkillId ? MERIT_SKILLS[inspectSkillId] : null;
  const activeSlots = inspectSkillId ? store.sockets[inspectSkillId] : [];
  const activeTierCounts = countSocketedByTier(activeSlots);

  const selectedWeaponDef = selectedWeapon ? WEAPON_DEFS[selectedWeapon] : null;
  const selectedWeaponMastery = selectedWeapon
    ? getWeaponMasteryBonus(weaponTree, selectedWeapon)
    : null;
  const selectedWeaponMasteryCost =
    selectedWeapon && selectedWeaponMastery && selectedWeaponMastery.rank < MAX_WEAPON_MASTERY_RANK
      ? getWeaponMasteryRankCost(selectedWeapon, selectedWeaponMastery.rank)
      : null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-20 flex flex-col justify-between select-none touch-none pointer-events-none"
      role="region"
      aria-label={t('sanctuaryTitle')}
    >
      {/* Full-viewport Playable 3D Sanctuary Stage */}
      <div
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerUp}
        className="fixed inset-0 z-10 pointer-events-auto cursor-crosshair"
      >
        {/* Dynamic Pixel-Synced Constellation & Weapon Tree SVG Conduits */}
        <svg className="absolute inset-0 w-full h-full pointer-events-none">
          <defs>
            <marker
              id="weapon-macro-arrow"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="5.5"
              markerHeight="5.5"
              orient="auto-start-reverse"
            >
              <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="currentColor" fillOpacity="0.55" />
            </marker>
          </defs>
          {/* West Wing: Merit Constellation Edges */}
          {CONSTELLATION_EDGES.map(([a, b]) => {
            const lit = store.sockets[a].length > 0 || store.sockets[b].length > 0;
            const key = `${a}-${b}`;
            return (
              <line
                key={`merit-edge-${key}`}
                ref={(el) => {
                  if (el) lineElsRef.current.set(key, el);
                  else lineElsRef.current.delete(key);
                }}
                x1={0}
                y1={0}
                x2={0}
                y2={0}
                stroke={lit ? '#0E0E10' : '#3F3F46'}
                strokeOpacity={lit ? 0.3 : 0.13}
                strokeWidth={lit ? 1.6 : 1}
                strokeDasharray={lit ? undefined : '4 5'}
              />
            );
          })}

          {/* East Wing: Directional Macro Weapon Tree Conduits */}
          {SANCTUARY_WEAPON_EDGES.map(([a, b]) => {
            const key = `${a}-${b}`;
            const isHighlighted = selectedWeapon === a || selectedWeapon === b;
            const statsA = getWeaponNodeUnlockStats(weaponTree, a);
            const statsB = getWeaponNodeUnlockStats(weaponTree, b);
            const stageA = SANCTUARY_WEAPON_NODE_MAP[a].stage;
            const stageB = SANCTUARY_WEAPON_NODE_MAP[b].stage;
            const isStageAdvance = stageB > stageA;
            const progressed =
              statsA.unlockedVariants > 1 ||
              statsB.unlockedVariants > 1 ||
              statsA.unlockedUltimates > 1 ||
              statsB.unlockedUltimates > 1 ||
              statsA.rank > 0 ||
              statsB.rank > 0;
            const dimWhenExpanded = selectedWeapon !== null;
            return (
              <line
                key={`wpn-edge-${key}`}
                ref={(el) => {
                  if (el) weaponLineElsRef.current.set(key, el);
                  else weaponLineElsRef.current.delete(key);
                }}
                x1={0}
                y1={0}
                x2={0}
                y2={0}
                stroke={isHighlighted ? '#0284C7' : progressed ? '#0E0E10' : '#52525B'}
                strokeOpacity={dimWhenExpanded ? 0.06 : isHighlighted ? 0.72 : progressed ? 0.42 : 0.22}
                strokeWidth={isHighlighted ? 2.4 : progressed ? 1.7 : 1.2}
                strokeDasharray={isHighlighted || progressed || !isStageAdvance ? undefined : '6 5'}
                markerEnd={isStageAdvance && !dimWhenExpanded ? 'url(#weapon-macro-arrow)' : undefined}
              />
            );
          })}

          {/* In-World Expanded Weapon Branch Conduits (directly projected on the 3D map) */}
          {activeMapTree &&
            selectedWeapon &&
            activeMapTree.edges.map((edge) => {
              const vOpen = edge.variantId ? isVariantUnlocked(weaponTree, edge.variantId) : true;
              const uOpen = edge.ultimateId
                ? isUltimateUnlocked(weaponTree, selectedWeapon, edge.ultimateId)
                : true;
              const isHoverPath =
                (edge.variantId && hoveredTreeVariant === edge.variantId) ||
                (edge.ultimateId && hoveredTreeUlt === edge.ultimateId);
              const isUltEdge = Boolean(edge.ultimateId);
              const isBothOpen = vOpen && uOpen;
              return (
                <line
                  key={`map-tree-edge-${edge.key}`}
                  ref={(el) => {
                    if (el) treeLineElsRef.current.set(edge.key, el);
                    else treeLineElsRef.current.delete(edge.key);
                  }}
                  x1={0}
                  y1={0}
                  x2={0}
                  y2={0}
                  className="tree-conduit-enter"
                  stroke={
                    isHoverPath
                      ? isUltEdge
                        ? '#D97706'
                        : '#4338CA'
                      : isBothOpen
                        ? isUltEdge
                          ? '#B45309'
                          : '#0E0E10'
                        : '#52525B'
                  }
                  strokeOpacity={isHoverPath ? 0.95 : isBothOpen ? 0.72 : 0.38}
                  strokeWidth={isHoverPath ? 3.0 : isBothOpen ? 2.2 : 1.5}
                  strokeDasharray={isBothOpen ? undefined : '5 5'}
                />
              );
            })}

          {/* Active Inspector Optical Tether (West Wing Star only) */}
          {activeDef && !selectedWeaponDef && !forgeOpen && (
            <line
              ref={tetherLineRef}
              x1={0}
              y1={0}
              x2={0}
              y2={0}
              stroke={activeDef.accentHex}
              strokeOpacity={0.55}
              strokeWidth={1.75}
              strokeDasharray="4 4"
              className="hidden sm:block"
            />
          )}
        </svg>

        {/* Projected 3D Wing Landmarks on Floor */}
        <div
          ref={(el) => {
            wingLabelElsRef.current[0] = el;
          }}
          className="fixed left-0 top-0 z-10 pointer-events-none will-change-transform"
        >
          <div className="-translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-0.5 whitespace-nowrap">
            <div className="px-2.5 py-0.5 bg-[#0E0E10] text-[#FFFFFF] text-[9.5px] font-mono font-extrabold uppercase tracking-[0.22em] border border-[#0E0E10]">
              ← {t('sanctuaryMeritsWing')}
            </div>
            <div
              className="text-xs sm:text-sm font-extrabold tracking-tight text-[#0E0E10]"
              style={{ textShadow: '0 0 8px rgba(255,255,255,0.98)' }}
            >
              {lang === 'fr' ? 'Constellation d’Améliorations' : 'Astral Upgrades'}
            </div>
          </div>
        </div>

        <div
          ref={(el) => {
            wingLabelElsRef.current[1] = el;
          }}
          className="fixed left-0 top-0 z-10 pointer-events-none will-change-transform"
        >
          <div className="-translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-0.5 whitespace-nowrap">
            <div className="px-2.5 py-0.5 bg-[#0369A1] text-[#FFFFFF] text-[9.5px] font-mono font-extrabold uppercase tracking-[0.22em] border border-[#0E0E10]">
              {t('sanctuaryWeaponsWing')} →
            </div>
            <div
              className="text-xs sm:text-sm font-extrabold tracking-tight text-[#0E0E10]"
              style={{ textShadow: '0 0 8px rgba(255,255,255,0.98)' }}
            >
              {lang === 'fr' ? 'Arbre Directionnel des Armes' : 'Directional Weapon Lattice'}
            </div>
          </div>
        </div>

        {/* Macro Directional Tier Labels (Common -> Rare -> Epic -> Apex) */}
        {SANCTUARY_WEAPON_TIER_ANCHORS.map((anchor, tIdx) => (
          <div
            key={`tier-anchor-${anchor.stage}`}
            ref={(el) => {
              tierAnchorElsRef.current[tIdx] = el;
            }}
            className={`fixed left-0 top-0 z-10 pointer-events-none will-change-transform transition-opacity duration-200 ${
              selectedWeapon ? 'opacity-20' : 'opacity-95'
            }`}
          >
            <div
              className="-translate-x-1/2 -translate-y-1/2 px-2.5 py-0.5 border-[1.8px] border-[#0E0E10] bg-[#FFFFFF]/90 shadow-[0_2px_0_#0E0E10] text-[9.5px] font-mono font-extrabold uppercase tracking-[0.18em] whitespace-nowrap"
              style={{ color: anchor.accentHex }}
            >
              {lang === 'fr' ? anchor.labelFr : anchor.labelEn}
            </div>
          </div>
        ))}

        {/* ============================================================
            WEST WING: 10 MERIT CONSTELLATION STARS
           ============================================================ */}
        {MERIT_SKILL_ORDER.map((skillId, idx) => {
          const def = MERIT_SKILLS[skillId];
          const unlocked = isConstellationSkillUnlocked(skillId, accountLevel);
          const reqLevel = CONSTELLATION_UNLOCK_LEVELS[skillId];
          const slots = store.sockets[skillId];
          const powerUnits = getSkillPowerUnits(slots);
          const isPinned = pinnedSkill === skillId;
          const isHovered = hoveredSkill === skillId;
          const isNear = nearbyTarget?.kind === 'merit' && nearbyTarget.id === skillId;
          const isDropTarget =
            unlocked &&
            drag !== null &&
            dropHoverSkill === skillId &&
            slots.length < def.maxSlots;
          const isActiveStar = isPinned || isHovered || isDropTarget || isNear;
          const initPt = projectedPxRef.current[idx];

          return (
            <div
              key={skillId}
              ref={(el) => {
                if (el) nodeWrapperElsRef.current.set(skillId, el);
                else nodeWrapperElsRef.current.delete(skillId);
              }}
              onPointerEnter={() => openHoverSkill(skillId)}
              onPointerLeave={scheduleCloseHoverSkill}
              onPointerDown={(e) => e.stopPropagation()}
              style={{
                transform: initPt ? `translate3d(${initPt.x}px, ${initPt.y}px, 0)` : undefined,
              }}
              className="fixed left-0 top-0 z-10 will-change-transform"
            >
              <div className="relative -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
                {unlocked &&
                  slots.map((tier, slotIdx) => (
                    <div
                      key={`${skillId}-orb-${slotIdx}`}
                      ref={(el) => {
                        const mapKey = `${skillId}-${slotIdx}`;
                        if (el) socketOrbElsRef.current.set(mapKey, el);
                        else socketOrbElsRef.current.delete(mapKey);
                      }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setDrag({
                          tier,
                          source: { kind: 'socket', skillId, slotIdx },
                          startX: e.clientX,
                          startY: e.clientY,
                          curX: e.clientX,
                          curY: e.clientY,
                          moved: false,
                        });
                      }}
                      title={
                        lang === 'fr'
                          ? 'Glisser vers une étoile ou cliquer pour retirer'
                          : 'Drag to another star or click to unsocket'
                      }
                      className="absolute left-1/2 top-1/2 cursor-grab active:cursor-grabbing touch-none p-0.5 will-change-transform"
                    >
                      <MeritOrbVisual tier={tier} size={20} />
                    </div>
                  ))}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedWeapon(null);
                    if (unlocked && onAcknowledgeKeys) {
                      onAcknowledgeKeys([getUnlockKey('constellation', skillId)]);
                    }
                    setPinnedSkill((prev) => (prev === skillId ? null : skillId));
                  }}
                  aria-label={unlocked ? def.name : `${def.name} — Lv. ${reqLevel}`}
                  className={`relative z-20 w-14 h-14 rounded-full bg-transparent border-0 flex items-center justify-center transition-transform duration-150 ${
                    isActiveStar ? 'scale-115' : 'hover:scale-110'
                  }`}
                >
                  {unlocked && (
                    <>
                      <svg
                        viewBox="0 0 64 64"
                        className={`absolute inset-0 w-full h-full pointer-events-none transition-opacity duration-200 overflow-visible ${
                          isActiveStar ? 'opacity-100' : 'opacity-95'
                        }`}
                        aria-hidden="true"
                      >
                        <defs>
                          <radialGradient id={`star-core-${skillId}`} cx="50%" cy="50%" r="50%">
                            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
                            <stop offset="58%" stopColor="#FFFFFF" stopOpacity="0.98" />
                            <stop offset="78%" stopColor={def.glowHex} stopOpacity="0.34" />
                            <stop offset="100%" stopColor={def.glowHex} stopOpacity="0" />
                          </radialGradient>
                        </defs>
                        <circle cx="32" cy="32" r="27" fill={`url(#star-core-${skillId})`} />
                        <circle cx="32" cy="32" r="13.5" fill="#FFFFFF" />
                        <polygon
                          points="49,17 52,19 52,23 49,25 46,23 46,19"
                          fill={def.glowHex}
                          fillOpacity={isActiveStar ? 0.34 : 0.18}
                        />
                      </svg>

                      <span
                        className={`relative z-10 pointer-events-none transition-all duration-200 ${
                          isActiveStar
                            ? 'opacity-95 scale-100'
                            : powerUnits > 0
                              ? 'opacity-45 scale-75'
                              : 'opacity-0 scale-75'
                        }`}
                      >
                        <AstralSkillLogo id={skillId} size={20} accentHex={def.accentHex} />
                      </span>
                    </>
                  )}
                </button>

                <div
                  className="-mt-1 flex flex-col items-center pointer-events-none"
                  style={{
                    textShadow:
                      '0 0 8px rgba(255,255,255,0.98), 0 0 3px rgba(255,255,255,1)',
                  }}
                >
                  <div className="flex items-center gap-1">
                    <span
                      className={`text-[11px] font-extrabold whitespace-nowrap leading-tight ${
                        unlocked ? 'text-[#0E0E10]' : 'text-[#52525B]'
                      }`}
                    >
                      {def.shortName}
                    </span>
                    {unlocked && unseenKeys?.has(getUnlockKey('constellation', skillId)) && (
                      <NotifyBadge tone="crimson" label="NEW" />
                    )}
                  </div>
                  {unlocked ? (
                    <div className="flex items-center gap-1 mt-0.5">
                      {Array.from({ length: def.maxSlots }).map((_, pipIdx) => {
                        const tier = slots[pipIdx];
                        return (
                          <span
                            key={pipIdx}
                            className="w-1.5 h-1.5 rounded-full"
                            style={{
                              backgroundColor: tier
                                ? MERIT_TIER_META[tier].glowHex
                                : 'rgba(14,14,16,0.28)',
                            }}
                          />
                        );
                      })}
                      {powerUnits > 0 && (
                        <span
                          className="ml-0.5 text-[10px] font-mono font-extrabold tabular-nums"
                          style={{ color: def.accentHex }}
                        >
                          {formatSkillShortBadge(skillId, slots, lang)}
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="mt-0.5 text-[9.5px] font-mono font-extrabold text-[#52525B]">
                      Lv. {reqLevel}
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {/* ============================================================
            EAST WING: 19 WEAPON CRYSTAL RETICLES (LIVE 3D CRYSTALS VISIBLE + MAGIC GEOMETRY DA)
           ============================================================ */}
        {SANCTUARY_WEAPON_NODES.map((node, idx) => {
          const wId = node.weaponId;
          const wDef = WEAPON_DEFS[wId];
          const wText = getWeaponBaseText(wDef, lang);
          const stats = getWeaponNodeUnlockStats(weaponTree, wId);
          const isSelected = selectedWeapon === wId;
          const isHovered = hoveredWeapon === wId;
          const isNear = nearbyTarget?.kind === 'weapon' && nearbyTarget.id === wId;
          const isActiveNode = isSelected || isHovered || isNear;
          const allUnlocksDone =
            stats.unlockedVariants >= stats.totalVariants &&
            stats.unlockedUltimates >= stats.totalUltimates;
          const isFullMax = allUnlocksDone && stats.rank >= MAX_WEAPON_MASTERY_RANK;
          const initPt = projectedPxRef.current[MERIT_COUNT + idx];
          const dimOther = selectedWeapon !== null && !isSelected;

          // Hide overview button on the currently selected weapon because its Root Tree Node takes over on the exact spot
          if (isSelected) {
            return (
              <div
                key={wId}
                ref={(el) => {
                  if (el) weaponWrapperElsRef.current.set(wId, el);
                  else weaponWrapperElsRef.current.delete(wId);
                }}
                style={{
                  transform: initPt ? `translate3d(${initPt.x}px, ${initPt.y}px, 0)` : undefined,
                }}
                className="fixed left-0 top-0 z-10 pointer-events-none"
              />
            );
          }

          return (
            <div
              key={wId}
              ref={(el) => {
                if (el) weaponWrapperElsRef.current.set(wId, el);
                else weaponWrapperElsRef.current.delete(wId);
              }}
              onPointerEnter={() => setHoveredWeapon(wId)}
              onPointerLeave={() => setHoveredWeapon((prev) => (prev === wId ? null : prev))}
              onPointerDown={(e) => e.stopPropagation()}
              style={{
                transform: initPt ? `translate3d(${initPt.x}px, ${initPt.y}px, 0)` : undefined,
              }}
              className={`fixed left-0 top-0 z-10 will-change-transform transition-opacity duration-200 ${
                dimOther ? 'opacity-15 pointer-events-none' : 'opacity-100'
              }`}
            >
              <div className="relative -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
                {/* Transparent geometric diamond/octagonal reticle — lets the live 3D rotating crystal shine cleanly inside! */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openWeaponOnMap(wId);
                  }}
                  aria-label={`${wText.shortName} · ${stats.unlockedVariants}/${stats.totalVariants}`}
                  className={`relative z-20 w-14 h-14 bg-transparent border-0 flex items-center justify-center transition-transform duration-150 group ${
                    isActiveNode ? 'scale-115' : 'hover:scale-110'
                  }`}
                >
                  <svg
                    viewBox="0 0 64 64"
                    className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
                    aria-hidden="true"
                  >
                    <polygon
                      points="32,4 56,18 56,46 32,60 8,46 8,18"
                      fill={isActiveNode ? '#FFFFFF' : 'none'}
                      fillOpacity={isActiveNode ? 0.18 : 0}
                      stroke={
                        isFullMax
                          ? '#D97706'
                          : isActiveNode
                            ? '#0284C7'
                            : allUnlocksDone
                              ? '#0E0E10'
                              : '#27272A'
                      }
                      strokeWidth={isActiveNode ? 2.5 : 1.75}
                      strokeDasharray={allUnlocksDone || isActiveNode ? undefined : '5 3'}
                    />
                    {/* Crisp architectural corner brackets */}
                    <polyline
                      points="18,10 32,2 46,10"
                      fill="none"
                      stroke="#0E0E10"
                      strokeWidth="1.5"
                      strokeOpacity={isActiveNode ? 0.9 : 0.35}
                    />
                  </svg>

                  {/* Tiny crisp weapon icon badge pinned neatly in top-left corner so crystal center stays unobstructed */}
                  <span className="absolute -top-1 -left-1 w-6 h-6 bg-[#FFFFFF] border-[1.8px] border-[#0E0E10] shadow-[0_2px_0_#0E0E10] flex items-center justify-center">
                    <WeaponIcon id={wId} size={14} isAwakened={isFullMax} />
                  </span>

                  {stats.rank > 0 && (
                    <span className="absolute -top-1 -right-1 px-1 py-0.5 text-[9px] font-mono font-extrabold tabular-nums bg-[#0E0E10] text-[#FACC15] border border-[#0E0E10] leading-none">
                      +{stats.rank}
                    </span>
                  )}
                </button>

                {/* Evolving Pylon Indicator Badge with rarity color, X/Y count & progress fill */}
                {(() => {
                  const rarityMeta = RARITY_ACCENT[wDef.rarity ?? 'common'];
                  const unlockCount = stats.unlockedVariants + stats.unlockedUltimates;
                  const unlockTotal = stats.totalVariants + stats.totalUltimates;
                  const progressPct = Math.min(
                    100,
                    Math.round(
                      ((unlockCount + stats.rank * 0.5) /
                        Math.max(1, unlockTotal + MAX_WEAPON_MASTERY_RANK * 0.5)) *
                        100
                    )
                  );
                  return (
                    <div
                      className="mt-3 pointer-events-none flex flex-col items-stretch px-2 py-1 bg-[#F7F7F5]/95 border-[1.8px] shadow-[0_2px_0_#0E0E10] whitespace-nowrap min-w-[74px]"
                      style={{ borderColor: isFullMax ? '#D97706' : rarityMeta.border }}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="inline-flex items-center gap-1">
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: isFullMax ? '#F59E0B' : rarityMeta.border }}
                          />
                          <span className="text-[10.5px] font-extrabold tracking-tight text-[#0E0E10] leading-none">
                            {wText.shortName}
                          </span>
                        </span>
                        <span
                          className={`text-[9px] font-mono font-extrabold leading-none tabular-nums ${
                            isFullMax
                              ? 'text-[#B45309]'
                              : allUnlocksDone
                                ? 'text-[#0369A1]'
                                : 'text-[#52525B]'
                          }`}
                        >
                          {unlockCount}/{unlockTotal}
                        </span>
                      </div>
                      <div className="mt-1 w-full h-1 bg-[#E4E4E7] overflow-hidden">
                        <div
                          className="h-full transition-all duration-300"
                          style={{
                            width: `${progressPct}%`,
                            backgroundColor: isFullMax
                              ? '#F59E0B'
                              : allUnlocksDone
                                ? '#0284C7'
                                : rarityMeta.border,
                          }}
                        />
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          );
        })}

        {/* ============================================================
            WEST WING INSPECTOR CARD (MERIT STAR)
           ============================================================ */}
        <AnimatePresence mode="wait">
        {activeDef && !forgeOpen && !selectedWeaponDef && (
          <motion.div
            key={activeDef.id}
            ref={popoverCardRef}
            data-tier={
              activeTierCounts.ultimate > 0
                ? 'ultimate'
                : activeTierCounts.powerful > 0
                  ? 'rare'
                  : 'common'
            }
            initial={{ opacity: 0, x: 18, scale: 0.965 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 14, scale: 0.97 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onPointerEnter={() => openHoverSkill(activeDef.id)}
            onPointerLeave={scheduleCloseHoverSkill}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="metallic-rarity-panel absolute sm:fixed left-[max(0.625rem,env(safe-area-inset-left))] right-[max(0.625rem,env(safe-area-inset-right))] bottom-[calc(1rem+env(safe-area-inset-bottom))] sm:bottom-auto sm:right-6 sm:top-[88px] z-30 sm:w-[356px] max-h-[calc(100dvh-11.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] sm:max-h-[72dvh] overflow-y-auto scroll-touch-y brutal-scroll text-[#0E0E10] border-[2.5px] sm:border-[3px] border-[#0E0E10] shadow-[0_8px_24px_rgba(0,0,0,0.18)]"
          >
            <div
              className="h-1.5 sm:h-2 w-full border-b-2 sm:border-b-[2.5px] border-[#0E0E10]"
              style={{ backgroundColor: activeDef.accentHex }}
            />
            <div className="p-3 sm:p-4 space-y-2.5 sm:space-y-3.5">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <span className="w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-[#FFFFFF] border-2 sm:border-[2.5px] border-[#0E0E10] shadow-[0_2px_0_#0E0E10] sm:shadow-[0_3px_0_#0E0E10] flex items-center justify-center shrink-0">
                    <AstralSkillLogo id={activeDef.id} size={22} accentHex={activeDef.accentHex} />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="text-[10px] font-mono font-extrabold uppercase tracking-wider"
                        style={{ color: activeDef.accentHex }}
                      >
                        {activeDef.category === 'pact'
                          ? lang === 'fr'
                            ? 'Pacte'
                            : 'Pact'
                          : lang === 'fr'
                            ? 'Attribut'
                            : 'Attribute'}
                      </span>
                      <span className="flex items-center gap-1" aria-hidden="true">
                        {Array.from({ length: activeDef.maxSlots }).map((_, idx) => (
                          <span
                            key={idx}
                            className="w-1.5 h-1.5 rounded-full border border-[#0E0E10]"
                            style={{
                              backgroundColor: activeSlots[idx]
                                ? MERIT_TIER_META[activeSlots[idx]].glowHex
                                : 'transparent',
                            }}
                          />
                        ))}
                      </span>
                    </div>
                    <h3 className="text-sm sm:text-[15px] font-extrabold text-[#0E0E10] leading-snug">
                      {activeDef.name}
                    </h3>
                  </div>
                </div>
                {pinnedSkill === activeDef.id && (
                  <button
                    type="button"
                    onClick={() => setPinnedSkill(null)}
                    aria-label={t('close')}
                    className="w-8 h-8 sm:w-7 sm:h-7 bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#FFFFFF] text-[#0E0E10] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] flex items-center justify-center transition-colors shrink-0"
                  >
                    <UiIcon kind="close" size={14} />
                  </button>
                )}
              </div>

              <div className="bg-[#FFFFFF]/90 border-2 sm:border-[2.5px] border-[#0E0E10] px-2.5 py-2 sm:px-3 sm:py-2.5 space-y-1 sm:space-y-1.5">
                <div className="text-xs text-[#3F3F46] font-medium">{activeDef.description}</div>
                <div className="pt-1 border-t border-[#0E0E10]/12 font-mono text-[10px] sm:text-[11px] text-[#52525B]">
                  {activeDef.perUnitSummary}
                </div>
                {activeSlots.length > 0 && (
                  <div
                    className="text-xs font-mono font-extrabold pt-0.5"
                    style={{ color: activeDef.accentHex }}
                  >
                    {formatSkillLiveEffect(activeDef.id, activeSlots, lang)}
                  </div>
                )}
              </div>

              {!isConstellationSkillUnlocked(activeDef.id, accountLevel) ? (
                <div className="bg-[#ECECE8] border-2 sm:border-[2.5px] border-[#0E0E10] px-3 py-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-extrabold text-[#0E0E10]">
                    <span>{lang === 'fr' ? 'Étoile verrouillée' : 'Star Locked'}</span>
                    <span className="font-mono text-[#52525B] tabular-nums">
                      Lv. {accountLevel}/{CONSTELLATION_UNLOCK_LEVELS[activeDef.id]}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-[#FFFFFF] border border-[#0E0E10] overflow-hidden">
                    <div
                      className="h-full bg-[#71717A]"
                      style={{
                        width: `${Math.min(
                          100,
                          (accountLevel / CONSTELLATION_UNLOCK_LEVELS[activeDef.id]) * 100
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2 bg-[#ECECE8] border-2 border-[#0E0E10] px-2.5 py-1.5 sm:px-3 sm:py-2">
                    <span className="text-[10px] font-mono font-extrabold uppercase tracking-wider text-[#3F3F46]">
                      {lang === 'fr' ? 'Emplacements' : 'Sockets'} ({activeSlots.length}/{activeDef.maxSlots})
                    </span>
                    <div className="flex items-center gap-1.5">
                      {Array.from({ length: activeDef.maxSlots }).map((_, idx) => {
                        const tier = activeSlots[idx];
                        if (tier) {
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => {
                                onChangeStore(unsocketMeritOrb(store, activeDef.id, idx));
                                onForgeOrSocketPulse?.(0.35);
                              }}
                              title={lang === 'fr' ? 'Retirer' : 'Unsocket'}
                              className="group relative w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] hover:border-[#BE123C] flex items-center justify-center"
                            >
                              <MeritOrbVisual tier={tier} size={20} />
                              <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#BE123C] text-[#FFFFFF] text-[9px] font-extrabold leading-none flex items-center justify-center opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
                                ×
                              </span>
                            </button>
                          );
                        }
                        return (
                          <span
                            key={idx}
                            className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border-2 border-dashed border-[#71717A]/60 bg-[#FFFFFF]/60 flex items-center justify-center"
                            aria-hidden="true"
                          />
                        );
                      })}
                    </div>
                  </div>

                  {activeSlots.length < activeDef.maxSlots && (
                    <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                      {(['normal', 'powerful', 'ultimate'] as const).map((tier) => {
                        const avail = store.reserve[tier];
                        const meta = MERIT_TIER_META[tier];
                        return (
                          <button
                            key={tier}
                            type="button"
                            disabled={avail <= 0}
                            onClick={() => {
                              onChangeStore(socketMeritOrb(store, activeDef.id, tier));
                              setPinnedSkill(activeDef.id);
                              onForgeOrSocketPulse?.(0.55);
                            }}
                            className={`py-1.5 sm:py-2 px-1.5 border-2 sm:border-[2.5px] flex flex-col items-center justify-center gap-0.5 sm:gap-1 transition-all ${
                              avail > 0
                                ? 'bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#FFFFFF] text-[#0E0E10] border-[#0E0E10] shadow-[0_2px_0_#0E0E10] sm:shadow-[0_3px_0_#0E0E10] active:translate-y-[2px] group'
                                : 'bg-[#F4F4F5] text-[#71717A] border-[#D4D4D8] cursor-not-allowed'
                            }`}
                          >
                            <div className="flex items-center gap-1">
                              <MeritOrbVisual tier={tier} size={16} />
                              <span className="text-[10px] font-mono font-extrabold">
                                {meta.multiplierText}
                              </span>
                            </div>
                            <span className="text-[10px] font-extrabold tracking-tight leading-none">
                              {meta.shortLabel}
                            </span>
                            <span className="text-[10px] font-mono font-extrabold tabular-nums">
                              {avail}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {activeSlots.length > 0 && activeTierCounts && (
                    <div className="text-[10px] font-mono text-[#52525B] flex items-center justify-end gap-2">
                      {[
                        activeTierCounts.normal > 0 ? `${activeTierCounts.normal} Normal` : null,
                        activeTierCounts.powerful > 0
                          ? `${activeTierCounts.powerful} ${lang === 'fr' ? 'Puissant' : 'Powerful'}`
                          : null,
                        activeTierCounts.ultimate > 0
                          ? `${activeTierCounts.ultimate} ${lang === 'fr' ? 'Ultime' : 'Ultimate'}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.div>
        )}
        </AnimatePresence>

        {/* ============================================================
            IN-WORLD ON-MAP WEAPON SKILL TREE NODES (ROOT -> VARIANTS -> ULTIMATES)
            Supports mobile clickable z-index foreground stacking + zero ellipsis truncation
           ============================================================ */}
        {activeMapTree &&
          selectedWeapon &&
          selectedWeaponDef &&
          selectedWeaponMastery &&
          !forgeOpen &&
          activeMapTree.nodes.map((tn, tnIdx) => {
            const initPt = treeProjectedPxRef.current[tnIdx];
            const isNodeFocused = focusedTreeNodeKey === tn.key;
            const nodeZClass = isNodeFocused ? 'z-40' : tn.tier === 'root' ? 'z-30' : 'z-20';
            const wRarity = selectedWeaponDef.rarity ?? 'common';

            if (tn.tier === 'root') {
              const baseTxt = getWeaponBaseText(selectedWeaponDef, lang);
              const rootTint = getRarityChromeTint(wRarity);
              return (
                <div
                  key={tn.key}
                  ref={(el) => {
                    if (el) treeNodeElsRef.current.set(tn.key, el);
                    else treeNodeElsRef.current.delete(tn.key);
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setFocusedTreeNodeKey(tn.key);
                    setHoveredTreeVariant(null);
                    setHoveredTreeUlt(null);
                  }}
                  style={{
                    transform: initPt ? `translate3d(${initPt.x}px, ${initPt.y}px, 0)` : undefined,
                  }}
                  className={`fixed left-0 top-0 ${nodeZClass} will-change-transform`}
                >
                  <div className="relative -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
                    <motion.div
                      data-tier={wRarity}
                      onClick={(e) => {
                        e.stopPropagation();
                        setFocusedTreeNodeKey(tn.key);
                        setHoveredTreeVariant(null);
                        setHoveredTreeUlt(null);
                      }}
                      initial={{ opacity: 0, scale: 0.86, y: 6 }}
                      animate={{ opacity: 1, scale: isNodeFocused ? 1.04 : 1, y: 0 }}
                      transition={{ duration: 0.2, delay: Math.min(0.24, tnIdx * 0.028), ease: [0.16, 1, 0.3, 1] }}
                      className={`metallic-rarity-panel w-[156px] sm:w-[164px] text-[#0E0E10] border-[2.5px] overflow-hidden cursor-pointer ${
                        isNodeFocused ? 'border-[#0284C7] ring-2 ring-[#38BDF8]' : 'border-[#0E0E10]'
                      }`}
                      style={
                        {
                          '--panel-base': rootTint.baseBg,
                          '--panel-tint-a': rootTint.tintA,
                          '--panel-tint-b': rootTint.tintB,
                        } as React.CSSProperties
                      }
                    >
                      <div className="h-1.5 w-full prism-spectrum-bar border-b border-[#0E0E10]" />
                      <div className="p-2 space-y-1.5">
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="w-7 h-7 bg-[#FFFFFF] border-2 border-[#0E0E10] flex items-center justify-center shrink-0">
                              <WeaponIcon id={selectedWeapon} size={18} />
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold leading-tight break-words">
                                {baseTxt.shortName}
                              </div>
                              <div className="text-[9px] font-mono font-bold text-[#0369A1] mt-0.5 tabular-nums">
                                Lv. {selectedWeaponMastery.rank}/{MAX_WEAPON_MASTERY_RANK}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedWeapon(null);
                              setFocusedTreeNodeKey(null);
                            }}
                            aria-label={t('close')}
                            className="w-6 h-6 bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#FFFFFF] border border-[#0E0E10] flex items-center justify-center shrink-0"
                          >
                            <UiIcon kind="close" size={11} />
                          </button>
                        </div>

                        <div className="grid grid-cols-10 gap-0.5">
                          {Array.from({ length: MAX_WEAPON_MASTERY_RANK }).map((_, rIdx) => (
                            <div
                              key={rIdx}
                              className={`h-1.5 border border-[#0E0E10] ${
                                rIdx < selectedWeaponMastery.rank ? 'bg-[#0284C7]' : 'bg-[#E4E4E7]'
                              }`}
                            />
                          ))}
                        </div>

                        {selectedWeaponMasteryCost !== null ? (
                          <ChromeTiltButton
                            disabled={store.killBank < selectedWeaponMasteryCost}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleBuyMastery(selectedWeapon);
                            }}
                            className={`w-full py-1 px-1.5 border-2 border-[#0E0E10] text-[10px] font-mono font-extrabold flex items-center justify-between tabular-nums transition-colors ${
                              store.killBank >= selectedWeaponMasteryCost
                                ? 'bg-[#0E0E10] hover:bg-[#0369A1] text-[#FFFFFF]'
                                : 'bg-[#E4E4E7] text-[#71717A] border-[#A1A1AA] cursor-not-allowed'
                            }`}
                          >
                            <span>+1 {lang === 'fr' ? 'Rang' : 'Rank'}</span>
                            <span className="inline-flex items-center gap-0.5 text-[#FACC15]">
                              {formatCompactKills(selectedWeaponMasteryCost)}
                              <PolygonResourceIcon size={10} />
                            </span>
                          </ChromeTiltButton>
                        ) : (
                          <div className="w-full py-0.5 text-center text-[9.5px] font-mono font-extrabold uppercase bg-[#FEF3C7] text-[#92400E] border border-[#D97706]">
                            ★ {t('weaponTreeMaxRank')}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  </div>
                </div>
              );
            }

            if (tn.tier === 'variant' && tn.variant) {
              const v = tn.variant;
              const vTxt = getWeaponVariantText(v, lang);
              const unlocked = isVariantUnlocked(weaponTree, v.id);
              const cost = getVariantCost(selectedWeapon, v.id);
              const canAfford = store.killBank >= cost;
              const isHighlighted =
                isNodeFocused ||
                hoveredTreeVariant === v.id ||
                (hoveredTreeUlt !== null && v.ultimateIds.includes(hoveredTreeUlt));

              return (
                <div
                  key={tn.key}
                  ref={(el) => {
                    if (el) treeNodeElsRef.current.set(tn.key, el);
                    else treeNodeElsRef.current.delete(tn.key);
                  }}
                  onPointerEnter={(e) => {
                    if (e.pointerType !== 'touch') {
                      setHoveredTreeVariant(v.id);
                    }
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType !== 'touch') {
                      setHoveredTreeVariant((p) => (p === v.id ? null : p));
                    }
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    lastCardPointerTypeRef.current = e.pointerType;
                    wasFocusedOnDownRef.current = focusedTreeNodeKey === tn.key;
                    setFocusedTreeNodeKey(tn.key);
                    setHoveredTreeVariant(v.id);
                    setHoveredTreeUlt(null);
                  }}
                  style={{
                    transform: initPt ? `translate3d(${initPt.x}px, ${initPt.y}px, 0)` : undefined,
                  }}
                  className={`fixed left-0 top-0 ${nodeZClass} will-change-transform`}
                >
                  <div className="-translate-x-1/2 -translate-y-1/2">
                    <motion.button
                      type="button"
                      data-tier={unlocked ? 'variant' : undefined}
                      initial={{ opacity: 0, scale: 0.86, y: 8 }}
                      animate={{ opacity: 1, scale: isNodeFocused ? 1.05 : 1, y: 0 }}
                      transition={{ duration: 0.2, delay: Math.min(0.24, tnIdx * 0.028), ease: [0.16, 1, 0.3, 1] }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setFocusedTreeNodeKey(tn.key);
                        setHoveredTreeVariant(v.id);
                        setHoveredTreeUlt(null);
                        autopilotTargetRef.current = { x: tn.worldX + 5.0, z: tn.worldZ };
                        if (!unlocked && canAfford) {
                          if (lastCardPointerTypeRef.current !== 'touch' || wasFocusedOnDownRef.current) {
                            handleBuyVariant(selectedWeapon, v.id);
                          }
                        }
                      }}
                      className={`chrome-tilt-btn w-[158px] sm:w-[166px] text-left border-[2.5px] ${
                        unlocked
                          ? isHighlighted
                            ? 'metallic-rarity-panel bg-[#EEF2FF] text-[#0E0E10] border-[#4338CA] ring-2 ring-[#818CF8]'
                            : 'metallic-rarity-panel bg-[#FFFFFF] text-[#0E0E10] border-[#0E0E10] shadow-[0_3px_0_#4338CA]'
                          : canAfford
                            ? `bg-[#18181B] hover:bg-[#0E0E10] text-[#F4F4F5] border-[#0E0E10] shadow-[0_3px_0_#4338CA] cursor-pointer ${
                                isNodeFocused ? 'ring-2 ring-[#818CF8]' : ''
                              }`
                            : `bg-[#27272A]/95 text-[#D4D4D8] border-[#52525B] cursor-pointer ${
                                isNodeFocused ? 'ring-2 ring-[#A1A1AA]' : 'opacity-90'
                              }`
                      }`}
                    >
                      <div
                        className={`h-1 w-full ${
                          unlocked ? 'bg-[#4338CA]' : canAfford ? 'bg-[#818CF8]' : 'bg-[#52525B]'
                        }`}
                      />
                      <div className="p-2 space-y-0.5">
                        <div className="flex items-center justify-between gap-1 text-[8.5px] font-mono font-extrabold uppercase">
                          <span className={unlocked ? 'text-[#4338CA]' : 'text-[#A5B4FC]'}>
                            {unlocked
                              ? cost === 0
                                ? t('weaponTreeDefaultFree')
                                : t('weaponTreeUnlocked')
                              : `VAR · Lv.${selectedWeaponDef.variantRank ?? 4}`}
                          </span>
                          {!unlocked && <LockGlyph size={10} />}
                        </div>
                        <div className="text-[11px] font-extrabold leading-snug break-words">
                          {vTxt.name}
                        </div>
                        <div
                          className={`text-[9.5px] font-mono font-bold leading-snug break-words ${
                            unlocked ? 'text-[#3730A3]' : 'text-[#C7D2FE]'
                          }`}
                        >
                          {vTxt.tagline}
                        </div>
                        {!unlocked && (
                          <div
                            className={`mt-1 pt-1 border-t border-white/15 flex items-center justify-between text-[9.5px] font-mono font-extrabold tabular-nums ${
                              canAfford ? 'text-[#FACC15]' : 'text-[#A1A1AA]'
                            }`}
                          >
                            <span>
                              {lastCardPointerTypeRef.current === 'touch' && canAfford && !isNodeFocused
                                ? lang === 'fr'
                                  ? 'Voir'
                                  : 'Inspect'
                                : t('weaponTreeUnlockBtn')}
                            </span>
                            <span className="inline-flex items-center gap-0.5">
                              {formatCompactKills(cost)}
                              <PolygonResourceIcon size={10} />
                            </span>
                          </div>
                        )}
                      </div>
                    </motion.button>
                  </div>
                </div>
              );
            }

            if (tn.tier === 'ultimate' && tn.ultimate) {
              const ult = tn.ultimate;
              const uTxt = getWeaponUltimateText(ult, lang);
              const isDefault = isDefaultUnlockedUltimate(selectedWeapon, ult.id);
              const unlocked = isUltimateUnlocked(weaponTree, selectedWeapon, ult.id);
              const prereqMet = hasUltimatePrerequisiteMet(weaponTree, selectedWeapon, ult.id);
              const prereqVars = getPrerequisiteVariantsForUltimate(selectedWeapon, ult.id);
              const cost = getUltimateCost(selectedWeapon, ult.id);
              const canAfford = prereqMet && store.killBank >= cost;
              const isCross = isCrossBranchUltimate(selectedWeapon, ult.id);
              const linkedToHoveredVar =
                hoveredTreeVariant !== null &&
                (selectedWeaponDef.variants ?? [])
                  .find((v) => v.id === hoveredTreeVariant)
                  ?.ultimateIds.includes(ult.id);
              const isHighlighted =
                isNodeFocused || hoveredTreeUlt === ult.id || Boolean(linkedToHoveredVar);

              return (
                <div
                  key={tn.key}
                  ref={(el) => {
                    if (el) treeNodeElsRef.current.set(tn.key, el);
                    else treeNodeElsRef.current.delete(tn.key);
                  }}
                  onPointerEnter={(e) => {
                    if (e.pointerType !== 'touch') {
                      setHoveredTreeUlt(ult.id);
                    }
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType !== 'touch') {
                      setHoveredTreeUlt((p) => (p === ult.id ? null : p));
                    }
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    lastCardPointerTypeRef.current = e.pointerType;
                    wasFocusedOnDownRef.current = focusedTreeNodeKey === tn.key;
                    setFocusedTreeNodeKey(tn.key);
                    setHoveredTreeUlt(ult.id);
                    setHoveredTreeVariant(null);
                  }}
                  style={{
                    transform: initPt ? `translate3d(${initPt.x}px, ${initPt.y}px, 0)` : undefined,
                  }}
                  className={`fixed left-0 top-0 ${nodeZClass} will-change-transform`}
                >
                  <div className="-translate-x-1/2 -translate-y-1/2">
                    <motion.button
                      type="button"
                      data-tier={unlocked ? 'ultimate' : undefined}
                      initial={{ opacity: 0, scale: 0.86, y: 8 }}
                      animate={{ opacity: 1, scale: isNodeFocused ? 1.05 : 1, y: 0 }}
                      transition={{ duration: 0.2, delay: Math.min(0.24, tnIdx * 0.028), ease: [0.16, 1, 0.3, 1] }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setFocusedTreeNodeKey(tn.key);
                        setHoveredTreeUlt(ult.id);
                        setHoveredTreeVariant(null);
                        autopilotTargetRef.current = { x: tn.worldX + 5.0, z: tn.worldZ };
                        if (!unlocked && prereqMet && canAfford) {
                          if (lastCardPointerTypeRef.current !== 'touch' || wasFocusedOnDownRef.current) {
                            handleBuyUltimate(selectedWeapon, ult.id);
                          }
                        }
                      }}
                      className={`chrome-tilt-btn w-[162px] sm:w-[170px] text-left border-[2.5px] ${
                        unlocked
                          ? isHighlighted
                            ? 'metallic-rarity-panel bg-[#FEF3C7] text-[#0E0E10] border-[#B45309] ring-2 ring-[#F59E0B]'
                            : 'metallic-rarity-panel bg-[#FFFBEB] text-[#0E0E10] border-[#0E0E10] shadow-[0_3px_0_#D97706]'
                          : canAfford
                            ? `bg-[#18181B] hover:bg-[#0E0E10] text-[#F4F4F5] border-[#0E0E10] shadow-[0_3px_0_#D97706] cursor-pointer ${
                                isNodeFocused ? 'ring-2 ring-[#FACC15]' : ''
                              }`
                            : `bg-[#27272A]/95 text-[#D4D4D8] border-[#52525B] cursor-pointer ${
                                isNodeFocused ? 'ring-2 ring-[#A1A1AA]' : 'opacity-90'
                              }`
                      }`}
                    >
                      <div
                        className={`h-1 w-full ${
                          unlocked ? 'prism-spectrum-bar' : canAfford ? 'bg-[#F59E0B]' : 'bg-[#52525B]'
                        }`}
                      />
                      <div className="p-2 space-y-0.5">
                        <div className="flex items-center justify-between gap-1 text-[8.5px] font-mono font-extrabold uppercase">
                          <span className={unlocked ? 'text-[#B45309]' : 'text-[#FDE68A]'}>
                            {isDefault
                              ? `★ ${t('weaponTreeDefaultFree')}`
                              : unlocked
                                ? `★ ${t('weaponTreeUnlocked')}`
                                : `★ ULT · Lv.${selectedWeaponDef.maxRank}`}
                            {isCross ? ' ✦' : ''}
                          </span>
                          {!unlocked && <LockGlyph size={10} />}
                        </div>
                        <div className="text-[11px] font-extrabold leading-snug break-words">
                          {uTxt.name}
                        </div>
                        <div
                          className={`text-[9.5px] font-mono font-bold leading-snug break-words ${
                            unlocked ? 'text-[#92400E]' : 'text-[#FCD34D]'
                          }`}
                        >
                          {uTxt.tagline}
                        </div>
                        {!unlocked && !prereqMet && prereqVars.length > 0 && (
                          <div className="mt-0.5 text-[8.5px] font-mono font-bold text-[#A5B4FC] leading-snug break-words">
                            {lang === 'fr' ? 'Requiert :' : 'Needs:'}{' '}
                            {prereqVars.map((pv) => getWeaponVariantText(pv, lang).name).join(' / ')}
                          </div>
                        )}
                        {!unlocked && (
                          <div
                            className={`mt-1 pt-1 border-t border-white/15 flex items-center justify-between text-[9.5px] font-mono font-extrabold tabular-nums ${
                              canAfford ? 'text-[#FACC15]' : 'text-[#A1A1AA]'
                            }`}
                          >
                            <span>
                              {!prereqMet
                                ? lang === 'fr'
                                  ? 'Var. requise'
                                  : 'Req. Var.'
                                : lastCardPointerTypeRef.current === 'touch' && !isNodeFocused
                                  ? lang === 'fr'
                                    ? 'Voir'
                                    : 'Inspect'
                                  : t('weaponTreeUnlockBtn')}
                            </span>
                            <span className="inline-flex items-center gap-0.5">
                              {formatCompactKills(cost)}
                              <PolygonResourceIcon size={10} />
                            </span>
                          </div>
                        )}
                      </div>
                    </motion.button>
                  </div>
                </div>
              );
            }

            return null;
          })}

        {/* ============================================================
            COMPACT NON-BLOCKING CORNER DETAIL BAR WHEN A TREE IS EXPANDED ON MAP
           ============================================================ */}
        <AnimatePresence>
        {selectedWeaponDef && selectedWeapon && selectedWeaponMastery && !forgeOpen && (() => {
          const hVar = hoveredTreeVariant
            ? (selectedWeaponDef.variants ?? []).find((v) => v.id === hoveredTreeVariant)
            : undefined;
          const hUlt = hoveredTreeUlt
            ? selectedWeaponDef.ultimates.find((u) => u.id === hoveredTreeUlt)
            : undefined;
          const panelTier = hUlt ? 'ultimate' : hVar ? 'variant' : (selectedWeaponDef.rarity ?? 'common');
          const panelTint = getRarityChromeTint(panelTier);
          const baseTxt = getWeaponBaseText(selectedWeaponDef, lang);

          return (
          <motion.div
            key="corner-detail-bar"
            data-tier={panelTier}
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            style={
              {
                '--panel-base': panelTint.baseBg,
                '--panel-tint-a': panelTint.tintA,
                '--panel-tint-b': panelTint.tintB,
              } as React.CSSProperties
            }
            className="metallic-rarity-panel fixed left-[max(0.625rem,env(safe-area-inset-left))] right-[max(0.625rem,env(safe-area-inset-right))] sm:right-auto bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-50 sm:w-[375px] text-[#0E0E10] border-[2.5px] border-[#0E0E10]"
          >
            <div className="h-1.5 w-full prism-spectrum-bar border-b border-[#0E0E10]" />
            <div className="p-2.5 sm:p-3">
              <AnimatePresence mode="wait">
              {(() => {
                if (hVar) {
                  const vt = getWeaponVariantText(hVar, lang);
                  const varOpen = isVariantUnlocked(weaponTree, hVar.id);
                  const varCost = getVariantCost(selectedWeapon, hVar.id);
                  const varCanBuy = !varOpen && store.killBank >= varCost;
                  return (
                    <motion.div
                      key={`var-${hVar.id}`}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.14 }}
                      className="space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono font-extrabold uppercase text-[#4338CA]">
                          {lang === 'fr' ? 'Variante' : 'Variant'} · {baseTxt.shortName}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedWeapon(null);
                            setFocusedTreeNodeKey(null);
                          }}
                          className="px-2 py-0.5 text-[10px] font-mono font-extrabold bg-[#0E0E10] text-[#FFFFFF] shrink-0"
                        >
                          ← {lang === 'fr' ? 'Armes' : 'Weapons'}
                        </button>
                      </div>
                      <div className="text-xs font-extrabold break-words">{vt.name}</div>
                      <div className="text-[10.5px] font-mono font-bold text-[#4338CA]">{vt.tagline}</div>
                      <p className="text-[11px] text-[#3F3F46] leading-snug">{vt.description}</p>
                      {!varOpen && (
                        <div className="pt-1 flex items-center justify-end">
                          <ChromeTiltButton
                            disabled={!varCanBuy}
                            onClick={() => handleBuyVariant(selectedWeapon, hVar.id)}
                            className={`px-3 py-1 border-2 border-[#0E0E10] text-[10.5px] font-mono font-extrabold flex items-center gap-1.5 ${
                              varCanBuy
                                ? 'bg-[#4338CA] text-[#FFFFFF] shadow-[0_2px_0_#0E0E10]'
                                : 'bg-[#E4E4E7] text-[#71717A] border-[#A1A1AA] cursor-not-allowed'
                            }`}
                          >
                            <span>{t('weaponTreeUnlockBtn')}</span>
                            <span className="inline-flex items-center gap-0.5 text-[#FACC15]">
                              {formatCompactKills(varCost)}
                              <PolygonResourceIcon size={10} />
                            </span>
                          </ChromeTiltButton>
                        </div>
                      )}
                    </motion.div>
                  );
                }

                if (hUlt) {
                  const ut = getWeaponUltimateText(hUlt, lang);
                  const ultOpen = isUltimateUnlocked(weaponTree, selectedWeapon, hUlt.id);
                  const ultPrereqMet = hasUltimatePrerequisiteMet(weaponTree, selectedWeapon, hUlt.id);
                  const ultPrereqVars = getPrerequisiteVariantsForUltimate(selectedWeapon, hUlt.id);
                  const ultCost = getUltimateCost(selectedWeapon, hUlt.id);
                  const ultCanBuy = !ultOpen && ultPrereqMet && store.killBank >= ultCost;
                  return (
                    <motion.div
                      key={`ult-${hUlt.id}`}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.14 }}
                      className="space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono font-extrabold uppercase text-[#B45309]">
                          ★ {lang === 'fr' ? 'Ultime' : 'Ultimate'} · {baseTxt.shortName}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedWeapon(null);
                            setFocusedTreeNodeKey(null);
                          }}
                          className="px-2 py-0.5 text-[10px] font-mono font-extrabold bg-[#0E0E10] text-[#FFFFFF] shrink-0"
                        >
                          ← {lang === 'fr' ? 'Armes' : 'Weapons'}
                        </button>
                      </div>
                      <div className="text-xs font-extrabold break-words">{ut.name}</div>
                      <div className="text-[10.5px] font-mono font-bold text-[#B45309]">{ut.tagline}</div>
                      <p className="text-[11px] text-[#3F3F46] leading-snug">{ut.description}</p>
                      {!ultOpen && !ultPrereqMet && ultPrereqVars.length > 0 && (
                        <div className="text-[10px] font-mono font-bold text-[#4338CA] bg-[#EEF2FF] border border-[#4338CA]/35 px-2 py-1">
                          {lang === 'fr' ? 'Débloquer d’abord :' : 'Requires variant:'}{' '}
                          {ultPrereqVars.map((pv) => getWeaponVariantText(pv, lang).name).join(' / ')}
                        </div>
                      )}
                      {!ultOpen && (
                        <div className="pt-1 flex items-center justify-end">
                          <ChromeTiltButton
                            disabled={!ultCanBuy}
                            onClick={() => handleBuyUltimate(selectedWeapon, hUlt.id)}
                            className={`px-3 py-1 border-2 border-[#0E0E10] text-[10.5px] font-mono font-extrabold flex items-center gap-1.5 ${
                              ultCanBuy
                                ? 'bg-[#0E0E10] text-[#FACC15] shadow-[0_2px_0_#0E0E10]'
                                : 'bg-[#E4E4E7] text-[#71717A] border-[#A1A1AA] cursor-not-allowed'
                            }`}
                          >
                            <span>
                              {!ultPrereqMet
                                ? lang === 'fr'
                                  ? 'Variante requise'
                                  : 'Variant required'
                                : t('weaponTreeUnlockBtn')}
                            </span>
                            <span className="inline-flex items-center gap-0.5">
                              {formatCompactKills(ultCost)}
                              <PolygonResourceIcon size={10} />
                            </span>
                          </ChromeTiltButton>
                        </div>
                      )}
                    </motion.div>
                  );
                }

                const rarityBadge = RARITY_ACCENT[selectedWeaponDef.rarity ?? 'common'];
                return (
                  <motion.div
                    key={`base-${selectedWeapon}`}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.14 }}
                    className="space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <WeaponIcon id={selectedWeapon} size={18} />
                        <span className="text-xs font-extrabold leading-snug break-words">
                          {baseTxt.shortName} · {baseTxt.title}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedWeapon(null);
                          setFocusedTreeNodeKey(null);
                        }}
                        className="px-2 py-0.5 text-[10px] font-mono font-extrabold bg-[#0E0E10] hover:bg-[#0369A1] text-[#FFFFFF] shrink-0"
                      >
                        ← {lang === 'fr' ? 'Armes' : 'Weapons'}
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className="px-1.5 py-0.5 text-[9px] font-mono font-extrabold border border-[#0E0E10]"
                        style={{
                          backgroundColor: rarityBadge.badgeBg,
                          color: rarityBadge.badgeText,
                        }}
                      >
                        {lang === 'fr' ? rarityBadge.labelFr : rarityBadge.labelEn}
                      </span>
                      <span className="text-[10px] font-mono font-bold text-[#0369A1] tabular-nums">
                        +{Math.round((selectedWeaponMastery.damageMult - 1) * 100)}% DMG · +
                        {Math.round(selectedWeaponMastery.reloadBonus * 100)}%{' '}
                        {lang === 'fr' ? 'Cad.' : 'RoF'} · +
                        {Math.round((selectedWeaponMastery.areaMult - 1) * 100)}%{' '}
                        {lang === 'fr' ? 'Zone' : 'Area'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#3F3F46] leading-snug">{baseTxt.description}</p>
                  </motion.div>
                );
              })()}
              </AnimatePresence>
            </div>
          </motion.div>
          );
        })()}
        </AnimatePresence>
      </div>

      {/* Global Toast Notification */}
      <AnimatePresence>
      {toastMsg && (
        <motion.div
          key={toastMsg.id}
          initial={{ opacity: 0, y: 10, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.96 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="fixed left-1/2 top-20 -translate-x-1/2 z-50 px-4 py-1.5 bg-[#0E0E10] text-[#FFFFFF] border-2 border-[#FFFFFF] shadow-[0_4px_0_#0E0E10] text-xs font-mono font-extrabold flex items-center gap-2 pointer-events-none"
        >
          <PolygonResourceIcon size={14} className="text-[#FACC15]" />
          <span>{toastMsg.label}</span>
        </motion.div>
      )}
      </AnimatePresence>

      {/* ============================================================
          TOP FLOATING SANCTUARY HEADER + COMPASS + POLYGONES BANK
         ============================================================ */}
      <header className="relative z-20 flex flex-wrap items-center justify-between gap-2 sm:gap-3 safe-header pb-2 pointer-events-none">
        {/* Left: Sanctuary Title + Compact Multi-Stats + Polygones Balance (no black box) */}
        <div className="pointer-events-auto bg-[#F7F7F5] border-2 sm:border-[3px] border-[#0E0E10] chromatic-plinth-sm px-2.5 py-1.5 sm:px-3.5 sm:py-2 ui-panel-enter flex items-center gap-2.5 sm:gap-3.5 max-w-[calc(100vw-1.25rem)]">
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-extrabold tracking-tight text-[#0E0E10] leading-tight">
              {t('sanctuaryTitle')} · Lv.{accountLevel}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[9px] sm:text-[9.5px] font-mono font-bold text-[#4C4E54] tabular-nums leading-tight">
              <span>HP ×{bonuses.hpMult.toFixed(2)}</span>
              <span>·</span>
              <span>DMG ×{bonuses.damageMult.toFixed(2)}</span>
              <span>·</span>
              <span>{lang === 'fr' ? 'CAD' : 'ROF'} +{Math.round(bonuses.reloadBonus * 100)}%</span>
              <span>·</span>
              <span>{lang === 'fr' ? 'ZONE' : 'AREA'} +{Math.round((bonuses.areaMult - 1) * 100)}%</span>
              <span className="hidden sm:inline">·</span>
              <span className="hidden sm:inline">
                {lang === 'fr' ? 'VIT' : 'SPD'} ×{bonuses.speedMult.toFixed(2)}
              </span>
              <span className="hidden md:inline">·</span>
              <span className="hidden md:inline">
                {lang === 'fr' ? 'AIM' : 'MAG'} +{Math.round((bonuses.magnetMult - 1) * 100)}%
              </span>
              {bonuses.regenPerSec > 0 && (
                <>
                  <span className="hidden md:inline">·</span>
                  <span className="hidden md:inline text-[#059669]">
                    REG +{bonuses.regenPerSec.toFixed(1)}/s
                  </span>
                </>
              )}
              <span className="hidden lg:inline">·</span>
              <span className="hidden lg:inline text-[#0369A1]">
                {lang === 'fr' ? 'Arbre' : 'Tree'}{' '}
                {treeSummary.unlockedVariants + treeSummary.unlockedUltimates}/
                {treeSummary.totalVariants + treeSummary.totalUltimates}
              </span>
            </div>
          </div>

          <div
            className="pl-2.5 sm:pl-3 border-l-2 border-[#0E0E10]/20 flex items-center gap-1.5 shrink-0"
            title={
              lang === 'fr'
                ? '1 kill = 1 Polygone (Améliorations & Arbre des Armes)'
                : '1 kill = 1 Polygon (Upgrades & Weapon Tree)'
            }
          >
            <PolygonResourceIcon size={20} animate className="text-[#0E0E10]" />
            <div className="leading-none">
              <div className="text-xs sm:text-sm font-mono font-extrabold text-[#0E0E10] tabular-nums">
                {store.killBank.toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-US')}
              </div>
              <div className="text-[8.5px] sm:text-[9px] font-mono font-bold uppercase tracking-wider text-[#52525B]">
                {t('miniTesseractsUnit')}
              </div>
            </div>
          </div>
        </div>

        {/* Center: Quick-Travel Wing Compass (Glides 3D Tesseract smoothly) */}
        <div className="pointer-events-auto hidden md:flex items-center bg-[#FFFFFF] border-[3px] border-[#0E0E10] shadow-[0_3px_0_#0E0E10] divide-x-2 divide-[#0E0E10] ui-panel-enter">
          <button
            type="button"
            onClick={() => glideTo(-20.5, 0)}
            className={`relative px-3 py-1.5 text-xs font-extrabold transition-colors ${
              activeWing === 'merits'
                ? 'text-[#FFFFFF]'
                : 'hover:bg-[#ECECE8] text-[#0E0E10]'
            }`}
          >
            {activeWing === 'merits' && (
              <motion.span
                layoutId="sanctuary-wing-active"
                transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                className="absolute inset-0 bg-[#0E0E10]"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10">← {t('sanctuaryMeritsWing')}</span>
          </button>
          <button
            type="button"
            onClick={() => glideTo(0, 0)}
            className={`relative px-2.5 py-1.5 text-xs font-mono font-extrabold transition-colors ${
              activeWing === 'center'
                ? 'text-[#FFFFFF]'
                : 'hover:bg-[#ECECE8] text-[#0E0E10]'
            }`}
            title="Centre (0, 0)"
          >
            {activeWing === 'center' && (
              <motion.span
                layoutId="sanctuary-wing-active"
                transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                className="absolute inset-0 bg-[#0E0E10]"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10">◇</span>
          </button>
          <button
            type="button"
            onClick={() => glideTo(44.0, 0)}
            className={`relative px-3 py-1.5 text-xs font-extrabold transition-colors ${
              activeWing === 'weapons'
                ? 'text-[#FFFFFF]'
                : 'hover:bg-[#ECECE8] text-[#0E0E10]'
            }`}
          >
            {activeWing === 'weapons' && (
              <motion.span
                layoutId="sanctuary-wing-active"
                transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                className="absolute inset-0 bg-[#0369A1]"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10">{t('sanctuaryWeaponsWing')} →</span>
          </button>
        </div>

        {/* Right: Forge + Unsocket + Close */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0 ui-panel-enter">
          <ChromeTiltButton
            onClick={() => setForgeOpen(true)}
            className={`min-h-[42px] px-3 sm:px-3.5 border-2 sm:border-[3px] border-[#0E0E10] shadow-[0_2px_0_#0E0E10] sm:shadow-[0_4px_0_#0E0E10] text-[11px] sm:text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              totalForgeReady > 0
                ? 'bg-[#FFFFFF] text-[#0E0E10] ring-2 ring-[#38BDF8]'
                : 'bg-[#FFFFFF] hover:bg-[#ECECE8] text-[#0E0E10]'
            }`}
          >
            <MeritOrbVisual
              tier={canForgeUltimate ? 'ultimate' : canForgePowerful ? 'powerful' : 'normal'}
              size={15}
            />
            <span>{lang === 'fr' ? 'Forge' : 'Forge'}</span>
            {totalForgeReady > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] font-mono font-extrabold bg-[#0E0E10] text-[#FFFFFF] tabular-nums">
                +{totalForgeReady}
              </span>
            )}
          </ChromeTiltButton>

          {totalSocketedCount > 0 && activeWing !== 'weapons' && (
            <button
              type="button"
              onClick={() => {
                onChangeStore(unsocketAllMerits(store));
                onForgeOrSocketPulse?.(0.45);
              }}
              className="hidden lg:inline-flex min-h-[42px] px-3 bg-[#FFFFFF] hover:bg-[#0E0E10] hover:text-[#FFFFFF] text-[#0E0E10] border-[3px] border-[#0E0E10] shadow-[0_4px_0_#0E0E10] active:translate-y-[2px] text-xs font-extrabold items-center transition-all whitespace-nowrap"
            >
              {lang === 'fr' ? `Retirer (${totalSocketedCount})` : `Unsocket (${totalSocketedCount})`}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (onAcknowledgeKeys) {
                const unlockedKeys = MERIT_SKILL_ORDER.filter((id) =>
                  isConstellationSkillUnlocked(id, accountLevel)
                ).map((id) => getUnlockKey('constellation', id));
                onAcknowledgeKeys(unlockedKeys);
              }
              onClose();
            }}
            aria-label={t('back')}
            className="min-h-[42px] min-w-[42px] px-3 sm:px-4 bg-[#0E0E10] hover:bg-[#27272A] text-[#FFFFFF] border-2 sm:border-[3px] border-[#0E0E10] shadow-[0_2px_0_#0E0E10] sm:shadow-[0_4px_0_#0E0E10] active:translate-y-[2px] text-[11px] sm:text-xs font-extrabold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <UiIcon kind="close" size={14} />
            <span className="hidden sm:inline">{t('back')}</span>
          </button>
        </div>
      </header>

      {/* ============================================================
          BOTTOM HUD: PROXIMITY ACTION + MERIT TRAY (when on Merits/Center) OR COMPACT CONTROLS BAR
         ============================================================ */}
      <footer className="relative z-20 safe-footer pt-2 pointer-events-none flex flex-col items-center gap-2">
        {/* Proximity Action Prompt when Tesseract drives close to a Star or Weapon Plinth */}
        <AnimatePresence>
        {nearbyTarget && !selectedWeapon && !pinnedSkill && !forgeOpen && (
          <motion.button
            key={`near-${nearbyTarget.kind}-${nearbyTarget.id}`}
            type="button"
            initial={{ opacity: 0, y: 8, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.95 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onClick={() => {
              if (nearbyTarget.kind === 'weapon') {
                openWeaponOnMap(nearbyTarget.id);
              } else {
                setPinnedSkill(nearbyTarget.id);
                gameAudio.playUiSelect();
              }
            }}
            className="pointer-events-auto px-3.5 py-1.5 bg-[#0E0E10] text-[#FFFFFF] border-2 border-[#FFFFFF] shadow-[0_3px_0_#0E0E10] text-xs font-mono font-extrabold flex items-center gap-2"
          >
            <span className="px-1.5 py-0.5 bg-[#FFFFFF] text-[#0E0E10] text-[10px]">E</span>
            <span>
              {nearbyTarget.kind === 'weapon'
                ? `${getWeaponBaseText(WEAPON_DEFS[nearbyTarget.id], lang).shortName} · ${lang === 'fr' ? 'Ouvrir l’arbre' : 'Open tree'}`
                : `${MERIT_SKILLS[nearbyTarget.id].name} · ${lang === 'fr' ? 'Inspecter' : 'Inspect'}`}
            </span>
          </motion.button>
        )}
        </AnimatePresence>

        {/* Mobile Wing Switcher */}
        <div className="pointer-events-auto flex md:hidden items-center bg-[#FFFFFF] border-2 border-[#0E0E10] shadow-[0_2px_0_#0E0E10] divide-x-2 divide-[#0E0E10]">
          <button
            type="button"
            onClick={() => glideTo(-20.5, 0)}
            className={`relative px-3 py-1 text-[11px] font-extrabold transition-colors ${
              activeWing === 'merits' ? 'text-[#FFFFFF]' : 'text-[#0E0E10]'
            }`}
          >
            {activeWing === 'merits' && (
              <motion.span
                layoutId="sanctuary-mobile-wing-active"
                transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                className="absolute inset-0 bg-[#0E0E10]"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10">← {t('sanctuaryMeritsWing')}</span>
          </button>
          <button
            type="button"
            onClick={() => glideTo(44.0, 0)}
            className={`relative px-3 py-1 text-[11px] font-extrabold transition-colors ${
              activeWing === 'weapons' ? 'text-[#FFFFFF]' : 'text-[#0E0E10]'
            }`}
          >
            {activeWing === 'weapons' && (
              <motion.span
                layoutId="sanctuary-mobile-wing-active"
                transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                className="absolute inset-0 bg-[#0369A1]"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10">{t('sanctuaryWeaponsWing')} →</span>
          </button>
        </div>

        {/* Orbs Reserve Tray (shown cleanly when exploring Upgrades / Center and no Weapon Tree overlaps) */}
        <AnimatePresence>
        {!selectedWeapon && (
          <motion.div
            key="sanctuary-reserve-tray"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-auto w-full max-w-3xl mx-auto bg-[#F7F7F5] border-2 sm:border-[3px] border-[#0E0E10] chromatic-plinth overflow-hidden"
          >
            <div className="hidden sm:flex px-3.5 py-1.5 bg-[#ECECE8] border-b-[2px] border-[#0E0E10] items-center justify-between gap-2 text-[10.5px] font-mono">
              <span className="font-bold text-[#2F3136] truncate">{t('sanctuaryMoveHint')}</span>
              <span className="text-[10px] font-extrabold text-[#52525B] tabular-nums shrink-0">
                {lang === 'fr' ? 'Orbes' : 'Orbs'} · {MERIT_MAX_CAPS.normal} /{' '}
                {MERIT_MAX_CAPS.powerful} / {MERIT_MAX_CAPS.ultimate}
              </span>
            </div>

            <div className="grid grid-cols-3 divide-x-2 sm:divide-x-[2.5px] divide-[#0E0E10] bg-[#FFFFFF]">
              {(['normal', 'powerful', 'ultimate'] as const).map((tier) => {
                const meta = MERIT_TIER_META[tier];
                const avail = store.reserve[tier];
                const owned = totalOwnedByTier[tier];
                const cap = MERIT_MAX_CAPS[tier];
                const stackLayers = Math.min(5, Math.max(0, avail));
                return (
                  <div
                    key={tier}
                    onPointerDown={(e) => {
                      if (avail <= 0) return;
                      e.preventDefault();
                      setDrag({
                        tier,
                        source: { kind: 'reserve' },
                        startX: e.clientX,
                        startY: e.clientY,
                        curX: e.clientX,
                        curY: e.clientY,
                        moved: false,
                      });
                    }}
                    className={`relative px-2 py-2 sm:px-3 sm:py-2 flex items-center justify-between gap-1.5 sm:gap-2 select-none touch-none ${
                      avail > 0
                        ? 'cursor-grab active:cursor-grabbing hover:bg-[#F4F4F5]'
                        : 'opacity-55 cursor-not-allowed bg-[#FAFAFA]'
                    }`}
                  >
                    <div className="relative w-8 h-8 sm:w-11 sm:h-10 flex items-center justify-center shrink-0">
                      {stackLayers === 0 ? (
                        <div className="w-6 h-6 rounded-full border-2 border-dashed border-[#A1A1AA]" />
                      ) : (
                        Array.from({ length: stackLayers }).map((_, layerIdx) => {
                          const offsetY =
                            (stackLayers - 1 - layerIdx) * 2.4 - (stackLayers - 1) * 1.0;
                          const offsetX = (layerIdx - (stackLayers - 1) * 0.5) * 1.6;
                          const layerScale = 0.84 + (layerIdx / Math.max(1, stackLayers)) * 0.16;
                          return (
                            <div
                              key={layerIdx}
                              className="absolute pointer-events-none"
                              style={{
                                transform: `translate(${offsetX.toFixed(1)}px, ${offsetY.toFixed(1)}px) scale(${layerScale.toFixed(2)})`,
                                zIndex: layerIdx + 1,
                              }}
                            >
                              <MeritOrbVisual tier={tier} size={20} />
                            </div>
                          );
                        })
                      )}
                    </div>

                    <div className="min-w-0 flex-1 text-left">
                      <div className="flex items-center gap-1">
                        <span className="text-[11px] sm:text-xs font-extrabold text-[#0E0E10] truncate">
                          {meta.shortLabel}
                        </span>
                        <span
                          className="hidden sm:inline text-[10px] font-mono font-extrabold px-1 border border-[#0E0E10]/25 bg-[#F4F4F5]"
                          style={{ color: meta.glowHex }}
                        >
                          {meta.multiplierText}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-baseline gap-1 font-mono tabular-nums">
                        <span className="text-sm sm:text-base font-extrabold text-[#0E0E10] leading-none">
                          {avail}
                        </span>
                        <span className="text-[9px] sm:text-[10px] font-bold text-[#52525B] truncate">
                          ({owned}/{cap})
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}
        </AnimatePresence>
      </footer>

      {/* ============================================================
          MERIT FORGE MODAL (USES SHARED POLYGONES)
         ============================================================ */}
      <AnimatePresence>
      {forgeOpen && (
        <motion.div
          key="sanctuary-forge-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#0E0E10]/25 safe-modal-backdrop pointer-events-auto"
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'fr' ? 'Forge d’Améliorations' : 'Upgrades Forge'}
        >
          <motion.div
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, y: 18, scale: 0.965 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.975 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-xl max-h-full sm:max-h-[86dvh] flex flex-col bg-[#FFFFFF] text-[#0E0E10] border-[2.5px] sm:border-[3px] border-[#0E0E10] chromatic-plinth overflow-hidden"
          >
            <div className="h-2 sm:h-2.5 w-full border-b-2 sm:border-b-[2.5px] border-[#0E0E10] prism-spectrum-bar shrink-0" />
            <ScrollArea
              fadeColor="#FFFFFF"
              className="flex-1"
              contentClassName="p-3.5 sm:p-6 space-y-3 sm:space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[11px] font-mono font-extrabold uppercase tracking-[0.14em] text-[#52525B]">
                    Transmutation · ×1 · ×4 · ×8
                  </div>
                  <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0E0E10] chromatic-title">
                    {lang === 'fr' ? 'Forge d’Orbes' : 'Orb Forge'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setForgeOpen(false)}
                  aria-label={t('close')}
                  className="w-9 h-9 bg-[#F7F7F5] hover:bg-[#0E0E10] hover:text-[#FFFFFF] text-[#0E0E10] border-[2.5px] border-[#0E0E10] shadow-[0_3px_0_#0E0E10] flex items-center justify-center shrink-0"
                >
                  <UiIcon kind="close" size={16} />
                </button>
              </div>

              <div className="space-y-3">
                {/* 1. Normal Merit */}
                <div
                  key={`norm-${forgeBurstKey.normal}`}
                  data-tier="common"
                  className={`metallic-rarity-panel border-[2.5px] border-[#0E0E10] p-4 space-y-2.5 ${
                    forgeBurstKey.normal > 0 ? 'forge-burst-anim' : 'shadow-[0_4px_0_#0E0E10]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MeritOrbVisual tier="normal" size={24} />
                      <div>
                        <div className="text-sm font-extrabold text-[#0E0E10] leading-tight">
                          Normal · ×1
                        </div>
                        <div className="text-[11px] font-mono text-[#4C4E54]">
                          {MERIT_KILLS_COST.toLocaleString()} {t('miniTesseractsUnit')} → ×1
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-mono font-extrabold text-[#047857] tabular-nums shrink-0">
                      {store.killBank.toLocaleString()} / {MERIT_KILLS_COST}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-4 bg-[#FFFFFF] border-2 border-[#0E0E10] overflow-hidden p-0.5">
                      <div
                        className="h-full bg-[#10B981] transition-all duration-300"
                        style={{ width: `${killProgressPct}%` }}
                      />
                    </div>
                    <ChromeTiltButton
                      disabled={!canForgeNormal}
                      onClick={() => handleForge('normal')}
                      className={`min-h-[40px] px-4 border-[2.5px] border-[#0E0E10] text-xs font-extrabold whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                        canForgeNormal
                          ? 'bg-[#2DD4BF] hover:bg-[#10B981] text-[#0E0E10] shadow-[0_3px_0_#0E0E10]'
                          : 'bg-[#E4E4E7] text-[#71717A] cursor-not-allowed'
                      }`}
                    >
                      <span>{normalCapped ? 'Max 50' : lang === 'fr' ? 'Forger' : 'Forge'}</span>
                      {readyNormals > 0 && (
                        <span className="font-mono text-[11px]">({readyNormals})</span>
                      )}
                    </ChromeTiltButton>
                  </div>
                </div>

                {/* 2. Powerful Merit */}
                <div
                  key={`pow-${forgeBurstKey.powerful}`}
                  data-tier="rare"
                  style={
                    {
                      '--panel-base': '#EFF8FF',
                      '--panel-tint-a': 'rgba(14, 165, 233, 0.24)',
                      '--panel-tint-b': 'rgba(99, 102, 241, 0.16)',
                    } as React.CSSProperties
                  }
                  className={`metallic-rarity-panel border-[2.5px] border-[#0E0E10] p-4 space-y-2.5 ${
                    forgeBurstKey.powerful > 0 ? 'forge-burst-anim' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MeritOrbVisual tier="powerful" size={24} />
                      <div>
                        <div className="text-sm font-extrabold text-[#0E0E10] leading-tight">
                          {lang === 'fr' ? 'Puissant' : 'Powerful'} · ×4 ({totalOwnedByTier.powerful}/
                          {MERIT_MAX_CAPS.powerful})
                        </div>
                        <div className="text-[11px] font-mono text-[#4C4E54]">
                          {MERIT_POWERFUL_COST} Normaux → ×4
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-mono font-extrabold text-[#0284C7] tabular-nums shrink-0">
                      {store.reserve.normal} / {MERIT_POWERFUL_COST}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-4 bg-[#FFFFFF] border-2 border-[#0E0E10] overflow-hidden p-0.5">
                      <div
                        className="h-full bg-[#0EA5E9] transition-all duration-300"
                        style={{ width: `${normalProgressPct}%` }}
                      />
                    </div>
                    <ChromeTiltButton
                      disabled={!canForgePowerful}
                      onClick={() => handleForge('powerful')}
                      className={`min-h-[40px] px-4 border-[2.5px] border-[#0E0E10] text-xs font-extrabold whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                        canForgePowerful
                          ? 'bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#0E0E10] shadow-[0_3px_0_#0E0E10]'
                          : 'bg-[#E4E4E7] text-[#71717A] cursor-not-allowed'
                      }`}
                    >
                      <span>{powerfulCapped ? 'Max 10' : lang === 'fr' ? 'Forger' : 'Forge'}</span>
                      {readyPowerfuls > 0 && (
                        <span className="font-mono text-[11px]">({readyPowerfuls})</span>
                      )}
                    </ChromeTiltButton>
                  </div>
                </div>

                {/* 3. Ultimate Merit */}
                <div
                  key={`ult-${forgeBurstKey.ultimate}`}
                  data-tier="ultimate"
                  className={`metallic-rarity-panel border-[2.5px] border-[#0E0E10] p-4 space-y-2.5 ${
                    forgeBurstKey.ultimate > 0 ? 'forge-burst-anim' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MeritOrbVisual tier="ultimate" size={24} />
                      <div>
                        <div className="text-sm font-extrabold text-[#0E0E10] leading-tight">
                          {lang === 'fr' ? 'Ultime' : 'Ultimate'} · ×8 ({totalOwnedByTier.ultimate}/
                          {MERIT_MAX_CAPS.ultimate})
                        </div>
                        <div className="text-[11px] font-mono text-[#4C4E54]">
                          {MERIT_ULTIMATE_COST} {lang === 'fr' ? 'Puissants' : 'Powerful'} → ×8
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-mono font-extrabold text-[#9333EA] tabular-nums shrink-0">
                      {store.reserve.powerful} / {MERIT_ULTIMATE_COST}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-4 bg-[#FFFFFF] border-2 border-[#0E0E10] overflow-hidden p-0.5">
                      <div
                        className="h-full bg-gradient-to-r from-[#A855F7] to-[#D946EF] transition-all duration-300"
                        style={{ width: `${powerfulProgressPct}%` }}
                      />
                    </div>
                    <ChromeTiltButton
                      disabled={!canForgeUltimate}
                      onClick={() => handleForge('ultimate')}
                      className={`min-h-[40px] px-4 border-[2.5px] border-[#0E0E10] text-xs font-extrabold whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                        canForgeUltimate
                          ? 'bg-[#D946EF] hover:bg-[#A855F7] text-[#FFFFFF] shadow-[0_3px_0_#0E0E10]'
                          : 'bg-[#E4E4E7] text-[#71717A] cursor-not-allowed'
                      }`}
                    >
                      <span>{ultimateCapped ? 'Max 5' : lang === 'fr' ? 'Forger' : 'Forge'}</span>
                      {readyUltimates > 0 && (
                        <span className="font-mono text-[11px]">({readyUltimates})</span>
                      )}
                    </ChromeTiltButton>
                  </div>
                </div>
              </div>
            </ScrollArea>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* Floating Dragged Merit Orb */}
      {drag && (
        <div
          className="fixed z-50 pointer-events-none -translate-x-1/2 -translate-y-1/2"
          style={{ left: drag.curX, top: drag.curY }}
        >
          <MeritOrbVisual tier={drag.tier} size={28} />
        </div>
      )}
    </motion.div>
  );
}
