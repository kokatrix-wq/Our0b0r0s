import { promises as fs } from 'node:fs';
import { NextRequest, NextResponse } from 'next/server';
import {
  getProfileDir,
  getProspects,
  getSettings,
  getTours,
  groupProspectsByBuilding,
  sanitizeProfileId,
  saveSettings,
  withStorageLock,
} from '@/lib/storage';
import {
  BUILTIN_TARGET_PROFILES,
  DEFAULT_PROFILE_ID,
  getAllTargetProfiles,
  getTargetProfileById,
} from '@/lib/targetProfiles';
import { resolveCustomTargetProfile } from '@/lib/targetResolver';
import type {
  ActivateProfilePayload,
  CreateCustomProfilePayload,
  ProfilesApiResponse,
  SavedTour,
} from '@/types';

export const dynamic = 'force-dynamic';

function sortToursNewestFirst(tours: SavedTour[]): SavedTour[] {
  return [...tours].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function GET() {
  try {
    const settings = await getSettings();
    const profiles = getAllTargetProfiles(settings.customProfiles);
    const activeProfile = getTargetProfileById(
      settings.activeProfileId,
      settings.customProfiles
    );

    return NextResponse.json<ProfilesApiResponse>({
      profiles,
      activeProfileId: activeProfile.id,
      activeProfile,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Erreur lors du chargement des profils métiers.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let body: CreateCustomProfilePayload;
  try {
    body = (await request.json()) as CreateCustomProfilePayload;
  } catch {
    return NextResponse.json({ error: 'Corps JSON invalide.' }, { status: 400 });
  }

  const query = typeof body.query === 'string' ? body.query.trim() : '';
  if (!query || query.length < 2) {
    return NextResponse.json(
      { error: 'Veuillez saisir une activité ou cible valide (au moins 2 caractères).' },
      { status: 400 }
    );
  }

  if (
    body.defaultRadiusKm !== undefined &&
    (typeof body.defaultRadiusKm !== 'number' ||
      !Number.isFinite(body.defaultRadiusKm) ||
      body.defaultRadiusKm < 0.5 ||
      body.defaultRadiusKm > 50)
  ) {
    return NextResponse.json(
      { error: 'Le rayon par défaut doit être compris entre 0.5 et 50 km.' },
      { status: 400 }
    );
  }

  try {
    const currentSettings = await getSettings();
    const profile = await resolveCustomTargetProfile({
      query,
      name: typeof body.name === 'string' ? body.name.trim() : undefined,
      defaultRadiusKm: body.defaultRadiusKm,
      homeLat: currentSettings.homeLat,
      homeLng: currentSettings.homeLng,
      existingIds: currentSettings.customProfiles.map((p) => p.id),
    });

    const shouldActivate = body.activate !== false;

    const result = await withStorageLock(async () => {
      const latest = await getSettings();
      const customProfiles = [...latest.customProfiles, profile];
      const nextActiveId = shouldActivate ? profile.id : latest.activeProfileId;
      const nextRadiusKm = shouldActivate
        ? body.defaultRadiusKm ?? profile.defaultRadiusKm
        : latest.radiusKm;

      const savedSettings = await saveSettings({
        ...latest,
        customProfiles,
        activeProfileId: nextActiveId,
        radiusKm: nextRadiusKm,
      });

      const prospects = await getProspects(nextActiveId);
      const buildings = groupProspectsByBuilding(prospects);
      const tours = sortToursNewestFirst(await getTours(nextActiveId));
      const profiles = getAllTargetProfiles(savedSettings.customProfiles);
      const activeProfile = getTargetProfileById(
        savedSettings.activeProfileId,
        savedSettings.customProfiles
      );

      return {
        profile,
        profiles,
        activeProfileId: activeProfile.id,
        activeProfile,
        settings: savedSettings,
        prospects,
        buildings,
        tours,
      };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Erreur lors de la création du profil personnalisé.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

async function handleActivateProfile(request: NextRequest) {
  let body: ActivateProfilePayload;
  try {
    body = (await request.json()) as ActivateProfilePayload;
  } catch {
    return NextResponse.json({ error: 'Corps JSON invalide.' }, { status: 400 });
  }

  const rawProfileId = typeof body.profileId === 'string' ? body.profileId.trim() : '';
  if (!rawProfileId) {
    return NextResponse.json(
      { error: "L'identifiant du profil (profileId) est requis." },
      { status: 400 }
    );
  }

  try {
    const outcome = await withStorageLock(async () => {
      const current = await getSettings();
      const allProfiles = getAllTargetProfiles(current.customProfiles);
      const targetProfile = allProfiles.find(
        (p) => p.id === rawProfileId || p.id === sanitizeProfileId(rawProfileId)
      );

      if (!targetProfile) {
        return { ok: false as const, status: 404, error: 'Profil cible introuvable.' };
      }

      const nextRadiusKm = body.applyDefaultRadius
        ? targetProfile.defaultRadiusKm
        : current.radiusKm;

      const savedSettings = await saveSettings({
        ...current,
        activeProfileId: targetProfile.id,
        radiusKm: nextRadiusKm,
      });

      const prospects = await getProspects(targetProfile.id);
      const buildings = groupProspectsByBuilding(prospects);
      const tours = sortToursNewestFirst(await getTours(targetProfile.id));

      return {
        ok: true as const,
        settings: savedSettings,
        activeProfile: targetProfile,
        activeProfileId: targetProfile.id,
        profiles: allProfiles,
        prospects,
        buildings,
        tours,
      };
    });

    if (!outcome.ok) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }

    const { ok: _ok, ...payload } = outcome;
    return NextResponse.json(payload);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Erreur lors du changement de profil actif.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  return handleActivateProfile(request);
}

export async function PATCH(request: NextRequest) {
  return handleActivateProfile(request);
}

export async function DELETE(request: NextRequest) {
  let targetId =
    request.nextUrl.searchParams.get('id')?.trim() ||
    request.nextUrl.searchParams.get('profileId')?.trim() ||
    '';

  if (!targetId) {
    const body = (await request.json().catch(() => null)) as {
      id?: string;
      profileId?: string;
    } | null;
    targetId = body?.id?.trim() || body?.profileId?.trim() || '';
  }

  if (!targetId) {
    return NextResponse.json(
      { error: "L'identifiant du profil personnalisé à supprimer est requis." },
      { status: 400 }
    );
  }

  if (BUILTIN_TARGET_PROFILES.some((p) => p.id === targetId)) {
    return NextResponse.json(
      { error: 'Les profils métiers intégrés ne peuvent pas être supprimés.' },
      { status: 400 }
    );
  }

  try {
    const outcome = await withStorageLock(async () => {
      const current = await getSettings();
      const exists = current.customProfiles.some((p) => p.id === targetId);
      if (!exists) {
        return {
          ok: false as const,
          status: 404,
          error: 'Profil personnalisé introuvable.',
        };
      }

      const nextCustomProfiles = current.customProfiles.filter((p) => p.id !== targetId);
      const nextActiveProfileId =
        current.activeProfileId === targetId
          ? DEFAULT_PROFILE_ID
          : current.activeProfileId;

      const savedSettings = await saveSettings({
        ...current,
        customProfiles: nextCustomProfiles,
        activeProfileId: nextActiveProfileId,
      });

      await fs
        .rm(getProfileDir(targetId), { recursive: true, force: true })
        .catch(() => undefined);

      const activeProfile = getTargetProfileById(
        savedSettings.activeProfileId,
        savedSettings.customProfiles
      );
      const profiles = getAllTargetProfiles(savedSettings.customProfiles);
      const prospects = await getProspects(activeProfile.id);
      const buildings = groupProspectsByBuilding(prospects);
      const tours = sortToursNewestFirst(await getTours(activeProfile.id));

      return {
        ok: true as const,
        success: true,
        settings: savedSettings,
        activeProfile,
        activeProfileId: activeProfile.id,
        profiles,
        prospects,
        buildings,
        tours,
      };
    });

    if (!outcome.ok) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }

    const { ok: _ok, ...payload } = outcome;
    return NextResponse.json(payload);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Erreur lors de la suppression du profil personnalisé.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
