'use client';

import React, { useState } from 'react';
import styled from 'styled-components';
import {
  Flame,
  ShieldAlert,
  Wind,
  MapPin,
  Calendar,
  Clock,
  Play,
  Plus,
  PlusCircle,
  Eye,
  CheckCircle2,
  AlertTriangle,
  Building2,
  Activity,
  Layers,
  ArrowRight,
  Sparkles,
  Wifi,
  WifiOff
} from 'lucide-react';
import { theme } from '@/lib/theme';
import RosConnection from '@/lib/ros/RosConnection';
import {
  InspectionRecord,
  LocationRecord,
  SavedOccupancyMap,
  WaypointPreset,
  saveLocations,
  getAvailableSavedMaps,
  getLocationLatestMap,
  getPresetsForMap,
} from '@/lib/inspections';

interface InspectionHubProps {
  inspections: InspectionRecord[];
  locations: LocationRecord[];
  onStartNewInspection: (
    location: LocationRecord,
    mode: 'manual' | 'autonomous',
    inspectorName: string,
    title?: string,
    selectedMap?: SavedOccupancyMap | null,
    mapMode?: 'collect_new' | 'use_existing',
    presetWaypoints?: Array<{ x: number; y: number; yaw?: number; label: string }>
  ) => void;
  onResumeInspection: (inspectionId: string) => void;
  onReviewInspection: (inspectionId: string) => void;
  onLocationsChange: (updatedLocations: LocationRecord[]) => void;
}

const HubContainer = styled.div`
  height: 100vh;
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  background: ${theme.colors.background};
  overflow-y: auto;
`;

const HubHeader = styled.header`
  background: white;
  border: 4px solid ${theme.colors.primary};
  border-radius: ${theme.radius.lg};
  padding: 14px 22px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  box-shadow: ${theme.shadows.soft};
  flex-shrink: 0;
`;

const HeaderLeft = styled.div`
  display: flex;
  align-items: center;
  gap: 16px;
`;

const LogoBox = styled.div`
  background: ${theme.colors.primary};
  padding: 10px;
  border-radius: 10px;
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
`;

const TitleBlock = styled.div`
  h1 {
    font-size: 20px;
    font-weight: 900;
    text-transform: uppercase;
    color: ${theme.colors.text};
    letter-spacing: -0.5px;
    line-height: 1.1;
    span {
      color: ${theme.colors.primary};
    }
  }
  p {
    font-size: 9px;
    font-weight: 800;
    color: ${theme.colors.textLight};
    text-transform: uppercase;
    letter-spacing: 1px;
  }
`;

const StatRow = styled.div`
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 14px;
  flex-shrink: 0;
`;

const StatCard = styled.div`
  background: white;
  border: 2px solid ${theme.colors.border};
  border-radius: ${theme.radius.lg};
  padding: 12px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  box-shadow: ${theme.shadows.soft};
`;

const StatInfo = styled.div`
  .val {
    font-size: 22px;
    font-weight: 900;
    color: ${theme.colors.text};
    line-height: 1.1;
  }
  .label {
    font-size: 9px;
    font-weight: 800;
    color: ${theme.colors.textLight};
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }
`;

const StatIcon = styled.div<{ $color: string }>`
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: ${props => props.$color}15;
  color: ${props => props.$color};
  display: flex;
  align-items: center;
  justify-content: center;
`;

const TabBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 2px solid ${theme.colors.border};
  padding-bottom: 8px;
  flex-shrink: 0;
`;

const TabGroup = styled.div`
  display: flex;
  gap: 10px;
`;

const TabBtn = styled.button<{ $active: boolean }>`
  background: ${props => (props.$active ? theme.colors.primary : 'white')};
  color: ${props => (props.$active ? 'white' : theme.colors.text)};
  border: 2px solid ${props => (props.$active ? theme.colors.primary : theme.colors.border)};
  border-radius: ${theme.radius.md};
  padding: 8px 16px;
  font-size: 11px;
  font-weight: 900;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: all 0.2s ease;

  &:hover {
    border-color: ${theme.colors.primary};
  }
`;

const NewInspectionBtn = styled.button`
  background: ${theme.colors.success};
  color: white;
  border: none;
  border-radius: ${theme.radius.md};
  padding: 9px 18px;
  font-size: 11px;
  font-weight: 900;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
  box-shadow: 0 2px 6px rgba(52, 199, 89, 0.3);
  transition: all 0.2s ease;

  &:hover {
    filter: brightness(1.08);
    transform: translateY(-1px);
    box-shadow: 0 4px 12px rgba(52, 199, 89, 0.4);
  }
`;

const ContentArea = styled.div`
  flex: 1;
  min-height: 0;
`;

const GridList = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
  gap: 16px;
`;

const Card = styled.div`
  background: white;
  border: 2px solid ${theme.colors.border};
  border-radius: ${theme.radius.lg};
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  box-shadow: ${theme.shadows.soft};
  gap: 12px;
  transition: all 0.2s ease;

  &:hover {
    border-color: ${theme.colors.primary};
    box-shadow: ${theme.shadows.medium};
  }
`;

const CardTop = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
`;

const CardTitle = styled.div`
  font-size: 14px;
  font-weight: 900;
  color: ${theme.colors.text};
  line-height: 1.2;
`;

const CardSubtitle = styled.div`
  font-size: 10px;
  font-weight: 700;
  color: ${theme.colors.textLight};
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
`;

const StatusPill = styled.span<{ $color: string }>`
  font-size: 8.5px;
  font-weight: 900;
  padding: 3px 8px;
  border-radius: 999px;
  background: ${props => props.$color}15;
  color: ${props => props.$color};
  border: 1px solid ${props => props.$color}40;
  letter-spacing: 0.4px;
  text-transform: uppercase;
  white-space: nowrap;
`;

const GasPills = styled.div`
  display: flex;
  gap: 8px;
  background: ${theme.colors.background};
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid ${theme.colors.border};
`;

const GasMiniItem = styled.div`
  flex: 1;
  .gas-label {
    font-size: 7.5px;
    font-weight: 800;
    color: ${theme.colors.textLight};
    text-transform: uppercase;
  }
  .gas-val {
    font-size: 11px;
    font-weight: 900;
    color: ${theme.colors.text};
  }
`;

const CardFooter = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 8px;
  border-top: 1px dashed ${theme.colors.border};
  font-size: 9px;
  font-weight: 700;
  color: ${theme.colors.textLight};
`;

const ActionBtn = styled.button<{ $variant?: 'primary' | 'success' | 'secondary' }>`
  background: ${props =>
    props.$variant === 'success'
      ? theme.colors.success
      : props.$variant === 'secondary'
      ? 'white'
      : theme.colors.primary};
  color: ${props => (props.$variant === 'secondary' ? theme.colors.text : 'white')};
  border: ${props => (props.$variant === 'secondary' ? `1px solid ${theme.colors.border}` : 'none')};
  border-radius: 6px;
  padding: 6px 12px;
  font-size: 9.5px;
  font-weight: 900;
  text-transform: uppercase;
  letter-spacing: 0.4px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 6px;
  transition: all 0.15s ease;

  &:hover {
    filter: brightness(1.08);
  }
`;

/* Modal Styles */
const ModalOverlay = styled.div`
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  backdrop-filter: blur(3px);
`;

const ModalBox = styled.div`
  background: white;
  border-radius: ${theme.radius.lg};
  border: 3px solid ${theme.colors.primary};
  padding: 24px;
  width: 90%;
  max-width: 520px;
  box-shadow: ${theme.shadows.medium};
  display: flex;
  flex-direction: column;
  gap: 16px;
`;

const NewInspectionModalBox = styled.div`
  background: white;
  border-radius: ${theme.radius.lg};
  border: 3px solid ${theme.colors.primary};
  padding: 24px;
  width: 95%;
  max-width: 920px;
  box-shadow: ${theme.shadows.medium};
  display: flex;
  flex-direction: column;
  gap: 16px;
  max-height: 90vh;
  overflow-y: auto;
`;

const ModalColumns = styled.div`
  display: grid;
  grid-template-columns: 1.15fr 1fr;
  gap: 20px;
  align-items: stretch;

  @media (max-width: 800px) {
    grid-template-columns: 1fr;
  }
`;

const MapPreviewCard = styled.div`
  background: #1C1C1E;
  border-radius: ${theme.radius.md};
  border: 2px solid ${theme.colors.border};
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  height: 100%;
  min-height: 360px;
  box-shadow: inset 0 2px 8px rgba(0,0,0,0.3);
`;

const PreviewTitleBar = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid rgba(255, 255, 255, 0.12);
  padding-bottom: 8px;

  h4 {
    font-size: 10px;
    font-weight: 900;
    text-transform: uppercase;
    letter-spacing: 0.8px;
    color: #F2F2F7;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  span.badge {
    font-size: 8px;
    font-weight: 800;
    padding: 2px 7px;
    border-radius: 4px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    background: rgba(52, 199, 89, 0.2);
    color: #34C759;
    border: 1px solid #34C75960;
  }
`;

const CanvasWrapper = styled.div`
  flex: 1;
  background: #151517;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  position: relative;
  min-height: 240px;
`;

const MapMetaGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px dashed rgba(255, 255, 255, 0.12);
  font-size: 8.5px;
  color: #8E8E93;

  .meta-col {
    display: flex;
    flex-direction: column;
    gap: 2px;
    span.label {
      font-size: 7.5px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #8E8E93;
    }
    span.val {
      font-size: 10px;
      font-weight: 900;
      color: #FFFFFF;
    }
  }
`;

function MapPreviewCanvas({
  map,
  presetWaypoints,
}: {
  map: SavedOccupancyMap | null;
  presetWaypoints?: Array<{ x: number; y: number; yaw?: number; label: string }>;
}) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!map || !map.data || map.data.length === 0) {
      canvas.width = 400;
      canvas.height = 260;
      ctx.fillStyle = '#1C1C1E';
      ctx.fillRect(0, 0, 400, 260);

      // Draw faint blueprint grid
      ctx.strokeStyle = '#2C2C2E';
      ctx.lineWidth = 1;
      for (let x = 0; x < 400; x += 25) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 260);
        ctx.stroke();
      }
      for (let y = 0; y < 260; y += 25) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(400, y);
        ctx.stroke();
      }

      ctx.fillStyle = '#C7C7CC';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CLEAN SLATE / NO MAP SELECTED', 200, 120);

      ctx.fillStyle = '#8E8E93';
      ctx.font = '9px sans-serif';
      ctx.fillText('Robot will generate fresh SLAM map upon launch', 200, 140);
      return;
    }

    const { width, height } = map.info;
    const off = document.createElement('canvas');
    off.width = width;
    off.height = height;
    const offCtx = off.getContext('2d');
    if (!offCtx) return;

    const imgData = offCtx.createImageData(width, height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const rosIdx = y * width + x;
        const val = map.data[rosIdx];
        let r, g, b;
        if (val === -1) {
          r = 44; g = 44; b = 46; // Unknown space
        } else if (val === 0) {
          r = 255; g = 255; b = 255; // Free space (clean white)
        } else {
          r = 255; g = 59; b = 48; // Wall / Obstacle (red)
        }
        const canvasIdx = ((height - 1 - y) * width + x) * 4;
        imgData.data[canvasIdx] = r;
        imgData.data[canvasIdx + 1] = g;
        imgData.data[canvasIdx + 2] = b;
        imgData.data[canvasIdx + 3] = 255;
      }
    }
    offCtx.putImageData(imgData, 0, 0);

    canvas.width = 400;
    canvas.height = 260;
    ctx.fillStyle = '#151517';
    ctx.fillRect(0, 0, 400, 260);

    const scale = Math.min(380 / width, 240 / height);
    const destW = width * scale;
    const destH = height * scale;
    const destX = (400 - destW) / 2;
    const destY = (260 - destH) / 2;

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(off, destX, destY, destW, destH);

    // Draw preset waypoints overlay if selected
    if (presetWaypoints && presetWaypoints.length > 0 && map.info.resolution > 0) {
      const originX = map.info.origin?.position?.x ?? 0;
      const originY = map.info.origin?.position?.y ?? 0;
      const res = map.info.resolution;

      const toPreviewPt = (wx: number, wy: number) => {
        const mx = (wx - originX) / res;
        const my = height - (wy - originY) / res;
        return {
          x: destX + mx * scale,
          y: destY + my * scale,
        };
      };

      if (presetWaypoints.length > 1) {
        ctx.save();
        ctx.beginPath();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = '#FF9500';
        ctx.lineWidth = 2;
        const p0 = toPreviewPt(presetWaypoints[0].x, presetWaypoints[0].y);
        ctx.moveTo(p0.x, p0.y);
        for (let i = 1; i < presetWaypoints.length; i++) {
          const pi = toPreviewPt(presetWaypoints[i].x, presetWaypoints[i].y);
          ctx.lineTo(pi.x, pi.y);
        }
        ctx.stroke();
        ctx.restore();
      }

      presetWaypoints.forEach((wp, idx) => {
        const pt = toPreviewPt(wp.x, wp.y);
        ctx.save();
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 7, 0, 2 * Math.PI);
        ctx.fillStyle = '#FF9500';
        ctx.fill();
        ctx.strokeStyle = 'white';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = 'white';
        ctx.font = 'bold 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(idx + 1), pt.x, pt.y);
        ctx.restore();
      });
    }
  }, [map, presetWaypoints]);

  return <canvas ref={canvasRef} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />;
}

const ModalTitle = styled.h2`
  font-size: 16px;
  font-weight: 900;
  color: ${theme.colors.text};
  text-transform: uppercase;
  letter-spacing: 0.5px;
  display: flex;
  align-items: center;
  gap: 8px;
`;

const FormGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  label {
    font-size: 9.5px;
    font-weight: 900;
    color: ${theme.colors.textLight};
    text-transform: uppercase;
    letter-spacing: 0.4px;
  }
  input, select, textarea {
    background: ${theme.colors.background};
    border: 1px solid ${theme.colors.border};
    border-radius: 6px;
    padding: 8px 12px;
    font-size: 11px;
    font-weight: 800;
    color: ${theme.colors.text};
    outline: none;
    &:focus {
      border-color: ${theme.colors.primary};
    }
  }
`;

export default function InspectionHub({
  inspections,
  locations,
  onStartNewInspection,
  onResumeInspection,
  onReviewInspection,
  onLocationsChange,
}: InspectionHubProps) {
  const [activeTab, setActiveTab] = useState<'inspections' | 'locations'>('inspections');
  const [isNewInspectionModalOpen, setIsNewInspectionModalOpen] = useState(false);
  const [isAddLocationModalOpen, setIsAddLocationModalOpen] = useState(false);
  const [isRobotConnected, setIsRobotConnected] = useState(false);

  React.useEffect(() => {
    const unsubscribe = RosConnection.getInstance().subscribeStatus(setIsRobotConnected);
    return () => {
      unsubscribe();
    };
  }, []);

  // New Inspection Form State
  const [selectedLocationId, setSelectedLocationId] = useState(locations[0]?.id || 'LOC-001');
  const [missionMode, setMissionMode] = useState<'manual' | 'autonomous'>('manual');
  const [mapStrategy, setMapStrategy] = useState<'collect_new' | 'use_existing'>('collect_new');
  const [inspectorName, setInspectorName] = useState('Mrayap Response Squad');
  const [customTitle, setCustomTitle] = useState('');
  const [selectedMapId, setSelectedMapId] = useState<string>('none');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('none');

  // Compute available maps across all inspections and for current selected location
  const availableMaps = getAvailableSavedMaps(inspections);
  const locationMaps = availableMaps.filter(m => m.locationId === selectedLocationId);
  const otherMaps = availableMaps.filter(m => m.locationId !== selectedLocationId);
  const selectedLocation = locations.find(l => l.id === selectedLocationId) || locations[0];

  // Auto-select preferred map and strategy when location, mode or modal opens
  React.useEffect(() => {
    if (missionMode === 'autonomous') {
      setMapStrategy('use_existing');
      if (locationMaps.length > 0) {
        setSelectedMapId(locationMaps[0].id);
      } else if (availableMaps.length > 0) {
        setSelectedMapId(availableMaps[0].id);
      } else {
        setSelectedMapId('none');
      }
    } else {
      // Manual mode: if location has saved maps, default to use_existing or let user choose
      if (locationMaps.length > 0) {
        setMapStrategy('use_existing');
        setSelectedMapId(locationMaps[0].id);
      } else {
        setMapStrategy('collect_new');
        setSelectedMapId('none');
      }
    }
  }, [selectedLocationId, missionMode, isNewInspectionModalOpen]);

  const selectedMapOption = mapStrategy === 'use_existing' ? availableMaps.find(m => m.id === selectedMapId) : undefined;
  const previewMap = mapStrategy === 'use_existing' ? (selectedMapOption?.map || null) : null;
  const mapPresets: WaypointPreset[] = React.useMemo(
    () => (previewMap ? getPresetsForMap(previewMap) : []),
    [previewMap, isNewInspectionModalOpen]
  );

  // Reset or auto-select first preset when map changes
  React.useEffect(() => {
    if (mapPresets.length > 0 && missionMode === 'autonomous') {
      setSelectedPresetId(mapPresets[0].id);
    } else {
      setSelectedPresetId('none');
    }
  }, [selectedMapId, mapStrategy, missionMode, isNewInspectionModalOpen]);

  const selectedPreset = mapPresets.find(p => p.id === selectedPresetId) || null;

  // Add Location Form State
  const [newLocName, setNewLocName] = useState('');
  const [newLocZone, setNewLocZone] = useState('Zone E');
  const [newLocFacility, setNewLocFacility] = useState('');
  const [newLocDesc, setNewLocDesc] = useState('');
  const [newLocHazards, setNewLocHazards] = useState('Methane (CH₄), Flammable LPG');

  const totalInspections = inspections.length;
  const activeInspections = inspections.filter(i => i.status === 'active').length;
  const totalLocations = locations.length;
  const highGasAlerts = inspections.filter(
    i => (i.peakGas?.methane || 0) > 200 || (i.peakGas?.flammable || 0) > 5.0
  ).length;

  const handleCreateInspectionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isRobotConnected) return;
    const loc = selectedLocation;
    const chosenMap = mapStrategy === 'use_existing' && selectedMapId !== 'none'
      ? (availableMaps.find(m => m.id === selectedMapId)?.map || null)
      : null;
    onStartNewInspection(
      loc,
      missionMode,
      inspectorName,
      customTitle,
      chosenMap,
      mapStrategy,
      selectedPreset?.waypoints
    );
    setIsNewInspectionModalOpen(false);
  };

  const handleAddLocationSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLocName.trim()) return;

    const newLoc: LocationRecord = {
      id: `LOC-00${locations.length + 1}`,
      name: newLocName.trim(),
      zone: newLocZone.trim(),
      facility: newLocFacility.trim() || 'Industrial Complex',
      description: newLocDesc.trim() || 'Facility inspection boundary.',
      hazards: newLocHazards.split(',').map(s => s.trim()).filter(Boolean),
      createdAt: new Date().toISOString(),
      inspectionCount: 0,
      status: 'pending',
    };

    const updated = [...locations, newLoc];
    saveLocations(updated);
    onLocationsChange(updated);
    setIsAddLocationModalOpen(false);
    setNewLocName('');
    setNewLocFacility('');
    setNewLocDesc('');
  };

  return (
    <HubContainer>
      {/* 1. Top Header */}
      <HubHeader>
        <HeaderLeft>
          <LogoBox>
            <ShieldAlert size={26} />
          </LogoBox>
          <TitleBlock>
            <h1>MRAYAP <span>HAZMAT</span> INSPECTIONS</h1>
            <p>Autonomous Mobile Robot Hazardous Gas Detection & SLAM Mapping</p>
          </TitleBlock>
        </HeaderLeft>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              padding: '8px 13px',
              borderRadius: 8,
              background: isRobotConnected ? 'rgba(52, 199, 89, 0.12)' : 'rgba(255, 59, 48, 0.12)',
              border: `1.5px solid ${isRobotConnected ? '#34C759' : '#FF3B30'}`,
              color: isRobotConnected ? '#1E8E3E' : '#FF3B30',
              fontSize: 10,
              fontWeight: 900,
              letterSpacing: '0.5px',
              textTransform: 'uppercase',
            }}
            title={isRobotConnected ? 'Connected to ROS 2 WebSocket Bridge on port 9090' : 'Waiting for ROS 2 WebSocket Bridge on port 9090'}
          >
            {isRobotConnected ? <Wifi size={14} /> : <WifiOff size={14} />}
            <span>{isRobotConnected ? 'Robot Online (:9090)' : 'Robot Offline'}</span>
          </div>

          <NewInspectionBtn onClick={() => setIsNewInspectionModalOpen(true)}>
            <Plus size={15} />
            Begin New Inspection
          </NewInspectionBtn>
        </div>
      </HubHeader>

      {/* 2. Key Metrics Stats Row */}
      <StatRow>
        <StatCard>
          <StatInfo>
            <div className="val">{totalInspections}</div>
            <div className="label">Total Inspections</div>
          </StatInfo>
          <StatIcon $color={theme.colors.primary}>
            <Calendar size={18} />
          </StatIcon>
        </StatCard>

        <StatCard>
          <StatInfo>
            <div className="val">{totalLocations}</div>
            <div className="label">Monitored Facilities</div>
          </StatInfo>
          <StatIcon $color="#AF52DE">
            <Building2 size={18} />
          </StatIcon>
        </StatCard>

        <StatCard>
          <StatInfo>
            <div className="val" style={{ color: activeInspections > 0 ? theme.colors.success : theme.colors.text }}>
              {activeInspections > 0 ? `${activeInspections} ACTIVE` : 'IDLE'}
            </div>
            <div className="label">Active Missions</div>
          </StatInfo>
          <StatIcon $color={theme.colors.success}>
            <Activity size={18} />
          </StatIcon>
        </StatCard>

        <StatCard>
          <StatInfo>
            <div className="val" style={{ color: highGasAlerts > 0 ? '#FF3B30' : theme.colors.text }}>
              {highGasAlerts}
            </div>
            <div className="label">Hazard Detections</div>
          </StatInfo>
          <StatIcon $color="#FF3B30">
            <Flame size={18} />
          </StatIcon>
        </StatCard>
      </StatRow>

      {/* 3. Navigation Tab Bar */}
      <TabBar>
        <TabGroup>
          <TabBtn
            $active={activeTab === 'inspections'}
            onClick={() => setActiveTab('inspections')}
          >
            <Layers size={13} />
            Inspections Log ({inspections.length})
          </TabBtn>
          <TabBtn
            $active={activeTab === 'locations'}
            onClick={() => setActiveTab('locations')}
          >
            <MapPin size={13} />
            Locations & Facilities ({locations.length})
          </TabBtn>
        </TabGroup>

        {activeTab === 'locations' && (
          <ActionBtn $variant="secondary" onClick={() => setIsAddLocationModalOpen(true)}>
            <PlusCircle size={13} />
            Add New Facility
          </ActionBtn>
        )}
      </TabBar>

      {/* 4. Content Area */}
      <ContentArea>
        {activeTab === 'inspections' ? (
          <GridList>
            {inspections.length === 0 ? (
              <Card style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '40px 20px' }}>
                <div style={{ color: theme.colors.textLight, fontSize: 13, fontWeight: 800 }}>
                  No inspection cycles recorded yet.
                </div>
                <div style={{ marginTop: 12 }}>
                  <NewInspectionBtn
                    style={{ margin: '0 auto', display: 'inline-flex' }}
                    onClick={() => setIsNewInspectionModalOpen(true)}
                  >
                    <Plus size={14} /> Start First Inspection
                  </NewInspectionBtn>
                </div>
              </Card>
            ) : (
              inspections.map(insp => {
                const isActive = insp.status === 'active';
                const dateStr = new Date(insp.startedAt).toLocaleString();
                const ch4 = insp.peakGas?.methane?.toFixed(1) || '0.0';
                const lel = insp.peakGas?.flammable?.toFixed(1) || '0.0';
                const aqi = Math.round(insp.peakGas?.airQuality || 0);

                return (
                  <Card key={insp.id}>
                    <div>
                      <CardTop>
                        <div>
                          <CardTitle>{insp.title}</CardTitle>
                          <CardSubtitle>
                            <MapPin size={11} color={theme.colors.primary} />
                            {insp.locationName || 'Facility Boundary'}
                          </CardSubtitle>
                        </div>
                        <StatusPill $color={isActive ? theme.colors.success : theme.colors.textLight}>
                          {isActive ? '● IN PROGRESS' : 'COMPLETED'}
                        </StatusPill>
                      </CardTop>

                      <div style={{ marginTop: 10 }}>
                        <GasPills>
                          <GasMiniItem>
                            <div className="gas-label">Peak CH₄</div>
                            <div className="gas-val">{ch4} PPM</div>
                          </GasMiniItem>
                          <GasMiniItem>
                            <div className="gas-label">Peak LEL</div>
                            <div className="gas-val">{lel}%</div>
                          </GasMiniItem>
                          <GasMiniItem>
                            <div className="gas-label">Peak AQI</div>
                            <div className="gas-val">{aqi}</div>
                          </GasMiniItem>
                        </GasPills>
                      </div>
                    </div>

                    <div>
                      <CardFooter>
                        <span><Clock size={10} style={{ verticalAlign: 'middle', marginRight: 4 }} />{dateStr}</span>
                        {isActive ? (
                          <ActionBtn $variant="success" onClick={() => onResumeInspection(insp.id)}>
                            <Play size={11} /> Resume Live Mission
                          </ActionBtn>
                        ) : (
                          <ActionBtn $variant="primary" onClick={() => onReviewInspection(insp.id)}>
                            <Eye size={11} /> Review Dashboard
                          </ActionBtn>
                        )}
                      </CardFooter>
                    </div>
                  </Card>
                );
              })
            )}
          </GridList>
        ) : (
          <GridList>
            {locations.map(loc => {
              return (
                <Card key={loc.id}>
                  <div>
                    <CardTop>
                      <div>
                        <CardTitle>{loc.name}</CardTitle>
                        <CardSubtitle>
                          <Building2 size={11} color="#AF52DE" />
                          {loc.facility} · <span style={{ fontWeight: 900 }}>{loc.zone}</span>
                        </CardSubtitle>
                      </div>
                      <StatusPill $color={loc.status === 'safe' ? theme.colors.success : loc.status === 'alert' ? '#FF3B30' : '#FF9500'}>
                        {loc.status}
                      </StatusPill>
                    </CardTop>

                    <p style={{ fontSize: 10, color: theme.colors.textLight, marginTop: 8, lineHeight: 1.3 }}>
                      {loc.description}
                    </p>

                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                      {loc.hazards.map((h, i) => (
                        <span
                          key={i}
                          style={{
                            fontSize: 8,
                            fontWeight: 800,
                            padding: '2px 6px',
                            borderRadius: 4,
                            background: `${theme.colors.primary}15`,
                            color: theme.colors.primary
                          }}
                        >
                          {h}
                        </span>
                      ))}
                    </div>
                  </div>

                  <CardFooter>
                    <span>Inspections: <strong>{loc.inspectionCount}</strong> cycles</span>
                    <ActionBtn
                      $variant="primary"
                      onClick={() => {
                        setSelectedLocationId(loc.id);
                        setIsNewInspectionModalOpen(true);
                      }}
                    >
                      <Play size={10} /> Inspect Location
                    </ActionBtn>
                  </CardFooter>
                </Card>
              );
            })}
          </GridList>
        )}
      </ContentArea>

      {/* 5. Modal: Begin New Inspection */}
      {isNewInspectionModalOpen && (
        <ModalOverlay onClick={() => setIsNewInspectionModalOpen(false)}>
          <NewInspectionModalBox onClick={e => e.stopPropagation()}>
            <ModalTitle>
              <Sparkles size={18} color={theme.colors.primary} />
              Launch New Inspection Mission
            </ModalTitle>

            <form onSubmit={handleCreateInspectionSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <ModalColumns>
                {/* Left Column: Form Configuration */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <FormGroup>
                    <label>Target Facility / Location</label>
                    <select
                      value={selectedLocationId}
                      onChange={e => setSelectedLocationId(e.target.value)}
                    >
                      {locations.map(l => (
                        <option key={l.id} value={l.id}>
                          {l.zone} - {l.name} ({l.facility})
                        </option>
                      ))}
                    </select>
                  </FormGroup>

                  <FormGroup>
                    <label>Mission Type / Initial Mode</label>
                    <select
                      value={missionMode}
                      onChange={e => setMissionMode(e.target.value as 'manual' | 'autonomous')}
                    >
                      <option value="manual">Manual Reconnaissance & Baseline Gas Survey</option>
                      <option value="autonomous">Autonomous Multi-Waypoint Patrol</option>
                    </select>
                  </FormGroup>

                  <FormGroup>
                    <label>Map Strategy</label>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <button
                        type="button"
                        disabled={missionMode === 'autonomous'}
                        onClick={() => {
                          setMapStrategy('collect_new');
                          setSelectedMapId('none');
                        }}
                        style={{
                          padding: '9px 10px',
                          borderRadius: 6,
                          border: `2px solid ${mapStrategy === 'collect_new' ? '#34C759' : theme.colors.border}`,
                          background: mapStrategy === 'collect_new' ? 'rgba(52, 199, 89, 0.1)' : theme.colors.background,
                          color: missionMode === 'autonomous' ? '#AEAEB2' : theme.colors.text,
                          cursor: missionMode === 'autonomous' ? 'not-allowed' : 'pointer',
                          textAlign: 'left',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 3
                        }}
                      >
                        <span style={{ fontSize: 10, fontWeight: 900, color: mapStrategy === 'collect_new' ? '#1E8E3E' : 'inherit' }}>
                          🗺️ Collect a New Map
                        </span>
                        <span style={{ fontSize: 8.5, color: theme.colors.textLight, fontWeight: 600 }}>
                          Starts SLAM mapping node
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMapStrategy('use_existing');
                          if (selectedMapId === 'none') {
                            if (locationMaps.length > 0) setSelectedMapId(locationMaps[0].id);
                            else if (availableMaps.length > 0) setSelectedMapId(availableMaps[0].id);
                          }
                        }}
                        style={{
                          padding: '9px 10px',
                          borderRadius: 6,
                          border: `2px solid ${mapStrategy === 'use_existing' ? '#007AFF' : theme.colors.border}`,
                          background: mapStrategy === 'use_existing' ? 'rgba(0, 122, 255, 0.08)' : theme.colors.background,
                          color: theme.colors.text,
                          cursor: 'pointer',
                          textAlign: 'left',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 3
                        }}
                      >
                        <span style={{ fontSize: 10, fontWeight: 900, color: mapStrategy === 'use_existing' ? '#007AFF' : 'inherit' }}>
                          📂 Use Existing Map
                        </span>
                        <span style={{ fontSize: 8.5, color: theme.colors.textLight, fontWeight: 600 }}>
                          Static map server (no edits)
                        </span>
                      </button>
                    </div>
                  </FormGroup>

                  {mapStrategy === 'use_existing' ? (
                    <FormGroup>
                      <label>
                        Select Existing Baseline Map
                        {missionMode === 'autonomous' && (
                          <span style={{ color: theme.colors.primary, marginLeft: 4 }}>*Required for Autonomy</span>
                        )}
                      </label>
                      <select
                        value={selectedMapId}
                        onChange={e => setSelectedMapId(e.target.value)}
                      >
                        {availableMaps.length === 0 && (
                          <option value="none">-- No saved maps available yet --</option>
                        )}
                        {locationMaps.length > 0 && (
                          <optgroup label={`Saved Maps for ${selectedLocation?.zone || 'Selected Area'}`}>
                            {locationMaps.map(m => (
                              <option key={m.id} value={m.id}>
                                #{m.cycleNumber} - {m.title} ({m.date})
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {otherMaps.length > 0 && (
                          <optgroup label="Available Maps from Other Zones (e.g. Zone 1 / Zone A)">
                            {otherMaps.map(m => (
                              <option key={m.id} value={m.id}>
                                [{m.locationName}] Cycle #{m.cycleNumber} ({m.date})
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>

                      {selectedMapId === 'none' && (
                        <div style={{
                          background: 'rgba(255, 59, 48, 0.12)',
                          border: '1px solid rgba(255, 59, 48, 0.35)',
                          borderRadius: 6,
                          padding: '6px 10px',
                          fontSize: 8,
                          fontWeight: 700,
                          color: '#FF3B30',
                          marginTop: 4,
                          lineHeight: 1.3
                        }}>
                          <AlertTriangle size={11} style={{ verticalAlign: 'middle', marginRight: 4, display: 'inline' }} />
                          Please select an existing map above, or switch to &quot;Collect a New Map&quot; in Manual mode.
                        </div>
                      )}

                      {previewMap && (
                        <div style={{ marginTop: 8 }}>
                          <label style={{ display: 'block', marginBottom: 4 }}>
                            Waypoint Route Preset ({mapPresets.length} saved for this map)
                          </label>
                          <select
                            value={selectedPresetId}
                            onChange={e => setSelectedPresetId(e.target.value)}
                          >
                            <option value="none">-- None (Place waypoints manually) --</option>
                            {mapPresets.map(p => (
                              <option key={p.id} value={p.id}>
                                📍 {p.name} ({p.waypoints.length} waypoints)
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </FormGroup>
                  ) : (
                    <div style={{
                      background: 'rgba(52, 199, 89, 0.1)',
                      border: '1px solid rgba(52, 199, 89, 0.35)',
                      borderRadius: 6,
                      padding: '8px 10px',
                      fontSize: 9,
                      fontWeight: 700,
                      color: '#1E8E3E',
                      lineHeight: 1.35
                    }}>
                      SLAM Toolbox mapping node will start with a fresh blank canvas and build a new map as the robot drives.
                    </div>
                  )}

                  <div style={{
                    background: 'rgba(0, 122, 255, 0.08)',
                    border: '1px solid rgba(0, 122, 255, 0.25)',
                    borderRadius: 6,
                    padding: '6px 10px',
                    fontSize: 8.5,
                    fontWeight: 700,
                    color: '#0051A8',
                    lineHeight: 1.3
                  }}>
                    💡 Note: Once launched, you can define or update the robot&apos;s starting position on the map at any time via <strong>SET ROBOT POSE</strong>.
                  </div>

                  <FormGroup>
                    <label>Inspector / Operational Unit</label>
                    <input
                      type="text"
                      value={inspectorName}
                      onChange={e => setInspectorName(e.target.value)}
                      placeholder="e.g. Squad Alpha - Hazmat Special Ops"
                      required
                    />
                  </FormGroup>

                  <FormGroup>
                    <label>Custom Title (Optional)</label>
                    <input
                      type="text"
                      value={customTitle}
                      onChange={e => setCustomTitle(e.target.value)}
                      placeholder="Leave empty for auto-generated cycle title"
                    />
                  </FormGroup>
                </div>

                {/* Right Column: Visual Map Preview */}
                <MapPreviewCard>
                  <PreviewTitleBar>
                    <h4>
                      <Eye size={12} color={theme.colors.primary} />
                      {mapStrategy === 'use_existing' && previewMap ? 'Static Map Preview (Unmodified)' : 'New SLAM Map Blueprint'}
                    </h4>
                    <span className="badge">
                      {mapStrategy === 'use_existing' && previewMap
                        ? (selectedMapOption ? selectedMapOption.locationName : 'Static Map Server')
                        : 'SLAM Mapping Node'}
                    </span>
                  </PreviewTitleBar>

                  <CanvasWrapper>
                    <MapPreviewCanvas map={previewMap} presetWaypoints={selectedPreset?.waypoints} />
                  </CanvasWrapper>

                  <MapMetaGrid>
                    <div className="meta-col">
                      <span className="label">Target Location</span>
                      <span className="val">{selectedLocation.zone}</span>
                    </div>
                    <div className="meta-col">
                      <span className="label">Map Mode</span>
                      <span className="val">
                        {mapStrategy === 'use_existing' ? 'Static Server (Read-Only)' : 'Live SLAM Mapping'}
                      </span>
                    </div>
                    <div className="meta-col">
                      <span className="label">Grid Dimensions</span>
                      <span className="val">
                        {previewMap ? `${previewMap.info.width} × ${previewMap.info.height} cells` : 'Pending initial scan'}
                      </span>
                    </div>
                    <div className="meta-col">
                      <span className="label">Resolution</span>
                      <span className="val">
                        {previewMap ? `${previewMap.info.resolution} m / cell` : '0.05 m / cell'}
                      </span>
                    </div>
                  </MapMetaGrid>
                </MapPreviewCard>
              </ModalColumns>

              {!isRobotConnected && (
                <div style={{
                  background: 'rgba(255, 59, 48, 0.1)',
                  border: '1.5px solid #FF3B30',
                  borderRadius: 8,
                  padding: '8px 12px',
                  fontSize: 10,
                  fontWeight: 800,
                  color: '#D70015',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8
                }}>
                  <WifiOff size={14} />
                  <span>
                    Robot is currently OFFLINE. Connect to ROS WebSocket (port 9090) before starting a live inspection.
                  </span>
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                <ActionBtn
                  type="button"
                  $variant="secondary"
                  style={{ flex: 1, padding: 10 }}
                  onClick={() => setIsNewInspectionModalOpen(false)}
                >
                  Cancel
                </ActionBtn>
                <ActionBtn
                  type="submit"
                  $variant="success"
                  style={{ flex: 1.5, padding: 10 }}
                  disabled={
                    !isRobotConnected ||
                    (mapStrategy === 'use_existing' && (selectedMapId === 'none' || availableMaps.length === 0))
                  }
                >
                  <Play size={12} /> {isRobotConnected ? 'Launch Dashboard' : 'Robot Offline (Cannot Start)'}
                </ActionBtn>
              </div>
            </form>
          </NewInspectionModalBox>
        </ModalOverlay>
      )}

      {/* 6. Modal: Add New Facility Location */}
      {isAddLocationModalOpen && (
        <ModalOverlay onClick={() => setIsAddLocationModalOpen(false)}>
          <ModalBox onClick={e => e.stopPropagation()}>
            <ModalTitle>
              <Building2 size={18} color="#AF52DE" />
              Register New Inspection Facility
            </ModalTitle>

            <form onSubmit={handleAddLocationSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <FormGroup>
                <label>Location / Unit Name</label>
                <input
                  type="text"
                  value={newLocName}
                  onChange={e => setNewLocName(e.target.value)}
                  placeholder="e.g. Zone E - Battery Vault & Inverter Station"
                  required
                />
              </FormGroup>

              <FormGroup>
                <label>Zone / Sector</label>
                <input
                  type="text"
                  value={newLocZone}
                  onChange={e => setNewLocZone(e.target.value)}
                  placeholder="e.g. Zone E"
                  required
                />
              </FormGroup>

              <FormGroup>
                <label>Facility / Building</label>
                <input
                  type="text"
                  value={newLocFacility}
                  onChange={e => setNewLocFacility(e.target.value)}
                  placeholder="e.g. Substation Unit 2"
                  required
                />
              </FormGroup>

              <FormGroup>
                <label>Target Gas Hazards (comma separated)</label>
                <input
                  type="text"
                  value={newLocHazards}
                  onChange={e => setNewLocHazards(e.target.value)}
                  placeholder="Methane (CH₄), Flammable LPG, CO"
                />
              </FormGroup>

              <FormGroup>
                <label>Description</label>
                <textarea
                  rows={2}
                  value={newLocDesc}
                  onChange={e => setNewLocDesc(e.target.value)}
                  placeholder="Brief description of the plant or hazardous zone..."
                />
              </FormGroup>

              <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
                <ActionBtn
                  type="button"
                  $variant="secondary"
                  style={{ flex: 1, padding: 10 }}
                  onClick={() => setIsAddLocationModalOpen(false)}
                >
                  Cancel
                </ActionBtn>
                <ActionBtn
                  type="submit"
                  $variant="primary"
                  style={{ flex: 1.5, padding: 10 }}
                >
                  Save Facility
                </ActionBtn>
              </div>
            </form>
          </ModalBox>
        </ModalOverlay>
      )}
    </HubContainer>
  );
}
