'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Building2,
  Check,
  Clock,
  Crosshair,
  ExternalLink,
  EyeOff,
  Globe,
  Loader2,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  BuildingGroup,
  Priority,
  Prospect,
  ProspectStatus,
  TargetProfile,
  UpdateProspectPayload,
} from '@/types';
import { ProfileIcon } from './TargetProfileModal';
import {
  ALL_PROSPECT_STATUSES,
  formatKm,
  haversineDistanceKm,
  PRIORITY_META,
  SOURCE_LABELS,
  STATUS_META,
} from './ui-helpers';

export type ExplorerStatusFilter =
  | 'all'
  | 'todo'
  | 'absent'
  | 'contacted_remote'
  | 'visited';

export type ExplorerSortMode = 'priority_distance' | 'distance';

export interface ExplorerTabProps {
  settings: AppSettings;
  activeProfile: TargetProfile;
  /** Filtered buildings synchronized 1:1 with the map */
  filteredBuildings: BuildingGroup[];
  /** Total unfiltered buildings count */
  totalBuildingsCount: number;
  /** Full buildings lookup map for the selected building detail sheet */
  allBuildingsMap: Map<string, BuildingGroup>;
  selectedBuildingKey: string | null;
  builderBuildingKeys: string[];
  searchQuery: string;
  selectedPriorities: Priority[];
  statusFilter: ExplorerStatusFilter;
  sortMode: ExplorerSortMode;
  hideDone: boolean;
  isSeeding?: boolean;
  onTriggerSeed?: () => void;
  onOpenProfileModal?: () => void;
  onSearchQueryChange: (next: string) => void;
  onTogglePriorityFilter: (prio: Priority) => void;
  onStatusFilterChange: (next: ExplorerStatusFilter) => void;
  onSortModeChange: (next: ExplorerSortMode) => void;
  onToggleHideDone: (next: boolean) => void;
  onResetFilters: () => void;
  onSelectBuilding: (buildingKey: string | null) => void;
  onFocusBuildingOnMap: (building: BuildingGroup) => void;
  onToggleBuildingInTour: (buildingKey: string) => void;
  onUpdateProspect: (
    prospectId: string,
    payload: UpdateProspectPayload
  ) => Promise<void>;
  onDeleteProspect: (prospectId: string) => Promise<void>;
}

interface ProspectCardItemProps {
  prospect: Prospect;
  onUpdateProspect: (
    prospectId: string,
    payload: UpdateProspectPayload
  ) => Promise<void>;
  onDeleteProspect: (prospectId: string) => Promise<void>;
}

function normalizeExternalUrl(raw: string): string {
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function ProspectCardItem({
  prospect,
  onUpdateProspect,
  onDeleteProspect,
}: ProspectCardItemProps) {
  const [noteDraft, setNoteDraft] = useState<string>(prospect.notes || '');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>(
    'idle'
  );
  const [showHours, setShowHours] = useState<boolean>(false);
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
  const debounceTimerRef = useRef<number | null>(null);
  const lastCommittedNoteRef = useRef<string>(prospect.notes || '');

  // Sync noteDraft when external updates arrive (e.g. after debrief)
  useEffect(() => {
    const incoming = prospect.notes || '';
    if (incoming !== lastCommittedNoteRef.current) {
      lastCommittedNoteRef.current = incoming;
      setNoteDraft(incoming);
    }
  }, [prospect.notes]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const commitNote = async (valueToSave: string) => {
    if (valueToSave === lastCommittedNoteRef.current) return;
    lastCommittedNoteRef.current = valueToSave;
    setSaveState('saving');
    try {
      await onUpdateProspect(prospect.id, { notes: valueToSave });
      setSaveState('saved');
      window.setTimeout(() => {
        setSaveState((prev) => (prev === 'saved' ? 'idle' : prev));
      }, 2000);
    } catch {
      setSaveState('idle');
    }
  };

  const handleNoteChange = (nextValue: string) => {
    setNoteDraft(nextValue);
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      void commitNote(nextValue);
    }, 550);
  };

  const handleNoteBlur = () => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    void commitNote(noteDraft);
  };

  const handlePriorityClick = (prio: Priority) => {
    if (prio === prospect.priority) return;
    void onUpdateProspect(prospect.id, { priority: prio });
  };

  const handleStatusChange = (status: ProspectStatus) => {
    if (status === prospect.status) return;
    const shouldStampVisit =
      status === 'flyer_dropped' || status === 'met' || status === 'absent';
    void onUpdateProspect(prospect.id, {
      status,
      ...(shouldStampVisit ? { lastVisitedAt: new Date().toISOString() } : {}),
    });
  };

  return (
    <div className="rounded-lg bg-zinc-950/80 border border-zinc-800/90 p-2.5 space-y-2">
      {/* Header: Name + Category + Delete */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-semibold text-xs text-zinc-100 leading-snug break-words">
            {prospect.name}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 mt-1">
            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-zinc-800 text-zinc-200 border border-zinc-700">
              {prospect.category}
            </span>
            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] text-zinc-400 bg-zinc-900 border border-zinc-800">
              {SOURCE_LABELS[prospect.source]}
            </span>
            {prospect.nafCode && (
              <span className="text-[10px] text-zinc-500 font-mono">
                NAF {prospect.nafCode}
              </span>
            )}
            {prospect.lastVisitedAt && (
              <span className="text-[10px] text-emerald-400/90">
                Vu le{' '}
                {new Date(prospect.lastVisitedAt).toLocaleDateString('fr-FR')}
              </span>
            )}
          </div>
        </div>

        {/* Delete with quick confirmation */}
        {confirmDelete ? (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void onDeleteProspect(prospect.id)}
              className="px-2 py-0.5 rounded text-[10px] font-semibold bg-red-600 hover:bg-red-500 text-white cursor-pointer"
            >
              Supprimer
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="p-0.5 rounded text-zinc-400 hover:text-zinc-200 cursor-pointer"
              title="Annuler"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="p-1 rounded text-zinc-500 hover:text-red-400 hover:bg-zinc-900 transition-colors shrink-0 cursor-pointer"
            title="Supprimer ce prospect"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Contact links & Opening Hours */}
      {(prospect.phone ||
        prospect.website ||
        (prospect.openingHours && prospect.openingHours.length > 0)) && (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            {prospect.phone && (
              <a
                href={`tel:${prospect.phone.replace(/\s+/g, '')}`}
                className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 font-medium"
              >
                <Phone className="w-3 h-3" />
                {prospect.phone}
              </a>
            )}
            {prospect.website && (
              <a
                href={normalizeExternalUrl(prospect.website)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300"
              >
                <Globe className="w-3 h-3" />
                Site web
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            )}
            {prospect.openingHours && prospect.openingHours.length > 0 && (
              <button
                type="button"
                onClick={() => setShowHours((prev) => !prev)}
                className="inline-flex items-center gap-1 text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                <Clock className="w-3 h-3" />
                Horaires {showHours ? '▴' : '▾'}
              </button>
            )}
          </div>

          {showHours &&
            prospect.openingHours &&
            prospect.openingHours.length > 0 && (
              <div className="rounded bg-zinc-900/90 border border-zinc-800 px-2 py-1.5 text-[10px] text-zinc-300 space-y-0.5">
                {prospect.openingHours.map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </div>
            )}
        </div>
      )}

      {/* Quick 1-click Priority + Status Row */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <div className="inline-flex items-center rounded-md bg-zinc-900 p-0.5 border border-zinc-800">
          {([1, 2, 3] as Priority[]).map((prio) => {
            const active = prospect.priority === prio;
            return (
              <button
                key={prio}
                type="button"
                onClick={() => handlePriorityClick(prio)}
                className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? PRIORITY_META[prio].badgeClass + ' border'
                    : 'text-zinc-500 hover:text-zinc-200'
                }`}
                title={`Définir priorité ${PRIORITY_META[prio].label}`}
              >
                {PRIORITY_META[prio].shortLabel}
              </button>
            );
          })}
        </div>

        <select
          value={prospect.status}
          onChange={(e) => handleStatusChange(e.target.value as ProspectStatus)}
          className={`flex-1 min-w-0 text-[11px] font-medium rounded-md px-2 py-1 border focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer ${
            STATUS_META[prospect.status].badgeClass
          } bg-zinc-900`}
        >
          {ALL_PROSPECT_STATUSES.map((st) => (
            <option key={st} value={st} className="bg-zinc-900 text-zinc-100">
              {STATUS_META[st].label}
            </option>
          ))}
        </select>
      </div>

      {/* Auto-saved Notes */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-[10px] text-zinc-500 font-medium">
            Notes terrain
          </span>
          {saveState === 'saving' && (
            <span className="text-[10px] text-amber-400">Enregistrement…</span>
          )}
          {saveState === 'saved' && (
            <span className="text-[10px] text-emerald-400 font-medium">
              ✓ Sauvegardé
            </span>
          )}
        </div>
        <textarea
          rows={2}
          value={noteDraft}
          onChange={(e) => handleNoteChange(e.target.value)}
          onBlur={handleNoteBlur}
          placeholder="Accueil, horaires réceptifs, nom interlocuteur…"
          className="w-full rounded-md bg-zinc-900/90 border border-zinc-800 focus:border-emerald-500/60 focus:outline-none px-2 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-600 resize-y"
        />
      </div>
    </div>
  );
}

export default function ExplorerTab({
  settings,
  activeProfile,
  filteredBuildings,
  totalBuildingsCount,
  allBuildingsMap,
  selectedBuildingKey,
  builderBuildingKeys,
  searchQuery,
  selectedPriorities,
  statusFilter,
  sortMode,
  hideDone,
  isSeeding = false,
  onTriggerSeed,
  onOpenProfileModal,
  onSearchQueryChange,
  onTogglePriorityFilter,
  onStatusFilterChange,
  onSortModeChange,
  onToggleHideDone,
  onResetFilters,
  onSelectBuilding,
  onFocusBuildingOnMap,
  onToggleBuildingInTour,
  onUpdateProspect,
  onDeleteProspect,
}: ExplorerTabProps) {
  const builderOrderMap = useMemo(() => {
    const map = new Map<string, number>();
    builderBuildingKeys.forEach((k, idx) => {
      map.set(k, idx + 1);
    });
    return map;
  }, [builderBuildingKeys]);

  const selectedBuilding = useMemo(() => {
    if (!selectedBuildingKey) return null;
    return allBuildingsMap.get(selectedBuildingKey) ?? null;
  }, [allBuildingsMap, selectedBuildingKey]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    selectedPriorities.length !== 3 ||
    statusFilter !== 'all' ||
    hideDone;

  const statusFilterOptions: { key: ExplorerStatusFilter; label: string }[] = [
    { key: 'all', label: 'Tous' },
    { key: 'todo', label: 'À visiter' },
    { key: 'absent', label: 'Absent / À rattraper' },
    { key: 'contacted_remote', label: 'Déjà contacté' },
    { key: 'visited', label: 'Visités' },
  ];

  const selectedBuildingStopOrder = selectedBuilding
    ? builderOrderMap.get(selectedBuilding.buildingKey)
    : undefined;

  const priorityLabelMap: Record<Priority, string> = {
    1: activeProfile.priorityLabels.p1,
    2: activeProfile.priorityLabels.p2,
    3: activeProfile.priorityLabels.p3,
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Top Filter & Search Controls */}
      <div className="p-3 border-b border-zinc-800 bg-zinc-950/60 space-y-2.5 shrink-0">
        {/* Compact Active Target Profile Reminder */}
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-900/80 border border-zinc-800/90 text-[11px]">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-emerald-400 shrink-0">
              <ProfileIcon iconName={activeProfile.icon} className="w-3.5 h-3.5" />
            </span>
            <span className="text-zinc-400 shrink-0">Cible :</span>
            <span className="font-semibold text-zinc-100 truncate">
              {activeProfile.name}
            </span>
          </div>
          {onOpenProfileModal && (
            <button
              type="button"
              onClick={onOpenProfileModal}
              className="text-[10px] font-semibold text-emerald-400 hover:text-emerald-300 shrink-0 cursor-pointer"
            >
              Changer
            </button>
          )}
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder="Rechercher nom, catégorie, rue, NAF…"
            className="w-full rounded-lg bg-zinc-900 border border-zinc-800 focus:border-emerald-500/60 focus:outline-none pl-8 pr-7 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchQueryChange('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 cursor-pointer"
              title="Effacer la recherche"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Multi-select Priority Pills + Dynamic Sub-Legend */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              {([1, 2, 3] as Priority[]).map((prio) => {
                const active = selectedPriorities.includes(prio);
                const meta = PRIORITY_META[prio];
                const profileLabel = priorityLabelMap[prio];
                return (
                  <button
                    key={prio}
                    type="button"
                    onClick={() => onTogglePriorityFilter(prio)}
                    title={`${meta.shortLabel} : ${profileLabel}`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                      active
                        ? meta.activePillClass
                        : 'bg-zinc-900/60 text-zinc-500 border-zinc-800 hover:text-zinc-300'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${meta.dotClass} ${
                        active ? '' : 'opacity-40'
                      }`}
                    />
                    {meta.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() =>
                onSortModeChange(
                  sortMode === 'priority_distance'
                    ? 'distance'
                    : 'priority_distance'
                )
              }
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-medium text-zinc-400 hover:text-zinc-200 bg-zinc-900 border border-zinc-800 cursor-pointer"
              title="Changer l'ordre de tri de la liste"
            >
              <ArrowUpDown className="w-3 h-3" />
              {sortMode === 'priority_distance' ? 'Prio + Dist.' : 'Distance'}
            </button>
          </div>

          {/* Sub-legend showing exact P1/P2/P3 labels of active profile */}
          <div className="rounded-md bg-zinc-900/50 border border-zinc-800/70 px-2 py-1 space-y-0.5 text-[10px] leading-tight">
            {([1, 2, 3] as Priority[]).map((prio) => (
              <div
                key={prio}
                className="flex items-center gap-1.5 text-zinc-400 truncate"
                title={priorityLabelMap[prio]}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${PRIORITY_META[prio].dotClass}`}
                />
                <span className="font-semibold text-zinc-300 shrink-0">
                  {PRIORITY_META[prio].shortLabel} :
                </span>
                <span className="truncate">{priorityLabelMap[prio]}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Status Filter Pills */}
        <div className="flex flex-wrap items-center gap-1">
          {statusFilterOptions.map((opt) => {
            const active = statusFilter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => onStatusFilterChange(opt.key)}
                className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                    : 'bg-zinc-900/70 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Hide Treated Checkbox + Result Counter + Reset */}
        <div className="flex items-center justify-between pt-0.5 gap-2">
          <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={hideDone}
              onChange={(e) => onToggleHideDone(e.target.checked)}
              className="rounded border-zinc-700 bg-zinc-900 text-emerald-500 focus:ring-emerald-500/40 cursor-pointer"
            />
            <span className="inline-flex items-center gap-1">
              <EyeOff className="w-3 h-3 text-zinc-400" />
              Masquer les lieux déjà traités
            </span>
          </label>
          <div className="flex items-center gap-2 shrink-0">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
                title="Réinitialiser tous les filtres"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                Tout
              </button>
            )}
            <span className="text-[11px] text-zinc-500">
              {hasActiveFilters
                ? `${filteredBuildings.length}/${totalBuildingsCount} bât.`
                : `${filteredBuildings.length} bât.`}
            </span>
          </div>
        </div>
      </div>

      {/* Scrollable Main Area: Empty Profile Banner / Selected Building Sheet / Filtered Buildings List */}
      <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/80">
        {/* Empty Profile Database 1-Click Seed Banner */}
        {totalBuildingsCount === 0 && (
          <div className="m-3 p-4 rounded-xl bg-emerald-950/25 border border-emerald-500/40 text-center space-y-2.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center mx-auto text-emerald-400">
              <ProfileIcon iconName={activeProfile.icon} className="w-4 h-4" />
            </div>
            <div className="space-y-1">
              <h3 className="text-xs font-bold text-zinc-100">
                Base vide pour « {activeProfile.name} »
              </h3>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Aucun établissement recensé pour cette cible dans votre secteur.
                Lancez le recensement automatique SIRENE + OSM.
              </p>
            </div>
            {onTriggerSeed && (
              <button
                type="button"
                disabled={isSeeding}
                onClick={onTriggerSeed}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white shadow-sm shadow-emerald-950 transition-colors cursor-pointer"
              >
                {isSeeding ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Collecte SIRENE + OSM…
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    Lancer le recensement ({settings.radiusKm} km)
                  </>
                )}
              </button>
            )}
          </div>
        )}

        {/* Selected Building Detail Card */}
        {selectedBuilding && (
          <div className="p-3 bg-zinc-900/75 border-b-2 border-emerald-500/40 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      PRIORITY_META[selectedBuilding.highestPriority].dotClass
                    }`}
                  />
                  <h3 className="text-xs font-bold text-zinc-100 leading-snug break-words">
                    {selectedBuilding.address}
                  </h3>
                </div>
                <div className="flex items-center gap-2 mt-1 text-[11px] text-zinc-400">
                  <span>
                    À{' '}
                    <strong className="text-zinc-200">
                      {formatKm(
                        haversineDistanceKm(
                          settings.homeLat,
                          settings.homeLng,
                          selectedBuilding.lat,
                          selectedBuilding.lng
                        )
                      )}
                    </strong>{' '}
                    du domicile
                  </span>
                  <span>•</span>
                  <span>
                    {selectedBuilding.prospects.length} lieu
                    {selectedBuilding.prospects.length > 1 ? 'x' : ''} /
                    contact{selectedBuilding.prospects.length > 1 ? 's' : ''}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onFocusBuildingOnMap(selectedBuilding)}
                  className="p-1.5 rounded-md text-zinc-400 hover:text-emerald-300 hover:bg-zinc-800 transition-colors cursor-pointer"
                  title="Centrer la carte sur ce bâtiment"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onSelectBuilding(null)}
                  className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer"
                  title="Fermer la fiche détaillée"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Primary Add / Remove from Active Tour Button */}
            <button
              type="button"
              onClick={() => onToggleBuildingInTour(selectedBuilding.buildingKey)}
              className={`w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                selectedBuildingStopOrder !== undefined
                  ? 'bg-zinc-800 hover:bg-zinc-700 text-emerald-300 border border-emerald-500/50'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm shadow-emerald-950'
              }`}
            >
              {selectedBuildingStopOrder !== undefined ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Retirer de ma tournée (#{selectedBuildingStopOrder})
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />+ Ajouter à ma tournée
                </>
              )}
            </button>

            {/* All Contacts/Places in this Building */}
            <div className="space-y-2 max-h-[42vh] overflow-y-auto pr-0.5">
              {selectedBuilding.prospects.map((prospect) => (
                <ProspectCardItem
                  key={prospect.id}
                  prospect={prospect}
                  onUpdateProspect={onUpdateProspect}
                  onDeleteProspect={onDeleteProspect}
                />
              ))}
            </div>
          </div>
        )}

        {/* Dense Filtered Buildings List */}
        {totalBuildingsCount > 0 && filteredBuildings.length === 0 ? (
          <div className="p-8 text-center text-xs text-zinc-500 space-y-2">
            <Building2 className="w-7 h-7 mx-auto text-zinc-700 mb-2" />
            <p className="font-medium text-zinc-400">
              Aucun bâtiment ne correspond aux filtres actifs.
            </p>
            <p>
              Ajustez vos filtres ou réinitialisez l&apos;affichage pour voir
              tous les lieux sur la carte.
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-zinc-900 hover:bg-zinc-800 text-emerald-300 border border-zinc-700 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Réinitialiser les filtres
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-zinc-800/60">
            {filteredBuildings.map((b) => {
              const distKm = haversineDistanceKm(
                settings.homeLat,
                settings.homeLng,
                b.lat,
                b.lng
              );
              const isSelected = selectedBuildingKey === b.buildingKey;
              const tourOrder = builderOrderMap.get(b.buildingKey);
              const prioMeta = PRIORITY_META[b.highestPriority];
              const primaryProspect = b.prospects[0];
              const extraCount = b.prospects.length - 1;

              return (
                <div
                  key={b.buildingKey}
                  onClick={() => {
                    onSelectBuilding(b.buildingKey);
                    onFocusBuildingOnMap(b);
                  }}
                  className={`group flex items-center justify-between gap-2.5 px-3 py-2.5 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-950/35 border-l-2 border-l-emerald-500'
                      : 'hover:bg-zinc-900/70'
                  } ${b.aggregateStatus === 'done' ? 'opacity-55' : ''}`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${prioMeta.dotClass}`}
                      />
                      <span className="text-xs font-semibold text-zinc-100 truncate">
                        {primaryProspect ? primaryProspect.name : b.address}
                      </span>
                      {extraCount > 0 && (
                        <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-zinc-800 text-zinc-200 border border-zinc-700 shrink-0">
                          +{extraCount}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 mt-0.5">
                      <span className="truncate">
                        {primaryProspect ? `${primaryProspect.category} • ` : ''}
                        {b.address}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 mt-1 text-[10px]">
                      <span className="text-zinc-400 font-medium">
                        {formatKm(distKm)}
                      </span>
                      {b.aggregateStatus === 'absent' && (
                        <span className="px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-300 border border-amber-500/35">
                          Absent à rattraper
                        </span>
                      )}
                      {b.aggregateStatus === 'partial' && (
                        <span className="px-1.5 py-0.2 rounded bg-teal-500/15 text-teal-300 border border-teal-500/35">
                          Partiellement visité
                        </span>
                      )}
                      {b.aggregateStatus === 'done' && (
                        <span className="px-1.5 py-0.2 rounded bg-zinc-800 text-zinc-400">
                          ✓ Traité
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Quick + / #N Toggle Button */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleBuildingInTour(b.buildingKey);
                    }}
                    className={`shrink-0 h-7 min-w-[28px] px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                      tourOrder !== undefined
                        ? 'bg-emerald-500 text-zinc-950 shadow-sm shadow-emerald-950'
                        : 'bg-zinc-900 hover:bg-emerald-600 text-zinc-300 hover:text-white border border-zinc-700 hover:border-emerald-500'
                    }`}
                    title={
                      tourOrder !== undefined
                        ? `Arrêt #${tourOrder} — Cliquer pour retirer de la tournée`
                        : 'Ajouter directement à ma tournée'
                    }
                  >
                    {tourOrder !== undefined ? (
                      <span>#{tourOrder}</span>
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
