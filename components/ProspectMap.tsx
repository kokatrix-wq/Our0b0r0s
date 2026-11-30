'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Check,
  Compass,
  ExternalLink,
  Home,
  Layers,
  Loader2,
  MapPin,
  Plus,
  Radar,
  Sparkles,
  X,
} from 'lucide-react';
import type { AppSettings, BuildingGroup, TargetProfile } from '@/types';
import {
  formatKm,
  haversineDistanceKm,
  PRIORITY_META,
  STATUS_META,
} from './ui-helpers';

export type ActiveSidebarTab = 'explorer' | 'builder' | 'tours';
export type MapBasemap = 'osm' | 'voyager';

export interface PanTarget {
  lat: number;
  lng: number;
  seq: number;
}

export interface ProspectMapProps {
  settings: AppSettings;
  activeProfile: TargetProfile;
  /** Filtered buildings strictly synchronized with the right panel */
  buildings: BuildingGroup[];
  /** Full map of all buildings (for quick preview card / fitBounds resolution) */
  allBuildingsMap: Map<string, BuildingGroup>;
  totalProspectsCount: number;
  initialLoading: boolean;
  isSeeding: boolean;
  selectedBuildingKey: string | null;
  activeTab: ActiveSidebarTab;
  /** Ordered building keys shown with numbered halo (either active tour builder or selected saved tour) */
  numberedBuildingKeys: string[];
  /** Active tour builder keys (for quick +/- button in floating card) */
  builderBuildingKeys: string[];
  /** Polyline geometry [lat, lng][] currently displayed */
  displayedGeometry: [number, number][];
  /** Increment to trigger smooth fitBounds on displayedGeometry (or numbered stops + home) */
  fitBoundsSeq: number;
  /** Increment to recenter on home (e.g. after updating settings) */
  recenterHomeSeq: number;
  /** Explicit pan target when clicking a row in Explorer list */
  panTarget: PanTarget | null;
  onSelectBuilding: (buildingKey: string | null) => void;
  onToggleBuildingInTour: (buildingKey: string) => void;
  onOpenBuildingInExplorer: (buildingKey: string) => void;
  onMapRightClick: (lat: number, lng: number) => void;
  onMapCenterChange: (lat: number, lng: number) => void;
  onTriggerSeed: () => void;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const OSM_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTR =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

const CARTO_KEY = process.env.NEXT_PUBLIC_CARTO_API_KEY?.trim();
const VOYAGER_URL = CARTO_KEY
  ? `https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?api_key=${encodeURIComponent(CARTO_KEY)}`
  : 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
const VOYAGER_ATTR =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>';

function computeDynamicRingRadii(radiusKm: number): number[] {
  const safeRadius = Number.isFinite(radiusKm) && radiusKm > 0 ? radiusKm : 5;
  let candidates: number[];

  if (safeRadius <= 5) {
    candidates = [1, 2, 3, 5].filter((r) => r <= safeRadius + 0.01);
  } else if (safeRadius <= 10) {
    candidates = [2, 5, 8, 10].filter((r) => r <= safeRadius + 0.01);
  } else if (safeRadius <= 25) {
    candidates = [5, 10, 15, 25].filter((r) => r <= safeRadius + 0.01);
  } else {
    candidates = [
      Math.round(safeRadius * 0.25),
      Math.round(safeRadius * 0.5),
      Math.round(safeRadius * 0.75),
      safeRadius,
    ].filter((r) => r > 0);
  }

  if (!candidates.some((r) => Math.abs(r - safeRadius) < 0.05)) {
    candidates.push(safeRadius);
  }

  const deduped: number[] = [];
  for (const r of candidates.sort((a, b) => a - b)) {
    if (!deduped.some((existing) => Math.abs(existing - r) < 0.05)) {
      deduped.push(r);
    }
  }
  return deduped;
}

export default function ProspectMap({
  settings,
  activeProfile,
  buildings,
  allBuildingsMap,
  totalProspectsCount,
  initialLoading,
  isSeeding,
  selectedBuildingKey,
  activeTab,
  numberedBuildingKeys,
  builderBuildingKeys,
  displayedGeometry,
  fitBoundsSeq,
  recenterHomeSeq,
  panTarget,
  onSelectBuilding,
  onToggleBuildingInTour,
  onOpenBuildingInExplorer,
  onMapRightClick,
  onMapCenterChange,
  onTriggerSeed,
}: ProspectMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const ringsLayerRef = useRef<L.LayerGroup | null>(null);
  const homeLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const [showRings, setShowRings] = useState<boolean>(true);
  const [basemap, setBasemap] = useState<MapBasemap>('osm');

  // Keep latest callbacks in refs so Leaflet event listeners never go stale
  const callbacksRef = useRef({
    onSelectBuilding,
    onToggleBuildingInTour,
    onMapRightClick,
    onMapCenterChange,
  });
  callbacksRef.current = {
    onSelectBuilding,
    onToggleBuildingInTour,
    onMapRightClick,
    onMapCenterChange,
  };

  const numberedOrderMap = useMemo(() => {
    const map = new Map<string, number>();
    numberedBuildingKeys.forEach((k, idx) => {
      if (!map.has(k)) {
        map.set(k, idx + 1);
      }
    });
    return map;
  }, [numberedBuildingKeys]);

  const builderIndexMap = useMemo(() => {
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

  const ringRadii = useMemo(
    () => computeDynamicRingRadii(settings.radiusKm),
    [settings.radiusKm]
  );

  // 1. Initialize Leaflet map once with OpenStreetMap Standard tiles by default
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [settings.homeLat, settings.homeLng],
      zoom: 13,
      zoomControl: false,
      preferCanvas: false,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    const tileLayer = L.tileLayer(OSM_URL, {
      maxZoom: 19,
      attribution: OSM_ATTR,
    }).addTo(map);

    const ringsGroup = L.layerGroup().addTo(map);
    const routeGroup = L.layerGroup().addTo(map);
    const markersGroup = L.layerGroup().addTo(map);
    const homeGroup = L.layerGroup().addTo(map);

    map.on('contextmenu', (e: L.LeafletMouseEvent) => {
      callbacksRef.current.onMapRightClick(e.latlng.lat, e.latlng.lng);
    });

    map.on('moveend', () => {
      const c = map.getCenter();
      callbacksRef.current.onMapCenterChange(c.lat, c.lng);
    });

    mapRef.current = map;
    tileLayerRef.current = tileLayer;
    ringsLayerRef.current = ringsGroup;
    routeLayerRef.current = routeGroup;
    markersLayerRef.current = markersGroup;
    homeLayerRef.current = homeGroup;

    // Ensure proper sizing if flex container settles after mount
    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 120);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      ringsLayerRef.current = null;
      routeLayerRef.current = null;
      markersLayerRef.current = null;
      homeLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 1b. Swap Basemap Layer (OSM Standard <-> CartoDB Voyager) without resetting map state
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const nextLayer = L.tileLayer(
      basemap === 'voyager' ? VOYAGER_URL : OSM_URL,
      {
        maxZoom: 19,
        attribution: basemap === 'voyager' ? VOYAGER_ATTR : OSM_ATTR,
      }
    );
    nextLayer.addTo(map);
    nextLayer.bringToBack();
    tileLayerRef.current = nextLayer;
  }, [basemap]);

  // 2. Render Home Marker & Dynamic Concentric Distance Rings
  useEffect(() => {
    const ringsGroup = ringsLayerRef.current;
    const homeGroup = homeLayerRef.current;
    if (!ringsGroup || !homeGroup) return;

    ringsGroup.clearLayers();
    homeGroup.clearLayers();

    const { homeLat, homeLng, radiusKm } = settings;

    if (showRings) {
      ringRadii.forEach((rKm) => {
        const isOuterSector = Math.abs(rKm - radiusKm) < 0.05;
        L.circle([homeLat, homeLng], {
          radius: rKm * 1000,
          color: isOuterSector ? '#059669' : '#52525b',
          weight: isOuterSector ? 1.8 : 1.1,
          opacity: isOuterSector ? 0.65 : 0.38,
          fillColor: isOuterSector ? '#10b981' : 'transparent',
          fillOpacity: isOuterSector ? 0.025 : 0,
          dashArray: isOuterSector ? '6 6' : '4 6',
          interactive: false,
        }).addTo(ringsGroup);

        // Place discreet label at due North of each ring
        const northLat = homeLat + rKm / 111.32;
        const labelHtml = `
          <div style="
            transform: translate(-50%, -50%);
            display: inline-flex;
            align-items: center;
            padding: 1px 6px;
            border-radius: 9999px;
            font-size: 10px;
            font-weight: 600;
            letter-spacing: 0.02em;
            white-space: nowrap;
            background: ${isOuterSector ? 'rgba(6, 78, 59, 0.88)' : 'rgba(24, 24, 27, 0.78)'};
            color: ${isOuterSector ? '#a7f3d0' : '#e4e4e7'};
            border: 1px solid ${isOuterSector ? 'rgba(16, 185, 129, 0.5)' : 'rgba(63, 63, 70, 0.6)'};
            box-shadow: 0 1px 4px rgba(0,0,0,0.18);
          ">${rKm.toString().replace('.', ',')} km</div>
        `;

        L.marker([northLat, homeLng], {
          interactive: false,
          icon: L.divIcon({
            className: 'radius-ring-label',
            html: labelHtml,
            iconSize: [0, 0],
            iconAnchor: [0, 0],
          }),
        }).addTo(ringsGroup);
      });
    }

    // Distinctive Home Marker
    const homeIconHtml = `
      <div style="
        position: relative;
        width: 36px;
        height: 36px;
        border-radius: 9999px;
        background: linear-gradient(135deg, #059669, #10b981);
        border: 3px solid #18181b;
        box-shadow: 0 0 0 3px #ffffff, 0 6px 16px rgba(0,0,0,0.38);
        display: flex;
        align-items: center;
        justify-content: center;
        color: #ffffff;
      ">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
          <path d="M9 21v-6h6v6" />
        </svg>
      </div>
    `;

    const homeMarker = L.marker([homeLat, homeLng], {
      zIndexOffset: 2000,
      icon: L.divIcon({
        className: 'prospect-div-icon',
        html: homeIconHtml,
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      }),
    });

    homeMarker.bindTooltip(
      `<div style="font-weight:700;color:#6ee7b7;">Domicile (Départ / Retour)</div><div style="color:#d4d4d8;font-size:11px;">${escapeHtml(
        settings.homeAddress
      )}</div>`,
      {
        direction: 'top',
        offset: [0, -20],
        className: 'prospect-map-tooltip',
      }
    );

    homeMarker.addTo(homeGroup);
  }, [settings, showRings, ringRadii]);

  // 3. Render Route Polyline
  useEffect(() => {
    const routeGroup = routeLayerRef.current;
    if (!routeGroup) return;

    routeGroup.clearLayers();

    if (displayedGeometry && displayedGeometry.length >= 2) {
      // Dark subtle casing for sharp contrast
      L.polyline(displayedGeometry, {
        color: '#064e3b',
        weight: 7.5,
        opacity: 0.42,
        lineCap: 'round',
        lineJoin: 'round',
        interactive: false,
      }).addTo(routeGroup);

      // Emerald vibrant core line
      L.polyline(displayedGeometry, {
        color: '#10b981',
        weight: 4.5,
        opacity: 0.96,
        lineCap: 'round',
        lineJoin: 'round',
        interactive: false,
      }).addTo(routeGroup);
    }
  }, [displayedGeometry]);

  // 4. Render Building Markers (strictly synced with filtered buildings list)
  useEffect(() => {
    const markersGroup = markersLayerRef.current;
    if (!markersGroup) return;

    markersGroup.clearLayers();

    buildings.forEach((building) => {
      const orderNum = numberedOrderMap.get(building.buildingKey);
      const isSelected = selectedBuildingKey === building.buildingKey;
      const isDone = building.aggregateStatus === 'done';

      const prioMeta = PRIORITY_META[building.highestPriority];
      const baseColor = prioMeta.hex;
      const count = building.prospects.length;

      const size = orderNum !== undefined ? 30 : isSelected ? 26 : 22;
      const half = Math.round(size / 2);

      // Visual state styling
      const opacity = isDone && orderNum === undefined && !isSelected ? 0.35 : 1;

      let borderStyle = '2.5px solid #ffffff';
      if (building.aggregateStatus === 'absent') {
        borderStyle = '2.5px dashed #18181b';
      } else if (building.aggregateStatus === 'partial') {
        borderStyle = '2.5px solid #fde68a';
      }

      let boxShadow = '0 2px 6px rgba(0, 0, 0, 0.35)';
      if (building.aggregateStatus === 'absent') {
        boxShadow = '0 0 0 2px #ffffff, 0 3px 8px rgba(0, 0, 0, 0.38)';
      }
      if (orderNum !== undefined) {
        boxShadow =
          '0 0 0 3px #ffffff, 0 0 0 6px rgba(16, 185, 129, 0.65), 0 6px 14px rgba(0, 0, 0, 0.4)';
      }
      if (isSelected) {
        boxShadow =
          '0 0 0 3px #18181b, 0 0 0 6px #10b981, 0 8px 18px rgba(0, 0, 0, 0.45)';
      }

      let innerContent = '';
      if (orderNum !== undefined) {
        innerContent = `<span style="font-size:12px;font-weight:800;color:#ffffff;line-height:1;text-shadow:0 1px 2px rgba(0,0,0,0.45);">${orderNum}</span>`;
      } else if (isDone) {
        innerContent = `<span style="font-size:12px;font-weight:800;color:#ffffff;line-height:1;">✓</span>`;
      } else if (building.aggregateStatus === 'partial') {
        innerContent = `<span style="width:6px;height:6px;border-radius:9999px;background:#ffffff;display:block;"></span>`;
      }

      const multiBadgeHtml =
        count > 1
          ? `<span style="
              position: absolute;
              top: -6px;
              right: -8px;
              min-width: 18px;
              height: 15px;
              padding: 0 4px;
              border-radius: 9999px;
              background: #18181b;
              color: #f4f4f5;
              border: 1.5px solid #ffffff;
              font-size: 9px;
              font-weight: 700;
              line-height: 12px;
              display: inline-flex;
              align-items: center;
              justify-content: center;
              box-shadow: 0 1px 3px rgba(0,0,0,0.35);
            ">&times;${count}</span>`
          : '';

      const html = `
        <div style="
          position: relative;
          width: ${size}px;
          height: ${size}px;
          opacity: ${opacity};
          cursor: pointer;
          transition: transform 120ms ease;
        ">
          <div style="
            width: 100%;
            height: 100%;
            border-radius: 9999px;
            background: ${baseColor};
            border: ${borderStyle};
            box-shadow: ${boxShadow};
            display: flex;
            align-items: center;
            justify-content: center;
          ">
            ${innerContent}
          </div>
          ${multiBadgeHtml}
        </div>
      `;

      const zIndexOffset = isSelected
        ? 1500
        : orderNum !== undefined
          ? 1000 - orderNum
          : (4 - building.highestPriority) * 100;

      const marker = L.marker([building.lat, building.lng], {
        zIndexOffset,
        icon: L.divIcon({
          className: 'prospect-div-icon',
          html,
          iconSize: [size, size],
          iconAnchor: [half, half],
        }),
      });

      const previewNames = building.prospects
        .slice(0, 3)
        .map(
          (p) =>
            `<div style="font-size:11px;color:#e4e4e7;">• <strong>${escapeHtml(
              p.name
            )}</strong> <span style="color:#a1a1aa;">(${escapeHtml(
              p.category
            )})</span></div>`
        )
        .join('');
      const extraCount =
        building.prospects.length > 3
          ? `<div style="font-size:10px;color:#a1a1aa;margin-top:2px;">+ ${
              building.prospects.length - 3
            } autre(s) dans ce bâtiment</div>`
          : '';

      const tooltipHtml = `
        <div>
          <div style="display:flex;align-items:center;gap:6px;margin-bottom:3px;">
            <span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${baseColor};"></span>
            <span style="font-weight:700;color:#ffffff;">${escapeHtml(
              building.address
            )}</span>
          </div>
          ${previewNames}
          ${extraCount}
          <div style="margin-top:4px;font-size:10px;color:#6ee7b7;">Clic : détails • Shift+Clic : ${
            builderIndexMap.has(building.buildingKey)
              ? 'retirer de la tournée'
              : 'ajouter à la tournée'
          }</div>
        </div>
      `;

      marker.bindTooltip(tooltipHtml, {
        direction: 'top',
        offset: [0, -half - 4],
        className: 'prospect-map-tooltip',
      });

      marker.on('click', (e: L.LeafletMouseEvent) => {
        if (e.originalEvent && e.originalEvent.shiftKey) {
          callbacksRef.current.onToggleBuildingInTour(building.buildingKey);
        } else {
          callbacksRef.current.onSelectBuilding(building.buildingKey);
        }
      });

      marker.addTo(markersGroup);
    });
  }, [buildings, numberedOrderMap, builderIndexMap, selectedBuildingKey]);

  // 5. Fit bounds when requested (tour selected or route optimized)
  useEffect(() => {
    if (fitBoundsSeq === 0) return;
    const map = mapRef.current;
    if (!map) return;

    if (displayedGeometry && displayedGeometry.length >= 2) {
      const bounds = L.latLngBounds(displayedGeometry);
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [48, 48], maxZoom: 16, animate: true });
        return;
      }
    }

    if (numberedBuildingKeys.length > 0) {
      const pts: [number, number][] = [[settings.homeLat, settings.homeLng]];
      numberedBuildingKeys.forEach((key) => {
        const b = allBuildingsMap.get(key);
        if (b) pts.push([b.lat, b.lng]);
      });
      if (pts.length >= 2) {
        const bounds = L.latLngBounds(pts);
        if (bounds.isValid()) {
          map.fitBounds(bounds, { padding: [48, 48], maxZoom: 16, animate: true });
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitBoundsSeq]);

  // 6. Recenter on Home when triggered (e.g., settings saved)
  useEffect(() => {
    if (recenterHomeSeq === 0) return;
    const map = mapRef.current;
    if (!map) return;
    const targetZoom = settings.radiusKm >= 15 ? 11 : settings.radiusKm >= 8 ? 12 : 14;
    map.flyTo([settings.homeLat, settings.homeLng], targetZoom, { duration: 0.65 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recenterHomeSeq]);

  // 7. Smooth pan when selecting a building from Explorer list
  useEffect(() => {
    if (!panTarget) return;
    const map = mapRef.current;
    if (!map) return;
    const targetZoom = Math.max(map.getZoom(), 15);
    map.flyTo([panTarget.lat, panTarget.lng], targetZoom, { duration: 0.45 });
  }, [panTarget]);

  const handleRecenterHomeClick = () => {
    const map = mapRef.current;
    if (!map) return;
    const targetZoom = settings.radiusKm >= 15 ? 11 : settings.radiusKm >= 8 ? 12 : 14;
    map.flyTo([settings.homeLat, settings.homeLng], targetZoom, { duration: 0.55 });
  };

  const selectedInBuilderOrder = selectedBuilding
    ? builderIndexMap.get(selectedBuilding.buildingKey)
    : undefined;

  return (
    <div className="relative flex-1 h-full overflow-hidden bg-zinc-200 select-none">
      {/* Leaflet Mount Point */}
      <div ref={containerRef} className="h-full w-full z-0" />

      {/* Top-Right Floating Map Controls */}
      <div className="absolute top-3 right-3 z-[500] flex items-center gap-1.5">
        {/* Discreet Basemap Switcher: OSM (default) / Voyager */}
        <button
          type="button"
          onClick={() =>
            setBasemap((prev) => (prev === 'osm' ? 'voyager' : 'osm'))
          }
          className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium bg-zinc-950/90 hover:bg-zinc-900 text-zinc-200 border border-zinc-800 backdrop-blur-md shadow-lg transition-colors cursor-pointer"
          title="Basculer le fond de carte entre OpenStreetMap Standard (défaut) et CartoDB Voyager"
        >
          <Layers className="w-3.5 h-3.5 text-zinc-400" />
          <span>Fond : {basemap === 'osm' ? 'OSM' : 'Voyager'}</span>
        </button>

        <button
          type="button"
          onClick={() => setShowRings((prev) => !prev)}
          className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium backdrop-blur-md border shadow-lg transition-colors cursor-pointer ${
            showRings
              ? 'bg-zinc-950/90 text-emerald-300 border-emerald-500/40 hover:bg-zinc-900'
              : 'bg-zinc-950/90 text-zinc-400 border-zinc-800 hover:text-zinc-100'
          }`}
          title={`Afficher / Masquer les anneaux concentriques (${ringRadii
            .map((r) => `${r} km`)
            .join(', ')})`}
        >
          <Radar className="w-3.5 h-3.5" />
          Anneaux
        </button>

        <button
          type="button"
          onClick={handleRecenterHomeClick}
          className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium bg-zinc-950/90 hover:bg-zinc-900 text-zinc-100 border border-zinc-800 backdrop-blur-md shadow-lg transition-colors cursor-pointer"
          title="Recentrer la carte sur le domicile"
        >
          <Home className="w-3.5 h-3.5 text-emerald-400" />
          Domicile
        </button>
      </div>

      {/* Quick Floating Building Card when clicking a marker while NOT on Explorer tab */}
      {selectedBuilding && activeTab !== 'explorer' && (
        <div className="absolute top-3 left-3 z-[500] w-80 max-w-[calc(100%-16rem)] rounded-xl bg-zinc-950/95 backdrop-blur-md border border-zinc-800 shadow-2xl p-3 text-zinc-100">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    PRIORITY_META[selectedBuilding.highestPriority].dotClass
                  }`}
                />
                <span className="text-xs font-semibold truncate">
                  {selectedBuilding.address}
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                À{' '}
                {formatKm(
                  haversineDistanceKm(
                    settings.homeLat,
                    settings.homeLng,
                    selectedBuilding.lat,
                    selectedBuilding.lng
                  )
                )}{' '}
                du domicile • {selectedBuilding.prospects.length} lieu
                {selectedBuilding.prospects.length > 1 ? 'x' : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectBuilding(null)}
              className="p-1 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
              title="Fermer l'aperçu"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-2 max-h-36 overflow-y-auto space-y-1 pr-1">
            {selectedBuilding.prospects.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-2 text-xs py-1 px-2 rounded-md bg-zinc-900/90 border border-zinc-800/80"
              >
                <div className="min-w-0">
                  <div className="font-medium text-zinc-100 truncate">
                    {p.name}
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate">
                    {p.category}
                  </div>
                </div>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded border shrink-0 ${
                    STATUS_META[p.status].badgeClass
                  }`}
                >
                  {STATUS_META[p.status].shortLabel}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-2.5 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onToggleBuildingInTour(selectedBuilding.buildingKey)}
              className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                selectedInBuilderOrder !== undefined
                  ? 'bg-zinc-800 hover:bg-zinc-700 text-emerald-300 border border-emerald-500/40'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
              }`}
            >
              {selectedInBuilderOrder !== undefined ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Retirer (#{selectedInBuilderOrder})
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  Ajouter à ma tournée
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => onOpenBuildingInExplorer(selectedBuilding.buildingKey)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-700 flex items-center gap-1 cursor-pointer"
              title="Ouvrir la fiche détaillée dans l'onglet Explorer"
            >
              Fiche
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* Welcoming Empty State Overlay tailored to activeProfile */}
      {!initialLoading && totalProspectsCount === 0 && (
        <div className="absolute inset-0 z-[450] flex items-center justify-center pointer-events-none p-6">
          <div className="pointer-events-auto max-w-lg w-full rounded-2xl bg-zinc-950/95 backdrop-blur-md border border-zinc-800 shadow-2xl p-6 text-center">
            <div className="w-12 h-12 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto mb-3 text-emerald-400">
              <Compass className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-zinc-100">
              Aucun prospect recensé pour « {activeProfile.name} »
            </h2>
            <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
              Lancez la collecte automatique autour de{' '}
              <span className="text-zinc-200 font-medium">
                {settings.homeAddress}
              </span>{' '}
              dans un rayon de{' '}
              <span className="text-emerald-300 font-semibold">
                {settings.radiusKm} km
              </span>
              .
            </p>

            <div className="mt-3 rounded-xl bg-zinc-900/80 border border-zinc-800 p-3 text-left space-y-1.5 text-[11px]">
              <div className="flex items-start gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500 mt-1 shrink-0" />
                <span className="text-zinc-200">
                  <strong className="text-emerald-300">P1 :</strong>{' '}
                  {activeProfile.priorityLabels.p1}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <span className="w-2 h-2 rounded-full bg-amber-500 mt-1 shrink-0" />
                <span className="text-zinc-300">
                  <strong className="text-amber-300">P2 :</strong>{' '}
                  {activeProfile.priorityLabels.p2}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <span className="w-2 h-2 rounded-full bg-blue-500 mt-1 shrink-0" />
                <span className="text-zinc-400">
                  <strong className="text-blue-300">P3 :</strong>{' '}
                  {activeProfile.priorityLabels.p3}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={isSeeding}
              onClick={onTriggerSeed}
              className="mt-4 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-sm font-semibold text-white shadow-lg shadow-emerald-950/50 transition-all cursor-pointer"
            >
              {isSeeding ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Collecte SIRENE + OSM en cours…
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Lancer le recensement ({settings.radiusKm} km)
                </>
              )}
            </button>
            <p className="mt-2.5 text-[11px] text-zinc-500 flex items-center justify-center gap-1">
              <MapPin className="w-3 h-3" />
              Astuce : faites un clic droit n&apos;importe où sur la carte pour
              ajouter un lieu manuellement.
            </p>
          </div>
        </div>
      )}

      {/* Dynamic Discreet Legend in Bottom-Left */}
      <div className="absolute bottom-3 left-3 z-[400] rounded-xl bg-zinc-950/90 backdrop-blur-md border border-zinc-800 px-3 py-2 shadow-lg text-[11px] text-zinc-300 space-y-1.5 max-w-[calc(100%-5rem)]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span
            className="inline-flex items-center gap-1.5 font-medium text-zinc-200 max-w-[260px]"
            title={`P1 : ${activeProfile.priorityLabels.p1}`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 border border-white/80 shrink-0" />
            <span className="truncate">
              P1 : {activeProfile.priorityLabels.p1}
            </span>
          </span>
          <span
            className="inline-flex items-center gap-1.5 font-medium text-zinc-200 max-w-[260px]"
            title={`P2 : ${activeProfile.priorityLabels.p2}`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 border border-white/80 shrink-0" />
            <span className="truncate">
              P2 : {activeProfile.priorityLabels.p2}
            </span>
          </span>
          <span
            className="inline-flex items-center gap-1.5 font-medium text-zinc-200 max-w-[260px]"
            title={`P3 : ${activeProfile.priorityLabels.p3}`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-blue-500 border border-white/80 shrink-0" />
            <span className="truncate">
              P3 : {activeProfile.priorityLabels.p3}
            </span>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-zinc-400 border-t border-zinc-800/80 pt-1">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
            À visiter
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 border border-dashed border-zinc-950 ring-1 ring-white inline-block" />
            Absent
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-zinc-500/50 text-[8px] leading-none flex items-center justify-center text-white font-bold">
              ✓
            </span>
            Traité
          </span>
          <span className="text-emerald-400/90 font-medium">
            Shift+Clic = Tournée
          </span>
          <span className="text-zinc-400">Clic droit = + Lieu</span>
        </div>
      </div>
    </div>
  );
}
