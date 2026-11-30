export type TransportMode = 'foot-walking' | 'cycling-regular' | 'driving-car';

export type Priority = 1 | 2 | 3;

export type ProspectStatus =
  | 'todo'              // À visiter
  | 'contacted_remote'  // Déjà contacté (mail / tél)
  | 'flyer_dropped'     // Flyer déposé (BAL / secrétariat)
  | 'met'               // Échange / Démo faite
  | 'absent'            // Porte close / Absent (à rattraper)
  | 'ignored';          // Non pertinent / Fermé

export type ProspectSource = 'sirene' | 'osm' | 'google' | 'manual';

export type BuildingAggregateStatus = 'todo' | 'partial' | 'absent' | 'done';

export interface TargetPriorityLabels {
  p1: string;   // ex: "Hypermarchés & Supermarchés"
  p2: string;   // ex: "Supérettes & Magasins bio"
  p3: string;   // ex: "Commerces alimentaires spécialisés"
}

export interface TargetProfile {
  id: string;                 // ex: "grandes-surfaces", "sante-sport", "custom-<slug>"
  name: string;               // Nom lisible affiché dans l'UI
  description: string;
  icon: string;               // Nom d'icône lucide-react
  isCustom?: boolean;
  customQuery?: string;       // Texte libre saisi par l'utilisateur si profil personnalisé
  defaultRadiusKm: number;    // ex: 5 pour marche/santé, 10 ou 15 pour grandes surfaces
  nafCodes: string[];         // Codes NAF SIRENE ciblés
  osmQueries: string[];       // Filtres Overpass (ex: '["shop"="supermarket"]')
  googleQueries: string[];    // Requêtes optionnelles si GOOGLE_PLACES_API_KEY est présent
  priorityLabels: TargetPriorityLabels;
  priorityRules: {
    p1Naf?: string[];
    p1Keywords?: string[];
    p1OsmTags?: string[];
    p2Naf?: string[];
    p2Keywords?: string[];
    p2OsmTags?: string[];
    p3Naf?: string[];
    p3Keywords?: string[];
    p3OsmTags?: string[];
  };
}

export interface TransportSpeeds {
  'foot-walking': number;     // Défaut : 5.5 km/h
  'cycling-regular': number;  // Défaut : 18 km/h
  'driving-car': number;      // Défaut : 35 km/h (utilisé en fallback ou estimation manuelle)
}

export interface Prospect {
  id: string;
  name: string;
  category: string;            // ex: "Diététicien", "Salle de sport", "Supermarché", etc.
  priority: Priority;          // 1 = Vert, 2 = Orange, 3 = Bleu
  address: string;
  lat: number;
  lng: number;
  buildingKey: string;         // Clé de groupement physique (adresse normalisée ou grille ~15 m)
  source: ProspectSource;
  nafCode?: string;
  phone?: string;
  website?: string;
  openingHours?: string[];
  status: ProspectStatus;
  notes: string;
  lastVisitedAt?: string;
  createdAt: string;
  profileId?: string;          // Optionnel : identifiant du profil cible associé
}

export interface BuildingGroup {
  buildingKey: string;
  address: string;
  lat: number;
  lng: number;
  prospects: Prospect[];
  highestPriority: Priority;   // min(priority) parmi les prospects non-ignored du bâtiment
  aggregateStatus: BuildingAggregateStatus;
}

export interface SavedTour {
  id: string;
  name: string;
  createdAt: string;
  completedAt?: string;
  status: 'planned' | 'completed';
  profileId: string;           // Profil cible associé à cette tournée
  transportMode: TransportMode;// Mode de transport utilisé
  buildingKeys: string[];      // Bâtiments visités dans l'ordre optimisé
  distanceKm: number;          // Aller-retour depuis le domicile
  travelDurationMin: number;   // Durée de déplacement (marche, vélo ou voiture)
  walkingDurationMin: number;  // Alias de compatibilité (= travelDurationMin)
  stopDurationMin: number;     // nbArrêts * stopDurationMinPerStop
  totalDurationMin: number;    // travelDurationMin + stopDurationMin
  elevationGainM: number;      // D+ en mètres
  elevationLossM: number;      // D- en mètres
  paceKmH: number;             // Vitesse / allure utilisée lors du calcul
  routingMode: 'ors' | 'fallback';
  geometry: [number, number][]; // Tracé mémorisé en [lat, lng] pour affichage Leaflet direct
}

export interface AppSettings {
  homeAddress: string;
  homeLat: number;
  homeLng: number;
  radiusKm: number;            // Par défaut : 5
  transportMode: TransportMode;
  speedsKmH: TransportSpeeds;
  useOrsCarDuration: boolean;  // Défaut : true (en voiture, privilégie le temps routier ORS réel)
  walkingPaceKmH: number;      // Alias de compatibilité (= speedsKmH['foot-walking'])
  stopDurationMin: number;     // Temps moyen par arrêt, défaut : 4
  activeProfileId: string;     // Profil cible actuellement affiché (défaut: 'sante-sport')
  customProfiles: TargetProfile[];
}

export interface OptimizationGain {
  savedDistanceKm: number;     // > 0 si la nouvelle tournée est plus courte
  savedDurationMin: number;
  orderChanged: boolean;
}

export interface RouteMetrics {
  distanceKm: number;
  travelDurationMin: number;
  walkingDurationMin: number;  // Alias de compatibilité (= travelDurationMin)
  stopDurationMin: number;
  totalDurationMin: number;
  elevationGainM: number;
  elevationLossM: number;
  transportMode: TransportMode;
  paceKmH: number;
  useOrsCarDuration?: boolean;
  routingMode: 'ors' | 'fallback';
  orderedBuildingKeys: string[];
  geometry: [number, number][]; // Toujours [lat, lng] pour Leaflet
  fallbackReason?: string;
  optimizationGain?: OptimizationGain;
}

export type OptimizeRouteResult = RouteMetrics;

// ============================================================================
// Contrats partagés Backend <-> Frontend & Utilitaires
// ============================================================================

export interface GeocodingResult {
  address: string;
  lat: number;
  lng: number;
}

export interface SeedReport {
  profileId?: string;
  addedCount: number;
  updatedCount: number;
  totalCount: number;
  sources: {
    sirene: number;
    osm: number;
    google: number;
  };
  warnings: string[];
  durationMs: number;
}

export interface EnvKeyStatus {
  orsConfigured: boolean;
  googlePlacesConfigured: boolean;
  cartoConfigured?: boolean;
}

export interface SettingsResponse {
  settings: AppSettings;
  envStatus: EnvKeyStatus;
}

export interface UpdateSettingsPayload {
  homeAddress?: string;
  homeLat?: number;
  homeLng?: number;
  radiusKm?: number;
  transportMode?: TransportMode;
  speedsKmH?: Partial<TransportSpeeds>;
  useOrsCarDuration?: boolean;
  walkingPaceKmH?: number;
  stopDurationMin?: number;
  activeProfileId?: string;
  customProfiles?: TargetProfile[];
}

export interface CreateProspectPayload {
  name: string;
  category: string;
  priority: Priority;
  address?: string;
  lat: number;
  lng: number;
  phone?: string;
  website?: string;
  openingHours?: string[];
  status?: ProspectStatus;
  notes?: string;
  profileId?: string;
}

export interface UpdateProspectPayload {
  name?: string;
  category?: string;
  priority?: Priority;
  address?: string;
  status?: ProspectStatus;
  notes?: string;
  phone?: string;
  website?: string;
  openingHours?: string[];
  lastVisitedAt?: string;
  profileId?: string;
}

export interface CreateTourPayload {
  name: string;
  profileId?: string;
  transportMode?: TransportMode;
  buildingKeys: string[];
  distanceKm: number;
  travelDurationMin?: number;
  walkingDurationMin?: number;
  stopDurationMin: number;
  totalDurationMin: number;
  elevationGainM: number;
  elevationLossM: number;
  paceKmH: number;
  routingMode: 'ors' | 'fallback';
  geometry: [number, number][];
}

export interface DebriefProspectUpdate {
  id: string;
  status: ProspectStatus;
  notes?: string;
  lastVisitedAt?: string;
}

export interface UpdateTourPayload {
  name?: string;
  status?: 'planned' | 'completed';
  completedAt?: string;
  buildingKeys?: string[];
  prospectUpdates?: DebriefProspectUpdate[];
  profileId?: string;
}

export interface OptimizeRoutePayload {
  buildingKeys: string[];
  optimizeOrder: boolean;
  transportMode?: TransportMode;
  paceKmH?: number;
  speedsKmH?: Partial<TransportSpeeds>;
  useOrsCarDuration?: boolean;
  profileId?: string;
  previousOrderBuildingKeys?: string[];
  previousDistanceKm?: number;
  previousDurationMin?: number;
}

export interface SeedApiResponse {
  report: SeedReport;
  prospects: Prospect[];
  buildings: BuildingGroup[];
  profileId?: string;
}

export interface ProfilesApiResponse {
  profiles: TargetProfile[];
  activeProfileId: string;
  activeProfile: TargetProfile;
}

export interface CreateCustomProfilePayload {
  name?: string;
  query: string;
  defaultRadiusKm?: number;
  activate?: boolean;
}

export interface ActivateProfilePayload {
  profileId: string;
  applyDefaultRadius?: boolean;
}

export interface BackupExportData {
  exportedAt: string;
  version: string;
  appName?: string;
  activeProfileId?: string;
  settings: AppSettings;
  prospects: Prospect[];
  tours: SavedTour[];
}
