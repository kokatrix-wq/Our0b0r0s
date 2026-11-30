'use client';

import React, { useEffect, useState } from 'react';
import {
  Bike,
  Car,
  CheckCircle2,
  Download,
  Footprints,
  Home,
  KeyRound,
  Loader2,
  Save,
  Settings,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  BackupExportData,
  EnvKeyStatus,
  Prospect,
  SavedTour,
  UpdateSettingsPayload,
} from '@/types';
import { TRANSPORT_MODE_META } from './ui-helpers';

export interface SettingsModalProps {
  isOpen: boolean;
  settings: AppSettings;
  envStatus: EnvKeyStatus;
  prospects: Prospect[];
  tours: SavedTour[];
  isSaving: boolean;
  onClose: () => void;
  onSaveSettings: (payload: UpdateSettingsPayload) => Promise<void>;
  onExportSuccess: (filename: string) => void;
}

export default function SettingsModal({
  isOpen,
  settings,
  envStatus,
  prospects,
  tours,
  isSaving,
  onClose,
  onSaveSettings,
  onExportSuccess,
}: SettingsModalProps) {
  const [homeAddress, setHomeAddress] = useState<string>(settings.homeAddress);
  const [radiusKm, setRadiusKm] = useState<string>(String(settings.radiusKm));
  const [stopDurationMin, setStopDurationMin] = useState<string>(
    String(settings.stopDurationMin)
  );
  const [walkSpeedStr, setWalkSpeedStr] = useState<string>(
    String(
      settings.speedsKmH?.['foot-walking'] ??
        settings.walkingPaceKmH ??
        TRANSPORT_MODE_META['foot-walking'].defaultSpeed
    )
  );
  const [bikeSpeedStr, setBikeSpeedStr] = useState<string>(
    String(
      settings.speedsKmH?.['cycling-regular'] ??
        TRANSPORT_MODE_META['cycling-regular'].defaultSpeed
    )
  );
  const [carSpeedStr, setCarSpeedStr] = useState<string>(
    String(
      settings.speedsKmH?.['driving-car'] ??
        TRANSPORT_MODE_META['driving-car'].defaultSpeed
    )
  );
  const [useOrsCarDuration, setUseOrsCarDuration] = useState<boolean>(
    settings.useOrsCarDuration ?? true
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setHomeAddress(settings.homeAddress);
      setRadiusKm(String(settings.radiusKm));
      setStopDurationMin(String(settings.stopDurationMin));
      setWalkSpeedStr(
        String(
          settings.speedsKmH?.['foot-walking'] ??
            settings.walkingPaceKmH ??
            TRANSPORT_MODE_META['foot-walking'].defaultSpeed
        )
      );
      setBikeSpeedStr(
        String(
          settings.speedsKmH?.['cycling-regular'] ??
            TRANSPORT_MODE_META['cycling-regular'].defaultSpeed
        )
      );
      setCarSpeedStr(
        String(
          settings.speedsKmH?.['driving-car'] ??
            TRANSPORT_MODE_META['driving-car'].defaultSpeed
        )
      );
      setUseOrsCarDuration(settings.useOrsCarDuration ?? true);
      setErrorMsg(null);
    }
  }, [isOpen, settings]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedAddr = homeAddress.trim();
    if (!trimmedAddr) {
      setErrorMsg("Veuillez renseigner l'adresse du domicile.");
      return;
    }

    const parsedRadius = parseFloat(radiusKm.replace(',', '.'));
    const parsedStop = parseFloat(stopDurationMin.replace(',', '.'));
    const parsedWalk = parseFloat(walkSpeedStr.replace(',', '.'));
    const parsedBike = parseFloat(bikeSpeedStr.replace(',', '.'));
    const parsedCar = parseFloat(carSpeedStr.replace(',', '.'));

    if (!Number.isFinite(parsedRadius) || parsedRadius < 0.5 || parsedRadius > 50) {
      setErrorMsg('Le rayon doit être compris entre 0,5 km et 50 km.');
      return;
    }
    if (!Number.isFinite(parsedWalk) || parsedWalk < 3.0 || parsedWalk > 9.0) {
      setErrorMsg("L'allure de marche doit être comprise entre 3,0 et 9,0 km/h.");
      return;
    }
    if (!Number.isFinite(parsedBike) || parsedBike < 10 || parsedBike > 35) {
      setErrorMsg('La vitesse à vélo doit être comprise entre 10 et 35 km/h.');
      return;
    }
    if (!Number.isFinite(parsedCar) || parsedCar < 15 || parsedCar > 90) {
      setErrorMsg(
        'La vitesse moyenne auto doit être comprise entre 15 et 90 km/h.'
      );
      return;
    }
    if (!Number.isFinite(parsedStop) || parsedStop < 0 || parsedStop > 60) {
      setErrorMsg("Le temps d'arrêt moyen doit être compris entre 0 et 60 min.");
      return;
    }

    const walkRounded = Math.round(parsedWalk * 10) / 10;
    const bikeRounded = Math.round(parsedBike * 10) / 10;
    const carRounded = Math.round(parsedCar * 10) / 10;

    try {
      await onSaveSettings({
        homeAddress: trimmedAddr,
        radiusKm: Math.round(parsedRadius * 10) / 10,
        speedsKmH: {
          'foot-walking': walkRounded,
          'cycling-regular': bikeRounded,
          'driving-car': carRounded,
        },
        walkingPaceKmH: walkRounded,
        useOrsCarDuration,
        stopDurationMin: Math.round(parsedStop),
      });
      onClose();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Impossible de sauvegarder les paramètres.'
      );
    }
  };

  const handleExportJsonBackup = () => {
    const today = new Date().toISOString().slice(0, 10);
    const filename = `our0b0r0s-backup-${today}.json`;

    const backupData: BackupExportData = {
      exportedAt: new Date().toISOString(),
      version: '1.0.0',
      appName: 'Our0b0r0s',
      activeProfileId: settings.activeProfileId,
      settings,
      prospects,
      tours,
    };

    const blob = new Blob([JSON.stringify(backupData, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    onExportSuccess(filename);
  };

  return (
    <div
      className="no-print fixed inset-0 z-[850] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] rounded-2xl bg-zinc-950 border border-zinc-800 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-zinc-800 bg-zinc-900/70 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-bold text-zinc-100">
              Paramètres Our0b0r0s &amp; Sauvegarde Locale
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 overflow-y-auto p-5 space-y-5"
        >
          {errorMsg && (
            <div className="rounded-lg bg-red-500/15 border border-red-500/40 px-3 py-2 text-xs text-red-200">
              {errorMsg}
            </div>
          )}

          {/* Home Address */}
          <div className="space-y-1.5">
            <label
              htmlFor="settings-home-address"
              className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200"
            >
              <Home className="w-3.5 h-3.5 text-emerald-400" />
              Adresse du domicile (Départ &amp; Retour des tournées)
            </label>
            <input
              id="settings-home-address"
              type="text"
              value={homeAddress}
              onChange={(e) => setHomeAddress(e.target.value)}
              placeholder="Ex: 52 Avenue du Bac, 94210 La Varenne-Saint-Hilaire"
              className="w-full rounded-lg bg-zinc-900 border border-zinc-700 focus:border-emerald-500 focus:outline-none px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500"
            />
            <p className="text-[11px] text-zinc-500">
              Géocodée automatiquement via l&apos;API Adresse (data.gouv.fr).
              Coordonnées actuelles : {settings.homeLat.toFixed(5)},{' '}
              {settings.homeLng.toFixed(5)}
            </p>
          </div>

          {/* Sector Radius & Stop Duration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="settings-radius"
                className="block text-xs font-semibold text-zinc-300"
              >
                Rayon secteur (0,5 à 50 km)
              </label>
              <input
                id="settings-radius"
                type="number"
                step={0.5}
                min={0.5}
                max={50}
                value={radiusKm}
                onChange={(e) => setRadiusKm(e.target.value)}
                className="w-full rounded-lg bg-zinc-900 border border-zinc-700 focus:border-emerald-500 focus:outline-none px-3 py-2 text-xs text-zinc-100"
              />
              <span className="text-[10px] text-zinc-500">
                Défaut : 5 km (jusqu&apos;à 50 km en voiture)
              </span>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="settings-stop-duration"
                className="block text-xs font-semibold text-zinc-300"
              >
                Temps moyen par arrêt (min)
              </label>
              <input
                id="settings-stop-duration"
                type="number"
                step={1}
                min={0}
                max={60}
                value={stopDurationMin}
                onChange={(e) => setStopDurationMin(e.target.value)}
                className="w-full rounded-lg bg-zinc-900 border border-zinc-700 focus:border-emerald-500 focus:outline-none px-3 py-2 text-xs text-zinc-100"
              />
              <span className="text-[10px] text-zinc-500">Défaut : 4 min</span>
            </div>
          </div>

          {/* Multimodal Speeds + Car ORS Duration Option */}
          <div className="rounded-xl bg-zinc-900/60 border border-zinc-800 p-3.5 space-y-3">
            <div className="text-xs font-semibold text-zinc-200">
              Vitesses par mode de transport
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="settings-speed-walk"
                  className="flex items-center gap-1.5 text-xs font-medium text-zinc-300"
                >
                  <Footprints className="w-3.5 h-3.5 text-emerald-400" />
                  Marche (km/h)
                </label>
                <input
                  id="settings-speed-walk"
                  type="number"
                  step={0.1}
                  min={3.0}
                  max={9.0}
                  value={walkSpeedStr}
                  onChange={(e) => setWalkSpeedStr(e.target.value)}
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-700 focus:border-emerald-500 focus:outline-none px-3 py-2 text-xs text-zinc-100"
                />
                <span className="text-[10px] text-zinc-500">
                  3,0 à 9,0 (défaut 5,5)
                </span>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="settings-speed-bike"
                  className="flex items-center gap-1.5 text-xs font-medium text-zinc-300"
                >
                  <Bike className="w-3.5 h-3.5 text-emerald-400" />
                  Vélo (km/h)
                </label>
                <input
                  id="settings-speed-bike"
                  type="number"
                  step={0.5}
                  min={10}
                  max={35}
                  value={bikeSpeedStr}
                  onChange={(e) => setBikeSpeedStr(e.target.value)}
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-700 focus:border-emerald-500 focus:outline-none px-3 py-2 text-xs text-zinc-100"
                />
                <span className="text-[10px] text-zinc-500">
                  10 à 35 (défaut 18)
                </span>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="settings-speed-car"
                  className="flex items-center gap-1.5 text-xs font-medium text-zinc-300"
                >
                  <Car className="w-3.5 h-3.5 text-emerald-400" />
                  Voiture (km/h)
                </label>
                <input
                  id="settings-speed-car"
                  type="number"
                  step={1}
                  min={15}
                  max={90}
                  value={carSpeedStr}
                  onChange={(e) => setCarSpeedStr(e.target.value)}
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-700 focus:border-emerald-500 focus:outline-none px-3 py-2 text-xs text-zinc-100"
                />
                <span className="text-[10px] text-zinc-500">
                  15 à 90 (défaut 35)
                </span>
              </div>
            </div>

            <label className="flex items-center gap-2.5 pt-1 text-xs text-zinc-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={useOrsCarDuration}
                onChange={(e) => setUseOrsCarDuration(e.target.checked)}
                className="rounded border-zinc-700 bg-zinc-950 text-emerald-500 focus:ring-emerald-500 cursor-pointer"
              />
              En voiture, utiliser la durée routière ORS réelle (axes &amp;
              limites de vitesse) lorsque disponible
            </label>
          </div>

          {/* Environment API Keys Status */}
          <div className="rounded-xl bg-zinc-900/80 border border-zinc-800 p-3.5 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
              <KeyRound className="w-3.5 h-3.5 text-emerald-400" />
              Statut des connecteurs API (.env.local)
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <code className="font-mono text-[11px] text-zinc-300">
                  ORS_API_KEY
                </code>
                {envStatus.orsConfigured ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">
                    <CheckCircle2 className="w-3 h-3" />
                    Actif (Tracés rues/routes + D+/D-)
                  </span>
                ) : (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/40">
                    Mode secours local (2-opt)
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between gap-2">
                <code className="font-mono text-[11px] text-zinc-300">
                  GOOGLE_PLACES_API_KEY
                </code>
                {envStatus.googlePlacesConfigured ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">
                    <CheckCircle2 className="w-3 h-3" />
                    Actif
                  </span>
                ) : (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-zinc-800 text-zinc-400 border border-zinc-700">
                    Optionnel (SIRENE + OSM actifs)
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Local Backup Export */}
          <div className="rounded-xl bg-zinc-900/50 border border-zinc-800 p-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-zinc-200">
                Sauvegarde complète (.JSON)
              </div>
              <div className="text-[11px] text-zinc-400">
                Exporte vos {prospects.length} lieux, notes et {tours.length}{' '}
                tournée{tours.length > 1 ? 's' : ''} (Our0b0r0s).
              </div>
            </div>

            <button
              type="button"
              onClick={handleExportJsonBackup}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700 transition-colors shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              Exporter sauvegarde (.JSON)
            </button>
          </div>

          {/* Footer Submit */}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
            >
              Fermer
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-950/50 transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Géocodage &amp; Sauvegarde…
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  Enregistrer les paramètres
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
