import { NextRequest, NextResponse } from 'next/server';
import {
  computeMultimodalTour,
  DEFAULT_SPEEDS_KMH,
  type RoutingStop,
} from '@/lib/routing';
import {
  getProspects,
  getSettings,
  groupProspectsByBuilding,
} from '@/lib/storage';
import type {
  OptimizeRoutePayload,
  RouteMetrics,
  TransportMode,
} from '@/types';

export const dynamic = 'force-dynamic';

function isPositiveNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isValidTransportMode(mode: unknown): mode is TransportMode {
  return (
    mode === 'foot-walking' ||
    mode === 'cycling-regular' ||
    mode === 'driving-car'
  );
}

export async function POST(request: NextRequest) {
  let body: OptimizeRoutePayload;
  try {
    body = (await request.json()) as OptimizeRoutePayload;
  } catch {
    return NextResponse.json({ error: 'Corps JSON invalide.' }, { status: 400 });
  }

  if (!Array.isArray(body.buildingKeys)) {
    return NextResponse.json(
      { error: 'Le champ buildingKeys doit être un tableau.' },
      { status: 400 }
    );
  }

  try {
    const settings = await getSettings();
    const profileId = body.profileId || settings.activeProfileId;
    const prospects = await getProspects(profileId);

    const buildings = groupProspectsByBuilding(prospects);
    const buildingByKey = new Map(
      buildings.map((building) => [building.buildingKey, building])
    );

    const seenKeys = new Set<string>();
    const stops: RoutingStop[] = [];

    for (const key of body.buildingKeys) {
      if (typeof key !== 'string' || seenKeys.has(key)) {
        continue;
      }
      const building = buildingByKey.get(key);
      if (!building) {
        continue;
      }
      seenKeys.add(key);
      stops.push({
        buildingKey: building.buildingKey,
        lat: building.lat,
        lng: building.lng,
      });
    }

    const transportMode: TransportMode = isValidTransportMode(body.transportMode)
      ? body.transportMode
      : isValidTransportMode(settings.transportMode)
        ? settings.transportMode
        : 'foot-walking';

    let speedKmH: number;
    if (isPositiveNumber(body.paceKmH)) {
      speedKmH = body.paceKmH;
    } else if (isPositiveNumber(body.speedsKmH?.[transportMode])) {
      speedKmH = body.speedsKmH[transportMode] as number;
    } else if (isPositiveNumber(settings.speedsKmH?.[transportMode])) {
      speedKmH = settings.speedsKmH[transportMode];
    } else if (
      transportMode === 'foot-walking' &&
      isPositiveNumber(settings.walkingPaceKmH)
    ) {
      speedKmH = settings.walkingPaceKmH;
    } else {
      speedKmH = DEFAULT_SPEEDS_KMH[transportMode];
    }

    const useOrsCarDuration =
      body.useOrsCarDuration ?? settings.useOrsCarDuration ?? true;

    const previousOrderBuildingKeys = Array.isArray(body.previousOrderBuildingKeys)
      ? body.previousOrderBuildingKeys.filter(
          (key): key is string => typeof key === 'string'
        )
      : undefined;

    const result = await computeMultimodalTour({
      homeLat: settings.homeLat,
      homeLng: settings.homeLng,
      stops,
      optimizeOrder: Boolean(body.optimizeOrder),
      transportMode,
      speedKmH,
      stopDurationMinPerStop: settings.stopDurationMin,
      useOrsCarDuration,
      previousOrderBuildingKeys,
      previousDistanceKm: isPositiveNumber(body.previousDistanceKm)
        ? body.previousDistanceKm
        : undefined,
      previousDurationMin: isPositiveNumber(body.previousDurationMin)
        ? body.previousDurationMin
        : undefined,
    });

    return NextResponse.json<RouteMetrics>(result);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Erreur lors du calcul de l'itinéraire.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
