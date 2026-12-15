import type {
  UltimateVariantDef,
  UltimateVariantId,
  WeaponDefinition,
  WeaponId,
  WeaponVariantDef,
  WeaponVariantId,
} from './types';
import type { Language } from './i18n';

export interface LocalizedWeaponBase {
  shortName: string;
  title: string;
  description: string;
}

export interface LocalizedBranchText {
  name: string;
  tagline: string;
  description: string;
}

const WEAPON_BASE_LOCALE: Record<WeaponId, { fr: LocalizedWeaponBase; en: LocalizedWeaponBase }> = {
  lance: {
    fr: {
      shortName: 'Lance',
      title: 'Aiguille perforante',
      description: 'Tire des aiguilles droites qui percent plusieurs cibles en ligne.',
    },
    en: {
      shortName: 'Lance',
      title: 'Piercing Needle',
      description: 'Fires crisp straight needles that pierce multiple enemies in a line.',
    },
  },
  laser: {
    fr: {
      shortName: 'Laser',
      title: 'Rayon instantané',
      description: 'Projette un rayon net qui traverse instantanément toute une colonne.',
    },
    en: {
      shortName: 'Laser',
      title: 'Collimated Beam',
      description: 'Projects a razor beam that instantly slices across a whole enemy line.',
    },
  },
  orbit: {
    fr: {
      shortName: 'Orbites',
      title: 'Boucliers rotatifs',
      description: 'Des cristaux gravitent autour de vous, repoussent la foule et parent les tirs.',
    },
    en: {
      shortName: 'Orbit',
      title: 'Rotating Shields',
      description: 'Polyhedra orbit your core, pushing threats back and blocking shots.',
    },
  },
  familiar: {
    fr: {
      shortName: 'Drones',
      title: 'Sentinelles autonomes',
      description: 'Des drones orbitaux verrouillent et tirent en continu sur les menaces.',
    },
    en: {
      shortName: 'Drones',
      title: 'Autonomous Sentinels',
      description: 'Orbital sentinels lock onto nearby threats and fire relentlessly.',
    },
  },
  disc: {
    fr: {
      shortName: 'Chakram',
      title: 'Disque à ricochets',
      description: 'Scie les rangs ennemis, rebondit sur les piliers et revient sur votre axe.',
    },
    en: {
      shortName: 'Chakram',
      title: 'Ricochet Disc',
      description: 'Carves through ranks, ricochets off angles, and sweeps back to you.',
    },
  },
  arc: {
    fr: {
      shortName: 'Arc',
      title: 'Éclairs en chaîne',
      description: 'Foudre instantanée qui saute de sommet en sommet et étourdit la nuée.',
    },
    en: {
      shortName: 'Arc',
      title: 'Chain Lightning',
      description: 'Instant lightning arcs leap from target to target with a brief stun.',
    },
  },
  quake: {
    fr: {
      shortName: 'Onde',
      title: 'Choc circulaire',
      description: 'Repousse la foule en cercle et fissure son armure (+20% dégâts subis).',
    },
    en: {
      shortName: 'Pulse',
      title: 'Radial Shockwave',
      description: 'Blasts enemies outward in a crisp ring and fractures armor (+20% DMG taken).',
    },
  },
  mortar: {
    fr: {
      shortName: 'Monolithe',
      title: 'Chute de dalles',
      description: 'Fait tomber des blocs massifs du ciel pour écraser les groupes serrés.',
    },
    en: {
      shortName: 'Monolith',
      title: 'Falling Slabs',
      description: 'Drops heavy geometric slabs from above to crush dense clusters.',
    },
  },
  pylon: {
    fr: {
      shortName: 'Pylône',
      title: 'Tourelle d’arcs',
      description: 'Déploie une tourelle qui électrocute la zone et dévie la trajectoire ennemie.',
    },
    en: {
      shortName: 'Pylon',
      title: 'Arc Turret',
      description: 'Plants a geometric turret that shocks foes and funnels waves around it.',
    },
  },
  scythe: {
    fr: {
      shortName: 'Égide',
      title: 'Barrière balayante',
      description: 'Projette automatiquement un arc cristallin sur le groupe le plus proche et le repousse.',
    },
    en: {
      shortName: 'Aegis',
      title: 'Sweeping Barrier',
      description: 'Auto-launches a crystalline crescent toward the nearest cluster to slash and push waves back.',
    },
  },
  vortex: {
    fr: {
      shortName: 'Vortex',
      title: 'Trou noir implosif',
      description: 'Aspire la nuée vers son centre pendant 4,5 s avant d’imploser.',
    },
    en: {
      shortName: 'Vortex',
      title: 'Implosive Singularity',
      description: 'Pulls enemies inward for 4.5s before detonating in a sharp implosion.',
    },
  },
  whip: {
    fr: {
      shortName: 'Fouet',
      title: 'Lame tendue tranchante',
      description: 'Verrouille automatiquement les ennemis proches d’un claquement tendu qui entaille le sol.',
    },
    en: {
      shortName: 'Whip',
      title: 'Razor Tension Lash',
      description: 'Auto-snaps a taut, razor-sharp lash at nearby threats, carving fine slashes into the ground.',
    },
  },
  trail: {
    fr: {
      shortName: 'Sillage',
      title: 'Fissures lumineuses',
      description: 'Ouvre derrière vous des fissures brûlantes et vibrantes de chaleur qui freinent la nuée.',
    },
    en: {
      shortName: 'Wake',
      title: 'Luminous Ground Fractures',
      description: 'Carves glowing, heat-shimmering fissures behind you that scorch and slow chasers.',
    },
  },
  star_boomerang: {
    fr: {
      shortName: 'Shuriken',
      title: 'Étoile boomerang',
      description: 'Lance une étoile rotative qui perce l’axe puis revient en courbe.',
    },
    en: {
      shortName: 'Shuriken',
      title: 'Returning Star',
      description: 'Hurls a spinning star that cuts forward then curves sharply back.',
    },
  },
  tesseract_mines: {
    fr: {
      shortName: 'Mines',
      title: 'Cubes explosifs',
      description: 'Pose des mini-cubes au sol qui s’arment vite et soufflent les vagues.',
    },
    en: {
      shortName: 'Mines',
      title: 'Blast Cubes',
      description: 'Drops mini-cubes onto the plane that arm fast and shatter packs.',
    },
  },
  pendulum: {
    fr: {
      shortName: 'Pendule',
      title: 'Losange & brèche spatiale',
      description: 'Balaye la carte et ouvre une rayure visuelle au sol ; l’Ultime rend la brèche mortelle.',
    },
    en: {
      shortName: 'Pendulum',
      title: 'Sweeping Diamond & Rift',
      description: 'Sweeps across the map with a closing ground scratch; Ultimate turns the breach lethal.',
    },
  },
  diapason: {
    fr: {
      shortName: 'Diapason',
      title: 'Anneaux contagieux',
      description: 'Pose une résonance qui explose à la mort et saute sur les ennemis voisins.',
    },
    en: {
      shortName: 'Diapason',
      title: 'Resonant Rings',
      description: 'Marks foes with harmonic rings that shatter on death and leap to neighbors.',
    },
  },
  guillotine: {
    fr: {
      shortName: 'Guillotine',
      title: 'Arche d’exécution',
      description: 'Verrouille un secteur sous une arche d’obsidienne puis tranche net l’axe.',
    },
    en: {
      shortName: 'Guillotine',
      title: 'Execution Arch',
      description: 'Locks a grid sector beneath an obsidian frame and slams a slicing blade.',
    },
  },
  minkowski: {
    fr: {
      shortName: 'Miroirs',
      title: 'Clones diffractés',
      description: 'Invoque des doubles autonomes (+1 max/niv, -10% vit/PV, -20% dégâts) qui restent actifs à toute distance.',
    },
    en: {
      shortName: 'Mirrors',
      title: 'Diffracted Clones',
      description: 'Summons autonomous clones (+1 max/lv, -10% spd/HP, -20% dmg) that remain active at any distance.',
    },
  },
};

const VARIANT_LOCALE: Record<WeaponVariantId, { fr: LocalizedBranchText; en: LocalizedBranchText }> = {
  lance_var_velocity: {
    fr: { name: 'Vecteur Rapide', tagline: '+28% vitesse · +2 perce', description: 'Accélère la lance et traverse plus de rangs.' },
    en: { name: 'High-Velocity Vector', tagline: '+28% speed · +2 pierce', description: 'Accelerates needle flight to punch deeper through lines.' },
  },
  lance_var_volley: {
    fr: { name: 'Prisme en Éventail', tagline: '+1 aiguille · +18% cadence', description: 'Ouvre un éventail angulaire pour couvrir les flancs.' },
    en: { name: 'Prism Fan', tagline: '+1 needle · +18% cadence', description: 'Widens your volley into an angular fan across flanks.' },
  },
  laser_var_sweep: {
    fr: { name: 'Balayage Diffracté', tagline: '+1 rayon · +15% cadence', description: 'Divise le faisceau optique pour nettoyer plus large.' },
    en: { name: 'Diffraction Sweep', tagline: '+1 beam · +15% cadence', description: 'Splits the optical array for wider rapid crowd clearing.' },
  },
  laser_var_focus: {
    fr: { name: 'Focale Haute Énergie', tagline: 'Largeur ×1,4 · +22% dégâts', description: 'Compresse le flux en rayons épais anti-colosses.' },
    en: { name: 'High-Energy Focus', tagline: 'Width ×1.4 · +22% damage', description: 'Compresses optical flux into heavy piercing rays.' },
  },
  orbit_var_bastion: {
    fr: { name: 'Anneau Bastion', tagline: '+1 cristal · Recul +25%', description: 'Renforce le périmètre avec un cristal et un choc plus lourd.' },
    en: { name: 'Bastion Ring', tagline: '+1 crystal · +25% pushback', description: 'Reinforces the defensive orbit with an extra guard polyhedron.' },
  },
  orbit_var_slingshot: {
    fr: { name: 'Fronde Cinétique', tagline: '+32% rotation · +20% dégâts', description: 'Accélère l’orbite pour hacher les vagues au contact.' },
    en: { name: 'Kinetic Slingshot', tagline: '+32% speed · +20% damage', description: 'Spins satellites faster to shred approaching waves.' },
  },
  familiar_var_swarm: {
    fr: { name: 'Escadrille Légère', tagline: '+1 drone · +20% cadence', description: 'Ajoute un drone agile pour arroser le secteur.' },
    en: { name: 'Light Squadron', tagline: '+1 drone · +20% cadence', description: 'Adds an agile sentinel firing rapid continuous bursts.' },
  },
  familiar_var_artillery: {
    fr: { name: 'Noyau Explosif', tagline: '+28% dégâts · Impact de zone', description: 'Charge les tirs d’obus qui soufflent les grappes.' },
    en: { name: 'Explosive Core', tagline: '+28% damage · Blast splash', description: 'Equips sentinels with heavy shells that burst on impact.' },
  },
  familiar_var_tether: {
    fr: { name: 'Liens Lasers', tagline: 'Rayons tranchants · +15% portée', description: 'Tend des faisceaux actifs entre vos drones.' },
    en: { name: 'Laser Tethers', tagline: 'Active beams · +15% range', description: 'Links sentinels with slicing energy filaments.' },
  },
  disc_var_orbit: {
    fr: { name: 'Courbe Retour', tagline: '+25% taille · Orbe large', description: 'Agrandit la lame et élargit son arc de retour.' },
    en: { name: 'Return Arc', tagline: '+25% size · Wide sweep', description: 'Enlarges the blade and widens its returning parabola.' },
  },
  disc_var_shatter: {
    fr: { name: 'Rebond Fractal', tagline: '+2 rebonds · +20% vitesse', description: 'Multiplie les ricochets secs dans la foule.' },
    en: { name: 'Fractal Ricochet', tagline: '+2 bounces · +20% speed', description: 'Multiplies sharp angular ricochets inside enemy packs.' },
  },
  arc_var_chain: {
    fr: { name: 'Haute Tension', tagline: '+2 sauts · +15% portée', description: 'Allonge les arcs pour traverser toute une vague.' },
    en: { name: 'High Voltage', tagline: '+2 jumps · +15% range', description: 'Extends chain arcs to jump through an entire wave.' },
  },
  arc_var_polar: {
    fr: { name: 'Champ Aimanté', tagline: '+18% dégâts · Attire les cibles', description: 'Regroupe les ennemis électrocutés en un point.' },
    en: { name: 'Magnetic Polarity', tagline: '+18% damage · Clusters foes', description: 'Pulls shocked enemies toward one another before impact.' },
  },
  arc_var_web: {
    fr: { name: 'Toile Statique', tagline: 'Fils au sol · -25% vitesse', description: 'Laisse de courts câbles électriques ralentissants.' },
    en: { name: 'Static Web', tagline: 'Floor wires · -25% speed', description: 'Leaves taut floor wires that shock and slow chasers.' },
  },
  quake_var_compress: {
    fr: { name: 'Noyau Sismique', tagline: '+15% rayon · Fissure +', description: 'Élargit le choc et fragilise davantage les armures.' },
    en: { name: 'Seismic Core', tagline: '+15% radius · Deeper fracture', description: 'Widens the ring and amplifies armor fracture.' },
  },
  quake_var_mantle: {
    fr: { name: 'Onde Résonante', tagline: '-12% recharge · Double réplique', description: 'Enchaîne plus vite avec une secousse secondaire.' },
    en: { name: 'Resonant Mantle', tagline: '-12% cooldown · Aftershock', description: 'Cycles faster and triggers a concentric aftershock.' },
  },
  mortar_var_quarry: {
    fr: { name: 'Pluie de Monolithes', tagline: '+1 monolithe · -12% recharge · -15% taille', description: 'Ajoute un monolithe plus compact par salve avec recharge raccourcie.' },
    en: { name: 'Monolith Volley', tagline: '+1 monolith · -12% CD · -15% size', description: 'Drops an extra more compact monolith per volley on a tighter cooldown.' },
  },
  mortar_var_colossus: {
    fr: { name: 'Dalle Colossale', tagline: '+28% zone · +25% dégâts', description: 'Alourdit l’impact pour écraser une zone bien plus large.' },
    en: { name: 'Colossal Slab', tagline: '+28% area · +25% damage', description: 'Drops heavier blocks crushing a vastly wider sector.' },
  },
  pylon_var_gravity: {
    fr: { name: 'Ancre Gravitaire', tagline: '+20% rayon · Attraction centrale', description: 'Transforme le pylône en puits qui retient la nuée.' },
    en: { name: 'Gravity Anchor', tagline: '+20% radius · Inward pull', description: 'Turns each pylon into a gravity well trapping foes inside.' },
  },
  pylon_var_network: {
    fr: { name: 'Réseau de Tours', tagline: '+1 pylône · Arcs +25% rapides', description: 'Déploie plusieurs pylônes reliés sur un large périmètre.' },
    en: { name: 'Network Spire', tagline: '+1 pylon · +25% arc rate', description: 'Sustains simultaneous pylons firing faster geodesic arcs.' },
  },
  scythe_var_bulwark: {
    fr: { name: 'Rempart Large', tagline: '+25% largeur · Recul massif', description: 'Élargit l’arc de cristal pour repousser tout un flanc.' },
    en: { name: 'Wide Bulwark', tagline: '+25% arc width · Heavy push', description: 'Broadens the crystal crescent to push back an entire flank.' },
  },
  scythe_var_crest: {
    fr: { name: 'Arête Tranchante', tagline: '+24% dégâts · Brise-armure', description: 'Affûte la lame pour fendre les unités blindées.' },
    en: { name: 'Razor Crest', tagline: '+24% damage · Armor shred', description: 'Sharpens the crescent edge to fracture heavy armor.' },
  },
  vortex_var_horizon: {
    fr: { name: 'Horizon Étendu', tagline: '+22% rayon · +1,2 s durée', description: 'Capture des vagues plus lointaines dans le puits.' },
    en: { name: 'Event Horizon', tagline: '+22% radius · +1.2s duration', description: 'Expands gravitational capture across a wider sector.' },
  },
  vortex_var_fold: {
    fr: { name: 'Pli Spatial', tagline: '-18% recharge · +25% implosion', description: 'Compresse l’espace pour enchaîner des implosions sèches.' },
    en: { name: 'Spatial Fold', tagline: '-18% cooldown · +25% blast', description: 'Compresses recovery so singularities erupt harder and sooner.' },
  },
  whip_var_crimson: {
    fr: { name: 'Corde Sanguine', tagline: '+26% dégâts · +18% largeur', description: 'Épaissit le ruban pour trancher net les paquets serrés.' },
    en: { name: 'Crimson Cord', tagline: '+26% damage · +18% width', description: 'Thickens the energy ribbon to cleave dense packs.' },
  },
  whip_var_cyclone: {
    fr: { name: 'Rafale Croisée', tagline: '+24% cadence · +15% portée', description: 'Accélère les claquements autour du Tesseract.' },
    en: { name: 'Cross Gale', tagline: '+24% cadence · +15% range', description: 'Speeds up snap frequency across wider angles.' },
  },
  trail_var_scorch: {
    fr: { name: 'Pavage Ardent', tagline: '+30% largeur · +1,2 s durée', description: 'Élargit vos dalles brûlantes pour barrer le chemin.' },
    en: { name: 'Scorch Paving', tagline: '+30% width · +1.2s duration', description: 'Widens glowing floor tiles to seal off pursuit lanes.' },
  },
  trail_var_ribbon: {
    fr: { name: 'Double Tracé', tagline: '+20% cadence · +22% dégâts', description: 'Pose des dalles plus denses et brûlantes en mouvement.' },
    en: { name: 'Twin Ribbon', tagline: '+20% cadence · +22% damage', description: 'Lays denser, hotter tiles as you weave.' },
  },
  boomerang_var_split: {
    fr: { name: 'Étoile Multiple', tagline: '+1 shuriken · Retour +18%', description: 'Lance une étoile de plus pour balayer plus large.' },
    en: { name: 'Split Star', tagline: '+1 shuriken · +18% return speed', description: 'Throws an extra star to sweep a broader sector.' },
  },
  boomerang_var_nova: {
    fr: { name: 'Astre Lourd', tagline: '+28% taille · +25% retour', description: 'Grossit l’étoile pour écraser la foule au retour.' },
    en: { name: 'Heavy Star', tagline: '+28% size · +25% return DMG', description: 'Enlarges the star to crush packs along the return arc.' },
  },
  mine_var_saturation: {
    fr: { name: 'Champ Dense', tagline: '+1 mine · Armement 0,25 s', description: 'Sème plus de cubes armés quasi instantanément.' },
    en: { name: 'Dense Field', tagline: '+1 mine · 0.25s arming', description: 'Drops more blast cubes that arm nearly immediately.' },
  },
  mine_var_singularity: {
    fr: { name: 'Charge Gravitaire', tagline: '+20% rayon · Aspire avant choc', description: 'Attire les ennemis proches juste avant la détonation.' },
    en: { name: 'Gravity Charge', tagline: '+20% radius · Pre-blast pull', description: 'Draws nearby threats inward right before detonation.' },
  },
  pendulum_var_joint: {
    fr: { name: 'Chaîne Articulée', tagline: '+22% balancier · +15% portée', description: 'Allonge le couloir de coupe et accélère la chaîne.' },
    en: { name: 'Articulated Chain', tagline: '+22% swing speed · +15% reach', description: 'Extends the sweep corridor and speeds up the chain.' },
  },
  pendulum_var_plummet: {
    fr: { name: 'Masse de Basalte', tagline: '+28% dégâts · Recul massif', description: 'Alourdit le losange pour projeter et broyer les vagues.' },
    en: { name: 'Basalt Weight', tagline: '+28% damage · Heavy knockback', description: 'Adds immense stone mass to smash and fling waves.' },
  },
  pendulum_var_triad: {
    fr: { name: 'Triple Balancier', tagline: '+1 pendule · Rotation +', description: 'Déploie un balancier supplémentaire synchronisé.' },
    en: { name: 'Triple Balance', tagline: '+1 pendulum · Faster cycle', description: 'Adds an extra synchronized pendulum arc.' },
  },
  diapason_var_overtone: {
    fr: { name: 'Cascade Harmonique', tagline: '+1 saut · +20% rayon', description: 'Fait sauter l’onde de rupture plus loin dans la nuée.' },
    en: { name: 'Overtone Cascade', tagline: '+1 jump · +20% radius', description: 'Propagates harmonic ruptures further across packs.' },
  },
  diapason_var_null: {
    fr: { name: 'Cadence Nulle', tagline: '-30% vitesse · +1 cible', description: 'Ralentit chaque hôte marqué et pose un anneau de plus.' },
    en: { name: 'Null Cadence', tagline: '-30% slow · +1 marked target', description: 'Dampens enemy speed on every pulse and marks one extra host.' },
  },
  guillotine_var_frame: {
    fr: { name: 'Cadre Large', tagline: '+22% zone · Coupe +18% rapide', description: 'Élargit l’arche d’obsidienne et accélère la lame.' },
    en: { name: 'Wide Frame', tagline: '+22% area · +18% faster drop', description: 'Widens the execution arch and snaps the blade faster.' },
  },
  guillotine_var_verdict: {
    fr: { name: 'Coupe Chirurgicale', tagline: '+30% centre · Brise-armure', description: 'Concentre la lame sur l’axe pour fendre les élites.' },
    en: { name: 'Surgical Verdict', tagline: '+30% center DMG · Armor shred', description: 'Focuses blade power along the core axis to split elites.' },
  },
  minkowski_var_trail: {
    fr: { name: 'Essaim Miroir', tagline: 'Spawn rapide · +22% aggro', description: 'Invoque vos doubles plus vite pour capter la foule.' },
    en: { name: 'Mirror Swarm', tagline: 'Fast summon · +22% taunt', description: 'Spawns doubles faster to pull agro off your core.' },
  },
  minkowski_var_paradox: {
    fr: { name: 'Paradoxe Instable', tagline: '+28% dégâts · Explosions +', description: 'Surcharge les tirs et l’explosion finale des clones.' },
    en: { name: 'Unstable Paradox', tagline: '+28% clone DMG · Heavy bursts', description: 'Overcharges double shots and death detonations.' },
  },
};

const ULTIMATE_LOCALE: Record<UltimateVariantId, { fr: LocalizedBranchText; en: LocalizedBranchText }> = {
  lance_hypersonic: {
    fr: { name: 'Lance Hypersonique', tagline: 'Perce infini · Onde au kill · -18% largeur', description: 'Aiguille fine traversant toute la vague avec une onde à chaque kill.' },
    en: { name: 'Hypersonic Lance', tagline: 'Infinite pierce · Kill wave · -18% width', description: 'Razor-thin lance slicing through infinite ranks and bursting on kills.' },
  },
  lance_fan: {
    fr: { name: 'Harpon Ricochet', tagline: 'Salve de 5 · 2 ricochets · -22% largeur', description: 'Tire 5 lances plus fines qui rebondissent d’une cible à l’autre.' },
    en: { name: 'Ricochet Harpoon', tagline: '5 lances · 2 bounces · -22% width', description: 'Fires 5 slimmer lances that ricochet cleanly between targets.' },
  },
  lance_detonate: {
    fr: { name: 'Lance Implosion', tagline: 'Onde prismatique à l’impact', description: 'Chaque perforation déclenche une onde sur le groupe touché.' },
    en: { name: 'Implosion Lance', tagline: 'Prismatic burst on hit', description: 'Every hit detonates a tight prismatic blast on clustered foes.' },
  },
  laser_sweep: {
    fr: { name: 'Croix Solaire', tagline: '4 rayons 360° · -25% largeur · -20% portée', description: 'Quatre faisceaux fins balayent continuellement autour du Tesseract.' },
    en: { name: 'Rotating Solar Cross', tagline: '4 beams 360° · -25% width · -20% reach', description: 'Four slim collimated rays sweep continuously around your cube.' },
  },
  laser_focus: {
    fr: { name: 'Convergence Focale', tagline: '2 méga-rayons anti-colosses', description: 'Concentre la puissance en 2 faisceaux épais sur les plus grosses cibles.' },
    en: { name: 'Focal Convergence', tagline: 'Twin anti-colossus beams', description: 'Concentrates full output into 2 heavy beams locking elites.' },
  },
  laser_mirror: {
    fr: { name: 'Réseau Miroir', tagline: '×2 réfraction (5 max) · Reflets -35% portée', description: 'Chaque ennemi traversé réfracte 2 sous-rayons courts sur les voisins.' },
    en: { name: 'Mirror Lattice', tagline: '×2 refraction (5 max) · -35% bounce reach', description: 'Each pierced enemy splits the ray into 2 shorter refracted beams.' },
  },
  laser_overbeam: {
    fr: { name: 'Surcharge Prismatique', tagline: '3 rayons lourds + anneaux d’impact', description: 'Trois rayons surchargés génèrent des ondes le long du faisceau.' },
    en: { name: 'Prismatic Overbeam', tagline: '3 heavy rays + shock rings', description: 'Three overcharged beams trigger shock rings along every hit.' },
  },
  orbit_fortress: {
    fr: { name: 'Forteresse Prismatique', tagline: '6 cristaux · 2 anneaux liés', description: 'Double couronne contrarotative reliée par des lasers.' },
    en: { name: 'Prismatic Fortress', tagline: '6 crystals · 2 linked rings', description: 'Counter-rotating dual ring joined by slicing laser tethers.' },
  },
  orbit_ram: {
    fr: { name: 'Fronde Guidée', tagline: '4 cristaux projetés en béliers', description: 'Les satellites chargent puis foncent dans la foule avant de revenir.' },
    en: { name: 'Kinetic Sling', tagline: 'Satellites catapulted as rams', description: 'Four polyhedra charge speed and launch into dense packs.' },
  },
  orbit_magnet: {
    fr: { name: 'Éclipse Pulsante', tagline: 'Expansion + attraction magnétique', description: 'Les orbites se dilatent puis aspirent ennemis et XP vers vous.' },
    en: { name: 'Pulsing Eclipse', tagline: 'Expanding pulse + XP pull', description: 'Satellites expand then snap inward, pulling foes and liquid.' },
  },
  orbit_halo: {
    fr: { name: 'Halo Météore', tagline: '5 béliers rapides + ondes de choc', description: 'Orbite ultra-rapide libérant une explosion tous les 3 impacts.' },
    en: { name: 'Meteor Halo', tagline: '5 fast rams + shock bursts', description: 'High-velocity ring firing an explosive pulse every 3rd hit.' },
  },
  familiar_swarm: {
    fr: { name: 'Escadrille 6 Drones', tagline: '6 sentinelles · Double tir · -15% taille', description: 'Six drones arrosent le périmètre avec des salves légères plus compactes.' },
    en: { name: 'Drone Squadron', tagline: '6 sentinels · Twin volleys · -15% size', description: 'Six agile sentinels blanket the plane with lighter compact dual shots.' },
  },
  familiar_interceptor: {
    fr: { name: 'Aile Interceptrice', tagline: '5 drones perce ×3 · -20% dégâts & -18% taille', description: 'Cinq drones rapides tirent de fines fléchettes perforantes à cadence soutenue.' },
    en: { name: 'Interceptor Wing', tagline: '5 piercing drones · -20% DMG & -18% size', description: 'Five swift sentinels fire slender triple-piercing needle bolts.' },
  },
  familiar_artillery: {
    fr: { name: 'Prismes Relais', tagline: '3 tourelles explosives · Dupliquent les tirs', description: 'Obus de zone qui amplifient et relaient vos lances.' },
    en: { name: 'Relay Prisms', tagline: '3 explosive pods · Shot relay', description: 'Heavy explosive shells that duplicate passing player lances.' },
  },
  familiar_siege: {
    fr: { name: 'Mortiers de Siège', tagline: '4 pods blindés · Dômes explosifs', description: 'Bombardent les groupes serrés avec de larges ondes de choc.' },
    en: { name: 'Siege Mortar-Pod', tagline: '4 heavy pods · Shock domes', description: 'Four armored pods bombard clusters with wide blast domes.' },
  },
  familiar_tether: {
    fr: { name: 'Lien Symbiotique', tagline: 'Faisceaux continus cube → drones', description: 'Relie 4 drones à votre Tesseract par des rayons tranchants.' },
    en: { name: 'Symbiotic Tether', tagline: 'Continuous core-to-drone beams', description: 'Connects 4 sentinels back to you with slicing laser beams.' },
  },
  familiar_web: {
    fr: { name: 'Toile Prismatique', tagline: '5 drones · Pentagramme laser', description: 'Relie les 5 drones entre eux en toile rotative tranchante.' },
    en: { name: 'Prism Web', tagline: '5 linked pods · Laser pentagram', description: 'Weaves all five sentinels into a spinning razor perimeter.' },
  },
  disc_boomerang: {
    fr: { name: 'Scie Boomerang', tagline: '2 grands disques en aller-retour', description: 'Deux chakrams tracent une large parabole et reviennent sur vous.' },
    en: { name: 'Boomerang Saws', tagline: '2 giant round-trip blades', description: 'Twin oversized chakrams carve deep arcs and return.' },
  },
  disc_fractal: {
    fr: { name: 'Disque Fractal', tagline: 'Division en mini-lames au rebond', description: 'Chaque ricochet libère des mini-disques dans la mêlée.' },
    en: { name: 'Fractal Disc', tagline: 'Splits into mini-blades on bounce', description: 'Every ricochet sheds spinning mini-discs through the crowd.' },
  },
  disc_spin: {
    fr: { name: 'Toupie Vortex', tagline: 'Se fige sur la foule et broie', description: 'Reste en rotation rapide sur le groupe le plus dense.' },
    en: { name: 'Vortex Saw', tagline: 'Locks onto packs & grinds', description: 'Hovers in rapid spin directly atop dense clusters.' },
  },
  arc_storm: {
    fr: { name: 'Orage Résonant', tagline: '11 sauts · Stun 0,55 s · Escalade +4%', description: 'Double arc foudroyant qui escalade en dégâts à chaque saut.' },
    en: { name: 'Resonant Storm', tagline: '11 jumps · 0.55s stun · +4% ramp', description: 'Twin lightning arcs chaining 11 foes with rising damage.' },
  },
  arc_overdrive: {
    fr: { name: 'Surcharge d’Arc', tagline: 'Triple salve · -25% dégâts & -20% portée', description: 'Trois chaînes rapides plus courtes pour saturer les groupes proches.' },
    en: { name: 'Arc Overdrive', tagline: 'Triple volley · -25% DMG & -20% reach', description: 'Unleashes three faster shorter chains saturating close packs.' },
  },
  arc_skybolt: {
    fr: { name: 'Polarité Magnétique', tagline: 'Entrechoque les cibles chargées', description: 'Projette violemment les ennemis électrocutés les uns contre les autres.' },
    en: { name: 'Magnetic Polarity', tagline: 'Slams charged targets together', description: 'Violently pulls shocked enemies into one another in a blast.' },
  },
  arc_dipole: {
    fr: { name: 'Écrasement Dipôle', tagline: 'Implosion + dôme de choc ×1,6', description: 'Compresse les grappes polarisées dans une déflagration électrique.' },
    en: { name: 'Dipole Crush', tagline: 'Implosion + shock dome ×1.6', description: 'Collapses polarized clusters and emits a sharp shock dome.' },
  },
  arc_cage: {
    fr: { name: 'Cage Tesla', tagline: 'Câbles persistants entre cibles', description: 'Laisse des fils tendus qui électrocutent et freinent les passages.' },
    en: { name: 'Tesla Cage', tagline: 'Persistent electric wires', description: 'Leaves taut electrified filaments zapping all passersby.' },
  },
  arc_lattice: {
    fr: { name: 'Treillis Électrique', tagline: 'Polygone Tesla · Impulsions 4,5 s', description: 'Tisse un treillis multi-fils qui enferme et pulse le secteur.' },
    en: { name: 'Lattice Grid', tagline: 'Closed Tesla polygon · 4.5s', description: 'Weaves an electrified polygon trapping and pulsing foes.' },
  },
  quake_triple: {
    fr: { name: 'Implosion Sismique', tagline: 'Attraction puis double dôme 3D', description: 'Attire brièvement la vague avant de l’exploser vers l’extérieur.' },
    en: { name: 'Seismic Implosion', tagline: 'Inward pull + twin 3D domes', description: 'Draws the pack tight before blasting them outward.' },
  },
  quake_collapse: {
    fr: { name: 'Effondrement Tectonique', tagline: 'Étau brutal · 0,8 s stun · +45% boss', description: 'Écrase la nuée vers le centre avec bonus contre les colosses.' },
    en: { name: 'Tectonic Collapse', tagline: 'Inward slam · 0.8s stun · +45% boss', description: 'Crushes targets inward with amplified anti-colossus impact.' },
  },
  quake_echo: {
    fr: { name: 'Onde Réverbérante', tagline: 'Répliques sur élites et colosses', description: 'Chaque unité lourde touchée émet une seconde secousse sismique.' },
    en: { name: 'Reverberating Pulse', tagline: 'Aftershocks on heavy units', description: 'Every elite or colossus hit emits a secondary tremor.' },
  },
  quake_gravity: {
    fr: { name: 'Pulsation Gravitaire', tagline: 'Champ géant · -55% vitesse', description: 'Ralentit massivement toute la zone pendant 2,8 secondes.' },
    en: { name: 'Gravitational Pulse', tagline: 'Giant field · -55% slow', description: 'Crushes movement speed across a wide radius for 2.8s.' },
  },
  mortar_rain: {
    fr: { name: 'Domino Sismique', tagline: 'Cascade 4–5 monolithes · -24% taille', description: 'Chutes en chaîne de monolithes plus fins qui poursuivent les groupes.' },
    en: { name: 'Seismic Domino', tagline: '4–5 cascading monoliths · -24% size', description: 'Chains compact falling monoliths from cluster to cluster.' },
  },
  mortar_barrage: {
    fr: { name: 'Barrage Orbital', tagline: '5 monolithes + cratères · -28% taille', description: 'Pilonne la foule de cinq stèles compactes laissant des zones ardentes.' },
    en: { name: 'Orbital Barrage', tagline: '5 monoliths + craters · -28% size', description: 'Blankets packs in five compact monoliths leaving burning craters.' },
  },
  mortar_titan: {
    fr: { name: 'Météore Titan', tagline: '1 monolithe colossal ×2,4 · Cratère 4 s', description: 'Écrase un secteur entier sous un monolithe géant à cratère persistant.' },
    en: { name: 'Titan Meteor', tagline: '1 colossal monolith ×2.4 · 4s crater', description: 'Drops a gigantic monolith leaving a wide persistent crater.' },
  },
  mortar_barricade: {
    fr: { name: 'Murs Résonants', tagline: '2–3 monolithes · 4 s d’obstacles + chocs', description: 'Les monolithes plantés bloquent la nuée et explosent dès qu’on les heurte.' },
    en: { name: 'Resonant Monoliths', tagline: '2–3 monoliths · 4s obstacles + pulse', description: 'Planted monoliths obstruct waves and emit shockwaves when struck.' },
  },
  mortar_citadel: {
    fr: { name: 'Rempart Fissuré', tagline: 'Mur droit 4–5 monolithes · 7,5 s · Bloque tirs', description: 'Fait tomber un mur aligné de monolithes droit au sol dans des fissures, bloquant ennemis et projectiles.' },
    en: { name: 'Fractured Bastion', tagline: '4–5 vertical wall monoliths · 7.5s · Blocks orbs', description: 'Drops a straight wall of monoliths into fractured ground, blocking enemies and incoming orbs.' },
  },
  pylon_blackhole: {
    fr: { name: 'Trou Noir Géométrique', tagline: 'Aspiration ×2,2 + implosion finale', description: 'Attire fort les ennemis avant d’exploser en fin de cycle.' },
    en: { name: 'Geometric Black Hole', tagline: 'Pull ×2.2 + final blast', description: 'Draws threats tightly inward before detonating on expiry.' },
  },
  pylon_overclock: {
    fr: { name: 'Relais Overclock', tagline: '+45% cadence · Aspire tout l’XP', description: 'Booste votre tir à proximité, soigne et draine le liquide noir.' },
    en: { name: 'Overclock Relay', tagline: '+45% cadence · Vacuums XP', description: 'Boosts fire rate nearby, heals you, and drains sector XP.' },
  },
  pylon_wall: {
    fr: { name: 'Matrice Prismatique', tagline: '2 pylônes · Murs lasers entre eux', description: 'Relie vos pylônes actifs par des barrières tranchantes.' },
    en: { name: 'Prismatic Matrix', tagline: '2 pylons · Laser walls', description: 'Links your active pylons with slicing laser walls.' },
  },
  pylon_spire: {
    fr: { name: 'Flèche de Résonance', tagline: '2 flèches · Arcs à 4 sauts', description: 'Déploie deux tours haute fréquence tirant des chaînes étendues.' },
    en: { name: 'Resonance Spire', tagline: 'Twin spires · 4-jump arcs', description: 'Plants twin spires firing cascading 4-jump arcs.' },
  },
  scythe_whirl: {
    fr: { name: 'Orbite de Barrières', tagline: '3 barrières à 120° en orbite', description: 'Trois arcs cristallins tournent en permanence autour du cube.' },
    en: { name: 'Barrier Orbit', tagline: '3 orbiting 90° crescents', description: 'Three crystalline arcs orbit steadily around the tesseract.' },
  },
  scythe_phantom: {
    fr: { name: 'Barrières Boomerang', tagline: '3 arcs géants en aller-retour', description: 'Trois vagues freinent au loin puis balayent la foule au retour.' },
    en: { name: 'Boomerang Barriers', tagline: '3 giant round-trip arcs', description: 'Three barriers brake at max range then sweep back home.' },
  },
  scythe_execute: {
    fr: { name: 'Mur d’Exécution', tagline: 'Achève <30% PV + onde de choc', description: 'Tout ennemi affaibli sous 30% PV éclate en onde circulaire.' },
    en: { name: 'Execution Wall', tagline: 'Executes <30% HP + blast', description: 'Enemies weakened below 30% HP shatter in a shockwave.' },
  },
  scythe_shatter: {
    fr: { name: 'Égide Éclatée', tagline: '6 éclats perforants + +40% dégâts', description: 'Chaque barrière projette un éventail de 6 lames cristallines.' },
    en: { name: 'Shatter Aegis', tagline: '6 piercing shards · +40% DMG', description: 'Each barrier bursts into six razor crystal shards.' },
  },
  vortex_binary: {
    fr: { name: 'Singularités Binaires', tagline: '2 trous noirs + rayon de marée', description: 'Deux trous noirs orbitent ensemble reliés par un laser.' },
    en: { name: 'Binary Singularities', tagline: 'Twin black holes + tidal ray', description: 'Two black holes orbit each other linked by a slicing beam.' },
  },
  vortex_supernova: {
    fr: { name: 'Supernova Vorace', tagline: 'Dévore tirs & kills → explosion 3D', description: 'Grossit en absorbant ennemis et projectiles avant d’exploser.' },
    en: { name: 'Voracious Supernova', tagline: 'Absorbs shots → 3D nova', description: 'Devours enemy orbs and kills to fuel a massive supernova.' },
  },
  vortex_wormhole: {
    fr: { name: 'Catapulte Trou de Ver', tagline: '2 portails · Éjecte la foule', description: 'Aspire d’un portail et propulse les cibles à haute vitesse par l’autre.' },
    en: { name: 'Wormhole Catapult', tagline: '2 portals · Hurls foes out', description: 'Pulls enemies into one rift and launches them through a second.' },
  },
  vortex_hawking: {
    fr: { name: 'Nova de Hawking', tagline: 'Anneaux toutes les 0,7 s · ×1,8 zone', description: 'Pulse des ondes tranchantes en continu avant une implosion géante.' },
    en: { name: 'Hawking Nova', tagline: '0.7s pulse rings · ×1.8 radius', description: 'Radiates sharp shock rings continuously before a huge blast.' },
  },
  whip_blood: {
    fr: { name: 'Fouet Écarlate', tagline: 'Double cible · +2 PV sur foule', description: 'Tranche deux groupes proches simultanément avec critiques boostés et vol de vie.' },
    en: { name: 'Crimson Whip', tagline: 'Dual target · Crowd lifesteal', description: 'Snaps two nearby clusters simultaneously with boosted crits & healing.' },
  },
  whip_tempest: {
    fr: { name: 'Fouet Tempête', tagline: '4 axes +/× · -22% portée & -20% dégâts', description: 'Enchaîne des entailles tendues en croix autour de la cible principale.' },
    en: { name: 'Tempest Whip', tagline: '4-axis cross · -22% reach & -20% DMG', description: 'Cycles rapid razor lashes across all four quadrants around your target.' },
  },
  whip_fracture: {
    fr: { name: 'Fouet Faille', tagline: '+28% portée · Entaille brûlante', description: 'Grave au sol une fine faille lumineuse persistante qui brûle et ralentit.' },
    en: { name: 'Fracture Whip', tagline: '+28% reach · Searing gash', description: 'Carves a persistent glowing fissure across the arena floor.' },
  },
  trail_inferno: {
    fr: { name: 'Sillage Solaire', tagline: '+55% zone · 6,6 s · -45% vitesse', description: 'Ouvre de profondes fissures incandescentes qui freinent et consument la nuée.' },
    en: { name: 'Solar Wake', tagline: '+55% area · 6.6s · -45% slow', description: 'Carves blazing solar fissures that stall and scorch chasers.' },
  },
  trail_detonate: {
    fr: { name: 'Sillage Explosif', tagline: 'Détonation à l’extinction', description: 'Chaque réseau de fissures explose en onde de choc quand il se referme.' },
    en: { name: 'Detonating Wake', tagline: 'Chain blasts on fade', description: 'Each fractured seam erupts into a shockwave and shards when closing.' },
  },
  trail_mirror: {
    fr: { name: 'Double Sillage', tagline: '2 sillons parallèles sur vos flancs', description: 'Trace deux lignes de fissures parallèles pour découper l’arène.' },
    en: { name: 'Twin Wake', tagline: 'Dual parallel flank fissures', description: 'Carves twin glowing fracture lines on your flanks to split hordes.' },
  },
  boomerang_prism: {
    fr: { name: 'Prisme Stellaire', tagline: 'Se divise en 3 étoiles au retour', description: 'À portée max, l’étoile se scinde en 3 lames qui balayent tout.' },
    en: { name: 'Stellar Prism', tagline: 'Splits into 3 returning stars', description: 'At apex distance, splits into 3 blades sweeping back.' },
  },
  boomerang_orbit: {
    fr: { name: 'Danse Orbitale', tagline: '3 rotations sur la foule avant retour', description: 'Pilonne les groupes denses en orbite avant de revenir vers vous.' },
    en: { name: 'Orbital Dance', tagline: '3 spins in pack before return', description: 'Orbits dense waves three times before snapping back.' },
  },
  boomerang_stellar: {
    fr: { name: 'Super-Étoile', tagline: '+85% taille · +70% dégâts', description: 'Un astre massif d’énergie pure qui repousse et pulvérise tout.' },
    en: { name: 'Super-Star', tagline: '+85% size · +70% damage', description: 'A massive star core that knocks back and crushes everything.' },
  },
  mine_cluster: {
    fr: { name: 'Mines à Grappes', tagline: '5 sous-mines · -24% rayon & -22% dégâts', description: 'Chaque pose sème 5 mini-mines compactes en embuscade dense.' },
    en: { name: 'Cluster Mines', tagline: '5 sub-mines · -24% radius & -22% DMG', description: 'Every drop scatters 5 compact geometric sub-mines across the floor.' },
  },
  mine_relay: {
    fr: { name: 'Relais Électrique', tagline: 'Chaîne d’éclairs entre mines', description: 'Les explosions lancent des arcs sur les mines et ennemis voisins.' },
    en: { name: 'Minefield Relay', tagline: 'Lightning arcs chain mines', description: 'Detonations arc high-voltage bolts to nearby mines & foes.' },
  },
  mine_stasis: {
    fr: { name: 'Mines de Stase', tagline: 'Gel temporel 3 s sur survivants', description: 'L’explosion fige complètement les survivants pendant 3 secondes.' },
    en: { name: 'Stasis Mines', tagline: '3s temporal freeze', description: 'The blast locks surviving threats in complete stasis for 3s.' },
  },
  mine_supernova: {
    fr: { name: 'Mines Supernova', tagline: 'Rayon ×2,2 · Double onde 3D', description: 'Double onde de choc géante qui pulvérise les paquets serrés.' },
    en: { name: 'Supernova Mines', tagline: '×2.2 radius · Twin 3D shock', description: 'Every blast emits a giant concentric wave shredding packs.' },
  },
  pendulum_chaos: {
    fr: { name: 'Double Pendule Chaotique', tagline: 'Contrepoids double · Brèche active', description: 'Ajoute un second losange fouetté et ouvre des brèches mortelles au sol.' },
    en: { name: 'Chaotic Double Pendulum', tagline: 'Twin bob · Damaging rift', description: 'Links a chaotic counterweight while tearing lethal ground breaches.' },
  },
  pendulum_whip: {
    fr: { name: 'Contrepoids Fouet', tagline: 'Vitesse +40% · Brèche tranchante', description: 'Balancier supersonique rayant la carte d’une faille à haut DPS.' },
    en: { name: 'Whip Counterweight', tagline: '+40% velocity · High-DPS rift', description: 'Supersonic counterweight carving high-damage breaches across the map.' },
  },
  pendulum_hammer: {
    fr: { name: 'Marteau Gravitaire', tagline: 'Choc au zénith + brèche fissurante', description: 'Écrase l’armure ennemie dans toute la brèche ouverte au sol.' },
    en: { name: 'Gravitational Hammer', tagline: 'Apex slam + armor-shred rift', description: 'Slams a shockwave and fractures armor along the open rift.' },
  },
  pendulum_quake: {
    fr: { name: 'Pendule Sismique', tagline: 'Masse titanesque · Brèche durable', description: 'Maintient la brèche ouverte plus longtemps tout en étourdissant.' },
    en: { name: 'Quake Pendulum', tagline: 'Titanic mass · Extended rift', description: 'Keeps ground breaches open longer with seismic tremors & stuns.' },
  },
  pendulum_clock: {
    fr: { name: 'Horloge Solaire', tagline: '3 pendules à 120° · Triple brèche', description: 'Trois balanciers synchronisés ouvrent un réseau de brèches autour du cube.' },
    en: { name: 'Solar Clock', tagline: '3 pendulums at 120° · 3 rifts', description: 'Three harmonic pendulums carve three lethal breaches around you.' },
  },
  pendulum_chrono: {
    fr: { name: 'Balayage Chrono', tagline: '3 pendules · Brèche -45% vitesse', description: 'Chaque brèche ouverte reste 5,6 s et fige l’élan des ennemis.' },
    en: { name: 'Chrono Sweep', tagline: '3 pendulums · -45% slow rift', description: 'Extended 5.6s ground breaches chill and slow every enemy inside.' },
  },
  diapason_crescendo: {
    fr: { name: 'Crescendo Harmonique', tagline: '+22% dégâts par saut (×5)', description: 'Chaque saut d’anneau amplifie la détonation suivante.' },
    en: { name: 'Harmonic Crescendo', tagline: '+22% DMG per jump (×5)', description: 'Every propagation jump amplifies rupture output.' },
  },
  diapason_chord: {
    fr: { name: 'Accord Majeur', tagline: '3 cibles · Triangle laser vibrant', description: 'Relie 3 ennemis marqués par des cordes d’énergie tranchantes.' },
    en: { name: 'Major Chord', tagline: '3 targets · Energy triangle', description: 'Stretches vibrating laser strings between 3 marked targets.' },
  },
  diapason_silence: {
    fr: { name: 'Silence Absolu', tagline: '0,75 s stun + rafraîchit voisins', description: 'Chaque rupture étourdit la zone et relance les marques proches.' },
    en: { name: 'Absolute Silence', tagline: '0.75s stun + mark refresh', description: 'Every shatter stuns nearby threats and refreshes marks.' },
  },
  diapason_requiem: {
    fr: { name: 'Pulsation Requiem', tagline: 'Brise-armure + dôme géant', description: 'Les pulsations brisent l’armure avant un dôme étourdissant.' },
    en: { name: 'Requiem Pulse', tagline: 'Armor shred + giant dome', description: 'Harmonic ticks fracture armor before a massive stun dome.' },
  },
  guillotine_grid: {
    fr: { name: 'Grille de Coupe', tagline: 'Double axe orthogonal simultané', description: 'Tranche tout un secteur en croix sur les deux axes en même temps.' },
    en: { name: 'Execution Grid', tagline: 'Dual orthogonal blades', description: 'Slices an entire sector across both axes simultaneously.' },
  },
  guillotine_execute: {
    fr: { name: 'Exécution 4D', tagline: '×2,2 élites · Achève <35% PV', description: 'Fend les unités lourdes et brise net celles sous 35% PV.' },
    en: { name: '4D Execution', tagline: '×2.2 elites · Executes <35% HP', description: 'Shatters weakened enemies below 35% HP instantaneously.' },
  },
  guillotine_cross: {
    fr: { name: 'Double Guillotine', tagline: 'Coupes en X + aspiration centrale', description: 'Enchaîne deux lames diagonales en ramenant la foule au centre.' },
    en: { name: 'Twin Guillotine', tagline: 'X-cut + inward pull', description: 'Follows with an angled slash that pulls survivors to center.' },
  },
  guillotine_apex: {
    fr: { name: 'Décapiteur Apex', tagline: 'Verrouille le boss · ×2,35 dégâts', description: 'Se referme sur le plus gros colosse avec une frappe massive.' },
    en: { name: 'Apex Decapitator', tagline: 'Boss lock · ×2.35 damage', description: 'Locks directly onto the largest colossus for ×2.35 damage.' },
  },
  minkowski_army: {
    fr: { name: 'Armée de Reflets', tagline: 'Double invocation · +2 clones max (10)', description: 'Déploie deux doubles compacts par cycle jusqu’à 10 clones persistants.' },
    en: { name: 'Reflection Army', tagline: 'Twin summon · +2 max clones (10)', description: 'Spawns two compact doubles per cycle up to 10 persistent clones.' },
  },
  minkowski_converge: {
    fr: { name: 'Convergence Temporelle', tagline: '+22% taille · +30% PV · Charge groupée', description: 'Renforce vos clones et les fait charger ensemble avec une onde de fusion.' },
    en: { name: 'Temporal Convergence', tagline: '+22% size · +30% HP · Synced surge', description: 'Boosts clone size & HP and triggers synced charges with fusion waves.' },
  },
  minkowski_armed: {
    fr: { name: 'Reflets Armés', tagline: '+12% taille · +15% PV · Tir rapide + éclats', description: 'Renforce les doubles qui tirent plus vite avec des éclats guidés.' },
    en: { name: 'Armed Reflections', tagline: '+12% size · +15% HP · Rapid fire + bolts', description: 'Reinforces doubles with faster primary fire and homing shards.' },
  },
  minkowski_implosion: {
    fr: { name: 'Implosion Chrono', tagline: '+30% taille · +45% PV · Gel 0,7 s + blasts', description: 'Transforme les doubles en colosses qui figent les ennemis et explosent en 4D.' },
    en: { name: 'Chrono Implosion', tagline: '+30% size · +45% HP · 0.7s freeze + blasts', description: 'Turns doubles into giant tanks that freeze packs and detonate in 4D.' },
  },
};

export function getWeaponBaseText(def: WeaponDefinition, lang: Language): LocalizedWeaponBase {
  return WEAPON_BASE_LOCALE[def.id]?.[lang] ?? {
    shortName: def.shortName,
    title: def.title,
    description: def.description,
  };
}

export function getWeaponVariantText(v: WeaponVariantDef, lang: Language): LocalizedBranchText {
  return VARIANT_LOCALE[v.id]?.[lang] ?? {
    name: v.name,
    tagline: v.tagline,
    description: v.description,
  };
}

export function getWeaponUltimateText(u: UltimateVariantDef, lang: Language): LocalizedBranchText {
  return ULTIMATE_LOCALE[u.id]?.[lang] ?? {
    name: u.name,
    tagline: u.tagline,
    description: u.description,
  };
}
