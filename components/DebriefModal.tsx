'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  ClipboardCheck,
  DoorClosed,
  FileText,
  Handshake,
  Loader2,
  Save,
  X,
} from 'lucide-react';
import type {
  BuildingGroup,
  DebriefProspectUpdate,
  Prospect,
  ProspectStatus,
  SavedTour,
  UpdateTourPayload,
} from '@/types';
import {
  formatDuration,
  formatKm,
  PRIORITY_META,
  STATUS_META,
} from './ui-helpers';

export interface DebriefModalProps {
  tour: SavedTour | null;
  buildingsMap: Map<string, BuildingGroup>;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmitDebrief: (tourId: string, payload: UpdateTourPayload) => Promise<void>;
}

interface DraftEntry {
  status: ProspectStatus;
  notes: string;
  initialStatus: ProspectStatus;
}

const RAPID_DEBRIEF_OPTIONS: {
  status: ProspectStatus;
  label: string;
  activeClass: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    status: 'flyer_dropped',
    label: 'Flyer déposé',
    activeClass:
      'bg-emerald-600 text-white border-emerald-400 shadow-sm shadow-emerald-950',
    Icon: FileText,
  },
  {
    status: 'met',
    label: 'Échange / Démo',
    activeClass:
      'bg-teal-600 text-white border-teal-400 shadow-sm shadow-teal-950',
    Icon: Handshake,
  },
  {
    status: 'absent',
    label: 'Absent',
    activeClass:
      'bg-amber-600 text-white border-amber-400 shadow-sm shadow-amber-950',
    Icon: DoorClosed,
  },
  {
    status: 'ignored',
    label: 'Non pertinent',
    activeClass: 'bg-zinc-700 text-zinc-100 border-zinc-500',
    Icon: Ban,
  },
];

export default function DebriefModal({
  tour,
  buildingsMap,
  isSubmitting,
  onClose,
  onSubmitDebrief,
}: DebriefModalProps) {
  const [drafts, setDrafts] = useState<Record<string, DraftEntry>>({});

  // Ordered stops + prospects resolved from buildingsMap
  const orderedStops = useMemo(() => {
    if (!tour) return [];
    return tour.buildingKeys.map((buildingKey, idx) => ({
      stopNumber: idx + 1,
      buildingKey,
      building: buildingsMap.get(buildingKey) ?? null,
    }));
  }, [tour, buildingsMap]);

  // Initialize drafts whenever tour opens
  useEffect(() => {
    if (!tour) {
      setDrafts({});
      return;
    }
    const next: Record<string, DraftEntry> = {};
    tour.buildingKeys.forEach((key) => {
      const b = buildingsMap.get(key);
      if (!b) return;
      b.prospects.forEach((p) => {
        next[p.id] = {
          status: p.status,
          notes: p.notes || '',
          initialStatus: p.status,
        };
      });
    });
    setDrafts(next);
  }, [tour, buildingsMap]);

  if (!tour) return null;

  const setProspectStatus = (prospect: Prospect, status: ProspectStatus) => {
    setDrafts((prev) => {
      const current = prev[prospect.id] ?? {
        status: prospect.status,
        notes: prospect.notes || '',
        initialStatus: prospect.status,
      };
      // Clicking the active rapid button again toggles back to 'todo'
      const nextStatus: ProspectStatus =
        current.status === status ? 'todo' : status;
      return {
        ...prev,
        [prospect.id]: {
          ...current,
          status: nextStatus,
        },
      };
    });
  };

  const setProspectNotes = (prospect: Prospect, notes: string) => {
    setDrafts((prev) => {
      const current = prev[prospect.id] ?? {
        status: prospect.status,
        notes: prospect.notes || '',
        initialStatus: prospect.status,
      };
      return {
        ...prev,
        [prospect.id]: {
          ...current,
          notes,
        },
      };
    });
  };

  const markAllRemainingFlyers = () => {
    setDrafts((prev) => {
      const updated = { ...prev };
      Object.keys(updated).forEach((id) => {
        if (
          updated[id].status === 'todo' ||
          updated[id].status === 'contacted_remote'
        ) {
          updated[id] = {
            ...updated[id],
            status: 'flyer_dropped',
          };
        }
      });
      return updated;
    });
  };

  const buildProspectUpdates = (): DebriefProspectUpdate[] => {
    const nowIso = new Date().toISOString();
    const updates: DebriefProspectUpdate[] = [];

    orderedStops.forEach((stop) => {
      if (!stop.building) return;
      stop.building.prospects.forEach((p) => {
        const draft = drafts[p.id];
        if (!draft) return;

        const visitedOrAbsent =
          draft.status === 'flyer_dropped' ||
          draft.status === 'met' ||
          draft.status === 'absent';

        updates.push({
          id: p.id,
          status: draft.status,
          notes: draft.notes,
          ...(visitedOrAbsent
            ? {
                lastVisitedAt:
                  draft.status !== draft.initialStatus || !p.lastVisitedAt
                    ? nowIso
                    : p.lastVisitedAt,
              }
            : {}),
        });
      });
    });

    return updates;
  };

  const handleSave = async (closeAndCompleteTour: boolean) => {
    const prospectUpdates = buildProspectUpdates();
    const payload: UpdateTourPayload = closeAndCompleteTour
      ? {
          status: 'completed',
          completedAt: new Date().toISOString(),
          prospectUpdates,
        }
      : {
          prospectUpdates,
        };

    await onSubmitDebrief(tour.id, payload);
  };

  const summaryCounts = Object.values(drafts).reduce(
    (acc, d) => {
      acc.total += 1;
      if (d.status === 'flyer_dropped') acc.flyer += 1;
      else if (d.status === 'met') acc.met += 1;
      else if (d.status === 'absent') acc.absent += 1;
      else if (d.status === 'ignored') acc.ignored += 1;
      else acc.remaining += 1;
      return acc;
    },
    { total: 0, flyer: 0, met: 0, absent: 0, ignored: 0, remaining: 0 }
  );

  return (
    <div
      className="no-print fixed inset-0 z-[850] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] rounded-2xl bg-zinc-950 border border-zinc-800 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-zinc-800 bg-zinc-900/70 flex items-center justify-between gap-3 shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm font-bold text-zinc-100">
                Débriefing de tournée — {tour.name}
              </h2>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              {tour.buildingKeys.length} arrêt
              {tour.buildingKeys.length > 1 ? 's' : ''} •{' '}
              {formatKm(tour.distanceKm)} •{' '}
              {formatDuration(tour.totalDurationMin)} • Renseignez l&apos;issue
              de chaque passage en 1 clic.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
            title="Fermer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Summary Strip + Bulk Helper */}
        <div className="px-5 py-2.5 border-b border-zinc-800/80 bg-zinc-950 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-emerald-300 font-semibold">
              Flyers : {summaryCounts.flyer}
            </span>
            <span className="text-teal-300 font-semibold">
              Échanges : {summaryCounts.met}
            </span>
            <span className="text-amber-300 font-semibold">
              Absents : {summaryCounts.absent}
            </span>
            {summaryCounts.ignored > 0 && (
              <span className="text-zinc-400">
                Ignorés : {summaryCounts.ignored}
              </span>
            )}
            {summaryCounts.remaining > 0 && (
              <span className="text-zinc-500">
                Non pointés : {summaryCounts.remaining}
              </span>
            )}
          </div>

          {summaryCounts.remaining > 0 && (
            <button
              type="button"
              onClick={markAllRemainingFlyers}
              className="text-[11px] font-medium px-2.5 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 text-emerald-300 border border-zinc-700 transition-colors cursor-pointer"
            >
              Passer les restants en « Flyer déposé »
            </button>
          )}
        </div>

        {/* Scrollable Ordered Stops */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {orderedStops.map(({ stopNumber, buildingKey, building }) => {
            if (!building) {
              return (
                <div
                  key={buildingKey}
                  className="rounded-xl bg-zinc-900/40 border border-zinc-800 p-3 text-xs text-zinc-500"
                >
                  Arrêt #{stopNumber} — Ce bâtiment a été supprimé de la base.
                </div>
              );
            }

            const prioMeta = PRIORITY_META[building.highestPriority];

            return (
              <div
                key={buildingKey}
                className="rounded-xl bg-zinc-900/55 border border-zinc-800 overflow-hidden"
              >
                {/* Stop Header */}
                <div className="px-3.5 py-2 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-6 h-6 rounded-full text-xs font-extrabold text-white flex items-center justify-center shrink-0"
                      style={{ backgroundColor: prioMeta.hex }}
                    >
                      {stopNumber}
                    </span>
                    <span className="text-xs font-bold text-zinc-100 truncate">
                      {building.address}
                    </span>
                  </div>
                  <span className="text-[11px] text-zinc-400 shrink-0">
                    {building.prospects.length} lieu
                    {building.prospects.length > 1 ? 'x' : ''}
                  </span>
                </div>

                {/* Entities inside Stop */}
                <div className="divide-y divide-zinc-800/80">
                  {building.prospects.map((prospect) => {
                    const draft = drafts[prospect.id] ?? {
                      status: prospect.status,
                      notes: prospect.notes || '',
                      initialStatus: prospect.status,
                    };

                    return (
                      <div key={prospect.id} className="p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                PRIORITY_META[prospect.priority].badgeClass
                              }`}
                            >
                              {PRIORITY_META[prospect.priority].shortLabel}
                            </span>
                            <span className="text-xs font-bold text-zinc-100">
                              {prospect.name}
                            </span>
                            <span className="text-xs text-zinc-400">
                              ({prospect.category})
                            </span>
                          </div>

                          <span
                            className={`text-[10px] px-2 py-0.5 rounded border font-medium ${
                              STATUS_META[draft.status].badgeClass
                            }`}
                          >
                            {STATUS_META[draft.status].label}
                          </span>
                        </div>

                        {/* 4 Rapid 1-click Status Buttons */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          {RAPID_DEBRIEF_OPTIONS.map((opt) => {
                            const isActive = draft.status === opt.status;
                            const IconComp = opt.Icon;
                            return (
                              <button
                                key={opt.status}
                                type="button"
                                onClick={() =>
                                  setProspectStatus(prospect, opt.status)
                                }
                                className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                                  isActive
                                    ? opt.activeClass
                                    : 'bg-zinc-950/90 hover:bg-zinc-800 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                                }`}
                              >
                                <IconComp className="w-3.5 h-3.5 shrink-0" />
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>

                        {/* Quick Note Field */}
                        <input
                          type="text"
                          value={draft.notes}
                          onChange={(e) =>
                            setProspectNotes(prospect, e.target.value)
                          }
                          placeholder="Note rapide : accueil, créneau idéal de repassage, intérêt démo…"
                          className="w-full rounded-lg bg-zinc-950 border border-zinc-800 focus:border-emerald-500/60 focus:outline-none px-3 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-600"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-zinc-800 bg-zinc-900/80 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="px-3 py-2 rounded-lg text-xs font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
          >
            Annuler
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleSave(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5 text-zinc-300" />
              Enregistrer sans clôturer
            </button>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleSave(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-950/50 transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Enregistrement…
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  Enregistrer &amp; Clôturer la tournée
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
