import { NextRequest, NextResponse } from 'next/server';
import {
  getProspects,
  getSettings,
  getTours,
  sanitizeProfileId,
  saveProspects,
  saveTours,
  withStorageLock,
} from '@/lib/storage';
import type {
  DebriefProspectUpdate,
  Prospect,
  ProspectStatus,
  SavedTour,
  UpdateTourPayload,
} from '@/types';

export const dynamic = 'force-dynamic';

const VALID_STATUSES = new Set<ProspectStatus>([
  'todo',
  'contacted_remote',
  'flyer_dropped',
  'met',
  'absent',
  'ignored',
]);

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const { id } = await params;

  let body: UpdateTourPayload;
  try {
    body = (await request.json()) as UpdateTourPayload;
  } catch {
    return NextResponse.json({ error: 'Corps JSON invalide.' }, { status: 400 });
  }

  if (
    body.status !== undefined &&
    body.status !== 'planned' &&
    body.status !== 'completed'
  ) {
    return NextResponse.json(
      { error: 'Statut de tournée invalide.' },
      { status: 400 }
    );
  }

  if (body.prospectUpdates !== undefined) {
    if (!Array.isArray(body.prospectUpdates)) {
      return NextResponse.json(
        { error: 'prospectUpdates doit être un tableau.' },
        { status: 400 }
      );
    }
    for (const u of body.prospectUpdates) {
      if (!u || typeof u.id !== 'string' || !VALID_STATUSES.has(u.status)) {
        return NextResponse.json(
          { error: 'Élément invalide dans prospectUpdates.' },
          { status: 400 }
        );
      }
    }
  }

  const requestedProfileId =
    (typeof body.profileId === 'string' ? body.profileId.trim() : '') ||
    request.nextUrl.searchParams.get('profileId')?.trim() ||
    undefined;

  try {
    const result = await withStorageLock<{
      tour: SavedTour;
      prospects?: Prospect[];
    } | null>(async () => {
      const targetProfileId = sanitizeProfileId(
        requestedProfileId || (await getSettings()).activeProfileId
      );
      const tours = await getTours(targetProfileId);
      const index = tours.findIndex((t) => t.id === id);
      if (index === -1) {
        return null;
      }

      const current = tours[index];
      const effectiveProfileId = sanitizeProfileId(
        requestedProfileId || current.profileId || targetProfileId
      );
      const nowIso = new Date().toISOString();

      let completedAt = current.completedAt;
      if (body.completedAt !== undefined) {
        completedAt = body.completedAt || undefined;
      } else if (body.status === 'completed' && !current.completedAt) {
        completedAt = nowIso;
      }

      const updatedTour: SavedTour = {
        ...current,
        profileId: effectiveProfileId,
        ...(typeof body.name === 'string' && body.name.trim()
          ? { name: body.name.trim() }
          : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(completedAt !== undefined ? { completedAt } : {}),
        ...(Array.isArray(body.buildingKeys)
          ? { buildingKeys: body.buildingKeys }
          : {}),
      };

      tours[index] = updatedTour;
      await saveTours(tours, targetProfileId);

      if (Array.isArray(body.prospectUpdates) && body.prospectUpdates.length > 0) {
        const updatesById = new Map<string, DebriefProspectUpdate>();
        for (const u of body.prospectUpdates) {
          updatesById.set(u.id, u);
        }

        const allProspects = await getProspects(effectiveProfileId);
        const updatedAllProspects = allProspects.map((prospect) => {
          const update = updatesById.get(prospect.id);
          if (!update) {
            return prospect;
          }
          return {
            ...prospect,
            profileId: prospect.profileId || effectiveProfileId,
            status: update.status,
            ...(update.notes !== undefined ? { notes: update.notes } : {}),
            lastVisitedAt: update.lastVisitedAt ?? nowIso,
          };
        });

        await saveProspects(updatedAllProspects, effectiveProfileId);
        return { tour: updatedTour, prospects: updatedAllProspects };
      }

      return { tour: updatedTour };
    });

    if (!result) {
      return NextResponse.json({ error: 'Tournée introuvable.' }, { status: 404 });
    }

    return NextResponse.json(result);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Erreur lors de la mise à jour de la tournée.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const { id } = await params;

  const body = (await request.json().catch(() => null)) as {
    profileId?: string;
  } | null;
  const requestedProfileId =
    body?.profileId?.trim() ||
    request.nextUrl.searchParams.get('profileId')?.trim() ||
    undefined;

  try {
    const deleted = await withStorageLock(async () => {
      const targetProfileId = sanitizeProfileId(
        requestedProfileId || (await getSettings()).activeProfileId
      );
      const tours = await getTours(targetProfileId);
      const index = tours.findIndex((t) => t.id === id);
      if (index === -1) {
        return false;
      }
      tours.splice(index, 1);
      await saveTours(tours, targetProfileId);
      return true;
    });

    if (!deleted) {
      return NextResponse.json({ error: 'Tournée introuvable.' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Erreur lors de la suppression de la tournée.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
