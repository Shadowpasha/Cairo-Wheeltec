import { GasSampleCell, GasSensorId, MapGridInfo } from './gasHeatmap';

export interface InspectionWaypoint {
  id: string;
  order: number;
  x: number;
  y: number;
  yaw?: number;
  label: string;
  status: 'pending' | 'navigating' | 'reached' | 'skipped';
  reachedAt?: string;
}

export interface SavedOccupancyMap {
  info: MapGridInfo;
  data: number[];
}

export interface LocationRecord {
  id: string;
  name: string;
  zone: string;
  facility: string;
  description: string;
  hazards: string[];
  createdAt: string;
  lastInspectedAt?: string;
  inspectionCount: number;
  status: 'safe' | 'alert' | 'nominal' | 'pending';
}

export interface InspectionRecord {
  id: string;
  cycleNumber: number;
  title: string;
  locationId?: string;
  locationName?: string;
  inspectorName?: string;
  startedAt: string;
  completedAt?: string;
  status: 'active' | 'completed';
  mode: 'manual' | 'autonomous';
  distanceMeters: number;
  durationSeconds: number;
  savedMap: SavedOccupancyMap | null;
  gasHeatmaps: Record<GasSensorId, GasSampleCell[]>;
  waypoints: InspectionWaypoint[];
  peakGas: Record<GasSensorId, number>;
  sampleCount: number;
  notes?: string;
  mapMode?: 'collect_new' | 'use_existing';
  initialPose?: { x: number; y: number; yaw: number };
}

const STORAGE_KEY = 'mrayap_inspections_v1';
const LOCATIONS_STORAGE_KEY = 'mrayap_locations_v1';
const ACTIVE_ID_KEY = 'mrayap_active_inspection_id';

export const DEFAULT_LOCATIONS: LocationRecord[] = [
  {
    id: 'LOC-001',
    name: 'Zone A - Hydrocarbon Tank Farm',
    zone: 'Zone A',
    facility: 'Refinery Sector 1',
    description: 'Bulk methane and crude hydrocarbon storage cylinders.',
    hazards: ['Methane (CH₄)', 'Flammable Gases'],
    createdAt: new Date(Date.now() - 86400000 * 7).toISOString(),
    lastInspectedAt: new Date(Date.now() - 3600000 * 5).toISOString(),
    inspectionCount: 12,
    status: 'safe',
  },
  {
    id: 'LOC-002',
    name: 'Zone B - Gas Compressor & Pipeline Valve 4',
    zone: 'Zone B',
    facility: 'High-Pressure Pumping Station',
    description: 'High-pressure transmission pipeline manifolds and booster pumps.',
    hazards: ['Natural Gas (CH₄)', 'CO', 'LPG'],
    createdAt: new Date(Date.now() - 86400000 * 14).toISOString(),
    lastInspectedAt: new Date(Date.now() - 3600000 * 22).toISOString(),
    inspectionCount: 8,
    status: 'alert',
  },
  {
    id: 'LOC-003',
    name: 'Zone C - Boiler Room & Thermal Substation',
    zone: 'Zone C',
    facility: 'Central Utility Building',
    description: 'Industrial steam boilers, gas burners, and ventilation flues.',
    hazards: ['Air Quality (CO₂/NOₓ)', 'CO'],
    createdAt: new Date(Date.now() - 86400000 * 30).toISOString(),
    lastInspectedAt: new Date(Date.now() - 3600000 * 48).toISOString(),
    inspectionCount: 15,
    status: 'nominal',
  },
  {
    id: 'LOC-004',
    name: 'Zone D - Hazardous Chemical Containment',
    zone: 'Zone D',
    facility: 'Underground Vault Level -2',
    description: 'Specialized ventilation containment area for reactive volatiles.',
    hazards: ['Multi-Gas Volatiles', 'Toxic VOCs'],
    createdAt: new Date(Date.now() - 86400000 * 60).toISOString(),
    inspectionCount: 4,
    status: 'pending',
  },
];

export function loadLocations(): LocationRecord[] {
  if (typeof window === 'undefined') return DEFAULT_LOCATIONS;
  try {
    const raw = localStorage.getItem(LOCATIONS_STORAGE_KEY);
    if (!raw) {
      saveLocations(DEFAULT_LOCATIONS);
      return DEFAULT_LOCATIONS;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_LOCATIONS;
  } catch (err) {
    console.error('Failed to load locations from storage', err);
    return DEFAULT_LOCATIONS;
  }
}

export function saveLocations(locations: LocationRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCATIONS_STORAGE_KEY, JSON.stringify(locations));
  } catch (err) {
    console.error('Failed to save locations to storage', err);
  }
}

export function loadInspections(): InspectionRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error('Failed to load inspections from storage', err);
    return [];
  }
}

export function saveInspections(inspections: InspectionRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(inspections));
  } catch (err) {
    console.error('Failed to save inspections to storage', err);
  }
}

export function getStoredActiveInspectionId(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(ACTIVE_ID_KEY);
}

export function setStoredActiveInspectionId(id: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(ACTIVE_ID_KEY, id);
}

export function createNewInspection(
  cycleNumber: number,
  mode: 'manual' | 'autonomous' = 'manual',
  baseMap: SavedOccupancyMap | null = null,
  title?: string,
  locationId?: string,
  locationName?: string,
  inspectorName?: string,
  mapMode: 'collect_new' | 'use_existing' = baseMap ? 'use_existing' : 'collect_new',
  initialPose?: { x: number; y: number; yaw: number }
): InspectionRecord {
  const pad = String(cycleNumber).padStart(3, '0');
  const now = new Date();
  const defaultTitle = locationName
    ? `${locationName} - Cycle #${cycleNumber}`
    : (mode === 'manual'
      ? `Cycle #${cycleNumber} - Initial Survey & SLAM Mapping`
      : `Cycle #${cycleNumber} - Autonomous Waypoint Inspection`);

  return {
    id: `INSP-${pad}`,
    cycleNumber,
    title: title || defaultTitle,
    locationId: locationId || 'LOC-001',
    locationName: locationName || 'Zone A - Hydrocarbon Tank Farm',
    inspectorName: inspectorName || 'Mrayap Operations Unit',
    startedAt: now.toISOString(),
    status: 'active',
    mode,
    mapMode,
    initialPose,
    distanceMeters: 0,
    durationSeconds: 0,
    savedMap: baseMap,
    gasHeatmaps: {
      methane: [],
      flammable: [],
      airQuality: [],
    },
    waypoints: [],
    peakGas: {
      methane: 0,
      flammable: 0,
      airQuality: 0,
    },
    sampleCount: 0,
  };
}

export function getLatestSavedMap(inspections: InspectionRecord[]): SavedOccupancyMap | null {
  for (let i = inspections.length - 1; i >= 0; i--) {
    if (inspections[i].savedMap && inspections[i].savedMap?.data?.length) {
      return inspections[i].savedMap;
    }
  }
  return null;
}

export function getLocationLatestMap(
  inspections: InspectionRecord[],
  locationId: string
): SavedOccupancyMap | null {
  for (let i = inspections.length - 1; i >= 0; i--) {
    const insp = inspections[i];
    if (insp.locationId === locationId && insp.savedMap && insp.savedMap.data?.length) {
      return insp.savedMap;
    }
  }
  return null;
}

export interface AvailableMapOption {
  id: string;
  inspectionId: string;
  cycleNumber: number;
  locationId?: string;
  locationName: string;
  title: string;
  date: string;
  map: SavedOccupancyMap;
}

export function getAvailableSavedMaps(inspections: InspectionRecord[]): AvailableMapOption[] {
  const list: AvailableMapOption[] = [];
  for (let i = inspections.length - 1; i >= 0; i--) {
    const insp = inspections[i];
    if (insp.savedMap && insp.savedMap.data?.length) {
      list.push({
        id: insp.id,
        inspectionId: insp.id,
        cycleNumber: insp.cycleNumber,
        locationId: insp.locationId,
        locationName: insp.locationName || 'Facility',
        title: insp.title,
        date: new Date(insp.startedAt).toLocaleDateString(),
        map: insp.savedMap,
      });
    }
  }
  return list;
}

/* ---------------- Waypoint Presets Per Map ---------------- */

export interface WaypointPreset {
  id: string;
  name: string;
  mapKey: string;
  mapLabel?: string;
  waypoints: Array<{ x: number; y: number; yaw?: number; label: string }>;
  createdAt: string;
}

const PRESETS_STORAGE_KEY = 'mrayap_waypoint_presets_v1';

export function computeMapFingerprint(map: SavedOccupancyMap | null | undefined): string {
  if (!map || !map.info || !map.data || map.data.length === 0) return 'blank';
  const { width, height, resolution, origin } = map.info;
  const len = map.data.length;
  let hash = 0;
  const step = Math.max(1, Math.floor(len / 24));
  for (let i = 0; i < len; i += step) {
    hash = ((hash << 5) - hash + (map.data[i] + 2)) | 0;
  }
  const ox = origin?.position?.x ?? 0;
  const oy = origin?.position?.y ?? 0;
  return `MAP-${width}x${height}-${resolution.toFixed(3)}-${ox.toFixed(2)}_${oy.toFixed(2)}-${Math.abs(hash)}`;
}

export function loadWaypointPresets(): WaypointPreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveWaypointPresets(presets: WaypointPreset[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch (e) {
    console.error('Failed to persist waypoint presets:', e);
  }
}

export function getPresetsForMap(map: SavedOccupancyMap | null | undefined): WaypointPreset[] {
  const key = computeMapFingerprint(map);
  if (key === 'blank') return [];
  return loadWaypointPresets().filter(p => p.mapKey === key);
}

export function savePresetForMap(
  name: string,
  map: SavedOccupancyMap | null | undefined,
  waypoints: InspectionWaypoint[],
  mapLabel?: string
): WaypointPreset | null {
  const key = computeMapFingerprint(map);
  if (key === 'blank' || waypoints.length === 0) return null;

  const all = loadWaypointPresets();
  const preset: WaypointPreset = {
    id: `PRESET-${Date.now()}`,
    name: name.trim(),
    mapKey: key,
    mapLabel,
    waypoints: waypoints.map((wp, idx) => ({
      x: wp.x,
      y: wp.y,
      yaw: wp.yaw,
      label: wp.label || `Waypoint ${idx + 1}`,
    })),
    createdAt: new Date().toISOString(),
  };
  const updated = [preset, ...all];
  saveWaypointPresets(updated);
  return preset;
}

export function deleteWaypointPreset(presetId: string): void {
  const all = loadWaypointPresets();
  saveWaypointPresets(all.filter(p => p.id !== presetId));
}
