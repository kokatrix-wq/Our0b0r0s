'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, MapPin, PlusCircle, Search, X } from 'lucide-react';
import type {
  CreateProspectPayload,
  Priority,
  TargetProfile,
} from '@/types';
import { PRIORITY_META } from './ui-helpers';

export interface AddProspectModalProps {
  isOpen: boolean;
  activeProfile: TargetProfile;
  initialLat: number;
  initialLng: number;
  openedFromMapClick: boolean;
  isSubmitting: boolean;
  onClose: () => void;
  onCreateProspect: (
    payload: CreateProspectPayload,
    addToActiveTour: boolean
  ) => Promise<void>;
}

interface CategorySuggestion {
  label: string;
  defaultPriority: Priority;
}

const PROFILE_CATEGORY_SUGGESTIONS: Record<string, CategorySuggestion[]> = {
  'sante-sport': [
    { label: 'Diététicien', defaultPriority: 1 },
    { label: 'Salle de sport', defaultPriority: 1 },
    { label: 'Coach sportif', defaultPriority: 1 },
    { label: 'MSP / Centre de santé', defaultPriority: 1 },
    { label: 'Kinésithérapeute', defaultPriority: 2 },
    { label: 'Ostéopathe', defaultPriority: 2 },
    { label: 'Médecin', defaultPriority: 2 },
    { label: 'Bien-être', defaultPriority: 3 },
  ],
  'grandes-surfaces': [
    { label: 'Hypermarché', defaultPriority: 1 },
    { label: 'Supermarché', defaultPriority: 1 },
    { label: 'Supérette', defaultPriority: 2 },
    { label: 'Magasin bio', defaultPriority: 2 },
    { label: 'Épicerie', defaultPriority: 2 },
    { label: 'Boulangerie', defaultPriority: 3 },
    { label: 'Boucherie', defaultPriority: 3 },
    { label: 'Primeur', defaultPriority: 3 },
  ],
  'commerces-proximite': [
    { label: 'Boulangerie / Pâtisserie', defaultPriority: 1 },
    { label: 'Coiffeur / Barbier', defaultPriority: 1 },
    { label: 'Fleuriste', defaultPriority: 1 },
    { label: 'Opticien', defaultPriority: 2 },
    { label: 'Librairie / Presse', defaultPriority: 2 },
    { label: 'Caviste', defaultPriority: 2 },
    { label: 'Pharmacie', defaultPriority: 2 },
    { label: 'Boutique indépendante', defaultPriority: 3 },
  ],
  'chr-restauration': [
    { label: 'Restaurant', defaultPriority: 1 },
    { label: 'Brasserie', defaultPriority: 1 },
    { label: 'Hôtel', defaultPriority: 1 },
    { label: 'Restauration rapide', defaultPriority: 2 },
    { label: 'Traiteur', defaultPriority: 2 },
    { label: 'Café / Bar', defaultPriority: 2 },
    { label: 'Salon de thé', defaultPriority: 3 },
    { label: 'Food-truck / Snack', defaultPriority: 3 },
  ],
  'auto-mobilite': [
    { label: 'Garage automobile', defaultPriority: 1 },
    { label: 'Concessionnaire', defaultPriority: 1 },
    { label: 'Contrôle technique', defaultPriority: 2 },
    { label: 'Carrosserie', defaultPriority: 2 },
    { label: 'Atelier vélo', defaultPriority: 2 },
    { label: 'Station de lavage', defaultPriority: 3 },
    { label: 'Auto-école', defaultPriority: 3 },
    { label: 'Location véhicules', defaultPriority: 3 },
  ],
  'b2b-bureaux': [
    { label: 'Agence immobilière', defaultPriority: 1 },
    { label: 'Cabinet comptable', defaultPriority: 1 },
    { label: 'Agence de communication', defaultPriority: 1 },
    { label: "Cabinet d'avocats", defaultPriority: 2 },
    { label: "Architecte / Bureau d'études", defaultPriority: 2 },
    { label: "Coworking / Centre d'affaires", defaultPriority: 2 },
    { label: 'Assurance / Courtier', defaultPriority: 3 },
    { label: 'Société de services B2B', defaultPriority: 3 },
  ],
  'beaute-bien-etre': [
    { label: 'Institut de beauté', defaultPriority: 1 },
    { label: 'Salon de coiffure', defaultPriority: 1 },
    { label: 'Spa / Hammam', defaultPriority: 1 },
    { label: 'Onglerie', defaultPriority: 2 },
    { label: 'Studio Yoga / Pilates', defaultPriority: 2 },
    { label: 'Salon de massage', defaultPriority: 2 },
    { label: 'Barbier', defaultPriority: 3 },
    { label: 'Parfumerie', defaultPriority: 3 },
  ],
};

function getSuggestionsForProfile(profile: TargetProfile): CategorySuggestion[] {
  const preset = PROFILE_CATEGORY_SUGGESTIONS[profile.id];
  if (preset && preset.length > 0) {
    return preset;
  }

  const baseLabel = profile.customQuery?.trim() || profile.name.trim();
  const list: CategorySuggestion[] = [
    { label: baseLabel, defaultPriority: 1 },
    { label: profile.priorityLabels.p1, defaultPriority: 1 },
    { label: profile.priorityLabels.p2, defaultPriority: 2 },
    { label: profile.priorityLabels.p3, defaultPriority: 3 },
  ];

  const deduped: CategorySuggestion[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const clean = item.label.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push({ label: clean, defaultPriority: item.defaultPriority });
  }
  return deduped;
}

interface BanGeoResponse {
  features?: {
    geometry?: {
      coordinates?: [number, number];
    };
    properties?: {
      label?: string;
    };
  }[];
}

export default function AddProspectModal({
  isOpen,
  activeProfile,
  initialLat,
  initialLng,
  openedFromMapClick,
  isSubmitting,
  onClose,
  onCreateProspect,
}: AddProspectModalProps) {
  const categorySuggestions = useMemo(
    () => getSuggestionsForProfile(activeProfile),
    [activeProfile]
  );

  const [name, setName] = useState<string>('');
  const [category, setCategory] = useState<string>(
    categorySuggestions[0]?.label || activeProfile.name
  );
  const [priority, setPriority] = useState<Priority>(1);
  const [priorityTouched, setPriorityTouched] = useState<boolean>(false);
  const [address, setAddress] = useState<string>('');
  const [latStr, setLatStr] = useState<string>(initialLat.toFixed(6));
  const [lngStr, setLngStr] = useState<string>(initialLng.toFixed(6));
  const [coordsAdjusted, setCoordsAdjusted] = useState<boolean>(false);
  const [phone, setPhone] = useState<string>('');
  const [website, setWebsite] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [addToTour, setAddToTour] = useState<boolean>(true);
  const [isGeocodingAddr, setIsGeocodingAddr] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setName('');
      setCategory(categorySuggestions[0]?.label || activeProfile.name);
      setPriority(categorySuggestions[0]?.defaultPriority || 1);
      setPriorityTouched(false);
      setAddress('');
      setLatStr(initialLat.toFixed(6));
      setLngStr(initialLng.toFixed(6));
      setCoordsAdjusted(openedFromMapClick);
      setPhone('');
      setWebsite('');
      setNotes('');
      setAddToTour(true);
      setErrorMsg(null);
    }
  }, [
    isOpen,
    initialLat,
    initialLng,
    openedFromMapClick,
    categorySuggestions,
    activeProfile.name,
  ]);

  if (!isOpen) return null;

  const handleSelectCategoryChip = (
    chipLabel: string,
    defaultPrio: Priority
  ) => {
    setCategory(chipLabel);
    if (!priorityTouched) {
      setPriority(defaultPrio);
    }
  };

  const geocodeTypedAddress = async (
    addrQuery: string
  ): Promise<{ lat: number; lng: number; label: string } | null> => {
    const q = addrQuery.trim();
    if (!q) return null;
    try {
      const res = await fetch(
        `https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(
          q
        )}&limit=1`
      );
      if (!res.ok) return null;
      const data = (await res.json()) as BanGeoResponse;
      const first = data.features?.[0];
      const coords = first?.geometry?.coordinates;
      if (coords && coords.length >= 2) {
        return {
          lng: coords[0],
          lat: coords[1],
          label: first?.properties?.label || q,
        };
      }
      return null;
    } catch {
      return null;
    }
  };

  const handleLocateAddressClick = async () => {
    if (!address.trim()) return;
    setIsGeocodingAddr(true);
    setErrorMsg(null);
    const geo = await geocodeTypedAddress(address);
    setIsGeocodingAddr(false);
    if (geo) {
      setLatStr(geo.lat.toFixed(6));
      setLngStr(geo.lng.toFixed(6));
      setAddress(geo.label);
      setCoordsAdjusted(true);
    } else {
      setErrorMsg(
        "Adresse introuvable via l'API Adresse. Vérifiez l'orthographe ou ajustez Lat/Lng."
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedName = name.trim();
    const trimmedCategory = category.trim();
    if (!trimmedName) {
      setErrorMsg("Veuillez saisir le nom de l'enseigne ou du contact.");
      return;
    }
    if (!trimmedCategory) {
      setErrorMsg('Veuillez renseigner une catégorie.');
      return;
    }

    let finalLat = parseFloat(latStr.replace(',', '.'));
    let finalLng = parseFloat(lngStr.replace(',', '.'));
    let finalAddress = address.trim();

    if (!coordsAdjusted && finalAddress.length > 3) {
      setIsGeocodingAddr(true);
      const geo = await geocodeTypedAddress(finalAddress);
      setIsGeocodingAddr(false);
      if (geo) {
        finalLat = geo.lat;
        finalLng = geo.lng;
        finalAddress = geo.label;
      }
    }

    if (!Number.isFinite(finalLat) || !Number.isFinite(finalLng)) {
      setErrorMsg('Coordonnées GPS invalides.');
      return;
    }

    const payload: CreateProspectPayload = {
      name: trimmedName,
      category: trimmedCategory,
      priority,
      lat: finalLat,
      lng: finalLng,
      profileId: activeProfile.id,
      ...(finalAddress ? { address: finalAddress } : {}),
      ...(phone.trim() ? { phone: phone.trim() } : {}),
      ...(website.trim() ? { website: website.trim() } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };

    try {
      await onCreateProspect(payload, addToTour);
      onClose();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Erreur lors de l'ajout du prospect."
      );
    }
  };

  const priorityLabelMap: Record<Priority, string> = {
    1: activeProfile.priorityLabels.p1,
    2: activeProfile.priorityLabels.p2,
    3: activeProfile.priorityLabels.p3,
  };

  return (
    <div
      className="no-print fixed inset-0 z-[850] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[92vh] rounded-2xl bg-zinc-950 border border-zinc-800 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-zinc-800 bg-zinc-900/70 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <PlusCircle className="w-4 h-4 text-emerald-400" />
            <div>
              <h2 className="text-sm font-bold text-zinc-100">
                Ajouter un lieu — {activeProfile.name}
              </h2>
              <p className="text-[11px] text-zinc-400">
                {openedFromMapClick
                  ? 'Point GPS pré-rempli depuis votre clic carte (géocodage inverse auto si adresse vide).'
                  : 'Saisissez une adresse ou utilisez les coordonnées du centre de la carte.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 overflow-y-auto p-5 space-y-4"
        >
          {errorMsg && (
            <div className="rounded-lg bg-red-500/15 border border-red-500/40 px-3 py-2 text-xs text-red-200">
              {errorMsg}
            </div>
          )}

          {/* Name */}
          <div className="space-y-1">
            <label
              htmlFor="add-prospect-name"
              className="block text-xs font-semibold text-zinc-200"
            >
              Nom du lieu / Enseigne / Contact{' '}
              <span className="text-red-400">*</span>
            </label>
            <input
              id="add-prospect-name"
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={`Ex: ${categorySuggestions[0]?.label || 'Établissement'}…`}
              className="w-full rounded-lg bg-zinc-900 border border-zinc-700 focus:border-emerald-500 focus:outline-none px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500"
            />
          </div>

          {/* Category Chips + Input */}
          <div className="space-y-1.5">
            <label
              htmlFor="add-prospect-category"
              className="block text-xs font-semibold text-zinc-200"
            >
              Catégorie <span className="text-red-400">*</span>
            </label>
            <div className="flex flex-wrap gap-1.5">
              {categorySuggestions.map((chip) => {
                const active =
                  category.trim().toLowerCase() === chip.label.toLowerCase();
                return (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() =>
                      handleSelectCategoryChip(chip.label, chip.defaultPriority)
                    }
                    className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/60'
                        : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
            <input
              id="add-prospect-category"
              type="text"
              required
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Ou saisir une catégorie libre…"
              className="w-full rounded-lg bg-zinc-900 border border-zinc-700 focus:border-emerald-500 focus:outline-none px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500"
            />
          </div>

          {/* Priority Selector */}
          <div className="space-y-1">
            <span className="block text-xs font-semibold text-zinc-200">
              Priorité commerciale ({activeProfile.name})
            </span>
            <div className="grid grid-cols-3 gap-2">
              {([1, 2, 3] as Priority[]).map((prio) => {
                const active = priority === prio;
                const meta = PRIORITY_META[prio];
                return (
                  <button
                    key={prio}
                    type="button"
                    title={priorityLabelMap[prio]}
                    onClick={() => {
                      setPriority(prio);
                      setPriorityTouched(true);
                    }}
                    className={`flex flex-col items-center justify-center gap-0.5 py-2 px-2 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                      active
                        ? meta.activePillClass
                        : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className={`w-2.5 h-2.5 rounded-full ${meta.dotClass}`}
                      />
                      {meta.label}
                    </span>
                    <span className="text-[9px] font-normal text-zinc-400 truncate max-w-full">
                      {priorityLabelMap[prio]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Address + Optional Locate Button */}
          <div className="space-y-1">
            <label
              htmlFor="add-prospect-address"
              className="block text-xs font-semibold text-zinc-200"
            >
              Adresse{' '}
              <span className="font-normal text-zinc-500">
                (optionnelle si clic carte — géocodage inverse auto)
              </span>
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id="add-prospect-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Laisser vide pour récupérer l'adresse exacte du point GPS, ou saisir…"
                className="flex-1 rounded-lg bg-zinc-900 border border-zinc-700 focus:border-emerald-500 focus:outline-none px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500"
              />
              {address.trim().length > 3 && (
                <button
                  type="button"
                  disabled={isGeocodingAddr}
                  onClick={() => void handleLocateAddressClick()}
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-emerald-300 border border-zinc-700 shrink-0 cursor-pointer"
                  title="Géocoder cette adresse pour mettre à jour Latitude / Longitude"
                >
                  {isGeocodingAddr ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  Localiser
                </button>
              )}
            </div>
          </div>

          {/* GPS Coordinates */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="add-prospect-lat"
                className="flex items-center gap-1 text-[11px] font-medium text-zinc-400"
              >
                <MapPin className="w-3 h-3 text-emerald-400" />
                Latitude
              </label>
              <input
                id="add-prospect-lat"
                type="text"
                value={latStr}
                onChange={(e) => {
                  setLatStr(e.target.value);
                  setCoordsAdjusted(true);
                }}
                className="w-full rounded-lg bg-zinc-900/80 border border-zinc-800 focus:border-emerald-500 focus:outline-none px-2.5 py-1.5 text-xs font-mono text-zinc-200"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="add-prospect-lng"
                className="flex items-center gap-1 text-[11px] font-medium text-zinc-400"
              >
                <MapPin className="w-3 h-3 text-emerald-400" />
                Longitude
              </label>
              <input
                id="add-prospect-lng"
                type="text"
                value={lngStr}
                onChange={(e) => {
                  setLngStr(e.target.value);
                  setCoordsAdjusted(true);
                }}
                className="w-full rounded-lg bg-zinc-900/80 border border-zinc-800 focus:border-emerald-500 focus:outline-none px-2.5 py-1.5 text-xs font-mono text-zinc-200"
              />
            </div>
          </div>

          {/* Phone & Website */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="add-prospect-phone"
                className="block text-xs font-semibold text-zinc-300"
              >
                Téléphone
              </label>
              <input
                id="add-prospect-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="01 48 … / 06 …"
                className="w-full rounded-lg bg-zinc-900 border border-zinc-700 focus:border-emerald-500 focus:outline-none px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="add-prospect-website"
                className="block text-xs font-semibold text-zinc-300"
              >
                Site web
              </label>
              <input
                id="add-prospect-website"
                type="text"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://…"
                className="w-full rounded-lg bg-zinc-900 border border-zinc-700 focus:border-emerald-500 focus:outline-none px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500"
              />
            </div>
          </div>

          {/* Notes */}
          <div className="space-y-1">
            <label
              htmlFor="add-prospect-notes"
              className="block text-xs font-semibold text-zinc-300"
            >
              Notes initiales
            </label>
            <textarea
              id="add-prospect-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Repéré en passant, vitrine visible sur rue, nom du responsable…"
              className="w-full rounded-lg bg-zinc-900 border border-zinc-700 focus:border-emerald-500 focus:outline-none px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 resize-y"
            />
          </div>

          {/* Option: Add directly to active tour */}
          <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-emerald-950/30 border border-emerald-500/35 text-xs text-emerald-200 font-medium cursor-pointer select-none">
            <input
              type="checkbox"
              checked={addToTour}
              onChange={(e) => setAddToTour(e.target.checked)}
              className="rounded border-emerald-600 bg-zinc-900 text-emerald-500 focus:ring-emerald-500 cursor-pointer"
            />
            Ajouter directement ce bâtiment à ma tournée en cours
          </label>

          {/* Submit Footer */}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={isSubmitting || isGeocodingAddr}
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={isSubmitting || isGeocodingAddr}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-950/50 transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSubmitting || isGeocodingAddr ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Ajout en cours…
                </>
              ) : (
                <>
                  <PlusCircle className="w-3.5 h-3.5" />
                  Créer ce lieu
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
