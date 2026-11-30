import dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });
dotenv.config();

import { getProspects, getSettings, groupProspectsByBuilding } from '../lib/storage';
import { runSeed } from '../lib/seeder';
import { getTargetProfileById } from '../lib/targetProfiles';

function parseCliProfileArg(argv: string[]): string | undefined {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--profile=')) {
      const value = arg.slice('--profile='.length).trim();
      if (value) return value;
    }
    if (arg === '--profile' && argv[i + 1]) {
      const value = argv[i + 1].trim();
      if (value) return value;
    }
  }
  return undefined;
}

async function main(): Promise<void> {
  console.log('==============================================================');
  console.log('  Our0b0r0s — Recensement Géospatial Local                    ');
  console.log('==============================================================');

  const cliProfileId = parseCliProfileArg(process.argv.slice(2));
  const initialSettings = await getSettings();
  const targetProfileId = cliProfileId || initialSettings.activeProfileId;
  const targetProfile = getTargetProfileById(
    targetProfileId,
    initialSettings.customProfiles
  );

  console.log(`Profil cible actif : ${targetProfile.name} (${targetProfile.id})`);
  console.log(`  • P1 (Vert)      : ${targetProfile.priorityLabels.p1}`);
  console.log(`  • P2 (Orange)    : ${targetProfile.priorityLabels.p2}`);
  console.log(`  • P3 (Bleu)      : ${targetProfile.priorityLabels.p3}`);
  console.log(`Domicile configuré : ${initialSettings.homeAddress}`);
  console.log(
    `Coordonnées GPS    : ${initialSettings.homeLat.toFixed(4)}, ${initialSettings.homeLng.toFixed(4)}`
  );
  console.log(`Rayon de recherche : ${initialSettings.radiusKm} km`);
  console.log('--------------------------------------------------------------');

  const report = await runSeed({
    profileId: targetProfile.id,
    onProgress: (message: string) => console.log(message),
  });

  const resolvedProfileId = report.profileId || targetProfile.id;
  const prospects = await getProspects(resolvedProfileId);
  const buildings = groupProspectsByBuilding(prospects);
  const p1Count = prospects.filter((p) => p.priority === 1).length;
  const p2Count = prospects.filter((p) => p.priority === 2).length;
  const p3Count = prospects.filter((p) => p.priority === 3).length;

  console.log('--------------------------------------------------------------');
  console.log(`RÉCAPITULATIF DU RECENSEMENT [${targetProfile.name}] :`);
  console.log(`  • Profil cible        : ${targetProfile.id}`);
  console.log(`  • Durée totale        : ${(report.durationMs / 1000).toFixed(1)} s`);
  console.log(`  • Nouveaux prospects  : ${report.addedCount}`);
  console.log(`  • Prospects enrichis  : ${report.updatedCount}`);
  console.log(`  • Total en base       : ${report.totalCount} (${buildings.length} bâtiments groupés)`);
  console.log(
    `  • Répartition sources : SIRENE=${report.sources.sirene} | OSM=${report.sources.osm} | Google=${report.sources.google}`
  );
  console.log('  • Répartition priorités :');
  console.log(`      - P1 (${targetProfile.priorityLabels.p1}) : ${p1Count}`);
  console.log(`      - P2 (${targetProfile.priorityLabels.p2}) : ${p2Count}`);
  console.log(`      - P3 (${targetProfile.priorityLabels.p3}) : ${p3Count}`);

  if (report.warnings.length > 0) {
    console.log('\nAVERTISSEMENTS :');
    for (const warning of report.warnings) {
      console.warn(`  ⚠ ${warning}`);
    }
  }

  console.log('==============================================================');
}

main().catch((err) => {
  console.error('\nErreur fatale lors du recensement :', err);
  process.exit(1);
});
