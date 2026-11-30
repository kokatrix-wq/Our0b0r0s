'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bike,
  BookmarkCheck,
  Car,
  CheckCircle2,
  ExternalLink,
  Footprints,
  Home,
  Info,
  Loader2,
  Map as MapIcon,
  Mountain,
  Route,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  BuildingGroup,
  CreateTourPayload,
  OptimizeRouteResult,
  TargetProfile,
  TransportMode,
  TransportSpeeds,
} from '@/types';
import {
  buildGoogleMapsLinks,
  formatDuration,
  formatKm,
  PRIORITY_META,
  shortenAddress,
  TRANSPORT_MODE_META,
} from './ui-helpers';

export interface OptimizationFeedbackMessage {
  kind: 'improved' | 'already_optimal';
  text: string;
}

export interface TourBuilderTabProps {
  settings: AppSettings;
  activeProfile: TargetProfile;
  buildingsMap: Map<string, BuildingGroup>;
  builderBuildingKeys: string[];
  routeMetrics: OptimizeRouteResult | null;
  transportMode: TransportMode;
  speedsKmH: TransportSpeeds;
  useOrsCarDuration: boolean;
  isOptimized: boolean;
  lastOptimizationMessage: OptimizationFeedbackMessage | null;
  isOptimizing: boolean;
  isSavingTour: boolean;
  onTransportModeChange: (mode: TransportMode) => void;
  onSpeedChange: (mode: TransportMode, nextSpeed: number) => void;
  onToggleUseOrsCarDuration: (next: boolean) => void;
  onAutoFillLoop: () => void;
  onMoveStop: (index: number, direction: -1 | 1) => void;
  onRemoveStop: (buildingKey: string) => void;
  onClearBuilder: () => void;
  onOptimizeOrder: () => void;
  onSaveTour: (payload: CreateTourPayload) => Promise<void>;
  onSelectAndFocusBuilding: (building: BuildingGroup) => void;
}

const TRANSPORT_OPTIONS: {
  mode: TransportMode;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { mode: 'foot-walking', label: 'Marche', Icon: Footprints },
  { mode: 'cycling-regular', label: 'Vélo', Icon: Bike },
  { mode: 'driving-car', label: 'Voiture', Icon: Car },
];

export default function TourBuilderTab({
  settings,
  activeProfile,
  buildingsMap,
  builderBuildingKeys,
  routeMetrics,
  transportMode,
  speedsKmH,
  useOrsCarDuration,
  isOptimized,
  lastOptimizationMessage,
  isOptimizing,
  isSavingTour,
  onTransportModeChange,
  onSpeedChange,
  onToggleUseOrsCarDuration,
  onAutoFillLoop,
  onMoveStop,
  onRemoveStop,
  onClearBuilder,
  onOptimizeOrder,
  onSaveTour,
  onSelectAndFocusBuilding,
}: TourBuilderTabProps) {
  const [tourName, setTourName] = useState<string>('');
  const [nameEditedManually, setNameEditedManually] = useState<boolean>(false);

  const modeMeta =
    TRANSPORT_MODE_META[transportMode] ?? TRANSPORT_MODE_META['foot-walking'];
  const currentSpeed = speedsKmH[transportMode] ?? modeMeta.defaultSpeed;

  const stopsCount = builderBuildingKeys.length;
  const distanceKm = stopsCount > 0 ? (routeMetrics?.distanceKm ?? 0) : 0;

  // Instant 60fps travel duration recalculation (unless in Car + ORS real traffic duration)
  const isUsingRealOrsCarDuration =
    transportMode === 'driving-car' &&
    useOrsCarDuration &&
    routeMetrics?.routingMode === 'ors' &&
    routeMetrics?.transportMode === 'driving-car';

  const liveTravelDurationMin = useMemo(() => {
    if (stopsCount === 0) return 0;
    if (isUsingRealOrsCarDuration && routeMetrics) {
      return Math.round(
        routeMetrics.travelDurationMin ?? routeMetrics.walkingDurationMin ?? 0
      );
    }
    if (distanceKm <= 0 || currentSpeed <= 0) return 0;
    return Math.round((distanceKm / currentSpeed) * 60);
  }, [
    stopsCount,
    isUsingRealOrsCarDuration,
    routeMetrics,
    distanceKm,
    currentSpeed,
  ]);

  const liveStopDurationMin = useMemo(() => {
    return stopsCount * settings.stopDurationMin;
  }, [stopsCount, settings.stopDurationMin]);

  const liveTotalDurationMin = liveTravelDurationMin + liveStopDurationMin;

  const googleMapsLinks = useMemo(
    () =>
      buildGoogleMapsLinks(
        builderBuildingKeys,
        buildingsMap,
        settings,
        transportMode
      ),
    [builderBuildingKeys, buildingsMap, settings, transportMode]
  );

  const defaultSuggestedName = useMemo(() => {
    if (stopsCount === 0) return '';
    const kmStr = distanceKm.toFixed(1).replace('.', ',');
    return `Tournée ${modeMeta.label} ${kmStr} km — ${stopsCount} arrêt${
      stopsCount > 1 ? 's' : ''
    }`;
  }, [stopsCount, distanceKm, modeMeta.label]);

  // Keep smart pre-filled tour name synced unless user customized it
  useEffect(() => {
    if (stopsCount === 0) {
      setTourName('');
      setNameEditedManually(false);
      return;
    }
    if (!nameEditedManually) {
      setTourName(defaultSuggestedName);
    }
  }, [defaultSuggestedName, nameEditedManually, stopsCount]);

  const handleSpeedInput = (raw: string) => {
    const parsed = parseFloat(raw.replace(',', '.'));
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.min(
      modeMeta.maxSpeed,
      Math.max(modeMeta.minSpeed, Math.round(parsed * 10) / 10)
    );
    onSpeedChange(transportMode, clamped);
  };

  const handleSaveClick = async (e: React.FormEvent) => {
    e.preventDefault();
    if (stopsCount === 0) return;

    const finalName = tourName.trim() || defaultSuggestedName;
    const fallbackGeometry: [number, number][] = [
      [settings.homeLat, settings.homeLng],
      ...builderBuildingKeys
        .map((k) => buildingsMap.get(k))
        .filter((b): b is BuildingGroup => Boolean(b))
        .map((b): [number, number] => [b.lat, b.lng]),
      [settings.homeLat, settings.homeLng],
    ];

    const payload: CreateTourPayload = {
      name: finalName,
      profileId: activeProfile.id,
      transportMode,
      buildingKeys: builderBuildingKeys,
      distanceKm,
      travelDurationMin: liveTravelDurationMin,
      walkingDurationMin: liveTravelDurationMin,
      stopDurationMin: liveStopDurationMin,
      totalDurationMin: liveTotalDurationMin,
      elevationGainM: routeMetrics?.elevationGainM ?? 0,
      elevationLossM: routeMetrics?.elevationLossM ?? 0,
      paceKmH: currentSpeed,
      routingMode: routeMetrics?.routingMode ?? 'fallback',
      geometry:
        routeMetrics?.geometry && routeMetrics.geometry.length >= 2
          ? routeMetrics.geometry
          : fallbackGeometry,
    };

    await onSaveTour(payload);
    setNameEditedManually(false);
  };

  const ActiveModeIcon =
    transportMode === 'cycling-regular'
      ? Bike
      : transportMode === 'driving-car'
        ? Car
        : Footprints;

  const speedEndpoints =
    transportMode === 'foot-walking'
      ? ['3,0 km/h (Flânerie)', '5,5 km/h (Actif)', '9,0 km/h (Sportif)']
      : transportMode === 'cycling-regular'
        ? ['10 km/h (Urbain)', '18 km/h (Standard)', '35 km/h (Rapide)']
        : ['15 km/h (Centre-ville)', '35 km/h (Mixte)', '90 km/h (Périurbain)'];

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Pinned Multimodal KPI & Optimization Card */}
      <div className="p-3 border-b border-zinc-800 bg-gradient-to-b from-zinc-900/95 to-zinc-950 space-y-2.5 shrink-0">
        {/* Header Row: Title + Optimization Status Badge */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400 uppercase tracking-wider">
            <ActiveModeIcon className="w-3.5 h-3.5" />
            <span>Ma tournée • {modeMeta.label}</span>
          </div>

          <div className="flex items-center gap-1.5">
            {isOptimizing && (
              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300 font-medium">
                <Loader2 className="w-3 h-3 animate-spin" />
                Calcul…
              </span>
            )}
            {stopsCount >= 2 && !isOptimizing && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                  isOptimized
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/45'
                    : 'bg-amber-500/15 text-amber-300 border-amber-500/45'
                }`}
              >
                {isOptimized ? (
                  <>
                    <CheckCircle2 className="w-2.5 h-2.5" />
                    Trajet optimisé
                  </>
                ) : (
                  <>Ordre non optimisé</>
                )}
              </span>
            )}
          </div>
        </div>

        {/* 3-Mode Transport Segmented Selector */}
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-zinc-950 p-1 border border-zinc-800">
          {TRANSPORT_OPTIONS.map(({ mode, label, Icon }) => {
            const active = transportMode === mode;
            return (
              <button
                key={mode}
                type="button"
                disabled={isOptimizing}
                onClick={() => onTransportModeChange(mode)}
                className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-[11px] font-semibold transition-all cursor-pointer disabled:opacity-60 ${
                  active
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            );
          })}
        </div>

        {/* Main KPI Grid */}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-lg bg-zinc-950/90 border border-zinc-800 p-2">
            <div className="text-[10px] text-zinc-400">Distance A/R</div>
            <div className="text-sm font-extrabold text-zinc-100 mt-0.5">
              {formatKm(distanceKm)}
            </div>
          </div>

          <div className="rounded-lg bg-zinc-950/90 border border-zinc-800 p-2">
            <div className="text-[10px] text-zinc-400 truncate">
              {modeMeta.travelLabel}
            </div>
            <div className="text-xs font-bold text-zinc-200 mt-0.5">
              {liveTravelDurationMin}m{' '}
              <span className="text-zinc-500 font-normal">+</span>{' '}
              {liveStopDurationMin}m
            </div>
            <div className="text-[10px] text-zinc-500">
              ({stopsCount} × {settings.stopDurationMin} min)
            </div>
          </div>

          <div className="rounded-lg bg-emerald-950/35 border border-emerald-500/40 p-2">
            <div className="text-[10px] text-emerald-300/90 font-medium">
              Durée totale A/R
            </div>
            <div className="text-sm font-extrabold text-emerald-300 mt-0.5">
              {formatDuration(liveTotalDurationMin)}
            </div>
          </div>
        </div>

        {/* Mode-specific ORS / Elevation / Fallback Banner */}
        {stopsCount > 0 && routeMetrics && (
          <div>
            {transportMode === 'driving-car' ? (
              routeMetrics.routingMode === 'ors' ? (
                <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-200">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Car className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    Itinéraire routier ORS (durée réelle trafic/axes)
                  </span>
                </div>
              ) : (
                <div
                  className="flex items-start gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-200 leading-snug"
                  title={routeMetrics.fallbackReason || undefined}
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                  <span className="break-words">
                    {routeMetrics.fallbackReason
                      ? `Estimation routière locale : ${routeMetrics.fallbackReason}`
                      : 'Estimation routière locale (vitesse moyenne auto)'}
                  </span>
                </div>
              )
            ) : routeMetrics.routingMode === 'ors' ? (
              <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-200">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Mountain className="w-3.5 h-3.5 text-emerald-400" />
                  Dénivelé {modeMeta.label.toLowerCase()} (ORS)
                </span>
                <span className="font-bold">
                  D+ {Math.round(routeMetrics.elevationGainM)} m / D-{' '}
                  {Math.round(routeMetrics.elevationLossM)} m
                </span>
              </div>
            ) : (
              <div
                className="flex items-start gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-200 leading-snug"
                title={routeMetrics.fallbackReason || undefined}
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span className="break-words">
                  {routeMetrics.fallbackReason ? (
                    <>Mode secours local : {routeMetrics.fallbackReason}</>
                  ) : (
                    <>
                      Mode secours local (ajoutez{' '}
                      <code className="font-mono text-[10px] bg-amber-950/60 px-1 rounded">
                        ORS_API_KEY
                      </code>{' '}
                      pour tracé rues &amp; D+/D-)
                    </>
                  )}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Speed / Pace Control adapted to Transport Mode */}
        <div className="rounded-lg bg-zinc-950/70 border border-zinc-800/90 px-2.5 py-2 space-y-1.5">
          {transportMode === 'driving-car' && (
            <label className="flex items-center justify-between gap-2 pb-1 border-b border-zinc-800/70 text-[11px] text-zinc-300 cursor-pointer select-none">
              <span>Utiliser la durée routière ORS réelle</span>
              <input
                type="checkbox"
                checked={useOrsCarDuration}
                onChange={(e) => onToggleUseOrsCarDuration(e.target.checked)}
                className="rounded border-zinc-700 bg-zinc-900 text-emerald-500 focus:ring-emerald-500/40 cursor-pointer"
              />
            </label>
          )}

          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="transport-speed-slider"
              className="text-[11px] font-medium text-zinc-300"
            >
              {modeMeta.speedLabel}
              {transportMode === 'driving-car' && useOrsCarDuration && (
                <span className="text-[10px] text-zinc-500 ml-1">
                  (secours)
                </span>
              )}
            </label>
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={modeMeta.minSpeed}
                max={modeMeta.maxSpeed}
                step={modeMeta.step}
                value={currentSpeed}
                onChange={(e) => handleSpeedInput(e.target.value)}
                className="w-14 rounded bg-zinc-900 border border-zinc-700 focus:border-emerald-500 focus:outline-none px-1.5 py-0.5 text-right text-xs font-bold text-emerald-300"
              />
              <span className="text-[11px] text-zinc-400 font-medium">km/h</span>
            </div>
          </div>
          <input
            id="transport-speed-slider"
            type="range"
            min={modeMeta.minSpeed}
            max={modeMeta.maxSpeed}
            step={modeMeta.step}
            value={Math.min(
              modeMeta.maxSpeed,
              Math.max(modeMeta.minSpeed, currentSpeed)
            )}
            onChange={(e) => handleSpeedInput(e.target.value)}
            className="w-full h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
          />
          <div className="flex justify-between text-[9px] text-zinc-500">
            <span>{speedEndpoints[0]}</span>
            <span>{speedEndpoints[1]}</span>
            <span>{speedEndpoints[2]}</span>
          </div>
        </div>

        {/* Action Row: Auto-fill Loop + Dedicated "Optimiser tournée" Button */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={isOptimizing}
            onClick={onAutoFillLoop}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold bg-zinc-900 hover:bg-zinc-800 text-emerald-300 border border-emerald-500/40 transition-colors cursor-pointer disabled:opacity-50"
            title="Sélectionner automatiquement un cluster cohérent de bâtiments proches (toutes priorités P1, P2, P3 — à visiter / absents)"
          >
            <Wand2 className="w-3.5 h-3.5" />
            Auto-remplir une boucle
          </button>

          <button
            type="button"
            disabled={stopsCount < 2 || isOptimizing}
            onClick={onOptimizeOrder}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors ${
              stopsCount >= 2 && !isOptimizing
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm shadow-emerald-950 cursor-pointer'
                : 'bg-zinc-800/80 text-zinc-500 border border-zinc-800 cursor-not-allowed'
            }`}
            title={
              stopsCount < 2
                ? "Ajoutez au moins 2 arrêts dans votre tournée pour optimiser l'itinéraire"
                : `Réordonner automatiquement les arrêts pour optimiser l'itinéraire (${modeMeta.label})`
            }
          >
            <Sparkles className="w-3.5 h-3.5" />
            Optimiser tournée
          </button>
        </div>

        {/* Concrete Optimization Feedback Banner */}
        {lastOptimizationMessage && (
          <div
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium ${
              lastOptimizationMessage.kind === 'improved'
                ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-200'
                : 'bg-sky-500/10 border-sky-500/35 text-sky-200'
            }`}
          >
            {lastOptimizationMessage.kind === 'improved' ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            ) : (
              <Info className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            )}
            <span>{lastOptimizationMessage.text}</span>
          </div>
        )}
      </div>

      {/* Scrollable Ordered List of Stops */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {stopsCount === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-8 text-zinc-500 space-y-2">
            <div className="w-11 h-11 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-400">
              <Route className="w-5 h-5" />
            </div>
            <p className="text-xs font-semibold text-zinc-300">
              Votre tournée est vide
            </p>
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              Ajoutez des bâtiments via{' '}
              <strong className="text-zinc-300">Shift + Clic</strong> sur la
              carte, le bouton <strong className="text-zinc-300">+</strong> de
              l&apos;onglet Explorer, ou cliquez sur{' '}
              <strong className="text-emerald-400">
                Auto-remplir une boucle
              </strong>
              .
            </p>
          </div>
        ) : (
          <>
            {/* Departure Node */}
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-900/60 border border-zinc-800/80 text-[11px] text-zinc-300">
              <span className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <Home className="w-3 h-3" />
              </span>
              <span className="font-semibold text-emerald-300 shrink-0">
                Départ :
              </span>
              <span className="truncate text-zinc-400">
                {shortenAddress(settings.homeAddress, 42)}
              </span>
            </div>

            {/* Ordered Stops */}
            <div className="space-y-1.5">
              {builderBuildingKeys.map((key, idx) => {
                const building = buildingsMap.get(key);
                const stopNum = idx + 1;

                if (!building) {
                  return (
                    <div
                      key={key}
                      className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-zinc-900/50 border border-zinc-800 text-xs text-zinc-500"
                    >
                      <span>#{stopNum} — Bâtiment retiré</span>
                      <button
                        type="button"
                        onClick={() => onRemoveStop(key)}
                        className="p-1 text-zinc-400 hover:text-red-400 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                }

                const prioMeta = PRIORITY_META[building.highestPriority];

                return (
                  <div
                    key={key}
                    onClick={() => onSelectAndFocusBuilding(building)}
                    className="group flex items-start justify-between gap-2 p-2.5 rounded-lg bg-zinc-900/85 hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-700 transition-colors cursor-pointer"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <span
                        className="w-6 h-6 rounded-full text-xs font-extrabold text-white flex items-center justify-center shrink-0 mt-0.5 shadow-sm"
                        style={{ backgroundColor: prioMeta.hex }}
                      >
                        {stopNum}
                      </span>

                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-zinc-100 leading-snug break-words">
                          {building.address}
                        </div>
                        <div className="mt-1 space-y-0.5">
                          {building.prospects.map((p) => (
                            <div
                              key={p.id}
                              className="flex items-center gap-1.5 text-[11px] text-zinc-300"
                            >
                              <span
                                className={`px-1 py-0.1 rounded text-[9px] font-bold border ${
                                  PRIORITY_META[p.priority].badgeClass
                                }`}
                              >
                                {PRIORITY_META[p.priority].shortLabel}
                              </span>
                              <span className="truncate font-medium">
                                {p.name}
                              </span>
                              <span className="text-zinc-500 text-[10px] truncate">
                                ({p.category})
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Up / Down / Remove Stop Buttons */}
                    <div
                      className="flex items-center gap-0.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        disabled={idx === 0 || isOptimizing}
                        onClick={() => onMoveStop(idx, -1)}
                        className="p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 disabled:opacity-25 cursor-pointer"
                        title="Monter cet arrêt"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={
                          idx === builderBuildingKeys.length - 1 || isOptimizing
                        }
                        onClick={() => onMoveStop(idx, 1)}
                        className="p-1 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 disabled:opacity-25 cursor-pointer"
                        title="Descendre cet arrêt"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isOptimizing}
                        onClick={() => onRemoveStop(key)}
                        className="p-1 rounded text-zinc-400 hover:text-red-400 hover:bg-zinc-800 cursor-pointer"
                        title="Retirer cet arrêt"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Return Node */}
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-900/60 border border-zinc-800/80 text-[11px] text-zinc-300">
              <span className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <Home className="w-3 h-3" />
              </span>
              <span className="font-semibold text-emerald-300 shrink-0">
                Retour :
              </span>
              <span className="truncate text-zinc-400">
                {shortenAddress(settings.homeAddress, 42)}
              </span>
            </div>
          </>
        )}
      </div>

      {/* Bottom Footer: Google Maps Export + Save Tour & Clear Selection */}
      {stopsCount > 0 && (
        <form
          onSubmit={(e) => void handleSaveClick(e)}
          className="p-3 border-t border-zinc-800 bg-zinc-950/95 space-y-2 shrink-0"
        >
          {/* Direct Google Maps Export */}
          {googleMapsLinks.length > 0 && (
            <div>
              {googleMapsLinks.length === 1 ? (
                <a
                  href={googleMapsLinks[0].url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/35 transition-colors"
                >
                  <MapIcon className="w-3.5 h-3.5" />
                  Ouvrir dans Google Maps ({modeMeta.googleLabelSuffix})
                  <ExternalLink className="w-3 h-3" />
                </a>
              ) : (
                <div className="rounded-lg bg-zinc-900/70 border border-zinc-800 p-2 space-y-1">
                  <div className="text-[10px] text-sky-300 font-medium flex items-center gap-1">
                    <MapIcon className="w-3 h-3" />
                    Google Maps ({stopsCount} arrêts en {googleMapsLinks.length}{' '}
                    parties) :
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {googleMapsLinks.map((leg) => (
                      <a
                        key={leg.partIndex}
                        href={leg.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 min-w-[125px] inline-flex items-center justify-center gap-1 px-2 py-1 rounded text-[10px] font-semibold bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 border border-sky-500/35 transition-colors"
                      >
                        {leg.label}
                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="space-y-1">
            <label
              htmlFor="tour-name-input"
              className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400"
            >
              Nom de la tournée à mémoriser
            </label>
            <input
              id="tour-name-input"
              type="text"
              value={tourName}
              onChange={(e) => {
                setTourName(e.target.value);
                setNameEditedManually(true);
              }}
              placeholder={defaultSuggestedName}
              className="w-full rounded-lg bg-zinc-900 border border-zinc-700 focus:border-emerald-500 focus:outline-none px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={isSavingTour || isOptimizing}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white shadow-sm shadow-emerald-950 transition-colors cursor-pointer"
            >
              {isSavingTour ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Sauvegarde…
                </>
              ) : (
                <>
                  <BookmarkCheck className="w-4 h-4" />
                  Mémoriser cette tournée
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClearBuilder}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium bg-zinc-900 hover:bg-red-950/50 text-zinc-400 hover:text-red-300 border border-zinc-800 hover:border-red-500/40 transition-colors cursor-pointer"
              title="Vider tous les arrêts sélectionnés"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Vider
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
