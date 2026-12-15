import { getEnchantmentColorDef, getEnergyColorDef } from './progression';
import type {
  AbilityId,
  ArenaModifier,
  BossKind,
  ClayBiome,
  DimensionFloorStyle,
  DimensionProfile,
  DimensionPropStyle,
  DimensionRegime,
  EnchantmentColorId,
  EnemyKind,
  EnemyModifierId,
  EnergyColorId,
  PassiveDefinition,
  PassiveId,
  PlayerFormTier,
  RelicBonusType,
  RunConfig,
  SpawnArenaId,
  SynergyInfo,
  TesseractColorId,
  TesseractMaterialId,
  UltimateVariantDef,
  UltimateVariantId,
  WeaponDefinition,
  WeaponId,
  WeaponVariantDef,
  WeaponVariantId,
} from './types';

export const STARTER_WEAPONS: WeaponId[] = ['lance', 'laser', 'orbit', 'familiar', 'disc'];

export const WEAPON_ORDER: WeaponId[] = [
  'lance',
  'laser',
  'orbit',
  'familiar',
  'disc',
  'arc',
  'quake',
  'mortar',
  'pylon',
  'scythe',
  'vortex',
  'whip',
  'trail',
  'star_boomerang',
  'tesseract_mines',
  'pendulum',
  'diapason',
  'guillotine',
  'minkowski',
];

export const PASSIVE_ORDER: PassiveId[] = [
  'passive_damage',
  'passive_reload',
  'passive_area',
  'passive_hull',
  'passive_crit',
  'passive_vampirism',
  'passive_echo',
  'passive_thorns',
  'passive_reactive_armor',
];

export const WEAPON_DEFS: Record<WeaponId, WeaponDefinition> = {
  lance: {
    id: 'lance',
    category: 'weapon',
    rarity: 'common',
    shortName: 'Lance',
    title: 'Aiguille perforante',
    description: 'Tire des aiguilles droites qui percent plusieurs ennemis en ligne.',
    awakenedDescription: 'Variante Niv. 4 · Ultime Niv. 6.',
    maxRank: 6,
    variantRank: 4,
    variants: [
      {
        id: 'lance_var_velocity',
        weaponId: 'lance',
        name: 'Vecteur Rapide',
        tagline: '+28% vitesse · +2 perforations',
        description: 'Accélère la trajectoire et traverse plus profondément les lignes ennemies.',
        tags: ['+28% vitesse', '+2 perce', 'Ligne droite'],
        ultimateIds: ['lance_hypersonic', 'lance_detonate'],
      },
      {
        id: 'lance_var_volley',
        weaponId: 'lance',
        name: 'Prisme en Éventail',
        tagline: '+1 aiguille · +18% cadence',
        description: 'Élargit votre salve en éventail angulaire pour couvrir les flancs.',
        tags: ['+1 aiguille', '+18% cadence', 'Éventail'],
        ultimateIds: ['lance_fan', 'lance_detonate'],
      },
    ],
    ultimates: [
      {
        id: 'lance_hypersonic',
        weaponId: 'lance',
        name: 'Lance Hypersonique',
        tagline: 'Perforation infinie · Onde de choc au kill',
        description: 'Traverse toute la horde d’un trait et libère une onde à chaque élimination.',
        tags: ['Perce infini', '+60% vitesse', 'Onde au kill'],
      },
      {
        id: 'lance_fan',
        weaponId: 'lance',
        name: 'Harpon Ricochet',
        tagline: 'Salve de 5 lances · 2 ricochets guidés',
        description: 'Tire 5 lances qui rebondissent d’une cible géométrique à l’autre.',
        tags: ['5 lances', '2 ricochets', 'Rebond guidé'],
      },
      {
        id: 'lance_detonate',
        weaponId: 'lance',
        name: 'Lance Implosion',
        tagline: 'Explosion prismatique à chaque impact',
        description: 'Chaque impact déclenche une petite onde explosive sur le groupe touché.',
        tags: ['Onde d’impact', '+30% dégâts', 'Croisement'],
      },
    ],
  },
  laser: {
    id: 'laser',
    category: 'weapon',
    rarity: 'rare',
    shortName: 'Laser',
    title: 'Rayon instantané',
    description: 'Projette un rayon net qui traverse instantanément toute une file ennemie.',
    awakenedDescription: 'Variante Niv. 4 · Ultime Niv. 6.',
    maxRank: 6,
    variantRank: 4,
    variants: [
      {
        id: 'laser_var_sweep',
        weaponId: 'laser',
        name: 'Diffraction Sweep',
        tagline: '+1 extra beam · +15% firing cadence',
        description: 'Splits the optical array wider for rapid crowd-clearing beam coverage.',
        tags: ['+1 beam', '+15% cadence', 'Wide sweep'],
        ultimateIds: ['laser_sweep', 'laser_mirror'],
      },
      {
        id: 'laser_var_focus',
        weaponId: 'laser',
        name: 'High-Energy Focus',
        tagline: '×1.4 beam width · +22% beam damage',
        description: 'Compresses optical flux into heavier, high-penetration prismatic rays.',
        tags: ['+22% damage', '×1.4 width', 'Heavy pierce'],
        ultimateIds: ['laser_focus', 'laser_mirror', 'laser_overbeam'],
      },
    ],
    ultimates: [
      {
        id: 'laser_sweep',
        weaponId: 'laser',
        name: 'Rotating Solar Cross',
        tagline: '4 helical rays sweeping 360°',
        description: 'Four collimated beams rotate continuously around the tesseract.',
        tags: ['360° rotation', 'Continuous sweep', '4 beams'],
      },
      {
        id: 'laser_focus',
        weaponId: 'laser',
        name: 'Focal Convergence',
        tagline: 'Twin anti-colossus mega-beams',
        description: 'Concentrates full output into 2 heavy beams locked onto the largest threats.',
        tags: ['Damage ×2.1', 'Elite priority', 'Wide beam'],
      },
      {
        id: 'laser_mirror',
        weaponId: 'laser',
        name: 'Mirror Lattice',
        tagline: '×2 refraction on every enemy hit',
        description: 'Each target pierced by the primary beam refracts 2 thinner beams (half damage, full range).',
        tags: ['Split per target', '½-width rays', 'Cross-branch'],
      },
      {
        id: 'laser_overbeam',
        weaponId: 'laser',
        name: 'Prismatic Overbeam',
        tagline: '3 heavy piercing beams + shockwave on hit',
        description: 'Unleashes three overcharged beams that detonate prismatic shock rings along every pierced target.',
        tags: ['3 heavy beams', 'Impact rings', '+35% damage'],
      },
    ],
  },
  orbit: {
    id: 'orbit',
    category: 'weapon',
    rarity: 'rare',
    shortName: 'Orbites',
    title: 'Boucliers rotatifs',
    description: 'Des cristaux tournent autour de vous, repoussent la foule et bloquent les tirs.',
    awakenedDescription: 'Variante Niv. 4 · Ultime Niv. 6.',
    maxRank: 6,
    variantRank: 4,
    variants: [
      {
        id: 'orbit_var_bastion',
        weaponId: 'orbit',
        name: 'Bastion Ring',
        tagline: '+1 satellite · Wider shield & heavy knockback',
        description: 'Reinforces the defensive perimeter with an extra polyhedron and heavier impact repulsion.',
        tags: ['+1 satellite', '+25% knockback', 'Shield focus'],
        ultimateIds: ['orbit_fortress', 'orbit_magnet'],
      },
      {
        id: 'orbit_var_slingshot',
        weaponId: 'orbit',
        name: 'Kinetic Slingshot',
        tagline: '+32% rotation speed · +20% contact damage',
        description: 'Accelerates orbital angular velocity to shred approaching waves aggressively.',
        tags: ['+32% speed', '+20% damage', 'Aggressive'],
        ultimateIds: ['orbit_ram', 'orbit_magnet', 'orbit_halo'],
      },
    ],
    ultimates: [
      {
        id: 'orbit_fortress',
        weaponId: 'orbit',
        name: 'Prismatic Fortress',
        tagline: '6 satellites · 2 laser-linked rings',
        description: 'Counter-rotating dual ring of 6 polyhedra joined by slicing laser tethers.',
        tags: ['6 satellites', 'Laser tethers', '2 rings'],
      },
      {
        id: 'orbit_ram',
        weaponId: 'orbit',
        name: 'Kinetic Sling',
        tagline: 'Satellites catapulted into the horde',
        description: '4 polyhedra build angular momentum before launching as guided rams and returning.',
        tags: ['Guided launch', 'Damage ×1.8', 'Kinetic impact'],
      },
      {
        id: 'orbit_magnet',
        weaponId: 'orbit',
        name: 'Pulsing Eclipse',
        tagline: 'Orbital expansion + compression wave',
        description: 'Satellites expand then snap inward, pulling in enemies and dark liquid shards.',
        tags: ['Rhythmic pull', '+65% attractor', 'Cross-branch'],
      },
      {
        id: 'orbit_halo',
        weaponId: 'orbit',
        name: 'Meteor Halo',
        tagline: '5 high-speed incandescent rams + shock bursts',
        description: 'Supercharges orbital velocity and emits an explosive shockwave every 3rd satellite strike.',
        tags: ['5 fast rams', 'Shock bursts', '+35% damage'],
      },
    ],
  },
  familiar: {
    id: 'familiar',
    category: 'weapon',
    rarity: 'epic',
    shortName: 'Drones',
    title: 'Sentinelles autonomes',
    description: 'Des drones orbitaux verrouillent et tirent en continu sur les menaces proches.',
    awakenedDescription: 'Variante Niv. 5 · Ultime Niv. 7.',
    maxRank: 7,
    variantRank: 5,
    variants: [
      {
        id: 'familiar_var_swarm',
        weaponId: 'familiar',
        name: 'Escadrille Légère',
        tagline: '+1 drone · +20% cadence de tir',
        description: 'Ajoute un drone rapide qui arrose la zone en continu.',
        tags: ['+1 drone', '+20% cadence', 'Tir rapide'],
        ultimateIds: ['familiar_swarm', 'familiar_interceptor', 'familiar_artillery'],
      },
      {
        id: 'familiar_var_artillery',
        weaponId: 'familiar',
        name: 'Noyau Explosif',
        tagline: '+28% dégâts · Tirs à onde de zone',
        description: 'Équipe vos drones de tirs lourds qui explosent à l’impact.',
        tags: ['+28% dégâts', 'Explosion', 'Calibre lourd'],
        ultimateIds: ['familiar_artillery', 'familiar_siege', 'familiar_tether'],
      },
      {
        id: 'familiar_var_tether',
        weaponId: 'familiar',
        name: 'Liens Lasers',
        tagline: 'Faisceaux tranchants autour des drones',
        description: 'Relie vos drones par des arcs d’énergie qui découpent les ennemis proches.',
        tags: ['Rayon actif', '+15% portée', 'Défense'],
        ultimateIds: ['familiar_tether', 'familiar_web', 'familiar_interceptor'],
      },
    ],
    ultimates: [
      {
        id: 'familiar_swarm',
        weaponId: 'familiar',
        name: 'Drone Squadron',
        tagline: '6 sentinels · Twin volleys',
        description: 'Six agile sentinels blanketing the battlefield in continuous fire.',
        tags: ['6 sentinels', 'Double volley', 'High cadence'],
      },
      {
        id: 'familiar_interceptor',
        weaponId: 'familiar',
        name: 'Interceptor Wing',
        tagline: '5 piercing needle sentinels · Ultra cadence',
        description: 'Five swift sentinels fire high-velocity piercing darts that carve through ranks.',
        tags: ['5 sentinels', 'Pierce ×3', 'Hyper cadence'],
      },
      {
        id: 'familiar_artillery',
        weaponId: 'familiar',
        name: 'Relay Prisms',
        tagline: '3 explosive turrets · Duplicate your shots',
        description: 'Heavy explosive shells that amplify and chain any lances passing near a relay.',
        tags: ['Shot relay', 'Explosive impact', 'Damage ×1.9'],
      },
      {
        id: 'familiar_siege',
        weaponId: 'familiar',
        name: 'Siege Mortar-Pod',
        tagline: '4 heavy sentinels · Shock dome shells',
        description: 'Four armored pods bombard dense clusters with high-impact explosive blasts.',
        tags: ['4 siege pods', 'Shock domes', 'Damage ×2.1'],
      },
      {
        id: 'familiar_tether',
        weaponId: 'familiar',
        name: 'Symbiotic Tether',
        tagline: 'Continuous player-to-sentinel beams',
        description: 'Links 4 sentinels to the tesseract with slicing energy beams.',
        tags: ['4 laser tethers', 'Continuous cut', 'Mobile defense'],
      },
      {
        id: 'familiar_web',
        weaponId: 'familiar',
        name: 'Prism Web',
        tagline: '5 linked sentinels · Rotating laser pentagram',
        description: 'Connects all five sentinels to one another, weaving a rotating perimeter razor web.',
        tags: ['5-node web', 'Perimeter beams', 'Zone shredder'],
      },
    ],
  },
  disc: {
    id: 'disc',
    category: 'weapon',
    rarity: 'common',
    shortName: 'Chakram',
    title: 'Disque à ricochets',
    description: 'Scie les ennemis en ligne, rebondit sur les piliers et revient vers vous.',
    awakenedDescription: 'Variante Niv. 3 · Ultime Niv. 5.',
    maxRank: 5,
    variantRank: 3,
    variants: [
      {
        id: 'disc_var_orbit',
        weaponId: 'disc',
        name: 'Courbe Retour',
        tagline: '+25% taille · Trajectoire large',
        description: 'Agrandit la lame et élargit son arc de retour pour faucher plus d’ennemis.',
        tags: ['+25% taille', 'Arc large', 'Multi-coups'],
        ultimateIds: ['disc_boomerang', 'disc_spin'],
      },
      {
        id: 'disc_var_shatter',
        weaponId: 'disc',
        name: 'Rebond Fractal',
        tagline: '+2 rebonds · +20% vitesse de disque',
        description: 'Multiplie les ricochets angulaires dans la foule pour saturer le secteur.',
        tags: ['+2 rebonds', '+20% vitesse', 'Ricochets'],
        ultimateIds: ['disc_fractal', 'disc_spin'],
      },
    ],
    ultimates: [
      {
        id: 'disc_boomerang',
        weaponId: 'disc',
        name: 'Scie Boomerang',
        tagline: '2 disques géants en aller-retour',
        description: 'Deux grands chakrams tracent une large parabole et reviennent sur votre axe.',
        tags: ['2 scies géantes', 'Aller-retour', 'Coups continus'],
      },
      {
        id: 'disc_fractal',
        weaponId: 'disc',
        name: 'Disque Fractal',
        tagline: 'Se divise en mini-lames à chaque rebond',
        description: 'Chaque ricochet libère des mini-disques qui traversent la mêlée.',
        tags: ['Division ×2', '8 rebonds', 'Pluie de lames'],
      },
      {
        id: 'disc_spin',
        weaponId: 'disc',
        name: 'Toupie Vortex',
        tagline: 'Se fige sur la foule et découpe en zone',
        description: 'Reste en rotation rapide sur le plus gros paquet ennemi pour le broyer.',
        tags: ['Zone fixe', 'DPS continu', 'Croisement'],
      },
    ],
  },
  arc: {
    id: 'arc',
    category: 'weapon',
    rarity: 'rare',
    shortName: 'Arc',
    title: 'Éclairs en chaîne',
    description: 'Foudre instantanée qui saute d’un ennemi à l’autre et les étourdit.',
    awakenedDescription: 'Variante Niv. 4 · Ultime Niv. 6.',
    maxRank: 6,
    variantRank: 4,
    variants: [
      {
        id: 'arc_var_chain',
        weaponId: 'arc',
        name: 'Haute Tension',
        tagline: '+2 sauts d’éclair · +15% portée',
        description: 'Allonge les arcs pour que chaque décharge traverse toute une vague.',
        tags: ['+2 sauts', '+15% portée', 'Chaîne'],
        ultimateIds: ['arc_storm', 'arc_overdrive', 'arc_skybolt'],
      },
      {
        id: 'arc_var_polar',
        weaponId: 'arc',
        name: 'Champ Aimanté',
        tagline: '+18% dégâts · Regroupe les cibles',
        description: 'Attire les ennemis électrocutés les uns vers les autres pour les écraser.',
        tags: ['+18% dégâts', 'Attraction', 'Pack'],
        ultimateIds: ['arc_skybolt', 'arc_dipole', 'arc_cage'],
      },
      {
        id: 'arc_var_web',
        weaponId: 'arc',
        name: 'Toile Statique',
        tagline: 'Laisse des fils électriques ralentissants',
        description: 'Tend de courts fils électriques au sol qui freinent ceux qui vous poursuivent.',
        tags: ['Fil électrique', '-25% vitesse', 'Contrôle'],
        ultimateIds: ['arc_cage', 'arc_lattice', 'arc_overdrive'],
      },
    ],
    ultimates: [
      {
        id: 'arc_storm',
        weaponId: 'arc',
        name: 'Resonant Storm',
        tagline: '12 jumps + extended stun',
        description: 'Twin lightning arcs chaining up to 12 enemies with escalating damage per jump.',
        tags: ['12 jumps', '0.9s stun', 'Escalating DMG'],
      },
      {
        id: 'arc_overdrive',
        weaponId: 'arc',
        name: 'Arc Overdrive',
        tagline: 'Triple lightning volley · +45% cadence',
        description: 'Unleashes rapid triple-chain volleys that crackle with critical overload sparks.',
        tags: ['3 volleys', '+45% cadence', 'Overload crit'],
      },
      {
        id: 'arc_skybolt',
        weaponId: 'arc',
        name: 'Magnetic Polarity',
        tagline: 'Slams charged enemies together',
        description: 'Violently pulls shocked enemies into one another in a lightning detonation.',
        tags: ['Magnetic crash', 'Arc detonation', 'Clustering'],
      },
      {
        id: 'arc_dipole',
        weaponId: 'arc',
        name: 'Dipole Crush',
        tagline: 'Violent magnetic collapse + twin shock dome',
        description: 'Implodes polarized clusters into a single point and triggers an electric compression wave.',
        tags: ['Heavy implosion', 'Shock dome', 'Damage ×1.6'],
      },
      {
        id: 'arc_cage',
        weaponId: 'arc',
        name: 'Tesla Cage',
        tagline: 'Persistent electric filaments',
        description: 'Leaves taut electric arcs suspended between enemies, electrocuting passersby.',
        tags: ['Persistent arcs', 'Continuous DPS', 'Slows'],
      },
      {
        id: 'arc_lattice',
        weaponId: 'arc',
        name: 'Lattice Grid',
        tagline: 'Closed triangular Tesla polygon + pulsing shocks',
        description: 'Weaves a multi-wire electrified lattice that holds and pulses damage across the sector.',
        tags: ['Polygon cage', '4.5s duration', 'Pulse shock'],
      },
    ],
  },
  quake: {
    id: 'quake',
    category: 'weapon',
    rarity: 'common',
    shortName: 'Onde',
    title: 'Choc circulaire',
    description: 'Repousse les ennemis autour de vous et brise leur armure (+20% dégâts subis).',
    awakenedDescription: 'Variante Niv. 4 · Ultime Niv. 5.',
    maxRank: 5,
    variantRank: 4,
    variants: [
      {
        id: 'quake_var_compress',
        weaponId: 'quake',
        name: 'Noyau Sismique',
        tagline: '+15% rayon · Fissure plus forte',
        description: 'Élargit le cercle de choc et fragilise davantage l’armure des cibles.',
        tags: ['+15% rayon', 'Fissure armure', 'Choc lourd'],
        ultimateIds: ['quake_triple', 'quake_collapse', 'quake_echo'],
      },
      {
        id: 'quake_var_mantle',
        weaponId: 'quake',
        name: 'Onde Résonante',
        tagline: '-12% recharge · Double réplique',
        description: 'Enchaîne les pulsations plus vite avec une réplique concentrique.',
        tags: ['-12% recharge', 'Réplique', 'Contrôle'],
        ultimateIds: ['quake_echo', 'quake_gravity', 'quake_triple'],
      },
    ],
    ultimates: [
      {
        id: 'quake_triple',
        weaponId: 'quake',
        name: 'Seismic Implosion',
        tagline: 'Pull-in followed by twin 3D shock domes',
        description: 'Briefly draws the horde into a critical ring before blasting them outward.',
        tags: ['Pull then push', 'Twin 3D domes', 'Massive shock'],
      },
      {
        id: 'quake_collapse',
        weaponId: 'quake',
        name: 'Tectonic Collapse',
        tagline: 'Violent inward slam + 0.8s stun & +45% boss DMG',
        description: 'Crushes all targets inward with a brief stun and amplified damage against colossi.',
        tags: ['0.8s stun', '+45% boss DMG', 'Heavy crush'],
      },
      {
        id: 'quake_echo',
        weaponId: 'quake',
        name: 'Reverberating Pulse',
        tagline: 'Aftershocks on elites & heavy units',
        description: 'Every colossus or elite struck emits a secondary seismic aftershock.',
        tags: ['Chain aftershocks', 'Bonus damage', 'Armor fracture'],
      },
      {
        id: 'quake_gravity',
        weaponId: 'quake',
        name: 'Gravitational Pulse',
        tagline: 'Massive -55% slow field',
        description: 'Crushes survivor movement speed across an expanded radius for 2.8 seconds.',
        tags: ['-55% slow', 'Giant radius', 'Total control'],
      },
    ],
  },
  mortar: {
    id: 'mortar',
    category: 'weapon',
    rarity: 'epic',
    shortName: 'Monolithe',
    title: 'Chute de dalles',
    description: 'Fait tomber des blocs lourds du ciel pour écraser les groupes compacts.',
    awakenedDescription: 'Variante Niv. 5 · Ultime Niv. 7.',
    maxRank: 7,
    variantRank: 5,
    variants: [
      {
        id: 'mortar_var_quarry',
        weaponId: 'mortar',
        name: 'Pluie de Monolithes',
        tagline: '+1 monolithe · -12% recharge · -15% taille',
        description: 'Fait tomber un monolithe plus compact supplémentaire à chaque salve.',
        tags: ['+1 monolithe', '-12% recharge', '-15% taille'],
        ultimateIds: ['mortar_rain', 'mortar_barrage', 'mortar_citadel'],
      },
      {
        id: 'mortar_var_colossus',
        weaponId: 'mortar',
        name: 'Dalle Colossale',
        tagline: '+28% zone · +25% dégâts d’impact',
        description: 'Alourdit chaque bloc pour écraser une zone bien plus large.',
        tags: ['+28% zone', '+25% dégâts', 'Impact lourd'],
        ultimateIds: ['mortar_titan', 'mortar_barricade', 'mortar_citadel'],
      },
    ],
    ultimates: [
      {
        id: 'mortar_rain',
        weaponId: 'mortar',
        name: 'Seismic Domino',
        tagline: '4–5 cascading monoliths · -24% size',
        description: 'Each crashing compact monolith triggers a cascading drop toward the next cluster.',
        tags: ['4–5 chain', '-24% size', 'Domino wave'],
      },
      {
        id: 'mortar_barrage',
        weaponId: 'mortar',
        name: 'Orbital Barrage',
        tagline: '5 compact monoliths + craters · -28% size',
        description: 'Blankets enemy packs in five smaller falling monoliths leaving burning craters.',
        tags: ['5 drops', '-28% size', 'Burn craters'],
      },
      {
        id: 'mortar_titan',
        weaponId: 'mortar',
        name: 'Titan Meteor',
        tagline: '1 colossal devastating monolith',
        description: 'Drops a gigantic critical-impact monolith leaving a vast persistent 4s crater.',
        tags: ['Damage ×2.4', 'Giant radius', '4s crater'],
      },
      {
        id: 'mortar_barricade',
        weaponId: 'mortar',
        name: 'Resonant Monoliths',
        tagline: '2–3 monolith walls · 4s obstacles',
        description: 'Planted monoliths obstruct the horde and pulse a shockwave whenever struck.',
        tags: ['4s obstacles', 'Impact pulse', 'Active defense'],
      },
      {
        id: 'mortar_citadel',
        weaponId: 'mortar',
        name: 'Fractured Bastion',
        tagline: '4–5 vertical wall monoliths · 7.5s fortress',
        description: 'Drops an aligned wall of monoliths straight down into fractured ground, blocking enemies and enemy projectiles.',
        tags: ['Wall line', 'Blocks orbs', '7.5s bastion'],
      },
    ],
  },
  pylon: {
    id: 'pylon',
    category: 'weapon',
    rarity: 'epic',
    shortName: 'Pylône',
    title: 'Tourelle d’arcs',
    description: 'Pose une tourelle qui foudroie les cibles et dévie les vagues autour d’elle.',
    awakenedDescription: 'Variante Niv. 5 · Ultime Niv. 7.',
    maxRank: 7,
    variantRank: 5,
    variants: [
      {
        id: 'pylon_var_gravity',
        weaponId: 'pylon',
        name: 'Gravity Anchor',
        tagline: '+20% field radius · Inward gravitational pull',
        description: 'Turns each pylon into a localized gravity well holding threats inside its arc zone.',
        tags: ['+20% radius', 'Gravity pull', 'Zone control'],
        ultimateIds: ['pylon_blackhole', 'pylon_overclock'],
      },
      {
        id: 'pylon_var_network',
        weaponId: 'pylon',
        name: 'Network Spire',
        tagline: '+1 active pylon · Faster arc discharges',
        description: 'Allows simultaneous pylons to fire faster geodesic arcs across a broader perimeter.',
        tags: ['+1 pylon', '+25% arc rate', 'Grid network'],
        ultimateIds: ['pylon_wall', 'pylon_overclock', 'pylon_spire'],
      },
    ],
    ultimates: [
      {
        id: 'pylon_blackhole',
        weaponId: 'pylon',
        name: 'Geometric Black Hole',
        tagline: 'Strong vortex + final implosion',
        description: 'Pulls enemies tightly to its center before detonating at the end of its cycle.',
        tags: ['Pull ×2.2', 'Final implosion', 'Extended radius'],
      },
      {
        id: 'pylon_overclock',
        weaponId: 'pylon',
        name: 'Overclock Relay',
        tagline: '+45% cadence · Drains all dark liquid',
        description: 'Standing near the pylon boosts fire rate, heals you, and vacuums sector XP.',
        tags: ['+45% cadence', 'XP vortex', 'Cross-branch'],
      },
      {
        id: 'pylon_wall',
        weaponId: 'pylon',
        name: 'Prismatic Matrix',
        tagline: 'Laser barriers between pylons',
        description: 'Connects your active pylons with slicing energy walls.',
        tags: ['2 active pylons', 'Laser walls', 'Zone trap'],
      },
      {
        id: 'pylon_spire',
        weaponId: 'pylon',
        name: 'Resonance Spire',
        tagline: 'Twin storm spires · 4-target chain arcs',
        description: 'Deploys twin high-frequency spires firing cascading 4-jump arcs across the arena.',
        tags: ['Twin spires', '4-jump arcs', '+35% range'],
      },
    ],
  },
  scythe: {
    id: 'scythe',
    category: 'weapon',
    rarity: 'rare',
    shortName: 'Égide',
    title: 'Barrière balayante',
    description: 'Lance automatiquement un arc de cristal vers le groupe le plus proche pour le repousser.',
    awakenedDescription: 'Variante Niv. 4 · Ultime Niv. 6.',
    maxRank: 6,
    variantRank: 4,
    variants: [
      {
        id: 'scythe_var_bulwark',
        weaponId: 'scythe',
        name: 'Rempart Large',
        tagline: '+25% largeur d’arc · Recul massif',
        description: 'Élargit la vague de cristal pour repousser tout un flanc d’un coup.',
        tags: ['+25% largeur', 'Recul fort', 'Bouclier'],
        ultimateIds: ['scythe_whirl', 'scythe_phantom', 'scythe_shatter'],
      },
      {
        id: 'scythe_var_crest',
        weaponId: 'scythe',
        name: 'Arête Tranchante',
        tagline: '+24% dégâts · Brise l’armure',
        description: 'Affûte l’arc pour entailler lourdement les cibles et fissurer leur armure.',
        tags: ['+24% dégâts', 'Brise-armure', 'Tranchant'],
        ultimateIds: ['scythe_execute', 'scythe_shatter', 'scythe_phantom'],
      },
    ],
    ultimates: [
      {
        id: 'scythe_whirl',
        weaponId: 'scythe',
        name: 'Barrier Orbit',
        tagline: '3 90° barriers orbiting at 120°',
        description: 'Three 90° crystalline barriers orbit cleanly around the tesseract, repelling the horde.',
        tags: ['3× 90° barriers', '360° orbit', 'Continuous push'],
      },
      {
        id: 'scythe_phantom',
        weaponId: 'scythe',
        name: 'Boomerang Barriers',
        tagline: '3 giant round-trip arcs',
        description: 'Launches 3 crystalline barriers that brake at range then sweep back through the horde.',
        tags: ['3 giant arcs', 'Round-trip', 'Full pierce'],
      },
      {
        id: 'scythe_execute',
        weaponId: 'scythe',
        name: 'Execution Wall',
        tagline: 'Chain-executes below 30% HP',
        description: 'Any non-boss enemy weakened below 30% HP shatters into a shockwave.',
        tags: ['Execute <30% HP', 'Chain shockwave', '+35% damage'],
      },
      {
        id: 'scythe_shatter',
        weaponId: 'scythe',
        name: 'Shatter Aegis',
        tagline: 'Bursts into 6 piercing crystal needles on kill/apex',
        description: 'Each sweeping barrier fractures into a lethal fan of razor shards tearing through survivors.',
        tags: ['6-shard burst', '+40% damage', 'Crowd shatter'],
      },
    ],
  },
  vortex: {
    id: 'vortex',
    category: 'weapon',
    rarity: 'epic',
    shortName: 'Vortex',
    title: 'Trou noir implosif',
    description: 'Aspire les ennemis au centre pendant 4.5 s avant d’imploser violemment.',
    awakenedDescription: 'Variante Niv. 6 · Ultime Niv. 8.',
    maxRank: 8,
    variantRank: 6,
    variants: [
      {
        id: 'vortex_var_horizon',
        weaponId: 'vortex',
        name: 'Event Horizon',
        tagline: '+22% pull radius · +1.2 s rift duration',
        description: 'Expands gravitational capture across a wider sector to trap entire waves.',
        tags: ['+22% radius', '+1.2s duration', 'Deep well'],
        ultimateIds: ['vortex_binary', 'vortex_supernova'],
      },
      {
        id: 'vortex_var_fold',
        weaponId: 'vortex',
        name: 'Spatial Fold',
        tagline: '-18% cooldown · +25% implosion damage',
        description: 'Compresses spacetime recovery so singularities erupt faster and hit harder.',
        tags: ['-18% cooldown', '+25% blast DMG', 'High tempo'],
        ultimateIds: ['vortex_wormhole', 'vortex_supernova', 'vortex_hawking'],
      },
    ],
    ultimates: [
      {
        id: 'vortex_binary',
        weaponId: 'vortex',
        name: 'Binary Singularities',
        tagline: 'Twin black holes + tidal shear beam',
        description: 'Two singularity spheres orbit each other, linked by a destructive tidal beam.',
        tags: ['2 black holes', 'Tidal beam', 'Double pull'],
      },
      {
        id: 'vortex_supernova',
        weaponId: 'vortex',
        name: 'Voracious Supernova',
        tagline: 'Devours shots & kills, then erupts in 3D',
        description: 'Absorbs hostile projectiles and fallen enemies to grow before a massive supernova.',
        tags: ['Absorbs shots', '3D supernova', 'Cross-branch'],
      },
      {
        id: 'vortex_wormhole',
        weaponId: 'vortex',
        name: 'Wormhole Catapult',
        tagline: 'Teleports and hurls enemies as missiles',
        description: 'One portal draws enemies in and violently launches them out a second portal into the horde.',
        tags: ['2 linked portals', 'Enemy catapult', 'Impact damage'],
      },
      {
        id: 'vortex_hawking',
        weaponId: 'vortex',
        name: 'Hawking Nova',
        tagline: 'Pulses slicing shock rings every 0.7 s + double blast',
        description: 'Radiates periodic high-energy gravitational waves while active before a colossal final implosion.',
        tags: ['0.7s pulse rings', '×1.8 blast radius', 'Relentless AoE'],
      },
    ],
  },
  whip: {
    id: 'whip',
    category: 'weapon',
    rarity: 'common',
    shortName: 'Fouet',
    title: 'Lame tendue tranchante',
    description: 'Claque automatiquement sur les groupes proches d’un trait tendu qui entaille le sol.',
    awakenedDescription: 'Variante Niv. 4 · Ultime Niv. 6.',
    maxRank: 6,
    variantRank: 4,
    variants: [
      {
        id: 'whip_var_crimson',
        weaponId: 'whip',
        name: 'Corde Sanguine',
        tagline: '+26% dégâts · +18% largeur du fouet',
        description: 'Épaissit le ruban d’énergie pour trancher net les paquets serrés.',
        tags: ['+26% dégâts', '+18% largeur', 'Impact lourd'],
        ultimateIds: ['whip_blood', 'whip_fracture'],
      },
      {
        id: 'whip_var_cyclone',
        weaponId: 'whip',
        name: 'Rafale Croisée',
        tagline: '+24% cadence · +15% portée',
        description: 'Accélère les claquements pour balayer les axes autour du Tesseract.',
        tags: ['+24% cadence', '+15% portée', 'Rapide'],
        ultimateIds: ['whip_tempest', 'whip_fracture'],
      },
    ],
    ultimates: [
      {
        id: 'whip_blood',
        weaponId: 'whip',
        name: 'Fouet Écarlate',
        tagline: 'Double claquement géant · Vol de vie',
        description: 'Claque devant et derrière en même temps avec critiques boostés et soin sur la foule.',
        tags: ['Avant + Arrière', '+2 PV foule', 'Crit ×1.45'],
      },
      {
        id: 'whip_tempest',
        weaponId: 'whip',
        name: 'Fouet Tempête',
        tagline: '4 directions alternées + / × très rapides',
        description: 'Enchaîne des claquements en croix sur les 4 quadrants à haute cadence.',
        tags: ['4 axes', 'Cadence ×1.6', 'Balayage 360°'],
      },
      {
        id: 'whip_fracture',
        weaponId: 'whip',
        name: 'Fouet Faille',
        tagline: 'Sillon brûlant 2× large + vague de lumière',
        description: 'Allonge encore le fouet et grave une faille lumineuse au sol qui explose.',
        tags: ['+65% portée', 'Faille 2×', 'Croisement'],
      },
    ],
  },
  trail: {
    id: 'trail',
    category: 'weapon',
    rarity: 'common',
    shortName: 'Sillage',
    title: 'Fissures lumineuses',
    description: 'Ouvre derrière vous des fissures brûlantes vibrantes de chaleur qui freinent les poursuivants.',
    awakenedDescription: 'Variante Niv. 3 · Ultime Niv. 5.',
    maxRank: 5,
    variantRank: 3,
    variants: [
      {
        id: 'trail_var_scorch',
        weaponId: 'trail',
        name: 'Pavage Ardent',
        tagline: '+30% largeur · +1.2 s de durée',
        description: 'Élargit vos dalles géométriques pour bloquer et brûler toute une vague.',
        tags: ['+30% largeur', '+1.2s durée', 'Brûlure'],
        ultimateIds: ['trail_inferno', 'trail_detonate'],
      },
      {
        id: 'trail_var_ribbon',
        weaponId: 'trail',
        name: 'Double Tracé',
        tagline: '+20% cadence · +22% dégâts au sol',
        description: 'Pose des dalles plus denses et plus chaudes dès que vous esquivez.',
        tags: ['+20% cadence', '+22% dégâts', 'Mobilité'],
        ultimateIds: ['trail_mirror', 'trail_detonate'],
      },
    ],
    ultimates: [
      {
        id: 'trail_inferno',
        weaponId: 'trail',
        name: 'Sillage Solaire',
        tagline: 'Dalles géantes brûlantes (-45% vitesse)',
        description: 'Trace une large route incandescente (5 s) qui freine et consume la nuée.',
        tags: ['+55% largeur', '5s durée', '-45% vitesse'],
      },
      {
        id: 'trail_detonate',
        weaponId: 'trail',
        name: 'Sillage Explosif',
        tagline: 'Explosions en chaîne à l’extinction',
        description: 'Chaque dalle explose en onde de choc et éclats 3D quand elle s’efface.',
        tags: ['Onde explosive', 'Éclats 3D', 'Croisement'],
      },
      {
        id: 'trail_mirror',
        weaponId: 'trail',
        name: 'Double Sillage',
        tagline: 'Deux rubans parallèles sur vos flancs',
        description: 'Déploie deux bandes d’énergie en parallèle pour couper l’arène en deux.',
        tags: ['Double bande', 'Contrôle zone', 'Cadence +'],
      },
    ],
  },
  star_boomerang: {
    id: 'star_boomerang',
    category: 'weapon',
    rarity: 'common',
    shortName: 'Shuriken',
    title: 'Étoile boomerang',
    description: 'Lance une étoile rotative qui traverse les rangs puis revient en courbe.',
    awakenedDescription: 'Variante Niv. 4 · Ultime Niv. 6.',
    maxRank: 6,
    variantRank: 4,
    variants: [
      {
        id: 'boomerang_var_split',
        weaponId: 'star_boomerang',
        name: 'Étoile Multiple',
        tagline: '+1 shuriken · +18% vitesse de retour',
        description: 'Lance une étoile supplémentaire pour quadriller un angle plus large.',
        tags: ['+1 étoile', 'Retour rapide', 'Zone large'],
        ultimateIds: ['boomerang_prism', 'boomerang_orbit'],
      },
      {
        id: 'boomerang_var_nova',
        weaponId: 'star_boomerang',
        name: 'Astre Lourd',
        tagline: '+28% taille · +25% dégâts au retour',
        description: 'Agrandit l’étoile pour broyer les ennemis lourds sur le chemin du retour.',
        tags: ['+28% taille', '+25% dégâts', 'Recul fort'],
        ultimateIds: ['boomerang_stellar', 'boomerang_orbit'],
      },
    ],
    ultimates: [
      {
        id: 'boomerang_prism',
        weaponId: 'star_boomerang',
        name: 'Prisme Stellaire',
        tagline: 'Se divise en 3 étoiles au retour',
        description: 'Au point le plus loin, l’étoile se scinde en 3 lames qui balayent tout le plan.',
        tags: ['3 étoiles retour', 'Large couverture', 'Perce'],
      },
      {
        id: 'boomerang_orbit',
        weaponId: 'star_boomerang',
        name: 'Danse Orbitale',
        tagline: 'Tourne 3 fois autour de la foule avant de revenir',
        description: 'Exécute 3 rotations rapides sur les groupes denses avant de revenir au Tesseract.',
        tags: ['Orbite 360°', 'Multi-coups', 'Croisement'],
      },
      {
        id: 'boomerang_stellar',
        weaponId: 'star_boomerang',
        name: 'Super-Étoile',
        tagline: 'Étoile géante (+85% taille · +70% dégâts)',
        description: 'Un astre massif au cœur d’énergie pure qui repousse et pulvérise tout.',
        tags: ['+85% taille', '+70% dégâts', 'Choc lourd'],
      },
    ],
  },
  tesseract_mines: {
    id: 'tesseract_mines',
    category: 'weapon',
    rarity: 'rare',
    shortName: 'Mines',
    title: 'Cubes explosifs',
    description: 'Pose des mini-cubes au sol qui s’arment vite et soufflent les groupes.',
    awakenedDescription: 'Variante Niv. 4 · Ultime Niv. 5.',
    maxRank: 5,
    variantRank: 4,
    variants: [
      {
        id: 'mine_var_saturation',
        weaponId: 'tesseract_mines',
        name: 'Champ Dense',
        tagline: '+1 mine par pose · Armement 0.25 s',
        description: 'Sème plus de cubes qui deviennent actifs presque instantanément.',
        tags: ['+1 mine', 'Arme 0.25s', 'Densité'],
        ultimateIds: ['mine_cluster', 'mine_relay', 'mine_supernova'],
      },
      {
        id: 'mine_var_singularity',
        weaponId: 'tesseract_mines',
        name: 'Charge Gravitaire',
        tagline: '+20% rayon · Aspire avant d’exploser',
        description: 'Attire brièvement les ennemis proches juste avant la détonation.',
        tags: ['+20% rayon', 'Aspiration', 'Noyau lourd'],
        ultimateIds: ['mine_stasis', 'mine_supernova', 'mine_relay'],
      },
    ],
    ultimates: [
      {
        id: 'mine_cluster',
        weaponId: 'tesseract_mines',
        name: 'Cluster Mines',
        tagline: 'Deploys 4 sub-mines in triangular spread',
        description: 'Each drop scatters 4 geometric sub-mines forming an impassable ambush grid.',
        tags: ['4 mines per drop', 'Grid coverage', 'Anti-horde'],
      },
      {
        id: 'mine_relay',
        weaponId: 'tesseract_mines',
        name: 'Minefield Relay',
        tagline: 'Detonations arc lightning to chain nearby mines',
        description: 'Exploding mines send high-voltage arcs to neighboring mines and foes, amplifying every chain blast.',
        tags: ['Arc chain', '+35% chain DMG', 'Mine synergy'],
      },
      {
        id: 'mine_stasis',
        weaponId: 'tesseract_mines',
        name: 'Stasis Mines',
        tagline: 'Extended temporal freeze (3 s) on survivors',
        description: 'The blast locks surviving enemies in complete temporal stasis for 3 seconds.',
        tags: ['3s stasis', 'Crowd control', 'Safe zone'],
      },
      {
        id: 'mine_supernova',
        weaponId: 'tesseract_mines',
        name: 'Supernova Mines',
        tagline: '×2.2 radius and concentric shockwaves',
        description: 'Every detonation triggers a giant double shockwave that pulverizes compact waves.',
        tags: ['×2.2 radius', 'Twin 3D wave', 'Damage ×1.8'],
      },
    ],
  },
  pendulum: {
    id: 'pendulum',
    category: 'weapon',
    rarity: 'epic',
    shortName: 'Pendule',
    title: 'Losange & brèche spatiale',
    description: 'Balaye la carte et raye le sol d’une brèche qui se referme ; l’Ultime rend la brèche mortelle.',
    awakenedDescription: 'Variante Niv. 5 · Ultime Niv. 7.',
    maxRank: 7,
    variantRank: 5,
    variants: [
      {
        id: 'pendulum_var_joint',
        weaponId: 'pendulum',
        name: 'Chaîne Articulée',
        tagline: '+22% vitesse de balancier · Portée +15%',
        description: 'Accélère le balancement et étire l’arc de la pierre sur un couloir plus long.',
        tags: ['+22% vitesse', '+15% portée', 'Arc rapide'],
        ultimateIds: ['pendulum_chaos', 'pendulum_whip', 'pendulum_hammer'],
      },
      {
        id: 'pendulum_var_plummet',
        weaponId: 'pendulum',
        name: 'Masse de Basalte',
        tagline: '+28% dégâts · Recul massif',
        description: 'Alourdit le losange de pierre pour broyer les vagues et les projeter loin.',
        tags: ['+28% dégâts', 'Recul massif', 'Impact lourd'],
        ultimateIds: ['pendulum_hammer', 'pendulum_quake', 'pendulum_clock'],
      },
      {
        id: 'pendulum_var_triad',
        weaponId: 'pendulum',
        name: 'Triple Balancier',
        tagline: '+1 pendule · Rotation plus rapide',
        description: 'Ajoute un second balancier synchronisé pour couvrir plusieurs angles.',
        tags: ['+1 pendule', 'Rotation +', 'Couverture'],
        ultimateIds: ['pendulum_clock', 'pendulum_chrono', 'pendulum_chaos'],
      },
    ],
    ultimates: [
      {
        id: 'pendulum_chaos',
        weaponId: 'pendulum',
        name: 'Chaotic Double Pendulum',
        tagline: 'Articulated twin counterweight · Chaotic arcs',
        description: 'Links a high-velocity secondary polyhedron that whips in unpredictable loops for massive damage.',
        tags: ['Articulated bob', 'Damage ×1.65', 'Chaotic sweep'],
      },
      {
        id: 'pendulum_whip',
        weaponId: 'pendulum',
        name: 'Whip Counterweight',
        tagline: 'Hyper-velocity double bob + slicing shock bursts',
        description: 'Accelerates the articulated sub-bob to supersonic speeds, shedding razor shockwaves at peak swing.',
        tags: ['Supersonic bob', 'Peak bursts', '+40% velocity'],
      },
      {
        id: 'pendulum_hammer',
        weaponId: 'pendulum',
        name: 'Gravitational Hammer',
        tagline: 'Seismic dome slam at every apex',
        description: 'At each swing apex, the counterweight slams the ground with a 3D shockwave and armor fracture.',
        tags: ['Apex shockwave', 'Armor fracture', 'Heavy knockback'],
      },
      {
        id: 'pendulum_quake',
        weaponId: 'pendulum',
        name: 'Quake Pendulum',
        tagline: 'Titanic mass · Continuous seismic rings along arc',
        description: 'Oversized counterweight emits rolling tremor rings along its sweep and stuns crushed targets.',
        tags: ['Titanic bob', 'Rolling quakes', '0.6s stun'],
      },
      {
        id: 'pendulum_clock',
        weaponId: 'pendulum',
        name: 'Solar Clock',
        tagline: '3 synchronized pendulums at 120°',
        description: 'Three counterweights sweep in harmonic triad, blanketing every quadrant around your tesseract.',
        tags: ['3 pendulums', '360° coverage', 'Fast precession'],
      },
      {
        id: 'pendulum_chrono',
        weaponId: 'pendulum',
        name: 'Chrono Sweep',
        tagline: '3 pendulums · -45% temporal slow field on contact',
        description: 'Three synchronized arms bend local time, chilling every enemy brushed by their rosette arcs.',
        tags: ['3 pendulums', '-45% slow', 'Temporal lock'],
      },
    ],
  },
  diapason: {
    id: 'diapason',
    category: 'weapon',
    rarity: 'epic',
    shortName: 'Diapason',
    title: 'Anneaux contagieux',
    description: 'Pose des ondes sonores qui explosent à la mort et sautent sur les voisins.',
    awakenedDescription: 'Variante Niv. 6 · Ultime Niv. 8.',
    maxRank: 8,
    variantRank: 6,
    variants: [
      {
        id: 'diapason_var_overtone',
        weaponId: 'diapason',
        name: 'Overtone Cascade',
        tagline: '+1 contagion jump · +20% pulse radius',
        description: 'Amplifies sympathetic vibrations so chain ruptures leap further through dense packs.',
        tags: ['+1 jump', '+20% radius', 'Chain surge'],
        ultimateIds: ['diapason_crescendo', 'diapason_chord'],
      },
      {
        id: 'diapason_var_null',
        weaponId: 'diapason',
        name: 'Null Cadence',
        tagline: 'Pulses slow -30% · +1 initial target marked',
        description: 'Dampens enemy momentum with every harmonic tick while locking more hosts at once.',
        tags: ['-30% slow', '+1 target', 'Dampening'],
        ultimateIds: ['diapason_silence', 'diapason_chord', 'diapason_requiem'],
      },
    ],
    ultimates: [
      {
        id: 'diapason_crescendo',
        weaponId: 'diapason',
        name: 'Harmonic Crescendo',
        tagline: '+22% damage per propagation jump (×5)',
        description: 'Every leap intensifies harmonic output and expands the rupture wave across dense swarms.',
        tags: ['+22% per jump', 'Up to 5 stacks', 'Expanded rupture'],
      },
      {
        id: 'diapason_chord',
        weaponId: 'diapason',
        name: 'Major Chord',
        tagline: '3 simultaneous marks + slicing harmonic triad',
        description: 'Marks 3 enemies and stretches vibrating energy strings between them that slice anything crossing.',
        tags: ['3 targets', 'Energy triangle', 'Cross-branch'],
      },
      {
        id: 'diapason_silence',
        weaponId: 'diapason',
        name: 'Absolute Silence',
        tagline: '0.75 s stun & refresh on every rupture',
        description: 'When a resonant host shatters, nearby survivors are stunned and neighboring marks refresh.',
        tags: ['0.75 s stun', 'Mark refresh', 'Crowd lockdown'],
      },
      {
        id: 'diapason_requiem',
        weaponId: 'diapason',
        name: 'Requiem Pulse',
        tagline: 'Armor fracture on ticks + massive 3D silence dome',
        description: 'Resonant ticks continuously shatter enemy armor before detonating in a colossal stunning wave.',
        tags: ['Armor fracture', 'Giant dome', '0.9s stun'],
      },
    ],
  },
  guillotine: {
    id: 'guillotine',
    category: 'weapon',
    rarity: 'rare',
    shortName: 'Guillotine',
    title: 'Obsidian execution arch',
    description: 'Slams a heavy obsidian blade straight through dense clusters.',
    awakenedDescription: 'Variant at Lv. 5, Ultimate at Lv. 6.',
    maxRank: 6,
    variantRank: 5,
    variants: [
      {
        id: 'guillotine_var_frame',
        weaponId: 'guillotine',
        name: 'Cadre Large',
        tagline: '+22% zone · Coupe 18% plus rapide',
        description: 'Agrandit l’arche de coupe et accélère la chute de la lame.',
        tags: ['+22% zone', '18% plus vite', 'Large coupe'],
        ultimateIds: ['guillotine_grid', 'guillotine_cross', 'guillotine_execute'],
      },
      {
        id: 'guillotine_var_verdict',
        weaponId: 'guillotine',
        name: 'Coupe Chirurgicale',
        tagline: '+30% dégâts au centre · Brise l’armure',
        description: 'Concentre la coupe sur l’axe central pour fendre les boss et élites.',
        tags: ['+30% dégâts', 'Brise-armure', 'Anti-boss'],
        ultimateIds: ['guillotine_execute', 'guillotine_apex', 'guillotine_cross'],
      },
    ],
    ultimates: [
      {
        id: 'guillotine_grid',
        weaponId: 'guillotine',
        name: 'Grille de Coupe',
        tagline: 'Double axe orthogonal simultané',
        description: 'Tranche tout un secteur en croix sur les deux axes en même temps.',
        tags: ['Double axe', '+35% zone', '4 quadrants'],
      },
      {
        id: 'guillotine_execute',
        weaponId: 'guillotine',
        name: 'Exécution 4D',
        tagline: '×2.2 crit élites · Achève sous 35% PV',
        description: 'Cible les unités lourdes et brise instantanément celles sous 35% PV.',
        tags: ['Achève <35% PV', '×2.2 élites', 'Précision'],
      },
      {
        id: 'guillotine_cross',
        weaponId: 'guillotine',
        name: 'Double Guillotine',
        tagline: 'Deux coupes en X + aspiration centrale',
        description: 'Enchaîne une seconde coupe diagonale qui ramène les survivants au centre.',
        tags: ['Double X', 'Aspiration', 'Croisement'],
      },
      {
        id: 'guillotine_apex',
        weaponId: 'guillotine',
        name: 'Décapiteur Apex',
        tagline: 'Verrouille le plus gros ennemi · ×2.35',
        description: 'Se referme directement sur le boss ou colosse avec des dégâts massifs.',
        tags: ['Focus boss', '×2.35 dégâts', 'Achève <40%'],
      },
    ],
  },
  minkowski: {
    id: 'minkowski',
    category: 'weapon',
    rarity: 'epic',
    shortName: 'Miroirs',
    title: 'Clones diffractés autonomes',
    description: 'Invoque des clones (+1 max/Niv) qui restent actifs à toute distance (-10% vit/PV, -20% dégâts).',
    awakenedDescription: 'Variante Niv. 6 · Ultime Niv. 8.',
    maxRank: 8,
    variantRank: 6,
    variants: [
      {
        id: 'minkowski_var_trail',
        weaponId: 'minkowski',
        name: 'Essaim Miroir',
        tagline: 'Invocation rapide · Rayon de provocation +22%',
        description: 'Fabrique vos doubles plus vite pour attirer les vagues loin de vous.',
        tags: ['Spawn rapide', '+22% aggro', 'Frontline'],
        ultimateIds: ['minkowski_army', 'minkowski_armed', 'minkowski_converge'],
      },
      {
        id: 'minkowski_var_paradox',
        weaponId: 'minkowski',
        name: 'Paradoxe Instable',
        tagline: '+28% dégâts des clones · Explosions renforcées',
        description: 'Surcharge chaque double pour des tirs et explosions de mort plus violents.',
        tags: ['+28% dégâts', 'Explosion +', 'Impact'],
        ultimateIds: ['minkowski_converge', 'minkowski_implosion', 'minkowski_armed'],
      },
    ],
    ultimates: [
      {
        id: 'minkowski_army',
        weaponId: 'minkowski',
        name: 'Reflection Army',
        tagline: 'Twin summon · +2 max clones (up to 10)',
        description: 'Summons two compact autonomous doubles per cycle up to 10 persistent active clones.',
        tags: ['Twin summon', '+2 max clones', 'Swarm frontline'],
      },
      {
        id: 'minkowski_converge',
        weaponId: 'minkowski',
        name: 'Temporal Convergence',
        tagline: '+22% size · +30% HP · Synced surge wave',
        description: 'Reinforces clone size and HP; every 3.6 s all doubles charge in unison with fusion waves.',
        tags: ['+22% size', '+30% HP', 'Synced surge'],
      },
      {
        id: 'minkowski_armed',
        weaponId: 'minkowski',
        name: 'Armed Reflections',
        tagline: '+12% size · +15% HP · Rapid primary + bolts',
        description: 'Reinforces doubles while firing your primary weapon faster with homing prismatic shards.',
        tags: ['+12% size', '+15% HP', 'Homing shards'],
      },
      {
        id: 'minkowski_implosion',
        weaponId: 'minkowski',
        name: 'Chrono Implosion',
        tagline: '+30% size · +45% HP · 0.7s stun & blasts',
        description: 'Turns doubles into giant juggernauts that flash-freeze foes and detonate in 4D blasts.',
        tags: ['+30% size', '+45% HP', '0.7s freeze'],
      },
    ],
  },
};

export const WEAPON_VARIANTS_MAP: Record<WeaponVariantId, WeaponVariantDef> = (() => {
  const map = {} as Record<WeaponVariantId, WeaponVariantDef>;
  for (const w of WEAPON_ORDER) {
    const vars = WEAPON_DEFS[w].variants;
    if (!vars) continue;
    for (const v of vars) {
      map[v.id] = v;
    }
  }
  return map;
})();

export const ULTIMATE_VARIANTS_MAP: Record<UltimateVariantId, UltimateVariantDef> = (() => {
  const map = {} as Record<UltimateVariantId, UltimateVariantDef>;
  for (const w of WEAPON_ORDER) {
    for (const u of WEAPON_DEFS[w].ultimates) {
      map[u.id] = u;
    }
  }
  return map;
})();

export function getUltimatesForWeapon(
  weaponId: WeaponId,
  variantId?: WeaponVariantId
): UltimateVariantDef[] {
  const def = WEAPON_DEFS[weaponId];
  if (variantId && def.variants) {
    const vDef = def.variants.find((v) => v.id === variantId);
    if (vDef) {
      return vDef.ultimateIds
        .map((uid) => ULTIMATE_VARIANTS_MAP[uid])
        .filter((u): u is UltimateVariantDef => Boolean(u));
    }
  }
  return def.ultimates;
}

export function isCrossBranchUltimate(
  weaponId: WeaponId,
  ultimateId: UltimateVariantId
): boolean {
  const vars = WEAPON_DEFS[weaponId].variants;
  if (!vars || vars.length < 2) return false;
  let parentCount = 0;
  for (let i = 0; i < vars.length; i++) {
    if (vars[i].ultimateIds.includes(ultimateId)) parentCount++;
  }
  return parentCount > 1;
}

export { getWeaponBaseText, getWeaponUltimateText, getWeaponVariantText } from './weaponLocalization';

export const PASSIVE_DEFS: Record<PassiveId, PassiveDefinition> = {
  passive_damage: {
    id: 'passive_damage',
    category: 'passive',
    rarity: 'common',
    shortName: 'Force',
    title: '+10% dégâts / niveau',
    description: 'Augmente les dégâts de toutes vos armes (+10% par rang).',
    maxRank: 10,
  },
  passive_reload: {
    id: 'passive_reload',
    category: 'passive',
    rarity: 'common',
    shortName: 'Cadence',
    title: '+8% vitesse de tir / niveau',
    description: 'Fait attaquer toutes vos armes plus souvent (+8% par rang).',
    maxRank: 8,
  },
  passive_area: {
    id: 'passive_area',
    category: 'passive',
    rarity: 'common',
    shortName: 'Amplitude',
    title: '+9% taille & portée / niveau',
    description: 'Agrandit vos rayons, ondes, fouets et explosions (+9% par rang).',
    maxRank: 7,
  },
  passive_hull: {
    id: 'passive_hull',
    category: 'passive',
    rarity: 'common',
    shortName: 'Coque',
    title: '+16 PV, +4.5% vitesse & régen',
    description: 'Renforce les faces du Tesseract : plus de PV, de vitesse et de soin passif.',
    maxRank: 9,
  },
  passive_crit: {
    id: 'passive_crit',
    category: 'passive',
    rarity: 'rare',
    shortName: 'Précision',
    title: '+7% critique (×2.2 + éclair rouge)',
    description: 'Déclenche un éclair rouge critique ×2.2 dégâts (+7% par rang).',
    maxRank: 8,
  },
  passive_vampirism: {
    id: 'passive_vampirism',
    category: 'passive',
    rarity: 'rare',
    shortName: 'Siphon',
    title: '+4 PV & boost vitesse en série',
    description: 'Vous soigne de +4 PV et accélère vos déplacements sur les séries de kills.',
    maxRank: 5,
  },
  passive_echo: {
    id: 'passive_echo',
    category: 'passive',
    rarity: 'epic',
    shortName: 'Écho',
    title: '+8% double attaque fantôme',
    description: 'Chance qu’une arme rejoue instantanément son attaque en écho.',
    maxRank: 6,
  },
  passive_thorns: {
    id: 'passive_thorns',
    category: 'passive',
    rarity: 'rare',
    shortName: 'Bouclier',
    title: 'Bloque 1 coup + onde de recul',
    description: 'Bouclier rechargeable qui annule un coup et repousse les ennemis.',
    maxRank: 4,
  },
  passive_reactive_armor: {
    id: 'passive_reactive_armor',
    category: 'passive',
    rarity: 'epic',
    shortName: 'Blindage',
    title: '-22% dégâts subis / niveau',
    description: 'Réduit les dégâts reçus de 22% par rang avec une onde de repousse.',
    maxRank: 3,
  },
};

export const ENEMY_MODIFIER_ORDER: EnemyModifierId[] = [
  'glitch',
  'big',
  'phase',
  'aegis',
  'volatile',
  'siphon',
  'nemesis',
];

export const ENEMY_MODIFIER_META: Record<
  EnemyModifierId,
  { label: string; badgeHex: string; frequencyLabel: string; description: string }
> = {
  glitch: {
    label: 'Glitch',
    badgeHex: '#18181B',
    frequencyLabel: '~1 / 120',
    description: 'B&W shear slices · Glitch teleport · HP ×6 (Reduced early; active on Bosses)',
  },
  big: {
    label: 'Colossal',
    badgeHex: '#F59E0B',
    frequencyLabel: '~1 / 80',
    description: 'Scale ×3 · HP ×12 · Speed -50% · Loot ×5 · Immune to knockback/pull',
  },
  phase: {
    label: 'Phasic',
    badgeHex: '#8B5CF6',
    frequencyLabel: '1 / 200',
    description: 'Speed +45% · Lateral phase-dodge',
  },
  aegis: {
    label: 'Armored',
    badgeHex: '#64748B',
    frequencyLabel: '1 / 100',
    description: 'Reinforced plating · HP ×2.5',
  },
  volatile: {
    label: 'Volatile',
    badgeHex: '#EF4444',
    frequencyLabel: '~1 / 75',
    description: 'Detonates on death in a thermal blast',
  },
  siphon: {
    label: 'Siphon Prism',
    badgeHex: '#06B6D4',
    frequencyLabel: '1 / 300',
    description: 'Gravitational distortion and periodic electrostatic pulses',
  },
  nemesis: {
    label: 'Voracious Nemesis',
    badgeHex: '#E11D48',
    frequencyLabel: '1 / 1000',
    description: 'Rare colossus · Corrupting contact aura, directional lasers, and escort',
  },
};

export interface RelicPowerCatalogEntry {
  type: RelicBonusType;
  label: string;
  colorName: string;
  colorHex: string;
  rarityLabel: string;
  durationLabel: string;
  description: string;
}

export const RELIC_POWER_CATALOG: RelicPowerCatalogEntry[] = [
  {
    type: 'nova',
    label: 'Fracture Nova',
    colorName: 'White Tesseract',
    colorHex: '#F4F4F5',
    rarityLabel: 'Common',
    durationLabel: 'Instant',
    description: 'Unleashes a 4D shockwave dealing massive damage within a 14 m radius.',
  },
  {
    type: 'magnet',
    label: 'Total Attractor',
    colorName: 'Red Tesseract',
    colorHex: '#EF4444',
    rarityLabel: 'Common',
    durationLabel: 'Instant',
    description: 'Instantly vacuums every dark liquid shard within a 36 m radius.',
  },
  {
    type: 'heal',
    label: 'Structural Restoration',
    colorName: 'Green Tesseract',
    colorHex: '#22C55E',
    rarityLabel: 'Common',
    durationLabel: 'Instant',
    description: 'Restores 35% of your max HP and repels encroaching polyhedra.',
  },
  {
    type: 'frenzy',
    label: 'Cadence Overload',
    colorName: 'Yellow Tesseract',
    colorHex: '#EAB308',
    rarityLabel: 'Uncommon',
    durationLabel: '9 secondes',
    description: 'Multiplie la cadence de tir et la vitesse de recharge de tout votre arsenal par ×2.28.',
  },
  {
    type: 'chronos',
    label: 'Chronos Dilation',
    colorName: 'Cyan Tesseract',
    colorHex: '#06B6D4',
    rarityLabel: 'Rare',
    durationLabel: '7 seconds',
    description: 'Slows all enemies, lasers, and hostile projectiles by 80% across the arena.',
  },
  {
    type: 'mirror_clone',
    label: '4D Mirror Clone',
    colorName: 'Violet Tesseract',
    colorHex: '#A855F7',
    rarityLabel: 'Rare',
    durationLabel: '12 seconds',
    description:
      'Materializes your translucent double to patrol around you and replicate all weapons and ultimates at 50% power.',
  },
];

export const ARENA_ORDER: SpawnArenaId[] = [
  'base',
  'fog_desert',
  'columns_zone',
  'abyss',
  'colossal_island',
];

export const ARENA_LABELS: Record<SpawnArenaId, string> = {
  base: 'Euclidean Plane',
  fog_desert: 'The Fog Desert',
  columns_zone: 'Hypostyle Columns',
  abyss: 'Abyss',
  colossal_island: 'Archipelago Manifold',
};

export const ARENA_BOSSES: Record<SpawnArenaId, BossKind[]> = {
  base: ['boss_architect', 'boss_seraph', 'boss_leviathan'],
  fog_desert: ['boss_mirage', 'boss_dunespire', 'boss_sirocco'],
  columns_zone: ['boss_caryatid', 'boss_keystone', 'boss_architrave'],
  abyss: ['boss_eclipse', 'boss_abyssal_bell', 'boss_null_hydra'],
  colossal_island: ['boss_bridgebreaker', 'boss_maelstrom', 'boss_sovereign'],
};

export const BOSS_ORDER: BossKind[] = [
  ...ARENA_BOSSES.base,
  ...ARENA_BOSSES.fog_desert,
  ...ARENA_BOSSES.columns_zone,
  ...ARENA_BOSSES.abyss,
  ...ARENA_BOSSES.colossal_island,
];

export const BOSS_ARENA_MAP: Record<BossKind, SpawnArenaId> = {
  boss_architect: 'base',
  boss_seraph: 'base',
  boss_leviathan: 'base',
  boss_mirage: 'fog_desert',
  boss_dunespire: 'fog_desert',
  boss_sirocco: 'fog_desert',
  boss_caryatid: 'columns_zone',
  boss_keystone: 'columns_zone',
  boss_architrave: 'columns_zone',
  boss_eclipse: 'abyss',
  boss_abyssal_bell: 'abyss',
  boss_null_hydra: 'abyss',
  boss_bridgebreaker: 'colossal_island',
  boss_maelstrom: 'colossal_island',
  boss_sovereign: 'colossal_island',
};

export const BOSS_DISPLAY_NAMES: Record<BossKind, string> = {
  boss_architect: 'Icosahedral Warden',
  boss_seraph: 'Merkaba Seraph',
  boss_leviathan: 'Citadel Leviathan',
  boss_mirage: 'Mirage Obelisk',
  boss_dunespire: 'Dunespire Monolith',
  boss_sirocco: 'Sirocco Cyclotron',
  boss_caryatid: 'Caryatid Colonnade',
  boss_keystone: 'Keystone Pendulum',
  boss_architrave: 'Architrave Lattice',
  boss_eclipse: 'Eclipse Corona',
  boss_abyssal_bell: 'Abyssal Resonator',
  boss_null_hydra: 'Null Polyhedron',
  boss_bridgebreaker: 'Chasm Colossus',
  boss_maelstrom: 'Void Maelstrom',
  boss_sovereign: 'Manifold Sovereign',
};

export function isBossKind(kind: EnemyKind): kind is BossKind {
  return kind in BOSS_ARENA_MAP;
}

export const ENEMY_CATALOG: Record<EnemyKind, { description: string; trait: string; arenaId?: SpawnArenaId }> = {
  tetra_dart: {
    description: 'Tetrahedral Dart',
    trait: 'Converges rapidly in tight polyhedral swarms.',
  },
  octa_drone: {
    description: 'Octahedral Drone',
    trait: 'Advances steadily in disciplined geometric formation.',
  },
  cube_heavy: {
    description: 'Hexahedral Heavy',
    trait: 'Fractures into 2 swift Tetrahedral Darts upon destruction.',
  },
  prism_turret: {
    description: 'Triangular Prism Turret',
    trait: 'Cycles through 5 telegraphed long-range laser firing patterns.',
  },
  orb_caster: {
    description: 'Geodesic Caster',
    trait: 'Holds range and fires dodgeable 3D crimson energy spheres.',
  },
  spike_star: {
    description: 'Stellated Polyhedron',
    trait: 'Pauses briefly to telegraph before lunging in a straight vector.',
  },
  dodeca_guard: {
    description: 'Dodecahedral Sentinel',
    trait: 'Absorbs heavy impacts to clear a path for trailing swarms.',
  },
  obelisk_colossus: {
    description: 'Monolithic Obelisk',
    trait: 'Imposing geometric mass exerting relentless melee pressure.',
  },
  torus_weaver: {
    description: 'Toroidal Weaver',
    trait: 'Orbits at mid-range, charges a core orb for 1 s, then hurls it at you.',
  },
  chrono_sentinel: {
    description: 'Chronos Hourglass',
    trait: 'Armored sentinel unleashing telegraphed seismic shocks and radial volleys.',
  },
  boss_architect: {
    description: 'Colossus · Icosahedral Warden',
    trait: 'Composite colossus with orbital pillars: crossed lasers, charges, and seismic shocks.',
    arenaId: 'base',
  },
  boss_seraph: {
    description: 'Colossus · Merkaba Seraph',
    trait: 'Bladed 3D astrolabe: sweeping beams, crossed pincers, and orb spirals.',
    arenaId: 'base',
  },
  boss_leviathan: {
    description: 'Colossus · Citadel Leviathan',
    trait: 'Armored hexagonal fortress: triple seismic waves, 6-beam star, and heavy escort.',
    arenaId: 'base',
  },
  boss_mirage: {
    description: 'Colossus · Mirage Obelisk',
    trait: 'Split obsidian needle that mist-blinks, projects rushing decoys, and fans crimson curtains.',
    arenaId: 'fog_desert',
  },
  boss_dunespire: {
    description: 'Colossus · Dunespire Monolith',
    trait: 'Rotating hourglass pyramid creating pulling quicksand gravity wells and delayed spike rings.',
    arenaId: 'fog_desert',
  },
  boss_sirocco: {
    description: 'Colossus · Sirocco Cyclotron',
    trait: 'Twin counter-rotating turbines sweeping lateral wind corridors and tangential shard arcs.',
    arenaId: 'fog_desert',
  },
  boss_caryatid: {
    description: 'Colossus · Caryatid Colonnade',
    trait: 'Four-column sanctuary raising stone pylons and firing angular ricochet laser corridors.',
    arenaId: 'columns_zone',
  },
  boss_keystone: {
    description: 'Colossus · Keystone Pendulum',
    trait: 'Suspended stone arch swinging telegraphed linear cleave corridors and radial ground slams.',
    arenaId: 'columns_zone',
  },
  boss_architrave: {
    description: 'Colossus · Architrave Lattice',
    trait: 'Floating monumental lintel projecting closing laser-grid cages with a single escape gap.',
    arenaId: 'columns_zone',
  },
  boss_eclipse: {
    description: 'Colossus · Eclipse Corona',
    trait: 'Obsidian sphere ringed by solar crescents releasing pulsing shadow rings and homing void orbs.',
    arenaId: 'abyss',
  },
  boss_abyssal_bell: {
    description: 'Colossus · Abyssal Resonator',
    trait: 'Inverted cathedral bell tolling alternating inner-danger and outer-ring sonar shockwaves.',
    arenaId: 'abyss',
  },
  boss_null_hydra: {
    description: 'Colossus · Null Polyhedron',
    trait: 'Three tethered octahedral cores sweeping an accelerating rotating triangle of laser beams.',
    arenaId: 'abyss',
  },
  boss_bridgebreaker: {
    description: 'Colossus · Chasm Colossus',
    trait: 'Winged basalt catamaran unleashing rolling bridge-wide shock walls and twin flank volleys.',
    arenaId: 'colossal_island',
  },
  boss_maelstrom: {
    description: 'Colossus · Void Maelstrom',
    trait: 'Nested spinning toroids alternating gravitational pull/repel tides with rapid needle spirals.',
    arenaId: 'colossal_island',
  },
  boss_sovereign: {
    description: 'Colossus · Manifold Sovereign',
    trait: 'Apex 4D hyper-octahedron cycling Prism Star rays, Orbital Siege rings, and Convergence Slams.',
    arenaId: 'colossal_island',
  },
};

export const CLAY_BIOMES: ClayBiome[] = [
  {
    id: 'alabaster_slab',
    description: 'Alabaster chalk & obsidian slabs',
    floorHex: 0xdedede,
    gridHex: 0x9c9ea4,
    fogHex: 0xd9d9db,
    pillarHex: 0x8a8d95,
    accentHex: 0x18181b,
    uiAccent: '#18181B',
    floorStyle: 'grid_slabs',
    propStyle: 'stepped_plinths',
  },
  {
    id: 'concrete_plinth',
    description: 'Brutalist concrete & machined brass',
    floorHex: 0xd0d3d8,
    gridHex: 0x898d96,
    fogHex: 0xccd0d6,
    pillarHex: 0x6f737d,
    accentHex: 0xb45309,
    uiAccent: '#B45309',
    floorStyle: 'circuit_matrix',
    propStyle: 'monolith_spires',
  },
  {
    id: 'travertine_court',
    description: 'Amber hexagonal tessellation',
    floorHex: 0xe3e1dc,
    gridHex: 0x9b9891,
    fogHex: 0xdedcd7,
    pillarHex: 0x7c7972,
    accentHex: 0xd97706,
    uiAccent: '#B45309',
    floorStyle: 'hex_mosaic',
    propStyle: 'broken_arches',
  },
  {
    id: 'chalk_monolith',
    description: 'Graphite & ivory strata',
    floorHex: 0xc5c8cf,
    gridHex: 0x787b85,
    fogHex: 0xc2c5cc,
    pillarHex: 0x565963,
    accentHex: 0x3f3f46,
    uiAccent: '#27272A',
    floorStyle: 'strata_plates',
    propStyle: 'crystal_clusters',
  },
  {
    id: 'obsidian_mirror',
    description: 'Crimson slate concentric rings',
    floorHex: 0xd3d1d4,
    gridHex: 0x85818a,
    fogHex: 0xcfcdcf,
    pillarHex: 0x625e68,
    accentHex: 0xbe123c,
    uiAccent: '#BE123C',
    floorStyle: 'concentric_rings',
    propStyle: 'monolith_spires',
  },
];

export const ARENA_MODIFIERS: ArenaModifier[] = [
  {
    id: 'mod_reach',
    description: '+18% area and beam radius',
    damageMult: 1.0,
    reloadMult: 1.04,
    areaMult: 1.18,
    speedMult: 1.0,
    magnetMult: 1.1,
  },
  {
    id: 'mod_tempo',
    description: '+15% fire cadence and +8% mobility',
    damageMult: 1.0,
    reloadMult: 1.15,
    areaMult: 1.0,
    speedMult: 1.08,
    magnetMult: 1.0,
  },
  {
    id: 'mod_force',
    description: '+16% raw damage and +25% attractor pull',
    damageMult: 1.16,
    reloadMult: 1.0,
    areaMult: 1.05,
    speedMult: 1.0,
    magnetMult: 1.25,
  },
  {
    id: 'mod_balance',
    description: '+10% damage, +10% cadence, and +10% radius',
    damageMult: 1.1,
    reloadMult: 1.1,
    areaMult: 1.1,
    speedMult: 1.04,
    magnetMult: 1.15,
  },
];

const DIMENSION_WORDS = [
  'INFINITY',
  'EUCLID',
  'TESSELLATION',
  'PARALLAX',
  'HYPERCUBE',
  'GEODESIC',
  'MANIFOLD',
  'TORUS',
  'SYMMETRY',
  'VERTEX',
  'POLYHEDRON',
  'PRISM',
  'OCTAHEDRON',
  'DODECAHEDRON',
  'ICOSAHEDRON',
  'VORONOI',
  'FRACTAL',
  'SIMPLEX',
  'TESSERACT',
  'AXIOM',
  'LATTICE',
  'ASYMPTOTE',
  'MONOLITH',
  'SINGULARITY',
  'TENSOR',
  'QUATERNION',
  'EIGENVALUE',
  'HYPERPLANE',
] as const;

const DIMENSION_EPITHETS = [
  'of Swarms',
  'of the Shattered Prism',
  'Beyond the Horizon',
  'of Monoliths',
  'of the 4D Echo',
  'of Gray Blades',
  'of the Geodesic Curve',
  'of the Living Void',
] as const;

const BOSS_TITLES = [
  'Icosahedral Warden',
  'Sovereign of Edges',
  'Polyhedral Colossus',
  'Obsidian Matrix',
  'Sentinel of the Plane',
  'Fractured Leviathan',
] as const;

const FLOOR_STYLES: DimensionFloorStyle[] = [
  'grid_slabs',
  'hex_mosaic',
  'circuit_matrix',
  'strata_plates',
  'concentric_rings',
];

const PROP_STYLES: DimensionPropStyle[] = [
  'stepped_plinths',
  'monolith_spires',
  'broken_arches',
  'crystal_clusters',
];

const DIMENSION_ARCHETYPES: Array<{
  label: string;
  enemies: EnemyKind[];
}> = [
  { label: 'Tetrahedral Swarms', enemies: ['tetra_dart', 'octa_drone', 'spike_star'] },
  { label: 'Prisms & Casters', enemies: ['prism_turret', 'orb_caster', 'torus_weaver'] },
  { label: 'Fission Hexahedra', enemies: ['cube_heavy', 'tetra_dart', 'dodeca_guard'] },
  { label: 'Armored Phalanxes', enemies: ['dodeca_guard', 'chrono_sentinel', 'obelisk_colossus'] },
  { label: 'Gyroscopes & Monoliths', enemies: ['torus_weaver', 'chrono_sentinel', 'prism_turret'] },
];

export function hashDimensionWord(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createRng(word: string): () => number {
  let a = hashDimensionWord(word) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateDimensionWord(): string {
  const w = DIMENSION_WORDS[Math.floor(Math.random() * DIMENSION_WORDS.length)];
  const num = Math.floor(10 + Math.random() * 989);
  return `${w}-${num}`;
}

export function buildRunConfig(
  rawWord: string,
  forcedWeapon?: WeaponId,
  regimeOverride: DimensionRegime = 'auto',
  meritBonuses?: RunConfig['meritBonuses'],
  custom?: {
    arenaId?: SpawnArenaId;
    tesseractColorId?: TesseractColorId;
    tesseractMaterialId?: TesseractMaterialId;
    energyColorId?: EnergyColorId;
    enchantEnabled?: boolean;
    enchantColorId?: EnchantmentColorId;
  }
): RunConfig {
  const dimensionWord = rawWord.trim().toUpperCase().slice(0, 24) || 'INFINITY';
  const wordLength = dimensionWord.length;
  const rng = createRng(dimensionWord);

  const arenaId: SpawnArenaId = custom?.arenaId ?? 'base';
  const tesseractColorId: TesseractColorId = custom?.tesseractColorId ?? 'obsidian';
  const tesseractMaterialId: TesseractMaterialId =
    custom?.tesseractMaterialId ?? 'matte_clay';
  const energyColorId: EnergyColorId = custom?.energyColorId ?? 'prism_classic';
  const energyDef = getEnergyColorDef(energyColorId);
  const enchantEnabled = Boolean(custom?.enchantEnabled);
  const enchantColorId: EnchantmentColorId = custom?.enchantColorId ?? 'arcane_violet';
  const enchantDef = getEnchantmentColorDef(enchantColorId);

  const baseBiome = CLAY_BIOMES[Math.floor(rng() * CLAY_BIOMES.length)];
  const floorStyle = FLOOR_STYLES[Math.floor(rng() * FLOOR_STYLES.length)];
  const propStyle = PROP_STYLES[Math.floor(rng() * PROP_STYLES.length)];

  let biome: ClayBiome = {
    ...baseBiome,
    id: `${baseBiome.id}_${arenaId}_${floorStyle}_${propStyle}`,
    floorStyle,
    propStyle,
  };

  if (arenaId === 'fog_desert') {
    biome = {
      ...biome,
      description: 'Perlin fog desert',
      floorHex: 0xe3dccb,
      gridHex: 0xb2a791,
      fogHex: 0xddd4c0,
      pillarHex: 0xa0957e,
    };
  } else if (arenaId === 'abyss') {
    biome = {
      ...biome,
      description: 'Dark obsidian subterranean vault',
      floorHex: 0x22252f,
      gridHex: 0x3b4052,
      fogHex: 0x13151c,
      pillarHex: 0x313544,
    };
  } else if (arenaId === 'columns_zone') {
    biome = {
      ...biome,
      description: 'Hypostyle column chamber',
      floorHex: 0xd4d6dc,
      gridHex: 0x8d919c,
      fogHex: 0xcfd2d9,
      pillarHex: 0x5c606c,
    };
  } else if (arenaId === 'colossal_island') {
    biome = {
      ...biome,
      description: 'Archipelago islands & void bridges',
      floorHex: 0xd8dad6,
      gridHex: 0x89908a,
      fogHex: 0xc2c9c5,
      pillarHex: 0x626965,
    };
  }

  const modifier = ARENA_MODIFIERS[Math.floor(rng() * ARENA_MODIFIERS.length)];
  const startingWeapon = forcedWeapon ?? 'lance';

  const wordSwarmHint = /SWARM|HORDE|INFINITY|CHAOS|STORM|TESSELLATION|VORONOI|LATTICE/i.test(dimensionWord);
  const wordEliteHint = /ELITE|TITAN|COLOSSUS|MONOLITH|OBELISK|SINGULARITY|HYPERCUBE|WARDEN/i.test(dimensionWord);

  let regime: 'swarm' | 'elite' | 'chaos';
  if (regimeOverride === 'swarm' || regimeOverride === 'elite' || regimeOverride === 'chaos') {
    regime = regimeOverride;
  } else if (wordSwarmHint && !wordEliteHint) {
    regime = 'swarm';
  } else if (wordEliteHint && !wordSwarmHint) {
    regime = 'elite';
  } else if (wordLength >= 10) {
    regime = rng() < 0.62 ? 'elite' : 'swarm';
  } else {
    const roll = rng();
    regime = roll < 0.38 ? 'swarm' : roll < 0.74 ? 'elite' : 'chaos';
  }

  let difficultyLabel: string;
  let difficultyStars: number;
  let lenHpMult: number;
  let lenSpawnMult: number;
  let lenEliteBonus: number;
  let lenSpeedMult: number;
  let lenXpMult: number;

  if (wordLength <= 1) {
    difficultyLabel = 'Very Easy';
    difficultyStars = 1;
    lenHpMult = 0.34;
    lenSpawnMult = 0.68;
    lenEliteBonus = -0.22;
    lenSpeedMult = 0.78;
    lenXpMult = 0.96;
  } else if (wordLength <= 3) {
    difficultyLabel = 'Easy';
    difficultyStars = 2;
    lenHpMult = 0.54;
    lenSpawnMult = 0.8;
    lenEliteBonus = -0.1;
    lenSpeedMult = 0.86;
    lenXpMult = 0.98;
  } else if (wordLength <= 6) {
    difficultyLabel = 'Standard';
    difficultyStars = 3;
    lenHpMult = 0.76;
    lenSpawnMult = 0.94;
    lenEliteBonus = -0.02;
    lenSpeedMult = 0.93;
    lenXpMult = 1.0;
  } else if (wordLength <= 9) {
    difficultyLabel = 'Hard';
    difficultyStars = 4;
    const t = (wordLength - 6) / 3;
    lenHpMult = 0.98 + t * 0.2;
    lenSpawnMult = 1.06 + t * 0.14;
    lenEliteBonus = 0.06 + t * 0.08;
    lenSpeedMult = 0.98 + t * 0.04;
    lenXpMult = 1.15 + t * 0.1;
  } else {
    difficultyLabel = 'Extreme · Elite';
    difficultyStars = 5;
    const extra = Math.min(8, wordLength - 10);
    lenHpMult = 1.32 + extra * 0.05;
    lenSpawnMult = 1.24 + extra * 0.03;
    lenEliteBonus = 0.2 + extra * 0.02;
    lenSpeedMult = 1.04 + extra * 0.01;
    lenXpMult = 1.35 + extra * 0.04;
  }

  const archetype = DIMENSION_ARCHETYPES[Math.floor(rng() * DIMENSION_ARCHETYPES.length)];
  const epithet = DIMENSION_EPITHETS[Math.floor(rng() * DIMENSION_EPITHETS.length)];
  const bossTitle = BOSS_TITLES[Math.floor(rng() * BOSS_TITLES.length)];

  const baseSpawn = regime === 'swarm' ? 1.65 : regime === 'elite' ? 0.8 : 1.1;
  const baseElite = regime === 'swarm' ? 0.035 : regime === 'elite' ? 0.24 : 0.1;
  const baseHp = regime === 'swarm' ? 0.78 : regime === 'elite' ? 1.05 : 0.92;

  const dimension: DimensionProfile = {
    word: dimensionWord,
    title: `Manifold ${epithet}`,
    regime,
    regimeLabel:
      regime === 'swarm'
        ? 'Massive Swarm'
        : regime === 'elite'
          ? 'Elite Anomalies'
          : 'Mixed Chaos',
    difficultyLabel,
    difficultyStars,
    wordLength,
    enemyFocusLabel: archetype.label,
    dominantEnemies: archetype.enemies,
    bossTitle,
    spawnMult: Number((baseSpawn * lenSpawnMult).toFixed(2)),
    eliteChance: Math.max(0.01, Math.min(0.65, baseElite + lenEliteBonus)),
    hpMult: Number((baseHp * lenHpMult).toFixed(2)),
    enemySpeedMult: lenSpeedMult,
    xpMult: lenXpMult,
  };

  return {
    dimensionWord,
    dimension,
    biome,
    modifier,
    startingWeapon,
    regimeOverride,
    meritBonuses,
    arenaId,
    tesseractColorId,
    tesseractMaterialId,
    energyColorId,
    energyHex: energyDef.hex,
    energyCss: energyDef.css,
    energyPalette: energyDef.palette,
    enchantEnabled,
    enchantColorId,
    enchantHex: enchantDef.hex,
    enchantCss: enchantDef.css,
    enchantRainbow: Boolean(enchantDef.isRainbow),
    enchantIsBiColor: Boolean(enchantDef.isBiColor),
    enchantSecondaryHex: enchantDef.secondaryHex,
  };
}

export function getPlayerFormDescription(tier: PlayerFormTier): string {
  switch (tier) {
    case 1:
      return 'Hollow tesseract with simple edges';
    case 2:
      return 'Hollow tesseract with orbital frame';
    case 3:
      return 'Hollow tesseract with dual 4D rotation';
    case 4:
      return 'Reinforced integral hollow tesseract';
  }
}

export function evaluateSynergies(
  weaponRanks: Partial<Record<WeaponId, number>>,
  passiveRanks: Partial<Record<PassiveId, number>>
): SynergyInfo[] {
  const hasWeapon = (ids: WeaponId[]) => ids.some((id) => (weaponRanks[id] ?? 0) > 0);
  const hasPassive = (id: PassiveId) => (passiveRanks[id] ?? 0) > 0;

  return [
    {
      id: 'syn_reach',
      description: 'Long-range collimated beams and lances',
      weaponHint: 'Vector Lance or Collimated Ray + Euclidean Radius',
      bonusText: '+20% radius & +2 pierce',
      active: hasWeapon(['lance', 'laser']) && hasPassive('passive_area'),
    },
    {
      id: 'syn_kinetic',
      description: 'Rapid chakrams, geodesic arcs & sentinels',
      weaponHint: 'Chakram Disc, Geodesic Arc or Sentinel Polyhedron + Harmonic Cadence',
      bonusText: '+18% cadence & +1 ricochet',
      active: hasWeapon(['disc', 'arc', 'familiar']) && hasPassive('passive_reload'),
    },
    {
      id: 'syn_impact',
      description: 'Supercharged pulses and monolith drops',
      weaponHint: 'Concentric Pulse or Orthogonal Monolith + Amplitude Prism',
      bonusText: '+22% area damage',
      active: hasWeapon(['quake', 'mortar']) && hasPassive('passive_damage'),
    },
    {
      id: 'syn_gravity',
      description: 'Regenerating orbital polyhedra and pylons',
      weaponHint: 'Orbital Polyhedra or Harmonic Pylon + Polyhedral Hull',
      bonusText: '+12% speed & +0.7 HP/s',
      active: hasWeapon(['orbit', 'pylon']) && hasPassive('passive_hull'),
    },
    {
      id: 'syn_reaper',
      description: 'Critical barriers & kinetic siphon',
      weaponHint: 'Secant Aegis + Refraction Focus or Kinetic Siphon',
      bonusText: '+14% crit & +20% barrier radius',
      active: hasWeapon(['scythe']) && (hasPassive('passive_crit') || hasPassive('passive_vampirism')),
    },
    {
      id: 'syn_singularity',
      description: 'Resonant singularities & temporal echo',
      weaponHint: 'Riemann Singularity + Temporal Echo or Reactive Aegis',
      bonusText: '+16% damage & +18% rift duration',
      active: hasWeapon(['vortex']) && (hasPassive('passive_echo') || hasPassive('passive_thorns')),
    },
    {
      id: 'syn_lash',
      description: 'Lightning lash & critical cadence',
      weaponHint: 'Catenary Lash + Harmonic Cadence or Refraction Focus',
      bonusText: '+22% lash range & +12% crit',
      active: hasWeapon(['whip']) && (hasPassive('passive_reload') || hasPassive('passive_crit')),
    },
    {
      id: 'syn_wake',
      description: 'Persistent wake & heightened velocity',
      weaponHint: 'Voronoi Wake + Euclidean Radius or Polyhedral Hull',
      bonusText: '+25% wake duration & +10% speed',
      active: hasWeapon(['trail']) && (hasPassive('passive_area') || hasPassive('passive_hull')),
    },
    {
      id: 'syn_stellar',
      description: 'Stellated shurikens & reactive plating',
      weaponHint: 'Stellated Shuriken + Reactive Plating or Amplitude Prism',
      bonusText: '+20% spin speed & +25% return damage',
      active: hasWeapon(['star_boomerang']) && (hasPassive('passive_reactive_armor') || hasPassive('passive_damage')),
    },
    {
      id: 'syn_mines',
      description: 'Hypercube mines & expanded blast radius',
      weaponHint: 'Hypercube Mines + Euclidean Radius or Harmonic Cadence',
      bonusText: '+25% mine blast radius & faster arming',
      active: hasWeapon(['tesseract_mines']) && (hasPassive('passive_area') || hasPassive('passive_reload')),
    },
    {
      id: 'syn_pendulum',
      description: 'Accelerated precessing counterweights & heavy impact',
      weaponHint: 'Foucault Pendulum + Amplitude Prism or Harmonic Cadence',
      bonusText: '+20% swing speed & +25% kinetic impact',
      active: hasWeapon(['pendulum']) && (hasPassive('passive_damage') || hasPassive('passive_reload')),
    },
    {
      id: 'syn_diapason',
      description: 'Sympathetic resonance chains & critical overtones',
      weaponHint: 'Fractal Diapason + Refraction Focus or Temporal Echo',
      bonusText: '+1 resonance jump & +15% resonant crit',
      active: hasWeapon(['diapason']) && (hasPassive('passive_crit') || hasPassive('passive_echo')),
    },
    {
      id: 'syn_guillotine',
      description: 'Golden-section frame lock & apex boss cleave',
      weaponHint: 'Orthogonal Guillotine + Euclidean Radius or Amplitude Prism',
      bonusText: '20% faster snap & +30% elite/boss damage',
      active: hasWeapon(['guillotine']) && (hasPassive('passive_area') || hasPassive('passive_damage')),
    },
    {
      id: 'syn_minkowski',
      description: 'Spatial paradox velocity & expanded reflection pulses',
      weaponHint: 'Minkowski Mirror + Polyhedral Hull or Kinetic Siphon',
      bonusText: '+12% speed & +25% reflection wave radius',
      active: hasWeapon(['minkowski']) && (hasPassive('passive_hull') || hasPassive('passive_vampirism')),
    },
  ];
}

function fmtSec(sec: number): string {
  return `${sec.toFixed(2).replace(/\.?0+$/, '')} s`;
}

export function getNormalizedWeaponRank(id: WeaponId, rank: number): number {
  const def = WEAPON_DEFS[id];
  const maxR = Math.max(2, def.maxRank);
  // Maps [1..maxRank] cleanly to an equivalent power curve ~ [1..5.4], rewarding longer-rank apex weapons slightly more
  const t = Math.max(0, Math.min(1, (rank - 1) / (maxR - 1)));
  const apexBonus = Math.max(0, maxR - 5) * 0.24 * t;
  return 1 + t * 4 + apexBonus;
}

export function getAbilityStatsLine(id: AbilityId, rank: number): string {
  const isWeapon = id in WEAPON_DEFS;
  const wDef = isWeapon ? WEAPON_DEFS[id as WeaponId] : undefined;
  const isAwakened = wDef ? rank >= wDef.maxRank : false;
  const hasVariantTier = wDef?.variantRank ? rank >= wDef.variantRank : false;
  const effRank = isWeapon ? getNormalizedWeaponRank(id as WeaponId, rank) : rank;
  const dmg = Math.round(17 + effRank * 7.5 + (hasVariantTier ? 5 : 0) + (isAwakened ? 13 : 0));

  switch (id) {
    case 'passive_damage':
      return `+10% damage · Total +${rank * 10}%`;
    case 'passive_reload':
      return `+8% cadence · Total +${rank * 8}%`;
    case 'passive_area':
      return `+9% radius · Total +${rank * 9}%`;
    case 'passive_hull':
      return `+16 max HP · +4.5% spd · +0.22 HP/s`;
    case 'passive_crit':
      return `+7% crit (×2.2) · Total ${rank * 7}%`;
    case 'passive_vampirism': {
      const thresh = Math.max(9, 24 - rank * 3);
      return `Every ${thresh} kills · +4 HP & +25% spd`;
    }
    case 'passive_echo':
      return `+8% phantom echo · Total ${rank * 8}%`;
    case 'passive_thorns': {
      const cd = Math.max(5.5, 15.5 - rank * 2.5);
      return `Reactive shield · Recharge ${fmtSec(cd)}`;
    }
    case 'passive_reactive_armor':
      return `-22% damage taken · Repulse wave · Total -${Math.min(66, rank * 22)}%`;
    case 'lance': {
      const count = isAwakened ? 3 : rank >= 3 ? 2 : 1;
      const cd = isAwakened ? 0.66 : Math.max(0.78, 1.24 - effRank * 0.1);
      return `DMG ${Math.round(dmg * 1.32)} · Shots ×${count} · ${fmtSec(cd)}`;
    }
    case 'laser': {
      const beams = isAwakened ? 5 : Math.min(5, Math.max(1, Math.round(effRank)));
      const cd = isAwakened ? 1.12 : Math.max(1.22, 1.88 - effRank * 0.13);
      return `DMG ${Math.round(dmg * 1.25)} · Rays ×${beams} · ${fmtSec(cd)}`;
    }
    case 'orbit': {
      const count = isAwakened ? 5 : Math.min(5, 1 + Math.ceil(effRank * 0.78));
      return `DMG ${Math.round(dmg * 1.8)} · Satellites ×${count} · Heavy knockback & shot block`;
    }
    case 'familiar': {
      const count = isAwakened ? 5 : Math.min(5, Math.max(1, Math.round(effRank)));
      const cd = isAwakened ? 0.4 : Math.max(0.45, 0.88 - effRank * 0.09);
      return `DMG ${Math.round(dmg * 0.8)} · Sentinels ×${count} · ${fmtSec(cd)}`;
    }
    case 'disc': {
      const bounces = isAwakened ? 7 : 2 + Math.round(effRank);
      const cd = isAwakened ? 0.92 : Math.max(0.98, 1.5 - effRank * 0.11);
      return `DMG ${dmg}/tick · Saw & Boomerang · ${bounces} bounces · ${fmtSec(cd)}`;
    }
    case 'arc': {
      const jumps = isAwakened ? 10 : 3 + Math.round(effRank);
      const cd = isAwakened ? 0.82 : Math.max(0.92, 1.44 - effRank * 0.1);
      return `DMG ${Math.round(dmg * 0.88)} · ${jumps} jumps · Stuns · ${fmtSec(cd)}`;
    }
    case 'quake': {
      const radiusM = (6.5 + effRank * 1.2 + (isAwakened ? 2.0 : 0)).toFixed(1);
      const cd = (isAwakened ? 1.22 : Math.max(1.36, 2.02 - effRank * 0.14)) * 2.0;
      return `DMG ${Math.round(dmg * 1.2)} · Radius ${radiusM} m · Fracture · ${fmtSec(cd)}`;
    }
    case 'mortar': {
      const drops = isAwakened ? 3 : effRank >= 2.8 ? 2 : 1;
      const cd = isAwakened ? 1.75 : Math.max(1.72, (1.72 - effRank * 0.14) * 1.5);
      return `DMG ${Math.round(dmg * 2.79)} · Monoliths ×${drops} · Heavy impact · ${fmtSec(cd)}`;
    }
    case 'pylon': {
      const radiusM = (4.8 + effRank * 0.8 + (isAwakened ? 1.5 : 0)).toFixed(1);
      const cd = isAwakened ? 2.9 : Math.max(3.15, 4.25 - effRank * 0.2);
      return `Turret 5 s · Arcs ${Math.round(dmg * 0.7)} · Deflection ${radiusM} m · ${fmtSec(cd)}`;
    }
    case 'scythe': {
      const blades = isAwakened ? 3 : effRank >= 2.8 ? 2 : 1;
      const cd = (isAwakened ? 0.86 : Math.max(0.95, 1.42 - effRank * 0.1)) * 1.45;
      return `DMG ${Math.round(dmg * 1.38)} · Wide barrier ×${blades} · Knockback · ${fmtSec(cd)}`;
    }
    case 'vortex': {
      const radiusM = (4.2 + effRank * 0.55 + (isAwakened ? 1.0 : 0)).toFixed(1);
      const cd = Math.max(3.05, (6.5 - (effRank - 1) * 0.85) * 1.33);
      return `Directional ${radiusM} m · Pull 4.5 s · Blast ${Math.round(dmg * 2.9)} · ${fmtSec(cd)}`;
    }
    case 'whip': {
      const lashes = rank >= 3 ? 2 : 1;
      const cd = (isAwakened ? 0.72 : Math.max(0.82, 1.28 - effRank * 0.09)) * 2.0;
      return `DMG ${Math.round(dmg * 1.32)} · Directional ×${lashes} · ${fmtSec(cd)}`;
    }
    case 'trail': {
      const radiusM = (2.2 + effRank * 0.28 + (isAwakened ? 0.55 : 0)).toFixed(1);
      const cd = Math.max(2.0, 5.0 - (effRank - 1) * 0.75);
      return `DMG ${Math.round(dmg * 0.9)}/tick · Searing tile ${radiusM} m · ${fmtSec(cd)}`;
    }
    case 'star_boomerang': {
      const count = isAwakened ? 3 : rank >= 3 ? 2 : 1;
      const cd = isAwakened ? 1.35 : Math.max(1.5, 2.4 - effRank * 0.18);
      return `DMG ${Math.round(dmg * 1.35)} · Stars ×${count} · Piercing return · ${fmtSec(cd)}`;
    }
    case 'tesseract_mines': {
      const count = isAwakened ? 4 : rank >= 3 ? 3 : 2;
      const cd = isAwakened ? 2.2 : Math.max(2.5, 4.0 - effRank * 0.3);
      return `DMG ${Math.round(dmg * 2.2)} · Mines ×${count} · Arm 0.4s · Chain blast · ${fmtSec(cd)}`;
    }
    case 'pendulum': {
      const bobs = isAwakened ? 3 : effRank >= 3.2 ? 2 : 1;
      const reachM = (5.4 + effRank * 0.75 + (isAwakened ? 1.2 : 0)).toFixed(1);
      return `DMG ${Math.round(dmg * 1.48)} · Bobs ×${bobs} · Arc ${reachM} m · Precessing`;
    }
    case 'diapason': {
      const targets = isAwakened ? 3 : effRank >= 2.8 ? 2 : 1;
      const cd = isAwakened ? 1.9 : Math.max(2.05, 3.2 - (effRank - 1) * 0.28);
      return `Pulse ${Math.round(dmg * 0.72)} · Marks ×${targets} · Contagious · ${fmtSec(cd)}`;
    }
    case 'guillotine': {
      const sizeM = ((4.6 + effRank * 0.55 + (isAwakened ? 1.0 : 0)) * 0.67).toFixed(1);
      const cd = isAwakened ? 2.2 : Math.max(2.45, 4.2 - (effRank - 1) * 0.42);
      return `DMG ${Math.round(dmg * 2.55)} · Frame ${sizeM} m · Center crit · ${fmtSec(cd)}`;
    }
    case 'minkowski': {
      const ghosts = isAwakened ? 3 : effRank >= 2.8 ? 2 : 1;
      const lag = (1.0 + Math.min(2, ghosts - 1) * 0.4).toFixed(1);
      return `DMG ${Math.round(dmg * 1.15)} · Reflections ×${ghosts} · Lag ${lag} s · Pulse`;
    }
  }
}

export function getUpgradeTags(id: AbilityId, currRank: number, nextRank: number): string[] {
  const isNew = currRank === 0;
  const wDef = id in WEAPON_DEFS ? WEAPON_DEFS[id as WeaponId] : undefined;
  const isVariantTier = Boolean(wDef?.variantRank && nextRank === wDef.variantRank);
  const isAwakened = wDef ? nextRank >= wDef.maxRank : false;
  const variantCount = wDef?.variants?.length ?? 0;

  const pushTierTag = (tags: string[]) => {
    if (isVariantTier) {
      tags.push(`${variantCount} Variant Choices`);
    } else if (isAwakened) {
      tags.push('Ultimate Tier');
    }
  };

  switch (id) {
    case 'passive_damage':
      return ['+10% damage', `Max Lv.${PASSIVE_DEFS.passive_damage.maxRank}`];
    case 'passive_reload':
      return ['+8% cadence', `Max Lv.${PASSIVE_DEFS.passive_reload.maxRank}`];
    case 'passive_area':
      return ['+9% radius', `Max Lv.${PASSIVE_DEFS.passive_area.maxRank}`];
    case 'passive_hull':
      return ['+16 max HP', '+4.5% speed', '+0.22 HP/s'];
    case 'passive_crit':
      return ['+7% crit', '×2.2 + wave'];
    case 'passive_vampirism':
      return ['Heal on kills', '+25% speed'];
    case 'passive_echo':
      return ['+8% echo', 'Phantom recast'];
    case 'passive_thorns':
      return ['Absorb shield', '-2.5s recharge'];
    case 'passive_reactive_armor':
      return ['-22% dmg taken', 'Repulse wave'];
    case 'lance': {
      const prevCount = currRank >= 5 ? 3 : currRank >= 3 ? 2 : 1;
      const nextCount = isAwakened ? 3 : nextRank >= 3 ? 2 : 1;
      const tags: string[] = [];
      if (isNew) tags.push('+weapon');
      pushTierTag(tags);
      tags.push('+damage');
      if (isNew || nextCount > prevCount) tags.push('+1 lance');
      else tags.push('+pierce');
      return tags;
    }
    case 'laser': {
      const tags: string[] = [];
      if (isNew) tags.push('+weapon');
      pushTierTag(tags);
      tags.push('+rays', '+damage');
      return tags;
    }
    case 'orbit': {
      const tags: string[] = [];
      if (isNew) tags.push('+weapon');
      pushTierTag(tags);
      tags.push('Blocks projectiles', '+orbit power');
      return tags;
    }
    case 'familiar': {
      const tags: string[] = [];
      if (isNew) tags.push('+weapon');
      pushTierTag(tags);
      tags.push('+sentinels', '+cadence');
      return tags;
    }
    case 'disc': {
      const tags: string[] = [];
      if (isNew) tags.push('+weapon');
      pushTierTag(tags);
      tags.push('Saw & Boomerang', '+1 bounce');
      return tags;
    }
    case 'arc': {
      const tags: string[] = [];
      if (isNew) tags.push('+weapon');
      pushTierTag(tags);
      tags.push('Stun', '+chain jumps');
      return tags;
    }
    case 'quake': {
      const tags: string[] = [];
      if (isNew) tags.push('+weapon');
      pushTierTag(tags);
      tags.push('Armor fracture', '+radius');
      return tags;
    }
    case 'mortar': {
      const tags: string[] = [];
      if (isNew) tags.push('+weapon');
      pushTierTag(tags);
      tags.push('Heavy impact +80%', '+cadence');
      return tags;
    }
    case 'pylon': {
      const tags: string[] = [];
      if (isNew) tags.push('+weapon');
      pushTierTag(tags);
      tags.push('5s Orb + Arcs', '+field');
      return tags;
    }
    case 'scythe': {
      const tags: string[] = [];
      if (isNew) tags.push('+weapon');
      pushTierTag(tags);
      tags.push('Directional', 'Final shards');
      return tags;
    }
    case 'vortex': {
      const tags: string[] = [];
      if (isNew) tags.push('+weapon');
      pushTierTag(tags);
      tags.push('Pull + Implosion', '+radius');
      return tags;
    }
    case 'whip': {
      const tags: string[] = [];
      if (isNew) tags.push('+weapon');
      pushTierTag(tags);
      tags.push('Directional', nextRank >= 3 ? 'Front + Back' : '+range');
      return tags;
    }
    case 'trail': {
      const tags: string[] = [];
      if (isNew) tags.push('+weapon');
      pushTierTag(tags);
      tags.push('Searing wake', 'Slows');
      return tags;
    }
    case 'star_boomerang': {
      const prevCount = currRank === 0 ? 0 : currRank >= 3 ? 2 : 1;
      const nextCount = isAwakened ? 3 : nextRank >= 3 ? 2 : 1;
      const tags: string[] = [];
      if (isNew) tags.push('+weapon');
      pushTierTag(tags);
      tags.push('Piercing Return');
      if (nextCount > prevCount) tags.push(`+${nextCount - prevCount} star`);
      else tags.push('+damage');
      return tags;
    }
    case 'tesseract_mines': {
      const prevCount = currRank === 0 ? 0 : currRank >= 3 ? 3 : 2;
      const nextCount = isAwakened ? 4 : nextRank >= 3 ? 3 : 2;
      const tags: string[] = [];
      if (isNew) tags.push('+weapon');
      pushTierTag(tags);
      tags.push('0.4s arming mines');
      if (nextCount > prevCount) tags.push(`+${nextCount - prevCount} mine`);
      else tags.push('+blast radius');
      return tags;
    }
    case 'pendulum': {
      const tags: string[] = [];
      if (isNew) tags.push('+weapon');
      pushTierTag(tags);
      tags.push('Rosette sweep', '+arc reach');
      return tags;
    }
    case 'diapason': {
      const tags: string[] = [];
      if (isNew) tags.push('+weapon');
      pushTierTag(tags);
      tags.push('Contagious resonance', '+pulse radius');
      return tags;
    }
    case 'guillotine': {
      const tags: string[] = [];
      if (isNew) tags.push('+weapon');
      pushTierTag(tags);
      tags.push('Frame cleave', isNew ? 'Center crit' : '+cadence');
      return tags;
    }
    case 'minkowski': {
      const tags: string[] = [];
      if (isNew) tags.push('+weapon');
      pushTierTag(tags);
      tags.push('Temporal path', '+pulse damage');
      return tags;
    }
  }
}
