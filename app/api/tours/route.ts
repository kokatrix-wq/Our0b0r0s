import { NextRequest, NextResponse } from 'next/server';
import {
  getSettings,
  getTours,
  sanitizeProfileId,
  saveTours,
  withStorageLock,
} from '@/lib/storage';
import type { CreateTourPayload, SavedTour, TransportMode } from '@/types';

export const dynamic = 'force-dynamic';

const VALID_TRANSPORT_MODES = new Set<TransportMode>([
  'foot-walking',
  'cycling-regular',
  'driving-car',
]);

function sortToursNewestFirst(tours: SavedTour[]): SavedTour[] {
  return [...tours].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function GET(request: NextRequest) {
  try {
    const profileId = request.nextUrl.searchParams.get('profileId')?.trim() || undefined;
    const tours = await getTours(profileId);
    return NextResponse.json({ tours: sortToursNewestFirst(tours) });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Erreur lors du chargement des tournées.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let body: CreateTourPayload;
  try {
    body = (await request.json()) as CreateTourPayload;
  } catch {
    return NextResponse.json({ error: 'Corps JSON invalide.' }, { status: 400 });
  }

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) {
    return NextResponse.json(
      { error: 'Le nom de la tournée est requis.' },
      { status: 400 }
    );
  }

  if (!Array.isArray(body.buildingKeys)) {
    return NextResponse.json(
      { error: 'La liste buildingKeys est invalide.' },
      { status: 400 }
    );
  }

  const queryProfileId = request.nextUrl.searchParams.get('profileId')?.trim();

  try {
    const tour = await withStorageLock(async () => {
      const settings = await getSettings();
      const targetProfileId = sanitizeProfileId(
        (typeof body.profileId === 'string' ? body.profileId.trim() : '') ||
          queryProfileId ||
          settings.activeProfileId
      );

      const transportMode: TransportMode =
        body.transportMode && VALID_TRANSPORT_MODES.has(body.transportMode)
          ? body.transportMode
          : settings.transportMode ?? 'foot-walking';

      const rawTravelDuration =
        typeof body.travelDurationMin === 'number' &&
        Number.isFinite(body.travelDurationMin)
          ? body.travelDurationMin
          : typeof body.walkingDurationMin === 'number' &&
              Number.isFinite(body.walkingDurationMin)
            ? body.walkingDurationMin
            : 0;

      const tours = await getTours(targetProfileId);

      const created: SavedTour = {
        id: crypto.randomUUID(),
        name,
        createdAt: new Date().toISOString(),
        status: 'planned',
        profileId: targetProfileId,
        transportMode,
        buildingKeys: body.buildingKeys.filter(
          (k): k is string => typeof k === 'string' && k.length > 0
        ),
        distanceKm:
          typeof body.distanceKm === 'number' && Number.isFinite(body.distanceKm)
            ? body.distanceKm
            : 0,
        travelDurationMin: rawTravelDuration,
        walkingDurationMin: rawTravelDuration,
        stopDurationMin:
          typeof body.stopDurationMin === 'number' &&
          Number.isFinite(body.stopDurationMin)
            ? body.stopDurationMin
            : 0,
        totalDurationMin:
          typeof body.totalDurationMin === 'number' &&
          Number.isFinite(body.totalDurationMin)
            ? body.totalDurationMin
            : rawTravelDuration +
              (typeof body.stopDurationMin === 'number' &&
              Number.isFinite(body.stopDurationMin)
                ? body.stopDurationMin
                : 0),
        elevationGainM:
          typeof body.elevationGainM === 'number' &&
          Number.isFinite(body.elevationGainM)
            ? body.elevationGainM
            : 0,
        elevationLossM:
          typeof body.elevationLossM === 'number' &&
          Number.isFinite(body.elevationLossM)
            ? body.elevationLossM
            : 0,
        paceKmH:
          typeof body.paceKmH === 'number' &&
          Number.isFinite(body.paceKmH) &&
          body.paceKmH > 0
            ? body.paceKmH
            : settings.speedsKmH[transportMode] ?? 5.5,
        routingMode: body.routingMode === 'ors' ? 'ors' : 'fallback',
        geometry: Array.isArray(body.geometry) ? body.geometry : [],
      };

      const nextTours = sortToursNewestFirst([created, ...tours]);
      await saveTours(nextTours, targetProfileId);
      return created;
    });

    return NextResponse.json({ tour }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Erreur lors de la création de la tournée.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
