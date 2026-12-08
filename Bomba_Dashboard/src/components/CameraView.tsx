'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import styled from 'styled-components';
import RosConnection from '@/lib/ros/RosConnection';
import { theme } from '@/lib/theme';
import { Camera, RefreshCw, Zap } from 'lucide-react';

const Container = styled.div`
  background: #1C1C1E;
  border-radius: ${theme.radius.lg};
  border: 3px solid ${theme.colors.border};
  overflow: hidden;
  position: relative;
  aspect-ratio: 16 / 9;
  width: 100%;
  height: 100%;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: ${theme.shadows.medium};
`;

const Stream = styled.img<{ $visible: boolean }>`
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: ${props => props.$visible ? 'block' : 'none'};
`;

const CanvasFallback = styled.canvas<{ $visible: boolean }>`
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: ${props => props.$visible ? 'block' : 'none'};
`;

const Badge = styled.div`
  position: absolute;
  top: 10px;
  left: 10px;
  background: rgba(28, 28, 30, 0.9);
  color: white;
  padding: 4px 10px;
  border-radius: ${theme.radius.sm};
  font-size: 9px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.8px;
  display: flex;
  align-items: center;
  gap: 7px;
  z-index: 10;
  border-left: 3px solid ${theme.colors.primary};
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3);
`;

const Dot = styled.div<{ $active: boolean }>`
  width: 6px;
  height: 6px;
  background: ${props => props.$active ? '#34C759' : '#8E8E93'};
  border-radius: 50%;
  ${props => props.$active && `box-shadow: 0 0 8px #34C759;`}
`;

const TopRightControls = styled.div`
  position: absolute;
  top: 10px;
  right: 10px;
  display: flex;
  align-items: center;
  gap: 6px;
  z-index: 10;
`;

const Pill = styled.button<{ $mode?: 'http' | 'ws' | 'disconnected' }>`
  background: ${props =>
    props.$mode === 'http'
      ? 'rgba(52, 199, 89, 0.2)'
      : props.$mode === 'ws'
      ? 'rgba(0, 122, 255, 0.2)'
      : 'rgba(255, 59, 48, 0.2)'};
  color: ${props =>
    props.$mode === 'http'
      ? '#34C759'
      : props.$mode === 'ws'
      ? '#5AC8FA'
      : '#FF3B30'};
  border: 1px solid currentColor;
  padding: 3px 8px;
  border-radius: ${theme.radius.sm};
  font-size: 8px;
  font-weight: 800;
  letter-spacing: 0.5px;
  text-transform: uppercase;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 4px;
  transition: all 0.15s ease;

  &:hover {
    filter: brightness(1.2);
  }
`;

const ActionButton = styled.button`
  background: rgba(28, 28, 30, 0.85);
  border: 1px solid rgba(255, 255, 255, 0.15);
  color: white;
  border-radius: ${theme.radius.sm};
  padding: 4px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.15s ease;

  &:hover {
    background: rgba(255, 59, 48, 0.8);
    border-color: ${theme.colors.primary};
  }
`;

const StandbyOverlay = styled.div`
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: #8E8E93;
  background: #151517;
  padding: 20px;
  text-align: center;
  z-index: 5;
`;

const StandbyTitle = styled.div`
  font-size: 11px;
  font-weight: 800;
  color: #C7C7CC;
  letter-spacing: 0.8px;
  text-transform: uppercase;
`;

const StandbySubtitle = styled.div`
  font-size: 9px;
  color: #8E8E93;
  max-width: 280px;
  line-height: 1.4;
`;

export default function CameraView() {
    const [streamMode, setStreamMode] = useState<'http' | 'ws'>('http');
    const [isHttpConnected, setIsHttpConnected] = useState<boolean>(false);
    const [hasLoadedHttpFrame, setHasLoadedHttpFrame] = useState<boolean>(false);
    const [isWsConnected, setIsWsConnected] = useState<boolean>(false);
    const [retryKey, setRetryKey] = useState<number>(0);
    const [clientHost, setClientHost] = useState<string>('localhost');

    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const isDecodingRef = useRef(false);
    const pendingFrameRef = useRef<string | null>(null);
    const lastHttpConnectedRef = useRef(false);

    useEffect(() => {
        if (typeof window !== 'undefined') {
            setClientHost(window.location.hostname || 'localhost');
        }
    }, []);

    const streamUrl = `http://${clientHost}:8080/stream?quality=50&width=480&t=${retryKey}`;

    // Active Health Checker: Automatically reconnects stream as soon as port 8080 becomes available
    useEffect(() => {
        if (streamMode !== 'http') return;

        let isMounted = true;
        let pollTimeoutId: any = null;

        const checkHealth = async () => {
            try {
                const host = (typeof window !== 'undefined' && window.location.hostname) ? window.location.hostname : 'localhost';
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 1000);
                const res = await fetch(`http://${host}:8080/health`, {
                    signal: controller.signal,
                    cache: 'no-store'
                });
                clearTimeout(timeoutId);

                if (isMounted) {
                    if (res.ok) {
                        setIsHttpConnected(true);
                        // If transitioning from offline to online, force <Stream> remount to start MJPEG immediately!
                        if (!lastHttpConnectedRef.current) {
                            lastHttpConnectedRef.current = true;
                            setRetryKey(k => k + 1);
                        }
                    } else {
                        lastHttpConnectedRef.current = false;
                        setIsHttpConnected(false);
                    }
                }
            } catch {
                if (isMounted) {
                    lastHttpConnectedRef.current = false;
                    setIsHttpConnected(false);
                }
            } finally {
                if (isMounted) {
                    // Poll fast (800ms) when offline for prompt auto-reconnection; relax to 2500ms when streaming
                    const nextDelay = lastHttpConnectedRef.current ? 2500 : 800;
                    pollTimeoutId = setTimeout(checkHealth, nextDelay);
                }
            }
        };

        checkHealth();
        return () => {
            isMounted = false;
            if (pollTimeoutId) clearTimeout(pollTimeoutId);
        };
    }, [streamMode]);

    // WebSocket fallback: Decodes ONLY latest frame, dropping all intermediate backlogged frames
    useEffect(() => {
        if (streamMode !== 'ws') {
            setIsWsConnected(false);
            return;
        }

        const ros = RosConnection.getInstance();
        const compTopic = ros.createTopic(
            '/camera/color/image_raw/compressed',
            'sensor_msgs/CompressedImage',
            { queue_length: 1, throttle_rate: 150 }
        );

        const processNextFrame = () => {
            if (!pendingFrameRef.current || !canvasRef.current || isDecodingRef.current) {
                return;
            }

            const frameData = pendingFrameRef.current;
            pendingFrameRef.current = null;
            isDecodingRef.current = true;

            const canvas = canvasRef.current;
            const ctx = canvas.getContext('2d');
            const img = new Image();

            img.onload = () => {
                if (canvas.width !== img.width || canvas.height !== img.height) {
                    canvas.width = img.width;
                    canvas.height = img.height;
                }
                if (ctx) {
                    ctx.drawImage(img, 0, 0);
                }
                setIsWsConnected(true);
                isDecodingRef.current = false;
                if (pendingFrameRef.current) {
                    requestAnimationFrame(processNextFrame);
                }
            };

            img.onerror = () => {
                isDecodingRef.current = false;
            };

            img.src = `data:image/jpeg;base64,${frameData}`;
        };

        if (compTopic) {
            compTopic.subscribe((message: any) => {
                if (message?.data) {
                    pendingFrameRef.current = message.data;
                    if (!isDecodingRef.current) {
                        processNextFrame();
                    }
                }
            });
        }

        return () => {
            if (compTopic) compTopic.unsubscribe();
            pendingFrameRef.current = null;
            isDecodingRef.current = false;
            setIsWsConnected(false);
        };
    }, [streamMode]);

    const handleHttpError = useCallback(() => {
        lastHttpConnectedRef.current = false;
        setIsHttpConnected(false);
        setHasLoadedHttpFrame(false);
    }, []);

    const handleToggleMode = () => {
        setStreamMode(prev => (prev === 'http' ? 'ws' : 'http'));
        setHasLoadedHttpFrame(false);
        setRetryKey(prev => prev + 1);
    };

    const handleReload = () => {
        lastHttpConnectedRef.current = false;
        setIsHttpConnected(false);
        setHasLoadedHttpFrame(false);
        setRetryKey(prev => prev + 1);
    };

    const isLive = streamMode === 'http' ? (isHttpConnected && hasLoadedHttpFrame) : isWsConnected;

    return (
        <Container>
            {streamMode === 'http' && isHttpConnected && (
                <Stream
                    key={retryKey}
                    src={streamUrl}
                    alt="Astra Color Stream"
                    $visible={hasLoadedHttpFrame}
                    onLoad={() => {
                        setIsHttpConnected(true);
                        setHasLoadedHttpFrame(true);
                    }}
                    onError={handleHttpError}
                />
            )}

            <CanvasFallback
                ref={canvasRef}
                $visible={streamMode === 'ws' && isWsConnected}
            />

            {!isLive && (
                <StandbyOverlay>
                    <Camera size={28} color="#FF3B30" />
                    <StandbyTitle>
                        {streamMode === 'http' ? 'Camera Stream Offline' : 'WebSocket Standby'}
                    </StandbyTitle>
                    <StandbySubtitle>
                        {streamMode === 'http'
                            ? 'Auto-connecting to video streamer on port 8080 as soon as node starts...'
                            : 'Waiting for /camera/color/image_raw/compressed topic frames...'}
                    </StandbySubtitle>
                </StandbyOverlay>
            )}

            <Badge>
                <Dot $active={isLive} />
                <span>CAM_01 LIVE</span>
            </Badge>

            <TopRightControls>
                <Pill
                    $mode={isLive ? streamMode : 'disconnected'}
                    onClick={handleToggleMode}
                    title="Click to toggle between Direct MJPEG (Port 8080) and ROS WebSocket"
                >
                    <Zap size={9} />
                    {streamMode === 'http' ? 'MJPEG 480p' : 'ROS WSS'}
                </Pill>
                <ActionButton onClick={handleReload} title="Refresh Camera Feed">
                    <RefreshCw size={10} />
                </ActionButton>
            </TopRightControls>
        </Container>
    );
}
