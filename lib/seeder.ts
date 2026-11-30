import crypto from 'node:crypto';
import type {
  Priority,
  Prospect,
  ProspectSource,
  SeedReport,
  TargetProfile,
} from '@/types';
import { geocodeAddress } from './geocoding';
import {
  computeBuildingKey,
  getProspects,
  getSettings,
  haversineDistanceKm,
  saveProspects,
  saveSettings,
  withStorageLock,
} from './storage';
import {
  classifyCandidateForProfile,
  DEFAULT_PROFILE_ID,
  getTargetProfileById,
} from './targetProfiles';
import { resolveCustomTargetProfile } from './targetResolver';

const SIRENE_NEAR_POINT_URL = 'https://recherche-entreprises.api.gouv.fr/near_point';
const SIRENE_SEARCH_URL = 'https://recherche-entreprises.api.gouv.fr/search';
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
const GOOGLE_PLACES_URL = 'https://places.googleapis.com/v1/places:searchText';

const DEFAULT_HOME_LAT = 48.8674;
const DEFAULT_HOME_LNG = 2.3638;
const DEFAULT_HOME_LABEL = 'Place de la République, 75003 Paris, France';

interface RawCandidate {
  name: string;
  rawHints: string;
  address: string;
  lat: number;
  lng: number;
  buildingKey: string;
  source: Exclude<ProspectSource, 'manual'>;
  nafCode?: string;
  employeeBracket?: string | null;
  osmTags?: Record<string, string>;
  phone?: string;
  website?: string;
  openingHours?: string[];
  category: string;
  priority: Priority;
}

interface SireneEtablissement {
  siret?: string | null;
  etat_administratif?: string | null;
  date_fermeture?: string | null;
  statut_diffusion_etablissement?: string | null;
  activite_principale?: string | null;
  tranche_effectif_salarie?: string | null;
  nom_commercial?: string | null;
  liste_enseignes?: string[] | null;
  adresse?: string | null;
  geo_adresse?: string | null;
  numero_voie?: string | null;
  type_voie?: string | null;
  libelle_voie?: string | null;
  code_postal?: string | null;
  libelle_commune?: string | null;
  latitude?: string | number | null;
  longitude?: string | number | null;
  coordonnees?: string | null;
  est_siege?: boolean | null;
}

interface SireneResultItem {
  siren?: string;
  nom_complet?: string | null;
  nom_raison_sociale?: string | null;
  activite_principale?: string | null;
  tranche_effectif_salarie?: string | null;
  statut_diffusion?: string | null;
  siege?: SireneEtablissement | null;
  matching_etablissements?: SireneEtablissement[] | null;
}

interface SireneApiResponse {
  results?: SireneResultItem[];
  page?: number;
  total_pages?: number;
  total_results?: number;
}

interface OverpassElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: {
    lat?: number;
    lon?: number;
  };
  tags?: Record<string, string>;
}

interface OverpassResponse {
  elements?: OverpassElement[];
}

interface GooglePlaceItem {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  nationalPhoneNumber?: string;
  websiteUri?: string;
  regularOpeningHours?: { weekdayDescriptions?: string[] };
}

interface GooglePlacesResponse {
  places?: GooglePlaceItem[];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Normalise une chaîne (minuscules, sans accents, espaces unifiés) pour la déduplication.
 */
function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanRedundantParentheses(name: string): string {
  const match = name.match(/^(.+?)\s*\((.+?)\)$/);
  if (!match) return name.trim();
  const main = match[1].trim();
  const sub = match[2].trim();
  if (
    normalizeText(main).replace(/[^a-z0-9]/g, '') ===
    normalizeText(sub).replace(/[^a-z0-9]/g, '')
  ) {
    return main;
  }
  return name.trim();
}

const GENERIC_NAME_STOPWORDS = new Set([
  'de',
  'du',
  'des',
  'le',
  'la',
  'les',
  'au',
  'aux',
  'et',
  'en',
  'sur',
  'pour',
  'par',
  'chez',
  'l',
  'd',
  'sarl',
  'sas',
  'sasu',
  'eurl',
  'selarl',
  'scm',
  'scp',
  'sci',
  'snc',
  'ei',
  'societe',
  'entreprise',
  'etablissements',
  'france',
  'succursales',
  'cabinet',
  'centre',
  'maison',
  'pole',
  'sante',
  'medical',
  'medicale',
  'docteur',
  'dr',
  'monsieur',
  'madame',
  'mme',
  'mr',
  'mlle',
  'kinesitherapeute',
  'kinesitherapie',
  'masseur',
  'osteopathe',
  'osteopathie',
  'dieteticien',
  'dieteticienne',
  'dietetique',
  'nutritionniste',
  'nutrition',
  'medecin',
  'generaliste',
  'salle',
  'sport',
  'sports',
  'club',
  'studio',
  'boutique',
  'magasin',
  'supermarche',
  'hypermarche',
  'boulangerie',
  'patisserie',
  'restaurant',
  'brasserie',
  'garage',
  'automobile',
  'automobiles',
  'agence',
  'immobilier',
  'immobiliere',
  'salon',
  'coiffure',
  'institut',
  'beaute',
  'pharmacie',
  'paris',
  'ville',
  'quartier',
  'secteur',
]);

function extractTokens(name: string): { all: string[]; distinctive: string[] } {
  const cleaned = normalizeText(name)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 2);

  const uniqueAll = Array.from(new Set(cleaned));
  const distinctive = uniqueAll.filter(
    (tok) => tok.length >= 3 && !GENERIC_NAME_STOPWORDS.has(tok)
  );

  return { all: uniqueAll, distinctive };
}

/**
 * Détermine si deux noms d'établissements proches géographiquement désignent la même entité,
 * tout en évitant de fusionner à tort deux praticiens ou commerces distincts d'un même bâtiment.
 */
function areNamesSimilar(nameA: string, nameB: string): boolean {
  const normA = normalizeText(nameA)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const normB = normalizeText(nameB)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normA || !normB) return false;
  if (normA === normB) return true;

  const compactA = normA.replace(/\s+/g, '');
  const compactB = normB.replace(/\s+/g, '');
  if (compactA.length >= 5 && compactB.length >= 5) {
    if (compactA === compactB) return true;
  }

  const tokensA = extractTokens(nameA);
  const tokensB = extractTokens(nameB);

  if (tokensA.distinctive.length > 0 && tokensB.distinctive.length > 0) {
    const setB = new Set(tokensB.distinctive);
    const shared = tokensA.distinctive.filter((t) => setB.has(t));
    if (shared.length === 0) {
      return false;
    }

    const minLen = Math.min(tokensA.distinctive.length, tokensB.distinctive.length);
    const overlapRatio = shared.length / minLen;

    if (shared.length >= 2 && overlapRatio >= 0.6) {
      return true;
    }

    if (shared.length === 1 && minLen === 1 && shared[0].length >= 4) {
      return true;
    }

    return false;
  }

  if (tokensA.all.length >= 2 && tokensB.all.length >= 2) {
    const setAllB = new Set(tokensB.all);
    const sharedAll = tokensA.all.filter((t) => setAllB.has(t));
    const minAll = Math.min(tokensA.all.length, tokensB.all.length);
    return sharedAll.length >= 2 && sharedAll.length / minAll >= 0.75;
  }

  return false;
}

function sourceDisplayRank(source: Exclude<ProspectSource, 'manual'>): number {
  if (source === 'google') return 3;
  if (source === 'osm') return 2;
  return 1;
}

function extractCandidatesFromSireneItems(
  items: SireneResultItem[],
  profile: TargetProfile,
  homeLat: number,
  homeLng: number,
  radiusKm: number,
  seenSirets: Set<string>,
  fallbackNaf?: string
): RawCandidate[] {
  const extracted: RawCandidate[] = [];

  for (const item of items) {
    if (item.statut_diffusion === 'P') {
      continue;
    }

    const etabs: SireneEtablissement[] =
      item.matching_etablissements && item.matching_etablissements.length > 0
        ? item.matching_etablissements
        : item.siege
          ? [item.siege]
          : [];

    for (const etab of etabs) {
      if (etab.etat_administratif && etab.etat_administratif !== 'A') continue;
      if (etab.date_fermeture) continue;
      if (etab.statut_diffusion_etablissement === 'P') continue;

      const siret = etab.siret?.trim();
      if (siret) {
        if (seenSirets.has(siret)) continue;
        seenSirets.add(siret);
      }

      let lat = parseFloat(String(etab.latitude ?? ''));
      let lng = parseFloat(String(etab.longitude ?? ''));

      if ((!Number.isFinite(lat) || !Number.isFinite(lng)) && etab.coordonnees) {
        const parts = etab.coordonnees.split(',');
        if (parts.length === 2) {
          lat = parseFloat(parts[0]);
          lng = parseFloat(parts[1]);
        }
      }

      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

      const distKm = haversineDistanceKm(homeLat, homeLng, lat, lng);
      if (distKm > radiusKm) continue;

      const enseigne =
        etab.liste_enseignes?.[0]?.trim() ||
        item.siege?.liste_enseignes?.[0]?.trim() ||
        '';
      const nomCommercial = etab.nom_commercial?.trim() || '';
      const raisonSociale = cleanRedundantParentheses(
        item.nom_complet?.trim() || item.nom_raison_sociale?.trim() || ''
      );

      const rawName = nomCommercial || enseigne || raisonSociale;
      if (!rawName || rawName.includes('[ND]') || /non diffusible/i.test(rawName)) {
        continue;
      }

      const fallbackAddr = [
        etab.numero_voie,
        etab.type_voie,
        etab.libelle_voie,
        etab.code_postal,
        etab.libelle_commune,
      ]
        .filter(Boolean)
        .join(' ');

      const address = (
        etab.geo_adresse?.trim() ||
        etab.adresse?.trim() ||
        fallbackAddr
      ).trim();

      if (!address || address.includes('[ND]')) {
        continue;
      }

      const nafCode = (
        etab.activite_principale ||
        item.activite_principale ||
        fallbackNaf ||
        ''
      ).trim() || undefined;

      const employeeBracket =
        etab.tranche_effectif_salarie ?? item.tranche_effectif_salarie ?? null;

      const rawHints = [nomCommercial, enseigne, raisonSociale]
        .filter(Boolean)
        .join(' ');

      const { category, priority } = classifyCandidateForProfile(profile, {
        name: rawName,
        rawHints,
        nafCode,
        employeeBracket,
        hasContactInfo: false,
      });

      extracted.push({
        name: rawName,
        rawHints,
        address,
        lat,
        lng,
        buildingKey: computeBuildingKey(lat, lng, address),
        source: 'sirene',
        nafCode,
        employeeBracket,
        category,
        priority,
      });
    }
  }

  return extracted;
}

async function fetchSirenePageWithRetry(
  url: string,
  contextLabel: string,
  warnings: string[]
): Promise<{ data: SireneApiResponse | null; status: number }> {
  let lastStatus = 0;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Our0b0r0s-Local/1.0',
        },
        signal: AbortSignal.timeout(12000),
      });

      lastStatus = res.status;
      if (res.status === 429 || res.status >= 500) {
        await sleep(600 * attempt);
        continue;
      }

      if (!res.ok) {
        return { data: null, status: lastStatus };
      }

      const data = (await res.json()) as SireneApiResponse;
      return { data, status: lastStatus };
    } catch (err) {
      if (attempt === 3) {
        const msg = err instanceof Error ? err.message : String(err);
        warnings.push(`SIRENE (${contextLabel}) : ${msg}`);
      } else {
        await sleep(400 * attempt);
      }
    }
  }

  return { data: null, status: lastStatus };
}

async function fetchSireneCandidates(
  profile: TargetProfile,
  homeLat: number,
  homeLng: number,
  radiusKm: number,
  fallbackCity: string,
  warnings: string[],
  onProgress?: (msg: string) => void
): Promise<RawCandidate[]> {
  const candidates: RawCandidate[] = [];
  const seenSirets = new Set<string>();
  const apiRadiusKm = Math.min(radiusKm, 50);

  // 1. Collecte par codes NAF ciblés via near_point
  for (const nafCode of profile.nafCodes) {
    onProgress?.(`  [SIRENE] Requête NAF ${nafCode}...`);
    let page = 1;
    let totalPages = 1;

    while (page <= 10 && page <= totalPages) {
      const url =
        `${SIRENE_NEAR_POINT_URL}?lat=${encodeURIComponent(String(homeLat))}` +
        `&long=${encodeURIComponent(String(homeLng))}` +
        `&radius=${encodeURIComponent(String(apiRadiusKm))}` +
        `&activite_principale=${encodeURIComponent(nafCode)}` +
        `&etat_administratif=A&per_page=25&page=${page}`;

      const { data, status } = await fetchSirenePageWithRetry(
        url,
        `${nafCode}, page ${page}`,
        warnings
      );

      if (!data) {
        if (status && status !== 400 && status !== 404) {
          warnings.push(`SIRENE (${nafCode}, page ${page}) : réponse HTTP ${status}`);
        }
        break;
      }

      totalPages = typeof data.total_pages === 'number' ? data.total_pages : 1;
      const results = data.results ?? [];
      if (results.length === 0) {
        break;
      }

      const extracted = extractCandidatesFromSireneItems(
        results,
        profile,
        homeLat,
        homeLng,
        radiusKm,
        seenSirets,
        nafCode
      );
      candidates.push(...extracted);

      page += 1;
      await sleep(150);
    }
  }

  // 2. Si profil personnalisé avec requête libre : recherche textuelle géolocalisée / par mot-clé + filtrage Haversine strict
  if (profile.isCustom && profile.customQuery?.trim()) {
    const customQuery = profile.customQuery.trim();
    onProgress?.(
      `  [SIRENE] Recherche textuelle complémentaire pour « ${customQuery} »...`
    );

    let useFallbackCityQuery = false;
    let page = 1;
    let totalPages = 1;

    while (page <= 4 && page <= totalPages) {
      const searchUrl = !useFallbackCityQuery
        ? `${SIRENE_SEARCH_URL}?q=${encodeURIComponent(customQuery)}` +
          `&lat=${encodeURIComponent(String(homeLat))}` +
          `&long=${encodeURIComponent(String(homeLng))}` +
          `&radius=${encodeURIComponent(String(apiRadiusKm))}` +
          `&etat_administratif=A&per_page=25&page=${page}`
        : `${SIRENE_SEARCH_URL}?q=${encodeURIComponent(`${customQuery} ${fallbackCity}`)}` +
          `&etat_administratif=A&per_page=25&page=${page}`;

      const { data, status } = await fetchSirenePageWithRetry(
        searchUrl,
        `recherche "${customQuery}", page ${page}`,
        warnings
      );

      if (!data) {
        if (status === 400 && !useFallbackCityQuery) {
          useFallbackCityQuery = true;
          continue;
        }
        break;
      }

      totalPages = typeof data.total_pages === 'number' ? data.total_pages : 1;
      const results = data.results ?? [];
      if (results.length === 0) {
        break;
      }

      const extracted = extractCandidatesFromSireneItems(
        results,
        profile,
        homeLat,
        homeLng,
        radiusKm,
        seenSirets
      );
      candidates.push(...extracted);

      page += 1;
      await sleep(150);
    }
  }

  onProgress?.(
    `  [SIRENE] ${candidates.length} établissements actifs retenus dans le rayon de ${radiusKm} km.`
  );
  return candidates;
}

function buildOsmAddress(tags: Record<string, string>, fallbackCity: string): string {
  const streetPart = [tags['addr:housenumber'], tags['addr:street'] || tags['contact:street']]
    .filter(Boolean)
    .join(' ')
    .trim();
  const cityPart = [
    tags['addr:postcode'] || tags['contact:postcode'],
    tags['addr:city'] || tags['contact:city'] || tags['addr:suburb'],
  ]
    .filter(Boolean)
    .join(' ')
    .trim();

  const full = [streetPart, cityPart].filter(Boolean).join(', ').trim();
  if (full) return full;
  if (tags['addr:full']?.trim()) return tags['addr:full'].trim();
  return fallbackCity ? `Secteur ${fallbackCity}` : 'Adresse géolocalisée (OpenStreetMap)';
}

/**
 * Formate un sélecteur OSM de profil en clause Overpass QL valide.
 * Ex: '["industrial"=*]' -> '["industrial"]', 'healthcare=dietitian' -> '["healthcare"="dietitian"]'.
 */
function normalizeOverpassSelector(rawFilter: string): string | null {
  const trimmed = rawFilter.trim();
  if (!trimmed) return null;

  // Remplace ["key"=*] par ["key"] pour Overpass QL
  if (/^\["[^"]+"\s*=\s*\*\]$/.test(trimmed)) {
    return trimmed.replace(/\s*=\s*\*\]$/, ']');
  }

  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    return trimmed;
  }

  const kv = trimmed.match(/^([^=]+)=(.+)$/);
  if (kv) {
    const key = kv[1].trim().replace(/^"|"$/g, '');
    const val = kv[2].trim().replace(/^"|"$/g, '');
    if (val === '*') {
      return `["${key}"]`;
    }
    return `["${key}"="${val}"]`;
  }

  return null;
}

async function fetchOsmCandidates(
  profile: TargetProfile,
  homeLat: number,
  homeLng: number,
  radiusKm: number,
  fallbackCity: string,
  warnings: string[],
  onProgress?: (msg: string) => void
): Promise<RawCandidate[]> {
  const validSelectors = (profile.osmQueries ?? [])
    .map(normalizeOverpassSelector)
    .filter((s): s is string => Boolean(s));

  if (validSelectors.length === 0) {
    onProgress?.(
      `  [OSM Overpass] Aucun filtre OpenStreetMap défini pour « ${profile.name} », étape ignorée.`
    );
    return [];
  }

  onProgress?.(
    `  [OSM Overpass] Interrogation des équipements « ${profile.name} » (${validSelectors.length} filtres)...`
  );
  const radiusMeters = Math.round(radiusKm * 1000);
  const unionLines = validSelectors
    .map((sel) => `  nwr${sel}(around:${radiusMeters},${homeLat},${homeLng});`)
    .join('\n');

  const query = `
[out:json][timeout:25];
(
${unionLines}
);
out center;
`.trim();

  let data: OverpassResponse | null = null;
  let lastErrorMsg = '';

  for (let i = 0; i < OVERPASS_ENDPOINTS.length; i++) {
    const endpoint = OVERPASS_ENDPOINTS[i];
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          Accept: 'application/json',
          'User-Agent': 'Our0b0r0s-Local/1.0',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(30000),
      });

      if (!res.ok) {
        lastErrorMsg = `HTTP ${res.status} sur ${endpoint}`;
        if (i < OVERPASS_ENDPOINTS.length - 1) {
          onProgress?.(
            `  [OSM Overpass] Miroir principal indisponible (${res.status}), bascule sur miroir de secours...`
          );
        }
        continue;
      }

      data = (await res.json()) as OverpassResponse;
      break;
    } catch (err) {
      lastErrorMsg = err instanceof Error ? err.message : String(err);
      if (i < OVERPASS_ENDPOINTS.length - 1) {
        onProgress?.(
          '  [OSM Overpass] Délai dépassé sur le serveur principal, bascule sur miroir de secours...'
        );
      }
    }
  }

  if (!data) {
    warnings.push(
      `OpenStreetMap Overpass indisponible (${lastErrorMsg}). Les données SIRENE ont été conservées.`
    );
    return [];
  }

  const candidates: RawCandidate[] = [];
  const elements = data.elements ?? [];

  for (const el of elements) {
    const tags = el.tags ?? {};
    const name = (tags.name || tags['brand'])?.trim();
    if (!name) continue;

    const lat = typeof el.lat === 'number' ? el.lat : el.center?.lat;
    const lng = typeof el.lon === 'number' ? el.lon : el.center?.lon;
    if (
      typeof lat !== 'number' ||
      typeof lng !== 'number' ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng)
    ) {
      continue;
    }

    if (haversineDistanceKm(homeLat, homeLng, lat, lng) > radiusKm) {
      continue;
    }

    const address = buildOsmAddress(tags, fallbackCity);
    const phone =
      (tags.phone || tags['contact:phone'] || tags['phone:FR'])?.trim() || undefined;
    const website =
      (tags.website || tags['contact:website'] || tags.url)?.trim() || undefined;
    const openingHours = tags.opening_hours
      ? tags.opening_hours
          .split(';')
          .map((part) => part.trim())
          .filter(Boolean)
      : undefined;

    const rawHints = [
      tags.description,
      tags['healthcare:speciality'],
      tags.sport,
      tags.shop,
      tags.amenity,
      tags.office,
      tags.craft,
      tags.operator,
      tags.brand,
    ]
      .filter(Boolean)
      .join(' ');

    const { category, priority } = classifyCandidateForProfile(profile, {
      name,
      rawHints,
      osmTags: tags,
      hasContactInfo: Boolean(phone || website),
    });

    candidates.push({
      name,
      rawHints,
      address,
      lat,
      lng,
      buildingKey: computeBuildingKey(lat, lng, address),
      source: 'osm',
      osmTags: tags,
      phone,
      website,
      openingHours: openingHours && openingHours.length > 0 ? openingHours : undefined,
      category,
      priority,
    });
  }

  onProgress?.(
    `  [OSM Overpass] ${candidates.length} points d'intérêt qualifiés dans le rayon de ${radiusKm} km.`
  );
  return candidates;
}

async function fetchGooglePlacesCandidates(
  profile: TargetProfile,
  apiKey: string,
  homeLat: number,
  homeLng: number,
  radiusKm: number,
  warnings: string[],
  onProgress?: (msg: string) => void
): Promise<RawCandidate[]> {
  const queries = (profile.googleQueries ?? []).filter((q) => q.trim().length > 0);
  if (queries.length === 0) {
    return [];
  }

  onProgress?.('  [Google Places] Enrichissement complémentaire activé...');
  const candidates: RawCandidate[] = [];
  const seenPlaceIds = new Set<string>();
  const radiusMeters = Math.min(Math.round(radiusKm * 1000), 50000);

  for (const query of queries) {
    try {
      const res = await fetch(GOOGLE_PLACES_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask':
            'places.id,places.displayName,places.formattedAddress,places.location,places.nationalPhoneNumber,places.websiteUri,places.regularOpeningHours.weekdayDescriptions',
        },
        body: JSON.stringify({
          textQuery: query,
          languageCode: 'fr',
          locationBias: {
            circle: {
              center: { latitude: homeLat, longitude: homeLng },
              radius: radiusMeters,
            },
          },
        }),
        signal: AbortSignal.timeout(12000),
      });

      if (!res.ok) {
        warnings.push(`Google Places ("${query}") : HTTP ${res.status}`);
        continue;
      }

      const data = (await res.json()) as GooglePlacesResponse;
      for (const place of data.places ?? []) {
        if (place.id) {
          if (seenPlaceIds.has(place.id)) continue;
          seenPlaceIds.add(place.id);
        }

        const name = place.displayName?.text?.trim();
        const lat = place.location?.latitude;
        const lng = place.location?.longitude;
        if (!name || typeof lat !== 'number' || typeof lng !== 'number') {
          continue;
        }

        if (haversineDistanceKm(homeLat, homeLng, lat, lng) > radiusKm) {
          continue;
        }

        const address = place.formattedAddress?.trim() || 'Adresse Google Places';
        const phone = place.nationalPhoneNumber?.trim() || undefined;
        const website = place.websiteUri?.trim() || undefined;
        const openingHours = place.regularOpeningHours?.weekdayDescriptions?.filter(Boolean);

        const { category, priority } = classifyCandidateForProfile(profile, {
          name,
          rawHints: query,
          hasContactInfo: Boolean(phone || website),
        });

        candidates.push({
          name,
          rawHints: query,
          address,
          lat,
          lng,
          buildingKey: computeBuildingKey(lat, lng, address),
          source: 'google',
          phone,
          website,
          openingHours: openingHours && openingHours.length > 0 ? openingHours : undefined,
          category,
          priority,
        });
      }

      await sleep(120);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      warnings.push(`Google Places ("${query}") : ${msg}`);
    }
  }

  onProgress?.(`  [Google Places] ${candidates.length} établissements collectés.`);
  return candidates;
}

function chooseBestAddress(addrA: string, addrB: string): string {
  const aIsFallback = addrA.startsWith('Secteur ') || addrA.includes('OpenStreetMap');
  const bIsFallback = addrB.startsWith('Secteur ') || addrB.includes('OpenStreetMap');
  if (aIsFallback && !bIsFallback) return addrB;
  if (bIsFallback && !aIsFallback) return addrA;
  return addrB.length > addrA.length ? addrB : addrA;
}

/**
 * Déduplique et fusionne les candidats multi-sources situés à moins de 25 m avec un nom proche.
 * Privilégie le nom commercial OSM/Google tout en conservant NAF, téléphone, site web et horaires.
 */
function deduplicateCandidates(
  rawList: RawCandidate[],
  profile: TargetProfile
): RawCandidate[] {
  const merged: RawCandidate[] = [];

  for (const incoming of rawList) {
    const match = merged.find(
      (existing) =>
        (existing.buildingKey === incoming.buildingKey ||
          haversineDistanceKm(existing.lat, existing.lng, incoming.lat, incoming.lng) < 0.025) &&
        areNamesSimilar(existing.name, incoming.name)
    );

    if (!match) {
      merged.push({ ...incoming });
      continue;
    }

    if (sourceDisplayRank(incoming.source) > sourceDisplayRank(match.source)) {
      match.name = incoming.name;
      match.source = incoming.source;
      match.lat = incoming.lat;
      match.lng = incoming.lng;
      match.buildingKey = computeBuildingKey(match.lat, match.lng, match.address);
    }

    match.address = chooseBestAddress(match.address, incoming.address);
    match.nafCode = match.nafCode || incoming.nafCode;
    match.employeeBracket = match.employeeBracket ?? incoming.employeeBracket;
    match.osmTags = match.osmTags ?? incoming.osmTags;
    match.phone = match.phone || incoming.phone;
    match.website = match.website || incoming.website;
    if ((!match.openingHours || match.openingHours.length === 0) && incoming.openingHours?.length) {
      match.openingHours = incoming.openingHours;
    }

    match.rawHints = `${match.rawHints} ${incoming.name} ${incoming.rawHints}`.trim();
    const reclassified = classifyCandidateForProfile(profile, {
      name: match.name,
      rawHints: match.rawHints,
      nafCode: match.nafCode,
      osmTags: match.osmTags,
      employeeBracket: match.employeeBracket,
      hasContactInfo: Boolean(match.phone || match.website),
    });

    match.priority = Math.min(
      match.priority,
      incoming.priority,
      reclassified.priority
    ) as Priority;

    if (
      match.category === 'Santé / Sport' ||
      match.category === 'Santé / Paramédical' ||
      match.category === 'Établissement ciblé'
    ) {
      match.category = reclassified.category;
    }
  }

  return merged;
}

/**
 * Exécute le pipeline complet de recensement local (SIRENE + OSM Overpass + Google Places optionnel)
 * pour le profil cible demandé, score les prospects (P1/P2/P3), déduplique par bâtiment
 * et sauvegarde de manière isolée dans le stockage du profil.
 */
export async function runSeed(options?: {
  profileId?: string;
  onProgress?: (message: string) => void;
}): Promise<SeedReport> {
  const startedAt = Date.now();
  const onProgress = options?.onProgress;
  const warnings: string[] = [];

  let settings = await getSettings();
  const envHomeAddress = process.env.HOME_ADDRESS?.trim();

  const hasDefaultCoords =
    Math.abs(settings.homeLat - DEFAULT_HOME_LAT) < 1e-4 &&
    Math.abs(settings.homeLng - DEFAULT_HOME_LNG) < 1e-4;

  if (
    envHomeAddress &&
    hasDefaultCoords &&
    (settings.homeAddress !== envHomeAddress || envHomeAddress !== DEFAULT_HOME_LABEL)
  ) {
    onProgress?.(`Géocodage de l'adresse domicile : "${envHomeAddress}"...`);
    const geo = await geocodeAddress(envHomeAddress);
    if (geo) {
      settings = await withStorageLock(async () => {
        const current = await getSettings();
        const updated = {
          ...current,
          homeAddress: geo.address,
          homeLat: geo.lat,
          homeLng: geo.lng,
        };
        return saveSettings(updated);
      });
    } else {
      warnings.push(
        `Impossible de géocoder "${envHomeAddress}" via api-adresse.data.gouv.fr, coordonnées existantes conservées.`
      );
    }
  }

  const targetProfileId =
    options?.profileId?.trim() || settings.activeProfileId || DEFAULT_PROFILE_ID;
  let profile = getTargetProfileById(targetProfileId, settings.customProfiles);

  const { homeLat, homeLng, radiusKm, homeAddress } = settings;
  const fallbackCity = homeAddress.split(',')[0]?.trim() || 'Paris';

  // Si profil personnalisé sans codes NAF résolus, enrichir dynamiquement avant collecte
  if (
    profile.isCustom &&
    profile.nafCodes.length === 0 &&
    profile.customQuery?.trim()
  ) {
    onProgress?.(
      `Résolution automatique des codes NAF pour la cible personnalisée « ${profile.customQuery} »...`
    );
    const enriched = await resolveCustomTargetProfile({
      query: profile.customQuery,
      name: profile.name,
      defaultRadiusKm: profile.defaultRadiusKm,
      homeLat,
      homeLng,
    });
    profile = {
      ...enriched,
      id: profile.id,
      name: profile.name,
      defaultRadiusKm: profile.defaultRadiusKm,
    };

    // Persister l'enrichissement dans customProfiles si applicable
    if (profile.nafCodes.length > 0) {
      await withStorageLock(async () => {
        const current = await getSettings();
        const idx = current.customProfiles.findIndex((p) => p.id === profile.id);
        if (idx !== -1) {
          const nextCustom = [...current.customProfiles];
          nextCustom[idx] = profile;
          await saveSettings({ ...current, customProfiles: nextCustom });
        }
      });
    }
  }

  onProgress?.(
    `Démarrage du recensement [${profile.name}] autour de "${homeAddress}" (${homeLat.toFixed(4)}, ${homeLng.toFixed(4)}) — Rayon : ${radiusKm} km`
  );

  // 1. Collecte SIRENE
  const sireneCandidates = await fetchSireneCandidates(
    profile,
    homeLat,
    homeLng,
    radiusKm,
    fallbackCity,
    warnings,
    onProgress
  );

  // 2. Collecte OpenStreetMap Overpass
  const osmCandidates = await fetchOsmCandidates(
    profile,
    homeLat,
    homeLng,
    radiusKm,
    fallbackCity,
    warnings,
    onProgress
  );

  // 3. Collecte optionnelle Google Places API (New)
  const googleApiKey = process.env.GOOGLE_PLACES_API_KEY?.trim();
  const googleCandidates = googleApiKey
    ? await fetchGooglePlacesCandidates(
        profile,
        googleApiKey,
        homeLat,
        homeLng,
        radiusKm,
        warnings,
        onProgress
      )
    : [];

  if (!googleApiKey) {
    onProgress?.(
      '  [Google Places] Ignoré (GOOGLE_PLACES_API_KEY non défini — mode 100 % gratuit SIRENE + OSM).'
    );
  }

  // 4. Déduplication multi-sources avec les règles du profil actif
  const allRawCandidates = [...sireneCandidates, ...osmCandidates, ...googleCandidates];
  const deduplicated = deduplicateCandidates(allRawCandidates, profile);
  onProgress?.(
    `Déduplication terminée : ${deduplicated.length} établissements uniques issus de ${allRawCandidates.length} entrées brutes.`
  );

  // 5. Fusion sécurisée isolée dans le stockage de `profile.id`
  let addedCount = 0;
  let updatedCount = 0;
  let totalCount = 0;

  await withStorageLock(async () => {
    const existingProspects = await getProspects(profile.id);
    const finalProspects: Prospect[] = existingProspects.map((p) => ({
      ...p,
      profileId: p.profileId || profile.id,
    }));
    const matchedExistingIds = new Set<string>();
    const nowIso = new Date().toISOString();

    for (const cand of deduplicated) {
      const existingMatch = finalProspects.find(
        (existing) =>
          !matchedExistingIds.has(existing.id) &&
          (existing.buildingKey === cand.buildingKey ||
            haversineDistanceKm(existing.lat, existing.lng, cand.lat, cand.lng) < 0.03) &&
          areNamesSimilar(existing.name, cand.name)
      );

      if (existingMatch) {
        matchedExistingIds.add(existingMatch.id);
        let enriched = false;

        if (!existingMatch.phone && cand.phone) {
          existingMatch.phone = cand.phone;
          enriched = true;
        }
        if (!existingMatch.website && cand.website) {
          existingMatch.website = cand.website;
          enriched = true;
        }
        if (
          (!existingMatch.openingHours || existingMatch.openingHours.length === 0) &&
          cand.openingHours &&
          cand.openingHours.length > 0
        ) {
          existingMatch.openingHours = cand.openingHours;
          enriched = true;
        }
        if (!existingMatch.nafCode && cand.nafCode) {
          existingMatch.nafCode = cand.nafCode;
          enriched = true;
        }

        if (enriched) {
          updatedCount += 1;
        }
      } else {
        const newProspect: Prospect = {
          id: crypto.randomUUID(),
          name: cand.name,
          category: cand.category,
          priority: cand.priority,
          address: cand.address,
          lat: cand.lat,
          lng: cand.lng,
          buildingKey: computeBuildingKey(cand.lat, cand.lng, cand.address),
          source: cand.source,
          ...(cand.nafCode ? { nafCode: cand.nafCode } : {}),
          ...(cand.phone ? { phone: cand.phone } : {}),
          ...(cand.website ? { website: cand.website } : {}),
          ...(cand.openingHours && cand.openingHours.length > 0
            ? { openingHours: cand.openingHours }
            : {}),
          status: 'todo',
          notes: '',
          createdAt: nowIso,
          profileId: profile.id,
        };

        finalProspects.push(newProspect);
        addedCount += 1;
      }
    }

    await saveProspects(finalProspects, profile.id);
    totalCount = finalProspects.length;
  });

  const durationMs = Date.now() - startedAt;
  onProgress?.(
    `Recensement [${profile.id}] terminé en ${(durationMs / 1000).toFixed(1)} s : +${addedCount} ajoutés, ${updatedCount} enrichis, ${totalCount} au total.`
  );

  return {
    profileId: profile.id,
    addedCount,
    updatedCount,
    totalCount,
    sources: {
      sirene: sireneCandidates.length,
      osm: osmCandidates.length,
      google: googleCandidates.length,
    },
    warnings,
    durationMs,
  };
}
