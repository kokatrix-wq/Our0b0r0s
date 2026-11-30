import type { TargetPriorityLabels, TargetProfile } from '@/types';
import { BUILTIN_TARGET_PROFILES, normalizeProfileText } from './targetProfiles';

const SIRENE_SEARCH_URL = 'https://recherche-entreprises.api.gouv.fr/search';

interface ActivityDictionaryEntry {
  id: string;
  label: string;
  icon: string;
  defaultRadiusKm: number;
  triggers: string[];
  p1Naf: string[];
  p2Naf: string[];
  p3Naf: string[];
  p1OsmTags: string[];
  p2OsmTags?: string[];
  keywords: string[];
  priorityLabels: TargetPriorityLabels;
}

const LOCAL_ACTIVITY_DICTIONARY: ActivityDictionaryEntry[] = [
  {
    id: 'pharmacie',
    label: 'Pharmacie & Parapharmacie',
    icon: 'Pill',
    defaultRadiusKm: 5,
    triggers: ['pharmacie', 'pharmacies', 'pharmacien', 'parapharmacie', 'officine'],
    p1Naf: ['47.73Z'],
    p2Naf: ['47.74Z'],
    p3Naf: [],
    p1OsmTags: ['["amenity"="pharmacy"]'],
    keywords: ['pharmacie', 'parapharmacie', 'officine'],
    priorityLabels: {
      p1: ' Grandes pharmacies & Officines principales',
      p2: 'Pharmacies de quartier & Parapharmacies',
      p3: 'Matériel médical & Activités connexes',
    },
  },
  {
    id: 'veterinaire',
    label: 'Vétérinaire & Soins animaux',
    icon: 'Stethoscope',
    defaultRadiusKm: 8,
    triggers: [
      'veterinaire',
      'veterinaires',
      'clinique veterinaire',
      'animaux',
      'animalerie',
      'toilettage',
    ],
    p1Naf: ['75.00Z'],
    p2Naf: ['47.76Z'],
    p3Naf: ['96.09Z'],
    p1OsmTags: ['["amenity"="veterinary"]'],
    p2OsmTags: ['["shop"="pet"]'],
    keywords: ['vétérinaire', 'clinique vétérinaire', 'animalerie', 'soins animaux'],
    priorityLabels: {
      p1: 'Cliniques & Cabinets vétérinaires majeurs',
      p2: 'Vétérinaires libéraux & Animaleries',
      p3: 'Services animaliers & Toilettage',
    },
  },
  {
    id: 'boulangerie',
    label: 'Boulangerie, Pâtisserie & Chocolaterie',
    icon: 'Croissant',
    defaultRadiusKm: 5,
    triggers: [
      'boulangerie',
      'boulangeries',
      'boulanger',
      'patisserie',
      'patisseries',
      'patissier',
      'chocolaterie',
      'chocolatier',
      'confiserie',
    ],
    p1Naf: ['10.71C', '10.71D'],
    p2Naf: ['47.24Z'],
    p3Naf: ['10.82Z'],
    p1OsmTags: ['["shop"="bakery"]', '["shop"="pastry"]'],
    p2OsmTags: ['["shop"="confectionery"]', '["shop"="chocolate"]'],
    keywords: ['boulangerie', 'pâtisserie', 'artisan boulanger', 'chocolaterie', 'confiserie'],
    priorityLabels: {
      p1: 'Boulangeries-Pâtisseries & Enseignes établies',
      p2: 'Artisans boulangers, Pâtissiers & Chocolatiers',
      p3: 'Dépôts de pain & Confiseries connexes',
    },
  },
  {
    id: 'banque-assurance',
    label: 'Banque, Assurance & Finance',
    icon: 'Landmark',
    defaultRadiusKm: 5,
    triggers: [
      'banque',
      'banques',
      'assurance',
      'assurances',
      'assureur',
      'mutuelle',
      'courtier assurance',
      'finance',
      'gestion de patrimoine',
    ],
    p1Naf: ['64.19Z', '65.12Z'],
    p2Naf: ['66.22Z', '66.19B'],
    p3Naf: ['65.11Z', '66.21Z'],
    p1OsmTags: ['["amenity"="bank"]', '["office"="insurance"]'],
    keywords: ['banque', 'agence bancaire', 'assurance', 'mutuelle', 'courtier', 'patrimoine'],
    priorityLabels: {
      p1: 'Agences bancaires & Compagnies d’assurance',
      p2: 'Agents généraux, Courtiers & Mutuelles',
      p3: 'Conseil financier & Gestion de patrimoine',
    },
  },
  {
    id: 'creche-ecole',
    label: 'Crèche, École & Formation',
    icon: 'GraduationCap',
    defaultRadiusKm: 6,
    triggers: [
      'creche',
      'creches',
      'micro creche',
      'petite enfance',
      'ecole',
      'ecoles',
      'college',
      'lycee',
      'organisme de formation',
      'centre de formation',
      'formation',
    ],
    p1Naf: ['88.91A', '85.59A'],
    p2Naf: ['85.10Z', '85.20Z', '85.31Z'],
    p3Naf: ['85.59B', '85.32Z', '85.42Z'],
    p1OsmTags: ['["amenity"="childcare"]', '["amenity"="kindergarten"]'],
    p2OsmTags: ['["amenity"="school"]'],
    keywords: ['crèche', 'micro-crèche', 'petite enfance', 'école', 'centre de formation', 'formation'],
    priorityLabels: {
      p1: 'Crèches, Structures petite enfance & Grands centres',
      p2: 'Écoles, Établissements scolaires & Organismes de formation',
      p3: 'Enseignement spécialisé & Soutien scolaire',
    },
  },
  {
    id: 'imprimerie-web',
    label: 'Imprimerie, Communication & Agence Web',
    icon: 'Printer',
    defaultRadiusKm: 8,
    triggers: [
      'imprimerie',
      'imprimeries',
      'imprimeur',
      'reprographie',
      'agence de communication',
      'communication',
      'publicite',
      'agence web',
      'agence digitale',
      'informatique',
      'esn',
    ],
    p1Naf: ['18.12Z', '73.11Z'],
    p2Naf: ['62.01Z', '62.02A'],
    p3Naf: ['74.10Z', '18.13Z'],
    p1OsmTags: ['["craft"="printer"]', '["office"="advertising_agency"]'],
    p2OsmTags: ['["shop"="copyshop"]', '["office"="it"]'],
    keywords: ['imprimerie', 'reprographie', 'agence de communication', 'agence web', 'digital', 'design'],
    priorityLabels: {
      p1: 'Imprimeries, Agences de communication & ESN majeures',
      p2: 'Studios web, Conseil IT & Reprographie',
      p3: 'Design graphique & Freelances spécialisés',
    },
  },
  {
    id: 'transport-logistique',
    label: 'Transport, Logistique & Déménagement',
    icon: 'Truck',
    defaultRadiusKm: 15,
    triggers: [
      'transport',
      'transports',
      'transporteur',
      'entreprise de transport',
      'entreprises de transport',
      'logistique',
      'entrepot',
      'demenagement',
      'messagerie',
      'fret',
      'livraison',
    ],
    p1Naf: ['49.41A', '49.41B', '52.10B'],
    p2Naf: ['49.42Z', '52.29A', '52.29B'],
    p3Naf: ['53.20Z'],
    p1OsmTags: ['["office"="logistics"]'],
    keywords: ['transport', 'transports', 'logistique', 'affrètement', 'déménagement', 'messagerie'],
    priorityLabels: {
      p1: 'Transporteurs routiers, Plateformes logistiques & Entrepôts',
      p2: 'Déménageurs, Affréteurs & Transport de proximité',
      p3: 'Coursiers & Livraison urbaine',
    },
  },
  {
    id: 'juridique-comptable',
    label: 'Avocat, Notaire & Expert-Comptable',
    icon: 'Scale',
    defaultRadiusKm: 5,
    triggers: [
      'avocat',
      'avocats',
      'cabinet avocat',
      'notaire',
      'notaires',
      'etude notariale',
      'expert comptable',
      'experts comptables',
      'expertise comptable',
      'comptable',
      'cabinet comptable',
      'juridique',
    ],
    p1Naf: ['69.10Z', '69.20Z'],
    p2Naf: ['70.22Z'],
    p3Naf: ['69.10Z'],
    p1OsmTags: ['["office"="lawyer"]', '["office"="notary"]', '["office"="accountant"]'],
    keywords: ['avocat', 'notaire', 'expert-comptable', 'expertise comptable', 'audit', 'conseil'],
    priorityLabels: {
      p1: 'Grands cabinets d’avocats, Études notariales & Expertise comptable',
      p2: 'Cabinets libéraux (Avocats, Notaires, Comptables)',
      p3: 'Conseil de gestion & Juristes spécialisés',
    },
  },
  {
    id: 'dentiste',
    label: 'Dentiste & Cabinet dentaire',
    icon: 'Smile',
    defaultRadiusKm: 5,
    triggers: [
      'dentiste',
      'dentistes',
      'chirurgien dentiste',
      'cabinet dentaire',
      'centre dentaire',
      'orthodontiste',
      'prothesiste dentaire',
    ],
    p1Naf: ['86.23Z'],
    p2Naf: ['32.50A'],
    p3Naf: [],
    p1OsmTags: ['["amenity"="dentist"]', '["healthcare"="dentist"]'],
    keywords: ['dentiste', 'chirurgien-dentiste', 'cabinet dentaire', 'centre dentaire', 'orthodontiste'],
    priorityLabels: {
      p1: 'Centres dentaires & Cabinets de groupe',
      p2: 'Chirurgiens-dentistes & Orthodontistes',
      p3: 'Laboratoires de prothèse dentaire',
    },
  },
  {
    id: 'laboratoire-imagerie',
    label: "Laboratoire d'analyses & Radiologie",
    icon: 'Microscope',
    defaultRadiusKm: 6,
    triggers: [
      'laboratoire',
      'laboratoires',
      'analyses medicales',
      'biologie medicale',
      'radiologie',
      'imagerie medicale',
      'scanner',
      'irm',
    ],
    p1Naf: ['86.90B', '86.22A'],
    p2Naf: [],
    p3Naf: ['86.90D'],
    p1OsmTags: ['["healthcare"="laboratory"]'],
    keywords: ['laboratoire', 'analyses médicales', 'biologie', 'radiologie', 'imagerie médicale'],
    priorityLabels: {
      p1: 'Laboratoires de biologie médicale & Centres de radiologie',
      p2: 'Cabinets d’imagerie & Antennes de prélèvement',
      p3: 'Services paramédicaux & Ambulances connexes',
    },
  },
  {
    id: 'optique-audio',
    label: 'Opticien & Audioprothésiste',
    icon: 'Glasses',
    defaultRadiusKm: 5,
    triggers: [
      'opticien',
      'opticiens',
      'optique',
      'lunettes',
      'audioprothesiste',
      'audioprothesistes',
      'audition',
      'correction auditive',
    ],
    p1Naf: ['47.78A'],
    p2Naf: ['47.74Z'],
    p3Naf: [],
    p1OsmTags: ['["shop"="optician"]', '["shop"="hearing_aids"]'],
    keywords: ['opticien', 'optique', 'audioprothésiste', 'audition', 'krys', 'atol', 'afflelou', 'amplifon', 'audika'],
    priorityLabels: {
      p1: 'Enseignes d’optique & Centres d’audioprothèse majeurs',
      p2: 'Opticiens indépendants & Audioprothésistes',
      p3: 'Matériel médical & Accessoires',
    },
  },
  {
    id: 'fleuriste-paysagiste',
    label: 'Fleuriste, Jardinerie & Paysagiste',
    icon: 'Flower2',
    defaultRadiusKm: 8,
    triggers: [
      'fleuriste',
      'fleuristes',
      'fleurs',
      'jardinerie',
      'jardineries',
      'pepiniere',
      'paysagiste',
      'paysagistes',
      'espaces verts',
    ],
    p1Naf: ['47.76Z'],
    p2Naf: ['81.30Z'],
    p3Naf: ['01.30Z'],
    p1OsmTags: ['["shop"="florist"]', '["shop"="garden_centre"]'],
    keywords: ['fleuriste', 'jardinerie', 'paysagiste', 'pépinière', 'espaces verts', 'monceau fleurs'],
    priorityLabels: {
      p1: 'Jardineries & Grandes boutiques fleuristes',
      p2: 'Artisans fleuristes & Entreprises paysagistes',
      p3: 'Pépinières & Entretien d’espaces verts',
    },
  },
  {
    id: 'btp-artisanat',
    label: 'BTP, Électricien, Plombier & Chauffagiste',
    icon: 'Wrench',
    defaultRadiusKm: 10,
    triggers: [
      'btp',
      'batiment',
      'construction',
      'electricien',
      'electriciens',
      'electricite',
      'plombier',
      'plombiers',
      'plomberie',
      'chauffagiste',
      'chauffage',
      'climatisation',
      'pompe a chaleur',
      'maconnerie',
      'artisan',
    ],
    p1Naf: ['41.20A', '43.21A', '43.22A', '43.22B'],
    p2Naf: ['43.99C'],
    p3Naf: ['43.31Z', '43.34Z', '43.91B'],
    p1OsmTags: ['["craft"="electrician"]', '["craft"="plumber"]', '["craft"="hvac"]'],
    keywords: ['bâtiment', 'construction', 'électricien', 'plombier', 'chauffagiste', 'climatisation', 'maçonnerie'],
    priorityLabels: {
      p1: 'Entreprises générales du BTP & Installateurs structurés',
      p2: 'Électriciens, Plombiers & Chauffagistes',
      p3: 'Artisans du second œuvre & Finitions',
    },
  },
  {
    id: 'services-entreprises',
    label: 'Nettoyage, Sécurité & Services aux entreprises',
    icon: 'Briefcase',
    defaultRadiusKm: 10,
    triggers: [
      'nettoyage',
      'proprete',
      'entreprise de nettoyage',
      'menage',
      'securite',
      'gardiennage',
      'surveillance',
      'accueil',
      'services aux entreprises',
      'facility management',
    ],
    p1Naf: ['81.21Z', '81.22Z', '80.10Z'],
    p2Naf: ['82.11Z'],
    p3Naf: ['80.20Z', '81.10Z'],
    p1OsmTags: [],
    keywords: ['nettoyage', 'propreté', 'sécurité', 'gardiennage', 'surveillance', 'multiservices'],
    priorityLabels: {
      p1: 'Sociétés de nettoyage industriel & Sécurité privée (>10 sal.)',
      p2: 'Entreprises de propreté, Surveillance & Services B2B',
      p3: 'Prestataires multiservices & Secrétariat',
    },
  },
  {
    id: 'industrie-mecanique',
    label: 'Industrie, Métallurgie & Atelier mécanique',
    icon: 'Factory',
    defaultRadiusKm: 15,
    triggers: [
      'industrie',
      'industriel',
      'usine',
      'metallurgie',
      'chaudronnerie',
      'usinage',
      'mecanique generale',
      'atelier mecanique',
      'maintenance industrielle',
    ],
    p1Naf: ['25.62B', '25.11Z', '28.99B'],
    p2Naf: ['33.12Z'],
    p3Naf: ['25.61Z', '33.20B'],
    p1OsmTags: ['["man_made"="works"]', '["industrial"=*]'],
    keywords: ['industrie', 'usinage', 'métallurgie', 'chaudronnerie', 'mécanique', 'maintenance industrielle'],
    priorityLabels: {
      p1: 'Sites industriels, Usines & Ateliers structurés',
      p2: 'Mécanique industrielle, Métallurgie & Maintenance',
      p3: 'Sous-traitance technique & Réparation',
    },
  },
  {
    id: 'pressing-laverie',
    label: 'Pressing, Laverie & Couture',
    icon: 'Shirt',
    defaultRadiusKm: 5,
    triggers: [
      'pressing',
      'pressings',
      'blanchisserie',
      'teinturerie',
      'laverie',
      'laveries',
      'couture',
      'retouche',
      'retoucherie',
    ],
    p1Naf: ['96.01B'],
    p2Naf: ['95.29Z'],
    p3Naf: ['96.01A'],
    p1OsmTags: ['["shop"="dry_cleaning"]', '["shop"="laundry"]'],
    keywords: ['pressing', 'blanchisserie', 'laverie', 'teinturerie', 'couture', 'retouche'],
    priorityLabels: {
      p1: 'Pressings, Blanchisseries & Laveries',
      p2: 'Ateliers de couture & Retoucheries',
      p3: 'Blanchisseries industrielles & Services textiles',
    },
  },
  {
    id: 'pompes-funebres',
    label: 'Pompes funèbres & Marbrerie',
    icon: 'Landmark',
    defaultRadiusKm: 10,
    triggers: [
      'pompes funebres',
      'funeraire',
      'chambre funeraire',
      'athanee',
      'marbrerie',
      'marbrier',
    ],
    p1Naf: ['96.03Z'],
    p2Naf: ['23.70Z'],
    p3Naf: [],
    p1OsmTags: ['["shop"="funeral_directors"]'],
    keywords: ['pompes funèbres', 'funéraire', 'marbrerie', 'roc eclerc', 'pfg'],
    priorityLabels: {
      p1: 'Agences de pompes funèbres & Chambres funéraires',
      p2: 'Marbreries funéraires & Services associés',
      p3: 'Artisanat de la pierre & Fleurs de deuil',
    },
  },
  {
    id: 'loisirs-culture',
    label: 'Loisirs, Culture, Cinéma & Événementiel',
    icon: 'Ticket',
    defaultRadiusKm: 10,
    triggers: [
      'loisirs',
      'parc de loisirs',
      'bowling',
      'laser game',
      'escape game',
      'culture',
      'cinema',
      'cinemas',
      'theatre',
      'salle de spectacle',
      'evenementiel',
      'agence evenementielle',
    ],
    p1Naf: ['93.29Z', '59.14Z'],
    p2Naf: ['90.04Z', '90.01Z'],
    p3Naf: ['82.30Z'],
    p1OsmTags: ['["amenity"="cinema"]', '["amenity"="theatre"]'],
    keywords: ['cinéma', 'théâtre', 'spectacle', 'loisirs', 'escape game', 'bowling', 'événementiel'],
    priorityLabels: {
      p1: 'Cinémas, Complexes de loisirs & Salles de spectacle',
      p2: 'Théâtres, Production culturelle & Événementiel',
      p3: 'Organisation de salons & Activités récréatives',
    },
  },
];

interface SireneDiscoveryResponse {
  results?: Array<{
    activite_principale?: string | null;
    matching_etablissements?: Array<{
      activite_principale?: string | null;
    }> | null;
  }>;
}

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
}

function formatReadableName(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) return 'Activité personnalisée';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function uniqueStrings(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const clean = item.trim();
    if (!clean) continue;
    const key = clean.toUpperCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

function uniqueCaseSensitive(items: string[]): string[] {
  return Array.from(new Set(items.map((s) => s.trim()).filter(Boolean)));
}

function isValidNafCode(code: string | null | undefined): code is string {
  if (!code) return false;
  return /^\d{2}\.\d{2}[A-Z]$/i.test(code.trim());
}

/**
 * Interroge l'API Recherche d'entreprises (SIRENE) pour découvrir dynamiquement
 * les codes NAF les plus fréquents associés à une requête libre.
 */
async function discoverNafCodesFromSirene(
  query: string,
  homeLat?: number,
  homeLng?: number
): Promise<string[]> {
  const counts = new Map<string, number>();

  const urlsToTry: string[] = [];
  if (
    typeof homeLat === 'number' &&
    Number.isFinite(homeLat) &&
    typeof homeLng === 'number' &&
    Number.isFinite(homeLng)
  ) {
    urlsToTry.push(
      `${SIRENE_SEARCH_URL}?q=${encodeURIComponent(query)}&lat=${encodeURIComponent(String(homeLat))}&long=${encodeURIComponent(String(homeLng))}&radius=25&etat_administratif=A&per_page=25`
    );
  }
  urlsToTry.push(
    `${SIRENE_SEARCH_URL}?q=${encodeURIComponent(query)}&etat_administratif=A&per_page=25`
  );

  for (const url of urlsToTry) {
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Our0b0r0s-Local/1.0',
        },
        signal: AbortSignal.timeout(8000),
      });

      if (!res.ok) {
        continue;
      }

      const data = (await res.json()) as SireneDiscoveryResponse;
      const results = data.results ?? [];
      for (const item of results) {
        const candidates = [
          item.activite_principale,
          ...(item.matching_etablissements ?? []).map((e) => e.activite_principale),
        ];
        for (const rawCode of candidates) {
          if (isValidNafCode(rawCode)) {
            const upper = rawCode.trim().toUpperCase();
            counts.set(upper, (counts.get(upper) ?? 0) + 1);
          }
        }
      }

      if (counts.size >= 2) {
        break;
      }
    } catch {
      // Ignorer silencieusement en cas d'indisponibilité réseau temporaire
    }
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([code]) => code);
}

/**
 * Construit un `TargetProfile` personnalisé complet à partir d'une saisie libre utilisateur
 * en combinant le dictionnaire métier étendu (18 familles) et la découverte dynamique SIRENE.
 */
export async function resolveCustomTargetProfile(params: {
  query: string;
  name?: string;
  defaultRadiusKm?: number;
  homeLat?: number;
  homeLng?: number;
  existingIds?: string[];
}): Promise<TargetProfile> {
  const rawQuery = params.query.trim();
  if (!rawQuery) {
    throw new Error('La requête d’activité cible ne peut pas être vide.');
  }

  const normalizedQuery = normalizeProfileText(rawQuery);
  const queryParts = rawQuery
    .split(/[,;/+&]|\bet\b|\bou\b/i)
    .map((part) => part.trim())
    .filter((part) => part.length >= 2);

  // 1. Recherche dans le dictionnaire local étendu (peut matcher 1 ou plusieurs familles)
  const matchedEntries = LOCAL_ACTIVITY_DICTIONARY.filter((entry) =>
    entry.triggers.some((trigger) => {
      const normTrigger = normalizeProfileText(trigger);
      if (!normTrigger) return false;
      if (normTrigger.length <= 4) {
        return new RegExp(`(?:^|\\s)${normTrigger}(?:$|\\s)`, 'i').test(normalizedQuery);
      }
      return (
        normalizedQuery.includes(normTrigger) ||
        (normalizedQuery.length >= 4 && normTrigger.includes(normalizedQuery))
      );
    })
  );

  // 2. Découverte dynamique complémentaire via API SIRENE
  const discoveredNafCodes = await discoverNafCodesFromSirene(
    rawQuery,
    params.homeLat,
    params.homeLng
  );

  // 3. Combinaison des codes NAF, tags OSM et mots-clés
  let p1Naf: string[] = [];
  let p2Naf: string[] = [];
  let p3Naf: string[] = [];
  let p1OsmTags: string[] = [];
  let p2OsmTags: string[] = [];
  let keywords: string[] = [...queryParts, rawQuery];

  if (matchedEntries.length > 0) {
    for (const entry of matchedEntries) {
      p1Naf.push(...entry.p1Naf);
      p2Naf.push(...entry.p2Naf);
      p3Naf.push(...entry.p3Naf);
      p1OsmTags.push(...entry.p1OsmTags);
      if (entry.p2OsmTags) {
        p2OsmTags.push(...entry.p2OsmTags);
      }
      keywords.push(...entry.keywords);
    }

    // Ajouter les codes NAF découverts dynamiquement qui ne sont pas déjà couverts (en P2/P3, max 6 ajoutés)
    const alreadyCovered = new Set(
      [...p1Naf, ...p2Naf, ...p3Naf].map((c) => c.toUpperCase())
    );
    const extraDynamic = discoveredNafCodes.filter((c) => !alreadyCovered.has(c));
    if (extraDynamic.length > 0) {
      if (p1Naf.length === 0) {
        p1Naf.push(extraDynamic[0]);
        p2Naf.push(...extraDynamic.slice(1, 2));
        p3Naf.push(...extraDynamic.slice(2, 4));
      } else {
        p3Naf.push(...extraDynamic.slice(0, 3));
      }
    }
  } else {
    // Aucune entrée locale : les 2 codes NAF les plus fréquents vont en P1/P2, les suivants en P3 (max 6 codes NAF)
    const topDynamic = discoveredNafCodes.slice(0, 6);
    if (topDynamic.length >= 1) {
      p1Naf = [topDynamic[0]];
    }
    if (topDynamic.length >= 2) {
      p2Naf = [topDynamic[1]];
    }
    if (topDynamic.length >= 3) {
      p3Naf = topDynamic.slice(2, 6);
    }
  }

  p1Naf = uniqueStrings(p1Naf);
  p2Naf = uniqueStrings(p2Naf.filter((c) => !p1Naf.includes(c)));
  p3Naf = uniqueStrings(
    p3Naf.filter((c) => !p1Naf.includes(c) && !p2Naf.includes(c))
  );

  const allNafCodes = uniqueStrings([...p1Naf, ...p2Naf, ...p3Naf]).slice(
    0,
    matchedEntries.length > 0 ? 10 : 6
  );

  p1OsmTags = uniqueCaseSensitive(p1OsmTags);
  p2OsmTags = uniqueCaseSensitive(p2OsmTags.filter((t) => !p1OsmTags.includes(t)));
  const osmQueries = uniqueCaseSensitive([...p1OsmTags, ...p2OsmTags]);
  const cleanKeywords = uniqueCaseSensitive(keywords);

  // 4. Construction du nom, de l'icône, du rayon et des libellés P1/P2/P3
  const displayName = params.name?.trim()
    ? formatReadableName(params.name)
    : matchedEntries.length === 1
      ? matchedEntries[0].label
      : formatReadableName(rawQuery);

  const icon = matchedEntries[0]?.icon ?? 'Compass';
  const defaultRadiusKm =
    typeof params.defaultRadiusKm === 'number' &&
    Number.isFinite(params.defaultRadiusKm) &&
    params.defaultRadiusKm >= 0.5 &&
    params.defaultRadiusKm <= 50
      ? params.defaultRadiusKm
      : matchedEntries.length > 0
        ? Math.max(...matchedEntries.map((e) => e.defaultRadiusKm))
        : 8;

  const priorityLabels: TargetPriorityLabels =
    matchedEntries.length === 1 && !params.name?.trim()
      ? {
          p1: matchedEntries[0].priorityLabels.p1.trim(),
          p2: matchedEntries[0].priorityLabels.p2.trim(),
          p3: matchedEntries[0].priorityLabels.p3.trim(),
        }
      : {
          p1: `${displayName} — Cœur de cible & enseignes majeures`,
          p2: `${displayName} — Établissements standards`,
          p3: `${displayName} — Activités connexes & secondaires`,
        };

  // 5. Génération d'un ID propre `custom-${slug}` avec suffixe court si collision
  const baseSlug = slugify(params.name?.trim() || rawQuery) || 'activite';
  const reservedIds = new Set<string>([
    ...BUILTIN_TARGET_PROFILES.map((p) => p.id),
    ...(params.existingIds ?? []),
  ]);

  let candidateId = `custom-${baseSlug}`;
  if (reservedIds.has(candidateId)) {
    const shortSuffix = Math.random().toString(36).slice(2, 6);
    candidateId = `custom-${baseSlug}-${shortSuffix}`;
  }

  const googleQueries = uniqueCaseSensitive([
    rawQuery,
    ...queryParts.slice(0, 3),
  ]).slice(0, 4);

  return {
    id: candidateId,
    name: displayName,
    description: `Cible personnalisée pour « ${rawQuery} » (${
      allNafCodes.length > 0
        ? `codes NAF : ${allNafCodes.join(', ')}`
        : 'recherche textuelle SIRENE & géolocalisée'
    }).`,
    icon,
    isCustom: true,
    customQuery: rawQuery,
    defaultRadiusKm,
    nafCodes: allNafCodes,
    osmQueries,
    googleQueries: googleQueries.length > 0 ? googleQueries : [rawQuery],
    priorityLabels,
    priorityRules: {
      p1Naf,
      p1Keywords: cleanKeywords,
      p1OsmTags,
      p2Naf,
      p2Keywords: cleanKeywords,
      p2OsmTags,
      p3Naf,
      p3Keywords: queryParts,
      p3OsmTags: [],
    },
  };
}
