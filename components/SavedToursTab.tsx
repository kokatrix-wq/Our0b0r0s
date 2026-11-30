'use client';

import React, { useMemo, useState } from 'react';
import {
  Bike,
  Calendar,
  Car,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ExternalLink,
  Footprints,
  Map as MapIcon,
  Mountain,
  Printer,
  Route,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  BuildingGroup,
  SavedTour,
  TargetProfile,
  TransportMode,
} from '@/types';
import {
  buildGoogleMapsLinks,
  formatDuration,
  formatKm,
  formatTourWalkingMemo,
  TRANSPORT_MODE_META,
} from './ui-helpers';

export type SavedTourFilter = 'planned' | 'completed' | 'all';

export interface SavedToursTabProps {
  settings: AppSettings;
  activeProfile?: TargetProfile;
  profiles?: TargetProfile[];
  tours: SavedTour[];
  buildingsMap: Map<string, BuildingGroup>;
  selectedTourId: string | null;
  onSelectTour: (tourId: string) => void;
  onOpenDebrief: (tour: SavedTour) => void;
  onOpenPrintMemo: (tour: SavedTour) => void;
  onCopyMemoSuccess: (tourName: string) => void;
  onCopyMemoError: () => void;
  onDeleteTour: (tourId: string) => Promise<void>;
}

function getTransportIcon(mode: TransportMode) {
  switch (mode) {
    case 'cycling-regular':
      return Bike;
    case 'driving-car':
      return Car;
    default:
      return Footprints;
  }
}

export default function SavedToursTab({
  settings,
  activeProfile,
  profiles = [],
  tours,
  buildingsMap,
  selectedTourId,
  onSelectTour,
  onOpenDebrief,
  onOpenPrintMemo,
  onCopyMemoSuccess,
  onCopyMemoError,
  onDeleteTour,
}: SavedToursTabProps) {
  const [filter, setFilter] = useState<SavedTourFilter>('planned');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const planned = tours.filter((t) => t.status === 'planned').length;
    const completed = tours.filter((t) => t.status === 'completed').length;
    return { planned, completed, all: tours.length };
  }, [tours]);

  const filteredTours = useMemo(() => {
    const base =
      filter === 'all' ? tours : tours.filter((t) => t.status === filter);
    return [...base].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [tours, filter]);

  const resolveTourProfile = (tour: SavedTour): TargetProfile | undefined => {
    if (tour.profileId) {
      const matched = profiles.find((p) => p.id === tour.profileId);
      if (matched) return matched;
    }
    return activeProfile;
  };

  const handleCopyMemo = async (e: React.MouseEvent, tour: SavedTour) => {
    e.stopPropagation();
    try {
      const text = formatTourWalkingMemo(
        tour,
        buildingsMap,
        settings,
        resolveTourProfile(tour)
      );
      await navigator.clipboard.writeText(text);
      setCopiedId(tour.id);
      onCopyMemoSuccess(tour.name);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === tour.id ? null : prev));
      }, 2000);
    } catch {
      onCopyMemoError();
    }
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Filter Pills */}
      <div className="p-3 border-b border-zinc-800 bg-zinc-950/70 shrink-0">
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-zinc-900 p-1 border border-zinc-800">
          {(
            [
              { key: 'planned', label: `Prévues (${counts.planned})` },
              { key: 'completed', label: `Terminées (${counts.completed})` },
              { key: 'all', label: `Toutes (${counts.all})` },
            ] as { key: SavedTourFilter; label: string }[]
          ).map((tab) => {
            const active = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Tour Cards */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {filteredTours.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-10 text-zinc-500 space-y-2">
            <div className="w-11 h-11 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-400">
              <Route className="w-5 h-5" />
            </div>
            <p className="text-xs font-semibold text-zinc-300">
              {filter === 'planned'
                ? 'Aucune tournée prévue'
                : filter === 'completed'
                  ? 'Aucune tournée terminée pour le moment'
                  : 'Aucune tournée mémorisée'}
            </p>
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              Construisez votre itinéraire dans l&apos;onglet{' '}
              <strong className="text-zinc-300">Ma tournée</strong> puis cliquez
              sur <strong className="text-emerald-400">Mémoriser</strong>.
            </p>
          </div>
        ) : (
          filteredTours.map((tour) => {
            const isSelected = selectedTourId === tour.id;
            const mode: TransportMode = tour.transportMode ?? 'foot-walking';
            const modeMeta =
              TRANSPORT_MODE_META[mode] ?? TRANSPORT_MODE_META['foot-walking'];
            const ModeIcon = getTransportIcon(mode);
            const travelMin = tour.travelDurationMin ?? tour.walkingDurationMin;

            const mapsLinks = buildGoogleMapsLinks(
              tour.buildingKeys,
              buildingsMap,
              settings,
              mode
            );
            const totalContacts = tour.buildingKeys.reduce((acc, k) => {
              const b = buildingsMap.get(k);
              return acc + (b ? b.prospects.length : 0);
            }, 0);

            const hasElevation =
              Math.round(tour.elevationGainM) !== 0 ||
              Math.round(tour.elevationLossM) !== 0;
            const showElevation =
              tour.routingMode === 'ors' &&
              (mode !== 'driving-car' || hasElevation);

            return (
              <div
                key={tour.id}
                onClick={() => onSelectTour(tour.id)}
                className={`rounded-xl border p-3 space-y-2.5 transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-zinc-900/95 border-emerald-500 shadow-lg shadow-emerald-950/30'
                    : 'bg-zinc-900/60 hover:bg-zinc-900 border-zinc-800 hover:border-zinc-700'
                }`}
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="text-xs font-bold text-zinc-100 leading-snug">
                        {tour.name}
                      </h3>

                      {/* Transport Mode Badge */}
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-zinc-800 text-zinc-200 border border-zinc-700">
                        <ModeIcon className="w-2.5 h-2.5 text-emerald-400" />
                        {modeMeta.label}
                      </span>

                      {tour.status === 'completed' ? (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                          <CheckCircle2 className="w-2.5 h-2.5" />
                          Terminée
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/35">
                          Prévue
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 mt-1 text-[10px] text-zinc-400">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-zinc-500" />
                        Créée le{' '}
                        {new Date(tour.createdAt).toLocaleDateString('fr-FR')}
                      </span>
                      {tour.completedAt && (
                        <span className="text-emerald-400/90">
                          • Faite le{' '}
                          {new Date(tour.completedAt).toLocaleDateString(
                            'fr-FR'
                          )}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Delete with confirmation */}
                  <div
                    className="shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {confirmDeleteId === tour.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            void onDeleteTour(tour.id);
                          }}
                          className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-600 hover:bg-red-500 text-white cursor-pointer"
                        >
                          Confirmer
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="p-0.5 rounded text-zinc-400 hover:text-zinc-200 cursor-pointer"
                          title="Annuler"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(tour.id)}
                        className="p-1 rounded text-zinc-500 hover:text-red-400 hover:bg-zinc-800 transition-colors cursor-pointer"
                        title="Supprimer cette tournée"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Multimodal Summary Strip */}
                <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-zinc-950/80 border border-zinc-800/80 p-2 text-center">
                  <div>
                    <div className="text-[10px] text-zinc-500">Distance</div>
                    <div className="text-xs font-bold text-zinc-100">
                      {formatKm(tour.distanceKm)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-zinc-500">
                      Trajet + Arrêts
                    </div>
                    <div className="text-xs font-bold text-emerald-300">
                      {formatDuration(tour.totalDurationMin)}
                    </div>
                    <div className="text-[9px] text-zinc-500">
                      ({formatDuration(travelMin)} +{' '}
                      {formatDuration(tour.stopDurationMin)})
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-zinc-500">Arrêts</div>
                    <div className="text-xs font-bold text-zinc-100">
                      {tour.buildingKeys.length} bât. ({totalContacts})
                    </div>
                  </div>
                </div>

                {tour.routingMode === 'ors' && (
                  <div className="flex items-center justify-between text-[10px] text-zinc-400 px-1">
                    {showElevation ? (
                      <span className="inline-flex items-center gap-1">
                        <Mountain className="w-3 h-3 text-emerald-400" />
                        D+ {Math.round(tour.elevationGainM)} m / D-{' '}
                        {Math.round(tour.elevationLossM)} m
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <Car className="w-3 h-3 text-emerald-400" />
                        Itinéraire routier ORS
                      </span>
                    )}
                    <span>
                      {mode === 'foot-walking' ? 'Allure' : 'Vitesse'}{' '}
                      {tour.paceKmH.toFixed(1).replace('.', ',')} km/h
                    </span>
                  </div>
                )}

                {/* Action 1: Google Maps (Single or Multi-leg if > 9 waypoints) */}
                {mapsLinks.length > 0 && (
                  <div
                    className="space-y-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {mapsLinks.length === 1 ? (
                      <a
                        href={mapsLinks[0].url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/35 transition-colors"
                      >
                        <MapIcon className="w-3.5 h-3.5" />
                        Ouvrir dans Google Maps ({modeMeta.googleLabelSuffix})
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <div className="rounded-lg bg-zinc-950/70 border border-zinc-800 p-2 space-y-1.5">
                        <div className="text-[10px] text-sky-300 font-medium flex items-center gap-1">
                          <MapIcon className="w-3 h-3" />
                          Google Maps {modeMeta.label.toLowerCase()} (
                          {tour.buildingKeys.length} arrêts découpés en{' '}
                          {mapsLinks.length} parties continues) :
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {mapsLinks.map((leg) => (
                            <a
                              key={leg.partIndex}
                              href={leg.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 border border-sky-500/35 transition-colors"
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

                {/* Actions 2 & 3: Memo (Copy / Print) + Debrief */}
                <div
                  className="grid grid-cols-3 gap-1.5 pt-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={(e) => void handleCopyMemo(e, tour)}
                    className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition-colors cursor-pointer"
                    title="Copier le mémo numéroté dans le presse-papiers"
                  >
                    <Copy className="w-3 h-3 text-emerald-400" />
                    {copiedId === tour.id ? 'Copié !' : 'Copier mémo'}
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenPrintMemo(tour)}
                    className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition-colors cursor-pointer"
                    title="Ouvrir et imprimer la fiche terrain A4"
                  >
                    <Printer className="w-3 h-3 text-zinc-300" />
                    Imprimer
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenDebrief(tour)}
                    className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-colors cursor-pointer"
                    title="Débriefer la tournée en rentrant et mettre à jour tous les statuts"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    Débriefer
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
