import type {
  CodexStore,
  EnchantmentColorId,
  EnemyKind,
  EnergyColorId,
  EnergyColorPalette,
  MeritSkillId,
  PlayerProgressionStore,
  RunXpBreakdown,
  SpawnArenaId,
  TesseractColorId,
  TesseractMaterialId,
  WeaponId,
} from './types';

const PROGRESSION_STORAGE_KEY = 'magic_geometry_progression_v3';
const LEGACY_PROGRESSION_STORAGE_KEY_V2 = 'magic_geometry_progression_v2';
const LEGACY_PROGRESSION_STORAGE_KEY = 'magic_geometry_progression_v1';

export const MAX_ACCOUNT_LEVEL = 100;

export const STARTER_UNLOCK_LEVELS: Record<WeaponId, number> = {
  lance: 1,
  laser: 5,
  orbit: 12,
  familiar: 24,
  disc: 40,
  arc: 999,
  quake: 999,
  mortar: 999,
  pylon: 999,
  scythe: 999,
  vortex: 999,
  whip: 999,
  trail: 999,
  star_boomerang: 999,
  tesseract_mines: 999,
  pendulum: 999,
  diapason: 999,
  guillotine: 999,
  minkowski: 999,
};

export const FIVE_STARTER_WEAPONS: WeaponId[] = ['lance', 'laser', 'orbit', 'familiar', 'disc'];

export const CONSTELLATION_UNLOCK_LEVELS: Record<MeritSkillId, number> = {
  vitality: 10,
  might: 20,
  haste: 30,
  velocity: 40,
  amplitude: 50,
  compression: 60,
  siphon: 70,
  pact_swarm: 80,
  pact_ascension: 90,
  pact_void: 100,
};

export interface TesseractColorDef {
  id: TesseractColorId;
  name: string;
  rarityLabel: string;
  unlockLevel: number;
  hex: number;
  css: string;
}

export const TESSERACT_COLORS: TesseractColorDef[] = [
  {
    id: 'obsidian',
    name: 'Obsidian Black',
    rarityLabel: 'Starter',
    unlockLevel: 1,
    hex: 0x09090b,
    css: '#09090B',
  },
  {
    id: 'slate_chalk',
    name: 'Alabaster Chalk',
    rarityLabel: 'Common',
    unlockLevel: 6,
    hex: 0xe4e4e7,
    css: '#E4E4E7',
  },
  {
    id: 'titanium_silver',
    name: 'Titanium Silver',
    rarityLabel: 'Common',
    unlockLevel: 11,
    hex: 0x94a3b8,
    css: '#94A3B8',
  },
  {
    id: 'bronze_forge',
    name: 'Forged Bronze',
    rarityLabel: 'Uncommon',
    unlockLevel: 16,
    hex: 0xb45309,
    css: '#B45309',
  },
  {
    id: 'vermilion_lacquer',
    name: 'Vermilion Lacquer',
    rarityLabel: 'Uncommon',
    unlockLevel: 22,
    hex: 0xdc2626,
    css: '#DC2626',
  },
  {
    id: 'cobalt_steel',
    name: 'Cobalt Steel',
    rarityLabel: 'Uncommon',
    unlockLevel: 28,
    hex: 0x1d4ed8,
    css: '#1D4ED8',
  },
  {
    id: 'teal_patina',
    name: 'Teal Patina',
    rarityLabel: 'Rare',
    unlockLevel: 34,
    hex: 0x0d9488,
    css: '#0D9488',
  },
  {
    id: 'emerald_jade',
    name: 'Deep Jade',
    rarityLabel: 'Rare',
    unlockLevel: 42,
    hex: 0x047857,
    css: '#047857',
  },
  {
    id: 'rose_quartz',
    name: 'Rose Quartz',
    rarityLabel: 'Rare',
    unlockLevel: 50,
    hex: 0xe11d48,
    css: '#E11D48',
  },
  {
    id: 'crimson_ruby',
    name: 'Crimson Ruby',
    rarityLabel: 'Rare',
    unlockLevel: 58,
    hex: 0xbe123c,
    css: '#BE123C',
  },
  {
    id: 'void_indigo',
    name: 'Void Indigo',
    rarityLabel: 'Prestige',
    unlockLevel: 68,
    hex: 0x312e81,
    css: '#312E81',
  },
  {
    id: 'amethyst_royal',
    name: 'Royal Amethyst',
    rarityLabel: 'Prestige',
    unlockLevel: 76,
    hex: 0x7e22ce,
    css: '#7E22CE',
  },
  {
    id: 'astral_platinum',
    name: 'Astral Platinum',
    rarityLabel: 'Mythic',
    unlockLevel: 84,
    hex: 0xf8fafc,
    css: '#F8FAFC',
  },
  {
    id: 'terracotta_ochre',
    name: 'Sienna Ochre',
    rarityLabel: 'Common',
    unlockLevel: 3,
    hex: 0xd97706,
    css: '#D97706',
  },
  {
    id: 'arctic_glacier',
    name: 'Arctic Glacier',
    rarityLabel: 'Uncommon',
    unlockLevel: 14,
    hex: 0x38bdf8,
    css: '#38BDF8',
  },
  {
    id: 'acid_chartreuse',
    name: 'Acid Chartreuse',
    rarityLabel: 'Rare',
    unlockLevel: 38,
    hex: 0x84cc16,
    css: '#84CC16',
  },
  {
    id: 'abyssal_coral',
    name: 'Abyssal Coral',
    rarityLabel: 'Prestige',
    unlockLevel: 64,
    hex: 0xff6b4a,
    css: '#FF6B4A',
  },
  {
    id: 'celestial_gold',
    name: 'Celestial Gold',
    rarityLabel: 'Mythic',
    unlockLevel: 92,
    hex: 0xf5b82e,
    css: '#F59E0B',
  },
];

export interface TesseractMaterialDef {
  id: TesseractMaterialId;
  name: string;
  subtitle: string;
  unlockLevel: number;
  metalness: number;
  roughness: number;
  opacity: number;
  transparent: boolean;
  clearcoat?: number;
  clearcoatRoughness?: number;
  iridescence?: number;
  iridescenceIOR?: number;
  sheen?: number;
  sheenRoughness?: number;
  swatchGradient: string;
}

export const TESSERACT_MATERIALS: TesseractMaterialDef[] = [
  {
    id: 'matte_clay',
    name: 'Matte Clay',
    subtitle: 'Raw non-reflective finish',
    unlockLevel: 1,
    metalness: 0.04,
    roughness: 0.94,
    opacity: 1,
    transparent: false,
    swatchGradient: 'linear-gradient(135deg, #52525B 0%, #3F3F46 100%)',
  },
  {
    id: 'satin_ceramic',
    name: 'Satin Ceramic',
    subtitle: 'Smooth soft-sheen finish',
    unlockLevel: 10,
    metalness: 0.14,
    roughness: 0.42,
    opacity: 1,
    transparent: false,
    clearcoat: 0.28,
    clearcoatRoughness: 0.34,
    swatchGradient: 'linear-gradient(135deg, #F4F4F5 0%, #A1A1AA 55%, #52525B 100%)',
  },
  {
    id: 'frosted_quartz',
    name: 'Frosted Quartz',
    subtitle: 'Diffused mineral translucency',
    unlockLevel: 18,
    metalness: 0.08,
    roughness: 0.32,
    opacity: 0.78,
    transparent: true,
    clearcoat: 0.5,
    clearcoatRoughness: 0.24,
    swatchGradient:
      'linear-gradient(135deg, rgba(248,250,252,0.92) 0%, rgba(148,163,184,0.55) 60%, rgba(226,232,240,0.85) 100%)',
  },
  {
    id: 'brushed_metal',
    name: 'Brushed Metal',
    subtitle: 'Taut machined reflections',
    unlockLevel: 25,
    metalness: 0.78,
    roughness: 0.26,
    opacity: 1,
    transparent: false,
    clearcoat: 0.22,
    clearcoatRoughness: 0.25,
    swatchGradient: 'linear-gradient(135deg, #E4E4E7 0%, #71717A 45%, #D4D4D8 100%)',
  },
  {
    id: 'anodized_chrome',
    name: 'Anodized Chrome',
    subtitle: 'Razor-sharp liquid mirror alloy',
    unlockLevel: 36,
    metalness: 0.96,
    roughness: 0.08,
    opacity: 1,
    transparent: false,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    swatchGradient: 'linear-gradient(135deg, #FFFFFF 0%, #94A3B8 38%, #0F172A 54%, #E2E8F0 100%)',
  },
  {
    id: 'translucent_crystal',
    name: 'Translucent Crystal',
    subtitle: 'Pure prismatic optical glass',
    unlockLevel: 45,
    metalness: 0.12,
    roughness: 0.06,
    opacity: 0.62,
    transparent: true,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    iridescence: 0.35,
    iridescenceIOR: 1.35,
    swatchGradient:
      'linear-gradient(135deg, rgba(255,255,255,0.95) 0%, rgba(125,211,252,0.48) 50%, rgba(161,161,170,0.45) 100%)',
  },
  {
    id: 'iridescent_prism',
    name: 'Iridescent Prism',
    subtitle: 'Dichroic oil-slick refraction film',
    unlockLevel: 54,
    metalness: 0.52,
    roughness: 0.08,
    opacity: 1,
    transparent: false,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    iridescence: 1.0,
    iridescenceIOR: 1.85,
    swatchGradient:
      'linear-gradient(135deg, #22D3EE 0%, #A855F7 35%, #F43F5E 68%, #FACC15 100%)',
  },
  {
    id: 'obsidian',
    name: 'Polished Obsidian',
    subtitle: 'Specular volcanic glass',
    unlockLevel: 65,
    metalness: 0.62,
    roughness: 0.06,
    opacity: 1,
    transparent: false,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    swatchGradient: 'linear-gradient(135deg, #3F3F46 0%, #09090B 60%, #27272A 100%)',
  },
  {
    id: 'velvet_carbon',
    name: 'Velvet Carbon',
    subtitle: 'Soft-touch carbon fiber sheen',
    unlockLevel: 74,
    metalness: 0.22,
    roughness: 0.62,
    opacity: 1,
    transparent: false,
    sheen: 1.0,
    sheenRoughness: 0.32,
    clearcoat: 0.28,
    clearcoatRoughness: 0.38,
    swatchGradient: 'linear-gradient(135deg, #27272A 0%, #18181B 50%, #52525B 100%)',
  },
  {
    id: 'solar_mercury',
    name: 'Liquid Mercury',
    subtitle: 'Chromatic molten alloy finish',
    unlockLevel: 88,
    metalness: 1.0,
    roughness: 0.03,
    opacity: 1,
    transparent: false,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    iridescence: 0.75,
    iridescenceIOR: 1.75,
    swatchGradient: 'linear-gradient(135deg, #F8FAFC 0%, #CBD5E1 35%, #38BDF8 65%, #0F172A 100%)',
  },
];

export interface EnergyColorDef {
  id: EnergyColorId;
  name: string;
  rarityLabel: string;
  unlockLevel: number;
  hex: number;
  css: string;
  palette: EnergyColorPalette;
}

export const ENERGY_COLORS: EnergyColorDef[] = [
  {
    id: 'prism_classic',
    name: 'Prismatic White',
    rarityLabel: 'Starter',
    unlockLevel: 1,
    hex: 0xffffff,
    css: '#FFFFFF',
    palette: {
      primaryHex: 0xffffff,
      secondaryHex: 0x38bdf8,
      glowHex: 0xe0f2fe,
      ambientHex: 0x0284c7,
      cssPrimary: '#FFFFFF',
      cssSecondary: '#38BDF8',
    },
  },
  {
    id: 'cyan_flux',
    name: 'Electric Cyan',
    rarityLabel: 'Starter',
    unlockLevel: 1,
    hex: 0x06b6d4,
    css: '#06B6D4',
    palette: {
      primaryHex: 0x22d3ee,
      secondaryHex: 0x06b6d4,
      glowHex: 0x67e8f9,
      ambientHex: 0x0891b2,
      cssPrimary: '#06B6D4',
      cssSecondary: '#67E8F9',
    },
  },
  {
    id: 'emerald_pulse',
    name: 'Pure Emerald',
    rarityLabel: 'Uncommon',
    unlockLevel: 14,
    hex: 0x10b981,
    css: '#10B981',
    palette: {
      primaryHex: 0x34d399,
      secondaryHex: 0x10b981,
      glowHex: 0x6ee7b7,
      ambientHex: 0x059669,
      cssPrimary: '#10B981',
      cssSecondary: '#34D399',
    },
  },
  {
    id: 'azure_plasma',
    name: 'Azure Plasma',
    rarityLabel: 'Uncommon',
    unlockLevel: 21,
    hex: 0x3b82f6,
    css: '#3B82F6',
    palette: {
      primaryHex: 0x60a5fa,
      secondaryHex: 0x3b82f6,
      glowHex: 0x93c5fd,
      ambientHex: 0x1d4ed8,
      cssPrimary: '#3B82F6',
      cssSecondary: '#60A5FA',
    },
  },
  {
    id: 'amber_solar',
    name: 'Solar Amber',
    rarityLabel: 'Uncommon',
    unlockLevel: 28,
    hex: 0xf59e0b,
    css: '#F59E0B',
    palette: {
      primaryHex: 0xfbbf24,
      secondaryHex: 0xf59e0b,
      glowHex: 0xfde68a,
      ambientHex: 0xd97706,
      cssPrimary: '#F59E0B',
      cssSecondary: '#FBBF24',
    },
  },
  {
    id: 'crimson_flare',
    name: 'Crimson Flare',
    rarityLabel: 'Rare',
    unlockLevel: 38,
    hex: 0xf43f5e,
    css: '#F43F5E',
    palette: {
      primaryHex: 0xfb7185,
      secondaryHex: 0xf43f5e,
      glowHex: 0xfecdd3,
      ambientHex: 0xe11d48,
      cssPrimary: '#F43F5E',
      cssSecondary: '#FB7185',
    },
  },
  {
    id: 'violet_astral',
    name: 'Astral Violet',
    rarityLabel: 'Rare',
    unlockLevel: 48,
    hex: 0xa855f7,
    css: '#A855F7',
    palette: {
      primaryHex: 0xc084fc,
      secondaryHex: 0xa855f7,
      glowHex: 0xe9d5ff,
      ambientHex: 0x7c3aed,
      cssPrimary: '#A855F7',
      cssSecondary: '#C084FC',
    },
  },
  {
    id: 'frost_mint',
    name: 'Frost Mint',
    rarityLabel: 'Prestige',
    unlockLevel: 62,
    hex: 0x2dd4bf,
    css: '#2DD4BF',
    palette: {
      primaryHex: 0x5eead4,
      secondaryHex: 0x2dd4bf,
      glowHex: 0xccfbf1,
      ambientHex: 0x0f766e,
      cssPrimary: '#2DD4BF',
      cssSecondary: '#5EEAD4',
    },
  },
  {
    id: 'crimson_nova',
    name: 'Stellar Magenta',
    rarityLabel: 'Prestige',
    unlockLevel: 72,
    hex: 0xec4899,
    css: '#EC4899',
    palette: {
      primaryHex: 0xf472b6,
      secondaryHex: 0xec4899,
      glowHex: 0xfce7f3,
      ambientHex: 0xbe185d,
      cssPrimary: '#EC4899',
      cssSecondary: '#F472B6',
    },
  },
  {
    id: 'coral_ignition',
    name: 'Coral Ignition',
    rarityLabel: 'Common',
    unlockLevel: 5,
    hex: 0xff6b4a,
    css: '#FF6B4A',
    palette: {
      primaryHex: 0xff8a65,
      secondaryHex: 0xff6b4a,
      glowHex: 0xffd7c8,
      ambientHex: 0xd94826,
      cssPrimary: '#FF6B4A',
      cssSecondary: '#FF9E80',
    },
  },
  {
    id: 'chartreuse_volt',
    name: 'Kinetic Lime',
    rarityLabel: 'Uncommon',
    unlockLevel: 18,
    hex: 0xa3e635,
    css: '#A3E635',
    palette: {
      primaryHex: 0xbef264,
      secondaryHex: 0x84cc16,
      glowHex: 0xecfccb,
      ambientHex: 0x4d7c0f,
      cssPrimary: '#A3E635',
      cssSecondary: '#BEF264',
    },
  },
  {
    id: 'glacier_ice',
    name: 'Glacier Prism',
    rarityLabel: 'Rare',
    unlockLevel: 32,
    hex: 0x7dd3fc,
    css: '#7DD3FC',
    palette: {
      primaryHex: 0xbae6fd,
      secondaryHex: 0x38bdf8,
      glowHex: 0xf0f9ff,
      ambientHex: 0x0284c7,
      cssPrimary: '#7DD3FC',
      cssSecondary: '#BAE6FD',
    },
  },
  {
    id: 'obsidian_eclipse',
    name: 'Eclipse Umbra',
    rarityLabel: 'Mythic',
    unlockLevel: 82,
    hex: 0x818cf8,
    css: '#818CF8',
    palette: {
      primaryHex: 0xa5b4fc,
      secondaryHex: 0x6366f1,
      glowHex: 0xe0e7ff,
      ambientHex: 0x3730a3,
      cssPrimary: '#818CF8',
      cssSecondary: '#A5B4FC',
    },
  },
  {
    id: 'pure_gold',
    name: 'Absolute Gold',
    rarityLabel: 'Mythic',
    unlockLevel: 95,
    hex: 0xfacc15,
    css: '#EAB308',
    palette: {
      primaryHex: 0xfef08a,
      secondaryHex: 0xfacc15,
      glowHex: 0xfef9c3,
      ambientHex: 0xb45309,
      cssPrimary: '#EAB308',
      cssSecondary: '#FEF08A',
    },
  },
];

export interface EnchantmentColorDef {
  id: EnchantmentColorId;
  name: string;
  rarityLabel: string;
  unlockLevel: number;
  hex: number;
  css: string;
  isRainbow?: boolean;
  isBiColor?: boolean;
  secondaryHex?: number;
  swatchGradient: string;
}

export const ENCHANTMENT_COLORS: EnchantmentColorDef[] = [
  {
    id: 'arcane_violet',
    name: 'Arcane Violet',
    rarityLabel: 'Classic Glint',
    unlockLevel: 1,
    hex: 0xa855f7,
    css: '#A855F7',
    swatchGradient: 'linear-gradient(135deg, #4C1D95 0%, #A855F7 50%, #F3E8FF 100%)',
  },
  {
    id: 'aether_cyan',
    name: 'Aether Cyan',
    rarityLabel: 'Common',
    unlockLevel: 8,
    hex: 0x22d3ee,
    css: '#22D3EE',
    swatchGradient: 'linear-gradient(135deg, #0E7490 0%, #22D3EE 50%, #ECFEFF 100%)',
  },
  {
    id: 'emerald_rune',
    name: 'Emerald Rune',
    rarityLabel: 'Uncommon',
    unlockLevel: 19,
    hex: 0x10b981,
    css: '#10B981',
    swatchGradient: 'linear-gradient(135deg, #065F46 0%, #10B981 50%, #D1FAE5 100%)',
  },
  {
    id: 'bicolor_void_gold',
    name: 'Void & Solar Gold',
    rarityLabel: 'Bi-Color',
    unlockLevel: 25,
    hex: 0x8b5cf6,
    secondaryHex: 0xfacc15,
    isBiColor: true,
    css: '#8B5CF6',
    swatchGradient: 'linear-gradient(135deg, #7C3AED 0%, #A855F7 45%, #FACC15 80%, #FEF9C3 100%)',
  },
  {
    id: 'solar_gold',
    name: 'Solar Gold',
    rarityLabel: 'Uncommon',
    unlockLevel: 32,
    hex: 0xfacc15,
    css: '#FACC15',
    swatchGradient: 'linear-gradient(135deg, #92400E 0%, #FACC15 52%, #FEF9C3 100%)',
  },
  {
    id: 'crimson_curse',
    name: 'Crimson Curse',
    rarityLabel: 'Rare',
    unlockLevel: 46,
    hex: 0xf43f5e,
    css: '#F43F5E',
    swatchGradient: 'linear-gradient(135deg, #881337 0%, #F43F5E 50%, #FFE4E6 100%)',
  },
  {
    id: 'bicolor_cyber_magenta',
    name: 'Cyber & Magenta',
    rarityLabel: 'Bi-Color',
    unlockLevel: 50,
    hex: 0x06b6d4,
    secondaryHex: 0xec4899,
    isBiColor: true,
    css: '#06B6D4',
    swatchGradient: 'linear-gradient(135deg, #0891B2 0%, #22D3EE 45%, #EC4899 82%, #FCE7F3 100%)',
  },
  {
    id: 'astral_rose',
    name: 'Astral Rose',
    rarityLabel: 'Rare',
    unlockLevel: 56,
    hex: 0xec4899,
    css: '#EC4899',
    swatchGradient: 'linear-gradient(135deg, #831843 0%, #EC4899 50%, #FCE7F3 100%)',
  },
  {
    id: 'frost_silver',
    name: 'Frost Silver',
    rarityLabel: 'Prestige',
    unlockLevel: 68,
    hex: 0xe2e8f0,
    css: '#E2E8F0',
    swatchGradient: 'linear-gradient(135deg, #475569 0%, #CBD5E1 50%, #FFFFFF 100%)',
  },
  {
    id: 'bicolor_astral_mint',
    name: 'Cobalt & Frost Mint',
    rarityLabel: 'Bi-Color',
    unlockLevel: 75,
    hex: 0x3b82f6,
    secondaryHex: 0x2dd4bf,
    isBiColor: true,
    css: '#3B82F6',
    swatchGradient: 'linear-gradient(135deg, #1D4ED8 0%, #3B82F6 45%, #2DD4BF 80%, #CCFBF1 100%)',
  },
  {
    id: 'void_indigo',
    name: 'Void Indigo',
    rarityLabel: 'Prestige',
    unlockLevel: 80,
    hex: 0x6366f1,
    css: '#6366F1',
    swatchGradient: 'linear-gradient(135deg, #1E1B4B 0%, #6366F1 50%, #E0E7FF 100%)',
  },
  {
    id: 'bicolor_solar_crimson',
    name: 'Amber & Crimson Flame',
    rarityLabel: 'Bi-Color',
    unlockLevel: 90,
    hex: 0xf59e0b,
    secondaryHex: 0xf43f5e,
    isBiColor: true,
    css: '#F59E0B',
    swatchGradient: 'linear-gradient(135deg, #B45309 0%, #F59E0B 45%, #F43F5E 80%, #FFE4E6 100%)',
  },
  {
    id: 'prismatic_glint',
    name: 'Prismatic Glint',
    rarityLabel: 'Mythic',
    unlockLevel: 96,
    hex: 0xffffff,
    css: '#FFFFFF',
    isRainbow: true,
    swatchGradient:
      'linear-gradient(135deg, #F43F5E 0%, #FACC15 28%, #10B981 54%, #22D3EE 78%, #A855F7 100%)',
  },
];

export interface SpawnArenaDef {
  id: SpawnArenaId;
  arenaIndex: number;
  accountXpMult: number;
  accountXpPct: number;
  name: string;
  subtitle: string;
  mechanicHint: string;
  passiveSummary: string;
  eventLabel: string;
  enemyPool: EnemyKind[];
  unlockLevel: number;
  accentCss: string;
  difficultyMult: number;
  difficultyBadge: string;
}

export const SPAWN_ARENAS: SpawnArenaDef[] = [
  {
    id: 'base',
    arenaIndex: 0,
    accountXpMult: 1,
    accountXpPct: 100,
    name: 'Plan Euclidien',
    subtitle: 'Dalles géométriques équilibrées',
    mechanicHint: 'Arène ouverte rythmée par des secteurs tesselés et lignes de tir nettes',
    passiveSummary: '+6% Portée d’armes · +4% Vitesse',
    eventLabel: 'Brume & Éclipses équilibrées',
    enemyPool: ['tetra_dart', 'octa_drone', 'cube_heavy', 'prism_turret', 'spike_star', 'dodeca_guard'],
    unlockLevel: 1,
    accentCss: '#18181B',
    difficultyMult: 1.0,
    difficultyBadge: '×1.0 · Standard',
  },
  {
    id: 'fog_desert',
    arenaIndex: 1,
    accountXpMult: 3,
    accountXpPct: 300,
    name: 'Le Désert de Brume',
    subtitle: 'Bourrasques de sable · 95% d’occultation',
    mechanicHint: 'Rafales opaques réduisant la visibilité tout en accélérant les déplacements',
    passiveSummary: '+12% Vitesse · +15% Aimant · XP Compte 300%',
    eventLabel: 'Rafale de Sable (Vitesse +10% & Visibilité réduite)',
    enemyPool: ['tetra_dart', 'octa_drone', 'spike_star', 'orb_caster', 'torus_weaver'],
    unlockLevel: 15,
    accentCss: '#B45309',
    difficultyMult: 1.25,
    difficultyBadge: '×1.25 · Modéré',
  },
  {
    id: 'columns_zone',
    arenaIndex: 2,
    accountXpMult: 6,
    accountXpPct: 600,
    name: 'Colonnes Hypostyles',
    subtitle: 'Piliers colossaux · Silhouette Rayons-X',
    mechanicHint: 'Piliers monumentaux coupant les lignes de vue avec résonance harmonique',
    passiveSummary: '+14% Armure & Dégâts · -8% Recharge · XP Compte 600%',
    eventLabel: 'Résonance des Piliers (Onde & Dégâts +12%)',
    enemyPool: ['tetra_dart', 'cube_heavy', 'prism_turret', 'dodeca_guard', 'obelisk_colossus'],
    unlockLevel: 35,
    accentCss: '#0284C7',
    difficultyMult: 1.45,
    difficultyBadge: '×1.45 · Élevé',
  },
  {
    id: 'abyss',
    arenaIndex: 3,
    accountXpMult: 9,
    accountXpPct: 900,
    name: 'Abysse',
    subtitle: 'Obscurité totale · Lueurs de combat',
    mechanicHint: 'Noir absolu éclairé uniquement par vos tirs, lasers et joueurs',
    passiveSummary: '+18% Dégâts · +10% Recharge · XP Compte 900%',
    eventLabel: 'Montée Abyssale (+18% Dégâts & Surcharge)',
    enemyPool: ['octa_drone', 'orb_caster', 'spike_star', 'torus_weaver', 'chrono_sentinel', 'obelisk_colossus'],
    unlockLevel: 60,
    accentCss: '#6D28D9',
    difficultyMult: 1.75,
    difficultyBadge: '×1.75 · Très Élevé',
  },
  {
    id: 'colossal_island',
    arenaIndex: 4,
    accountXpMult: 12,
    accountXpPct: 1200,
    name: 'Archipel du Vide',
    subtitle: 'Îlots organiques suspendus au-dessus du néant',
    mechanicHint: 'Plateaux sinueux bordés de gouffres naturels et passages organiques',
    passiveSummary: '+22% Dégâts · +18% Zone · XP Compte 1200%',
    eventLabel: 'Marées du Néant (Gravité accrue & Tempêtes)',
    enemyPool: ['tetra_dart', 'cube_heavy', 'dodeca_guard', 'obelisk_colossus', 'torus_weaver', 'chrono_sentinel'],
    unlockLevel: 85,
    accentCss: '#059669',
    difficultyMult: 2.15,
    difficultyBadge: '×2.15 · Extrême',
  },
];

export function getArenaAccountXpMult(arenaId: SpawnArenaId): number {
  const def = SPAWN_ARENAS.find((a) => a.id === arenaId);
  return def ? def.accountXpMult : 1;
}

export function getArenaAccountXpPct(arenaId: SpawnArenaId): number {
  const def = SPAWN_ARENAS.find((a) => a.id === arenaId);
  return def ? def.accountXpPct : 100;
}

export type UnlockCategoryKey =
  | 'starter'
  | 'arena'
  | 'color'
  | 'material'
  | 'energy'
  | 'enchant'
  | 'constellation'
  | 'codex_enemy'
  | 'codex_awaken'
  | 'codex_synergy';

export function getUnlockKey(category: UnlockCategoryKey, id: string): string {
  return `${category}:${id}`;
}

export function getBaselineStarterSeenKeys(): string[] {
  return [
    getUnlockKey('starter', 'lance'),
    getUnlockKey('arena', 'base'),
    getUnlockKey('color', 'obsidian'),
    getUnlockKey('material', 'matte_clay'),
    getUnlockKey('energy', 'prism_classic'),
    getUnlockKey('energy', 'cyan_flux'),
    getUnlockKey('enchant', 'arcane_violet'),
    getUnlockKey('codex_enemy', 'tetra_dart'),
  ];
}

export const OVERDRIVE_XP_STEP = 250_000;

/**
 * Exponential account XP curve calibrated to arena unlock tiers (Lv.1 / 15 / 35 / 60 / 85 -> 100):
 * - Smooth Lv.1 -> 15 on Arena 0 (100% XP); by Lv.20 Arena 0 is significantly outpaced.
 * - Arena 1 (300%), Arena 2 (600%), Arena 3 (900%), and Arena 4 (1200%) drive progression up to Lv.100.
 */
export function xpForNextLevel(level: number): number {
  if (level >= MAX_ACCOUNT_LEVEL) return OVERDRIVE_XP_STEP;
  const clamped = Math.max(1, Math.floor(level));
  return Math.round(150 * Math.pow(1.078, clamped - 1));
}

export function getTotalXpForLevel(targetLevel: number): number {
  const clamped = Math.max(1, Math.min(MAX_ACCOUNT_LEVEL, Math.floor(targetLevel)));
  let sum = 0;
  for (let lvl = 1; lvl < clamped; lvl++) {
    sum += xpForNextLevel(lvl);
  }
  return sum;
}

export function computeLevelProgress(totalXp: number): {
  level: number;
  xpIntoLevel: number;
  xpNeeded: number;
  pct: number;
  isOverdrive: boolean;
  overdriveTier: number;
  totalXp: number;
  nextThresholdXp: number;
} {
  const cleanTotal = Math.max(0, Math.floor(totalXp));
  let rem = cleanTotal;
  let lvl = 1;
  while (lvl < MAX_ACCOUNT_LEVEL) {
    const req = xpForNextLevel(lvl);
    if (rem < req) {
      return {
        level: lvl,
        xpIntoLevel: rem,
        xpNeeded: req,
        pct: Math.min(100, Math.max(0, (rem / req) * 100)),
        isOverdrive: false,
        overdriveTier: 0,
        totalXp: cleanTotal,
        nextThresholdXp: cleanTotal - rem + req,
      };
    }
    rem -= req;
    lvl++;
  }
  const overdriveTier = Math.floor(rem / OVERDRIVE_XP_STEP);
  const xpIntoBracket = rem % OVERDRIVE_XP_STEP;
  const base100 = cleanTotal - rem;
  const nextThresholdXp = base100 + (overdriveTier + 1) * OVERDRIVE_XP_STEP;
  return {
    level: MAX_ACCOUNT_LEVEL,
    xpIntoLevel: xpIntoBracket,
    xpNeeded: OVERDRIVE_XP_STEP,
    pct: Math.min(100, Math.max(0, (xpIntoBracket / OVERDRIVE_XP_STEP) * 100)),
    isOverdrive: true,
    overdriveTier,
    totalXp: cleanTotal,
    nextThresholdXp,
  };
}

export function createDefaultProgressionStore(): PlayerProgressionStore {
  return {
    totalXp: 0,
    level: 1,
    selectedTesseractColor: 'obsidian',
    selectedTesseractMaterial: 'matte_clay',
    selectedEnergyColor: 'prism_classic',
    selectedArena: 'base',
    enchantEnabled: false,
    selectedEnchantColor: 'arcane_violet',
    seenUnlockIds: getBaselineStarterSeenKeys(),
  };
}

export function loadProgressionStore(): PlayerProgressionStore {
  try {
    const raw = localStorage.getItem(PROGRESSION_STORAGE_KEY);
    if (!raw) return createDefaultProgressionStore();
    const parsed = JSON.parse(raw) as Partial<PlayerProgressionStore>;
    const totalXp = Math.max(0, Math.floor(Number(parsed.totalXp) || 0));
    const { level } = computeLevelProgress(totalXp);

    const tesseractColorValid = TESSERACT_COLORS.some(
      (c) => c.id === parsed.selectedTesseractColor && level >= c.unlockLevel
    )
      ? (parsed.selectedTesseractColor as TesseractColorId)
      : 'obsidian';

    const tesseractMaterialValid = TESSERACT_MATERIALS.some(
      (m) => m.id === parsed.selectedTesseractMaterial && level >= m.unlockLevel
    )
      ? (parsed.selectedTesseractMaterial as TesseractMaterialId)
      : 'matte_clay';

    const colorValid = ENERGY_COLORS.some(
      (c) => c.id === parsed.selectedEnergyColor && level >= c.unlockLevel
    )
      ? (parsed.selectedEnergyColor as EnergyColorId)
      : 'prism_classic';

    const arenaValid = SPAWN_ARENAS.some(
      (a) => a.id === parsed.selectedArena && level >= a.unlockLevel
    )
      ? (parsed.selectedArena as SpawnArenaId)
      : 'base';

    const enchantColorValid = ENCHANTMENT_COLORS.some(
      (e) => e.id === parsed.selectedEnchantColor && level >= e.unlockLevel
    )
      ? (parsed.selectedEnchantColor as EnchantmentColorId)
      : 'arcane_violet';

    const seenSet = new Set<string>(
      Array.isArray(parsed.seenUnlockIds)
        ? parsed.seenUnlockIds.filter((s): s is string => typeof s === 'string')
        : getBaselineStarterSeenKeys()
    );
    for (const baseKey of getBaselineStarterSeenKeys()) {
      seenSet.add(baseKey);
    }

    return {
      totalXp,
      level,
      selectedTesseractColor: tesseractColorValid,
      selectedTesseractMaterial: tesseractMaterialValid,
      selectedEnergyColor: colorValid,
      selectedArena: arenaValid,
      enchantEnabled: Boolean(parsed.enchantEnabled),
      selectedEnchantColor: enchantColorValid,
      seenUnlockIds: Array.from(seenSet),
    };
  } catch {
    return createDefaultProgressionStore();
  }
}

import { isDebugSandboxActive } from './debugSandbox';

export function saveProgressionStore(store: PlayerProgressionStore): PlayerProgressionStore {
  if (isDebugSandboxActive()) return store;
  try {
    localStorage.setItem(PROGRESSION_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
  return store;
}

export function markUnlockKeysSeen(
  store: PlayerProgressionStore,
  keys: string[]
): PlayerProgressionStore {
  if (keys.length === 0) return store;
  const existing = new Set(store.seenUnlockIds);
  let changed = false;
  for (const k of keys) {
    if (!existing.has(k)) {
      existing.add(k);
      changed = true;
    }
  }
  if (!changed) return store;
  return saveProgressionStore({
    ...store,
    seenUnlockIds: Array.from(existing),
  });
}

export function grantLevel100Progression(store: PlayerProgressionStore): PlayerProgressionStore {
  return saveProgressionStore({
    ...store,
    totalXp: getTotalXpForLevel(MAX_ACCOUNT_LEVEL),
    level: MAX_ACCOUNT_LEVEL,
  });
}

export function awardRunXp(
  store: PlayerProgressionStore,
  params: {
    kills: number;
    elapsedSec: number;
    bossesDefeated: number;
    inRunLevel: number;
    difficultyStars: number;
    arenaId?: SpawnArenaId;
  }
): { nextStore: PlayerProgressionStore; breakdown: RunXpBreakdown } {
  const arenaId = params.arenaId ?? store.selectedArena ?? 'base';
  const arenaXpMult = getArenaAccountXpMult(arenaId);
  const arenaXpPct = getArenaAccountXpPct(arenaId);
  const diffMult = 0.85 + (params.difficultyStars - 1) * 0.15;
  const rawXp =
    params.kills * 1.15 +
    params.elapsedSec * 1.45 +
    params.bossesDefeated * 180 +
    Math.max(0, params.inRunLevel - 1) * 22;
  const baseXpEarned = Math.max(0, Math.round(rawXp * 2.0 * diffMult));
  const xpEarned = Math.max(0, Math.round(baseXpEarned * arenaXpMult));

  const oldLevel = store.level;
  const totalXp = store.totalXp + xpEarned;
  const { level: newLevel } = computeLevelProgress(totalXp);

  const unlockedStarters = FIVE_STARTER_WEAPONS.filter((w) => {
    const req = STARTER_UNLOCK_LEVELS[w];
    return oldLevel < req && newLevel >= req;
  });
  const unlockedArenas = SPAWN_ARENAS.filter(
    (a) => oldLevel < a.unlockLevel && newLevel >= a.unlockLevel
  ).map((a) => a.id);
  const unlockedColors = TESSERACT_COLORS.filter(
    (c) => oldLevel < c.unlockLevel && newLevel >= c.unlockLevel
  ).map((c) => c.id);
  const unlockedMaterials = TESSERACT_MATERIALS.filter(
    (m) => oldLevel < m.unlockLevel && newLevel >= m.unlockLevel
  ).map((m) => m.id);
  const unlockedEnergies = ENERGY_COLORS.filter(
    (e) => oldLevel < e.unlockLevel && newLevel >= e.unlockLevel
  ).map((e) => e.id);
  const unlockedEnchants = ENCHANTMENT_COLORS.filter(
    (e) => oldLevel < e.unlockLevel && newLevel >= e.unlockLevel
  ).map((e) => e.id);
  const unlockedConstellations = (
    Object.keys(CONSTELLATION_UNLOCK_LEVELS) as MeritSkillId[]
  ).filter(
    (id) =>
      oldLevel < CONSTELLATION_UNLOCK_LEVELS[id] && newLevel >= CONSTELLATION_UNLOCK_LEVELS[id]
  );

  const nextStore = saveProgressionStore({
    ...store,
    totalXp,
    level: newLevel,
  });

  return {
    nextStore,
    breakdown: {
      xpEarned,
      baseXpEarned,
      arenaId,
      arenaXpMult,
      arenaXpPct,
      oldLevel,
      newLevel,
      unlockedStarters,
      unlockedArenas,
      unlockedColors,
      unlockedMaterials,
      unlockedEnergies,
      unlockedEnchants,
      unlockedConstellations,
    },
  };
}

export function awardCodexBonusXp(
  store: PlayerProgressionStore,
  xpGain: number
): PlayerProgressionStore {
  const cleanGain = Math.max(0, Math.round(xpGain));
  if (cleanGain <= 0) return store;
  const totalXp = store.totalXp + cleanGain;
  const { level: newLevel } = computeLevelProgress(totalXp);
  return saveProgressionStore({
    ...store,
    totalXp,
    level: newLevel,
  });
}

export interface UnseenUnlockInfo {
  unseenKeys: Set<string>;
  starterKeys: string[];
  arenaKeys: string[];
  hypercubeKeys: string[];
  forgeKeys: string[];
  constellationKeys: string[];
  codexEntityKeys: string[];
  codexAwakenKeys: string[];
  codexSynergyKeys: string[];
  codexTotalKeys: string[];
  allLevelKeys: string[];
  startersCount: number;
  arenasCount: number;
  hypercubeCount: number;
  forgeCount: number;
  constellationsCount: number;
  codexEntitiesCount: number;
  codexArsenalCount: number;
  codexTotalCount: number;
  roadmapCount: number;
}

export function computeUnseenUnlockInfo(
  store: PlayerProgressionStore,
  codex: CodexStore
): UnseenUnlockInfo {
  const seen = new Set(store.seenUnlockIds);
  const unseenKeys = new Set<string>();

  const starterKeys: string[] = [];
  for (const w of FIVE_STARTER_WEAPONS) {
    if (store.level >= STARTER_UNLOCK_LEVELS[w]) {
      const k = getUnlockKey('starter', w);
      if (!seen.has(k)) {
        starterKeys.push(k);
        unseenKeys.add(k);
      }
    }
  }

  const arenaKeys: string[] = [];
  for (const a of SPAWN_ARENAS) {
    if (store.level >= a.unlockLevel) {
      const k = getUnlockKey('arena', a.id);
      if (!seen.has(k)) {
        arenaKeys.push(k);
        unseenKeys.add(k);
      }
    }
  }

  const hypercubeKeys: string[] = [];
  for (const c of TESSERACT_COLORS) {
    if (store.level >= c.unlockLevel) {
      const k = getUnlockKey('color', c.id);
      if (!seen.has(k)) {
        hypercubeKeys.push(k);
        unseenKeys.add(k);
      }
    }
  }
  for (const m of TESSERACT_MATERIALS) {
    if (store.level >= m.unlockLevel) {
      const k = getUnlockKey('material', m.id);
      if (!seen.has(k)) {
        hypercubeKeys.push(k);
        unseenKeys.add(k);
      }
    }
  }
  for (const e of ENERGY_COLORS) {
    if (store.level >= e.unlockLevel) {
      const k = getUnlockKey('energy', e.id);
      if (!seen.has(k)) {
        hypercubeKeys.push(k);
        unseenKeys.add(k);
      }
    }
  }
  for (const ench of ENCHANTMENT_COLORS) {
    if (store.level >= ench.unlockLevel) {
      const k = getUnlockKey('enchant', ench.id);
      if (!seen.has(k)) {
        hypercubeKeys.push(k);
        unseenKeys.add(k);
      }
    }
  }

  const constellationKeys: string[] = [];
  for (const skillId of Object.keys(CONSTELLATION_UNLOCK_LEVELS) as MeritSkillId[]) {
    if (store.level >= CONSTELLATION_UNLOCK_LEVELS[skillId]) {
      const k = getUnlockKey('constellation', skillId);
      if (!seen.has(k)) {
        constellationKeys.push(k);
        unseenKeys.add(k);
      }
    }
  }

  const codexEntityKeys: string[] = [];
  for (const kind of codex.discoveredEnemies) {
    const k = getUnlockKey('codex_enemy', kind);
    if (!seen.has(k)) {
      codexEntityKeys.push(k);
      unseenKeys.add(k);
    }
  }

  const codexAwakenKeys: string[] = [];
  for (const w of codex.awakenedWeapons) {
    const k = getUnlockKey('codex_awaken', w);
    if (!seen.has(k)) {
      codexAwakenKeys.push(k);
      unseenKeys.add(k);
    }
  }

  const codexSynergyKeys: string[] = [];
  for (const s of codex.discoveredSynergies) {
    const k = getUnlockKey('codex_synergy', s);
    if (!seen.has(k)) {
      codexSynergyKeys.push(k);
      unseenKeys.add(k);
    }
  }

  const forgeKeys = [...arenaKeys, ...hypercubeKeys];
  const codexTotalKeys = [...codexEntityKeys, ...codexAwakenKeys, ...codexSynergyKeys];
  const allLevelKeys = [...starterKeys, ...forgeKeys, ...constellationKeys];

  return {
    unseenKeys,
    starterKeys,
    arenaKeys,
    hypercubeKeys,
    forgeKeys,
    constellationKeys,
    codexEntityKeys,
    codexAwakenKeys,
    codexSynergyKeys,
    codexTotalKeys,
    allLevelKeys,
    startersCount: starterKeys.length,
    arenasCount: arenaKeys.length,
    hypercubeCount: hypercubeKeys.length,
    forgeCount: forgeKeys.length,
    constellationsCount: constellationKeys.length,
    codexEntitiesCount: codexEntityKeys.length,
    codexArsenalCount: codexAwakenKeys.length + codexSynergyKeys.length,
    codexTotalCount: codexTotalKeys.length,
    roadmapCount: allLevelKeys.length,
  };
}

export type RoadmapItemKind =
  | 'starter'
  | 'arena'
  | 'color'
  | 'material'
  | 'energy'
  | 'enchant'
  | 'constellation';

export interface RoadmapMilestoneItem {
  unlockKey: string;
  kind: RoadmapItemKind;
  id: string;
  title: string;
  subtitle: string;
  categoryLabel: string;
  unlockLevel: number;
  accentCss?: string;
  swatchGradient?: string;
  isRainbow?: boolean;
}

export interface RoadmapMilestoneTier {
  level: number;
  items: RoadmapMilestoneItem[];
}

const STARTER_DISPLAY_NAMES: Record<WeaponId, string> = {
  lance: 'Vector Lance',
  laser: 'Collimated Ray',
  orbit: 'Orbiting Satellites',
  familiar: 'Sentinel Drone',
  disc: 'Ricochet Saw Disc',
  arc: 'Voltaic Arc',
  quake: 'Shockwave',
  mortar: 'Monolith Drop',
  pylon: 'Tesla Pylon',
  scythe: 'Portable Barrier',
  vortex: 'Singularity',
  whip: 'Fracture Whip',
  trail: 'Voronoi Wake',
  star_boomerang: 'Stellated Shuriken',
  tesseract_mines: 'Hypercube Mines',
  pendulum: 'Foucault Pendulum',
  diapason: 'Fractal Diapason',
  guillotine: 'Orthogonal Guillotine',
  minkowski: 'Minkowski Mirror',
};

const CONSTELLATION_DISPLAY_NAMES: Record<MeritSkillId, string> = {
  vitality: 'Hull Core',
  might: 'Prime Force',
  haste: 'Harmonic Haste',
  velocity: 'Kinetic Shift',
  amplitude: 'Spatial Sweep',
  compression: 'Dense Lattice',
  siphon: 'Astral Siphon',
  pact_swarm: 'Pact of the Swarm',
  pact_ascension: 'Pact of Ascension',
  pact_void: 'Pact of the Abyss',
};

export function getRoadmapMilestones(): RoadmapMilestoneTier[] {
  const byLevel = new Map<number, RoadmapMilestoneItem[]>();
  const pushItem = (item: RoadmapMilestoneItem) => {
    const arr = byLevel.get(item.unlockLevel) ?? [];
    arr.push(item);
    byLevel.set(item.unlockLevel, arr);
  };

  for (const w of FIVE_STARTER_WEAPONS) {
    const lvl = STARTER_UNLOCK_LEVELS[w];
    pushItem({
      unlockKey: getUnlockKey('starter', w),
      kind: 'starter',
      id: w,
      title: STARTER_DISPLAY_NAMES[w],
      subtitle: 'Starter weapon slot',
      categoryLabel: 'Weapon',
      unlockLevel: lvl,
    });
  }

  for (const a of SPAWN_ARENAS) {
    pushItem({
      unlockKey: getUnlockKey('arena', a.id),
      kind: 'arena',
      id: a.id,
      title: a.name,
      subtitle: a.difficultyBadge,
      categoryLabel: 'Arena',
      unlockLevel: a.unlockLevel,
      accentCss: a.accentCss,
    });
  }

  for (const skillId of Object.keys(CONSTELLATION_UNLOCK_LEVELS) as MeritSkillId[]) {
    const lvl = CONSTELLATION_UNLOCK_LEVELS[skillId];
    pushItem({
      unlockKey: getUnlockKey('constellation', skillId),
      kind: 'constellation',
      id: skillId,
      title: CONSTELLATION_DISPLAY_NAMES[skillId],
      subtitle: skillId.startsWith('pact_') ? 'Astral pact star' : 'Core constellation star',
      categoryLabel: 'Constellation',
      unlockLevel: lvl,
      accentCss: skillId.startsWith('pact_') ? '#7C3AED' : '#0284C7',
    });
  }

  for (const c of TESSERACT_COLORS) {
    pushItem({
      unlockKey: getUnlockKey('color', c.id),
      kind: 'color',
      id: c.id,
      title: c.name,
      subtitle: `${c.rarityLabel} skin pigment`,
      categoryLabel: 'Skin',
      unlockLevel: c.unlockLevel,
      accentCss: c.css,
    });
  }

  for (const m of TESSERACT_MATERIALS) {
    pushItem({
      unlockKey: getUnlockKey('material', m.id),
      kind: 'material',
      id: m.id,
      title: m.name,
      subtitle: m.subtitle,
      categoryLabel: 'Material',
      unlockLevel: m.unlockLevel,
      swatchGradient: m.swatchGradient,
    });
  }

  for (const e of ENERGY_COLORS) {
    pushItem({
      unlockKey: getUnlockKey('energy', e.id),
      kind: 'energy',
      id: e.id,
      title: e.name,
      subtitle: 'Refraction energy hue',
      categoryLabel: 'Energy',
      unlockLevel: e.unlockLevel,
      accentCss: e.css,
    });
  }

  for (const ench of ENCHANTMENT_COLORS) {
    pushItem({
      unlockKey: getUnlockKey('enchant', ench.id),
      kind: 'enchant',
      id: ench.id,
      title: ench.name,
      subtitle: `${ench.rarityLabel} enchantment shimmer`,
      categoryLabel: 'Enchant',
      unlockLevel: ench.unlockLevel,
      accentCss: ench.css,
      swatchGradient: ench.swatchGradient,
      isRainbow: ench.isRainbow,
    });
  }

  return Array.from(byLevel.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([level, items]) => ({ level, items }));
}

export function isConstellationSkillUnlocked(
  skillId: MeritSkillId,
  accountLevel: number
): boolean {
  return accountLevel >= CONSTELLATION_UNLOCK_LEVELS[skillId];
}

export function isStarterWeaponUnlocked(weaponId: WeaponId, accountLevel: number): boolean {
  return accountLevel >= STARTER_UNLOCK_LEVELS[weaponId];
}

export function getEnergyColorDef(id: EnergyColorId): EnergyColorDef {
  return ENERGY_COLORS.find((c) => c.id === id) ?? ENERGY_COLORS[0];
}

export function getTesseractColorDef(id: TesseractColorId): TesseractColorDef {
  return TESSERACT_COLORS.find((c) => c.id === id) ?? TESSERACT_COLORS[0];
}

export function getTesseractMaterialDef(id: TesseractMaterialId): TesseractMaterialDef {
  return TESSERACT_MATERIALS.find((m) => m.id === id) ?? TESSERACT_MATERIALS[0];
}

export function getEnchantmentColorDef(id: EnchantmentColorId): EnchantmentColorDef {
  return ENCHANTMENT_COLORS.find((e) => e.id === id) ?? ENCHANTMENT_COLORS[0];
}

export function getSpawnArenaDef(id: SpawnArenaId): SpawnArenaDef {
  return SPAWN_ARENAS.find((a) => a.id === id) ?? SPAWN_ARENAS[0];
}

const INTRO_COMPLETED_STORAGE_KEY = 'magic_geometry_intro_completed_v1';

export function hasCompletedIntro(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return localStorage.getItem(INTRO_COMPLETED_STORAGE_KEY) === 'true';
  } catch {
    return true;
  }
}

export function markIntroCompleted(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(INTRO_COMPLETED_STORAGE_KEY, 'true');
  } catch {
    // Ignore storage quota errors
  }
}

export function clearIntroCompleted(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(INTRO_COMPLETED_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function clearAllAccountDataStorage(): void {
  if (typeof window === 'undefined') return;
  const keys = [
    PROGRESSION_STORAGE_KEY,
    LEGACY_PROGRESSION_STORAGE_KEY_V2,
    LEGACY_PROGRESSION_STORAGE_KEY,
    INTRO_COMPLETED_STORAGE_KEY,
    'hyperplan_monolith_career_v1',
    'hyperplan_monolith_codex_v2',
    'hyperplan_merits_v1',
    'magic_geometry_merits_v1',
    'magic_geometry_weapon_tree_v1',
    'magic_geometry_seen_unlocked_keys_v1',
    'magic_geometry_unseen_unlocks',
    'magic_geometry_screenshake',
    'mg_master_volume',
    'mg_sfx_volume',
    'MAGIC_GEOMETRY_PROGRESSION',
    'MAGIC_GEOMETRY_CAREER',
    'MAGIC_GEOMETRY_CODEX',
    'MAGIC_GEOMETRY_MERITS',
  ];
  for (const k of keys) {
    try {
      localStorage.removeItem(k);
    } catch {
      // Ignore storage errors
    }
  }
}

