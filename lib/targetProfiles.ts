import type { Priority, TargetProfile } from '@/types';

export const DEFAULT_PROFILE_ID = 'sante-sport';

const SIGNIFICANT_EMPLOYEE_BRACKETS = new Set([
  '11',
  '12',
  '21',
  '22',
  '31',
  '32',
  '41',
  '42',
  '51',
  '52',
  '53',
]);

/**
 * Normalise une chaîne (minuscules, sans accents, espaces unifiés) pour le scoring.
 */
export function normalizeProfileText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Vérifie si un mot-clé correspond dans un texte déjà normalisé.
 * Utilise des frontières de mots pour les termes courts (ex: "spa", "bar", "pub", "bio", "but")
 * afin d'éviter les faux positifs ("spar" vs "spa", "espace" vs "spa", "barbier" vs "bar").
 */
export function matchesKeywordInNormalizedText(
  normalizedText: string,
  rawKeyword: string
): boolean {
  const kw = normalizeProfileText(rawKeyword);
  if (!kw) return false;

  if (kw.length <= 4 || !kw.includes(' ')) {
    if (kw.length <= 5) {
      const pattern = new RegExp(`(?:^|\\s|[^a-z0-9])${escapeRegExp(kw)}(?:$|\\s|[^a-z0-9])`, 'i');
      return pattern.test(normalizedText);
    }
  }
  return normalizedText.includes(kw);
}

/**
 * Vérifie si les tags OSM d'un candidat correspondent à l'un des sélecteurs Overpass (ex: '["shop"="supermarket"]', 'healthcare=dietitian', '["industrial"=*]').
 */
export function matchesOsmRule(
  osmTags: Record<string, string> | undefined,
  ruleSelectors: string[] | undefined
): boolean {
  if (!osmTags || !ruleSelectors || ruleSelectors.length === 0) {
    return false;
  }

  for (const rawSelector of ruleSelectors) {
    const cleaned = rawSelector.trim().replace(/^\[|\]$/g, '');
    const wildcardMatch = cleaned.match(/^"?([^"=]+)"?\s*=\s*\*$/);
    if (wildcardMatch) {
      const key = wildcardMatch[1].trim();
      if (osmTags[key] !== undefined && osmTags[key] !== 'no') {
        return true;
      }
      continue;
    }

    const kvMatch = cleaned.match(/^"?([^"=~]+)"?\s*=\s*"?([^"]+)"?$/);
    if (kvMatch) {
      const key = kvMatch[1].trim();
      const val = kvMatch[2].trim().toLowerCase();
      if ((osmTags[key] ?? '').toLowerCase() === val) {
        return true;
      }
    }
  }

  return false;
}

export const BUILTIN_TARGET_PROFILES: TargetProfile[] = [
  {
    id: 'sante-sport',
    name: 'Santé, Sport & Bien-être',
    description:
      'Salles de sport, coaching sportif, diététiciens, maisons de santé (MSP), kinésithérapeutes, ostéopathes et médecins.',
    icon: 'HeartPulse',
    defaultRadiusKm: 5,
    nafCodes: ['93.13Z', '85.51Z', '86.90E', '86.90F', '86.21Z', '96.04Z'],
    osmQueries: [
      '["leisure"="fitness_centre"]',
      '["leisure"="sports_centre"]',
      '["sport"="fitness"]',
      '["sport"="crossfit"]',
      '["healthcare"="physiotherapist"]',
      '["healthcare"="dietitian"]',
      '["healthcare"="nutritionist"]',
      '["healthcare"="osteopath"]',
      '["healthcare"="doctor"]',
      '["healthcare"="centre"]',
      '["amenity"="doctors"]',
      '["amenity"="clinic"]',
    ],
    googleQueries: [
      'salle de sport',
      'diététicien nutritionniste',
      'maison de santé',
      'kinésithérapeute du sport',
      'coach sportif',
    ],
    priorityLabels: {
      p1: 'Salles de sport, Coaching & Diététique',
      p2: 'MSP, Kinésithérapeutes & Ostéopathes',
      p3: 'Médecins généralistes & Bien-être',
    },
    priorityRules: {
      p1Naf: ['93.13Z', '85.51Z'],
      p1Keywords: [
        'salle de sport',
        'fitness',
        'crossfit',
        'basic-fit',
        'keepcool',
        'orange bleue',
        'coaching',
        'coach sportif',
        'diététicien',
        'nutritionniste',
        'sport-santé',
      ],
      p1OsmTags: [
        '["leisure"="fitness_centre"]',
        '["sport"="fitness"]',
        '["sport"="crossfit"]',
        '["healthcare"="dietitian"]',
        '["healthcare"="nutritionist"]',
      ],
      p2Naf: ['86.90E', '86.90F'],
      p2Keywords: [
        'maison de santé',
        'msp',
        'centre de santé',
        'kinésithérapeute',
        'ostéopathe',
      ],
      p2OsmTags: [
        '["healthcare"="physiotherapist"]',
        '["healthcare"="osteopath"]',
        '["amenity"="clinic"]',
        '["healthcare"="centre"]',
      ],
      p3Naf: ['86.21Z', '96.04Z'],
      p3Keywords: [
        'médecin généraliste',
        'docteur',
        'bien-être',
        'yoga',
        'pilates',
        'sophrologie',
        'naturopathie',
      ],
      p3OsmTags: [
        '["healthcare"="doctor"]',
        '["amenity"="doctors"]',
        '["leisure"="sports_centre"]',
      ],
    },
  },
  {
    id: 'grandes-surfaces',
    name: 'Grandes surfaces & Alimentaire',
    description:
      'Hypermarchés, supermarchés, supérettes, magasins bio, surgelés et commerces alimentaires spécialisés.',
    icon: 'ShoppingCart',
    defaultRadiusKm: 10,
    nafCodes: [
      '47.11F',
      '47.11D',
      '47.11B',
      '47.11C',
      '47.29Z',
      '10.71C',
      '47.21Z',
      '47.22Z',
      '47.23Z',
      '47.24Z',
      '47.25Z',
    ],
    osmQueries: [
      '["shop"="supermarket"]',
      '["shop"="convenience"]',
      '["shop"="organic"]',
      '["shop"="frozen_food"]',
      '["shop"="bakery"]',
      '["shop"="butcher"]',
      '["shop"="greengrocer"]',
      '["shop"="cheese"]',
      '["shop"="wine"]',
      '["shop"="deli"]',
      '["shop"="Deli"]',
    ],
    googleQueries: [
      'hypermarché supermarché',
      'supérette magasin bio',
      'boulangerie boucherie fromagerie épicerie',
    ],
    priorityLabels: {
      p1: 'Hypermarchés & Supermarchés',
      p2: 'Supérettes, Bio & Épiceries',
      p3: 'Commerces alimentaires spécialisés',
    },
    priorityRules: {
      p1Naf: ['47.11F', '47.11D'],
      p1Keywords: [
        'hypermarché',
        'supermarché',
        'leclerc',
        'auchan',
        'carrefour',
        'intermarché',
        'super u',
        'hyper u',
        'système u',
        'cora',
        'lidl',
        'aldi',
        'grand frais',
        'match',
        'monoprix',
        'casino',
      ],
      p1OsmTags: ['["shop"="supermarket"]'],
      p2Naf: ['47.11B', '47.11C', '47.29Z'],
      p2Keywords: [
        'supérette',
        'bio',
        'biocoop',
        'naturalia',
        'la vie claire',
        'picard',
        'thiriet',
        'épicerie',
        'alimentation',
        'franprix',
        'carrefour city',
        'carrefour express',
        'petit casino',
        'spar',
        'vival',
        'proxi',
        'utopie',
      ],
      p2OsmTags: [
        '["shop"="convenience"]',
        '["shop"="organic"]',
        '["shop"="frozen_food"]',
      ],
      p3Naf: ['10.71C', '47.21Z', '47.22Z', '47.23Z', '47.24Z', '47.25Z'],
      p3Keywords: [
        'boulangerie',
        'pâtisserie',
        'boucherie',
        'charcuterie',
        'primeur',
        'fromagerie',
        'caviste',
      ],
      p3OsmTags: [
        '["shop"="bakery"]',
        '["shop"="butcher"]',
        '["shop"="greengrocer"]',
        '["shop"="cheese"]',
        '["shop"="wine"]',
        '["shop"="deli"]',
        '["shop"="Deli"]',
      ],
    },
  },
  {
    id: 'magasins-retail',
    name: 'Magasins & Commerces de détail',
    description:
      'Grands magasins, grandes surfaces spécialisées (bricolage, sport, meuble, électroménager), boutiques mode/optique/tech et commerces de proximité.',
    icon: 'Store',
    defaultRadiusKm: 10,
    nafCodes: [
      '47.19A',
      '47.19B',
      '47.52A',
      '47.52B',
      '47.64Z',
      '47.59A',
      '47.54Z',
      '47.71Z',
      '47.72A',
      '47.78A',
      '47.41Z',
      '47.42Z',
      '47.59B',
      '47.61Z',
      '47.76Z',
      '47.77Z',
      '47.78C',
    ],
    osmQueries: [
      '["shop"="department_store"]',
      '["shop"="doityourself"]',
      '["shop"="mall"]',
      '["shop"="sports"]',
      '["shop"="furniture"]',
      '["shop"="garden_centre"]',
      '["shop"="clothes"]',
      '["shop"="shoes"]',
      '["shop"="optician"]',
      '["shop"="electronics"]',
      '["shop"="computer"]',
      '["shop"="books"]',
      '["shop"="florist"]',
      '["shop"="jewelry"]',
      '["shop"="gift"]',
    ],
    googleQueries: [
      'magasin bricolage sport ameublement électroménager',
      'boutique prêt-à-porter opticien informatique',
      'librairie fleuriste bijouterie décoration',
    ],
    priorityLabels: {
      p1: 'Grands magasins & GSS (Brico, Sport, Meuble)',
      p2: 'Boutiques spécialisées (Mode, Optique, Tech)',
      p3: 'Commerces de proximité (Librairie, Fleurs, Déco)',
    },
    priorityRules: {
      p1Naf: ['47.19A', '47.19B', '47.52A', '47.52B', '47.64Z', '47.59A', '47.54Z'],
      p1Keywords: [
        'decathlon',
        'intersport',
        'leroy merlin',
        'castorama',
        'brico dépôt',
        'mr bricolage',
        'ikea',
        'but',
        'conforama',
        'boulanger',
        'darty',
        'fnac',
        'jardiland',
        'truffaut',
        'gamm vert',
      ],
      p1OsmTags: [
        '["shop"="department_store"]',
        '["shop"="doityourself"]',
        '["shop"="mall"]',
        '["shop"="sports"]',
        '["shop"="furniture"]',
        '["shop"="garden_centre"]',
      ],
      p2Naf: ['47.71Z', '47.72A', '47.78A', '47.41Z', '47.42Z', '47.59B'],
      p2Keywords: [
        'habillement',
        'vêtements',
        'chaussures',
        'opticien',
        'optique',
        'informatique',
        'téléphonie',
      ],
      p2OsmTags: [
        '["shop"="clothes"]',
        '["shop"="shoes"]',
        '["shop"="optician"]',
        '["shop"="electronics"]',
        '["shop"="computer"]',
      ],
      p3Naf: ['47.61Z', '47.76Z', '47.77Z', '47.78C'],
      p3Keywords: [
        'librairie',
        'fleuriste',
        'bijouterie',
        'horlogerie',
        'cadeaux',
      ],
      p3OsmTags: [
        '["shop"="books"]',
        '["shop"="florist"]',
        '["shop"="jewelry"]',
        '["shop"="gift"]',
      ],
    },
  },
  {
    id: 'chr-restauration',
    name: 'Restaurants, Cafés & Hôtels (CHR)',
    description:
      'Restaurants traditionnels, brasseries, hôtels, restauration rapide, traiteurs, bars, cafés et salons de thé.',
    icon: 'UtensilsCrossed',
    defaultRadiusKm: 5,
    nafCodes: ['56.10A', '55.10Z', '56.10C', '56.21Z', '56.30Z'],
    osmQueries: [
      '["amenity"="restaurant"]',
      '["tourism"="hotel"]',
      '["amenity"="fast_food"]',
      '["amenity"="cafe"]',
      '["amenity"="bar"]',
      '["amenity"="pub"]',
    ],
    googleQueries: [
      'restaurant brasserie hôtel',
      'restauration rapide pizzeria traiteur',
      'café bar salon de thé',
    ],
    priorityLabels: {
      p1: 'Restaurants traditionnels, Brasseries & Hôtels',
      p2: 'Restauration rapide & Traiteurs',
      p3: 'Bars, Cafés & Salons de thé',
    },
    priorityRules: {
      p1Naf: ['56.10A', '55.10Z'],
      p1Keywords: ['restaurant', 'brasserie', 'auberge', 'bistrot', 'hôtel'],
      p1OsmTags: ['["amenity"="restaurant"]', '["tourism"="hotel"]'],
      p2Naf: ['56.10C', '56.21Z'],
      p2Keywords: [
        'restauration rapide',
        'fast-food',
        'burger',
        'pizzeria',
        'sushi',
        'kebab',
        'snack',
        'traiteur',
        'sandwicherie',
      ],
      p2OsmTags: ['["amenity"="fast_food"]'],
      p3Naf: ['56.30Z'],
      p3Keywords: ['bar', 'café', 'salon de thé', 'pub'],
      p3OsmTags: ['["amenity"="cafe"]', '["amenity"="bar"]', '["amenity"="pub"]'],
    },
  },
  {
    id: 'auto-mobilite',
    name: 'Automobile, Garages & Mobilité',
    description:
      'Concessions automobiles, grands garages, réparation, centres auto, contrôle technique, motos, cycles et stations.',
    icon: 'Car',
    defaultRadiusKm: 10,
    nafCodes: [
      '45.11Z',
      '45.20A',
      '45.20B',
      '45.32Z',
      '71.20A',
      '45.40Z',
      '47.30Z',
    ],
    osmQueries: [
      '["shop"="car"]',
      '["shop"="car_repair"]',
      '["shop"="car_parts"]',
      '["shop"="tyres"]',
      '["shop"="motorcycle"]',
      '["shop"="bicycle"]',
      '["amenity"="fuel"]',
      '["amenity"="car_wash"]',
    ],
    googleQueries: [
      'concessionnaire automobile garage',
      'centre auto carrosserie contrôle technique',
      'magasin moto vélo station lavage',
    ],
    priorityLabels: {
      p1: 'Concessions auto & Grands garages',
      p2: 'Réparation, Centres auto & Contrôle technique',
      p3: 'Motos, Cycles, Stations & Lavage',
    },
    priorityRules: {
      p1Naf: ['45.11Z', '45.20A'],
      p1Keywords: [
        'concession',
        'concessionnaire',
        'automobile',
        'garage',
        'renault',
        'peugeot',
        'citroën',
        'volkswagen',
        'audi',
        'bmw',
        'mercedes',
        'toyota',
        'ford',
      ],
      p1OsmTags: ['["shop"="car"]'],
      p2Naf: ['45.20B', '45.32Z', '71.20A'],
      p2Keywords: [
        'carrosserie',
        'centre auto',
        'norauto',
        'feu vert',
        'midas',
        'speedy',
        'euromaster',
        'contrôle technique',
        'dekra',
        'securitest',
        'autosur',
        'pare-brise',
        'carglass',
      ],
      p2OsmTags: [
        '["shop"="car_repair"]',
        '["shop"="car_parts"]',
        '["shop"="tyres"]',
      ],
      p3Naf: ['45.40Z', '47.30Z'],
      p3Keywords: [
        'moto',
        'scooter',
        'cycle',
        'vélo',
        'station-service',
        'lavage auto',
      ],
      p3OsmTags: [
        '["shop"="motorcycle"]',
        '["shop"="bicycle"]',
        '["amenity"="fuel"]',
        '["amenity"="car_wash"]',
      ],
    },
  },
  {
    id: 'immobilier-habitat',
    name: 'Immobilier, Architecture & Habitat',
    description:
      'Agences immobilières, syndics, promoteurs, architectes, maîtres d’œuvre, courtiers, cuisinistes, menuiseries et paysagistes.',
    icon: 'Building2',
    defaultRadiusKm: 5,
    nafCodes: [
      '68.31Z',
      '41.10A',
      '68.10Z',
      '68.32A',
      '71.11Z',
      '71.12B',
      '66.19B',
      '43.32A',
      '43.32B',
      '81.30Z',
      '43.33Z',
      '43.34Z',
    ],
    osmQueries: [
      '["office"="estate_agent"]',
      '["office"="architect"]',
      '["office"="financial_advisor"]',
      '["shop"="kitchen"]',
      '["craft"="carpenter"]',
    ],
    googleQueries: [
      'agence immobilière promoteur syndic',
      'architecte maître d’œuvre courtier immobilier',
      'cuisiniste menuiserie paysagiste',
    ],
    priorityLabels: {
      p1: 'Agences immobilières & Promoteurs',
      p2: 'Architectes, Maîtres d’œuvre & Courtiers',
      p3: 'Cuisinistes, Menuiseries & Paysagistes',
    },
    priorityRules: {
      p1Naf: ['68.31Z', '41.10A', '68.10Z', '68.32A'],
      p1Keywords: [
        'agence immobilière',
        'immobilier',
        'syndic',
        'promoteur',
        'orpi',
        'century 21',
        'laforêt',
        'guy hoquet',
        'stéphane plaza',
        'foncia',
        'nexity',
      ],
      p1OsmTags: ['["office"="estate_agent"]'],
      p2Naf: ['71.11Z', '71.12B', '66.19B'],
      p2Keywords: [
        'architecte',
        "maître d'œuvre",
        "bureau d'études",
        'ingénierie',
        'courtier',
        'diagnostiqueur',
      ],
      p2OsmTags: ['["office"="architect"]', '["office"="financial_advisor"]'],
      p3Naf: ['43.32A', '43.32B', '81.30Z', '43.33Z', '43.34Z'],
      p3Keywords: [
        'cuisiniste',
        'cuisine',
        'menuiserie',
        'fenêtres',
        'véranda',
        'paysagiste',
        'rénovation',
      ],
      p3OsmTags: ['["shop"="kitchen"]', '["craft"="carpenter"]'],
    },
  },
  {
    id: 'beaute-soins',
    name: 'Beauté, Coiffure & Esthétique',
    description:
      'Instituts de beauté, spas, centres esthétiques, salons de coiffure, parfumeries, barbiers et ongleries.',
    icon: 'Sparkles',
    defaultRadiusKm: 5,
    nafCodes: ['96.02B', '96.04Z', '96.02A', '47.75Z'],
    osmQueries: [
      '["shop"="beauty"]',
      '["leisure"="spa"]',
      '["shop"="hairdresser"]',
      '["shop"="perfumery"]',
    ],
    googleQueries: [
      'institut de beauté spa centre esthétique',
      'salon de coiffure coiffeur',
      'parfumerie barbier onglerie',
    ],
    priorityLabels: {
      p1: 'Instituts de beauté, Spas & Centres esthétiques',
      p2: 'Salons de coiffure',
      p3: 'Parfumeries, Barbiers & Ongleries',
    },
    priorityRules: {
      p1Naf: ['96.02B', '96.04Z'],
      p1Keywords: [
        'institut de beauté',
        'esthétique',
        'spa',
        'soins visage',
        'épilation',
        'yves rocher',
        'body minute',
      ],
      p1OsmTags: ['["shop"="beauty"]', '["leisure"="spa"]'],
      p2Naf: ['96.02A'],
      p2Keywords: [
        'coiffure',
        'coiffeur',
        'salon de coiffure',
        'franck provost',
        'jean louis david',
        'dessange',
        'saint algue',
      ],
      p2OsmTags: ['["shop"="hairdresser"]'],
      p3Naf: ['47.75Z'],
      p3Keywords: [
        'parfumerie',
        'sephora',
        'nocibé',
        'marionnaud',
        'barbier',
        'barber',
        'onglerie',
        'prothésiste ongulaire',
      ],
      p3OsmTags: ['["shop"="perfumery"]'],
    },
  },
];

export function getAllTargetProfiles(customProfiles?: TargetProfile[]): TargetProfile[] {
  return [...BUILTIN_TARGET_PROFILES, ...(customProfiles ?? [])];
}

export function getTargetProfileById(
  profileId?: string,
  customProfiles?: TargetProfile[]
): TargetProfile {
  const all = getAllTargetProfiles(customProfiles);
  if (profileId) {
    const found = all.find((p) => p.id === profileId);
    if (found) {
      return found;
    }
  }
  return BUILTIN_TARGET_PROFILES[0];
}

/**
 * Classifieur haute précision d'origine pour le profil `sante-sport`.
 */
function classifySanteSportCandidate(params: {
  name: string;
  rawHints?: string;
  nafCode?: string;
  osmTags?: Record<string, string>;
}): { category: string; priority: Priority } {
  const rawNormalized = `${params.name} ${params.rawHints ?? ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const naf = params.nafCode?.toUpperCase().trim();
  const tags = params.osmTags ?? {};

  const hasAny = (keywords: string[]): boolean =>
    keywords.some((kw) => rawNormalized.includes(kw));
  const hasWord = (word: string): boolean =>
    new RegExp(`\\b${word}\\b`, 'i').test(rawNormalized);

  let category = 'Santé / Sport';

  if (
    hasAny(['dietet', 'nutrit']) ||
    tags.healthcare === 'dietitian' ||
    tags.healthcare === 'nutritionist'
  ) {
    category = 'Diététicien';
  } else if (
    hasAny([
      'maison de sante',
      'pole sante',
      'pole medical',
      'centre de sante',
      'centre medical',
      'maison medicale',
      'maison pluriprofessionnelle',
    ]) ||
    hasWord('msp') ||
    tags.amenity === 'clinic' ||
    tags.healthcare === 'centre'
  ) {
    category = 'MSP / Centre de santé';
  } else if (
    hasAny([
      'coach sportif',
      'coaching',
      'personal trainer',
      'preparation physique',
      'sport-sante',
      'sport sante',
      'activite physique adaptee',
    ]) ||
    hasWord('eapa')
  ) {
    category = 'Coach sportif';
  } else if (
    hasAny([
      'salle de sport',
      'fitness',
      'crossfit',
      'basic-fit',
      'basic fit',
      'keepcool',
      'keep cool',
      'orange bleue',
      'musculation',
      'remise en forme',
      'culture physique',
    ]) ||
    naf === '93.13Z' ||
    tags.leisure === 'fitness_centre' ||
    tags.sport === 'fitness' ||
    tags.sport === 'crossfit'
  ) {
    category = 'Salle de sport';
  } else if (
    hasAny(['kinesitherap', 'masseur', 'reeducation', 'kine du sport']) ||
    hasWord('kine') ||
    naf === '86.90E' ||
    tags.healthcare === 'physiotherapist'
  ) {
    category = 'Kinésithérapeute';
  } else if (
    hasAny(['osteopath', 'chiropract']) ||
    hasWord('osteo') ||
    tags.healthcare === 'osteopath'
  ) {
    category = 'Ostéopathe';
  } else if (
    hasAny(['medecin', 'docteur', 'generaliste', 'cardiolog', 'endocrinolog']) ||
    hasWord('dr') ||
    naf === '86.21Z' ||
    tags.healthcare === 'doctor' ||
    tags.amenity === 'doctors'
  ) {
    category = 'Médecin';
  } else if (
    hasAny([
      'sophrolog',
      'naturopat',
      'yoga',
      'pilates',
      'bien-etre',
      'bien etre',
      'massage',
      'shiatsu',
      'hypnose',
      'relaxation',
    ]) ||
    naf === '96.04Z'
  ) {
    category = 'Bien-être';
  } else if (naf === '85.51Z' || tags.leisure === 'sports_centre') {
    category = 'Studio / Enseignement sportif';
  } else if (naf === '86.90F') {
    category = 'Santé / Paramédical';
  }

  const textWithCat = `${rawNormalized} ${category}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const matchAny = (keywords: string[]): boolean =>
    keywords.some((kw) => textWithCat.includes(kw));
  const matchWord = (word: string): boolean =>
    new RegExp(`\\b${word}\\b`, 'i').test(textWithCat);

  if (
    matchAny([
      'dietet',
      'nutrit',
      'sport-sante',
      'sport sante',
      'salle de sport',
      'fitness',
      'crossfit',
      'basic-fit',
      'basic fit',
      'keepcool',
      'keep cool',
      'orange bleue',
      'coaching',
      'coach sportif',
      'musculation',
      'kine du sport',
      'kinesitherapeute du sport',
    ]) ||
    naf === '93.13Z' ||
    tags.leisure === 'fitness_centre' ||
    tags.sport === 'fitness' ||
    tags.sport === 'crossfit' ||
    tags.healthcare === 'dietitian' ||
    tags.healthcare === 'nutritionist'
  ) {
    return { category, priority: 1 };
  }

  if (
    matchAny([
      'maison de sante',
      'pole sante',
      'centre medical',
      'centre de sante',
      'maison medicale',
      'kinesitherap',
      'masseur',
      'osteopath',
      'activite physique adaptee',
    ]) ||
    matchWord('msp') ||
    matchWord('kine') ||
    matchWord('osteo') ||
    matchWord('eapa') ||
    naf === '86.90E' ||
    tags.healthcare === 'physiotherapist' ||
    tags.healthcare === 'osteopath' ||
    tags.amenity === 'clinic' ||
    tags.healthcare === 'centre'
  ) {
    return { category, priority: 2 };
  }

  if (
    matchAny([
      'medecin',
      'docteur',
      'generaliste',
      'sophrolog',
      'naturopat',
      'yoga',
      'pilates',
      'bien-etre',
      'bien etre',
      'massage',
      'shiatsu',
      'hypnose',
    ]) ||
    matchWord('dr') ||
    naf === '86.21Z' ||
    naf === '96.04Z' ||
    tags.healthcare === 'doctor' ||
    tags.amenity === 'doctors'
  ) {
    return { category, priority: 3 };
  }

  if (naf === '86.90F') {
    return { category, priority: 2 };
  }

  return { category, priority: 3 };
}

/**
 * Détermine une catégorie métier claire en français selon le profil intégré.
 */
function inferBuiltinCategory(
  profileId: string,
  normalizedText: string,
  naf: string | undefined,
  tags: Record<string, string>,
  fallbackPriority: Priority
): string {
  const hasKw = (kws: string[]) =>
    kws.some((k) => matchesKeywordInNormalizedText(normalizedText, k));
  const shop = (tags.shop ?? '').toLowerCase();
  const amenity = (tags.amenity ?? '').toLowerCase();
  const tourism = (tags.tourism ?? '').toLowerCase();
  const office = (tags.office ?? '').toLowerCase();
  const craft = (tags.craft ?? '').toLowerCase();
  const leisure = (tags.leisure ?? '').toLowerCase();

  switch (profileId) {
    case 'grandes-surfaces': {
      if (
        hasKw(['carrefour city', 'carrefour express', 'carrefour contact', 'petit casino', 'franprix', 'spar', 'vival', 'proxi', 'superette', 'utopie']) ||
        shop === 'convenience' ||
        naf === '47.11B'
      ) {
        return 'Supérette / Proximité';
      }
      if (
        hasKw(['biocoop', 'naturalia', 'la vie claire', 'bio']) ||
        shop === 'organic'
      ) {
        return 'Magasin Bio';
      }
      if (
        hasKw(['picard', 'thiriet', 'surgele']) ||
        shop === 'frozen_food' ||
        naf === '47.11C'
      ) {
        return 'Surgelés';
      }
      if (
        hasKw(['boulangerie', 'patisserie']) ||
        shop === 'bakery' ||
        naf === '10.71C' ||
        naf === '47.24Z'
      ) {
        return 'Boulangerie / Pâtisserie';
      }
      if (
        hasKw(['boucherie', 'charcuterie']) ||
        shop === 'butcher' ||
        naf === '47.22Z'
      ) {
        return 'Boucherie / Charcuterie';
      }
      if (
        hasKw(['primeur', 'fromagerie', 'caviste']) ||
        ['greengrocer', 'cheese', 'wine', 'deli'].includes(shop) ||
        ['47.21Z', '47.23Z', '47.25Z'].includes(naf ?? '')
      ) {
        return 'Primeur / Fromagerie / Caviste';
      }
      if (fallbackPriority === 1) return 'Supermarché / Hypermarché';
      if (fallbackPriority === 2) return 'Supérette / Bio';
      return 'Alimentaire spécialisé';
    }

    case 'magasins-retail': {
      if (
        hasKw(['leroy merlin', 'castorama', 'brico depot', 'mr bricolage', 'jardiland', 'truffaut', 'gamm vert', 'bricolage', 'jardinerie']) ||
        shop === 'doityourself' ||
        shop === 'garden_centre' ||
        naf === '47.52A' ||
        naf === '47.52B'
      ) {
        return 'Bricolage / Jardinerie';
      }
      if (
        hasKw(['decathlon', 'intersport']) ||
        shop === 'sports' ||
        naf === '47.64Z'
      ) {
        return 'Magasin de sport';
      }
      if (
        hasKw(['ikea', 'but', 'conforama', 'boulanger', 'darty', 'fnac']) ||
        shop === 'furniture' ||
        naf === '47.59A' ||
        naf === '47.54Z'
      ) {
        return 'Meuble / Électroménager';
      }
      if (
        shop === 'department_store' ||
        shop === 'mall' ||
        naf === '47.19A' ||
        naf === '47.19B'
      ) {
        return 'Grand magasin / GSS';
      }
      if (
        hasKw(['opticien', 'optique']) ||
        shop === 'optician' ||
        naf === '47.78A'
      ) {
        return 'Opticien';
      }
      if (
        hasKw(['informatique', 'telephonie']) ||
        shop === 'electronics' ||
        shop === 'computer' ||
        naf === '47.41Z' ||
        naf === '47.42Z'
      ) {
        return 'High-Tech / Téléphonie';
      }
      if (
        hasKw(['habillement', 'vetements', 'chaussures']) ||
        shop === 'clothes' ||
        shop === 'shoes' ||
        naf === '47.71Z' ||
        naf === '47.72A'
      ) {
        return 'Mode / Chaussures';
      }
      if (
        hasKw(['fleuriste']) ||
        shop === 'florist' ||
        naf === '47.76Z'
      ) {
        return 'Fleuriste';
      }
      if (
        hasKw(['librairie']) ||
        shop === 'books' ||
        naf === '47.61Z'
      ) {
        return 'Librairie';
      }
      if (
        hasKw(['bijouterie', 'horlogerie']) ||
        shop === 'jewelry' ||
        naf === '47.77Z'
      ) {
        return 'Bijouterie / Horlogerie';
      }
      if (fallbackPriority === 1) return 'Grand magasin / GSS';
      if (fallbackPriority === 2) return 'Boutique spécialisée';
      return 'Commerce de proximité';
    }

    case 'chr-restauration': {
      if (hasKw(['hotel']) || tourism === 'hotel' || naf === '55.10Z') {
        return 'Hôtel';
      }
      if (hasKw(['traiteur']) || naf === '56.21Z') {
        return 'Traiteur';
      }
      if (
        hasKw(['restauration rapide', 'fast food', 'burger', 'pizzeria', 'sushi', 'kebab', 'snack', 'sandwicherie']) ||
        amenity === 'fast_food' ||
        naf === '56.10C'
      ) {
        return 'Restauration rapide';
      }
      if (
        hasKw(['bar', 'cafe', 'salon de the', 'pub']) ||
        ['cafe', 'bar', 'pub'].includes(amenity) ||
        naf === '56.30Z'
      ) {
        return 'Café / Bar';
      }
      return 'Restaurant / Hôtel';
    }

    case 'auto-mobilite': {
      if (hasKw(['controle technique', 'dekra', 'securitest', 'autosur']) || naf === '71.20A') {
        return 'Contrôle technique';
      }
      if (
        hasKw(['carrosserie', 'centre auto', 'norauto', 'feu vert', 'midas', 'speedy', 'euromaster', 'pare brise', 'carglass']) ||
        ['car_repair', 'car_parts', 'tyres'].includes(shop) ||
        naf === '45.20B' ||
        naf === '45.32Z'
      ) {
        return 'Centre auto / Réparation';
      }
      if (
        hasKw(['moto', 'scooter', 'cycle', 'velo']) ||
        ['motorcycle', 'bicycle'].includes(shop) ||
        naf === '45.40Z'
      ) {
        return 'Moto / Cycle';
      }
      if (
        hasKw(['station service', 'lavage auto']) ||
        ['fuel', 'car_wash'].includes(amenity) ||
        naf === '47.30Z'
      ) {
        return 'Station-service / Lavage';
      }
      return 'Concession / Garage auto';
    }

    case 'immobilier-habitat': {
      if (hasKw(['promoteur']) || naf === '41.10A') {
        return 'Promoteur immobilier';
      }
      if (
        hasKw(['agence immobiliere', 'immobilier', 'syndic', 'orpi', 'century 21', 'laforet', 'guy hoquet', 'stephane plaza', 'foncia', 'nexity']) ||
        office === 'estate_agent' ||
        ['68.31Z', '68.10Z', '68.32A'].includes(naf ?? '')
      ) {
        return 'Agence immobilière';
      }
      if (
        hasKw(['courtier', 'diagnostiqueur']) ||
        office === 'financial_advisor' ||
        naf === '66.19B'
      ) {
        return 'Courtier / Diagnostic';
      }
      if (
        hasKw(['architecte', 'maitre d oeuvre', 'bureau d etudes', 'ingenierie']) ||
        office === 'architect' ||
        naf === '71.11Z' ||
        naf === '71.12B'
      ) {
        return 'Architecte / Maître d’œuvre';
      }
      if (hasKw(['paysagiste']) || naf === '81.30Z') {
        return 'Paysagiste';
      }
      return 'Cuisiniste / Menuiserie';
    }

    case 'beaute-soins': {
      if (
        hasKw(['barbier', 'barber'])
      ) {
        return 'Barbier';
      }
      if (hasKw(['onglerie', 'prothesiste ongulaire'])) {
        return 'Onglerie';
      }
      if (
        hasKw(['parfumerie', 'sephora', 'nocibe', 'marionnaud']) ||
        shop === 'perfumery' ||
        naf === '47.75Z'
      ) {
        return 'Parfumerie';
      }
      if (
        hasKw(['coiffure', 'coiffeur', 'salon de coiffure', 'franck provost', 'jean louis david', 'dessange', 'saint algue']) ||
        shop === 'hairdresser' ||
        naf === '96.02A'
      ) {
        return 'Salon de coiffure';
      }
      if (leisure === 'spa' || hasKw(['spa'])) {
        return 'Spa / Bien-être';
      }
      return 'Institut de beauté';
    }

    default:
      return 'Établissement ciblé';
  }
}

function inferCustomCategory(
  profile: TargetProfile,
  normalizedText: string,
  osmTags?: Record<string, string>
): string {
  const tags = osmTags ?? {};
  if (tags.amenity === 'pharmacy') return 'Pharmacie';
  if (tags.amenity === 'veterinary') return 'Vétérinaire';
  if (tags.shop === 'bakery' || tags.shop === 'pastry') return 'Boulangerie / Pâtisserie';
  if (tags.amenity === 'bank') return 'Banque';
  if (tags.office === 'insurance') return 'Assurance';
  if (tags.amenity === 'childcare' || tags.amenity === 'kindergarten') return 'Crèche / Petite enfance';
  if (tags.amenity === 'school') return 'École / Formation';
  if (tags.office === 'lawyer') return 'Avocat';
  if (tags.office === 'notary') return 'Notaire';
  if (tags.office === 'accountant') return 'Expert-comptable';
  if (tags.amenity === 'dentist' || tags.healthcare === 'dentist') return 'Cabinet dentaire';
  if (tags.healthcare === 'laboratory') return 'Laboratoire d’analyses';
  if (tags.shop === 'optician') return 'Opticien';
  if (tags.shop === 'florist') return 'Fleuriste';
  if (tags.craft === 'electrician') return 'Électricien';
  if (tags.craft === 'plumber') return 'Plombier / Chauffagiste';
  if (tags.shop === 'dry_cleaning' || tags.shop === 'laundry') return 'Pressing / Laverie';
  if (tags.shop === 'funeral_directors') return 'Pompes funèbres';

  // Chercher si un mot-clé P1/P2/P3 spécifique peut enrichir le libellé, sinon utiliser le nom du profil
  const cleanName = profile.name.replace(/^Cible\s*:\s*/i, '').trim();
  if (cleanName && cleanName.length <= 42) {
    return cleanName;
  }
  return normalizedText ? cleanName.slice(0, 42) : 'Activité ciblée';
}

/**
 * Classifie un candidat (catégorie métier en français + priorité P1 / P2 / P3)
 * pour n'importe quel profil cible (intégré ou personnalisé).
 */
export function classifyCandidateForProfile(
  profile: TargetProfile,
  params: {
    name: string;
    rawHints?: string;
    nafCode?: string;
    osmTags?: Record<string, string>;
    employeeBracket?: string | null;
    hasContactInfo?: boolean;
  }
): { category: string; priority: Priority } {
  if (profile.id === 'sante-sport') {
    return classifySanteSportCandidate(params);
  }

  const normalizedText = normalizeProfileText(`${params.name} ${params.rawHints ?? ''}`);
  const naf = params.nafCode?.toUpperCase().trim();
  const tags = params.osmTags ?? {};
  const rules = profile.priorityRules ?? {};

  // --- Logique dédiée aux profils personnalisés (isCustom) ---
  if (profile.isCustom) {
    const category = inferCustomCategory(profile, normalizedText, tags);

    const allKeywords = [
      ...(rules.p1Keywords ?? []),
      ...(rules.p2Keywords ?? []),
      ...(profile.customQuery
        ? profile.customQuery
            .split(/[,;/+&]|\bet\b|\bou\b/i)
            .map((s) => s.trim())
            .filter((s) => s.length >= 3)
        : []),
    ];

    const hasDirectKeywordMatch =
      allKeywords.some((kw) => matchesKeywordInNormalizedText(normalizedText, kw)) ||
      matchesOsmRule(tags, rules.p1OsmTags) ||
      matchesOsmRule(tags, rules.p2OsmTags);

    const bracket = params.employeeBracket?.trim() ?? '';
    const hasSignificantStaff = SIGNIFICANT_EMPLOYEE_BRACKETS.has(bracket);
    const hasConfirmedPresence =
      Boolean(params.hasContactInfo) ||
      (Object.keys(tags).length > 0 && Boolean(params.name?.trim()) && Boolean(params.hasContactInfo));

    // P1 : correspondance directe du mot-clé dans l'enseigne/catégorie ET (effectif >= 10 OU présence OSM/Google avec contact)
    if (hasDirectKeywordMatch && (hasSignificantStaff || hasConfirmedPresence)) {
      return { category, priority: 1 };
    }

    const p1NafSet = new Set((rules.p1Naf ?? []).map((c) => c.toUpperCase()));
    const p2NafSet = new Set((rules.p2Naf ?? []).map((c) => c.toUpperCase()));
    const p3NafSet = new Set((rules.p3Naf ?? []).map((c) => c.toUpperCase()));

    // Si effectif >= 10 sur le code NAF cœur de cible -> P1 également pertinent si l'enseigne est explicite
    if (naf && p1NafSet.has(naf) && hasSignificantStaff) {
      return { category, priority: 1 };
    }

    // P2 : code NAF principal correspondant à l'activité recherchée ou établissement actif standard de la catégorie
    if (
      (naf && (p1NafSet.has(naf) || p2NafSet.has(naf))) ||
      hasDirectKeywordMatch ||
      matchesOsmRule(tags, profile.osmQueries)
    ) {
      return { category, priority: 2 };
    }

    // P3 : codes NAF secondaires/connexes ou micro-structures sans enseigne commerciale claire
    if (naf && p3NafSet.has(naf)) {
      return { category, priority: 3 };
    }

    return { category, priority: 3 };
  }

  // --- Logique pour les 6 autres profils métiers intégrés ---
  const matchRuleLevel = (
    ruleNafs?: string[],
    ruleKeywords?: string[],
    ruleOsm?: string[]
  ): boolean => {
    if (naf && ruleNafs?.some((c) => c.toUpperCase() === naf)) {
      return true;
    }
    if (matchesOsmRule(tags, ruleOsm)) {
      return true;
    }
    if (
      ruleKeywords?.some((kw) => matchesKeywordInNormalizedText(normalizedText, kw))
    ) {
      return true;
    }
    return false;
  };

  // Cas particulier grandes-surfaces : éviter que "Carrefour City / Express" ou "Petit Casino" matchent "Carrefour" / "Casino" en P1
  let priority: Priority = 3;
  if (
    profile.id === 'grandes-surfaces' &&
    [
      'carrefour city',
      'carrefour express',
      'carrefour contact',
      'carrefour montagne',
      'petit casino',
      'casino shop',
    ].some((sub) => matchesKeywordInNormalizedText(normalizedText, sub))
  ) {
    priority = 2;
  } else if (matchRuleLevel(rules.p1Naf, rules.p1Keywords, rules.p1OsmTags)) {
    priority = 1;
  } else if (matchRuleLevel(rules.p2Naf, rules.p2Keywords, rules.p2OsmTags)) {
    priority = 2;
  } else if (matchRuleLevel(rules.p3Naf, rules.p3Keywords, rules.p3OsmTags)) {
    priority = 3;
  } else {
    priority = 3;
  }

  const category = inferBuiltinCategory(
    profile.id,
    normalizedText,
    naf,
    tags,
    priority
  );

  return { category, priority };
}
