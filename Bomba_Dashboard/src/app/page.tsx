'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import styled from 'styled-components';
import CameraView from "@/components/CameraView";
import MapView from "@/components/MapView";
import OdomStats from "@/components/OdomStats";
import SensorGrid from "@/components/SensorGrid";
import ManualControl from "@/components/ManualControl";
import InspectionHub from "@/components/InspectionHub";
import {
  Bot,
  Power,
  Wifi,
  ShieldCheck,
  Settings,
  BatteryCharging,
  Navigation2,
  History,
  PlusCircle,
  ArrowLeft,
  MapPin,
  Clock,
  Layers,
  Sparkles
} from 'lucide-react';
import { theme } from '@/lib/theme';
import RosConnection from '@/lib/ros/RosConnection';
import {
  InspectionRecord,
  InspectionWaypoint,
  SavedOccupancyMap,
  LocationRecord,
  loadInspections,
  saveInspections,
  loadLocations,
  saveLocations,
  createNewInspection,
  getStoredActiveInspectionId,
  setStoredActiveInspectionId,
  getLatestSavedMap,
  getLocationLatestMap,
} from '@/lib/inspections';
import {
  GasHeatmapStores,
  serializeHeatmapStores,
  GAS_SENSORS
} from "@/lib/gasHeatmap";

interface Point {
  x: number;
  y: number;
  yaw?: number;
}

const DashboardWrapper = styled.div`
  height: 100vh;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  overflow: hidden;
  background: ${theme.colors.background};
`;

const Header = styled.header`
  background: white;
  border: 3px solid ${theme.colors.primary};
  border-radius: ${theme.radius.lg};
  padding: 8px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  box-shadow: ${theme.shadows.soft};
  flex-shrink: 0;
  gap: 12px;
`;

const Branding = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
`;

const LogoBox = styled.div`
  background: ${theme.colors.primary};
  padding: 6px;
  border-radius: 8px;
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
`;

const TitleGroup = styled.div`
  h1 {
    font-size: 16px;
    font-weight: 900;
    text-transform: uppercase;
    color: ${theme.colors.text};
    span { color: ${theme.colors.primary}; }
    line-height: 1;
  }
  p {
    font-size: 7.5px;
    font-weight: 800;
    color: ${theme.colors.textLight};
    text-transform: uppercase;
    letter-spacing: 0.8px;
  }
`;

const NavBackBtn = styled.button`
  background: white;
  border: 1.5px solid ${theme.colors.border};
  border-radius: ${theme.radius.md};
  padding: 6px 10px;
  font-size: 9px;
  font-weight: 900;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: ${theme.colors.text};
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 6px;
  transition: all 0.15s ease;

  &:hover {
    border-color: ${theme.colors.primary};
    background: ${theme.colors.background};
  }
`;

const LocationBadge = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  background: ${theme.colors.background};
  border: 1px solid ${theme.colors.border};
  border-radius: 6px;
  padding: 5px 10px;
  font-size: 9.5px;
  font-weight: 900;
  color: ${theme.colors.text};
  text-transform: uppercase;
  max-width: 280px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const InspectionSelectorBar = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  background: ${theme.colors.background};
  border: 1px solid ${theme.colors.border};
  border-radius: ${theme.radius.md};
  padding: 4px 8px;
`;

const InspectionSelect = styled.select`
  background: white;
  border: 1px solid ${theme.colors.border};
  border-radius: 6px;
  padding: 4px 6px;
  font-size: 9px;
  font-weight: 800;
  color: ${theme.colors.text};
  cursor: pointer;
  outline: none;
`;

const MiniButton = styled.button<{ $primary?: boolean }>`
  background: ${props => props.$primary ? theme.colors.primary : 'white'};
  color: ${props => props.$primary ? 'white' : theme.colors.text};
  border: 1px solid ${props => props.$primary ? theme.colors.primary : theme.colors.border};
  border-radius: 6px;
  padding: 4px 7px;
  font-size: 8.5px;
  font-weight: 900;
  text-transform: uppercase;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 4px;
  transition: all 0.15s ease;

  &:hover {
    filter: brightness(1.05);
  }
`;

const Controls = styled.div`
  display: flex;
  gap: 16px;
  align-items: center;
`;

const StatusItem = styled.div<{ $color: string }>`
  display: flex;
  align-items: center;
  gap: 6px;
  .icon { color: ${props => props.$color}; }
  .text {
    line-height: 1.1;
    .label { font-size: 7.5px; font-weight: 900; color: ${theme.colors.textLight}; }
    .val { font-size: 9.5px; font-weight: 900; color: ${theme.colors.text}; }
  }
`;

const RecallBanner = styled.div`
  background: #007AFF;
  color: white;
  border-radius: ${theme.radius.md};
  padding: 6px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 10px;
  font-weight: 800;
  box-shadow: 0 2px 8px rgba(0, 122, 255, 0.25);
  flex-shrink: 0;
`;

const Grid = styled.main`
  flex: 1;
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  grid-template-rows: repeat(6, minmax(0, 1fr));
  gap: 12px;
  min-height: 0;
  overflow: hidden;
`;

const GridItem = styled.div<{ $span: number; $rowSpan: number; $colStart?: number; $rowStart?: number }>`
  grid-column: ${props => props.$colStart ? `${props.$colStart} / span ${props.$span}` : `span ${props.$span}`};
  grid-row: ${props => props.$rowStart ? `${props.$rowStart} / span ${props.$rowSpan}` : `span ${props.$rowSpan}`};
  min-height: 0;
  min-width: 0;
  height: 100%;
  position: relative;
  overflow: hidden;
`;

export default function Home() {
  // Navigation View State: 'hub' (List of Inspections / Locations) or 'dashboard' (Active live telemetry)
  const [currentView, setCurrentView] = useState<'hub' | 'dashboard'>('hub');

  const [locations, setLocations] = useState<LocationRecord[]>([]);
  const [inspections, setInspections] = useState<InspectionRecord[]>([]);
  const [activeInspectionId, setActiveInspectionId] = useState<string>('INSP-001');
  const [recallingInspectionId, setRecallingInspectionId] = useState<string | null>(null);

  const [mode, setMode] = useState<'manual' | 'autonomous'>('manual');
  const [waypoints, setWaypoints] = useState<InspectionWaypoint[]>([]);
  const [activeWaypointIndex, setActiveWaypointIndex] = useState<number>(0);
  const [targetPoint, setTargetPoint] = useState<Point | null>(null);
  const [robotPose, setRobotPose] = useState({ x: 0, y: 0, yaw: 0 });
  const [isNavigating, setIsNavigating] = useState(false);
  const [isEstopActive, setIsEstopActive] = useState(false);
  const [isRosConnected, setIsRosConnected] = useState(false);
  const [isLoopPatrol, setIsLoopPatrol] = useState(false);
  const [autonomousSpeed, setAutonomousSpeed] = useState<number>(0.22);

  const [cycleDistance, setCycleDistance] = useState<number>(0);
  const [cycleDuration, setCycleDuration] = useState<number>(0);
  const lastPoseRef = useRef<{ x: number; y: number } | null>(null);
  const lastGoalDispatchTimeRef = useRef<number>(0);
  const latestRawOdomRef = useRef<{ x: number; y: number; yaw: number }>({ x: 0, y: 0, yaw: 0 });
  const initialPoseOffsetRef = useRef<{
    initMap: { x: number; y: number; yaw: number };
    rawOdom: { x: number; y: number; yaw: number };
  } | null>(null);

  const liveMapRef = useRef<SavedOccupancyMap | null>(null);
  const liveHeatmapStoresRef = useRef<GasHeatmapStores | null>(null);
  const peakGasRef = useRef<Record<string, number>>({
    methane: 0,
    flammable: 0,
    airQuality: 0,
  });

  // 1. Initialize or load inspections & locations from storage on mount
  useEffect(() => {
    const locs = loadLocations();
    setLocations(locs);

    const loaded = loadInspections();
    if (loaded.length > 0) {
      setInspections(loaded);
      const storedActiveId = getStoredActiveInspectionId();
      const currentActive = loaded.find(i => i.id === storedActiveId && i.status === 'active')
        || loaded.find(i => i.status === 'active')
        || loaded[loaded.length - 1];

      setActiveInspectionId(currentActive.id);
      setMode(currentActive.mode || 'manual');
      setWaypoints(currentActive.waypoints || []);
      setCycleDistance(currentActive.distanceMeters || 0);
      setCycleDuration(currentActive.durationSeconds || 0);
      if (currentActive.savedMap) {
        liveMapRef.current = currentActive.savedMap;
      }
    } else {
      // First time deployment: Initial cycle with first location
      const firstLoc = locs[0];
      const initialCycle = createNewInspection(
        1,
        'manual',
        null,
        `${firstLoc.name} - Initial Baseline Scan`,
        firstLoc.id,
        firstLoc.name,
        'Mrayap Operations Squad'
      );
      const initialList = [initialCycle];
      setInspections(initialList);
      setActiveInspectionId(initialCycle.id);
      setStoredActiveInspectionId(initialCycle.id);
      saveInspections(initialList);
      setMode('manual');
    }
  }, []);

  // 2. Inspection duration counter for active inspection
  useEffect(() => {
    if (recallingInspectionId || currentView !== 'dashboard') return;
    const timer = setInterval(() => {
      setCycleDuration(prev => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [recallingInspectionId, currentView]);

  // 3. Odometry subscription (/odom_filtered from TF map->base_footprint, with /odom fallback)
  // Automatically re-subscribes whenever RosConnection connects or reconnects!
  useEffect(() => {
    const ros = RosConnection.getInstance();
    let lastFilteredTime = 0;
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

    const handlePoseMessage = (message: any, isFiltered: boolean) => {
      const now = Date.now();
      if (!isFiltered && now - lastFilteredTime < 1000) return;
      if (isFiltered) lastFilteredTime = now;

      const pose = message.pose.pose;
      const q = pose.orientation;
      const rawYaw = Math.atan2(2.0 * (q.w * q.z + q.x * q.y), 1.0 - 2.0 * (q.y * q.y + q.z * q.z));
      const rawPos = {
        x: pose.position.x,
        y: pose.position.y,
        yaw: rawYaw
      };

      let currentPos = rawPos;
      if (!isFiltered) {
        latestRawOdomRef.current = rawPos;
        if (initialPoseOffsetRef.current) {
          const { initMap, rawOdom } = initialPoseOffsetRef.current;
          const deltaYaw = initMap.yaw - rawOdom.yaw;
          const dx = rawPos.x - rawOdom.x;
          const dy = rawPos.y - rawOdom.y;
          currentPos = {
            x: initMap.x + dx * Math.cos(deltaYaw) - dy * Math.sin(deltaYaw),
            y: initMap.y + dx * Math.sin(deltaYaw) + dy * Math.cos(deltaYaw),
            yaw: initMap.yaw + (rawPos.yaw - rawOdom.yaw),
          };
        }
      }

      setRobotPose(currentPos);

      // Compute incremental distance
      if (lastPoseRef.current) {
        const step = Math.hypot(currentPos.x - lastPoseRef.current.x, currentPos.y - lastPoseRef.current.y);
        if (step > 0.02 && step < 5.0) {
          setCycleDistance(prev => prev + step);
        }
      }
      lastPoseRef.current = { x: currentPos.x, y: currentPos.y };
    };

    const setupSubscriptions = () => {
      cleanupTopics();

      const odomFilteredTopic = ros.createTopic('/odom_filtered', 'nav_msgs/Odometry');
      if (odomFilteredTopic) {
        odomFilteredTopic.subscribe((msg: any) => handlePoseMessage(msg, true));
        activeTopics.push(odomFilteredTopic);
      }

      const odomTopic = ros.createTopic('/odom', 'nav_msgs/Odometry');
      if (odomTopic) {
        odomTopic.subscribe((msg: any) => handlePoseMessage(msg, false));
        activeTopics.push(odomTopic);
      }

      GAS_SENSORS.forEach(sensor => {
        const topic = ros.createTopic(sensor.topic, 'std_msgs/Float32');
        if (topic) {
          topic.subscribe((msg: any) => {
            if (typeof msg.data === 'number' && Number.isFinite(msg.data)) {
              const current = peakGasRef.current[sensor.id] || 0;
              if (msg.data > current) {
                peakGasRef.current[sensor.id] = msg.data;
              }
            }
          });
          activeTopics.push(topic);
        }
      });
    };

    const unsubStatus = ros.subscribeStatus((connected) => {
      setIsRosConnected(connected);
      if (connected) {
        setupSubscriptions();
      } else {
        cleanupTopics();
      }
    });

    return () => {
      unsubStatus();
      cleanupTopics();
    };
  }, []);

  // Dispatch goal to ROS navigation stack via path_relay (/move_base_simple/goal -> /goal_pose)
  const dispatchGoalToRos = useCallback((point: Point) => {
    lastGoalDispatchTimeRef.current = Date.now();
    const ros = RosConnection.getInstance();
    const angle = point.yaw !== undefined
      ? point.yaw
      : Math.atan2(point.y - robotPose.y, point.x - robotPose.x);

    const goalTopic = ros.createTopic('/move_base_simple/goal', 'geometry_msgs/PoseStamped');
    if (goalTopic) {
      goalTopic.publish({
        header: { frame_id: 'map', stamp: { sec: Math.floor(Date.now() / 1000), nsec: 0 } },
        pose: {
          position: { x: point.x, y: point.y, z: 0 },
          orientation: { x: 0, y: 0, z: Math.sin(angle / 2), w: Math.cos(angle / 2) }
        }
      });
    }

    const p2pStartTopic = ros.createTopic('/point_to_point/start', 'std_msgs/Bool');
    if (p2pStartTopic) {
      p2pStartTopic.publish({ data: true });
    }
  }, [robotPose]);

  // Stable live map update callback to prevent child re-subscription churn
  const handleLiveMapUpdate = useCallback((map: SavedOccupancyMap) => {
    liveMapRef.current = map;
  }, []);

  // Map Reset Handler: Clears live map buffer and removes persisted baseline from active inspection
  const handleResetMap = useCallback(() => {
    liveMapRef.current = null;
    if (activeInspectionId) {
      setInspections(prev =>
        prev.map(ins =>
          ins.id === activeInspectionId ? { ...ins, savedMap: null } : ins
        )
      );
    }
  }, [activeInspectionId]);

  // 4. Autonomous Waypoint Navigation Progression
  useEffect(() => {
    if (!isNavigating || waypoints.length === 0 || mode !== 'autonomous') return;

    // Prevent double-triggering on the exact tick a goal was just dispatched
    if (Date.now() - lastGoalDispatchTimeRef.current < 600) return;

    const currentWP = waypoints[activeWaypointIndex];
    if (!currentWP) {
      if (isLoopPatrol && waypoints.length > 1) {
        const resetWps: InspectionWaypoint[] = waypoints.map((wp, idx) => ({
          ...wp,
          status: idx === 0 ? 'navigating' : 'pending',
        }));
        setWaypoints(resetWps);
        setActiveWaypointIndex(0);
        dispatchGoalToRos({
          x: resetWps[0].x,
          y: resetWps[0].y,
          yaw: resetWps[0].yaw,
        });
      } else {
        setIsNavigating(false);
      }
      return;
    }

    const distToWp = Math.hypot(currentWP.x - robotPose.x, currentWP.y - robotPose.y);

    // 0.40m threshold ensures Nav2's 0.25m xy_goal_tolerance always triggers cleanly even with deceleration/TF jitter
    if (distToWp < 0.40 && currentWP.status !== 'reached') {
      const updatedWaypoints = waypoints.map((wp, idx) => {
        if (idx === activeWaypointIndex) {
          return { ...wp, status: 'reached' as const, reachedAt: new Date().toISOString() };
        }
        return wp;
      });

      const nextIndex = activeWaypointIndex + 1;
      if (nextIndex < updatedWaypoints.length) {
        setWaypoints(updatedWaypoints);
        setActiveWaypointIndex(nextIndex);
        dispatchGoalToRos({
          x: updatedWaypoints[nextIndex].x,
          y: updatedWaypoints[nextIndex].y,
          yaw: updatedWaypoints[nextIndex].yaw,
        });
      } else if (isLoopPatrol && updatedWaypoints.length > 1) {
        // Continuous patrol: wrap back to Waypoint 1 (index 0) and reset all statuses
        const resetWaypoints: InspectionWaypoint[] = updatedWaypoints.map((wp, idx) => ({
          ...wp,
          status: idx === 0 ? 'navigating' : 'pending',
        }));
        setWaypoints(resetWaypoints);
        setActiveWaypointIndex(0);
        dispatchGoalToRos({
          x: resetWaypoints[0].x,
          y: resetWaypoints[0].y,
          yaw: resetWaypoints[0].yaw,
        });
      } else {
        setWaypoints(updatedWaypoints);
        setIsNavigating(false);
      }
    }
  }, [robotPose, isNavigating, waypoints, activeWaypointIndex, mode, isLoopPatrol, dispatchGoalToRos]);

  // Handle adding waypoint from Map click & drag
  const handleAddWaypoint = (point: Point) => {
    if (recallingInspectionId) return;
    const newWp: InspectionWaypoint = {
      id: `WP-${Date.now()}`,
      order: waypoints.length + 1,
      x: point.x,
      y: point.y,
      yaw: point.yaw,
      label: `Waypoint ${waypoints.length + 1}`,
      status: 'pending',
    };
    setWaypoints(prev => [...prev, newWp]);
    setTargetPoint(point);
  };

  // Handle adding waypoint at current robot position
  const handleAddWaypointAtRobot = () => {
    if (recallingInspectionId) return;
    const newWp: InspectionWaypoint = {
      id: `WP-${Date.now()}`,
      order: waypoints.length + 1,
      x: parseFloat(robotPose.x.toFixed(2)),
      y: parseFloat(robotPose.y.toFixed(2)),
      yaw: robotPose.yaw,
      label: `Waypoint ${waypoints.length + 1}`,
      status: 'pending',
    };
    setWaypoints(prev => [...prev, newWp]);
  };

  const handleRemoveWaypoint = (id: string) => {
    setWaypoints(prev => {
      const filtered = prev.filter(w => w.id !== id);
      return filtered.map((w, idx) => ({ ...w, order: idx + 1 }));
    });
  };

  const handleClearWaypoints = () => {
    setWaypoints([]);
    setActiveWaypointIndex(0);
    setTargetPoint(null);
    setIsNavigating(false);
  };

  const handleStartNavigation = () => {
    if (waypoints.length === 0 || isEstopActive) return;

    const current = waypoints[activeWaypointIndex];
    const allReached = waypoints.every(w => w.status === 'reached');
    if (!current || current.status === 'reached' || allReached) {
      const resetWps: InspectionWaypoint[] = waypoints.map((wp, idx) => ({
        ...wp,
        status: idx === 0 ? 'navigating' : 'pending',
      }));
      setWaypoints(resetWps);
      setActiveWaypointIndex(0);
      setIsNavigating(true);
      dispatchGoalToRos({ x: resetWps[0].x, y: resetWps[0].y, yaw: resetWps[0].yaw });
      return;
    }

    setIsNavigating(true);
    dispatchGoalToRos({ x: current.x, y: current.y, yaw: current.yaw });
  };

  const handleCancelNavigation = () => {
    setIsNavigating(false);
    RosConnection.getInstance().cancelNavigation();
  };

  const handleToggleEmergencyStop = () => {
    setIsEstopActive(prev => {
      const next = !prev;
      RosConnection.getInstance().setEmergencyStop(next);
      if (next) {
        setIsNavigating(false);
      }
      return next;
    });
  };

  const handleSkipWaypoint = () => {
    if (activeWaypointIndex + 1 < waypoints.length) {
      const nextIdx = activeWaypointIndex + 1;
      setActiveWaypointIndex(nextIdx);
      dispatchGoalToRos({
        x: waypoints[nextIdx].x,
        y: waypoints[nextIdx].y,
        yaw: waypoints[nextIdx].yaw,
      });
    } else {
      setIsNavigating(false);
    }
  };

  // Complete and save active inspection cycle
  const handleCompleteInspection = () => {
    const active = inspections.find(i => i.id === activeInspectionId);
    if (!active) return;

    const heatmapsSerialized = liveHeatmapStoresRef.current
      ? serializeHeatmapStores(liveHeatmapStoresRef.current)
      : active.gasHeatmaps;

    const totalSamples = Object.values(heatmapsSerialized).reduce((acc, curr) => acc + curr.length, 0);

    const updatedCycle: InspectionRecord = {
      ...active,
      status: 'completed',
      completedAt: new Date().toISOString(),
      distanceMeters: cycleDistance,
      durationSeconds: cycleDuration,
      savedMap: liveMapRef.current || active.savedMap,
      gasHeatmaps: heatmapsSerialized,
      waypoints: waypoints,
      peakGas: {
        methane: peakGasRef.current.methane,
        flammable: peakGasRef.current.flammable,
        airQuality: peakGasRef.current.airQuality,
      },
      sampleCount: totalSamples,
    };

    const nextList = inspections.map(i => i.id === active.id ? updatedCycle : i);
    setInspections(nextList);
    saveInspections(nextList);

    // Update location inspection count and status
    if (active.locationId) {
      setLocations(prevLocs => {
        const updated = prevLocs.map(l => {
          if (l.id === active.locationId) {
            return {
              ...l,
              inspectionCount: l.inspectionCount + 1,
              lastInspectedAt: new Date().toISOString(),
              status: (peakGasRef.current.methane > 500 || peakGasRef.current.flammable > 10)
                ? ('alert' as const)
                : ('safe' as const)
            };
          }
          return l;
        });
        saveLocations(updated);
        return updated;
      });
    }

    alert(`Inspection Cycle #${active.cycleNumber} successfully saved with ${totalSamples} gas samples. Returning to inspection hub.`);
    setCurrentView('hub');
  };

  // Initialize or re-initialize robot's current pose on the map at any time
  const handleSetInitialPose = useCallback((x: number, y: number, yaw: number) => {
    initialPoseOffsetRef.current = {
      initMap: { x, y, yaw },
      rawOdom: { ...latestRawOdomRef.current }
    };
    setRobotPose({ x, y, yaw });
    lastPoseRef.current = { x, y };
  }, []);

  const handleLoadWaypointsPreset = useCallback((
    presetWps: Array<{ x: number; y: number; yaw?: number; label: string }>
  ) => {
    const converted: InspectionWaypoint[] = presetWps.map((wp, idx) => ({
      id: `WP-${Date.now()}-${idx}`,
      order: idx + 1,
      x: wp.x,
      y: wp.y,
      yaw: wp.yaw,
      label: wp.label || `Waypoint ${idx + 1}`,
      status: 'pending',
    }));
    setWaypoints(converted);
    setActiveWaypointIndex(0);
    setIsNavigating(false);
    if (converted.length > 0) {
      setTargetPoint({ x: converted[0].x, y: converted[0].y, yaw: converted[0].yaw });
    }
  }, []);

  // Start new inspection in a specific location
  const handleStartInspectionInLocation = (
    loc: LocationRecord,
    initialMode: 'manual' | 'autonomous' = 'manual',
    inspector: string = 'Mrayap Operations Squad',
    customTitle?: string,
    selectedMap?: SavedOccupancyMap | null,
    mapMode?: 'collect_new' | 'use_existing',
    presetWaypoints?: Array<{ x: number; y: number; yaw?: number; label: string }>
  ) => {
    const resolvedMapMode: 'collect_new' | 'use_existing' =
      mapMode || (initialMode === 'autonomous' || selectedMap ? 'use_existing' : 'collect_new');

    const baselineMap = resolvedMapMode === 'use_existing'
      ? (selectedMap || getLocationLatestMap(inspections, loc.id) || null)
      : null;

    const nextCycleNum = inspections.length + 1;
    const newCycle = createNewInspection(
      nextCycleNum,
      initialMode,
      baselineMap,
      customTitle || `${loc.name} - Cycle #${nextCycleNum}`,
      loc.id,
      loc.name,
      inspector,
      resolvedMapMode
    );

    const nextList = [...inspections, newCycle];
    setInspections(nextList);
    setActiveInspectionId(newCycle.id);
    setStoredActiveInspectionId(newCycle.id);
    setRecallingInspectionId(null);
    saveInspections(nextList);

    // Initialize map state and ROS 2 map server / SLAM mode
    liveMapRef.current = baselineMap;
    initialPoseOffsetRef.current = null;
    if (resolvedMapMode === 'use_existing' && baselineMap) {
      RosConnection.getInstance().setMapMode('use_existing', baselineMap);
    } else {
      RosConnection.getInstance().setMapMode('collect_new');
      RosConnection.getInstance().resetMap();
    }

    // Reset cycle operational states (or load selected waypoint preset)
    if (presetWaypoints && presetWaypoints.length > 0) {
      const convertedWps: InspectionWaypoint[] = presetWaypoints.map((wp, idx) => ({
        id: `WP-${Date.now()}-${idx}`,
        order: idx + 1,
        x: wp.x,
        y: wp.y,
        yaw: wp.yaw,
        label: wp.label || `Waypoint ${idx + 1}`,
        status: 'pending',
      }));
      setWaypoints(convertedWps);
      setTargetPoint({ x: convertedWps[0].x, y: convertedWps[0].y, yaw: convertedWps[0].yaw });
    } else {
      setWaypoints([]);
      setTargetPoint(null);
    }
    setActiveWaypointIndex(0);
    setIsNavigating(false);
    setCycleDistance(0);
    setCycleDuration(0);
    setMode(initialMode);
    peakGasRef.current = { methane: 0, flammable: 0, airQuality: 0 };
    lastPoseRef.current = null;

    // Transition straight into the live dashboard
    setCurrentView('dashboard');
  };

  const handleResumeInspection = (id: string) => {
    const target = inspections.find(i => i.id === id);
    if (!target) return;
    setActiveInspectionId(target.id);
    setStoredActiveInspectionId(target.id);
    setRecallingInspectionId(null);
    setMode(target.mode || 'manual');
    setWaypoints(target.waypoints || []);
    setCycleDistance(target.distanceMeters || 0);
    setCycleDuration(target.durationSeconds || 0);
    liveMapRef.current = target.savedMap || null;
    initialPoseOffsetRef.current = null;
    if (target.savedMap && (target.mapMode === 'use_existing' || target.mode === 'autonomous')) {
      RosConnection.getInstance().setMapMode('use_existing', target.savedMap);
    } else {
      RosConnection.getInstance().setMapMode('collect_new');
    }
    setCurrentView('dashboard');
  };

  const handleReviewInspection = (id: string) => {
    setRecallingInspectionId(id);
    setCurrentView('dashboard');
  };

  // Current active inspection record
  const currentActiveRecord = inspections.find(i => i.id === activeInspectionId);
  // Recalled historical inspection record
  const recalledRecord = recallingInspectionId
    ? inspections.find(i => i.id === recallingInspectionId) || null
    : null;

  const isRecallMode = Boolean(recalledRecord);
  const activeCycleNumber = currentActiveRecord ? currentActiveRecord.cycleNumber : 1;
  const hasBaseMap = Boolean(liveMapRef.current || currentActiveRecord?.savedMap);
  const activeLocationName = isRecallMode && recalledRecord
    ? recalledRecord.locationName
    : currentActiveRecord?.locationName || 'Zone A - Hydrocarbon Tank Farm';

  // Format cycle duration
  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  // If in Hub view, show the multi-page inspection and location management hub!
  if (currentView === 'hub') {
    return (
      <InspectionHub
        inspections={inspections}
        locations={locations}
        onStartNewInspection={handleStartInspectionInLocation}
        onResumeInspection={handleResumeInspection}
        onReviewInspection={handleReviewInspection}
        onLocationsChange={setLocations}
      />
    );
  }

  // Otherwise, show the live inspection dashboard!
  return (
    <DashboardWrapper>
      <Header>
        <Branding>
          <NavBackBtn onClick={() => setCurrentView('hub')} title="Return to Inspections Hub">
            <ArrowLeft size={13} />
            Hub / Facilities
          </NavBackBtn>
          <LogoBox><Bot size={22} /></LogoBox>
          <TitleGroup>
            <h1>MRAYAP <span>OS</span></h1>
            <p>Live Inspection Dashboard</p>
          </TitleGroup>
        </Branding>

        <LocationBadge title="Current Inspection Location">
          <MapPin size={12} color={theme.colors.primary} />
          {activeLocationName}
        </LocationBadge>

        <InspectionSelectorBar>
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
            <History size={13} color={theme.colors.primary} />
            <span style={{ fontSize: '8.5px', fontWeight: 900, textTransform: 'uppercase', color: theme.colors.text }}>
              Cycle:
            </span>
          </div>

          <InspectionSelect
            value={recallingInspectionId || activeInspectionId}
            onChange={(e) => {
              const val = e.target.value;
              if (val === activeInspectionId) {
                setRecallingInspectionId(null);
              } else {
                setRecallingInspectionId(val);
              }
            }}
          >
            <optgroup label="Active Inspection">
              {currentActiveRecord && (
                <option value={currentActiveRecord.id}>
                  Active: #{currentActiveRecord.cycleNumber} ({currentActiveRecord.mode.toUpperCase()})
                </option>
              )}
            </optgroup>
            {inspections.filter(i => i.id !== activeInspectionId).length > 0 && (
              <optgroup label="Previous Saved Inspections">
                {inspections
                  .filter(i => i.id !== activeInspectionId)
                  .map(insp => (
                    <option key={insp.id} value={insp.id}>
                      #{insp.cycleNumber} - {insp.locationName || 'Facility'} ({insp.status})
                    </option>
                  ))}
              </optgroup>
            )}
          </InspectionSelect>

          <MiniButton
            $primary
            onClick={() => setCurrentView('hub')}
            title="Open Inspection Hub to begin inspection in a specific location"
          >
            <PlusCircle size={10} />
            New
          </MiniButton>
        </InspectionSelectorBar>

        <Controls>
          <StatusItem $color={theme.colors.success}>
            <Clock size={16} className="icon" />
            <div className="text">
              <div className="label">MISSION_TIME</div>
              <div className="val">{formatTime(isRecallMode && recalledRecord ? recalledRecord.durationSeconds : cycleDuration)}</div>
            </div>
          </StatusItem>

          <StatusItem $color={isRosConnected ? theme.colors.success : '#FF3B30'}>
            <Wifi size={16} className="icon" />
            <div className="text">
              <div className="label">LINK_STATUS</div>
              <div className="val">{isRosConnected ? 'ACTIVE_9090' : 'OFFLINE'}</div>
            </div>
          </StatusItem>

          <StatusItem $color={mode === 'autonomous' ? '#FF9500' : theme.colors.primary}>
            <Navigation2 size={16} className="icon" />
            <div className="text">
              <div className="label">CYCLE_MODE</div>
              <div className="val">
                {isRecallMode
                  ? 'ARCHIVE_VIEW'
                  : mode === 'autonomous'
                  ? 'AUTONOMOUS'
                  : 'MANUAL_DRIVE'}
              </div>
            </div>
          </StatusItem>

          <StatusItem $color={theme.colors.primary}>
            <ShieldCheck size={16} className="icon" />
            <div className="text">
              <div className="label">STATE</div>
              <div className="val">
                {isRecallMode ? 'ARCHIVED' : isEstopActive ? 'E-STOPPED' : isNavigating ? 'NAVIGATING' : 'READY'}
              </div>
            </div>
          </StatusItem>

          {!isRecallMode && (
            <button
              type="button"
              onClick={handleToggleEmergencyStop}
              title={isEstopActive ? 'Release Emergency Stop' : 'EMERGENCY STOP: Halt all robot motion immediately'}
              style={{
                background: isEstopActive ? '#FF3B30' : 'rgba(255, 59, 48, 0.14)',
                color: isEstopActive ? 'white' : '#FF3B30',
                border: '2px solid #FF3B30',
                borderRadius: '8px',
                padding: '6px 12px',
                fontSize: '11px',
                fontWeight: 900,
                letterSpacing: '0.8px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: isEstopActive ? '0 0 14px rgba(255, 59, 48, 0.6)' : 'none',
                transition: 'all 0.15s ease',
              }}
            >
              <span>🛑</span>
              <span>{isEstopActive ? 'RELEASE E-STOP' : 'E-STOP'}</span>
            </button>
          )}
        </Controls>
      </Header>

      {/* Historical Recall Mode Banner */}
      {isRecallMode && recalledRecord && (
        <RecallBanner>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <History size={14} />
            <span>
              HISTORICAL RECALL: Cycle #{recalledRecord.cycleNumber} at {recalledRecord.locationName} recorded on {new Date(recalledRecord.startedAt).toLocaleString()}.
            </span>
          </div>
          <MiniButton onClick={() => setRecallingInspectionId(null)}>
            <ArrowLeft size={10} />
            Return to Live Robot
          </MiniButton>
        </RecallBanner>
      )}

      <Grid>
        {/* Map View - Interactive Map, SLAM Grid, Gas Heatmaps, Waypoint Route */}
        <GridItem $span={7} $rowSpan={4} $colStart={1} $rowStart={1}>
          <MapView
            mode={mode}
            targetPoint={targetPoint}
            onSetTarget={setTargetPoint}
            waypoints={waypoints}
            activeWaypointIndex={activeWaypointIndex}
            onAddWaypoint={handleAddWaypoint}
            robotPose={robotPose}
            isNavigating={isNavigating}
            savedMap={currentActiveRecord?.savedMap || null}
            mapMode={currentActiveRecord?.mapMode || (currentActiveRecord?.savedMap ? 'use_existing' : 'collect_new')}
            recallInspection={recalledRecord}
            isRecallMode={isRecallMode}
            liveHeatmapStoresRef={liveHeatmapStoresRef}
            onLiveMapUpdate={handleLiveMapUpdate}
            onResetMap={handleResetMap}
            onSetInitialPose={handleSetInitialPose}
          />
        </GridItem>

        {/* Camera View */}
        <GridItem $span={5} $rowSpan={3} $colStart={8} $rowStart={1}>
          <CameraView />
        </GridItem>

        {/* Scaled Motion & Inspection Control Unit */}
        <GridItem $span={3} $rowSpan={3} $colStart={8} $rowStart={4}>
          <ManualControl
            mode={mode}
            onModeChange={setMode}
            targetPoint={targetPoint}
            onClearTarget={() => setTargetPoint(null)}
            onSetTarget={setTargetPoint}
            waypoints={waypoints}
            activeWaypointIndex={activeWaypointIndex}
            onAddWaypointAtRobot={handleAddWaypointAtRobot}
            onRemoveWaypoint={handleRemoveWaypoint}
            onClearWaypoints={handleClearWaypoints}
            onSkipWaypoint={handleSkipWaypoint}
            robotPose={robotPose}
            isNavigating={isNavigating}
            onStartNavigation={handleStartNavigation}
            onCancelNavigation={handleCancelNavigation}
            onCompleteInspection={handleCompleteInspection}
            hasSavedMap={hasBaseMap}
            isRecallMode={isRecallMode}
            autonomousSpeed={autonomousSpeed}
            onAutonomousSpeedChange={setAutonomousSpeed}
            isLoopPatrol={isLoopPatrol}
            onToggleLoopPatrol={() => setIsLoopPatrol(prev => !prev)}
            isEstopActive={isEstopActive}
            onEmergencyStop={handleToggleEmergencyStop}
            activeMap={currentActiveRecord?.savedMap || liveMapRef.current}
            onLoadWaypointsPreset={handleLoadWaypointsPreset}
          />
        </GridItem>

        {/* Odometry & Inspection Cycle Stats */}
        <GridItem $span={2} $rowSpan={3} $colStart={11} $rowStart={4}>
          <OdomStats
            targetPoint={waypoints[activeWaypointIndex] ? { x: waypoints[activeWaypointIndex].x, y: waypoints[activeWaypointIndex].y } : targetPoint}
            cycleNumber={isRecallMode && recalledRecord ? recalledRecord.cycleNumber : activeCycleNumber}
            distanceMeters={isRecallMode && recalledRecord ? recalledRecord.distanceMeters : cycleDistance}
            durationSeconds={isRecallMode && recalledRecord ? recalledRecord.durationSeconds : cycleDuration}
            isRecallMode={isRecallMode}
          />
        </GridItem>

        {/* Sensor Grid - 3 Gas & Air Quality Telemetry Readings from ADS1115 */}
        <GridItem $span={7} $rowSpan={2} $colStart={1} $rowStart={5}>
          <SensorGrid />
        </GridItem>
      </Grid>
    </DashboardWrapper>
  );
}
