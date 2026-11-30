import { NextRequest, NextResponse } from 'next/server';
import { runSeed } from '@/lib/seeder';
import {
  getProspects,
  getSettings,
  groupProspectsByBuilding,
  sanitizeProfileId,
} from '@/lib/storage';
import type { SeedApiResponse } from '@/types';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const queryProfileId = request.nextUrl.searchParams.get('profileId')?.trim();
    const body = (await request.json().catch(() => null)) as {
      profileId?: string;
    } | null;

    const requestedProfileId = body?.profileId?.trim() || queryProfileId || undefined;
    const report = await runSeed({ profileId: requestedProfileId });

    const targetProfileId = sanitizeProfileId(
      report.profileId || requestedProfileId || (await getSettings()).activeProfileId
    );
    const prospects = await getProspects(targetProfileId);
    const buildings = groupProspectsByBuilding(prospects);

    return NextResponse.json<SeedApiResponse>({
      report,
      prospects,
      buildings,
      profileId: targetProfileId,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Erreur lors de l'importation automatique des prospects.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
