import { AsyncLocalStorage } from 'node:async_hooks';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type {
  AppSettings,
  BuildingAggregateStatus,
  BuildingGroup,
  Priority,
  Prospect,
  SavedTour,
  TransportMode,
  TransportSpeeds,
} from '@/types';
import { DEFAULT_PROFILE_ID } from './targetProfiles';

const DATA_DIR = path.join(process.cwd(), 'data');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const LEGACY_PROSPECTS_FILE = path.join(DATA_DIR, 'prospects.json');
const LEGACY_TOURS_FILE = path.join(DATA_DIR, 'tours.json');

const EARTH_RADIUS_KM = 6371;

const VALID_TRANSPORT_MODES = new Set<TransportMode>([
  'foot-walking',
  'cycling-regular',
  'driving-car',
]);

const lockContext = new AsyncLocalStorage<boolean>();
let lockQueue: Promise<void> = Promise.resolve();
let tmpWriteCounter = 0;

export function getDefaultSettings(): AppSettings {
  const defaultFootSpeed = 5.5;
  return {
    homeAddress: process.env.HOME_ADDRESS?.trim() || 'Place de la République, 75003 Paris, France',
    homeLat: 48.8674,
    homeLng: 2.3638,
    radiusKm: 5,
    transportMode: 'foot-walking',
    speedsKmH: {
      'foot-walking': defaultFootSpeed,
      'cycling-regular': 18,
      'driving-car': 35,
    },
    useOrsCarDuration: true,
    walkingPaceKmH: defaultFootSpeed,
    stopDurationMin: 4,
    activeProfileId: DEFAULT_PROFILE_ID,
    customProfiles: [],
  };
}

/**
 * Nettoie un identifiant de profil cible (`[a-z0-9-_]`) avec repli sur `'sante-sport'`.
 */
export function sanitizeProfileId(profileId?: string): string {
  if (!profileId || typeof profileId !== 'string') {
    return DEFAULT_PROFILE_ID;
  }
  const cleaned = profileId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '');
  return cleaned || DEFAULT_PROFILE_ID;
}

export function getProfileDir(profileId: string): string {
  return path.join(DATA_DIR, 'profiles', sanitizeProfileId(profileId));
}

export function getProfileProspectsFile(profileId: string): string {
  return path.join(getProfileDir(profileId), 'prospects.json');
}

export function getProfileToursFile(profileId: string): string {
  return path.join(getProfileDir(profileId), 'tours.json');
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Exécute une opération de lecture/écriture de manière séquentielle en mémoire
 * afin d'éviter toute condition de course lors de requêtes API concurrentes.
 * Réentrant via AsyncLocalStorage pour éviter tout interblocage si imbriqué.
 */
export async function withStorageLock<T>(fn: () => Promise<T>): Promise<T> {
  if (lockContext.getStore()) {
    return fn();
  }

  const previous = lockQueue;
  let release!: () => void;
  lockQueue = new Promise<void>((resolve) => {
    release = resolve;
  });

  await previous;
  try {
    return await lockContext.run(true, fn);
  } finally {
    release();
  }
}

export async function atomicWriteJson(filePath: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const uniqueSuffix = `${process.pid}.${Date.now()}.${++tmpWriteCounter}`;
  const tmpPath = `${filePath}.${uniqueSuffix}.tmp`;
  const payload = JSON.stringify(data, null, 2) + '\n';

  await fs.writeFile(tmpPath, payload, 'utf-8');

  const transientCodes = new Set(['EPERM', 'EACCES', 'EBUSY', 'EEXIST']);
  let lastError: unknown;

  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      await fs.rename(tmpPath, filePath);
      return;
    } catch (err) {
      lastError = err;
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code && transientCodes.has(code)) {
        await delay(25 * attempt);
        continue;
      }
      break;
    }
  }

  // Fallback Windows si le rename atomique reste bloqué par un verrou transitoire (indexeur / antivirus)
  try {
    await fs.copyFile(tmpPath, filePath);
    await fs.unlink(tmpPath).catch(() => undefined);
    return;
  } catch {
    await fs.unlink(tmpPath).catch(() => undefined);
    throw lastError;
  }
}

async function readJsonFile<T>(filePath: string): Promise<T | null> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    if (!raw.trim()) {
      return null;
    }
    return JSON.parse(raw) as T;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Migration douce automatique des anciens fichiers `data/prospects.json` et `data/tours.json`
 * vers `data/profiles/sante-sport/` lors du premier accès au profil `sante-sport`.
 */
async function migrateLegacyFileIfNeeded(
  profileId: string,
  legacyFilePath: string,
  targetFilePath: string
): Promise<void> {
  if (sanitizeProfileId(profileId) !== DEFAULT_PROFILE_ID) {
    return;
  }

  if (await fileExists(targetFilePath)) {
    return;
  }

  if (!(await fileExists(legacyFilePath))) {
    return;
  }

  try {
    const raw = await fs.readFile(legacyFilePath, 'utf-8');
    const trimmed = raw.trim();
    if (!trimmed) {
      return;
    }

    const parsed = JSON.parse(trimmed) as unknown;
    if (Array.isArray(parsed) && parsed.length > 0) {
      await atomicWriteJson(targetFilePath, parsed);
      await fs.unlink(legacyFilePath).catch(() => undefined);
    }
  } catch {
    // Si l'ancien fichier est illisible ou absent, ignorer sans bloquer
  }
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Calcule la distance orthodromique (Haversine) en kilomètres entre deux coordonnées GPS.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const rLat1 = toRadians(lat1);
  const rLat2 = toRadians(lat2);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));

  return EARTH_RADIUS_KM * c;
}

/**
 * Génère une clé de groupement physique déterministe (grille géographique ~15 m).
 */
export function computeBuildingKey(lat: number, lng: number, _address?: string): string {
  return `${lat.toFixed(4)}_${lng.toFixed(4)}`;
}

function computeBuildingAggregateStatus(prospects: Prospect[]): BuildingAggregateStatus {
  if (prospects.length === 0) {
    return 'todo';
  }

  const isDoneOnSite = (status: Prospect['status']): boolean =>
    status === 'flyer_dropped' || status === 'met' || status === 'ignored';

  const isVisitedOnSite = (status: Prospect['status']): boolean =>
    status === 'flyer_dropped' || status === 'met';

  const remaining = prospects.filter((p) => !isDoneOnSite(p.status));

  // Tous les prospects sont traités sur place (flyer_dropped, met ou ignored)
  if (remaining.length === 0) {
    return 'done';
  }

  const hasVisitedOnSite = prospects.some((p) => isVisitedOnSite(p.status));

  // Mélange de visités sur place (flyer_dropped / met) et de restants (todo / absent / contacted_remote)
  if (hasVisitedOnSite) {
    return 'partial';
  }

  // Aucun visité sur place, et uniquement des 'absent' parmi les non-terminés
  if (remaining.every((p) => p.status === 'absent')) {
    return 'absent';
  }

  // Mélange d'absents et de todo / contacted_remote
  if (remaining.some((p) => p.status === 'absent')) {
    return 'partial';
  }

  // Tous les non-terminés sont 'todo' ou 'contacted_remote' sans visite terrain
  return 'todo';
}

function computeHighestPriority(prospects: Prospect[]): Priority {
  const activeProspects = prospects.filter((p) => p.status !== 'ignored');
  const pool = activeProspects.length > 0 ? activeProspects : prospects;

  let best: Priority = 3;
  for (const p of pool) {
    if (p.priority < best) {
      best = p.priority;
    }
  }
  return best;
}

/**
 * Regroupe les prospects par bâtiment physique (`buildingKey`) et calcule
 * la priorité maximale ainsi que le statut agrégé de chaque bâtiment.
 */
export function groupProspectsByBuilding(prospects: Prospect[]): BuildingGroup[] {
  const groupsMap = new Map<string, Prospect[]>();

  for (const prospect of prospects) {
    const key =
      prospect.buildingKey ||
      computeBuildingKey(prospect.lat, prospect.lng, prospect.address);
    const bucket = groupsMap.get(key);
    if (bucket) {
      bucket.push(prospect);
    } else {
      groupsMap.set(key, [prospect]);
    }
  }

  const buildingGroups: BuildingGroup[] = [];

  for (const [buildingKey, items] of groupsMap.entries()) {
    const sortedProspects = [...items].sort((a, b) => {
      const aIgnored = a.status === 'ignored' ? 1 : 0;
      const bIgnored = b.status === 'ignored' ? 1 : 0;
      if (aIgnored !== bIgnored) return aIgnored - bIgnored;
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' });
    });

    // Adresse la plus informative disponible parmi les prospects du bâtiment
    let bestAddress = sortedProspects[0]?.address ?? '';
    for (const p of sortedProspects) {
      if (p.address && p.address.trim().length > bestAddress.trim().length) {
        bestAddress = p.address.trim();
      }
    }

    const avgLat =
      sortedProspects.reduce((sum, p) => sum + p.lat, 0) / sortedProspects.length;
    const avgLng =
      sortedProspects.reduce((sum, p) => sum + p.lng, 0) / sortedProspects.length;

    buildingGroups.push({
      buildingKey,
      address: bestAddress,
      lat: avgLat,
      lng: avgLng,
      prospects: sortedProspects,
      highestPriority: computeHighestPriority(sortedProspects),
      aggregateStatus: computeBuildingAggregateStatus(sortedProspects),
    });
  }

  return buildingGroups.sort((a, b) => {
    if (a.highestPriority !== b.highestPriority) {
      return a.highestPriority - b.highestPriority;
    }
    return a.address.localeCompare(b.address, 'fr', { sensitivity: 'base' });
  });
}

export async function getSettings(): Promise<AppSettings> {
  const defaults = getDefaultSettings();
  const stored = await readJsonFile<Partial<AppSettings>>(SETTINGS_FILE);

  if (!stored) {
    await atomicWriteJson(SETTINGS_FILE, defaults);
    return defaults;
  }

  const legacyWalkingPace =
    typeof stored.walkingPaceKmH === 'number' &&
    Number.isFinite(stored.walkingPaceKmH) &&
    stored.walkingPaceKmH > 0
      ? stored.walkingPaceKmH
      : undefined;

  const rawSpeeds = stored.speedsKmH;
  const footSpeed =
    typeof rawSpeeds?.['foot-walking'] === 'number' &&
    Number.isFinite(rawSpeeds['foot-walking']) &&
    rawSpeeds['foot-walking'] > 0
      ? rawSpeeds['foot-walking']
      : legacyWalkingPace ?? defaults.speedsKmH['foot-walking'];

  const cyclingSpeed =
    typeof rawSpeeds?.['cycling-regular'] === 'number' &&
    Number.isFinite(rawSpeeds['cycling-regular']) &&
    rawSpeeds['cycling-regular'] > 0
      ? rawSpeeds['cycling-regular']
      : defaults.speedsKmH['cycling-regular'];

  const carSpeed =
    typeof rawSpeeds?.['driving-car'] === 'number' &&
    Number.isFinite(rawSpeeds['driving-car']) &&
    rawSpeeds['driving-car'] > 0
      ? rawSpeeds['driving-car']
      : defaults.speedsKmH['driving-car'];

  const speedsKmH: TransportSpeeds = {
    'foot-walking': footSpeed,
    'cycling-regular': cyclingSpeed,
    'driving-car': carSpeed,
  };

  const transportMode: TransportMode =
    stored.transportMode && VALID_TRANSPORT_MODES.has(stored.transportMode)
      ? stored.transportMode
      : defaults.transportMode;

  const activeProfileId =
    typeof stored.activeProfileId === 'string' && stored.activeProfileId.trim()
      ? sanitizeProfileId(stored.activeProfileId)
      : defaults.activeProfileId;

  const customProfiles = Array.isArray(stored.customProfiles)
    ? stored.customProfiles
    : defaults.customProfiles;

  return {
    homeAddress:
      typeof stored.homeAddress === 'string' && stored.homeAddress.trim()
        ? stored.homeAddress.trim()
        : defaults.homeAddress,
    homeLat:
      typeof stored.homeLat === 'number' && Number.isFinite(stored.homeLat)
        ? stored.homeLat
        : defaults.homeLat,
    homeLng:
      typeof stored.homeLng === 'number' && Number.isFinite(stored.homeLng)
        ? stored.homeLng
        : defaults.homeLng,
    radiusKm:
      typeof stored.radiusKm === 'number' &&
      Number.isFinite(stored.radiusKm) &&
      stored.radiusKm > 0
        ? stored.radiusKm
        : defaults.radiusKm,
    transportMode,
    speedsKmH,
    useOrsCarDuration:
      typeof stored.useOrsCarDuration === 'boolean'
        ? stored.useOrsCarDuration
        : defaults.useOrsCarDuration,
    walkingPaceKmH: speedsKmH['foot-walking'],
    stopDurationMin:
      typeof stored.stopDurationMin === 'number' &&
      Number.isFinite(stored.stopDurationMin) &&
      stored.stopDurationMin >= 0
        ? stored.stopDurationMin
        : defaults.stopDurationMin,
    activeProfileId,
    customProfiles,
  };
}

export async function saveSettings(settings: AppSettings): Promise<AppSettings> {
  const normalized: AppSettings = {
    ...settings,
    walkingPaceKmH: settings.speedsKmH['foot-walking'],
    activeProfileId: sanitizeProfileId(settings.activeProfileId),
  };
  await atomicWriteJson(SETTINGS_FILE, normalized);
  return normalized;
}

async function resolveEffectiveProfileId(profileId?: string): Promise<string> {
  if (profileId && profileId.trim()) {
    return sanitizeProfileId(profileId);
  }
  const settings = await getSettings();
  return sanitizeProfileId(settings.activeProfileId || DEFAULT_PROFILE_ID);
}

export async function getProspects(profileId?: string): Promise<Prospect[]> {
  const resolvedProfileId = await resolveEffectiveProfileId(profileId);
  const filePath = getProfileProspectsFile(resolvedProfileId);

  await migrateLegacyFileIfNeeded(
    resolvedProfileId,
    LEGACY_PROSPECTS_FILE,
    filePath
  );

  const stored = await readJsonFile<Prospect[]>(filePath);
  if (!stored || !Array.isArray(stored)) {
    await atomicWriteJson(filePath, []);
    return [];
  }
  return stored;
}

export async function saveProspects(
  prospects: Prospect[],
  profileId?: string
): Promise<void> {
  const resolvedProfileId = await resolveEffectiveProfileId(profileId);
  const filePath = getProfileProspectsFile(resolvedProfileId);
  await atomicWriteJson(filePath, prospects);
}

function normalizeSavedTour(
  tour: Partial<SavedTour> & { id: string; name: string; createdAt: string },
  fallbackProfileId: string
): SavedTour {
  const transportMode: TransportMode =
    tour.transportMode && VALID_TRANSPORT_MODES.has(tour.transportMode)
      ? tour.transportMode
      : 'foot-walking';

  const travelDurationMin =
    typeof tour.travelDurationMin === 'number' && Number.isFinite(tour.travelDurationMin)
      ? tour.travelDurationMin
      : typeof tour.walkingDurationMin === 'number' &&
          Number.isFinite(tour.walkingDurationMin)
        ? tour.walkingDurationMin
        : 0;

  return {
    id: tour.id,
    name: tour.name,
    createdAt: tour.createdAt,
    ...(tour.completedAt ? { completedAt: tour.completedAt } : {}),
    status: tour.status === 'completed' ? 'completed' : 'planned',
    profileId:
      typeof tour.profileId === 'string' && tour.profileId.trim()
        ? sanitizeProfileId(tour.profileId)
        : fallbackProfileId,
    transportMode,
    buildingKeys: Array.isArray(tour.buildingKeys) ? tour.buildingKeys : [],
    distanceKm:
      typeof tour.distanceKm === 'number' && Number.isFinite(tour.distanceKm)
        ? tour.distanceKm
        : 0,
    travelDurationMin,
    walkingDurationMin: travelDurationMin,
    stopDurationMin:
      typeof tour.stopDurationMin === 'number' && Number.isFinite(tour.stopDurationMin)
        ? tour.stopDurationMin
        : 0,
    totalDurationMin:
      typeof tour.totalDurationMin === 'number' && Number.isFinite(tour.totalDurationMin)
        ? tour.totalDurationMin
        : travelDurationMin + (tour.stopDurationMin ?? 0),
    elevationGainM:
      typeof tour.elevationGainM === 'number' && Number.isFinite(tour.elevationGainM)
        ? tour.elevationGainM
        : 0,
    elevationLossM:
      typeof tour.elevationLossM === 'number' && Number.isFinite(tour.elevationLossM)
        ? tour.elevationLossM
        : 0,
    paceKmH:
      typeof tour.paceKmH === 'number' && Number.isFinite(tour.paceKmH) && tour.paceKmH > 0
        ? tour.paceKmH
        : 5.5,
    routingMode: tour.routingMode === 'ors' ? 'ors' : 'fallback',
    geometry: Array.isArray(tour.geometry) ? tour.geometry : [],
  };
}

export async function getTours(profileId?: string): Promise<SavedTour[]> {
  const resolvedProfileId = await resolveEffectiveProfileId(profileId);
  const filePath = getProfileToursFile(resolvedProfileId);

  await migrateLegacyFileIfNeeded(
    resolvedProfileId,
    LEGACY_TOURS_FILE,
    filePath
  );

  const stored = await readJsonFile<SavedTour[]>(filePath);
  if (!stored || !Array.isArray(stored)) {
    await atomicWriteJson(filePath, []);
    return [];
  }

  return stored.map((t) => normalizeSavedTour(t, resolvedProfileId));
}

export async function saveTours(
  tours: SavedTour[],
  profileId?: string
): Promise<void> {
  const resolvedProfileId = await resolveEffectiveProfileId(profileId);
  const filePath = getProfileToursFile(resolvedProfileId);
  await atomicWriteJson(filePath, tours);
}
