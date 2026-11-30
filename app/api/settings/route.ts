import { NextRequest, NextResponse } from 'next/server';
import { geocodeAddress } from '@/lib/geocoding';
import {
  getSettings,
  sanitizeProfileId,
  saveSettings,
  withStorageLock,
} from '@/lib/storage';
import type {
  AppSettings,
  EnvKeyStatus,
  SettingsResponse,
  TransportMode,
  TransportSpeeds,
  UpdateSettingsPayload,
} from '@/types';

export const dynamic = 'force-dynamic';

const VALID_TRANSPORT_MODES = new Set<TransportMode>([
  'foot-walking',
  'cycling-regular',
  'driving-car',
]);

function getEnvStatus(): EnvKeyStatus {
  return {
    orsConfigured: Boolean(process.env.ORS_API_KEY?.trim()),
    googlePlacesConfigured: Boolean(process.env.GOOGLE_PLACES_API_KEY?.trim()),
    cartoConfigured: Boolean(process.env.NEXT_PUBLIC_CARTO_API_KEY?.trim()),
  };
}

export async function GET() {
  try {
    const settings = await getSettings();
    return NextResponse.json<SettingsResponse>({
      settings,
      envStatus: getEnvStatus(),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Erreur lors de la lecture des paramètres.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  let body: UpdateSettingsPayload;
  try {
    body = (await request.json()) as UpdateSettingsPayload;
  } catch {
    return NextResponse.json({ error: 'Corps JSON invalide.' }, { status: 400 });
  }

  if (body.radiusKm !== undefined) {
    if (
      typeof body.radiusKm !== 'number' ||
      !Number.isFinite(body.radiusKm) ||
      body.radiusKm < 0.5 ||
      body.radiusKm > 50
    ) {
      return NextResponse.json(
        { error: 'Le rayon doit être compris entre 0.5 et 50 km.' },
        { status: 400 }
      );
    }
  }

  if (body.transportMode !== undefined) {
    if (!VALID_TRANSPORT_MODES.has(body.transportMode)) {
      return NextResponse.json(
        { error: 'Mode de transport invalide.' },
        { status: 400 }
      );
    }
  }

  if (body.walkingPaceKmH !== undefined) {
    if (
      typeof body.walkingPaceKmH !== 'number' ||
      !Number.isFinite(body.walkingPaceKmH) ||
      body.walkingPaceKmH < 2 ||
      body.walkingPaceKmH > 15
    ) {
      return NextResponse.json(
        { error: "L'allure de marche doit être comprise entre 2 et 15 km/h." },
        { status: 400 }
      );
    }
  }

  if (body.speedsKmH !== undefined) {
    if (typeof body.speedsKmH !== 'object' || body.speedsKmH === null) {
      return NextResponse.json(
        { error: 'L’objet speedsKmH est invalide.' },
        { status: 400 }
      );
    }

    const foot = body.speedsKmH['foot-walking'];
    if (
      foot !== undefined &&
      (typeof foot !== 'number' || !Number.isFinite(foot) || foot < 2 || foot > 15)
    ) {
      return NextResponse.json(
        { error: 'La vitesse de marche doit être comprise entre 2 et 15 km/h.' },
        { status: 400 }
      );
    }

    const bike = body.speedsKmH['cycling-regular'];
    if (
      bike !== undefined &&
      (typeof bike !== 'number' || !Number.isFinite(bike) || bike < 5 || bike > 45)
    ) {
      return NextResponse.json(
        { error: 'La vitesse à vélo doit être comprise entre 5 et 45 km/h.' },
        { status: 400 }
      );
    }

    const car = body.speedsKmH['driving-car'];
    if (
      car !== undefined &&
      (typeof car !== 'number' || !Number.isFinite(car) || car < 10 || car > 130)
    ) {
      return NextResponse.json(
        { error: 'La vitesse en voiture doit être comprise entre 10 et 130 km/h.' },
        { status: 400 }
      );
    }
  }

  if (body.useOrsCarDuration !== undefined && typeof body.useOrsCarDuration !== 'boolean') {
    return NextResponse.json(
      { error: 'Le paramètre useOrsCarDuration doit être un booléen.' },
      { status: 400 }
    );
  }

  if (body.stopDurationMin !== undefined) {
    if (
      typeof body.stopDurationMin !== 'number' ||
      !Number.isFinite(body.stopDurationMin) ||
      body.stopDurationMin < 0 ||
      body.stopDurationMin > 120
    ) {
      return NextResponse.json(
        { error: 'Le temps moyen par arrêt doit être compris entre 0 et 120 minutes.' },
        { status: 400 }
      );
    }
  }

  if (body.activeProfileId !== undefined) {
    if (typeof body.activeProfileId !== 'string' || !body.activeProfileId.trim()) {
      return NextResponse.json(
        { error: 'Identifiant de profil cible (activeProfileId) invalide.' },
        { status: 400 }
      );
    }
  }

  if (body.customProfiles !== undefined && !Array.isArray(body.customProfiles)) {
    return NextResponse.json(
      { error: 'Le champ customProfiles doit être un tableau.' },
      { status: 400 }
    );
  }

  try {
    const outcome = await withStorageLock<
      | { ok: true; settings: AppSettings }
      | { ok: false; status: number; error: string }
    >(async () => {
      const current = await getSettings();

      let nextHomeAddress = current.homeAddress;
      let nextHomeLat = current.homeLat;
      let nextHomeLng = current.homeLng;

      const hasExplicitCoords =
        typeof body.homeLat === 'number' &&
        Number.isFinite(body.homeLat) &&
        Math.abs(body.homeLat) <= 90 &&
        typeof body.homeLng === 'number' &&
        Number.isFinite(body.homeLng) &&
        Math.abs(body.homeLng) <= 180;

      if (hasExplicitCoords) {
        nextHomeLat = body.homeLat as number;
        nextHomeLng = body.homeLng as number;
        if (typeof body.homeAddress === 'string' && body.homeAddress.trim()) {
          nextHomeAddress = body.homeAddress.trim();
        }
      } else if (body.homeAddress !== undefined) {
        const trimmedAddress = body.homeAddress.trim();
        if (!trimmedAddress) {
          return {
            ok: false,
            status: 400,
            error: "L'adresse du domicile ne peut pas être vide.",
          };
        }

        if (trimmedAddress !== current.homeAddress.trim()) {
          const geocoded = await geocodeAddress(trimmedAddress);
          if (!geocoded) {
            return {
              ok: false,
              status: 400,
              error:
                'Impossible de géocoder cette adresse en France. Vérifiez le libellé.',
            };
          }
          nextHomeAddress = geocoded.address || trimmedAddress;
          nextHomeLat = geocoded.lat;
          nextHomeLng = geocoded.lng;
        }
      }

      const nextFootSpeed =
        body.speedsKmH?.['foot-walking'] ??
        body.walkingPaceKmH ??
        current.speedsKmH['foot-walking'];

      const nextSpeedsKmH: TransportSpeeds = {
        'foot-walking': nextFootSpeed,
        'cycling-regular':
          body.speedsKmH?.['cycling-regular'] ?? current.speedsKmH['cycling-regular'],
        'driving-car':
          body.speedsKmH?.['driving-car'] ?? current.speedsKmH['driving-car'],
      };

      const updated: AppSettings = {
        homeAddress: nextHomeAddress,
        homeLat: nextHomeLat,
        homeLng: nextHomeLng,
        radiusKm: body.radiusKm ?? current.radiusKm,
        transportMode: body.transportMode ?? current.transportMode,
        speedsKmH: nextSpeedsKmH,
        useOrsCarDuration: body.useOrsCarDuration ?? current.useOrsCarDuration,
        walkingPaceKmH: nextSpeedsKmH['foot-walking'],
        stopDurationMin: body.stopDurationMin ?? current.stopDurationMin,
        activeProfileId:
          body.activeProfileId !== undefined
            ? sanitizeProfileId(body.activeProfileId)
            : current.activeProfileId,
        customProfiles: body.customProfiles ?? current.customProfiles,
      };

      const saved = await saveSettings(updated);
      return { ok: true, settings: saved };
    });

    if (!outcome.ok) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }

    return NextResponse.json<SettingsResponse>({
      settings: outcome.settings,
      envStatus: getEnvStatus(),
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Erreur lors de la sauvegarde des paramètres.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
