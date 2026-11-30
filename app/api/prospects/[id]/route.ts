import { NextRequest, NextResponse } from 'next/server';
import {
  getProspects,
  getSettings,
  sanitizeProfileId,
  saveProspects,
  withStorageLock,
} from '@/lib/storage';
import type {
  Priority,
  Prospect,
  ProspectStatus,
  UpdateProspectPayload,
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

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const { id } = await params;

  let body: UpdateProspectPayload;
  try {
    body = (await request.json()) as UpdateProspectPayload;
  } catch {
    return NextResponse.json({ error: 'Corps JSON invalide.' }, { status: 400 });
  }

  if (body.priority !== undefined && !VALID_PRIORITIES.has(body.priority)) {
    return NextResponse.json(
      { error: 'La priorité doit être 1, 2 ou 3.' },
      { status: 400 }
    );
  }

  if (body.status !== undefined && !VALID_STATUSES.has(body.status)) {
    return NextResponse.json({ error: 'Statut de prospect invalide.' }, { status: 400 });
  }

  const requestedProfileId =
    (typeof body.profileId === 'string' ? body.profileId.trim() : '') ||
    request.nextUrl.searchParams.get('profileId')?.trim() ||
    undefined;

  try {
    const updated = await withStorageLock<Prospect | null>(async () => {
      const targetProfileId = sanitizeProfileId(
        requestedProfileId || (await getSettings()).activeProfileId
      );
      const prospects = await getProspects(targetProfileId);
      const index = prospects.findIndex((p) => p.id === id);
      if (index === -1) {
        return null;
      }

      const current = prospects[index];
      const nextStatus = body.status ?? current.status;

      let nextLastVisitedAt = current.lastVisitedAt;
      if (body.lastVisitedAt !== undefined) {
        nextLastVisitedAt = body.lastVisitedAt || undefined;
      } else if (body.status === 'flyer_dropped' || body.status === 'met') {
        nextLastVisitedAt = new Date().toISOString();
      }

      const nextProspect: Prospect = {
        ...current,
        profileId: current.profileId || targetProfileId,
        ...(typeof body.name === 'string' && body.name.trim()
          ? { name: body.name.trim() }
          : {}),
        ...(typeof body.category === 'string' && body.category.trim()
          ? { category: body.category.trim() }
          : {}),
        ...(body.priority !== undefined ? { priority: body.priority } : {}),
        ...(typeof body.address === 'string' && body.address.trim()
          ? { address: body.address.trim() }
          : {}),
        status: nextStatus,
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
        ...(body.phone !== undefined
          ? { phone: body.phone.trim() || undefined }
          : {}),
        ...(body.website !== undefined
          ? { website: body.website.trim() || undefined }
          : {}),
        ...(body.openingHours !== undefined ? { openingHours: body.openingHours } : {}),
        ...(nextLastVisitedAt !== undefined
          ? { lastVisitedAt: nextLastVisitedAt }
          : {}),
      };

      prospects[index] = nextProspect;
      await saveProspects(prospects, targetProfileId);
      return nextProspect;
    });

    if (!updated) {
      return NextResponse.json({ error: 'Prospect introuvable.' }, { status: 404 });
    }

    return NextResponse.json({ prospect: updated });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Erreur lors de la mise à jour du prospect.';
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
      const prospects = await getProspects(targetProfileId);
      const index = prospects.findIndex((p) => p.id === id);
      if (index === -1) {
        return false;
      }
      prospects.splice(index, 1);
      await saveProspects(prospects, targetProfileId);
      return true;
    });

    if (!deleted) {
      return NextResponse.json({ error: 'Prospect introuvable.' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Erreur lors de la suppression du prospect.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
