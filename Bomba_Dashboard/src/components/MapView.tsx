'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import styled from 'styled-components';
import RosConnection from '@/lib/ros/RosConnection';
import { theme } from '@/lib/theme';
import {
    Crosshair,
    MapPin,
    Layers,
    Trash2,
    History,
    Navigation,
    ZoomIn,
    ZoomOut,
    Maximize2,
    LocateFixed,
    RotateCcw,
    Eraser
} from 'lucide-react';
import {
    GAS_SENSORS,
    GasSensorId,
    GasHeatmapStores,
    createEmptyHeatmapStores,
    recordGasSample,
    renderSensorHeatmapLayer,
    deserializeHeatmapStores,
    GasSampleCell,
} from '@/lib/gasHeatmap';
import { InspectionRecord, InspectionWaypoint, SavedOccupancyMap } from '@/lib/inspections';

interface Point {
    x: number;
    y: number;
    yaw?: number;
}

export interface MapViewProps {
    mode?: 'manual' | 'p2p' | 'autonomous';
    targetPoint?: Point | null;
    onSetTarget?: (point: Point) => void;
    waypoints?: InspectionWaypoint[];
    activeWaypointIndex?: number;
    onAddWaypoint?: (point: Point) => void;
    robotPose?: { x: number; y: number; yaw: number };
    isNavigating?: boolean;
    savedMap?: SavedOccupancyMap | null;
    recallInspection?: InspectionRecord | null;
    isRecallMode?: boolean;
    liveHeatmapStoresRef?: React.MutableRefObject<GasHeatmapStores | null>;
    onLiveMapUpdate?: (map: SavedOccupancyMap) => void;
    onResetMap?: () => void;
    mapMode?: 'collect_new' | 'use_existing';
    onSetInitialPose?: (x: number, y: number, yaw: number) => void;
}

const Container = styled.div<{ $isClickable: boolean; $isRecall: boolean; $isDragging: boolean }>`
  background: white;
  border-radius: ${theme.radius.lg};
  border: ${props => props.$isRecall ? `3px solid #007AFF` : `2px solid ${theme.colors.border}`};
  overflow: hidden;
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: ${theme.shadows.soft};
  cursor: ${props =>
    props.$isDragging
      ? 'grabbing'
      : props.$isClickable
      ? 'crosshair'
      : 'grab'};
  user-select: none;
`;

const CanvasWrapper = styled.div`
  width: 100%;
  height: 100%;
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
`;

const Canvas = styled.canvas`
  width: 100%;
  height: 100%;
  display: block;
`;

const Badge = styled.div<{ $recall?: boolean }>`
  position: absolute;
  top: 12px;
  left: 12px;
  background: ${props => props.$recall ? '#007AFF' : theme.colors.text};
  color: white;
  padding: 6px 14px;
  border-radius: ${theme.radius.sm};
  font-size: 9px;
  font-weight: 800;
  text-transform: uppercase;
  z-index: 10;
  border-left: 3px solid ${props => props.$recall ? '#5AC8FA' : theme.colors.primary};
  display: flex;
  align-items: center;
  gap: 8px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
`;

const TopRightBar = styled.div`
  position: absolute;
  top: 10px;
  right: 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  z-index: 10;
`;

const ModeHint = styled.div<{ $variant?: 'warning' | 'info' | 'success' }>`
  background: ${props =>
    props.$variant === 'info'
      ? '#007AFF'
      : props.$variant === 'success'
      ? '#34C759'
      : 'rgba(255, 149, 0, 0.95)'};
  color: white;
  padding: 5px 12px;
  border-radius: ${theme.radius.sm};
  font-size: 9px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  display: flex;
  align-items: center;
  gap: 6px;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.2);
  white-space: nowrap;
`;

const ViewControls = styled.div`
  position: absolute;
  top: 48px;
  right: 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  background: rgba(255, 255, 255, 0.95);
  padding: 5px;
  border-radius: 8px;
  border: 1px solid ${theme.colors.border};
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.1);
  z-index: 15;
`;

const ControlButton = styled.button<{ $active?: boolean }>`
  width: 30px;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: ${props => props.$active ? `${theme.colors.primary}18` : 'white'};
  border: 1px solid ${props => props.$active ? theme.colors.primary : theme.colors.border};
  border-radius: 6px;
  color: ${props => props.$active ? theme.colors.primary : theme.colors.text};
  cursor: pointer;
  transition: all 0.15s ease;

  &:hover {
    background: ${theme.colors.primary};
    border-color: ${theme.colors.primary};
    color: white;
  }
`;

const DangerControlButton = styled(ControlButton)`
  border-color: rgba(255, 59, 48, 0.4);
  color: #FF3B30;

  &:hover {
    background: #FF3B30;
    border-color: #FF3B30;
    color: white;
  }
`;

const ResetMapButton = styled.button`
  background: rgba(255, 59, 48, 0.12);
  color: #FF3B30;
  border: 1px solid rgba(255, 59, 48, 0.35);
  padding: 5px 10px;
  border-radius: ${theme.radius.sm};
  font-size: 9px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.6px;
  display: flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.15s ease;

  &:hover {
    background: #FF3B30;
    color: white;
  }
`;

const InitPoseButton = styled.button<{ $active?: boolean }>`
  background: ${props => props.$active ? '#34C759' : 'rgba(52, 199, 89, 0.14)'};
  color: ${props => props.$active ? 'white' : '#1E8E3E'};
  border: 1px solid ${props => props.$active ? '#34C759' : 'rgba(52, 199, 89, 0.45)'};
  padding: 5px 10px;
  border-radius: ${theme.radius.sm};
  font-size: 9px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.6px;
  display: flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.15s ease;
  box-shadow: ${props => props.$active ? '0 0 10px rgba(52, 199, 89, 0.4)' : 'none'};

  &:hover {
    background: #34C759;
    color: white;
    border-color: #34C759;
  }
`;

const PoseToolBanner = styled.div`
  position: absolute;
  top: 48px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(28, 28, 30, 0.94);
  color: white;
  padding: 10px 14px;
  border-radius: ${theme.radius.md};
  border: 1.5px solid #34C759;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
  z-index: 25;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 340px;
  max-width: 90%;
  backdrop-filter: blur(8px);

  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 10px;
    font-weight: 900;
    letter-spacing: 0.7px;
    color: #34C759;
    text-transform: uppercase;
  }

  .hint {
    font-size: 9.5px;
    color: #D1D1D6;
    line-height: 1.3;
  }

  .inputs {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    margin-top: 2px;

    label {
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: 9px;
      font-weight: 700;
      color: #AEAEB2;
    }

    input {
      width: 58px;
      background: #2C2C2E;
      border: 1px solid #48484A;
      border-radius: 4px;
      color: white;
      padding: 3px 5px;
      font-size: 10px;
      font-weight: 700;
      outline: none;
      &:focus {
        border-color: #34C759;
      }
    }

    button {
      padding: 4px 10px;
      border-radius: 4px;
      font-size: 9px;
      font-weight: 800;
      text-transform: uppercase;
      cursor: pointer;
      border: none;
    }

    button.apply {
      background: #34C759;
      color: white;
      &:hover { background: #2FB350; }
    }

    button.cancel {
      background: #3A3A3C;
      color: #E5E5EA;
      &:hover { background: #48484A; }
    }
  }
`;

const PoseToastBanner = styled.div`
  position: absolute;
  top: 48px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(52, 199, 89, 0.95);
  color: white;
  padding: 6px 14px;
  border-radius: 20px;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.5px;
  z-index: 26;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
  display: flex;
  align-items: center;
  gap: 6px;
  pointer-events: none;
`;

const ZoomBadge = styled.div`
  font-size: 8px;
  font-weight: 900;
  text-align: center;
  color: ${theme.colors.textLight};
  padding: 2px 0;
  border-top: 1px solid ${theme.colors.border};
  border-bottom: 1px solid ${theme.colors.border};
  margin: 2px 0;
`;

const Legend = styled.div`
  position: absolute;
  bottom: 12px;
  right: 12px;
  background: rgba(255, 255, 255, 0.95);
  padding: 8px 12px;
  border-radius: 6px;
  border: 1px solid ${theme.colors.border};
  font-size: 8px;
  font-weight: 800;
  display: flex;
  flex-direction: column;
  gap: 5px;
  z-index: 10;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
`;

const LegendItem = styled.div<{ $color: string }>`
  display: flex;
  align-items: center;
  gap: 6px;
  color: ${theme.colors.text};
  &::before {
    content: '';
    width: 7px;
    height: 7px;
    background: ${props => props.$color};
    border-radius: 50%;
  }
`;

const HeatmapPanel = styled.div`
  position: absolute;
  bottom: 12px;
  left: 12px;
  background: rgba(255, 255, 255, 0.95);
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid ${theme.colors.border};
  display: flex;
  flex-direction: column;
  gap: 6px;
  z-index: 10;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
  cursor: default;
  min-width: 180px;
`;

const HeatmapHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 4px;
  border-bottom: 1px solid ${theme.colors.border};
`;

const HeatmapTitle = styled.div`
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 8px;
  font-weight: 900;
  color: ${theme.colors.text};
  text-transform: uppercase;
  letter-spacing: 0.5px;
`;

const HeatmapActions = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
`;

const SmallActionButton = styled.button`
  background: ${theme.colors.background};
  border: 1px solid ${theme.colors.border};
  border-radius: 4px;
  color: ${theme.colors.textLight};
  font-size: 7px;
  font-weight: 900;
  text-transform: uppercase;
  padding: 2px 5px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 3px;
  transition: all 0.15s ease;

  &:hover {
    border-color: ${theme.colors.text};
    color: ${theme.colors.text};
  }
`;

const SensorToggleList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
`;

const SensorToggleButton = styled.button<{ $active: boolean; $color: string }>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 4px 7px;
  border-radius: 4px;
  border: 1px solid ${props => props.$active ? props.$color : theme.colors.border};
  background: ${props => props.$active ? `${props.$color}18` : theme.colors.background};
  color: ${theme.colors.text};
  opacity: ${props => props.$active ? 1 : 0.6};
  cursor: pointer;
  font-size: 8px;
  font-weight: 800;
  transition: all 0.15s ease;

  &:hover {
    opacity: 1;
    border-color: ${props => props.$color};
  }
`;

const SensorToggleLeft = styled.span`
  display: flex;
  align-items: center;
  gap: 6px;
`;

const ColorSwatch = styled.span<{ $active: boolean; $color: string }>`
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: ${props => props.$color};
  box-shadow: ${props => props.$active ? `0 0 6px ${props.$color}` : 'none'};
`;

const SensorReadingText = styled.span`
  font-family: monospace;
  font-size: 8px;
  font-weight: 700;
  color: ${theme.colors.text};
`;

const FALLBACK_MAP_INFO = {
    width: 384,
    height: 384,
    resolution: 0.05,
    origin: {
        position: { x: -9.6, y: -9.6 }
    }
};

export default function MapView({
    mode = 'manual',
    targetPoint,
    onSetTarget,
    waypoints = [],
    activeWaypointIndex = 0,
    onAddWaypoint,
    robotPose: externalRobotPose,
    savedMap,
    recallInspection,
    isRecallMode = false,
    liveHeatmapStoresRef,
    onLiveMapUpdate,
    onResetMap,
    mapMode = savedMap ? 'use_existing' : 'collect_new',
    onSetInitialPose,
}: MapViewProps) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const [isConnected, setIsConnected] = useState(false);
    const isResetMapActiveRef = useRef(false);
    const resetTimestampRef = useRef<number>(0);

    // 2D Pose Estimation (Initialize Robot Starting Position) State
    const [isSettingPose, setIsSettingPose] = useState(false);
    const [poseToast, setPoseToast] = useState<string | null>(null);
    const [manualPoseX, setManualPoseX] = useState('0.00');
    const [manualPoseY, setManualPoseY] = useState('0.00');
    const [manualPoseYawDeg, setManualPoseYawDeg] = useState('0');
    const poseDragStartRef = useRef<{ x: number; y: number } | null>(null);
    const poseDragCurrentRef = useRef<{ x: number; y: number } | null>(null);
    const isDraggingPoseRef = useRef(false);

    // Waypoint / Goal Orientation Drag State (click & drag to define final facing yaw)
    const goalDragStartRef = useRef<{ x: number; y: number } | null>(null);
    const goalDragCurrentRef = useRef<{ x: number; y: number } | null>(null);
    const isDraggingGoalRef = useRef(false);
    const [visibleHeatmaps, setVisibleHeatmaps] = useState<Record<GasSensorId, boolean>>({
        methane: true,
        flammable: true,
        airQuality: true,
    });
    const [latestGasValues, setLatestGasValues] = useState<Record<GasSensorId, number | null>>({
        methane: null,
        flammable: null,
        airQuality: null,
    });

    // Zoom and Pan Viewport State
    const [zoom, setZoom] = useState(2.8);
    const [pan, setPan] = useState({ x: 0, y: 0 });
    const [isDragging, setIsDragging] = useState(false);
    const dragStartRef = useRef<{ x: number; y: number } | null>(null);
    const panStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
    const hasDraggedRef = useRef(false);
    const hasAutoCenteredRef = useRef(false);

    const liveMapData = useRef<SavedOccupancyMap | null>(null);
    const internalRobotPose = useRef({ x: 0, y: 0, yaw: 0 });
    const markers = useRef<any[]>([]);
    const plannedPath = useRef<Point[]>([]);
    const hoverCoordsRef = useRef<Point | null>(null);

    const gasHeatmapsRef = useRef<GasHeatmapStores>(createEmptyHeatmapStores());
    const latestGasRef = useRef<Record<GasSensorId, number | null>>({
        methane: null,
        flammable: null,
        airQuality: null,
    });
    const lastRecordedPoseRef = useRef<{ x: number; y: number } | null>(null);
    const offscreenMapCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const offscreenHeatmapCanvasRef = useRef<HTMLCanvasElement | null>(null);

    const mapDirtyRef = useRef(true);
    const animFrameIdRef = useRef<number | null>(null);

    // Sync live heatmaps reference for parent component to access when saving inspection
    useEffect(() => {
        if (liveHeatmapStoresRef) {
            liveHeatmapStoresRef.current = gasHeatmapsRef.current;
        }
    }, [liveHeatmapStoresRef]);

    const activePose = externalRobotPose || internalRobotPose.current;
    const activePoseRef = useRef(activePose);
    activePoseRef.current = activePose;
    const hasExternalPoseRef = useRef(Boolean(externalRobotPose));
    hasExternalPoseRef.current = Boolean(externalRobotPose);

    const stampPoseWithLatestGas = useCallback((x: number, y: number) => {
        if (isRecallMode) return;
        const last = lastRecordedPoseRef.current;
        if (last && Math.hypot(x - last.x, y - last.y) < 0.12) {
            return;
        }

        let stampedAny = false;
        for (const sensor of GAS_SENSORS) {
            const val = latestGasRef.current[sensor.id];
            if (val !== null) {
                recordGasSample(gasHeatmapsRef.current[sensor.id], x, y, val);
                stampedAny = true;
            }
        }

        if (stampedAny) {
            lastRecordedPoseRef.current = { x, y };
        }
    }, [isRecallMode]);

    // Effective Map Source
    const getEffectiveMap = useCallback((): SavedOccupancyMap | null => {
        if (isRecallMode && recallInspection?.savedMap) {
            return recallInspection.savedMap;
        }
        if (isResetMapActiveRef.current) {
            return null;
        }
        // In static map server mode ('use_existing') or when a saved baseline map is loaded,
        // lock to savedMap without modification from SLAM updates.
        if (savedMap && savedMap.data && savedMap.data.length > 0) {
            return savedMap;
        }
        // In 'collect_new' mode, use live SLAM data from /map
        if (liveMapData.current && liveMapData.current.data && liveMapData.current.data.length > 0) {
            return liveMapData.current;
        }
        return null;
    }, [isRecallMode, recallInspection, savedMap]);

    // Coordinate Conversion: World -> Map Grid (Offscreen pixels)
    const worldToMap = useCallback((worldX: number, worldY: number, info: any) => {
        const mapX = (worldX - info.origin.position.x) / info.resolution;
        const mapY = (worldY - info.origin.position.y) / info.resolution;
        return { x: mapX, y: info.height - mapY };
    }, []);

    // Coordinate Conversion: World -> Screen (Canvas physical pixels)
    const worldToScreen = useCallback((worldX: number, worldY: number, info: any, canvasW: number, canvasH: number) => {
        const mapCoord = worldToMap(worldX, worldY, info);
        const screenX = canvasW / 2 + pan.x + (mapCoord.x - info.width / 2) * zoom;
        const screenY = canvasH / 2 + pan.y + (mapCoord.y - info.height / 2) * zoom;
        return { x: screenX, y: screenY };
    }, [worldToMap, pan, zoom]);

    // Coordinate Conversion: Screen -> World
    const screenToWorld = useCallback((screenX: number, screenY: number, info: any, canvasW: number, canvasH: number) => {
        const mapX = (screenX - canvasW / 2 - pan.x) / zoom + info.width / 2;
        const mapY = (screenY - canvasH / 2 - pan.y) / zoom + info.height / 2;
        const rosMapY = info.height - mapY;
        const worldX = mapX * info.resolution + info.origin.position.x;
        const worldY = rosMapY * info.resolution + info.origin.position.y;
        return {
            x: parseFloat(worldX.toFixed(2)),
            y: parseFloat(worldY.toFixed(2))
        };
    }, [pan, zoom]);

    // Focus View on Robot Pose
    const handleFocusRobot = useCallback(() => {
        const effMap = getEffectiveMap();
        const info = effMap ? effMap.info : FALLBACK_MAP_INFO;
        const pose = activePoseRef.current;
        const mapCoord = worldToMap(pose.x, pose.y, info);

        setPan({
            x: -(mapCoord.x - info.width / 2) * zoom,
            y: -(mapCoord.y - info.height / 2) * zoom,
        });
    }, [getEffectiveMap, worldToMap, zoom]);

    // Auto-Fit Map to Explored Area
    const handleFitMap = useCallback(() => {
        const effMap = getEffectiveMap();
        const info = effMap ? effMap.info : FALLBACK_MAP_INFO;
        const canvas = canvasRef.current;
        if (!canvas) return;

        if (effMap && effMap.data && effMap.data.length > 0) {
            const data = effMap.data;
            let minX = info.width, maxX = 0, minY = info.height, maxY = 0;
            let found = false;

            for (let y = 0; y < info.height; y++) {
                for (let x = 0; x < info.width; x++) {
                    const val = data[y * info.width + x];
                    if (val !== -1) {
                        found = true;
                        if (x < minX) minX = x;
                        if (x > maxX) maxX = x;
                        if (y < minY) minY = y;
                        if (y > maxY) maxY = y;
                    }
                }
            }

            if (found && maxX > minX && maxY > minY) {
                const centerX = (minX + maxX) / 2;
                const centerY = info.height - (minY + maxY) / 2; // inverted for canvas top-down
                const spanX = Math.max(20, (maxX - minX) * 1.2);
                const spanY = Math.max(20, (maxY - minY) * 1.2);

                const fitZoom = Math.min(
                    canvas.width / spanX,
                    canvas.height / spanY
                );
                const targetZoom = Math.min(6.0, Math.max(1.2, fitZoom));

                setZoom(targetZoom);
                setPan({
                    x: -(centerX - info.width / 2) * targetZoom,
                    y: -(centerY - info.height / 2) * targetZoom,
                });
                return;
            }
        }

        // Fallback: center on robot
        handleFocusRobot();
    }, [getEffectiveMap, handleFocusRobot]);

    // Main Canvas Render Loop
    const render = useCallback(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // Sync physical pixel size with container wrapper
        const container = containerRef.current;
        if (container) {
            const rect = container.getBoundingClientRect();
            if (canvas.width !== Math.floor(rect.width) || canvas.height !== Math.floor(rect.height)) {
                canvas.width = Math.floor(rect.width);
                canvas.height = Math.floor(rect.height);
            }
        }

        const effMap = getEffectiveMap();
        const info = effMap ? effMap.info : FALLBACK_MAP_INFO;

        // Auto-center on initial map load
        if (!hasAutoCenteredRef.current && effMap && effMap.data && effMap.data.length > 0) {
            hasAutoCenteredRef.current = true;
            setTimeout(() => {
                handleFitMap();
            }, 50);
        }

        // 1. Draw Offscreen Occupancy Grid (Cached: Only re-renders 147k cells when map data actually changes!)
        if (typeof document !== 'undefined') {
            if (!offscreenMapCanvasRef.current) {
                offscreenMapCanvasRef.current = document.createElement('canvas');
                mapDirtyRef.current = true;
            }
            const offMapCanvas = offscreenMapCanvasRef.current;
            if (offMapCanvas.width !== info.width || offMapCanvas.height !== info.height) {
                offMapCanvas.width = info.width;
                offMapCanvas.height = info.height;
                mapDirtyRef.current = true;
            }

            if (mapDirtyRef.current) {
                mapDirtyRef.current = false;
                const offCtx = offMapCanvas.getContext('2d');
                if (offCtx) {
                    if (effMap && effMap.data && effMap.data.length > 0) {
                        const data = effMap.data;
                        const imgData = offCtx.createImageData(info.width, info.height);
                        for (let y = 0; y < info.height; y++) {
                            for (let x = 0; x < info.width; x++) {
                                const rosIdx = y * info.width + x;
                                const val = data[rosIdx];
                                let r, g, b;
                                if (val === -1) {
                                    r = 244; g = 245; b = 247; // Unknown space
                                } else if (val === 0) {
                                    r = 255; g = 255; b = 255; // Free space
                                } else {
                                    r = 255; g = 59; b = 48;   // Obstacle / Wall
                                }
                                const canvasIdx = ((info.height - 1 - y) * info.width + x) * 4;
                                imgData.data[canvasIdx] = r;
                                imgData.data[canvasIdx + 1] = g;
                                imgData.data[canvasIdx + 2] = b;
                                imgData.data[canvasIdx + 3] = 255;
                            }
                        }
                        offCtx.putImageData(imgData, 0, 0);
                    } else {
                        offCtx.fillStyle = '#FAFBFC';
                        offCtx.fillRect(0, 0, info.width, info.height);
                    }
                }
            }
        }

        // 2. Render Main Canvas Background
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#F2F2F7';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Subtle background grid
        ctx.save();
        ctx.strokeStyle = '#E5E5EA';
        ctx.lineWidth = 1;
        const gridStep = Math.max(20, Math.floor(25 * zoom));
        const offsetX = (canvas.width / 2 + pan.x) % gridStep;
        const offsetY = (canvas.height / 2 + pan.y) % gridStep;

        for (let x = offsetX; x <= canvas.width; x += gridStep) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, canvas.height);
            ctx.stroke();
        }
        for (let y = offsetY; y <= canvas.height; y += gridStep) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(canvas.width, y);
            ctx.stroke();
        }
        ctx.restore();

        // 3. Render Transformed Map & Heatmap
        if (offscreenMapCanvasRef.current) {
            ctx.save();
            ctx.translate(canvas.width / 2 + pan.x, canvas.height / 2 + pan.y);
            ctx.scale(zoom, zoom);
            ctx.translate(-info.width / 2, -info.height / 2);
            ctx.imageSmoothingEnabled = false; // Keep obstacle pixels sharp and readable
            ctx.drawImage(offscreenMapCanvasRef.current, 0, 0);

            // Gas Heatmap Layer over map (using transformed space)
            let activeHeatmapStores: GasHeatmapStores;
            if (isRecallMode && recallInspection?.gasHeatmaps) {
                activeHeatmapStores = deserializeHeatmapStores(recallInspection.gasHeatmaps);
            } else {
                activeHeatmapStores = gasHeatmapsRef.current;
            }

            if (!offscreenHeatmapCanvasRef.current) {
                offscreenHeatmapCanvasRef.current = document.createElement('canvas');
            }
            for (const sensor of GAS_SENSORS) {
                if (!visibleHeatmaps[sensor.id]) continue;
                renderSensorHeatmapLayer(
                    ctx,
                    activeHeatmapStores[sensor.id],
                    sensor,
                    info,
                    offscreenHeatmapCanvasRef.current,
                    worldToMap
                );
            }

            // Draw map bounding border
            ctx.strokeStyle = '#D1D1D6';
            ctx.lineWidth = 1 / zoom;
            ctx.strokeRect(0, 0, info.width, info.height);
            ctx.restore();
        }

        // 4. Render Planned Path (Nav2 Global Planner Trajectory)
        if (plannedPath.current.length > 1 && !isRecallMode) {
            ctx.save();
            // Outer glow
            ctx.beginPath();
            const start = worldToScreen(plannedPath.current[0].x, plannedPath.current[0].y, info, canvas.width, canvas.height);
            ctx.moveTo(start.x, start.y);
            for (let i = 1; i < plannedPath.current.length; i++) {
                const pt = worldToScreen(plannedPath.current[i].x, plannedPath.current[i].y, info, canvas.width, canvas.height);
                ctx.lineTo(pt.x, pt.y);
            }
            ctx.strokeStyle = 'rgba(0, 122, 255, 0.25)';
            ctx.lineWidth = 6;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.stroke();

            // Crisp dashed core
            ctx.beginPath();
            ctx.setLineDash([7, 4]);
            ctx.moveTo(start.x, start.y);
            for (let i = 1; i < plannedPath.current.length; i++) {
                const pt = worldToScreen(plannedPath.current[i].x, plannedPath.current[i].y, info, canvas.width, canvas.height);
                ctx.lineTo(pt.x, pt.y);
            }
            ctx.strokeStyle = '#007AFF';
            ctx.lineWidth = 2.8;
            ctx.stroke();
            ctx.restore();
        }

        // 5. Render Waypoints & Approach Line
        const displayWaypoints = isRecallMode && recallInspection?.waypoints
            ? recallInspection.waypoints
            : waypoints;

        if (displayWaypoints && displayWaypoints.length > 0) {
            // 5a. Dotted route connecting waypoints
            if (displayWaypoints.length > 1) {
                ctx.save();
                ctx.beginPath();
                ctx.setLineDash([5, 4]);
                ctx.strokeStyle = '#FF9500';
                ctx.lineWidth = 2;
                const first = worldToScreen(displayWaypoints[0].x, displayWaypoints[0].y, info, canvas.width, canvas.height);
                ctx.moveTo(first.x, first.y);
                for (let i = 1; i < displayWaypoints.length; i++) {
                    const next = worldToScreen(displayWaypoints[i].x, displayWaypoints[i].y, info, canvas.width, canvas.height);
                    ctx.lineTo(next.x, next.y);
                }
                ctx.stroke();
                ctx.restore();
            }

            // 5b. Approach line from robot to current active waypoint
            if (!isRecallMode && displayWaypoints[activeWaypointIndex]) {
                const currentWP = displayWaypoints[activeWaypointIndex];
                const activeWpPos = worldToScreen(currentWP.x, currentWP.y, info, canvas.width, canvas.height);
                const robotPos = worldToScreen(activePose.x, activePose.y, info, canvas.width, canvas.height);
                ctx.save();
                ctx.beginPath();
                ctx.setLineDash([4, 4]);
                ctx.strokeStyle = '#FF9500';
                ctx.lineWidth = 1.5;
                ctx.moveTo(robotPos.x, robotPos.y);
                ctx.lineTo(activeWpPos.x, activeWpPos.y);
                ctx.stroke();
                ctx.restore();
            }

            // 5c. Waypoint Nodes & Pins
            displayWaypoints.forEach((wp, index) => {
                const wpPos = worldToScreen(wp.x, wp.y, info, canvas.width, canvas.height);
                const isCurrent = !isRecallMode && index === activeWaypointIndex;
                const isReached = wp.status === 'reached';

                ctx.save();
                ctx.beginPath();
                ctx.arc(wpPos.x, wpPos.y, isCurrent ? 14 : 10, 0, 2 * Math.PI);

                if (isReached) {
                    ctx.fillStyle = '#34C759';
                } else if (isCurrent) {
                    ctx.fillStyle = '#FF9500';
                } else {
                    ctx.fillStyle = '#1C1C1E';
                }
                ctx.fill();

                ctx.strokeStyle = 'white';
                ctx.lineWidth = 2.5;
                ctx.stroke();

                if (isCurrent) {
                    ctx.beginPath();
                    ctx.arc(wpPos.x, wpPos.y, 18, 0, 2 * Math.PI);
                    ctx.strokeStyle = 'rgba(255, 149, 0, 0.45)';
                    ctx.lineWidth = 2.5;
                    ctx.stroke();
                }

                ctx.fillStyle = 'white';
                ctx.font = 'bold 10px sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(isReached ? '✓' : String(wp.order || index + 1), wpPos.x, wpPos.y);

                // Draw final facing orientation arrow if defined
                if (wp.yaw !== undefined && Number.isFinite(wp.yaw)) {
                    ctx.save();
                    ctx.translate(wpPos.x, wpPos.y);
                    ctx.rotate(-wp.yaw);
                    const r = isCurrent ? 14 : 10;
                    ctx.beginPath();
                    ctx.moveTo(r + 2, 0);
                    ctx.lineTo(r + 15, 0);
                    ctx.strokeStyle = isReached ? '#34C759' : '#FF9500';
                    ctx.lineWidth = 2.5;
                    ctx.stroke();

                    ctx.beginPath();
                    ctx.moveTo(r + 18, 0);
                    ctx.lineTo(r + 11, -4.5);
                    ctx.lineTo(r + 11, 4.5);
                    ctx.closePath();
                    ctx.fillStyle = isReached ? '#34C759' : '#FF9500';
                    ctx.fill();
                    ctx.restore();
                }

                ctx.font = 'bold 9px sans-serif';
                ctx.fillStyle = '#1C1C1E';
                ctx.textAlign = 'left';
                const yawStr = wp.yaw !== undefined ? ` ${((wp.yaw * 180) / Math.PI).toFixed(0)}°` : '';
                ctx.fillText(`WP ${wp.order || index + 1} [${wp.x.toFixed(1)}, ${wp.y.toFixed(1)}]${yawStr}`, wpPos.x + 16, wpPos.y - 4);
                ctx.restore();
            });
        }

        // 5d. Render Active Waypoint / Goal Orientation Drag Arrow
        if (!isSettingPose && isDraggingGoalRef.current && goalDragStartRef.current && !isRecallMode) {
            const startScreen = worldToScreen(goalDragStartRef.current.x, goalDragStartRef.current.y, info, canvas.width, canvas.height);
            const endWorld = goalDragCurrentRef.current || goalDragStartRef.current;
            const endScreen = worldToScreen(endWorld.x, endWorld.y, info, canvas.width, canvas.height);
            const dxW = endWorld.x - goalDragStartRef.current.x;
            const dyW = endWorld.y - goalDragStartRef.current.y;
            const hasHeading = Math.hypot(dxW, dyW) > 0.08;
            const dragYaw = hasHeading ? Math.atan2(dyW, dxW) : 0;

            ctx.save();
            ctx.beginPath();
            ctx.arc(startScreen.x, startScreen.y, 12, 0, 2 * Math.PI);
            ctx.fillStyle = 'rgba(255, 149, 0, 0.25)';
            ctx.fill();
            ctx.strokeStyle = '#FF9500';
            ctx.lineWidth = 2;
            ctx.stroke();

            if (hasHeading) {
                ctx.beginPath();
                ctx.moveTo(startScreen.x, startScreen.y);
                ctx.lineTo(endScreen.x, endScreen.y);
                ctx.strokeStyle = '#FF9500';
                ctx.lineWidth = 3;
                ctx.stroke();

                ctx.translate(startScreen.x, startScreen.y);
                ctx.rotate(-dragYaw);
                ctx.beginPath();
                ctx.moveTo(22, 0);
                ctx.lineTo(12, -5);
                ctx.lineTo(12, 5);
                ctx.closePath();
                ctx.fillStyle = '#FF9500';
                ctx.fill();
                ctx.restore();

                ctx.save();
                ctx.font = 'bold 10px sans-serif';
                ctx.fillStyle = '#CC7700';
                ctx.fillText(`END θ = ${((dragYaw * 180) / Math.PI).toFixed(0)}°`, startScreen.x + 16, startScreen.y + 18);
            }
            ctx.restore();
        }

        // 6. Point-to-Point Target
        if (targetPoint && !isRecallMode) {
            const targetPos = worldToScreen(targetPoint.x, targetPoint.y, info, canvas.width, canvas.height);
            ctx.save();
            ctx.beginPath();
            ctx.arc(targetPos.x, targetPos.y, 12, 0, 2 * Math.PI);
            ctx.fillStyle = 'rgba(255, 149, 0, 0.25)';
            ctx.fill();
            ctx.strokeStyle = '#FF9500';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
        }

        // 7. Hover Reticle in Interactive Placement Modes or Pose Estimation Mode
        if ((isSettingPose || mode === 'autonomous' || mode === 'p2p') && hoverCoordsRef.current && !isRecallMode) {
            const hPos = worldToScreen(hoverCoordsRef.current.x, hoverCoordsRef.current.y, info, canvas.width, canvas.height);
            const reticleColor = isSettingPose ? 'rgba(52, 199, 89, 0.95)' : 'rgba(255, 149, 0, 0.9)';
            ctx.save();
            ctx.beginPath();
            ctx.arc(hPos.x, hPos.y, 9, 0, 2 * Math.PI);
            ctx.strokeStyle = reticleColor;
            ctx.lineWidth = 1.8;
            ctx.setLineDash([3, 3]);
            ctx.stroke();

            ctx.beginPath();
            ctx.setLineDash([]);
            ctx.moveTo(hPos.x - 14, hPos.y);
            ctx.lineTo(hPos.x + 14, hPos.y);
            ctx.moveTo(hPos.x, hPos.y - 14);
            ctx.lineTo(hPos.x, hPos.y + 14);
            ctx.strokeStyle = reticleColor;
            ctx.stroke();

            // Coordinate hover tag
            ctx.font = 'bold 9px sans-serif';
            ctx.fillStyle = isSettingPose ? '#1E8E3E' : '#1C1C1E';
            ctx.fillText(
                `${isSettingPose ? 'POSE ' : ''}[${hoverCoordsRef.current.x.toFixed(2)}, ${hoverCoordsRef.current.y.toFixed(2)}]`,
                hPos.x + 12,
                hPos.y - 8
            );
            ctx.restore();
        }

        // 7b. Render Active 2D Pose Estimate Drag Arrow
        if (isSettingPose && poseDragStartRef.current) {
            const startScreen = worldToScreen(poseDragStartRef.current.x, poseDragStartRef.current.y, info, canvas.width, canvas.height);
            const endWorld = poseDragCurrentRef.current || poseDragStartRef.current;
            const endScreen = worldToScreen(endWorld.x, endWorld.y, info, canvas.width, canvas.height);

            const dxWorld = endWorld.x - poseDragStartRef.current.x;
            const dyWorld = endWorld.y - poseDragStartRef.current.y;
            const hasHeading = Math.hypot(dxWorld, dyWorld) > 0.05;
            const dragYaw = hasHeading ? Math.atan2(dyWorld, dxWorld) : activePose.yaw;

            ctx.save();
            // Green base ring
            ctx.beginPath();
            ctx.arc(startScreen.x, startScreen.y, 14, 0, 2 * Math.PI);
            ctx.fillStyle = 'rgba(52, 199, 89, 0.22)';
            ctx.fill();
            ctx.strokeStyle = '#34C759';
            ctx.lineWidth = 2;
            ctx.stroke();

            // Directional line if dragging
            if (hasHeading) {
                ctx.beginPath();
                ctx.moveTo(startScreen.x, startScreen.y);
                ctx.lineTo(endScreen.x, endScreen.y);
                ctx.strokeStyle = '#34C759';
                ctx.lineWidth = 3;
                ctx.stroke();
            }

            // Ghost robot arrow at start position rotated by dragYaw
            ctx.translate(startScreen.x, startScreen.y);
            ctx.rotate(-dragYaw);
            ctx.beginPath();
            ctx.moveTo(15, 0);
            ctx.lineTo(-10, 9);
            ctx.lineTo(-10, -9);
            ctx.closePath();
            ctx.fillStyle = '#34C759';
            ctx.fill();
            ctx.strokeStyle = 'white';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();

            // Angle degree label
            ctx.save();
            ctx.font = 'bold 10px sans-serif';
            ctx.fillStyle = '#1E8E3E';
            ctx.fillText(
                `θ = ${((dragYaw * 180) / Math.PI).toFixed(0)}°`,
                startScreen.x + 16,
                startScreen.y + 18
            );
            ctx.restore();
        }

        // 8. Render Robot Pose
        if (!isRecallMode) {
            const robotScreen = worldToScreen(activePose.x, activePose.y, info, canvas.width, canvas.height);
            ctx.save();
            ctx.translate(robotScreen.x, robotScreen.y);
            ctx.rotate(-activePose.yaw);

            // Heading flashlight cone
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(40, -15);
            ctx.lineTo(40, 15);
            ctx.closePath();
            ctx.fillStyle = 'rgba(255, 59, 48, 0.12)';
            ctx.fill();

            // Robot triangle
            ctx.beginPath();
            ctx.moveTo(12, 0);
            ctx.lineTo(-9, 8);
            ctx.lineTo(-9, -8);
            ctx.closePath();
            ctx.fillStyle = theme.colors.primary;
            ctx.fill();
            ctx.strokeStyle = 'white';
            ctx.lineWidth = 2;
            ctx.stroke();

            // Center pivot dot
            ctx.beginPath();
            ctx.arc(0, 0, 2.5, 0, 2 * Math.PI);
            ctx.fillStyle = 'white';
            ctx.fill();

            ctx.restore();
        }
    }, [
        getEffectiveMap,
        worldToMap,
        worldToScreen,
        zoom,
        pan,
        activePose,
        targetPoint,
        mode,
        waypoints,
        activeWaypointIndex,
        visibleHeatmaps,
        isRecallMode,
        recallInspection,
        handleFitMap,
        isSettingPose
    ]);

    const renderRef = useRef(render);
    renderRef.current = render;

    // Batched render scheduler using requestAnimationFrame to prevent event loop starvation
    const requestRender = useCallback(() => {
        if (animFrameIdRef.current === null) {
            animFrameIdRef.current = requestAnimationFrame(() => {
                animFrameIdRef.current = null;
                renderRef.current();
            });
        }
    }, []);

    const mapModeRef = useRef<'collect_new' | 'use_existing'>(mapMode);
    mapModeRef.current = mapMode;
    const savedMapRef = useRef<SavedOccupancyMap | null>(savedMap || null);
    savedMapRef.current = savedMap || null;

    useEffect(() => {
        mapModeRef.current = mapMode;
        savedMapRef.current = savedMap || null;
        if (mapMode === 'use_existing' || (savedMap && savedMap.data && savedMap.data.length > 0)) {
            isResetMapActiveRef.current = false;
            liveMapData.current = null;
            hasAutoCenteredRef.current = false;
        } else {
            hasAutoCenteredRef.current = false;
        }
        mapDirtyRef.current = true;
        requestRender();
    }, [savedMap, mapMode, recallInspection, isRecallMode, requestRender]);

    const onLiveMapUpdateRef = useRef(onLiveMapUpdate);
    onLiveMapUpdateRef.current = onLiveMapUpdate;
    const stampPoseWithLatestGasRef = useRef(stampPoseWithLatestGas);
    stampPoseWithLatestGasRef.current = stampPoseWithLatestGas;

    // Operator Map Reset Handler
    const handleResetMap = useCallback(() => {
        if (typeof window !== 'undefined') {
            const confirmed = window.confirm(
                'Reset SLAM map and start a clean survey from scratch?\n\n' +
                'This will clear the current map, reset robot odometry baselines, and purge recorded telemetry samples.'
            );
            if (!confirmed) return;
        }

        // 1. Tell backend ROS 2 relay to clear costmaps & restart SLAM Toolbox
        RosConnection.getInstance().resetMap();

        // 2. Mark reset active to stop falling back to old savedMap and ignore stale dying frames
        resetTimestampRef.current = Date.now();
        isResetMapActiveRef.current = true;
        liveMapData.current = null;
        mapDirtyRef.current = true;
        markers.current = [];
        plannedPath.current = [];
        lastRecordedPoseRef.current = null;
        gasHeatmapsRef.current = createEmptyHeatmapStores();
        setLatestGasValues({ methane: null, flammable: null, airQuality: null });

        if (offscreenMapCanvasRef.current) {
            const ctx = offscreenMapCanvasRef.current.getContext('2d');
            if (ctx) {
                ctx.fillStyle = '#FAFBFC';
                ctx.fillRect(0, 0, offscreenMapCanvasRef.current.width, offscreenMapCanvasRef.current.height);
            }
        }

        if (onResetMap) {
            onResetMap();
        }

        if (onLiveMapUpdateRef.current) {
            onLiveMapUpdateRef.current({
                info: FALLBACK_MAP_INFO,
                data: [],
            });
        }

        // 3. Re-focus viewport on robot and render clean blank state immediately
        handleFocusRobot();
        renderRef.current();
    }, [handleFocusRobot, onResetMap]);

    // Window Resize Observer to keep canvas sharp
    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;

        const observer = new ResizeObserver(() => {
            requestRender();
        });
        observer.observe(container);
        return () => observer.disconnect();
    }, [requestRender]);

    // ROS Subscriptions (Auto-rebinds whenever RosConnection connects or reconnects)
    useEffect(() => {
        const ros = RosConnection.getInstance();
        let activeTopics: any[] = [];

        const cleanupTopics = () => {
            activeTopics.forEach(t => {
                try {
                    if (t) t.unsubscribe();
                } catch {
                    // ignore
                }
            });
            activeTopics = [];
        };

        const setupSubscriptions = () => {
            cleanupTopics();

            const mapTopic = ros.createTopic('/map', 'nav_msgs/OccupancyGrid', { queue_length: 1, throttle_rate: 500 });
            if (mapTopic) {
                mapTopic.subscribe((message: any) => {
                    // In Static Map Server mode ('use_existing'), never overwrite the chosen map with SLAM frames
                    if (
                        mapModeRef.current === 'use_existing' ||
                        (savedMapRef.current && savedMapRef.current.data && savedMapRef.current.data.length > 0)
                    ) {
                        return;
                    }
                    // Ignore dying frames for 500ms right after an explicit reset
                    if (Date.now() - resetTimestampRef.current < 500) {
                        return;
                    }
                    isResetMapActiveRef.current = false;
                    liveMapData.current = message;
                    mapDirtyRef.current = true;
                    if (onLiveMapUpdateRef.current) {
                        onLiveMapUpdateRef.current({
                            info: message.info,
                            data: message.data,
                        });
                    }
                    requestRender();
                });
                activeTopics.push(mapTopic);
            }

            const odomTopic = ros.createTopic('/odom', 'nav_msgs/Odometry', { queue_length: 1, throttle_rate: 50 });
            if (odomTopic) {
                odomTopic.subscribe((message: any) => {
                    // When parent provides transformed externalRobotPose (with 2D initial pose offset),
                    // do NOT overwrite activePoseRef or stamp gas at raw un-offset odom coordinates!
                    if (hasExternalPoseRef.current) {
                        return;
                    }
                    const pose = message.pose.pose;
                    const q = pose.orientation;
                    const yaw = Math.atan2(2.0 * (q.w * q.z + q.x * q.y), 1.0 - 2.0 * (q.y * q.y + q.z * q.z));
                    const nextPose = {
                        x: pose.position.x,
                        y: pose.position.y,
                        yaw: yaw
                    };
                    internalRobotPose.current = nextPose;
                    activePoseRef.current = nextPose;
                    stampPoseWithLatestGasRef.current(nextPose.x, nextPose.y);
                    requestRender();
                });
                activeTopics.push(odomTopic);
            }

            const markersTopic = ros.createTopic('/map_markers', 'std_msgs/String', { queue_length: 1, throttle_rate: 100 });
            if (markersTopic) {
                markersTopic.subscribe((message: any) => {
                    try {
                        const newMarker = JSON.parse(message.data);
                        const index = markers.current.findIndex(m => m.id === newMarker.id);
                        if (index > -1) markers.current[index] = newMarker;
                        else markers.current.push(newMarker);
                        requestRender();
                    } catch (e) {
                        console.error("Failed to parse marker:", e);
                    }
                });
                activeTopics.push(markersTopic);
            }

            const pathTopic = ros.createTopic('/planned_path', 'nav_msgs/Path', { queue_length: 1, throttle_rate: 200 });
            if (pathTopic) {
                pathTopic.subscribe((message: any) => {
                    plannedPath.current = message.poses.map((p: any) => ({
                        x: p.pose.position.x,
                        y: p.pose.position.y
                    }));
                    requestRender();
                });
                activeTopics.push(pathTopic);
            }

            GAS_SENSORS.forEach(sensor => {
                const topic = ros.createTopic(sensor.topic, 'std_msgs/Float32', { queue_length: 1, throttle_rate: 100 });
                if (topic) {
                    topic.subscribe((message: any) => {
                        if (typeof message.data === 'number' && Number.isFinite(message.data)) {
                            const val = message.data;
                            latestGasRef.current[sensor.id] = val;
                            setLatestGasValues(prev => ({ ...prev, [sensor.id]: val }));
                            const pose = activePoseRef.current;
                            recordGasSample(gasHeatmapsRef.current[sensor.id], pose.x, pose.y, val);
                            requestRender();
                        }
                    });
                    activeTopics.push(topic);
                }
            });

            requestRender();
        };

        const cleanup = ros.subscribeStatus((connected) => {
            setIsConnected(connected);
            if (connected) {
                setupSubscriptions();
            } else {
                cleanupTopics();
            }
        });

        return () => {
            cleanup();
            cleanupTopics();
            if (animFrameIdRef.current !== null) {
                cancelAnimationFrame(animFrameIdRef.current);
                animFrameIdRef.current = null;
            }
        };
    }, [requestRender]);

    useEffect(() => {
        if (externalRobotPose) {
            stampPoseWithLatestGas(externalRobotPose.x, externalRobotPose.y);
        }
        render();
    }, [
        targetPoint,
        externalRobotPose,
        visibleHeatmaps,
        stampPoseWithLatestGas,
        render,
        savedMap,
        recallInspection,
        isRecallMode,
        waypoints,
        activeWaypointIndex
    ]);

    // Mouse Interaction Handlers for Zoom and Pan
    const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
        e.preventDefault();
        const canvas = canvasRef.current;
        if (!canvas) return;

        const rect = canvas.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;

        const zoomFactor = e.deltaY < 0 ? 1.15 : 0.87;
        const nextZoom = Math.min(10.0, Math.max(0.5, zoom * zoomFactor));

        // Keep position under mouse stable while zooming
        const newPanX = mouseX - canvas.width / 2 - (mouseX - canvas.width / 2 - pan.x) * (nextZoom / zoom);
        const newPanY = mouseY - canvas.height / 2 - (mouseY - canvas.height / 2 - pan.y) * (nextZoom / zoom);

        setZoom(nextZoom);
        setPan({ x: newPanX, y: newPanY });
    };

    const applyInitialPose = useCallback((x: number, y: number, yaw: number) => {
        RosConnection.getInstance().setInitialPose(x, y, yaw);
        internalRobotPose.current = { x, y, yaw };
        activePoseRef.current = { x, y, yaw };
        if (onSetInitialPose) {
            onSetInitialPose(x, y, yaw);
        }
        poseDragStartRef.current = null;
        poseDragCurrentRef.current = null;
        isDraggingPoseRef.current = false;
        setIsSettingPose(false);
        const deg = ((yaw * 180) / Math.PI).toFixed(0);
        setPoseToast(`Robot Pose Initialized: X=${x.toFixed(2)}m, Y=${y.toFixed(2)}m, θ=${deg}°`);
        setTimeout(() => setPoseToast(null), 3500);
        requestRender();
    }, [onSetInitialPose, requestRender]);

    const handleTogglePoseMode = () => {
        if (isRecallMode) return;
        setIsSettingPose(prev => {
            const next = !prev;
            if (next) {
                setManualPoseX(activePose.x.toFixed(2));
                setManualPoseY(activePose.y.toFixed(2));
                setManualPoseYawDeg(((activePose.yaw * 180) / Math.PI).toFixed(0));
            } else {
                poseDragStartRef.current = null;
                poseDragCurrentRef.current = null;
                isDraggingPoseRef.current = false;
            }
            requestRender();
            return next;
        });
    };

    const handleApplyManualPose = () => {
        const x = parseFloat(manualPoseX);
        const y = parseFloat(manualPoseY);
        const yawDeg = parseFloat(manualPoseYawDeg);
        if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(yawDeg)) {
            applyInitialPose(x, y, (yawDeg * Math.PI) / 180);
        }
    };

    const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
        const canvas = canvasRef.current;
        if (isSettingPose && !isRecallMode && canvas) {
            const rect = canvas.getBoundingClientRect();
            const screenX = e.clientX - rect.left;
            const screenY = e.clientY - rect.top;
            const effMap = getEffectiveMap();
            const info = effMap ? effMap.info : FALLBACK_MAP_INFO;
            const worldCoords = screenToWorld(screenX, screenY, info, canvas.width, canvas.height);

            poseDragStartRef.current = worldCoords;
            poseDragCurrentRef.current = worldCoords;
            isDraggingPoseRef.current = true;
            setManualPoseX(worldCoords.x.toFixed(2));
            setManualPoseY(worldCoords.y.toFixed(2));
            requestRender();
            return;
        }

        // In autonomous or p2p mode (left-click without Shift), click & drag sets waypoint + final heading
        if ((mode === 'autonomous' || mode === 'p2p') && !isRecallMode && e.button === 0 && !e.shiftKey && canvas) {
            const rect = canvas.getBoundingClientRect();
            const screenX = e.clientX - rect.left;
            const screenY = e.clientY - rect.top;
            const effMap = getEffectiveMap();
            const info = effMap ? effMap.info : FALLBACK_MAP_INFO;
            const worldCoords = screenToWorld(screenX, screenY, info, canvas.width, canvas.height);

            goalDragStartRef.current = worldCoords;
            goalDragCurrentRef.current = worldCoords;
            isDraggingGoalRef.current = true;
            requestRender();
            return;
        }

        dragStartRef.current = { x: e.clientX, y: e.clientY };
        panStartRef.current = { ...pan };
        hasDraggedRef.current = false;
        setIsDragging(true);
    };

    const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        const screenX = e.clientX - rect.left;
        const screenY = e.clientY - rect.top;

        if (isSettingPose && isDraggingPoseRef.current && poseDragStartRef.current) {
            const effMap = getEffectiveMap();
            const info = effMap ? effMap.info : FALLBACK_MAP_INFO;
            const worldCoords = screenToWorld(screenX, screenY, info, canvas.width, canvas.height);
            poseDragCurrentRef.current = worldCoords;
            const dx = worldCoords.x - poseDragStartRef.current.x;
            const dy = worldCoords.y - poseDragStartRef.current.y;
            if (Math.hypot(dx, dy) > 0.05) {
                const yaw = Math.atan2(dy, dx);
                setManualPoseYawDeg(((yaw * 180) / Math.PI).toFixed(0));
            }
            requestRender();
            return;
        }

        if (isDraggingGoalRef.current && goalDragStartRef.current) {
            const effMap = getEffectiveMap();
            const info = effMap ? effMap.info : FALLBACK_MAP_INFO;
            const worldCoords = screenToWorld(screenX, screenY, info, canvas.width, canvas.height);
            goalDragCurrentRef.current = worldCoords;
            requestRender();
            return;
        }

        if (isDragging && dragStartRef.current) {
            const dx = e.clientX - dragStartRef.current.x;
            const dy = e.clientY - dragStartRef.current.y;
            if (Math.hypot(dx, dy) > 4) {
                hasDraggedRef.current = true;
            }
            setPan({
                x: panStartRef.current.x + dx,
                y: panStartRef.current.y + dy,
            });
            return;
        }

        // Hover reticle calculation
        const effMap = getEffectiveMap();
        const info = effMap ? effMap.info : FALLBACK_MAP_INFO;
        hoverCoordsRef.current = screenToWorld(screenX, screenY, info, canvas.width, canvas.height);
        requestRender();
    };

    const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
        const canvas = canvasRef.current;
        if (isSettingPose && isDraggingPoseRef.current && poseDragStartRef.current && canvas) {
            const rect = canvas.getBoundingClientRect();
            const screenX = e.clientX - rect.left;
            const screenY = e.clientY - rect.top;
            const effMap = getEffectiveMap();
            const info = effMap ? effMap.info : FALLBACK_MAP_INFO;
            const worldCoords = screenToWorld(screenX, screenY, info, canvas.width, canvas.height);

            const dx = worldCoords.x - poseDragStartRef.current.x;
            const dy = worldCoords.y - poseDragStartRef.current.y;
            const finalYaw = Math.hypot(dx, dy) > 0.08 ? Math.atan2(dy, dx) : activePose.yaw;
            applyInitialPose(poseDragStartRef.current.x, poseDragStartRef.current.y, finalYaw);
            return;
        }

        if (isDraggingGoalRef.current && goalDragStartRef.current && canvas) {
            const rect = canvas.getBoundingClientRect();
            const screenX = e.clientX - rect.left;
            const screenY = e.clientY - rect.top;
            const effMap = getEffectiveMap();
            const info = effMap ? effMap.info : FALLBACK_MAP_INFO;
            const worldCoords = screenToWorld(screenX, screenY, info, canvas.width, canvas.height);

            const start = goalDragStartRef.current;
            const dx = worldCoords.x - start.x;
            const dy = worldCoords.y - start.y;
            const finalYaw = Math.hypot(dx, dy) > 0.08 ? Math.atan2(dy, dx) : undefined;

            goalDragStartRef.current = null;
            goalDragCurrentRef.current = null;
            isDraggingGoalRef.current = false;

            const pointWithYaw: Point = { x: start.x, y: start.y, yaw: finalYaw };
            if (mode === 'autonomous' && onAddWaypoint) {
                onAddWaypoint(pointWithYaw);
            } else if (onSetTarget) {
                onSetTarget(pointWithYaw);
            }
            requestRender();
            return;
        }

        setIsDragging(false);
        dragStartRef.current = null;

        if (hasDraggedRef.current) {
            // Finished panning gesture; do not drop waypoint
            hasDraggedRef.current = false;
            return;
        }

        if (isRecallMode || !canvas) return;

        const rect = canvas.getBoundingClientRect();
        const screenX = e.clientX - rect.left;
        const screenY = e.clientY - rect.top;
        const effMap = getEffectiveMap();
        const info = effMap ? effMap.info : FALLBACK_MAP_INFO;
        const worldCoords = screenToWorld(screenX, screenY, info, canvas.width, canvas.height);

        if (mode === 'autonomous' && onAddWaypoint) {
            onAddWaypoint(worldCoords);
        } else if (onSetTarget) {
            onSetTarget(worldCoords);
        }
    };

    const handleMouseLeave = () => {
        setIsDragging(false);
        dragStartRef.current = null;
        if (isDraggingPoseRef.current) {
            isDraggingPoseRef.current = false;
            poseDragStartRef.current = null;
            poseDragCurrentRef.current = null;
        }
        if (isDraggingGoalRef.current) {
            isDraggingGoalRef.current = false;
            goalDragStartRef.current = null;
            goalDragCurrentRef.current = null;
        }
        if (hoverCoordsRef.current) {
            hoverCoordsRef.current = null;
            render();
        }
    };

    // Zoom Button Handlers
    const handleZoomIn = () => {
        setZoom(prev => Math.min(10.0, prev * 1.25));
    };

    const handleZoomOut = () => {
        setZoom(prev => Math.max(0.5, prev / 1.25));
    };

    const handleResetView = () => {
        setZoom(2.8);
        setPan({ x: 0, y: 0 });
    };

    // Heatmap Toggles
    const handleToggleHeatmap = (sensorId: GasSensorId) => {
        setVisibleHeatmaps(prev => ({
            ...prev,
            [sensorId]: !prev[sensorId],
        }));
    };

    const allHeatmapsVisible = GAS_SENSORS.every(s => visibleHeatmaps[s.id]);

    const handleToggleAllHeatmaps = () => {
        const nextState = !allHeatmapsVisible;
        setVisibleHeatmaps({
            methane: nextState,
            flammable: nextState,
            airQuality: nextState,
        });
    };

    const handleClearHeatmaps = () => {
        if (isRecallMode) return;
        gasHeatmapsRef.current = createEmptyHeatmapStores();
        lastRecordedPoseRef.current = null;
        requestRender();
    };

    const isWaypointAddMode = (mode === 'autonomous' || mode === 'p2p') && !isRecallMode;
    const isStaticServerMode = mapMode === 'use_existing' || Boolean(savedMap && savedMap.data && savedMap.data.length > 0 && !isResetMapActiveRef.current);

    return (
        <Container
            ref={containerRef}
            $isClickable={isWaypointAddMode || isSettingPose}
            $isRecall={isRecallMode}
            $isDragging={isDragging}
        >
            {isRecallMode ? (
                <Badge $recall>
                    <History size={14} color="#5AC8FA" />
                    RECALLED INSPECTION | {recallInspection?.id || 'ARCHIVED'} ({recallInspection?.title})
                </Badge>
            ) : (
                <Badge>
                    <Crosshair size={14} color={theme.colors.primary} />
                    {isStaticServerMode
                        ? 'STATIC MAP SERVER (UNMODIFIED)'
                        : mode === 'autonomous'
                        ? 'AUTONOMOUS INSPECTION MAP'
                        : mode === 'manual'
                        ? 'LIVE SLAM MAPPING ACTIVE'
                        : 'POINT_TO_POINT_MISSION_MAP'}
                </Badge>
            )}

            <TopRightBar>
                {isRecallMode && (
                    <ModeHint $variant="info">
                        <History size={12} />
                        HISTORICAL RECALL MODE
                    </ModeHint>
                )}

                {!isRecallMode && mode === 'autonomous' && (
                    <ModeHint $variant="warning">
                        <MapPin size={12} />
                        CLICK & DRAG WAYPOINT + HEADING ({waypoints.length})
                    </ModeHint>
                )}

                {!isRecallMode && mode === 'manual' && (
                    <ModeHint $variant={isStaticServerMode ? 'info' : 'success'}>
                        <Navigation size={12} />
                        {isStaticServerMode ? 'STATIC MAP LOCKED' : 'SLAM MAPPING ACTIVE'}
                    </ModeHint>
                )}

                {!isRecallMode && (
                    <InitPoseButton
                        $active={isSettingPose}
                        onClick={handleTogglePoseMode}
                        title="Initialize or update robot position & heading on map at any time (2D Pose Estimate)"
                    >
                        <Crosshair size={12} />
                        <span>{isSettingPose ? 'CANCEL POSE' : 'SET ROBOT POSE'}</span>
                    </InitPoseButton>
                )}

                {!isRecallMode && !isStaticServerMode && (
                    <ResetMapButton onClick={handleResetMap} title="Reset SLAM Map & Restart Clean Survey">
                        <Eraser size={11} />
                        <span>RESET MAP</span>
                    </ResetMapButton>
                )}
            </TopRightBar>

            {/* Floating 2D Pose Initialization Banner */}
            {isSettingPose && !isRecallMode && (
                <PoseToolBanner>
                    <div className="header">
                        <span>🎯 Initialize Robot Starting Position</span>
                    </div>
                    <div className="hint">
                        Click & drag on the map to set the robot&apos;s location and heading arrow, or enter coordinates:
                    </div>
                    <div className="inputs">
                        <label>
                            X:
                            <input
                                type="number"
                                step="0.1"
                                value={manualPoseX}
                                onChange={e => setManualPoseX(e.target.value)}
                            />
                            m
                        </label>
                        <label>
                            Y:
                            <input
                                type="number"
                                step="0.1"
                                value={manualPoseY}
                                onChange={e => setManualPoseY(e.target.value)}
                            />
                            m
                        </label>
                        <label>
                            θ:
                            <input
                                type="number"
                                step="5"
                                value={manualPoseYawDeg}
                                onChange={e => setManualPoseYawDeg(e.target.value)}
                            />
                            °
                        </label>
                        <button type="button" className="apply" onClick={handleApplyManualPose}>
                            Apply
                        </button>
                        <button type="button" className="cancel" onClick={handleTogglePoseMode}>
                            Cancel
                        </button>
                    </div>
                </PoseToolBanner>
            )}

            {/* Confirmation Toast after Pose Update */}
            {poseToast && (
                <PoseToastBanner>
                    <Crosshair size={12} />
                    <span>{poseToast}</span>
                </PoseToastBanner>
            )}

            {/* Map View Controls (Zoom, Pan, Focus, Fit) */}
            <ViewControls>
                {!isRecallMode && (
                    <ControlButton
                        $active={isSettingPose}
                        onClick={handleTogglePoseMode}
                        title="Set Robot Starting Pose on Map (2D Pose Estimate)"
                    >
                        <Crosshair size={14} />
                    </ControlButton>
                )}
                <ControlButton onClick={handleZoomIn} title="Zoom In (+)">
                    <ZoomIn size={14} />
                </ControlButton>
                <ZoomBadge>{Math.round(zoom * 100)}%</ZoomBadge>
                <ControlButton onClick={handleZoomOut} title="Zoom Out (-)">
                    <ZoomOut size={14} />
                </ControlButton>
                <ControlButton onClick={handleFocusRobot} title="Focus & Center on Robot">
                    <LocateFixed size={14} />
                </ControlButton>
                <ControlButton onClick={handleFitMap} title="Auto-Fit Mapped Area">
                    <Maximize2 size={13} />
                </ControlButton>
                <ControlButton onClick={handleResetView} title="Reset View">
                    <RotateCcw size={12} />
                </ControlButton>
                {!isRecallMode && (
                    <DangerControlButton onClick={handleResetMap} title="Reset SLAM Map & Restart Clean Survey">
                        <Eraser size={13} />
                    </DangerControlButton>
                )}
            </ViewControls>

            <CanvasWrapper>
                <Canvas
                    ref={canvasRef}
                    onWheel={handleWheel}
                    onMouseDown={handleMouseDown}
                    onMouseMove={handleMouseMove}
                    onMouseUp={handleMouseUp}
                    onMouseLeave={handleMouseLeave}
                />
            </CanvasWrapper>

            <HeatmapPanel>
                <HeatmapHeader>
                    <HeatmapTitle>
                        <Layers size={11} color={theme.colors.primary} />
                        {isRecallMode ? 'SAVED GAS HEATMAPS' : 'LIVE GAS HEATMAPS'}
                    </HeatmapTitle>
                    <HeatmapActions>
                        <SmallActionButton
                            type="button"
                            onClick={handleToggleAllHeatmaps}
                            title={allHeatmapsVisible ? 'Hide all gas heatmaps' : 'Show all gas heatmaps'}
                        >
                            {allHeatmapsVisible ? 'NONE' : 'ALL'}
                        </SmallActionButton>
                        {!isRecallMode && (
                            <SmallActionButton
                                type="button"
                                onClick={handleClearHeatmaps}
                                title="Clear recorded gas heatmap samples"
                                aria-label="Clear gas heatmaps"
                            >
                                <Trash2 size={9} />
                            </SmallActionButton>
                        )}
                    </HeatmapActions>
                </HeatmapHeader>

                <SensorToggleList>
                    {GAS_SENSORS.map(sensor => {
                        const isActive = visibleHeatmaps[sensor.id];
                        let formattedVal = 'WAIT';

                        if (isRecallMode && recallInspection) {
                            const peak = recallInspection.peakGas?.[sensor.id] || 0;
                            const sampleCount = recallInspection.gasHeatmaps?.[sensor.id]?.length || 0;
                            formattedVal = `${peak.toFixed(sensor.decimals)} ${sensor.unit} (${sampleCount} pts)`;
                        } else {
                            const latestVal = latestGasValues[sensor.id];
                            formattedVal =
                                latestVal !== null
                                    ? `${latestVal.toFixed(sensor.decimals)} ${sensor.unit}`
                                    : 'WAIT';
                        }

                        return (
                            <SensorToggleButton
                                key={sensor.id}
                                type="button"
                                $active={isActive}
                                $color={sensor.colorHex}
                                onClick={() => handleToggleHeatmap(sensor.id)}
                                aria-pressed={isActive}
                                title={`Toggle ${sensor.label} heatmap overlay`}
                            >
                                <SensorToggleLeft>
                                    <ColorSwatch $active={isActive} $color={sensor.colorHex} />
                                    <span>{sensor.label}</span>
                                </SensorToggleLeft>
                                <SensorReadingText>{formattedVal}</SensorReadingText>
                            </SensorToggleButton>
                        );
                    })}
                </SensorToggleList>
            </HeatmapPanel>

            <Legend>
                {!isRecallMode && <LegendItem $color={theme.colors.primary}>Robot Position</LegendItem>}
                <LegendItem $color="#FF9500">Active Waypoint / Route</LegendItem>
                <LegendItem $color="#34C759">Reached Waypoint</LegendItem>
                <LegendItem $color="#1C1C1E">Pending Waypoint</LegendItem>
                <LegendItem $color="#007AFF">Planned Path</LegendItem>
            </Legend>
        </Container>
    );
}
