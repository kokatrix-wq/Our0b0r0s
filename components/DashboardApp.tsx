'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  AlertCircle,
  Bike,
  Bookmark,
  Car,
  CheckCircle2,
  ChevronDown,
  Compass,
  Footprints,
  Info,
  Loader2,
  MapPin,
  Orbit,
  Plus,
  RefreshCw,
  Route,
  Settings,
  X,
} from 'lucide-react';
import type {
  ActivateProfilePayload,
  AppSettings,
  BuildingGroup,
  CreateCustomProfilePayload,
  CreateProspectPayload,
  CreateTourPayload,
  EnvKeyStatus,
  OptimizeRoutePayload,
  OptimizeRouteResult,
  Priority,
  ProfilesApiResponse,
  Prospect,
  SavedTour,
  SeedApiResponse,
  SettingsResponse,
  TargetProfile,
  TransportMode,
  TransportSpeeds,
  UpdateProspectPayload,
  UpdateSettingsPayload,
  UpdateTourPayload,
} from '@/types';
import {
  buildAutoLoopCluster,
  computeBuildingGroups,
  DEFAULT_FALLBACK_PROFILE,
  haversineDistanceKm,
  shortenAddress,
  STATUS_META,
  TRANSPORT_MODE_META,
} from './ui-helpers';
import type { ActiveSidebarTab, PanTarget } from './ProspectMap';
import ExplorerTab, {
  type ExplorerSortMode,
  type ExplorerStatusFilter,
} from './ExplorerTab';
import TourBuilderTab, {
  type OptimizationFeedbackMessage,
} from './TourBuilderTab';
import SavedToursTab from './SavedToursTab';
import DebriefModal from './DebriefModal';
import SettingsModal from './SettingsModal';
import AddProspectModal from './AddProspectModal';
import MemoPrintModal from './MemoPrintModal';
import TargetProfileModal, { ProfileIcon } from './TargetProfileModal';

const ProspectMap = dynamic(() => import('./ProspectMap'), {
  ssr: false,
  loading: () => (
    <div className="flex-1 h-full bg-zinc-900 flex flex-col items-center justify-center text-zinc-400 gap-2">
      <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
      <span className="text-xs font-medium">
        Chargement de la carte interactive…
      </span>
    </div>
  ),
});

const DEFAULT_SPEEDS: TransportSpeeds = {
  'foot-walking': 5.5,
  'cycling-regular': 18,
  'driving-car': 35,
};

const DEFAULT_SETTINGS: AppSettings = {
  homeAddress: 'Place de la République, 75003 Paris, France',
  homeLat: 48.8674,
  homeLng: 2.3638,
  radiusKm: 5,
  transportMode: 'foot-walking',
  speedsKmH: DEFAULT_SPEEDS,
  useOrsCarDuration: true,
  walkingPaceKmH: 5.5,
  stopDurationMin: 4,
  activeProfileId: DEFAULT_FALLBACK_PROFILE.id,
  customProfiles: [],
};

const HEADER_TRANSPORT_OPTIONS: {
  mode: TransportMode;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { mode: 'foot-walking', label: 'Marche', Icon: Footprints },
  { mode: 'cycling-regular', label: 'Vélo', Icon: Bike },
  { mode: 'driving-car', label: 'Voiture', Icon: Car },
];

interface ToastItem {
  id: number;
  kind: 'success' | 'info' | 'warning' | 'error';
  title: string;
  detail?: string;
}

async function extractApiError(
  res: Response,
  fallbackMessage: string
): Promise<string> {
  try {
    const body = (await res.json()) as { error?: string; message?: string };
    return body.error || body.message || fallbackMessage;
  } catch {
    return fallbackMessage;
  }
}

export default function DashboardApp() {
  // Core Data State
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [envStatus, setEnvStatus] = useState<EnvKeyStatus>({
    orsConfigured: false,
    googlePlacesConfigured: false,
  });
  const [profiles, setProfiles] = useState<TargetProfile[]>([
    DEFAULT_FALLBACK_PROFILE,
  ]);
  const [activeProfile, setActiveProfile] = useState<TargetProfile>(
    DEFAULT_FALLBACK_PROFILE
  );
  const [prospects, setProspects] = useState<Prospect[]>([]);
  const [tours, setTours] = useState<SavedTour[]>([]);
  const [initialLoading, setInitialLoading] = useState<boolean>(true);

  // Multimodal Transport State
  const [transportMode, setTransportMode] = useState<TransportMode>(
    DEFAULT_SETTINGS.transportMode
  );
  const [speedsKmH, setSpeedsKmH] = useState<TransportSpeeds>(DEFAULT_SPEEDS);

  // UI & Map Navigation State
  const [activeTab, setActiveTab] = useState<ActiveSidebarTab>('explorer');

  // Shared Explorer + Map Filter State (strict 1:1 sync between right panel and map markers)
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedPriorities, setSelectedPriorities] = useState<Priority[]>([
    1, 2, 3,
  ]);
  const [statusFilter, setStatusFilter] = useState<ExplorerStatusFilter>('all');
  const [sortMode, setSortMode] =
    useState<ExplorerSortMode>('priority_distance');
  const [hideDone, setHideDone] = useState<boolean>(false);

  const [selectedBuildingKey, setSelectedBuildingKey] = useState<string | null>(
    null
  );
  const [selectedTourId, setSelectedTourId] = useState<string | null>(null);
  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number }>({
    lat: DEFAULT_SETTINGS.homeLat,
    lng: DEFAULT_SETTINGS.homeLng,
  });
  const [fitBoundsSeq, setFitBoundsSeq] = useState<number>(0);
  const [recenterHomeSeq, setRecenterHomeSeq] = useState<number>(0);
  const [panTarget, setPanTarget] = useState<PanTarget | null>(null);

  // Active Tour Builder State
  const [builderBuildingKeys, setBuilderBuildingKeys] = useState<string[]>([]);
  const [routeMetrics, setRouteMetrics] = useState<OptimizeRouteResult | null>(
    null
  );
  const [isOptimized, setIsOptimized] = useState<boolean>(false);
  const [lastOptimizationMessage, setLastOptimizationMessage] =
    useState<OptimizationFeedbackMessage | null>(null);
  const [isOptimizing, setIsOptimizing] = useState<boolean>(false);
  const [isSavingTour, setIsSavingTour] = useState<boolean>(false);

  // Async Action Flags & Modals
  const [isSeeding, setIsSeeding] = useState<boolean>(false);
  const [isSavingSettings, setIsSavingSettings] = useState<boolean>(false);
  const [isCreatingProspect, setIsCreatingProspect] = useState<boolean>(false);
  const [isSubmittingDebrief, setIsSubmittingDebrief] =
    useState<boolean>(false);
  const [isSwitchingProfile, setIsSwitchingProfile] = useState<boolean>(false);
  const [isCreatingProfile, setIsCreatingProfile] = useState<boolean>(false);
  const [deletingProfileId, setDeletingProfileId] = useState<string | null>(
    null
  );

  const [profileModalOpen, setProfileModalOpen] = useState<boolean>(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState<boolean>(false);
  const [addModalState, setAddModalState] = useState<{
    open: boolean;
    lat: number;
    lng: number;
    fromMapClick: boolean;
  }>({
    open: false,
    lat: DEFAULT_SETTINGS.homeLat,
    lng: DEFAULT_SETTINGS.homeLng,
    fromMapClick: false,
  });
  const [debriefTourId, setDebriefTourId] = useState<string | null>(null);
  const [printMemoTourId, setPrintMemoTourId] = useState<string | null>(null);

  // Toast Notifications & Refs
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeqRef = useRef<number>(1);
  const optimizeSeqRef = useRef<number>(0);
  const speedPersistTimerRef = useRef<number | null>(null);

  const pushToast = useCallback(
    (
      kind: ToastItem['kind'],
      title: string,
      detail?: string,
      durationMs = 4800
    ) => {
      const id = toastSeqRef.current++;
      setToasts((prev) => [...prev.slice(-3), { id, kind, title, detail }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
    },
    []
  );

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    return () => {
      if (speedPersistTimerRef.current !== null) {
        window.clearTimeout(speedPersistTimerRef.current);
      }
    };
  }, []);

  const handleTogglePriorityFilter = useCallback((prio: Priority) => {
    setSelectedPriorities((prev) => {
      if (prev.includes(prio)) {
        return prev.filter((p) => p !== prio);
      }
      return [...prev, prio].sort() as Priority[];
    });
  }, []);

  const handleResetFilters = useCallback(() => {
    setSearchQuery('');
    setSelectedPriorities([1, 2, 3]);
    setStatusFilter('all');
    setHideDone(false);
  }, []);

  // Recompute BuildingGroup[] in memory at 60fps from prospects
  const buildings = useMemo<BuildingGroup[]>(
    () => computeBuildingGroups(prospects),
    [prospects]
  );

  const buildingsMap = useMemo<Map<string, BuildingGroup>>(() => {
    const map = new Map<string, BuildingGroup>();
    buildings.forEach((b) => map.set(b.buildingKey, b));
    return map;
  }, [buildings]);

  // Shared Filtered Buildings (exact 1:1 mirror between ExplorerTab right list and ProspectMap)
  const filteredBuildings = useMemo<BuildingGroup[]>(() => {
    if (selectedPriorities.length === 0) {
      return [];
    }

    const q = searchQuery.trim().toLowerCase();
    const prioSet = new Set<Priority>(selectedPriorities);

    const matchesStatus = (p: Prospect): boolean => {
      switch (statusFilter) {
        case 'all':
          return true;
        case 'todo':
          return p.status === 'todo';
        case 'absent':
          return p.status === 'absent';
        case 'contacted_remote':
          return p.status === 'contacted_remote';
        case 'visited':
          return p.status === 'flyer_dropped' || p.status === 'met';
      }
    };

    const result: BuildingGroup[] = [];

    for (const b of buildings) {
      if (hideDone && b.aggregateStatus === 'done') {
        continue;
      }

      const matchingProspects = b.prospects.filter((p) => {
        if (hideDone && STATUS_META[p.status].isTreated) return false;
        if (!prioSet.has(p.priority)) return false;
        if (!matchesStatus(p)) return false;

        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          b.address.toLowerCase().includes(q) ||
          (p.nafCode && p.nafCode.toLowerCase().includes(q)) ||
          (p.notes && p.notes.toLowerCase().includes(q))
        );
      });

      if (matchingProspects.length === 0) {
        continue;
      }

      // Compute highestPriority strictly among matching prospects
      const nonIgnoredMatching = matchingProspects.filter(
        (p) => p.status !== 'ignored'
      );
      const priorityPool =
        nonIgnoredMatching.length > 0 ? nonIgnoredMatching : matchingProspects;
      const effectivePriority = priorityPool.reduce<Priority>(
        (min, p) => (p.priority < min ? p.priority : min),
        3
      );

      result.push({
        ...b,
        prospects: matchingProspects,
        highestPriority: effectivePriority,
      });
    }

    return result.sort((a, b) => {
      const distA = haversineDistanceKm(
        settings.homeLat,
        settings.homeLng,
        a.lat,
        a.lng
      );
      const distB = haversineDistanceKm(
        settings.homeLat,
        settings.homeLng,
        b.lat,
        b.lng
      );
      if (
        sortMode === 'priority_distance' &&
        a.highestPriority !== b.highestPriority
      ) {
        return a.highestPriority - b.highestPriority;
      }
      return distA - distB;
    });
  }, [
    buildings,
    hideDone,
    searchQuery,
    selectedPriorities,
    statusFilter,
    sortMode,
    settings.homeLat,
    settings.homeLng,
  ]);

  // Topbar KPI Counters
  const kpiCounters = useMemo(() => {
    let p1 = 0;
    let p2 = 0;
    let p3 = 0;
    let actionableTotal = 0;
    let visitedCount = 0;

    for (const p of prospects) {
      if (p.status === 'ignored') continue;
      actionableTotal += 1;
      if (p.priority === 1) p1 += 1;
      else if (p.priority === 2) p2 += 1;
      else p3 += 1;

      if (p.status === 'flyer_dropped' || p.status === 'met') {
        visitedCount += 1;
      }
    }

    const visitedPct =
      actionableTotal > 0
        ? Math.round((visitedCount / actionableTotal) * 100)
        : 0;
    const completedTours = tours.filter((t) => t.status === 'completed').length;

    return {
      totalProspects: prospects.length,
      totalBuildings: buildings.length,
      p1,
      p2,
      p3,
      visitedCount,
      actionableTotal,
      visitedPct,
      completedTours,
    };
  }, [prospects, buildings.length, tours]);

  const applySettingsSnapshot = useCallback((nextSettings: AppSettings) => {
    const normalizedSpeeds: TransportSpeeds = {
      'foot-walking':
        nextSettings.speedsKmH?.['foot-walking'] ??
        nextSettings.walkingPaceKmH ??
        DEFAULT_SPEEDS['foot-walking'],
      'cycling-regular':
        nextSettings.speedsKmH?.['cycling-regular'] ??
        DEFAULT_SPEEDS['cycling-regular'],
      'driving-car':
        nextSettings.speedsKmH?.['driving-car'] ??
        DEFAULT_SPEEDS['driving-car'],
    };

    const hydrated: AppSettings = {
      ...DEFAULT_SETTINGS,
      ...nextSettings,
      transportMode: nextSettings.transportMode ?? 'foot-walking',
      speedsKmH: normalizedSpeeds,
      useOrsCarDuration: nextSettings.useOrsCarDuration ?? true,
      customProfiles: nextSettings.customProfiles ?? [],
    };

    setSettings(hydrated);
    setTransportMode(hydrated.transportMode);
    setSpeedsKmH(normalizedSpeeds);
    return hydrated;
  }, []);

  // Initial Hydrate from Local REST API
  useEffect(() => {
    let cancelled = false;

    async function loadInitialData() {
      try {
        const [settingsRes, profilesRes, prospectsRes, toursRes] =
          await Promise.all([
            fetch('/api/settings'),
            fetch('/api/profiles'),
            fetch('/api/prospects'),
            fetch('/api/tours'),
          ]);

        if (cancelled) return;

        if (settingsRes.ok) {
          const sData = (await settingsRes.json()) as SettingsResponse;
          const hydrated = applySettingsSnapshot(sData.settings);
          setEnvStatus(sData.envStatus);
          setMapCenter({
            lat: hydrated.homeLat,
            lng: hydrated.homeLng,
          });
          if (
            Math.abs(hydrated.homeLat - DEFAULT_SETTINGS.homeLat) > 0.0005 ||
            Math.abs(hydrated.homeLng - DEFAULT_SETTINGS.homeLng) > 0.0005
          ) {
            setRecenterHomeSeq((s) => s + 1);
          }
        }

        if (profilesRes.ok) {
          const profData = (await profilesRes.json()) as ProfilesApiResponse;
          if (profData.profiles && profData.profiles.length > 0) {
            setProfiles(profData.profiles);
          }
          if (profData.activeProfile) {
            setActiveProfile(profData.activeProfile);
          }
        }

        if (prospectsRes.ok) {
          const pData = (await prospectsRes.json()) as {
            prospects: Prospect[];
          };
          setProspects(pData.prospects || []);
        }

        if (toursRes.ok) {
          const tData = (await toursRes.json()) as { tours: SavedTour[] };
          const loadedTours = tData.tours || [];
          setTours(loadedTours);
          if (loadedTours.length > 0) {
            setSelectedTourId(loadedTours[0].id);
          }
        }
      } catch {
        if (!cancelled) {
          pushToast(
            'error',
            'Erreur de chargement initial',
            'Vérifiez que le serveur local Next.js répond correctement.'
          );
        }
      } finally {
        if (!cancelled) {
          setInitialLoading(false);
        }
      }
    }

    void loadInitialData();
    return () => {
      cancelled = true;
    };
  }, [applySettingsSnapshot, pushToast]);

  // Route Calculation / Optimization Runner
  const runRouteCalculation = useCallback(
    async (
      keys: string[],
      optimizeOrder: boolean,
      modeToUse: TransportMode,
      speedToUse: number,
      shouldFitBounds: boolean,
      options?: {
        speedsOverride?: TransportSpeeds;
        useOrsCarDurationOverride?: boolean;
        profileIdOverride?: string;
        previousDistanceKm?: number;
        previousDurationMin?: number;
        previousOrderBuildingKeys?: string[];
      }
    ): Promise<OptimizeRouteResult | null> => {
      const reqId = ++optimizeSeqRef.current;

      if (keys.length === 0) {
        setRouteMetrics(null);
        setIsOptimizing(false);
        return null;
      }

      setIsOptimizing(true);
      try {
        const payload: OptimizeRoutePayload = {
          buildingKeys: keys,
          optimizeOrder,
          transportMode: modeToUse,
          paceKmH: speedToUse,
          speedsKmH: options?.speedsOverride ?? speedsKmH,
          useOrsCarDuration:
            options?.useOrsCarDurationOverride ?? settings.useOrsCarDuration,
          profileId: options?.profileIdOverride ?? activeProfile.id,
          ...(options?.previousDistanceKm !== undefined
            ? { previousDistanceKm: options.previousDistanceKm }
            : {}),
          ...(options?.previousDurationMin !== undefined
            ? { previousDurationMin: options.previousDurationMin }
            : {}),
          ...(options?.previousOrderBuildingKeys
            ? { previousOrderBuildingKeys: options.previousOrderBuildingKeys }
            : {}),
        };

        const res = await fetch('/api/route/optimize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        if (reqId !== optimizeSeqRef.current) return null;

        if (!res.ok) {
          const msg = await extractApiError(
            res,
            "Échec du calcul d'itinéraire."
          );
          pushToast('error', 'Calcul itinéraire impossible', msg);
          return null;
        }

        const result = (await res.json()) as OptimizeRouteResult;
        if (reqId !== optimizeSeqRef.current) return null;

        if (optimizeOrder && result.orderedBuildingKeys.length > 0) {
          setBuilderBuildingKeys(result.orderedBuildingKeys);
        }
        setRouteMetrics(result);

        if (shouldFitBounds) {
          setFitBoundsSeq((s) => s + 1);
        }

        return result;
      } catch {
        if (reqId === optimizeSeqRef.current) {
          pushToast(
            'error',
            'Erreur réseau',
            "Impossible de contacter l'API d'optimisation de tournée."
          );
        }
        return null;
      } finally {
        if (reqId === optimizeSeqRef.current) {
          setIsOptimizing(false);
        }
      }
    },
    [activeProfile.id, pushToast, settings.useOrsCarDuration, speedsKmH]
  );

  // Switch Transport Mode (Topbar OR TourBuilderTab)
  const handleTransportModeChange = useCallback(
    (nextMode: TransportMode) => {
      if (nextMode === transportMode) return;
      const nextSpeed =
        speedsKmH[nextMode] ?? TRANSPORT_MODE_META[nextMode].defaultSpeed;

      setTransportMode(nextMode);
      setSettings((prev) => ({ ...prev, transportMode: nextMode }));
      setLastOptimizationMessage(null);

      // Persist transportMode in background
      void fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transportMode: nextMode }),
      }).catch(() => undefined);

      // Immediately recalculate current itinerary if stops exist
      if (builderBuildingKeys.length > 0) {
        void runRouteCalculation(
          builderBuildingKeys,
          false,
          nextMode,
          nextSpeed,
          false
        );
      }
    },
    [builderBuildingKeys, runRouteCalculation, speedsKmH, transportMode]
  );

  // Live Speed Change for active transport mode
  const handleSpeedChange = useCallback(
    (mode: TransportMode, nextSpeed: number) => {
      const updatedSpeeds: TransportSpeeds = {
        ...speedsKmH,
        [mode]: nextSpeed,
      };
      setSpeedsKmH(updatedSpeeds);
      setSettings((prev) => ({
        ...prev,
        speedsKmH: updatedSpeeds,
        ...(mode === 'foot-walking' ? { walkingPaceKmH: nextSpeed } : {}),
      }));

      if (speedPersistTimerRef.current !== null) {
        window.clearTimeout(speedPersistTimerRef.current);
      }
      speedPersistTimerRef.current = window.setTimeout(() => {
        const patch: UpdateSettingsPayload = {
          speedsKmH: { [mode]: nextSpeed },
          ...(mode === 'foot-walking' ? { walkingPaceKmH: nextSpeed } : {}),
        };
        void fetch('/api/settings', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        }).catch(() => undefined);
      }, 450);
    },
    [speedsKmH]
  );

  // Toggle ORS Car Real Duration
  const handleToggleUseOrsCarDuration = useCallback(
    (nextValue: boolean) => {
      setSettings((prev) => ({ ...prev, useOrsCarDuration: nextValue }));

      void fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ useOrsCarDuration: nextValue }),
      }).catch(() => undefined);

      if (
        builderBuildingKeys.length > 0 &&
        transportMode === 'driving-car'
      ) {
        void runRouteCalculation(
          builderBuildingKeys,
          false,
          transportMode,
          speedsKmH['driving-car'],
          false,
          { useOrsCarDurationOverride: nextValue }
        );
      }
    },
    [builderBuildingKeys, runRouteCalculation, speedsKmH, transportMode]
  );

  // Toggle Building in Active Tour Builder
  const handleToggleBuildingInTour = useCallback(
    (buildingKey: string) => {
      if (activeTab === 'tours') {
        setActiveTab('builder');
      }

      const activeSpeed =
        speedsKmH[transportMode] ??
        TRANSPORT_MODE_META[transportMode].defaultSpeed;

      setIsOptimized(false);
      setLastOptimizationMessage(null);

      setBuilderBuildingKeys((prev) => {
        const exists = prev.includes(buildingKey);
        const next = exists
          ? prev.filter((k) => k !== buildingKey)
          : [...prev, buildingKey];
        void runRouteCalculation(next, false, transportMode, activeSpeed, false);
        return next;
      });
    },
    [activeTab, runRouteCalculation, speedsKmH, transportMode]
  );

  const handleMoveStop = useCallback(
    (index: number, direction: -1 | 1) => {
      const activeSpeed =
        speedsKmH[transportMode] ??
        TRANSPORT_MODE_META[transportMode].defaultSpeed;

      setIsOptimized(false);
      setLastOptimizationMessage(null);

      setBuilderBuildingKeys((prev) => {
        const target = index + direction;
        if (target < 0 || target >= prev.length) return prev;
        const copy = [...prev];
        const [moved] = copy.splice(index, 1);
        copy.splice(target, 0, moved);
        void runRouteCalculation(copy, false, transportMode, activeSpeed, false);
        return copy;
      });
    },
    [runRouteCalculation, speedsKmH, transportMode]
  );

  const handleRemoveStop = useCallback(
    (buildingKey: string) => {
      const activeSpeed =
        speedsKmH[transportMode] ??
        TRANSPORT_MODE_META[transportMode].defaultSpeed;

      setIsOptimized(false);
      setLastOptimizationMessage(null);

      setBuilderBuildingKeys((prev) => {
        const next = prev.filter((k) => k !== buildingKey);
        void runRouteCalculation(next, false, transportMode, activeSpeed, false);
        return next;
      });
    },
    [runRouteCalculation, speedsKmH, transportMode]
  );

  const handleClearBuilder = useCallback(() => {
    optimizeSeqRef.current++;
    setBuilderBuildingKeys([]);
    setRouteMetrics(null);
    setIsOptimized(false);
    setLastOptimizationMessage(null);
    setIsOptimizing(false);
  }, []);

  // Dedicated "Optimiser tournée" handler with optimizationGain feedback
  const handleOptimizeOrder = useCallback(async () => {
    if (builderBuildingKeys.length < 2) return;

    const activeSpeed =
      speedsKmH[transportMode] ??
      TRANSPORT_MODE_META[transportMode].defaultSpeed;
    const previousDistanceKm = routeMetrics?.distanceKm;
    const previousDurationMin =
      routeMetrics?.travelDurationMin ?? routeMetrics?.walkingDurationMin;

    const result = await runRouteCalculation(
      builderBuildingKeys,
      true,
      transportMode,
      activeSpeed,
      true,
      {
        previousDistanceKm,
        previousDurationMin,
        previousOrderBuildingKeys: builderBuildingKeys,
      }
    );

    if (!result) return;

    setIsOptimized(true);

    const gain = result.optimizationGain;
    if (
      gain &&
      gain.orderChanged &&
      (gain.savedDistanceKm > 0 || gain.savedDurationMin > 0)
    ) {
      const distPart =
        gain.savedDistanceKm > 0
          ? `-${gain.savedDistanceKm.toFixed(1).replace('.', ',')} km`
          : '';
      const timePart =
        gain.savedDurationMin > 0
          ? `-${Math.round(gain.savedDurationMin)} min`
          : '';
      const text =
        distPart && timePart
          ? `Tournée optimisée : ${distPart} et ${timePart} gagnés !`
          : distPart
            ? `Tournée optimisée : ${distPart} gagnés !`
            : `Tournée optimisée : ${timePart} gagnées !`;

      setLastOptimizationMessage({ kind: 'improved', text });
      pushToast('success', text);
    } else {
      const text = "Votre tournée suit déjà l'itinéraire optimal.";
      setLastOptimizationMessage({ kind: 'already_optimal', text });
      pushToast('info', text);
    }
  }, [
    builderBuildingKeys,
    pushToast,
    routeMetrics,
    runRouteCalculation,
    speedsKmH,
    transportMode,
  ]);

  const handleAutoFillLoop = useCallback(() => {
    const clusterKeys = buildAutoLoopCluster(
      buildings,
      settings.homeLat,
      settings.homeLng
    );
    if (clusterKeys.length === 0) {
      pushToast(
        'warning',
        'Aucun lieu à visiter disponible',
        `Lancez un recensement ${settings.radiusKm} km ou vérifiez que tous vos prospects ne sont pas déjà visités.`
      );
      return;
    }

    const activeSpeed =
      speedsKmH[transportMode] ??
      TRANSPORT_MODE_META[transportMode].defaultSpeed;
    const modeLabel =
      TRANSPORT_MODE_META[transportMode]?.label.toLowerCase() ?? '';

    setBuilderBuildingKeys(clusterKeys);
    setActiveTab('builder');
    setIsOptimized(true);
    setLastOptimizationMessage(null);

    void runRouteCalculation(
      clusterKeys,
      true,
      transportMode,
      activeSpeed,
      true
    );
    pushToast(
      'info',
      `Boucle auto-remplie (${clusterKeys.length} bâtiments)`,
      `Optimisation ${modeLabel} de la boucle en cours…`
    );
  }, [
    buildings,
    pushToast,
    runRouteCalculation,
    settings.homeLat,
    settings.homeLng,
    settings.radiusKm,
    speedsKmH,
    transportMode,
  ]);

  // Reload full workspace data after profile switch or custom profile creation
  const refreshProfileWorkspace = useCallback(async () => {
    const [settingsRes, profilesRes, prospectsRes, toursRes] =
      await Promise.all([
        fetch('/api/settings'),
        fetch('/api/profiles'),
        fetch('/api/prospects'),
        fetch('/api/tours'),
      ]);

    if (settingsRes.ok) {
      const sData = (await settingsRes.json()) as SettingsResponse;
      applySettingsSnapshot(sData.settings);
      setEnvStatus(sData.envStatus);
    }

    if (profilesRes.ok) {
      const profData = (await profilesRes.json()) as ProfilesApiResponse;
      if (profData.profiles && profData.profiles.length > 0) {
        setProfiles(profData.profiles);
      }
      if (profData.activeProfile) {
        setActiveProfile(profData.activeProfile);
      }
    }

    if (prospectsRes.ok) {
      const pData = (await prospectsRes.json()) as { prospects: Prospect[] };
      setProspects(pData.prospects || []);
    }

    let loadedTours: SavedTour[] = [];
    if (toursRes.ok) {
      const tData = (await toursRes.json()) as { tours: SavedTour[] };
      loadedTours = tData.tours || [];
      setTours(loadedTours);
    }

    // Cleanly reset active builder & selection state for the new profile
    optimizeSeqRef.current++;
    setBuilderBuildingKeys([]);
    setRouteMetrics(null);
    setIsOptimized(false);
    setLastOptimizationMessage(null);
    setIsOptimizing(false);
    setSelectedBuildingKey(null);
    setSelectedTourId(loadedTours[0]?.id ?? null);
    setRecenterHomeSeq((s) => s + 1);
  }, [applySettingsSnapshot]);

  // Switch active target profile
  const handleSelectProfile = useCallback(
    async (profileId: string, applyDefaultRadius: boolean) => {
      setIsSwitchingProfile(true);
      try {
        const payload: ActivateProfilePayload = {
          profileId,
          applyDefaultRadius,
        };
        const res = await fetch('/api/profiles', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const msg = await extractApiError(
            res,
            'Impossible de basculer sur ce profil cible.'
          );
          throw new Error(msg);
        }

        const profResp = (await res.json()) as Partial<ProfilesApiResponse>;
        await refreshProfileWorkspace();

        const targetName =
          profResp.activeProfile?.name ||
          profiles.find((p) => p.id === profileId)?.name ||
          profileId;

        pushToast(
          'success',
          `Cible activée : ${targetName}`,
          applyDefaultRadius
            ? 'Base locale et rayon adaptés à ce profil.'
            : 'Base locale chargée pour ce profil.'
        );
      } finally {
        setIsSwitchingProfile(false);
      }
    },
    [profiles, pushToast, refreshProfileWorkspace]
  );

  // Create & activate custom target profile
  const handleCreateCustomProfile = useCallback(
    async (payload: CreateCustomProfilePayload) => {
      setIsCreatingProfile(true);
      try {
        const res = await fetch('/api/profiles', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const msg = await extractApiError(
            res,
            'Impossible de créer cette cible personnalisée.'
          );
          throw new Error(msg);
        }

        const data = (await res.json()) as Partial<ProfilesApiResponse> & {
          profile?: TargetProfile;
        };
        await refreshProfileWorkspace();

        const createdName =
          data.activeProfile?.name || data.profile?.name || payload.query;

        pushToast(
          'success',
          `Cible créée & activée : ${createdName}`,
          'Codes NAF et tags OSM résolus automatiquement. Lancez le recensement !',
          6000
        );
      } finally {
        setIsCreatingProfile(false);
      }
    },
    [pushToast, refreshProfileWorkspace]
  );

  // Delete unused custom profile
  const handleDeleteCustomProfile = useCallback(
    async (profileId: string) => {
      setDeletingProfileId(profileId);
      try {
        const res = await fetch(
          `/api/profiles?profileId=${encodeURIComponent(profileId)}`,
          {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ profileId }),
          }
        );
        if (!res.ok) {
          const msg = await extractApiError(
            res,
            'Impossible de supprimer ce profil personnalisé.'
          );
          pushToast('error', 'Suppression impossible', msg);
          return;
        }
        setProfiles((prev) => prev.filter((p) => p.id !== profileId));
        pushToast('info', 'Profil personnalisé supprimé');
      } catch {
        pushToast('error', 'Erreur réseau lors de la suppression du profil');
      } finally {
        setDeletingProfileId(null);
      }
    },
    [pushToast]
  );

  // Seed / Harvest Sector for active profile
  const handleTriggerSeed = useCallback(async () => {
    if (isSeeding) return;
    setIsSeeding(true);
    try {
      const res = await fetch('/api/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profileId: activeProfile.id }),
      });
      if (!res.ok) {
        const msg = await extractApiError(
          res,
          'Échec de la collecte SIRENE + OSM.'
        );
        pushToast('error', 'Recensement échoué', msg);
        return;
      }

      const data = (await res.json()) as SeedApiResponse;
      setProspects(data.prospects || []);
      const { addedCount, updatedCount, totalCount, warnings } = data.report;

      const warnSuffix =
        warnings && warnings.length > 0 ? ` (${warnings[0]})` : '';
      pushToast(
        warnings && warnings.length > 0 ? 'warning' : 'success',
        `Recensement ${settings.radiusKm} km terminé (${activeProfile.name})`,
        `+${addedCount} nouveaux lieux, ${updatedCount} mis à jour, Total ${totalCount}${warnSuffix}`,
        6500
      );
    } catch {
      pushToast(
        'error',
        'Erreur réseau pendant le recensement',
        'Vérifiez votre connexion internet (API SIRENE & Overpass OSM).'
      );
    } finally {
      setIsSeeding(false);
    }
  }, [activeProfile.id, activeProfile.name, isSeeding, pushToast, settings.radiusKm]);

  // Prospect CRUD (Optimistic + Persistent)
  const handleUpdateProspect = useCallback(
    async (prospectId: string, payload: UpdateProspectPayload) => {
      let previousSnapshot: Prospect[] = [];
      setProspects((prev) => {
        previousSnapshot = prev;
        return prev.map((p) => (p.id === prospectId ? { ...p, ...payload } : p));
      });

      try {
        const res = await fetch(`/api/prospects/${prospectId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const msg = await extractApiError(res, 'Mise à jour refusée.');
          throw new Error(msg);
        }
        const data = (await res.json()) as { prospect: Prospect };
        setProspects((prev) =>
          prev.map((p) => (p.id === prospectId ? data.prospect : p))
        );
      } catch (err: unknown) {
        setProspects(previousSnapshot);
        pushToast(
          'error',
          'Erreur de sauvegarde du prospect',
          err instanceof Error ? err.message : undefined
        );
        throw err;
      }
    },
    [pushToast]
  );

  const handleDeleteProspect = useCallback(
    async (prospectId: string) => {
      let previousSnapshot: Prospect[] = [];
      setProspects((prev) => {
        previousSnapshot = prev;
        return prev.filter((p) => p.id !== prospectId);
      });

      try {
        const res = await fetch(`/api/prospects/${prospectId}`, {
          method: 'DELETE',
        });
        if (!res.ok) {
          const msg = await extractApiError(res, 'Suppression impossible.');
          throw new Error(msg);
        }
        pushToast('info', 'Prospect supprimé');
      } catch (err: unknown) {
        setProspects(previousSnapshot);
        pushToast(
          'error',
          'Échec de la suppression',
          err instanceof Error ? err.message : undefined
        );
      }
    },
    [pushToast]
  );

  const handleCreateProspect = useCallback(
    async (payload: CreateProspectPayload, addToActiveTour: boolean) => {
      setIsCreatingProspect(true);
      try {
        const res = await fetch('/api/prospects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            profileId: payload.profileId ?? activeProfile.id,
          }),
        });
        if (!res.ok) {
          const msg = await extractApiError(
            res,
            'Création du prospect impossible.'
          );
          throw new Error(msg);
        }
        const data = (await res.json()) as { prospect: Prospect };
        const created = data.prospect;

        setProspects((prev) => [created, ...prev]);
        setSelectedBuildingKey(created.buildingKey);
        setPanTarget({
          lat: created.lat,
          lng: created.lng,
          seq: Date.now(),
        });

        if (addToActiveTour) {
          const activeSpeed =
            speedsKmH[transportMode] ??
            TRANSPORT_MODE_META[transportMode].defaultSpeed;
          setIsOptimized(false);
          setLastOptimizationMessage(null);
          setBuilderBuildingKeys((prev) => {
            if (prev.includes(created.buildingKey)) return prev;
            const next = [...prev, created.buildingKey];
            void runRouteCalculation(
              next,
              false,
              transportMode,
              activeSpeed,
              false
            );
            return next;
          });
        }

        pushToast(
          'success',
          `Lieu ajouté : ${created.name}`,
          addToActiveTour
            ? 'Ajouté à la carte et intégré à votre tournée en cours.'
            : 'Ajouté à la carte et à votre base locale.'
        );
      } finally {
        setIsCreatingProspect(false);
      }
    },
    [
      activeProfile.id,
      pushToast,
      runRouteCalculation,
      speedsKmH,
      transportMode,
    ]
  );

  // Save Tour
  const handleSaveTour = useCallback(
    async (payload: CreateTourPayload) => {
      setIsSavingTour(true);
      try {
        const res = await fetch('/api/tours', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            profileId: payload.profileId ?? activeProfile.id,
            transportMode: payload.transportMode ?? transportMode,
          }),
        });
        if (!res.ok) {
          const msg = await extractApiError(
            res,
            'Impossible de mémoriser la tournée.'
          );
          pushToast('error', 'Sauvegarde tournée échouée', msg);
          return;
        }
        const data = (await res.json()) as { tour: SavedTour };
        setTours((prev) => [data.tour, ...prev]);
        setBuilderBuildingKeys([]);
        setRouteMetrics(null);
        setIsOptimized(false);
        setLastOptimizationMessage(null);
        setSelectedTourId(data.tour.id);
        setActiveTab('tours');
        setFitBoundsSeq((s) => s + 1);

        pushToast(
          'success',
          `Tournée mémorisée : ${data.tour.name}`,
          'Prête pour export Google Maps, impression mémo ou débriefing.'
        );
      } catch {
        pushToast('error', 'Erreur réseau lors de la sauvegarde de la tournée');
      } finally {
        setIsSavingTour(false);
      }
    },
    [activeProfile.id, pushToast, transportMode]
  );

  const handleDeleteTour = useCallback(
    async (tourId: string) => {
      const previous = tours;
      setTours((prev) => prev.filter((t) => t.id !== tourId));
      if (selectedTourId === tourId) {
        setSelectedTourId(null);
      }

      try {
        const res = await fetch(`/api/tours/${tourId}`, { method: 'DELETE' });
        if (!res.ok) {
          const msg = await extractApiError(res, 'Suppression refusée.');
          throw new Error(msg);
        }
        pushToast('info', 'Tournée supprimée');
      } catch (err: unknown) {
        setTours(previous);
        pushToast(
          'error',
          'Impossible de supprimer la tournée',
          err instanceof Error ? err.message : undefined
        );
      }
    },
    [pushToast, selectedTourId, tours]
  );

  // Atomic Tour Debrief
  const handleSubmitDebrief = useCallback(
    async (tourId: string, payload: UpdateTourPayload) => {
      setIsSubmittingDebrief(true);
      try {
        const res = await fetch(`/api/tours/${tourId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            profileId: payload.profileId ?? activeProfile.id,
          }),
        });
        if (!res.ok) {
          const msg = await extractApiError(
            res,
            'Échec de la sauvegarde du débriefing.'
          );
          pushToast('error', 'Débriefing échoué', msg);
          return;
        }

        const data = (await res.json()) as {
          tour: SavedTour;
          prospects?: Prospect[];
        };

        setTours((prev) =>
          prev.map((t) => (t.id === tourId ? data.tour : t))
        );

        if (data.prospects && Array.isArray(data.prospects)) {
          if (data.prospects.length >= prospects.length) {
            setProspects(data.prospects);
          } else {
            const updatedMap = new Map(data.prospects.map((p) => [p.id, p]));
            setProspects((prev) =>
              prev.map((p) => updatedMap.get(p.id) ?? p)
            );
          }
        } else if (payload.prospectUpdates) {
          const patchMap = new Map(
            payload.prospectUpdates.map((u) => [u.id, u])
          );
          setProspects((prev) =>
            prev.map((p) => {
              const u = patchMap.get(p.id);
              return u ? { ...p, ...u } : p;
            })
          );
        }

        setDebriefTourId(null);
        pushToast(
          'success',
          payload.status === 'completed'
            ? 'Tournée clôturée et débriefée !'
            : 'Débriefing partiel enregistré',
          'Les statuts et notes de tous les lieux ont été mis à jour sur la carte.'
        );
      } catch {
        pushToast('error', 'Erreur réseau lors du débriefing');
      } finally {
        setIsSubmittingDebrief(false);
      }
    },
    [activeProfile.id, prospects.length, pushToast]
  );

  // Settings Save
  const handleSaveSettings = useCallback(
    async (payload: UpdateSettingsPayload) => {
      setIsSavingSettings(true);
      try {
        const res = await fetch('/api/settings', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const msg = await extractApiError(
            res,
            'Impossible de géocoder ou sauvegarder ces paramètres.'
          );
          throw new Error(msg);
        }
        const data = (await res.json()) as SettingsResponse;
        const hydrated = applySettingsSnapshot(data.settings);
        setEnvStatus(data.envStatus);
        setMapCenter({
          lat: hydrated.homeLat,
          lng: hydrated.homeLng,
        });
        setRecenterHomeSeq((s) => s + 1);

        if (builderBuildingKeys.length > 0) {
          const activeSpeed = hydrated.speedsKmH[hydrated.transportMode];
          void runRouteCalculation(
            builderBuildingKeys,
            false,
            hydrated.transportMode,
            activeSpeed,
            true,
            {
              speedsOverride: hydrated.speedsKmH,
              useOrsCarDurationOverride: hydrated.useOrsCarDuration,
            }
          );
        }

        pushToast(
          'success',
          'Paramètres enregistrés',
          `Domicile centré sur ${shortenAddress(hydrated.homeAddress, 45)}`
        );
      } finally {
        setIsSavingSettings(false);
      }
    },
    [applySettingsSnapshot, builderBuildingKeys, pushToast, runRouteCalculation]
  );

  // Determine what polyline & numbered markers are currently shown on ProspectMap
  const selectedSavedTour = useMemo(
    () => tours.find((t) => t.id === selectedTourId) ?? null,
    [tours, selectedTourId]
  );

  const debriefTour = useMemo(
    () => tours.find((t) => t.id === debriefTourId) ?? null,
    [tours, debriefTourId]
  );

  const printMemoTour = useMemo(
    () => tours.find((t) => t.id === printMemoTourId) ?? null,
    [tours, printMemoTourId]
  );

  const isInspectingSavedTour =
    activeTab === 'tours' && selectedSavedTour !== null;

  const numberedBuildingKeys = isInspectingSavedTour
    ? selectedSavedTour.buildingKeys
    : builderBuildingKeys;

  const displayedGeometry: [number, number][] = isInspectingSavedTour
    ? selectedSavedTour.geometry
    : (routeMetrics?.geometry ?? []);

  // Map markers strictly reflect the active panel
  const mapBuildings = useMemo<BuildingGroup[]>(() => {
    if (activeTab === 'explorer') {
      return filteredBuildings;
    }

    if (activeTab === 'tours' && selectedSavedTour) {
      const tourStops: BuildingGroup[] = [];
      const seen = new Set<string>();
      for (const key of selectedSavedTour.buildingKeys) {
        if (seen.has(key)) continue;
        const b = buildingsMap.get(key);
        if (b) {
          seen.add(key);
          tourStops.push(b);
        }
      }
      return tourStops;
    }

    if (activeTab === 'builder') {
      if (builderBuildingKeys.length === 0) {
        return filteredBuildings;
      }
      const merged = [...filteredBuildings];
      const seen = new Set(merged.map((b) => b.buildingKey));
      for (const key of builderBuildingKeys) {
        if (seen.has(key)) continue;
        const b = buildingsMap.get(key);
        if (b) {
          seen.add(key);
          merged.push(b);
        }
      }
      return merged;
    }

    return filteredBuildings;
  }, [
    activeTab,
    filteredBuildings,
    selectedSavedTour,
    builderBuildingKeys,
    buildingsMap,
  ]);

  const handleSelectSavedTour = useCallback((tourId: string) => {
    setSelectedTourId(tourId);
    setFitBoundsSeq((s) => s + 1);
  }, []);

  const handleFocusBuildingOnMap = useCallback((building: BuildingGroup) => {
    setPanTarget({
      lat: building.lat,
      lng: building.lng,
      seq: Date.now(),
    });
  }, []);

  return (
    <>
      {/* Main PC Split-Screen Cockpit (hidden when printing A4 memo) */}
      <div className="no-print h-screen w-screen overflow-hidden flex flex-col bg-zinc-950 text-zinc-100">
        {/* Compact Topbar (h-12) */}
        <header className="h-12 px-3 border-b border-zinc-800 bg-zinc-950 flex items-center justify-between gap-2 shrink-0 z-20">
          {/* Brand + Active Sector + Target Profile Selector + Transport Mode Switcher */}
          <div className="flex items-center gap-2 min-w-0">
            {/* Brand Logo */}
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                <Orbit className="w-4 h-4" />
              </div>
              <span className="text-sm font-extrabold tracking-tight text-white">
                Our0<span className="text-emerald-400">b0r0s</span>
              </span>
            </div>

            {/* Home Address & Radius Badge */}
            <button
              type="button"
              onClick={() => setSettingsModalOpen(true)}
              className="hidden lg:inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-[11px] bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 truncate max-w-[215px] transition-colors cursor-pointer"
              title={`Secteur actif : ${settings.homeAddress} (rayon ${settings.radiusKm} km)`}
            >
              <MapPin className="w-3 h-3 text-emerald-400 shrink-0" />
              <span className="truncate">
                {shortenAddress(settings.homeAddress, 22)}
              </span>
              <span className="text-emerald-400 font-bold shrink-0">
                • {settings.radiusKm} km
              </span>
            </button>

            {/* Target Profile Selector Button */}
            <button
              type="button"
              onClick={() => setProfileModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-zinc-900 hover:bg-zinc-800 border border-emerald-500/35 hover:border-emerald-500/60 text-zinc-100 max-w-[235px] transition-colors cursor-pointer shrink-0"
              title={`Profil cible actif : ${activeProfile.name} — Cliquer pour changer ou créer une cible`}
            >
              <span className="text-emerald-400 shrink-0">
                <ProfileIcon
                  iconName={activeProfile.icon}
                  className="w-3.5 h-3.5"
                />
              </span>
              <span className="text-zinc-400 hidden sm:inline shrink-0">
                Cible :
              </span>
              <span className="truncate text-emerald-200">
                {activeProfile.name}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            </button>

            {/* 3-Mode Transport Segmented Selector */}
            <div
              className="hidden md:inline-flex items-center rounded-lg bg-zinc-900 p-0.5 border border-zinc-800 shrink-0"
              role="group"
              aria-label="Mode de transport"
            >
              {HEADER_TRANSPORT_OPTIONS.map(({ mode, label, Icon }) => {
                const active = transportMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => handleTransportModeChange(mode)}
                    title={`Mode ${label} (${
                      speedsKmH[mode] ?? TRANSPORT_MODE_META[mode].defaultSpeed
                    } km/h)`}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span className="hidden xl:inline">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Real-Time Synthetic KPI Strip */}
          <div className="hidden 2xl:flex items-center gap-2.5 text-xs bg-zinc-900/75 border border-zinc-800/90 rounded-lg px-2.5 py-1 shrink-0">
            <div className="flex items-center gap-1">
              <span className="text-zinc-400">Lieux</span>
              <strong className="text-zinc-100 font-bold">
                {kpiCounters.totalProspects}
              </strong>
            </div>

            <span className="h-3.5 w-px bg-zinc-800" />

            <div className="flex items-center gap-2">
              <span
                className="inline-flex items-center gap-1 font-semibold text-emerald-300"
                title={`Priorité 1 — ${activeProfile.priorityLabels.p1}`}
              >
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                P1 {kpiCounters.p1}
              </span>
              <span
                className="inline-flex items-center gap-1 font-semibold text-amber-300"
                title={`Priorité 2 — ${activeProfile.priorityLabels.p2}`}
              >
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                P2 {kpiCounters.p2}
              </span>
              <span
                className="inline-flex items-center gap-1 font-semibold text-blue-300"
                title={`Priorité 3 — ${activeProfile.priorityLabels.p3}`}
              >
                <span className="w-2 h-2 rounded-full bg-blue-500" />
                P3 {kpiCounters.p3}
              </span>
            </div>

            <span className="h-3.5 w-px bg-zinc-800" />

            <div
              className="flex items-center gap-1"
              title={`${kpiCounters.visitedCount} visités (Flyer ou Échange) sur ${kpiCounters.actionableTotal} lieux pertinents`}
            >
              <span className="text-zinc-400">Visités</span>
              <strong className="text-emerald-400 font-bold">
                {kpiCounters.visitedPct}%
              </strong>
              <span className="text-[11px] text-zinc-500">
                ({kpiCounters.visitedCount}/{kpiCounters.actionableTotal})
              </span>
            </div>

            <span className="h-3.5 w-px bg-zinc-800" />

            <div className="flex items-center gap-1">
              <span className="text-zinc-400">Tournées</span>
              <strong className="text-zinc-100 font-bold">
                {kpiCounters.completedTours}
              </strong>
            </div>
          </div>

          {/* Quick Action Buttons */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                setAddModalState({
                  open: true,
                  lat: mapCenter.lat,
                  lng: mapCenter.lng,
                  fromMapClick: false,
                })
              }
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-zinc-900 hover:bg-zinc-800 text-zinc-100 border border-zinc-700 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Ajouter un lieu</span>
            </button>

            <button
              type="button"
              disabled={isSeeding}
              onClick={() => void handleTriggerSeed()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white shadow-sm shadow-emerald-950 transition-colors cursor-pointer"
              title={`Collecter et fusionner automatiquement les lieux SIRENE + OpenStreetMap pour « ${activeProfile.name} » (${settings.radiusKm} km)`}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isSeeding ? 'animate-spin' : ''}`}
              />
              {isSeeding
                ? 'Collecte…'
                : `Actualiser ${settings.radiusKm} km`}
            </button>

            <button
              type="button"
              onClick={() => setSettingsModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-zinc-100 border border-zinc-800 transition-colors cursor-pointer"
              title="Paramètres & Export Sauvegarde JSON"
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Paramètres</span>
            </button>
          </div>
        </header>

        {/* Floating Toast Stack */}
        {toasts.length > 0 && (
          <div className="fixed top-14 left-1/2 -translate-x-1/2 z-[950] flex flex-col gap-2 w-full max-w-md px-4 pointer-events-none">
            {toasts.map((t) => {
              const palette =
                t.kind === 'success'
                  ? 'bg-zinc-950/95 border-emerald-500/60 text-emerald-200'
                  : t.kind === 'error'
                    ? 'bg-zinc-950/95 border-red-500/60 text-red-200'
                    : t.kind === 'warning'
                      ? 'bg-zinc-950/95 border-amber-500/60 text-amber-200'
                      : 'bg-zinc-950/95 border-zinc-700 text-zinc-100';

              const IconComp =
                t.kind === 'success'
                  ? CheckCircle2
                  : t.kind === 'error' || t.kind === 'warning'
                    ? AlertCircle
                    : Info;

              return (
                <div
                  key={t.id}
                  className={`pointer-events-auto rounded-xl border px-3.5 py-2.5 shadow-2xl backdrop-blur-md flex items-start justify-between gap-2.5 ${palette}`}
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <IconComp className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold leading-snug">
                        {t.title}
                      </div>
                      {t.detail && (
                        <div className="text-[11px] text-zinc-300 mt-0.5 leading-snug">
                          {t.detail}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => dismissToast(t.id)}
                    className="p-0.5 rounded text-zinc-400 hover:text-zinc-100 shrink-0 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Main Split-Screen Workspace: 70% Map + 30% Side Panel */}
        <div className="flex-1 flex overflow-hidden min-h-0">
          {/* Left 70% Interactive Leaflet Map */}
          <ProspectMap
            settings={settings}
            activeProfile={activeProfile}
            buildings={mapBuildings}
            allBuildingsMap={buildingsMap}
            totalProspectsCount={prospects.length}
            initialLoading={initialLoading}
            isSeeding={isSeeding}
            selectedBuildingKey={selectedBuildingKey}
            activeTab={activeTab}
            numberedBuildingKeys={numberedBuildingKeys}
            builderBuildingKeys={builderBuildingKeys}
            displayedGeometry={displayedGeometry}
            fitBoundsSeq={fitBoundsSeq}
            recenterHomeSeq={recenterHomeSeq}
            panTarget={panTarget}
            onSelectBuilding={setSelectedBuildingKey}
            onToggleBuildingInTour={handleToggleBuildingInTour}
            onOpenBuildingInExplorer={(buildingKey) => {
              setSelectedBuildingKey(buildingKey);
              setActiveTab('explorer');
            }}
            onMapRightClick={(lat, lng) =>
              setAddModalState({
                open: true,
                lat,
                lng,
                fromMapClick: true,
              })
            }
            onMapCenterChange={(lat, lng) => setMapCenter({ lat, lng })}
            onTriggerSeed={() => void handleTriggerSeed()}
          />

          {/* Right 30% Side Panel (min 400px, max 480px) */}
          <aside className="w-[30%] min-w-[400px] max-w-[480px] h-full border-l border-zinc-800 bg-zinc-950 flex flex-col overflow-hidden shrink-0">
            {/* 3-Tab Switcher */}
            <nav className="grid grid-cols-3 border-b border-zinc-800 bg-zinc-950 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('explorer')}
                className={`flex items-center justify-center gap-1.5 py-2.5 px-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'explorer'
                    ? 'border-emerald-500 text-emerald-300 bg-emerald-950/20'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/50'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Explorer</span>
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-zinc-800 text-zinc-300">
                  {filteredBuildings.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('builder')}
                className={`flex items-center justify-center gap-1.5 py-2.5 px-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'builder'
                    ? 'border-emerald-500 text-emerald-300 bg-emerald-950/20'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/50'
                }`}
              >
                <Route className="w-3.5 h-3.5" />
                <span>Ma tournée</span>
                {builderBuildingKeys.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-emerald-500 text-zinc-950">
                    {builderBuildingKeys.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('tours');
                  if (!selectedTourId && tours.length > 0) {
                    setSelectedTourId(tours[0].id);
                    setFitBoundsSeq((s) => s + 1);
                  } else if (selectedTourId) {
                    setFitBoundsSeq((s) => s + 1);
                  }
                }}
                className={`flex items-center justify-center gap-1.5 py-2.5 px-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'tours'
                    ? 'border-emerald-500 text-emerald-300 bg-emerald-950/20'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/50'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>Tournées</span>
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-zinc-800 text-zinc-300">
                  {tours.length}
                </span>
              </button>
            </nav>

            {/* Active Tab Body */}
            <div className="flex-1 min-h-0 overflow-hidden">
              {activeTab === 'explorer' && (
                <ExplorerTab
                  settings={settings}
                  activeProfile={activeProfile}
                  filteredBuildings={filteredBuildings}
                  totalBuildingsCount={buildings.length}
                  allBuildingsMap={buildingsMap}
                  selectedBuildingKey={selectedBuildingKey}
                  builderBuildingKeys={builderBuildingKeys}
                  searchQuery={searchQuery}
                  selectedPriorities={selectedPriorities}
                  statusFilter={statusFilter}
                  sortMode={sortMode}
                  hideDone={hideDone}
                  isSeeding={isSeeding}
                  onTriggerSeed={() => void handleTriggerSeed()}
                  onOpenProfileModal={() => setProfileModalOpen(true)}
                  onSearchQueryChange={setSearchQuery}
                  onTogglePriorityFilter={handleTogglePriorityFilter}
                  onStatusFilterChange={setStatusFilter}
                  onSortModeChange={setSortMode}
                  onToggleHideDone={setHideDone}
                  onResetFilters={handleResetFilters}
                  onSelectBuilding={setSelectedBuildingKey}
                  onFocusBuildingOnMap={handleFocusBuildingOnMap}
                  onToggleBuildingInTour={handleToggleBuildingInTour}
                  onUpdateProspect={handleUpdateProspect}
                  onDeleteProspect={handleDeleteProspect}
                />
              )}

              {activeTab === 'builder' && (
                <TourBuilderTab
                  settings={settings}
                  activeProfile={activeProfile}
                  buildingsMap={buildingsMap}
                  builderBuildingKeys={builderBuildingKeys}
                  routeMetrics={routeMetrics}
                  transportMode={transportMode}
                  speedsKmH={speedsKmH}
                  useOrsCarDuration={settings.useOrsCarDuration}
                  isOptimized={isOptimized}
                  lastOptimizationMessage={lastOptimizationMessage}
                  isOptimizing={isOptimizing}
                  isSavingTour={isSavingTour}
                  onTransportModeChange={handleTransportModeChange}
                  onSpeedChange={handleSpeedChange}
                  onToggleUseOrsCarDuration={handleToggleUseOrsCarDuration}
                  onAutoFillLoop={handleAutoFillLoop}
                  onMoveStop={handleMoveStop}
                  onRemoveStop={handleRemoveStop}
                  onClearBuilder={handleClearBuilder}
                  onOptimizeOrder={() => void handleOptimizeOrder()}
                  onSaveTour={handleSaveTour}
                  onSelectAndFocusBuilding={(b) => {
                    setSelectedBuildingKey(b.buildingKey);
                    handleFocusBuildingOnMap(b);
                  }}
                />
              )}

              {activeTab === 'tours' && (
                <SavedToursTab
                  settings={settings}
                  activeProfile={activeProfile}
                  profiles={profiles}
                  tours={tours}
                  buildingsMap={buildingsMap}
                  selectedTourId={selectedTourId}
                  onSelectTour={handleSelectSavedTour}
                  onOpenDebrief={(tour) => setDebriefTourId(tour.id)}
                  onOpenPrintMemo={(tour) => setPrintMemoTourId(tour.id)}
                  onCopyMemoSuccess={(tourName) =>
                    pushToast(
                      'success',
                      'Mémo de tournée copié !',
                      `Le récapitulatif complet de « ${tourName} » est dans votre presse-papiers.`
                    )
                  }
                  onCopyMemoError={() =>
                    pushToast(
                      'error',
                      'Impossible de copier dans le presse-papiers'
                    )
                  }
                  onDeleteTour={handleDeleteTour}
                />
              )}
            </div>
          </aside>
        </div>
      </div>

      {/* Dedicated Modals */}
      <TargetProfileModal
        isOpen={profileModalOpen}
        profiles={profiles}
        activeProfile={activeProfile}
        currentRadiusKm={settings.radiusKm}
        isSwitching={isSwitchingProfile}
        isCreating={isCreatingProfile}
        deletingProfileId={deletingProfileId}
        onClose={() => setProfileModalOpen(false)}
        onSelectProfile={handleSelectProfile}
        onCreateCustomProfile={handleCreateCustomProfile}
        onDeleteCustomProfile={handleDeleteCustomProfile}
      />

      <DebriefModal
        tour={debriefTour}
        buildingsMap={buildingsMap}
        isSubmitting={isSubmittingDebrief}
        onClose={() => setDebriefTourId(null)}
        onSubmitDebrief={handleSubmitDebrief}
      />

      <SettingsModal
        isOpen={settingsModalOpen}
        settings={settings}
        envStatus={envStatus}
        prospects={prospects}
        tours={tours}
        isSaving={isSavingSettings}
        onClose={() => setSettingsModalOpen(false)}
        onSaveSettings={handleSaveSettings}
        onExportSuccess={(filename) =>
          pushToast(
            'success',
            'Sauvegarde exportée',
            `Fichier ${filename} téléchargé.`
          )
        }
      />

      <AddProspectModal
        isOpen={addModalState.open}
        activeProfile={activeProfile}
        initialLat={addModalState.lat}
        initialLng={addModalState.lng}
        openedFromMapClick={addModalState.fromMapClick}
        isSubmitting={isCreatingProspect}
        onClose={() =>
          setAddModalState((prev) => ({ ...prev, open: false }))
        }
        onCreateProspect={handleCreateProspect}
      />

      {/* Printable Tour Memo Modal (outside .no-print so @media print renders ONLY this clean A4 sheet!) */}
      <MemoPrintModal
        tour={printMemoTour}
        settings={settings}
        activeProfile={activeProfile}
        profiles={profiles}
        buildingsMap={buildingsMap}
        onClose={() => setPrintMemoTourId(null)}
        onCopySuccess={() =>
          pushToast(
            'success',
            'Mémo de tournée copié dans le presse-papiers !'
          )
        }
      />
    </>
  );
}
