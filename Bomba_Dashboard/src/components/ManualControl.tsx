'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import styled from 'styled-components';
import { Joystick } from 'react-joystick-component';
import {
  Navigation2,
  RotateCcw,
  AlertTriangle,
  Home,
  Compass,
  MapPin,
  Trash2,
  SkipForward,
  Save,
  PlusCircle,
  Play,
  XCircle,
  Repeat,
  OctagonAlert,
} from 'lucide-react';
import { theme } from '@/lib/theme';
import RosConnection from '@/lib/ros/RosConnection';
import {
  InspectionWaypoint,
  SavedOccupancyMap,
  WaypointPreset,
  getPresetsForMap,
  savePresetForMap,
  deleteWaypointPreset,
} from '@/lib/inspections';

interface Point {
  x: number;
  y: number;
}

interface ManualControlProps {
  mode?: 'manual' | 'autonomous';
  onModeChange?: (mode: 'manual' | 'autonomous') => void;
  targetPoint?: Point | null;
  onClearTarget?: () => void;
  onSetTarget?: (point: Point) => void;
  waypoints?: InspectionWaypoint[];
  activeWaypointIndex?: number;
  onAddWaypointAtRobot?: () => void;
  onRemoveWaypoint?: (id: string) => void;
  onClearWaypoints?: () => void;
  onSkipWaypoint?: () => void;
  robotPose?: { x: number; y: number; yaw: number };
  isNavigating?: boolean;
  onStartNavigation?: () => void;
  onCancelNavigation?: () => void;
  onCompleteInspection?: () => void;
  hasSavedMap?: boolean;
  isRecallMode?: boolean;
  autonomousSpeed?: number;
  onAutonomousSpeedChange?: (speed: number) => void;
  isLoopPatrol?: boolean;
  onToggleLoopPatrol?: () => void;
  isEstopActive?: boolean;
  onEmergencyStop?: () => void;
  activeMap?: SavedOccupancyMap | null;
  onLoadWaypointsPreset?: (waypoints: Array<{ x: number; y: number; yaw?: number; label: string }>) => void;
}

const Container = styled.div`
  background: white;
  border-radius: ${theme.radius.lg};
  border: 3px solid ${theme.colors.border};
  padding: 12px 14px;
  height: 100%;
  display: flex;
  flex-direction: column;
  box-shadow: ${theme.shadows.soft};
  position: relative;
  overflow: hidden;
  transition: border-color 0.2s;

  &:hover {
    border-color: ${theme.colors.primary}80;
  }
`;

const Header = styled.div`
  width: 100%;
  padding-bottom: 6px;
  border-bottom: 2px solid ${theme.colors.border};
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-shrink: 0;
`;

const Title = styled.h3`
  font-size: 10px;
  font-weight: 900;
  text-transform: uppercase;
  letter-spacing: 0.8px;
  color: ${theme.colors.text};
  display: flex;
  align-items: center;
  gap: 6px;

  &::before {
    content: '';
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: ${theme.colors.primary};
  }
`;

const ModeTabs = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  width: 100%;
  margin: 8px 0 6px 0;
  flex-shrink: 0;
`;

const ModeTabButton = styled.button<{ $active: boolean }>`
  background: ${props => props.$active ? theme.colors.primary : theme.colors.background};
  color: ${props => props.$active ? 'white' : theme.colors.text};
  border: 2px solid ${props => props.$active ? theme.colors.primary : theme.colors.border};
  padding: 6px 8px;
  border-radius: ${theme.radius.md};
  font-size: 9px;
  font-weight: 900;
  text-transform: uppercase;
  letter-spacing: 0.4px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  transition: all 0.2s ease;

  &:hover {
    border-color: ${theme.colors.primary};
  }
`;

const PanelBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  flex: 1;
  min-height: 0;
  overflow: hidden;
`;

const Card = styled.div`
  background: ${theme.colors.background};
  border: 1px solid ${theme.colors.border};
  border-radius: ${theme.radius.md};
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex-shrink: 0;
`;

const CardHeader = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
`;

const CardLabel = styled.div`
  font-size: 8.5px;
  font-weight: 900;
  color: ${theme.colors.textLight};
  text-transform: uppercase;
`;

const StatusTag = styled.span<{ $color: string }>`
  font-size: 7.5px;
  font-weight: 900;
  padding: 2px 5px;
  border-radius: 4px;
  background: ${props => props.$color}15;
  color: ${props => props.$color};
  border: 1px solid ${props => props.$color}40;
`;

const CoordinateGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
`;

const CoordBox = styled.div`
  background: white;
  border: 1px solid ${theme.colors.border};
  border-radius: 6px;
  padding: 4px 6px;
  .axis {
    font-size: 7.5px;
    font-weight: 800;
    color: ${theme.colors.textLight};
  }
  .coord-val {
    font-size: 11px;
    font-weight: 900;
    color: ${theme.colors.text};
  }
`;

const MetricRow = styled.div`
  display: flex;
  justify-content: space-between;
  padding-top: 3px;
  border-top: 1px dashed ${theme.colors.border};
  font-size: 7.5px;
  font-weight: 800;
  color: ${theme.colors.textLight};

  span.active-val {
    color: ${theme.colors.text};
    font-weight: 900;
  }
`;

const WaypointListScroll = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-right: 2px;
`;

const WaypointRow = styled.div<{ $active: boolean; $reached: boolean }>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 6px;
  background: ${props =>
    props.$active
      ? '#FF950015'
      : props.$reached
        ? '#34C75915'
        : 'white'};
  border: 1px solid ${props =>
    props.$active
      ? '#FF9500'
      : props.$reached
        ? '#34C759'
        : theme.colors.border};
  border-radius: 6px;
  font-size: 8px;
  font-weight: 800;
`;

const WaypointInfo = styled.div`
  display: flex;
  align-items: center;
  gap: 5px;
  .order {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: ${theme.colors.text};
    color: white;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 7.5px;
    font-weight: 900;
  }
  .coords {
    color: ${theme.colors.text};
    font-size: 8px;
  }
`;

const DeleteBtn = styled.button`
  background: none;
  border: none;
  color: ${theme.colors.textLight};
  cursor: pointer;
  padding: 2px;
  display: flex;
  align-items: center;
  &:hover {
    color: ${theme.colors.primaryDark};
  }
`;

const JoystickArea = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1;
  min-height: 120px;
  position: relative;
  width: 100%;
`;

const JoystickWrapper = styled.div<{ $size: number }>`
  display: flex;
  align-items: center;
  justify-content: center;
  background: ${theme.colors.background};
  padding: 10px;
  border-radius: 50%;
  border: 2px dashed ${theme.colors.border};
  position: relative;
  box-shadow: inset 0 2px 8px rgba(0,0,0,0.04);
  width: ${props => props.$size + 24}px;
  height: ${props => props.$size + 24}px;
`;

const LoopToggleBtn = styled.button<{ $active?: boolean }>`
  background: ${props => props.$active ? '#34C759' : theme.colors.background};
  color: ${props => props.$active ? 'white' : theme.colors.text};
  border: 1px solid ${props => props.$active ? '#34C759' : theme.colors.border};
  border-radius: 4px;
  padding: 2px 7px;
  font-size: 7.5px;
  font-weight: 800;
  display: flex;
  align-items: center;
  gap: 3px;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.15s ease;

  &:hover {
    filter: brightness(1.1);
  }
`;

const ActionButtonGroup = styled.div`
  display: flex;
  gap: 5px;
  width: 100%;
  margin-top: 6px;
  flex-shrink: 0;
`;

const ActionButton = styled.button<{ $variant?: 'primary' | 'danger' | 'secondary' | 'success' }>`
  flex: 1;
  background: ${props =>
    props.$variant === 'secondary'
      ? theme.colors.background
      : props.$variant === 'danger'
        ? theme.colors.primaryDark
        : props.$variant === 'success'
          ? theme.colors.success
          : theme.colors.primary};
  color: ${props => (props.$variant === 'secondary' ? theme.colors.text : 'white')};
  border: ${props => (props.$variant === 'secondary' ? `1px solid ${theme.colors.border}` : 'none')};
  border-radius: ${theme.radius.md};
  padding: 7px 6px;
  font-weight: 900;
  text-transform: uppercase;
  font-size: 8px;
  letter-spacing: 0.4px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  cursor: pointer;
  transition: all 0.2s;

  &:hover {
    filter: brightness(1.05);
  }

  &:active {
    transform: translateY(1px);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

const NoticeBox = styled.div`
  background: white;
  border: 1px dashed ${theme.colors.border};
  border-radius: 6px;
  padding: 4px 8px;
  font-size: 7.5px;
  font-weight: 700;
  color: ${theme.colors.textLight};
  line-height: 1.25;
  text-align: center;
  margin-bottom: 4px;
  flex-shrink: 0;
`;

const SpeedRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  margin-bottom: 4px;
  width: 100%;
`;

const SpeedBtn = styled.button<{ $active: boolean }>`
  background: ${props => props.$active ? theme.colors.primary : 'white'};
  color: ${props => props.$active ? 'white' : theme.colors.text};
  border: 1px solid ${props => props.$active ? theme.colors.primary : theme.colors.border};
  border-radius: 4px;
  padding: 2px 6px;
  font-size: 7.5px;
  font-weight: 800;
  cursor: pointer;
  transition: all 0.15s ease;

  &:hover {
    border-color: ${theme.colors.primary};
  }
`;

const VelStatusBadge = styled.div<{ $moving: boolean }>`
  font-family: monospace;
  font-size: 7.5px;
  font-weight: 800;
  padding: 2px 6px;
  border-radius: 4px;
  background: ${props => props.$moving ? `${theme.colors.primary}18` : theme.colors.background};
  color: ${props => props.$moving ? theme.colors.primary : theme.colors.textLight};
  border: 1px solid ${props => props.$moving ? theme.colors.primary : 'transparent'};
  text-align: center;
  margin-top: 4px;
  transition: all 0.15s ease;
`;

const SaveCycleButton = styled.button`
  width: 100%;
  margin-top: 8px;
  background: ${theme.colors.success};
  color: white;
  border: none;
  border-radius: ${theme.radius.md};
  padding: 8px 10px;
  font-size: 8.5px;
  font-weight: 900;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  cursor: pointer;
  box-shadow: 0 2px 4px rgba(52, 199, 89, 0.2);
  transition: all 0.15s ease;
  flex-shrink: 0;

  &:hover {
    filter: brightness(1.06);
    box-shadow: 0 3px 8px rgba(52, 199, 89, 0.35);
  }

  &:active {
    transform: translateY(1px);
  }
`;

export default function ManualControl({
  mode = 'manual',
  onModeChange,
  targetPoint,
  onClearTarget,
  onSetTarget,
  waypoints = [],
  activeWaypointIndex = 0,
  onAddWaypointAtRobot,
  onRemoveWaypoint,
  onClearWaypoints,
  onSkipWaypoint,
  robotPose = { x: 0, y: 0, yaw: 0 },
  isNavigating = false,
  onStartNavigation,
  onCancelNavigation,
  onCompleteInspection,
  hasSavedMap = false,
  isRecallMode = false,
  autonomousSpeed,
  onAutonomousSpeedChange,
  isLoopPatrol = false,
  onToggleLoopPatrol,
  isEstopActive = false,
  onEmergencyStop,
  activeMap,
  onLoadWaypointsPreset,
}: ManualControlProps) {
  const [internalMode, setInternalMode] = useState<'manual' | 'autonomous'>('manual');
  const currentMode = mode || internalMode;

  const [mapPresets, setMapPresets] = useState<WaypointPreset[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');

  useEffect(() => {
    setMapPresets(getPresetsForMap(activeMap));
    setSelectedPresetId('');
  }, [activeMap]);

  const handleSavePreset = () => {
    if (!activeMap || waypoints.length === 0) {
      alert('Cannot save preset: Make sure a map is loaded and at least 1 waypoint is placed.');
      return;
    }
    const defaultName = `Route ${mapPresets.length + 1} (${waypoints.length} WPs)`;
    const name = window.prompt('Enter a name for this waypoint preset:', defaultName);
    if (!name || !name.trim()) return;
    const saved = savePresetForMap(name.trim(), activeMap, waypoints);
    if (saved) {
      setMapPresets(getPresetsForMap(activeMap));
      setSelectedPresetId(saved.id);
    }
  };

  const handleLoadPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    const found = mapPresets.find(p => p.id === presetId);
    if (found && onLoadWaypointsPreset) {
      onLoadWaypointsPreset(found.waypoints);
    }
  };

  const handleDeletePreset = () => {
    if (!selectedPresetId) return;
    deleteWaypointPreset(selectedPresetId);
    setMapPresets(getPresetsForMap(activeMap));
    setSelectedPresetId('');
  };

  const [internalPatrolSpeed, setInternalPatrolSpeed] = useState<number>(0.22);
  const patrolSpeed = autonomousSpeed ?? internalPatrolSpeed;

  const handlePatrolSpeedSelect = (spd: number) => {
    setInternalPatrolSpeed(spd);
    if (onAutonomousSpeedChange) {
      onAutonomousSpeedChange(spd);
    }
    RosConnection.getInstance().setPatrolSpeed(spd);
  };

  const setMode = (newMode: 'manual' | 'autonomous') => {
    if (onModeChange) onModeChange(newMode);
    else setInternalMode(newMode);

    const ros = RosConnection.getInstance();
    const overrideTopic = ros.createTopic('/manual_override', 'std_msgs/Bool');
    if (overrideTopic) {
      overrideTopic.publish({ data: newMode === 'manual' });
    }
  };

  const [activeSpeed, setActiveSpeed] = useState<number>(0.35); // Max linear speed in m/s
  const [liveCmdVel, setLiveCmdVel] = useState<{ vx: number; wz: number }>({ vx: 0, wz: 0 });
  const [activeDirKey, setActiveDirKey] = useState<string | null>(null);

  const joystickAreaRef = useRef<HTMLDivElement | null>(null);
  const [joystickSize, setJoystickSize] = useState<number>(115);

  // Dynamic responsive scaling for laptop and high-DPI screens
  useEffect(() => {
    const el = joystickAreaRef.current;
    if (!el) return;

    const measureSize = () => {
      const rect = el.getBoundingClientRect();
      const avail = Math.min(rect.width - 40, rect.height - 40);
      if (avail > 60) {
        const target = Math.max(90, Math.min(160, Math.floor(avail * 0.88)));
        setJoystickSize(target);
      }
    };

    measureSize();
    const ro = new ResizeObserver(measureSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const targetVelRef = useRef<{ vx: number; wz: number }>({ vx: 0, wz: 0 });
  const publishIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const cmdVelTopicRef = useRef<any>(null);

  // Initialize and hold persistent cmd_vel topic
  useEffect(() => {
    const ros = RosConnection.getInstance();
    cmdVelTopicRef.current = ros.createTopic('/cmd_vel', 'geometry_msgs/Twist');
    return () => {
      if (publishIntervalRef.current) clearInterval(publishIntervalRef.current);
    };
  }, []);

  const sendTwist = useCallback((vx: number, wz: number) => {
    if (!cmdVelTopicRef.current) {
      cmdVelTopicRef.current = RosConnection.getInstance().createTopic('/cmd_vel', 'geometry_msgs/Twist');
    }
    if (cmdVelTopicRef.current) {
      cmdVelTopicRef.current.publish({
        linear: { x: vx, y: 0, z: 0 },
        angular: { x: 0, y: 0, z: wz }
      });
    }
  }, []);

  const startPublishingLoop = useCallback(() => {
    if (publishIntervalRef.current) return;
    publishIntervalRef.current = setInterval(() => {
      const { vx, wz } = targetVelRef.current;
      sendTwist(vx, wz);
    }, 100); // 10Hz heartbeat prevents STM32 motion watchdog timeout
  }, [sendTwist]);

  const stopPublishingLoop = useCallback(() => {
    if (publishIntervalRef.current) {
      clearInterval(publishIntervalRef.current);
      publishIntervalRef.current = null;
    }
    targetVelRef.current = { vx: 0, wz: 0 };
    setLiveCmdVel({ vx: 0, wz: 0 });
    setActiveDirKey(null);

    // Send zero velocities 3 times to ensure immediate, clean stop
    sendTwist(0, 0);
    setTimeout(() => sendTwist(0, 0), 40);
    setTimeout(() => sendTwist(0, 0), 80);
  }, [sendTwist]);

  const handleMove = (event: any) => {
    if (currentMode !== 'manual' || isRecallMode) return;
    const rawX = typeof event.x === 'number' ? event.x : 0;
    const rawY = typeof event.y === 'number' ? event.y : 0;

    // React-joystick-component outputs normalized -1.0 to +1.0
    // If an older build supplies 0..100%, normalize appropriately
    const normX = Math.abs(rawX) > 1.5 ? rawX / 100 : rawX;
    const normY = Math.abs(rawY) > 1.5 ? rawY / 100 : rawY;

    const maxAngular = 0.85; // rad/s
    const vx = parseFloat((normY * activeSpeed).toFixed(3));
    const wz = parseFloat((-normX * maxAngular).toFixed(3));

    targetVelRef.current = { vx, wz };
    setLiveCmdVel({ vx, wz });
    sendTwist(vx, wz);
    startPublishingLoop();
  };

  const handleStop = () => {
    if (currentMode !== 'manual' || isRecallMode) return;
    stopPublishingLoop();
  };

  const driveDirection = useCallback((dir: 'forward' | 'backward' | 'left' | 'right') => {
    if (currentMode !== 'manual' || isRecallMode) return;
    let vx = 0;
    let wz = 0;
    if (dir === 'forward') vx = activeSpeed;
    if (dir === 'backward') vx = -activeSpeed * 0.75;
    if (dir === 'left') wz = 0.8;
    if (dir === 'right') wz = -0.8;

    setActiveDirKey(dir);
    targetVelRef.current = { vx, wz };
    setLiveCmdVel({ vx, wz });
    sendTwist(vx, wz);
    startPublishingLoop();
  }, [currentMode, isRecallMode, activeSpeed, sendTwist, startPublishingLoop]);

  // Keyboard navigation listener (W/A/S/D or Arrow keys)
  useEffect(() => {
    if (currentMode !== 'manual' || isRecallMode) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;

      if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') {
        e.preventDefault();
        driveDirection('forward');
      } else if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') {
        e.preventDefault();
        driveDirection('backward');
      } else if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') {
        e.preventDefault();
        driveDirection('left');
      } else if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') {
        e.preventDefault();
        driveDirection('right');
      } else if (e.key === ' ' || e.key === 'Escape') {
        e.preventDefault();
        handleStop();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (['w', 'W', 's', 'S', 'a', 'A', 'd', 'D', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        handleStop();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [currentMode, isRecallMode, driveDirection]);

  const handleReturnToBase = () => {
    if (isRecallMode) return;
    const basePoint = { x: 0, y: 0 };
    if (onSetTarget) onSetTarget(basePoint);

    const ros = RosConnection.getInstance();
    const emergencyTopic = ros.createTopic('/emergency_return', 'std_msgs/Bool');
    if (emergencyTopic) {
      emergencyTopic.publish({ data: true });
    }

    const goalTopic = ros.createTopic('/move_base_simple/goal', 'geometry_msgs/PoseStamped');
    if (goalTopic) {
      goalTopic.publish({
        header: { frame_id: 'map', stamp: { sec: Math.floor(Date.now() / 1000), nsec: 0 } },
        pose: {
          position: { x: 0, y: 0, z: 0 },
          orientation: { x: 0, y: 0, z: 0, w: 1.0 }
        }
      });
    }

    if (onStartNavigation) onStartNavigation();
  };

  const activeWP = waypoints[activeWaypointIndex] || null;
  const currentTarget = activeWP ? { x: activeWP.x, y: activeWP.y } : targetPoint;

  const distance = currentTarget
    ? Math.hypot(currentTarget.x - robotPose.x, currentTarget.y - robotPose.y).toFixed(2)
    : '--';

  const bearing = currentTarget
    ? Math.round((Math.atan2(currentTarget.y - robotPose.y, currentTarget.x - robotPose.x) * 180) / Math.PI)
    : null;

  return (
    <Container>
      <Header>
        <Title>CONTROL UNIT</Title>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {onEmergencyStop && !isRecallMode && (
            <button
              type="button"
              onClick={onEmergencyStop}
              title={isEstopActive ? 'Release Emergency Stop' : 'EMERGENCY STOP: Halt all robot motion immediately'}
              style={{
                background: isEstopActive ? '#FF3B30' : 'rgba(255, 59, 48, 0.14)',
                color: isEstopActive ? 'white' : '#FF3B30',
                border: '1.5px solid #FF3B30',
                borderRadius: '5px',
                padding: '3px 8px',
                fontSize: '9px',
                fontWeight: 900,
                letterSpacing: '0.6px',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                cursor: 'pointer',
                boxShadow: isEstopActive ? '0 0 10px rgba(255, 59, 48, 0.5)' : 'none',
              }}
            >
              <OctagonAlert size={11} />
              {isEstopActive ? 'RELEASE E-STOP' : 'E-STOP'}
            </button>
          )}
          {onClearWaypoints && (
            <span
              style={{ cursor: 'pointer', display: 'flex', alignItems: 'center' }}
              title="Reset waypoints"
              onClick={onClearWaypoints}
            >
              <RotateCcw size={13} color={theme.colors.textLight} />
            </span>
          )}
        </div>
      </Header>

      {isEstopActive && (
        <div
          style={{
            background: '#FF3B30',
            color: 'white',
            padding: '5px 8px',
            borderRadius: '5px',
            fontSize: '8.5px',
            fontWeight: 900,
            letterSpacing: '0.5px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '6px',
          }}
        >
          <span>🛑 EMERGENCY STOP ENGAGED — MOTION LOCKED</span>
          {onEmergencyStop && (
            <button
              type="button"
              onClick={onEmergencyStop}
              style={{
                background: 'white',
                color: '#FF3B30',
                border: 'none',
                borderRadius: '4px',
                padding: '2px 6px',
                fontSize: '8px',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              UNLOCK
            </button>
          )}
        </div>
      )}

      <ModeTabs>
        <ModeTabButton
          $active={currentMode === 'manual'}
          onClick={() => setMode('manual')}
          disabled={isRecallMode}
        >
          <Compass size={11} />
          MANUAL
        </ModeTabButton>
        <ModeTabButton
          $active={currentMode === 'autonomous'}
          onClick={() => setMode('autonomous')}
          disabled={isRecallMode}
        >
          <Navigation2 size={11} />
          AUTONOMOUS ({waypoints.length})
        </ModeTabButton>
      </ModeTabs>

      {currentMode === 'autonomous' ? (
        <PanelBody>
          <Card>
            <CardHeader>
              <CardLabel>
                {activeWP ? `Active WP ${activeWP.order}` : 'Patrol Target'}
              </CardLabel>
              <StatusTag
                $color={
                  isNavigating
                    ? '#FF9500'
                    : activeWP
                      ? theme.colors.primary
                      : theme.colors.textLight
                }
              >
                {isNavigating
                  ? 'IN TRANSIT'
                  : activeWP
                    ? 'DISPATCH READY'
                    : 'CLICK MAP TO ADD'}
              </StatusTag>
            </CardHeader>

            <CoordinateGrid>
              <CoordBox>
                <div className="axis">TARGET X</div>
                <div className="coord-val">
                  {currentTarget ? `${currentTarget.x.toFixed(2)}m` : '0.00m'}
                </div>
              </CoordBox>
              <CoordBox>
                <div className="axis">TARGET Y</div>
                <div className="coord-val">
                  {currentTarget ? `${currentTarget.y.toFixed(2)}m` : '0.00m'}
                </div>
              </CoordBox>
            </CoordinateGrid>

            <MetricRow>
              <span>DIST TO NEXT WP:</span>
              <span className="active-val">{distance} m</span>
            </MetricRow>
            <MetricRow>
              <span>TARGET BEARING:</span>
              <span className="active-val">{bearing !== null ? `${bearing}°` : '--'}</span>
            </MetricRow>
          </Card>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', width: '100%', flexShrink: 0 }}>
            <SpeedRow style={{ margin: 0, justifyContent: 'flex-start', flex: 1 }}>
              <span style={{ fontSize: '7px', fontWeight: 800, color: theme.colors.textLight, textTransform: 'uppercase' }}>Speed:</span>
              <SpeedBtn $active={patrolSpeed === 0.15} onClick={() => handlePatrolSpeedSelect(0.15)}>LOW (0.15m/s)</SpeedBtn>
              <SpeedBtn $active={patrolSpeed === 0.22} onClick={() => handlePatrolSpeedSelect(0.22)}>MED (0.22m/s)</SpeedBtn>
              <SpeedBtn $active={patrolSpeed === 0.32} onClick={() => handlePatrolSpeedSelect(0.32)}>HIGH (0.32m/s)</SpeedBtn>
            </SpeedRow>

            {onToggleLoopPatrol && (
              <LoopToggleBtn
                type="button"
                $active={isLoopPatrol}
                onClick={onToggleLoopPatrol}
                title="Continuous Patrol: Automatically loops back to Waypoint 1 after reaching the final waypoint"
              >
                <Repeat size={9} />
                {isLoopPatrol ? 'LOOP: ON' : 'LOOP: OFF'}
              </LoopToggleBtn>
            )}
          </div>

          {/* Waypoint Presets Per Map */}
          {!isRecallMode && activeMap && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', width: '100%', flexShrink: 0 }}>
              <select
                value={selectedPresetId}
                onChange={e => handleLoadPreset(e.target.value)}
                disabled={mapPresets.length === 0}
                style={{
                  flex: 1,
                  minWidth: 0,
                  background: theme.colors.background,
                  border: `1px solid ${theme.colors.border}`,
                  borderRadius: '5px',
                  padding: '4px 6px',
                  fontSize: '8.5px',
                  fontWeight: 700,
                  color: theme.colors.text,
                  outline: 'none',
                }}
              >
                <option value="">
                  {mapPresets.length === 0 ? 'No presets saved for this map' : `Load Preset (${mapPresets.length})...`}
                </option>
                {mapPresets.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.waypoints.length} WPs)
                  </option>
                ))}
              </select>

              {selectedPresetId && (
                <button
                  type="button"
                  onClick={handleDeletePreset}
                  title="Delete selected preset"
                  style={{
                    background: 'rgba(255, 59, 48, 0.12)',
                    border: '1px solid rgba(255, 59, 48, 0.3)',
                    color: '#FF3B30',
                    borderRadius: '5px',
                    padding: '4px 6px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  <Trash2 size={10} />
                </button>
              )}

              <button
                type="button"
                onClick={handleSavePreset}
                disabled={waypoints.length === 0}
                title="Save current waypoints as a reusable preset for this map"
                style={{
                  background: waypoints.length > 0 ? 'rgba(0, 122, 255, 0.12)' : theme.colors.background,
                  border: `1px solid ${waypoints.length > 0 ? '#007AFF' : theme.colors.border}`,
                  color: waypoints.length > 0 ? '#007AFF' : theme.colors.textLight,
                  borderRadius: '5px',
                  padding: '4px 7px',
                  fontSize: '8px',
                  fontWeight: 800,
                  cursor: waypoints.length > 0 ? 'pointer' : 'not-allowed',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '3px',
                  whiteSpace: 'nowrap',
                }}
              >
                <Save size={9} />
                Save Preset
              </button>
            </div>
          )}

          <WaypointListScroll>
            {waypoints.length === 0 ? (
              <NoticeBox>
                {hasSavedMap
                  ? 'Click anywhere on the map to place inspection waypoints for the robot to patrol.'
                  : 'Drive manually using joystick or keyboard to map the environment, or click map for waypoints.'}
              </NoticeBox>
            ) : (
              waypoints.map((wp, idx) => {
                const isActive = idx === activeWaypointIndex;
                const isReached = wp.status === 'reached';
                return (
                  <WaypointRow key={wp.id} $active={isActive} $reached={isReached}>
                    <WaypointInfo>
                      <div className="order">{isReached ? '✓' : wp.order}</div>
                      <div className="coords">
                        WP {wp.order} [{wp.x.toFixed(2)}, {wp.y.toFixed(2)}]
                      </div>
                    </WaypointInfo>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <StatusTag
                        $color={
                          isReached
                            ? '#34C759'
                            : isActive
                              ? '#FF9500'
                              : theme.colors.textLight
                        }
                      >
                        {isReached ? 'DONE' : isActive ? 'NEXT' : 'QUEUED'}
                      </StatusTag>
                      {onRemoveWaypoint && !isRecallMode && (
                        <DeleteBtn
                          type="button"
                          onClick={() => onRemoveWaypoint(wp.id)}
                          title="Remove waypoint"
                        >
                          <Trash2 size={9} />
                        </DeleteBtn>
                      )}
                    </div>
                  </WaypointRow>
                );
              })
            )}
          </WaypointListScroll>

          <ActionButtonGroup>
            {onAddWaypointAtRobot && !isRecallMode && (
              <ActionButton
                $variant="secondary"
                onClick={onAddWaypointAtRobot}
                title="Save current robot position as a waypoint"
              >
                <PlusCircle size={11} />
                + WP
              </ActionButton>
            )}

            {isNavigating ? (
              <ActionButton $variant="danger" onClick={onCancelNavigation}>
                <XCircle size={11} />
                Pause
              </ActionButton>
            ) : (
              <ActionButton
                $variant="primary"
                disabled={waypoints.length === 0 || isRecallMode || isEstopActive}
                onClick={onStartNavigation}
              >
                <Play size={11} />
                Start Patrol
              </ActionButton>
            )}

            {onSkipWaypoint && isNavigating && (
              <ActionButton $variant="secondary" onClick={onSkipWaypoint} title="Skip to next waypoint">
                <SkipForward size={11} />
              </ActionButton>
            )}
          </ActionButtonGroup>
        </PanelBody>
      ) : (
        <PanelBody style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <NoticeBox>
            Keyboard (WASD / Arrows) or Joystick to pilot robot
          </NoticeBox>

          <SpeedRow>
            <span style={{ fontSize: '7px', fontWeight: 800, color: theme.colors.textLight, textTransform: 'uppercase' }}>Speed:</span>
            <SpeedBtn $active={activeSpeed === 0.20} onClick={() => setActiveSpeed(0.20)}>LOW (0.2m/s)</SpeedBtn>
            <SpeedBtn $active={activeSpeed === 0.35} onClick={() => setActiveSpeed(0.35)}>MED (0.35m/s)</SpeedBtn>
            <SpeedBtn $active={activeSpeed === 0.50} onClick={() => setActiveSpeed(0.50)}>HIGH (0.5m/s)</SpeedBtn>
          </SpeedRow>

          <JoystickArea ref={joystickAreaRef}>
            <JoystickWrapper $size={joystickSize}>
              <Joystick
                size={joystickSize}
                sticky={false}
                baseColor={theme.colors.background}
                stickColor={theme.colors.primary}
                move={handleMove}
                stop={handleStop}
              />
            </JoystickWrapper>
          </JoystickArea>

          <VelStatusBadge $moving={liveCmdVel.vx !== 0 || liveCmdVel.wz !== 0}>
            {liveCmdVel.vx !== 0 || liveCmdVel.wz !== 0
              ? `CMD: vx: ${liveCmdVel.vx.toFixed(2)} m/s | wz: ${liveCmdVel.wz.toFixed(2)} rad/s`
              : 'CMD: READY (0.0 m/s)'}
          </VelStatusBadge>

          <ActionButtonGroup>
            {onAddWaypointAtRobot && !isRecallMode && (
              <ActionButton $variant="secondary" onClick={onAddWaypointAtRobot}>
                <MapPin size={10} />
                Drop WP
              </ActionButton>
            )}
            <ActionButton $variant="danger" onClick={handleStop} title="Emergency Stop (Spacebar)">
              <AlertTriangle size={10} />
              Stop
            </ActionButton>
            <ActionButton $variant="secondary" onClick={handleReturnToBase}>
              <Home size={10} />
              Base
            </ActionButton>
          </ActionButtonGroup>
        </PanelBody>
      )}

      {onCompleteInspection && !isRecallMode && (
        <SaveCycleButton
          onClick={onCompleteInspection}
          title="Save the current map, gas heatmaps, and inspection metrics"
        >
          <Save size={11} />
          Complete & Save Inspection
        </SaveCycleButton>
      )}
    </Container>
  );
}
