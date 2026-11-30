'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Car,
  Check,
  HeartPulse,
  Loader2,
  Plus,
  Radar,
  ShoppingCart,
  Sparkles,
  Store,
  Target,
  Trash2,
  UtensilsCrossed,
  Wand2,
  X,
} from 'lucide-react';
import type { CreateCustomProfilePayload, TargetProfile } from '@/types';
import { PRIORITY_META } from './ui-helpers';

export function ProfileIcon({
  iconName,
  className = 'w-4 h-4',
}: {
  iconName?: string;
  className?: string;
}) {
  switch (iconName) {
    case 'HeartPulse':
      return <HeartPulse className={className} />;
    case 'ShoppingCart':
      return <ShoppingCart className={className} />;
    case 'Store':
      return <Store className={className} />;
    case 'UtensilsCrossed':
      return <UtensilsCrossed className={className} />;
    case 'Car':
      return <Car className={className} />;
    case 'Building2':
      return <Building2 className={className} />;
    case 'Sparkles':
      return <Sparkles className={className} />;
    default:
      return <Target className={className} />;
  }
}

const QUICK_CUSTOM_SUGGESTIONS: {
  label: string;
  query: string;
  defaultRadiusKm: number;
}[] = [
  { label: 'Pharmacies', query: 'Pharmacies', defaultRadiusKm: 5 },
  { label: 'Vétérinaires', query: 'Vétérinaires', defaultRadiusKm: 10 },
  { label: 'Boulangeries', query: 'Boulangeries', defaultRadiusKm: 5 },
  { label: 'Crèches & Écoles', query: 'Crèches et écoles', defaultRadiusKm: 8 },
  {
    label: 'Banques & Assurances',
    query: 'Banques et assurances',
    defaultRadiusKm: 8,
  },
  {
    label: 'Imprimeries & Com',
    query: 'Imprimeries et agences de communication',
    defaultRadiusKm: 12,
  },
  {
    label: 'Transport & Logistique',
    query: 'Entreprises de transport et logistique',
    defaultRadiusKm: 20,
  },
  { label: 'Dentistes', query: 'Dentistes et orthodontistes', defaultRadiusKm: 6 },
];

export interface TargetProfileModalProps {
  isOpen: boolean;
  profiles: TargetProfile[];
  activeProfile: TargetProfile;
  currentRadiusKm: number;
  isSwitching: boolean;
  isCreating: boolean;
  deletingProfileId?: string | null;
  onClose: () => void;
  onSelectProfile: (
    profileId: string,
    applyDefaultRadius: boolean
  ) => Promise<void>;
  onCreateCustomProfile: (payload: CreateCustomProfilePayload) => Promise<void>;
  onDeleteCustomProfile?: (profileId: string) => Promise<void>;
}

export default function TargetProfileModal({
  isOpen,
  profiles,
  activeProfile,
  currentRadiusKm,
  isSwitching,
  isCreating,
  deletingProfileId = null,
  onClose,
  onSelectProfile,
  onCreateCustomProfile,
  onDeleteCustomProfile,
}: TargetProfileModalProps) {
  const [applyDefaultRadius, setApplyDefaultRadius] = useState<boolean>(true);
  const [customQuery, setCustomQuery] = useState<string>('');
  const [customName, setCustomName] = useState<string>('');
  const [customRadiusStr, setCustomRadiusStr] = useState<string>('8');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setErrorMsg(null);
      setConfirmDeleteId(null);
    }
  }, [isOpen]);

  const { presetProfiles, customProfiles } = useMemo(() => {
    const presets: TargetProfile[] = [];
    const customs: TargetProfile[] = [];
    for (const p of profiles) {
      if (p.isCustom) {
        customs.push(p);
      } else {
        presets.push(p);
      }
    }
    return { presetProfiles: presets, customProfiles: customs };
  }, [profiles]);

  if (!isOpen) return null;

  const isBusy = isSwitching || isCreating || Boolean(deletingProfileId);

  const handleCardSelect = async (profile: TargetProfile) => {
    if (isBusy) return;
    if (profile.id === activeProfile.id) {
      onClose();
      return;
    }
    setErrorMsg(null);
    try {
      await onSelectProfile(profile.id, applyDefaultRadius);
      onClose();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Impossible de changer le profil cible.'
      );
    }
  };

  const handleSuggestionClick = (suggestion: {
    label: string;
    query: string;
    defaultRadiusKm: number;
  }) => {
    setCustomQuery(suggestion.query);
    setCustomName(suggestion.label);
    setCustomRadiusStr(String(suggestion.defaultRadiusKm));
    setErrorMsg(null);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedQuery = customQuery.trim();
    if (trimmedQuery.length < 2) {
      setErrorMsg(
        'Décrivez l’activité recherchée (ex: Pharmacies, Vétérinaires, Boulangeries…).'
      );
      return;
    }

    const parsedRadius = parseFloat(customRadiusStr.replace(',', '.'));
    if (
      customRadiusStr.trim() !== '' &&
      (!Number.isFinite(parsedRadius) || parsedRadius < 0.5 || parsedRadius > 50)
    ) {
      setErrorMsg('Le rayon conseillé doit être compris entre 0,5 et 50 km.');
      return;
    }

    const payload: CreateCustomProfilePayload = {
      query: trimmedQuery,
      ...(customName.trim() ? { name: customName.trim() } : {}),
      ...(Number.isFinite(parsedRadius)
        ? { defaultRadiusKm: Math.round(parsedRadius * 10) / 10 }
        : {}),
      activate: true,
    };

    try {
      await onCreateCustomProfile(payload);
      setCustomQuery('');
      setCustomName('');
      setCustomRadiusStr('8');
      onClose();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Impossible de créer ce profil cible personnalisé.'
      );
    }
  };

  const renderProfileCard = (profile: TargetProfile) => {
    const isActive = profile.id === activeProfile.id;
    const isDeletingThis = deletingProfileId === profile.id;

    return (
      <div
        key={profile.id}
        onClick={() => void handleCardSelect(profile)}
        className={`group relative rounded-xl border p-3.5 transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
          isActive
            ? 'bg-emerald-950/30 border-emerald-500 shadow-lg shadow-emerald-950/30'
            : 'bg-zinc-900/70 hover:bg-zinc-900 border-zinc-800 hover:border-zinc-700'
        } ${isBusy && !isActive ? 'opacity-70' : ''}`}
      >
        <div className="space-y-2">
          {/* Card Header */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <div
                className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                  isActive
                    ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                    : 'bg-zinc-950 border-zinc-800 text-emerald-400 group-hover:border-zinc-700'
                }`}
              >
                <ProfileIcon iconName={profile.icon} className="w-4 h-4" />
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h3 className="text-xs font-bold text-zinc-100 leading-snug">
                    {profile.name}
                  </h3>
                  {profile.isCustom && (
                    <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/35">
                      Personnalisé
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-zinc-400 mt-0.5 leading-snug line-clamp-2">
                  {profile.description}
                </p>
              </div>
            </div>

            {/* Active Check OR Delete Custom */}
            <div
              className="flex items-center gap-1 shrink-0"
              onClick={(e) => e.stopPropagation()}
            >
              {isActive ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500 text-zinc-950">
                  <Check className="w-3 h-3" />
                  Actif
                </span>
              ) : profile.isCustom && onDeleteCustomProfile ? (
                confirmDeleteId === profile.id ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={isDeletingThis}
                      onClick={() => {
                        setConfirmDeleteId(null);
                        void onDeleteCustomProfile(profile.id);
                      }}
                      className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-600 hover:bg-red-500 text-white cursor-pointer"
                    >
                      {isDeletingThis ? '…' : 'Suppr.'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="p-0.5 rounded text-zinc-400 hover:text-zinc-200 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(profile.id)}
                    className="p-1 rounded text-zinc-500 hover:text-red-400 hover:bg-zinc-800 transition-colors cursor-pointer"
                    title="Supprimer ce profil personnalisé"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )
              ) : null}
            </div>
          </div>

          {/* P1 / P2 / P3 Priority Badges Preview */}
          <div className="space-y-1 pt-1 border-t border-zinc-800/80">
            <div className="flex items-start gap-1.5 text-[10px]">
              <span
                className={`px-1.5 py-0.2 rounded font-bold border shrink-0 ${PRIORITY_META[1].badgeClass}`}
              >
                P1
              </span>
              <span className="text-zinc-300 truncate" title={profile.priorityLabels.p1}>
                {profile.priorityLabels.p1}
              </span>
            </div>
            <div className="flex items-start gap-1.5 text-[10px]">
              <span
                className={`px-1.5 py-0.2 rounded font-bold border shrink-0 ${PRIORITY_META[2].badgeClass}`}
              >
                P2
              </span>
              <span className="text-zinc-400 truncate" title={profile.priorityLabels.p2}>
                {profile.priorityLabels.p2}
              </span>
            </div>
            <div className="flex items-start gap-1.5 text-[10px]">
              <span
                className={`px-1.5 py-0.2 rounded font-bold border shrink-0 ${PRIORITY_META[3].badgeClass}`}
              >
                P3
              </span>
              <span className="text-zinc-500 truncate" title={profile.priorityLabels.p3}>
                {profile.priorityLabels.p3}
              </span>
            </div>
          </div>
        </div>

        {/* Footer: Recommended Radius */}
        <div className="flex items-center justify-between pt-1.5 border-t border-zinc-800/60 text-[10px]">
          <span className="inline-flex items-center gap-1 text-zinc-400">
            <Radar className="w-3 h-3 text-emerald-400" />
            Rayon conseillé :{' '}
            <strong className="text-zinc-200">{profile.defaultRadiusKm} km</strong>
          </span>
          <span className="text-emerald-400 font-semibold group-hover:underline">
            {isActive ? 'Profil en cours' : 'Activer →'}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div
      className="no-print fixed inset-0 z-[850] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] rounded-2xl bg-zinc-950 border border-zinc-800 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-zinc-800 bg-zinc-900/75 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
              <Target className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-zinc-100">
                Type de Cible de Prospection — Our0b0r0s
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                Chaque cible possède sa propre base locale de prospects, ses
                tournées mémorisées et ses règles P1 / P2 / P3.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer shrink-0"
            title="Fermer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {errorMsg && (
            <div className="rounded-lg bg-red-500/15 border border-red-500/40 px-3 py-2 text-xs text-red-200">
              {errorMsg}
            </div>
          )}

          {/* Auto-radius option */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-zinc-900/80 border border-zinc-800 px-3.5 py-2.5">
            <label className="flex items-center gap-2.5 text-xs text-zinc-200 font-medium cursor-pointer select-none">
              <input
                type="checkbox"
                checked={applyDefaultRadius}
                onChange={(e) => setApplyDefaultRadius(e.target.checked)}
                className="rounded border-zinc-600 bg-zinc-900 text-emerald-500 focus:ring-emerald-500 cursor-pointer"
              />
              Adapter automatiquement le rayon au profil sélectionné (ex: 10 km
              pour Grandes surfaces)
            </label>
            <span className="text-[11px] text-zinc-400">
              Rayon actuel :{' '}
              <strong className="text-emerald-300">{currentRadiusKm} km</strong>
            </span>
          </div>

          {/* Preconfigured Profiles Grid */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Profils métiers préconfigurés ({presetProfiles.length})
              </h3>
              {isSwitching && (
                <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300 font-medium">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Bascule du profil en cours…
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {presetProfiles.map(renderProfileCard)}
            </div>
          </div>

          {/* User Custom Profiles (if any) */}
          {customProfiles.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-sky-400">
                Vos cibles personnalisées ({customProfiles.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {customProfiles.map(renderProfileCard)}
              </div>
            </div>
          )}

          {/* Create Custom Target Profile Form */}
          <form
            onSubmit={(e) => void handleCreateSubmit(e)}
            className="rounded-2xl bg-gradient-to-b from-zinc-900/90 to-zinc-950 border border-emerald-500/35 p-4 space-y-3.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                  <Wand2 className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-zinc-100">
                    Créer une « Cible personnalisée » (activité libre)
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Saisissez n&apos;importe quel métier ou secteur : Our0b0r0s
                    résout automatiquement les codes NAF, tags OpenStreetMap et
                    règles P1/P2/P3.
                  </p>
                </div>
              </div>
            </div>

            {/* Quick Clickable Suggestions */}
            <div className="space-y-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Suggestions rapides :
              </span>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_CUSTOM_SUGGESTIONS.map((s) => {
                  const isMatch =
                    customQuery.trim().toLowerCase() === s.query.toLowerCase();
                  return (
                    <button
                      key={s.label}
                      type="button"
                      onClick={() => handleSuggestionClick(s)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                        isMatch
                          ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/60'
                          : 'bg-zinc-950 hover:bg-zinc-800 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                      }`}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Free Query + Optional Name & Radius */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-6 space-y-1">
                <label
                  htmlFor="custom-profile-query"
                  className="block text-[11px] font-semibold text-zinc-200"
                >
                  Activité / Secteur ciblé <span className="text-red-400">*</span>
                </label>
                <input
                  id="custom-profile-query"
                  type="text"
                  value={customQuery}
                  onChange={(e) => setCustomQuery(e.target.value)}
                  placeholder="Ex: Pharmacies, Vétérinaires, Crèches et écoles, Imprimeries…"
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-700 focus:border-emerald-500 focus:outline-none px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500"
                />
              </div>

              <div className="sm:col-span-4 space-y-1">
                <label
                  htmlFor="custom-profile-name"
                  className="block text-[11px] font-semibold text-zinc-300"
                >
                  Nom du profil <span className="text-zinc-500">(optionnel)</span>
                </label>
                <input
                  id="custom-profile-name"
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="Auto si vide"
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-700 focus:border-emerald-500 focus:outline-none px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <label
                  htmlFor="custom-profile-radius"
                  className="block text-[11px] font-semibold text-zinc-300"
                >
                  Rayon (km)
                </label>
                <input
                  id="custom-profile-radius"
                  type="number"
                  min={0.5}
                  max={50}
                  step={0.5}
                  value={customRadiusStr}
                  onChange={(e) => setCustomRadiusStr(e.target.value)}
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-700 focus:border-emerald-500 focus:outline-none px-2.5 py-2 text-xs text-zinc-100"
                />
              </div>
            </div>

            <div className="flex items-center justify-end pt-1">
              <button
                type="submit"
                disabled={isBusy || customQuery.trim().length < 2}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white shadow-lg shadow-emerald-950/50 transition-colors cursor-pointer"
              >
                {isCreating ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Création &amp; Résolution NAF/OSM…
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    Créer &amp; Activer cette cible
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
