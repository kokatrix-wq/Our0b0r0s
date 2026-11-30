import type {
  AppSettings,
  BuildingAggregateStatus,
  BuildingGroup,
  Priority,
  Prospect,
  ProspectSource,
  ProspectStatus,
  SavedTour,
  TargetProfile,
  TransportMode,
} from '@/types';

export interface TransportModeMeta {
  label: string;
  travelLabel: string;
  speedLabel: string;
  googleTravelMode: 'walking' | 'bicycling' | 'driving';
  googleLabelSuffix: string;
  defaultSpeed: number;
  minSpeed: number;
  maxSpeed: number;
  step: number;
  detourFactor: number;
}

export const TRANSPORT_MODE_META: Record<TransportMode, TransportModeMeta> = {
  'foot-walking': {
    label: 'Marche',
    travelLabel: 'Temps de marche',
    speedLabel: 'Allure de marche',
    googleTravelMode: 'walking',
    googleLabelSuffix: 'à pied',
    defaultSpeed: 5.5,
    minSpeed: 3.0,
    maxSpeed: 9.0,
    step: 0.1,
    detourFactor: 1.28,
  },
  'cycling-regular': {
    label: 'Vélo',
    travelLabel: 'Temps à vélo',
    speedLabel: 'Vitesse à vélo',
    googleTravelMode: 'bicycling',
    googleLabelSuffix: 'à vélo',
    defaultSpeed: 18,
    minSpeed: 10,
    maxSpeed: 35,
    step: 0.5,
    detourFactor: 1.22,
  },
  'driving-car': {
    label: 'Voiture',
    travelLabel: 'Temps de conduite',
    speedLabel: 'Vitesse moyenne auto',
    googleTravelMode: 'driving',
    googleLabelSuffix: 'en voiture',
    defaultSpeed: 35,
    minSpeed: 15,
    maxSpeed: 90,
    step: 1,
    detourFactor: 1.32,
  },
};

export const DEFAULT_FALLBACK_PROFILE: TargetProfile = {
  id: 'sante-sport',
  name: 'Santé, Sport & Bien-être',
  description:
    'Diététiciens, salles de sport, coachs, MSP, kinésithérapeutes, ostéopathes et bien-être.',
  icon: 'HeartPulse',
  defaultRadiusKm: 5,
  nafCodes: [],
  osmQueries: [],
  googleQueries: [],
  priorityLabels: {
    p1: 'Cœur de cible (Diététique, Sport, MSP)',
    p2: 'Prescripteurs santé (Kinés, Ostéos, Médecins)',
    p3: 'Opportuniste (Bien-être, Nutrition)',
  },
  priorityRules: {},
};

export const PRIORITY_META: Record<
  Priority,
  {
    label: string;
    shortLabel: string;
    hex: string;
    dotClass: string;
    badgeClass: string;
    activePillClass: string;
  }
> = {
  1: {
    label: 'P1 Vert',
    shortLabel: 'P1',
    hex: '#10b981',
    dotClass: 'bg-emerald-500',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
    activePillClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/60',
  },
  2: {
    label: 'P2 Orange',
    shortLabel: 'P2',
    hex: '#f59e0b',
    dotClass: 'bg-amber-500',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    activePillClass: 'bg-amber-500/20 text-amber-200 border-amber-500/60',
  },
  3: {
    label: 'P3 Bleu',
    shortLabel: 'P3',
    hex: '#3b82f6',
    dotClass: 'bg-blue-500',
    badgeClass: 'bg-blue-500/15 text-blue-300 border-blue-500/35',
    activePillClass: 'bg-blue-500/20 text-blue-200 border-blue-500/60',
  },
};

export const STATUS_META: Record<
  ProspectStatus,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
    isTreated: boolean;
    isVisited: boolean;
  }
> = {
  todo: {
    label: 'À visiter',
    shortLabel: 'À visiter',
    badgeClass: 'bg-zinc-800 text-zinc-200 border-zinc-700',
    isTreated: false,
    isVisited: false,
  },
  contacted_remote: {
    label: 'Déjà contacté',
    shortLabel: 'Contacté',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
    isTreated: false,
    isVisited: false,
  },
  flyer_dropped: {
    label: 'Flyer déposé',
    shortLabel: 'Flyer',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
    isTreated: true,
    isVisited: true,
  },
  met: {
    label: 'Échange / Démo',
    shortLabel: 'Échange',
    badgeClass: 'bg-teal-500/20 text-teal-200 border-teal-400/45',
    isTreated: true,
    isVisited: true,
  },
  absent: {
    label: 'Absent',
    shortLabel: 'Absent',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    isTreated: false,
    isVisited: false,
  },
  ignored: {
    label: 'Ignoré',
    shortLabel: 'Ignoré',
    badgeClass: 'bg-zinc-900 text-zinc-500 border-zinc-800',
    isTreated: true,
    isVisited: false,
  },
};

export const ALL_PROSPECT_STATUSES: ProspectStatus[] = [
  'todo',
  'contacted_remote',
  'flyer_dropped',
  'met',
  'absent',
  'ignored',
];

export const SOURCE_LABELS: Record<ProspectSource, string> = {
  sirene: 'SIRENE',
  osm: 'OSM',
  google: 'Google',
  manual: 'Manuel',
};

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function formatKm(km: number, decimals = 2): string {
  if (!Number.isFinite(km)) return '0,00 km';
  return `${km.toFixed(decimals).replace('.', ',')} km`;
}

export function formatDuration(totalMinutes: number): string {
  const rounded = Math.max(0, Math.round(totalMinutes));
  if (rounded < 60) {
    return `${rounded} min`;
  }
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  return mins === 0 ? `${hours} h` : `${hours} h ${String(mins).padStart(2, '0')} min`;
}

export function shortenAddress(address: string, maxLen = 36): string {
  const trimmed = address.trim();
  if (!trimmed) return 'Domicile';
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, maxLen - 1)}…`;
}

export function computeAggregateStatus(prospects: Prospect[]): BuildingAggregateStatus {
  const active = prospects.filter((p) => p.status !== 'ignored');
  if (active.length === 0) {
    return 'done';
  }
  const visitedCount = active.filter(
    (p) => p.status === 'flyer_dropped' || p.status === 'met'
  ).length;

  if (visitedCount === active.length) {
    return 'done';
  }
  if (visitedCount > 0) {
    return 'partial';
  }
  if (active.some((p) => p.status === 'absent')) {
    return 'absent';
  }
  return 'todo';
}

export function computeHighestPriority(prospects: Prospect[]): Priority {
  const active = prospects.filter((p) => p.status !== 'ignored');
  const pool = active.length > 0 ? active : prospects;
  let best: Priority = 3;
  for (const p of pool) {
    if (p.priority < best) {
      best = p.priority;
    }
  }
  return best;
}

export function computeBuildingGroups(prospects: Prospect[]): BuildingGroup[] {
  const map = new Map<string, Prospect[]>();

  for (const p of prospects) {
    const key = p.buildingKey || `${p.lat.toFixed(4)}_${p.lng.toFixed(4)}`;
    const existing = map.get(key);
    if (existing) {
      existing.push(p);
    } else {
      map.set(key, [p]);
    }
  }

  const groups: BuildingGroup[] = [];
  for (const [buildingKey, list] of map.entries()) {
    const sorted = [...list].sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a.name.localeCompare(b.name, 'fr');
    });
    const firstWithAddress = sorted.find((p) => p.address && p.address.trim().length > 0);
    const latSum = sorted.reduce((acc, p) => acc + p.lat, 0);
    const lngSum = sorted.reduce((acc, p) => acc + p.lng, 0);

    groups.push({
      buildingKey,
      address: firstWithAddress?.address || 'Adresse non renseignée',
      lat: latSum / sorted.length,
      lng: lngSum / sorted.length,
      prospects: sorted,
      highestPriority: computeHighestPriority(sorted),
      aggregateStatus: computeAggregateStatus(sorted),
    });
  }

  return groups;
}

/**
 * Selects a geographically coherent cluster of up to 7 actionable buildings
 * (todo / absent), taking into account ALL priority types (P1, P2, P3).
 */
export function buildAutoLoopCluster(
  buildings: BuildingGroup[],
  homeLat: number,
  homeLng: number
): string[] {
  const actionable = buildings.filter((b) => {
    if (b.aggregateStatus === 'done') return false;
    return b.prospects.some((p) => p.status === 'todo' || p.status === 'absent');
  });

  if (actionable.length === 0) return [];

  const sortedFromHome = [...actionable].sort(
    (a, b) =>
      haversineDistanceKm(homeLat, homeLng, a.lat, a.lng) -
      haversineDistanceKm(homeLat, homeLng, b.lat, b.lng)
  );

  const seed = sortedFromHome[0];
  if (!seed) return [];

  const targetMax = 7;

  const nearestCluster = [...actionable].sort(
    (a, b) =>
      haversineDistanceKm(seed.lat, seed.lng, a.lat, a.lng) -
      haversineDistanceKm(seed.lat, seed.lng, b.lat, b.lng)
  );

  return nearestCluster.slice(0, targetMax).map((b) => b.buildingKey);
}

export interface GoogleMapsLeg {
  partIndex: number;
  totalParts: number;
  label: string;
  url: string;
}

/**
 * Builds Google Maps directions URL(s) mapped to the requested transport mode,
 * respecting the 9 intermediate waypoints limit.
 */
export function buildGoogleMapsLinks(
  buildingKeys: string[],
  buildingsMap: Map<string, BuildingGroup>,
  settings: AppSettings,
  transportModeOverride?: TransportMode
): GoogleMapsLeg[] {
  const mode: TransportMode =
    transportModeOverride ?? settings.transportMode ?? 'foot-walking';
  const modeMeta = TRANSPORT_MODE_META[mode] ?? TRANSPORT_MODE_META['foot-walking'];
  const googleTravelMode = modeMeta.googleTravelMode;

  const stops: { lat: number; lng: number; stopNum: number }[] = [];
  buildingKeys.forEach((key, idx) => {
    const b = buildingsMap.get(key);
    if (b) {
      stops.push({ lat: b.lat, lng: b.lng, stopNum: idx + 1 });
    }
  });

  if (stops.length === 0) return [];

  const fmtCoord = (lat: number, lng: number) => `${lat.toFixed(6)},${lng.toFixed(6)}`;
  const homeCoord = fmtCoord(settings.homeLat, settings.homeLng);

  if (stops.length <= 9) {
    const waypoints = stops.map((s) => fmtCoord(s.lat, s.lng)).join('|');
    const url = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
      homeCoord
    )}&destination=${encodeURIComponent(homeCoord)}&waypoints=${encodeURIComponent(
      waypoints
    )}&travelmode=${googleTravelMode}`;

    return [
      {
        partIndex: 1,
        totalParts: 1,
        label: `Ouvrir dans Google Maps (${modeMeta.googleLabelSuffix})`,
        url,
      },
    ];
  }

  interface ChainNode {
    coord: string;
    tag: string;
  }

  const chain: ChainNode[] = [
    { coord: homeCoord, tag: 'Domicile' },
    ...stops.map((s) => ({ coord: fmtCoord(s.lat, s.lng), tag: `Arrêt ${s.stopNum}` })),
    { coord: homeCoord, tag: 'Domicile' },
  ];

  // Each leg goes from chain[start] to chain[end] with up to 9 intermediate waypoints (stride = 10)
  const rawLegs: { origin: ChainNode; dest: ChainNode; mids: ChainNode[] }[] = [];
  let start = 0;
  while (start < chain.length - 1) {
    const end = Math.min(start + 10, chain.length - 1);
    const origin = chain[start];
    const dest = chain[end];
    const mids = chain.slice(start + 1, end);
    rawLegs.push({ origin, dest, mids });
    start = end;
  }

  return rawLegs.map((leg, i) => {
    const waypointsParam =
      leg.mids.length > 0
        ? `&waypoints=${encodeURIComponent(leg.mids.map((m) => m.coord).join('|'))}`
        : '';
    const url = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
      leg.origin.coord
    )}&destination=${encodeURIComponent(leg.dest.coord)}${waypointsParam}&travelmode=${googleTravelMode}`;

    return {
      partIndex: i + 1,
      totalParts: rawLegs.length,
      label: `Partie ${i + 1} (${leg.origin.tag} → ${leg.dest.tag})`,
      url,
    };
  });
}

export function formatTourWalkingMemo(
  tour: SavedTour,
  buildingsMap: Map<string, BuildingGroup>,
  settings: AppSettings,
  activeProfile?: TargetProfile
): string {
  const lines: string[] = [];
  const dateStr = new Date(tour.createdAt).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  const mode: TransportMode = tour.transportMode ?? 'foot-walking';
  const modeMeta = TRANSPORT_MODE_META[mode] ?? TRANSPORT_MODE_META['foot-walking'];
  const travelDurationMin = tour.travelDurationMin ?? tour.walkingDurationMin;
  const profileLabel = activeProfile?.name || tour.profileId || 'Profil par défaut';

  const hasNonZeroElevation =
    Math.round(tour.elevationGainM) !== 0 || Math.round(tour.elevationLossM) !== 0;
  const shouldShowElevation =
    tour.routingMode === 'ors' && (mode !== 'driving-car' || hasNonZeroElevation);

  lines.push(`============================================================`);
  lines.push(`MÉMO DE TOURNÉE OUR0B0R0S — ${tour.name.toUpperCase()}`);
  lines.push(`============================================================`);
  lines.push(`Créée le : ${dateStr} | Statut : ${tour.status === 'completed' ? 'Terminée' : 'Prévue'}`);
  lines.push(`Profil cible : ${profileLabel} | Mode : ${modeMeta.label}`);
  lines.push(`Départ / Retour : ${settings.homeAddress}`);
  lines.push(
    `KPI ${modeMeta.label} : ${formatKm(tour.distanceKm)} A/R | ${modeMeta.travelLabel} ${formatDuration(
      travelDurationMin
    )} (${tour.paceKmH.toFixed(1).replace('.', ',')} km/h) + Arrêts ${formatDuration(
      tour.stopDurationMin
    )} = Total ${formatDuration(tour.totalDurationMin)}`
  );
  if (shouldShowElevation) {
    lines.push(`Dénivelé : D+ ${Math.round(tour.elevationGainM)} m / D- ${Math.round(tour.elevationLossM)} m`);
  }
  lines.push(`Nombre d'arrêts : ${tour.buildingKeys.length}`);
  lines.push(`------------------------------------------------------------`);
  lines.push('');

  tour.buildingKeys.forEach((key, index) => {
    const building = buildingsMap.get(key);
    const stopNumber = index + 1;
    if (!building) {
      lines.push(`#${stopNumber} — [Bâtiment supprimé ou introuvable : ${key}]`);
      lines.push('');
      return;
    }

    lines.push(`#${stopNumber} — ${building.address}`);
    building.prospects.forEach((p) => {
      const prio = PRIORITY_META[p.priority].shortLabel;
      const status = STATUS_META[p.status].shortLabel;
      lines.push(`   • [${prio}] ${p.name} (${p.category}) — Statut: ${status}`);
      if (p.phone) {
        lines.push(`     Tél : ${p.phone}`);
      }
      if (p.openingHours && p.openingHours.length > 0) {
        lines.push(`     Horaires : ${p.openingHours.join(' | ')}`);
      }
      if (p.notes && p.notes.trim().length > 0) {
        lines.push(`     Note : ${p.notes.trim()}`);
      }
      lines.push(`     Terrain : [ ] Flyer   [ ] Échange   [ ] Absent`);
    });
    lines.push('');
  });

  lines.push(`============================================================`);
  lines.push(`Retour Domicile : ${settings.homeAddress} — Our0b0r0s`);
  return lines.join('\n');
}
