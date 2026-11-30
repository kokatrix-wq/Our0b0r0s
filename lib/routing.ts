import { haversineDistanceKm } from '@/lib/storage';
import type {
  OptimizationGain,
  RouteMetrics,
  TransportMode,
  TransportSpeeds,
} from '@/types';

const ORS_OPTIMIZATION_URL = 'https://api.openrouteservice.org/optimization';
const ORS_OPTIMIZATION_FALLBACK_URL = 'https://api.heigit.org/vroom/v0';

const ORS_TIMEOUT_MS = 15_000;
const ORS_FALLBACK_TIMEOUT_MS = 10_000;
const DEFAULT_STOP_DURATION_MIN = 4;

export const DEFAULT_SPEEDS_KMH: TransportSpeeds = {
  'foot-walking': 5.5,
  'cycling-regular': 18,
  'driving-car': 35,
};

export const DETOUR_FACTOR_BY_MODE: Record<TransportMode, number> = {
  'foot-walking': 1.28,
  'cycling-regular': 1.22,
  'driving-car': 1.32,
};

export interface RoutingStop {
  buildingKey: string;
  lat: number;
  lng: number;
}

export interface ComputeMultimodalTourParams {
  homeLat: number;
  homeLng: number;
  stops: RoutingStop[];
  optimizeOrder: boolean;
  transportMode?: TransportMode;
  speedKmH?: number;
  walkingPaceKmH?: number;
  stopDurationMinPerStop: number;
  useOrsCarDuration?: boolean;
  previousOrderBuildingKeys?: string[];
  previousDistanceKm?: number;
  previousDurationMin?: number;
}

export interface ComputeWalkingTourParams {
  homeLat: number;
  homeLng: number;
  stops: RoutingStop[];
  optimizeOrder: boolean;
  walkingPaceKmH: number;
  stopDurationMinPerStop: number;
  transportMode?: TransportMode;
  speedKmH?: number;
  useOrsCarDuration?: boolean;
  previousOrderBuildingKeys?: string[];
  previousDistanceKm?: number;
  previousDurationMin?: number;
}

function getOrsDirectionsUrl(transportMode: TransportMode): string {
  return `https://api.openrouteservice.org/v2/directions/${transportMode}/geojson`;
}

function getOrsDirectionsFallbackUrl(transportMode: TransportMode): string {
  return `https://api.heigit.org/openrouteservice/v2/directions/${transportMode}/geojson`;
}

function isValidTransportMode(mode: unknown): mode is TransportMode {
  return (
    mode === 'foot-walking' ||
    mode === 'cycling-regular' ||
    mode === 'driving-car'
  );
}

/**
 * Convertit des coordonnées internes/Leaflet `[lat, lng]`
 * vers le format OpenRouteService / GeoJSON `[lng, lat]`.
 */
export function toOrsCoord(lat: number, lng: number): [number, number] {
  return [lng, lat];
}

/**
 * Convertit une coordonnée GeoJSON / OpenRouteService `[lng, lat, alt?]`
 * vers le format interne/Leaflet `[lat, lng]`.
 */
export function fromGeoJsonCoord(coord: number[]): [number, number] {
  if (!Array.isArray(coord) || coord.length < 2) {
    throw new Error('Coordonnée GeoJSON invalide (longueur < 2).');
  }
  const lng = coord[0];
  const lat = coord[1];
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180
  ) {
    throw new Error(`Coordonnée GeoJSON hors bornes géographiques: [${lng}, ${lat}]`);
  }
  return [lat, lng];
}

interface OrsOptimizationStep {
  type?: string;
  job?: number;
  id?: number;
}

interface OrsOptimizationResponse {
  routes?: Array<{
    steps?: OrsOptimizationStep[];
  }>;
  unassigned?: Array<{
    id?: number;
  }>;
}

interface OrsDirectionsGeoJsonResponse {
  features?: Array<{
    geometry?: {
      coordinates?: number[][];
    };
    properties?: {
      ascent?: number;
      descent?: number;
      summary?: {
        distance?: number;
        duration?: number;
      };
    };
  }>;
}

/**
 * Heuristique locale Nearest Neighbor depuis le domicile suivie d'une amélioration
 * locale 2-opt sur boucle fermée (Domicile -> S1 -> ... -> SN -> Domicile).
 */
export function optimizeStopsLocallyTwoOpt(
  homeLat: number,
  homeLng: number,
  stops: RoutingStop[]
): RoutingStop[] {
  if (stops.length < 2) {
    return [...stops];
  }

  // 1. Construction initiale par plus proche voisin depuis le domicile
  const remaining = [...stops];
  const nnRoute: RoutingStop[] = [];
  let curLat = homeLat;
  let curLng = homeLng;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const candidate = remaining[i];
      const d = haversineDistanceKm(curLat, curLng, candidate.lat, candidate.lng);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const [chosen] = remaining.splice(bestIdx, 1);
    nnRoute.push(chosen);
    curLat = chosen.lat;
    curLng = chosen.lng;
  }

  if (nnRoute.length < 3) {
    // Pour 2 arrêts, la boucle fermée Home -> A -> B -> Home a exactement la même longueur que Home -> B -> A -> Home
    return nnRoute;
  }

  // 2. Amélioration locale 2-opt sur la boucle fermée [Home, ...nnRoute, Home]
  interface Point {
    lat: number;
    lng: number;
    stop?: RoutingStop;
  }

  const chain: Point[] = [
    { lat: homeLat, lng: homeLng },
    ...nnRoute.map((s) => ({ lat: s.lat, lng: s.lng, stop: s })),
    { lat: homeLat, lng: homeLng },
  ];

  const n = nnRoute.length;
  const maxPasses = 200;
  let pass = 0;
  let improved = true;

  while (improved && pass < maxPasses) {
    improved = false;
    pass++;
    for (let i = 1; i <= n - 1; i++) {
      for (let k = i + 1; k <= n; k++) {
        const a = chain[i - 1];
        const b = chain[i];
        const c = chain[k];
        const d = chain[k + 1];

        const currentEdges =
          haversineDistanceKm(a.lat, a.lng, b.lat, b.lng) +
          haversineDistanceKm(c.lat, c.lng, d.lat, d.lng);
        const swappedEdges =
          haversineDistanceKm(a.lat, a.lng, c.lat, c.lng) +
          haversineDistanceKm(b.lat, b.lng, d.lat, d.lng);

        if (swappedEdges + 1e-9 < currentEdges) {
          // Inversion du segment [i..k]
          let left = i;
          let right = k;
          while (left < right) {
            const tmp = chain[left];
            chain[left] = chain[right];
            chain[right] = tmp;
            left++;
            right--;
          }
          improved = true;
        }
      }
    }
  }

  return chain.slice(1, n + 1).map((pt) => pt.stop as RoutingStop);
}

/**
 * Estime la distance (km) d'une boucle fermée [Home -> ...stops -> Home]
 * via Haversine × facteur de détour du mode actif.
 */
function estimateLoopDistanceKm(
  homeLat: number,
  homeLng: number,
  stops: RoutingStop[],
  transportMode: TransportMode
): number {
  if (stops.length === 0) {
    return 0;
  }

  const detourFactor = DETOUR_FACTOR_BY_MODE[transportMode];
  const loopCoords: [number, number][] = [
    [homeLat, homeLng],
    ...stops.map((s): [number, number] => [s.lat, s.lng]),
    [homeLat, homeLng],
  ];

  let rawKm = 0;
  for (let i = 1; i < loopCoords.length; i++) {
    rawKm += haversineDistanceKm(
      loopCoords[i - 1][0],
      loopCoords[i - 1][1],
      loopCoords[i][0],
      loopCoords[i][1]
    );
  }

  return Math.round(rawKm * detourFactor * 100) / 100;
}

/**
 * Calcule le gain d'optimisation (distance et durée économisées, changement d'ordre)
 * lorsqu'une optimisation de l'ordre est demandée.
 */
function computeOptimizationGain(
  params: ComputeMultimodalTourParams,
  orderedBuildingKeys: string[],
  distanceKm: number,
  travelDurationMin: number,
  transportMode: TransportMode,
  effectiveSpeedKmH: number
): OptimizationGain | undefined {
  if (!params.optimizeOrder) {
    return undefined;
  }

  if (params.stops.length < 2) {
    return {
      savedDistanceKm: 0,
      savedDurationMin: 0,
      orderChanged: false,
    };
  }

  const validKeySet = new Set(orderedBuildingKeys);
  const seenPrev = new Set<string>();
  const filteredPrevKeys: string[] = [];
  if (Array.isArray(params.previousOrderBuildingKeys)) {
    for (const key of params.previousOrderBuildingKeys) {
      if (typeof key === 'string' && validKeySet.has(key) && !seenPrev.has(key)) {
        seenPrev.add(key);
        filteredPrevKeys.push(key);
      }
    }
  }

  const initialKeys =
    filteredPrevKeys.length === orderedBuildingKeys.length
      ? filteredPrevKeys
      : params.stops.map((s) => s.buildingKey);

  const orderChanged = orderedBuildingKeys.some((k, idx) => k !== initialKeys[idx]);

  if (!orderChanged) {
    return {
      savedDistanceKm: 0,
      savedDurationMin: 0,
      orderChanged: false,
    };
  }

  const hasPreviousDistance =
    typeof params.previousDistanceKm === 'number' &&
    Number.isFinite(params.previousDistanceKm) &&
    params.previousDistanceKm > 0;
  const hasPreviousDuration =
    typeof params.previousDurationMin === 'number' &&
    Number.isFinite(params.previousDurationMin) &&
    params.previousDurationMin > 0;

  let baselineDistanceKm: number;
  let baselineTravelDurationMin: number;

  if (hasPreviousDistance && hasPreviousDuration) {
    baselineDistanceKm = params.previousDistanceKm as number;
    baselineTravelDurationMin = params.previousDurationMin as number;
  } else {
    const stopByKey = new Map(params.stops.map((s) => [s.buildingKey, s]));
    const initialOrderedStops = initialKeys
      .map((k) => stopByKey.get(k))
      .filter((s): s is RoutingStop => Boolean(s));

    baselineDistanceKm = estimateLoopDistanceKm(
      params.homeLat,
      params.homeLng,
      initialOrderedStops,
      transportMode
    );
    baselineTravelDurationMin = Math.round(
      (baselineDistanceKm / effectiveSpeedKmH) * 60
    );
  }

  const rawSavedKm = Math.round((baselineDistanceKm - distanceKm) * 100) / 100;
  const rawSavedMin = Math.round(baselineTravelDurationMin - travelDurationMin);

  return {
    savedDistanceKm: Math.max(0, rawSavedKm),
    savedDurationMin: Math.max(0, rawSavedMin),
    orderChanged: true,
  };
}

/**
 * Calcule la tournée en mode secours local (Haversine × facteur de détour du mode actif + 2-opt).
 */
function computeFallbackTour(
  params: ComputeMultimodalTourParams,
  transportMode: TransportMode,
  effectiveSpeedKmH: number,
  stopDurationPerStop: number,
  useOrsCarDuration: boolean,
  fallbackReason: string,
  precomputedOrderedStops?: RoutingStop[]
): RouteMetrics {
  const orderedStops =
    precomputedOrderedStops ??
    (params.optimizeOrder && params.stops.length >= 2
      ? optimizeStopsLocallyTwoOpt(params.homeLat, params.homeLng, params.stops)
      : [...params.stops]);

  const loopCoords: [number, number][] = [
    [params.homeLat, params.homeLng],
    ...orderedStops.map((s): [number, number] => [s.lat, s.lng]),
    [params.homeLat, params.homeLng],
  ];

  const distanceKm = estimateLoopDistanceKm(
    params.homeLat,
    params.homeLng,
    orderedStops,
    transportMode
  );
  const travelDurationMin = Math.round((distanceKm / effectiveSpeedKmH) * 60);
  const stopDurationMin = Math.round(orderedStops.length * stopDurationPerStop);
  const totalDurationMin = travelDurationMin + stopDurationMin;
  const orderedBuildingKeys = orderedStops.map((s) => s.buildingKey);

  const optimizationGain = computeOptimizationGain(
    params,
    orderedBuildingKeys,
    distanceKm,
    travelDurationMin,
    transportMode,
    effectiveSpeedKmH
  );

  return {
    orderedBuildingKeys,
    distanceKm,
    travelDurationMin,
    walkingDurationMin: travelDurationMin,
    stopDurationMin,
    totalDurationMin,
    elevationGainM: 0,
    elevationLossM: 0,
    transportMode,
    paceKmH: effectiveSpeedKmH,
    useOrsCarDuration,
    routingMode: 'fallback',
    geometry: loopCoords,
    fallbackReason,
    ...(optimizationGain ? { optimizationGain } : {}),
  };
}

/**
 * Calcule le cumul de dénivelé positif et négatif depuis les altitudes GeoJSON `coord[2]`
 * lorsque `properties.ascent` / `properties.descent` ne sont pas fournis.
 */
function computeElevationFromCoords(rawCoords: number[][]): {
  ascentM: number;
  descentM: number;
} {
  let ascent = 0;
  let descent = 0;
  for (let i = 1; i < rawCoords.length; i++) {
    const prevAlt = rawCoords[i - 1]?.[2];
    const currAlt = rawCoords[i]?.[2];
    if (
      typeof prevAlt === 'number' &&
      Number.isFinite(prevAlt) &&
      typeof currAlt === 'number' &&
      Number.isFinite(currAlt)
    ) {
      const delta = currAlt - prevAlt;
      if (delta > 0) {
        ascent += delta;
      } else if (delta < 0) {
        descent += Math.abs(delta);
      }
    }
  }
  return {
    ascentM: Math.round(ascent),
    descentM: Math.round(descent),
  };
}

/**
 * Effectue un POST JSON vers l'endpoint officiel OpenRouteService avec bascule optionnelle
 * vers le miroir HeiGIT uniquement en cas d'erreur réseau, 404 ou 5xx.
 */
async function postOrsWithMirror(
  primaryUrl: string,
  fallbackUrl: string,
  orsApiKey: string,
  acceptHeader: string,
  payload: Record<string, unknown>
): Promise<Response> {
  const headers = {
    Authorization: orsApiKey,
    'Content-Type': 'application/json',
    Accept: acceptHeader,
  };
  const body = JSON.stringify(payload);

  try {
    const res = await fetch(primaryUrl, {
      method: 'POST',
      headers,
      body,
      signal: AbortSignal.timeout(ORS_TIMEOUT_MS),
    });

    // On ne retente le miroir HeiGIT que si le serveur principal est en erreur 5xx ou 404
    if (res.ok || (res.status < 500 && res.status !== 404)) {
      return res;
    }

    try {
      return await fetch(fallbackUrl, {
        method: 'POST',
        headers,
        body,
        signal: AbortSignal.timeout(ORS_FALLBACK_TIMEOUT_MS),
      });
    } catch {
      return res;
    }
  } catch (primaryErr) {
    try {
      return await fetch(fallbackUrl, {
        method: 'POST',
        headers,
        body,
        signal: AbortSignal.timeout(ORS_FALLBACK_TIMEOUT_MS),
      });
    } catch {
      throw primaryErr;
    }
  }
}

/**
 * Optimise l'ordre des arrêts via l'API OpenRouteService Optimization (VROOM).
 */
async function optimizeStopsWithOrs(
  orsApiKey: string,
  transportMode: TransportMode,
  homeOrsCoord: [number, number],
  stops: RoutingStop[]
): Promise<RoutingStop[]> {
  const stopByJobId = new Map<number, RoutingStop>();
  const jobs = stops.map((stop, index) => {
    const jobId = index + 1;
    stopByJobId.set(jobId, stop);
    return {
      id: jobId,
      location: toOrsCoord(stop.lat, stop.lng),
    };
  });

  const optRes = await postOrsWithMirror(
    ORS_OPTIMIZATION_URL,
    ORS_OPTIMIZATION_FALLBACK_URL,
    orsApiKey,
    'application/json',
    {
      jobs,
      vehicles: [
        {
          id: 1,
          profile: transportMode,
          start: homeOrsCoord,
          end: homeOrsCoord,
        },
      ],
    }
  );

  if (!optRes.ok) {
    const errBody = await optRes.text().catch(() => '');
    throw new Error(
      `ORS optimization HTTP ${optRes.status}${errBody ? `: ${errBody.slice(0, 140)}` : ''}`
    );
  }

  const optData = (await optRes.json()) as OrsOptimizationResponse;
  const steps = optData.routes?.[0]?.steps;

  if (!Array.isArray(steps) || steps.length === 0) {
    throw new Error('Réponse ORS optimization sans étapes exploitables.');
  }

  const reordered: RoutingStop[] = [];
  const visitedJobIds = new Set<number>();

  for (const step of steps) {
    if (step.type !== 'job') continue;
    const jobId = typeof step.job === 'number' ? step.job : step.id;
    if (typeof jobId === 'number' && !visitedJobIds.has(jobId)) {
      const matched = stopByJobId.get(jobId);
      if (matched) {
        visitedJobIds.add(jobId);
        reordered.push(matched);
      }
    }
  }

  // Sécurité : si `unassigned` est non vide ou qu'un arrêt manque, on le rattache à la fin
  for (const [jobId, stop] of stopByJobId.entries()) {
    if (!visitedJobIds.has(jobId)) {
      visitedJobIds.add(jobId);
      reordered.push(stop);
    }
  }

  return reordered;
}

/**
 * Récupère le tracé réel GeoJSON via OpenRouteService Directions pour le mode actif.
 * Pour `driving-car`, tente avec `elevation: true` puis retente avec `elevation: false` si ORS refuse.
 */
async function fetchOrsDirections(
  orsApiKey: string,
  transportMode: TransportMode,
  orsCoordinates: [number, number][]
): Promise<{ data: OrsDirectionsGeoJsonResponse; usedElevation: boolean }> {
  const primaryUrl = getOrsDirectionsUrl(transportMode);
  const fallbackUrl = getOrsDirectionsFallbackUrl(transportMode);

  let dirRes = await postOrsWithMirror(
    primaryUrl,
    fallbackUrl,
    orsApiKey,
    'application/geo+json, application/json',
    {
      coordinates: orsCoordinates,
      elevation: true,
    }
  );
  let usedElevation = true;

  // En voiture, si ORS refuse le paramètre elevation: true (400/406/422), on retente sans élévation
  if (
    !dirRes.ok &&
    transportMode === 'driving-car' &&
    dirRes.status >= 400 &&
    dirRes.status < 500 &&
    dirRes.status !== 401 &&
    dirRes.status !== 403 &&
    dirRes.status !== 429
  ) {
    dirRes = await postOrsWithMirror(
      primaryUrl,
      fallbackUrl,
      orsApiKey,
      'application/geo+json, application/json',
      {
        coordinates: orsCoordinates,
        elevation: false,
      }
    );
    usedElevation = false;
  }

  if (!dirRes.ok) {
    const errBody = await dirRes.text().catch(() => '');
    throw new Error(
      `ORS directions (${transportMode}) HTTP ${dirRes.status}${errBody ? `: ${errBody.slice(0, 140)}` : ''}`
    );
  }

  const data = (await dirRes.json()) as OrsDirectionsGeoJsonResponse;
  return { data, usedElevation };
}

/**
 * Calcule une boucle de prospection multimodale (Marche / Vélo / Voiture) aller-retour
 * depuis le domicile.
 * Utilise OpenRouteService (Optimization + Directions GeoJSON) si `ORS_API_KEY` est configurée,
 * avec bascule transparente de l'optimisation vers 2-opt local puis du tracé vers le mode secours
 * Haversine si nécessaire.
 */
export async function computeMultimodalTour(
  params: ComputeMultimodalTourParams
): Promise<RouteMetrics> {
  const transportMode: TransportMode = isValidTransportMode(params.transportMode)
    ? params.transportMode
    : 'foot-walking';

  const effectiveSpeedKmH =
    typeof params.speedKmH === 'number' &&
    Number.isFinite(params.speedKmH) &&
    params.speedKmH > 0
      ? params.speedKmH
      : typeof params.walkingPaceKmH === 'number' &&
          Number.isFinite(params.walkingPaceKmH) &&
          params.walkingPaceKmH > 0
        ? params.walkingPaceKmH
        : DEFAULT_SPEEDS_KMH[transportMode];

  const stopDurationPerStop =
    Number.isFinite(params.stopDurationMinPerStop) && params.stopDurationMinPerStop >= 0
      ? params.stopDurationMinPerStop
      : DEFAULT_STOP_DURATION_MIN;

  const useOrsCarDuration = params.useOrsCarDuration ?? true;
  const orsApiKey = process.env.ORS_API_KEY?.trim();

  if (params.stops.length === 0) {
    return {
      orderedBuildingKeys: [],
      distanceKm: 0,
      travelDurationMin: 0,
      walkingDurationMin: 0,
      stopDurationMin: 0,
      totalDurationMin: 0,
      elevationGainM: 0,
      elevationLossM: 0,
      transportMode,
      paceKmH: effectiveSpeedKmH,
      useOrsCarDuration,
      routingMode: orsApiKey ? 'ors' : 'fallback',
      geometry: [],
      ...(!orsApiKey
        ? {
            fallbackReason: `Clé ORS_API_KEY absente — estimation locale Haversine × ${DETOUR_FACTOR_BY_MODE[transportMode]} utilisée.`,
          }
        : {}),
      ...(params.optimizeOrder
        ? {
            optimizationGain: {
              savedDistanceKm: 0,
              savedDurationMin: 0,
              orderChanged: false,
            },
          }
        : {}),
    };
  }

  if (!orsApiKey) {
    return computeFallbackTour(
      params,
      transportMode,
      effectiveSpeedKmH,
      stopDurationPerStop,
      useOrsCarDuration,
      `Clé ORS_API_KEY absente — estimation locale Haversine × ${DETOUR_FACTOR_BY_MODE[transportMode]} utilisée.`
    );
  }

  let orderedStops = [...params.stops];
  const homeOrsCoord = toOrsCoord(params.homeLat, params.homeLng);

  // 1. Optimisation de l'ordre des arrêts via ORS Optimization, avec repli local 2-opt isolé
  if (params.optimizeOrder && params.stops.length >= 2) {
    try {
      orderedStops = await optimizeStopsWithOrs(
        orsApiKey,
        transportMode,
        homeOrsCoord,
        params.stops
      );
    } catch {
      // L'appel d'optimisation ORS a échoué : on bascule uniquement l'ordonnancement sur 2-opt local
      // et on tente quand même ORS Directions pour obtenir le tracé réel.
      orderedStops = optimizeStopsLocallyTwoOpt(
        params.homeLat,
        params.homeLng,
        params.stops
      );
    }
  }

  // 2. Tracé réel (piéton / cyclable / routier) via ORS Directions GeoJSON
  try {
    const orsCoordinates: [number, number][] = [
      homeOrsCoord,
      ...orderedStops.map((s) => toOrsCoord(s.lat, s.lng)),
      homeOrsCoord,
    ];

    const { data: dirData, usedElevation } = await fetchOrsDirections(
      orsApiKey,
      transportMode,
      orsCoordinates
    );

    const feature = dirData.features?.[0];
    const rawCoords = feature?.geometry?.coordinates;
    const distanceMeters = feature?.properties?.summary?.distance;
    const summaryDurationSeconds = feature?.properties?.summary?.duration;

    if (
      !feature ||
      !Array.isArray(rawCoords) ||
      rawCoords.length < 2 ||
      typeof distanceMeters !== 'number' ||
      !Number.isFinite(distanceMeters)
    ) {
      throw new Error('Réponse ORS directions GeoJSON incomplète.');
    }

    const geometry: [number, number][] = rawCoords.map(fromGeoJsonCoord);
    const distanceKm = Math.round((distanceMeters / 1000) * 100) / 100;

    let elevationGainM = 0;
    let elevationLossM = 0;
    if (usedElevation) {
      const fallbackElevation = computeElevationFromCoords(rawCoords);
      const rawAscent = feature.properties?.ascent;
      const rawDescent = feature.properties?.descent;

      elevationGainM =
        typeof rawAscent === 'number' && Number.isFinite(rawAscent) && rawAscent >= 0
          ? Math.round(rawAscent)
          : fallbackElevation.ascentM;
      elevationLossM =
        typeof rawDescent === 'number' && Number.isFinite(rawDescent) && rawDescent >= 0
          ? Math.round(rawDescent)
          : fallbackElevation.descentM;
    }

    let travelDurationMin: number;
    if (
      transportMode === 'driving-car' &&
      useOrsCarDuration !== false &&
      typeof summaryDurationSeconds === 'number' &&
      Number.isFinite(summaryDurationSeconds) &&
      summaryDurationSeconds > 0
    ) {
      travelDurationMin = Math.max(1, Math.round(summaryDurationSeconds / 60));
    } else {
      travelDurationMin = Math.round((distanceKm / effectiveSpeedKmH) * 60);
    }

    const stopDurationMin = Math.round(orderedStops.length * stopDurationPerStop);
    const totalDurationMin = travelDurationMin + stopDurationMin;
    const orderedBuildingKeys = orderedStops.map((s) => s.buildingKey);

    const optimizationGain = computeOptimizationGain(
      params,
      orderedBuildingKeys,
      distanceKm,
      travelDurationMin,
      transportMode,
      effectiveSpeedKmH
    );

    return {
      orderedBuildingKeys,
      distanceKm,
      travelDurationMin,
      walkingDurationMin: travelDurationMin,
      stopDurationMin,
      totalDurationMin,
      elevationGainM,
      elevationLossM,
      transportMode,
      paceKmH: effectiveSpeedKmH,
      useOrsCarDuration,
      routingMode: 'ors',
      geometry,
      ...(optimizationGain ? { optimizationGain } : {}),
    };
  } catch (error) {
    const reason =
      error instanceof Error
        ? `Indisponibilité OpenRouteService (${error.message}) — repli local activé.`
        : 'Indisponibilité OpenRouteService — repli local activé.';
    return computeFallbackTour(
      params,
      transportMode,
      effectiveSpeedKmH,
      stopDurationPerStop,
      useOrsCarDuration,
      reason,
      orderedStops
    );
  }
}

/**
 * Alias rétrocompatible vers `computeMultimodalTour` (mode marche par défaut).
 */
export async function computeWalkingTour(
  params: ComputeMultimodalTourParams | ComputeWalkingTourParams
): Promise<RouteMetrics> {
  return computeMultimodalTour({
    ...params,
    transportMode: params.transportMode ?? 'foot-walking',
  });
}
