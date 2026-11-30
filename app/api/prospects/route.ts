import { NextRequest, NextResponse } from 'next/server';
import { reverseGeocode } from '@/lib/geocoding';
import {
  computeBuildingKey,
  getProspects,
  getSettings,
  groupProspectsByBuilding,
  haversineDistanceKm,
  sanitizeProfileId,
  saveProspects,
  withStorageLock,
} from '@/lib/storage';
import type {
  CreateProspectPayload,
  Priority,
  Prospect,
  ProspectStatus,
} from '@/types';

export const dynamic = 'force-dynamic';

const VALID_PRIORITIES = new Set<Priority>([1, 2, 3]);
const VALID_STATUSES = new Set<ProspectStatus>([
  'todo',
  'contacted_remote',
  'flyer_dropped',
  'met',
  'absent',
  'ignored',
]);
const BUILDING_MERGE_THRESHOLD_KM = 0.018; // 18 mètres

export async function GET(request: NextRequest) {
  try {
    const profileId = request.nextUrl.searchParams.get('profileId')?.trim() || undefined;
    const prospects = await getProspects(profileId);
    const buildings = groupProspectsByBuilding(prospects);
    return NextResponse.json({ prospects, buildings });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Erreur lors du chargement des prospects.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let body: CreateProspectPayload;
  try {
    body = (await request.json()) as CreateProspectPayload;
  } catch {
    return NextResponse.json({ error: 'Corps JSON invalide.' }, { status: 400 });
  }

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const category = typeof body.category === 'string' ? body.category.trim() : '';

  if (!name) {
    return NextResponse.json({ error: 'Le nom du prospect est requis.' }, { status: 400 });
  }
  if (!category) {
    return NextResponse.json(
      { error: 'La catégorie du prospect est requise.' },
      { status: 400 }
    );
  }
  if (!VALID_PRIORITIES.has(body.priority)) {
    return NextResponse.json(
      { error: 'La priorité doit être 1, 2 ou 3.' },
      { status: 400 }
    );
  }
  if (
    typeof body.lat !== 'number' ||
    !Number.isFinite(body.lat) ||
    Math.abs(body.lat) > 90 ||
    typeof body.lng !== 'number' ||
    !Number.isFinite(body.lng) ||
    Math.abs(body.lng) > 180
  ) {
    return NextResponse.json(
      { error: 'Coordonnées GPS (lat, lng) invalides.' },
      { status: 400 }
    );
  }
  if (body.status !== undefined && !VALID_STATUSES.has(body.status)) {
    return NextResponse.json({ error: 'Statut de prospect invalide.' }, { status: 400 });
  }

  let resolvedAddress = typeof body.address === 'string' ? body.address.trim() : '';
  if (!resolvedAddress) {
    const reversed = await reverseGeocode(body.lat, body.lng).catch(() => null);
    resolvedAddress =
      reversed?.trim() || `${body.lat.toFixed(5)}, ${body.lng.toFixed(5)}`;
  }

  const requestedProfileId =
    (typeof body.profileId === 'string' ? body.profileId.trim() : '') ||
    request.nextUrl.searchParams.get('profileId')?.trim() ||
    undefined;

  try {
    const prospect = await withStorageLock(async () => {
      const resolvedProfileId = sanitizeProfileId(
        requestedProfileId || (await getSettings()).activeProfileId
      );
      const prospects = await getProspects(resolvedProfileId);

      // Réutilisation de buildingKey si un bâtiment existant est à moins de 18 m
      let matchedBuildingKey: string | null = null;
      let closestDistanceKm = BUILDING_MERGE_THRESHOLD_KM;

      for (const existing of prospects) {
        const distKm = haversineDistanceKm(
          body.lat,
          body.lng,
          existing.lat,
          existing.lng
        );
        if (distKm < closestDistanceKm) {
          closestDistanceKm = distKm;
          matchedBuildingKey = existing.buildingKey;
        }
      }

      const buildingKey =
        matchedBuildingKey ??
        computeBuildingKey(body.lat, body.lng, resolvedAddress);

      const nowIso = new Date().toISOString();
      const status: ProspectStatus = body.status ?? 'todo';

      const created: Prospect = {
        id: crypto.randomUUID(),
        name,
        category,
        priority: body.priority,
        address: resolvedAddress,
        lat: body.lat,
        lng: body.lng,
        buildingKey,
        source: 'manual',
        ...(typeof body.phone === 'string' && body.phone.trim()
          ? { phone: body.phone.trim() }
          : {}),
        ...(typeof body.website === 'string' && body.website.trim()
          ? { website: body.website.trim() }
          : {}),
        ...(Array.isArray(body.openingHours) && body.openingHours.length > 0
          ? { openingHours: body.openingHours }
          : {}),
        status,
        notes: typeof body.notes === 'string' ? body.notes : '',
        ...(status === 'flyer_dropped' || status === 'met'
          ? { lastVisitedAt: nowIso }
          : {}),
        createdAt: nowIso,
        profileId: resolvedProfileId,
      };

      prospects.push(created);
      await saveProspects(prospects, resolvedProfileId);
      return created;
    });

    return NextResponse.json({ prospect }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Erreur lors de la création du prospect.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
