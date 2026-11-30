import type { GeocodingResult } from '@/types';

const BAN_BASE_URL = 'https://api-adresse.data.gouv.fr';
const REQUEST_TIMEOUT_MS = 8000;

interface BanFeature {
  geometry?: {
    type?: string;
    coordinates?: [number, number]; // [lng, lat] en GeoJSON
  };
  properties?: {
    label?: string;
    name?: string;
    postcode?: string;
    city?: string;
  };
}

interface BanCollectionResponse {
  features?: BanFeature[];
}

/**
 * Géocode une adresse postale française via la Base Adresse Nationale (api-adresse.data.gouv.fr).
 * Convertit explicitement les coordonnées GeoJSON [lng, lat] en { lat, lng }.
 */
export async function geocodeAddress(query: string): Promise<GeocodingResult | null> {
  const trimmed = query.trim();
  if (!trimmed) {
    return null;
  }

  try {
    const url = `${BAN_BASE_URL}/search/?q=${encodeURIComponent(trimmed)}&limit=1`;
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Our0b0r0s-Local/1.0',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as BanCollectionResponse;
    const feature = data.features?.[0];
    const coords = feature?.geometry?.coordinates;

    if (!coords || coords.length < 2) {
      return null;
    }

    const lng = Number(coords[0]);
    const lat = Number(coords[1]);

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return null;
    }

    const address = feature?.properties?.label?.trim() || trimmed;

    return {
      address,
      lat,
      lng,
    };
  } catch {
    return null;
  }
}

/**
 * Géocodage inverse d'un point GPS via api-adresse.data.gouv.fr.
 * Retourne l'adresse formatée ou null sans jamais lever d'exception.
 */
export async function reverseGeocode(lat: number, lng: number): Promise<string | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }

  try {
    const url = `${BAN_BASE_URL}/reverse/?lon=${encodeURIComponent(String(lng))}&lat=${encodeURIComponent(String(lat))}&limit=1`;
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Our0b0r0s-Local/1.0',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as BanCollectionResponse;
    return data.features?.[0]?.properties?.label?.trim() ?? null;
  } catch {
    return null;
  }
}
