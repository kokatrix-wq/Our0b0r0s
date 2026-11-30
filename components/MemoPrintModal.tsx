'use client';

import React from 'react';
import { Copy, Printer, X } from 'lucide-react';
import type {
  AppSettings,
  BuildingGroup,
  SavedTour,
  TargetProfile,
  TransportMode,
} from '@/types';
import {
  formatDuration,
  formatKm,
  formatTourWalkingMemo,
  PRIORITY_META,
  TRANSPORT_MODE_META,
} from './ui-helpers';

export interface MemoPrintModalProps {
  tour: SavedTour | null;
  settings: AppSettings;
  activeProfile?: TargetProfile;
  profiles?: TargetProfile[];
  buildingsMap: Map<string, BuildingGroup>;
  onClose: () => void;
  onCopySuccess: () => void;
}

export default function MemoPrintModal({
  tour,
  settings,
  activeProfile,
  profiles = [],
  buildingsMap,
  onClose,
  onCopySuccess,
}: MemoPrintModalProps) {
  if (!tour) return null;

  const mode: TransportMode = tour.transportMode ?? 'foot-walking';
  const modeMeta =
    TRANSPORT_MODE_META[mode] ?? TRANSPORT_MODE_META['foot-walking'];
  const travelDurationMin = tour.travelDurationMin ?? tour.walkingDurationMin;

  const tourProfile =
    (tour.profileId && profiles.find((p) => p.id === tour.profileId)) ||
    activeProfile;

  const hasNonZeroElevation =
    Math.round(tour.elevationGainM) !== 0 ||
    Math.round(tour.elevationLossM) !== 0;
  const shouldShowElevation =
    tour.routingMode === 'ors' && (mode !== 'driving-car' || hasNonZeroElevation);

  const handleCopy = async () => {
    const text = formatTourWalkingMemo(
      tour,
      buildingsMap,
      settings,
      tourProfile
    );
    await navigator.clipboard.writeText(text);
    onCopySuccess();
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="print-sheet-backdrop fixed inset-0 z-[900] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="print-sheet-container w-full max-w-4xl max-h-[92vh] rounded-2xl bg-white text-zinc-900 shadow-2xl border border-zinc-300 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Action Toolbar (hidden when printing!) */}
        <div className="no-print flex items-center justify-between px-5 py-3 bg-zinc-950 text-zinc-100 border-b border-zinc-800 shrink-0">
          <div>
            <h2 className="text-sm font-bold">
              Aperçu Fiche Terrain A4 — {tour.name}
            </h2>
            <p className="text-[11px] text-zinc-400">
              Optimisé noir sur blanc pour impression papier et prise de notes
              terrain.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5 text-emerald-400" />
              Copier texte
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimer (A4)
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
              title="Fermer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable A4 Sheet Content */}
        <div className="flex-1 overflow-y-auto p-6 md:p-8 space-y-5 bg-white text-zinc-900">
          {/* Header & KPI Summary */}
          <div className="border-b-2 border-zinc-900 pb-4 flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-widest text-zinc-500">
                Our0b0r0s • Fiche de Tournée Terrain ({modeMeta.label})
                {tourProfile ? ` • ${tourProfile.name}` : ''}
              </div>
              <h1 className="text-xl font-extrabold text-zinc-950 mt-0.5">
                {tour.name}
              </h1>
              <p className="text-xs text-zinc-700 mt-1">
                <strong>Départ / Retour :</strong> {settings.homeAddress}
              </p>
            </div>

            <div className="text-right text-xs space-y-0.5 bg-zinc-100 border border-zinc-300 rounded-lg px-3.5 py-2">
              <div>
                <strong>Distance A/R :</strong> {formatKm(tour.distanceKm)}
              </div>
              <div>
                <strong>Durée estimée :</strong>{' '}
                {formatDuration(tour.totalDurationMin)} ({modeMeta.label}{' '}
                {formatDuration(travelDurationMin)} + Arrêts{' '}
                {formatDuration(tour.stopDurationMin)})
              </div>
              <div>
                <strong>{mode === 'foot-walking' ? 'Allure' : 'Vitesse'} :</strong>{' '}
                {tour.paceKmH.toFixed(1).replace('.', ',')} km/h
                {shouldShowElevation && (
                  <>
                    {' '}
                    • <strong>D+</strong> {Math.round(tour.elevationGainM)} m /{' '}
                    <strong>D-</strong> {Math.round(tour.elevationLossM)} m
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Numbered Stops List */}
          <div className="space-y-3">
            {tour.buildingKeys.map((key, idx) => {
              const building = buildingsMap.get(key);
              const stopNum = idx + 1;

              if (!building) {
                return (
                  <div
                    key={key}
                    className="print-avoid-break border border-zinc-300 rounded-lg p-3 text-xs text-zinc-600"
                  >
                    <strong>Arrêt #{stopNum}</strong> — Bâtiment supprimé ({key})
                  </div>
                );
              }

              return (
                <div
                  key={key}
                  className="print-avoid-break border border-zinc-400 rounded-lg overflow-hidden"
                >
                  <div className="bg-zinc-100 border-b border-zinc-300 px-3 py-1.5 flex items-center justify-between">
                    <div className="font-bold text-xs text-zinc-950">
                      Arrêt #{stopNum} — {building.address}
                    </div>
                    <div className="text-[11px] font-semibold text-zinc-700">
                      {building.prospects.length} lieu
                      {building.prospects.length > 1 ? 'x' : ''}
                    </div>
                  </div>

                  <div className="divide-y divide-zinc-200">
                    {building.prospects.map((p) => (
                      <div
                        key={p.id}
                        className="px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="space-y-0.5 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-1.5 py-0.5 rounded border border-zinc-500 text-[10px] font-bold text-zinc-900">
                              {PRIORITY_META[p.priority].shortLabel}
                            </span>
                            <span className="font-bold text-zinc-950">
                              {p.name}
                            </span>
                            <span className="text-zinc-600">
                              ({p.category})
                            </span>
                            {p.phone && (
                              <span className="font-mono text-zinc-800">
                                • Tél : {p.phone}
                              </span>
                            )}
                          </div>

                          {p.openingHours && p.openingHours.length > 0 && (
                            <div className="text-[11px] text-zinc-600">
                              Horaires : {p.openingHours.join(' | ')}
                            </div>
                          )}

                          {p.notes && p.notes.trim().length > 0 && (
                            <div className="text-[11px] text-zinc-800 italic">
                              Note : {p.notes.trim()}
                            </div>
                          )}

                          <div className="pt-1 text-[11px] text-zinc-500">
                            Observation terrain :{' '}
                            <span className="inline-block w-64 border-b border-dotted border-zinc-400">
                              &nbsp;
                            </span>
                          </div>
                        </div>

                        {/* Field Checkboxes */}
                        <div className="flex items-center gap-3 text-[11px] font-semibold text-zinc-900 shrink-0 pt-1 sm:pt-0">
                          <span className="inline-flex items-center gap-1">
                            <span className="inline-block w-3.5 h-3.5 border border-zinc-800 rounded-[2px]" />
                            Flyer
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="inline-block w-3.5 h-3.5 border border-zinc-800 rounded-[2px]" />
                            Échange
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="inline-block w-3.5 h-3.5 border border-zinc-800 rounded-[2px]" />
                            Absent
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-2 border-t border-zinc-300 text-[11px] text-zinc-600 flex items-center justify-between">
            <span>Retour : {settings.homeAddress}</span>
            <span>
              Imprimé le {new Date().toLocaleDateString('fr-FR')} via Our0b0r0s
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
