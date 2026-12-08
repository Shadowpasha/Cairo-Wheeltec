import * as ROSLIB from 'roslib';

class RosConnection {
    private static instance: RosConnection;
    private ros: ROSLIB.Ros | null = null;
    private listeners: Set<(status: boolean) => void> = new Set();
    private isConnected: boolean = false;

    private constructor() {
        if (typeof window !== 'undefined') {
            this.connect();
        }
    }

    public static getInstance(): RosConnection {
        if (!RosConnection.instance) {
            RosConnection.instance = new RosConnection();
        }
        return RosConnection.instance;
    }

    private connect() {
        const host = (typeof window !== 'undefined' && window.location.hostname) ? window.location.hostname : 'localhost';
        const wsUrl = `ws://${host}:9090`;

        this.ros = new ROSLIB.Ros({
            url: wsUrl
        });

        this.ros.on('connection', () => {
            this.isConnected = true;
            this.notifyListeners(true);
            console.log('Connected to websocket server.');
        });

        this.ros.on('error', (error: any) => {
            this.isConnected = false;
            this.notifyListeners(false);
            console.log('Error connecting to websocket server: ', error);
        });

        this.ros.on('close', () => {
            this.isConnected = false;
            this.notifyListeners(false);
            console.log('Connection to websocket server closed.');
            // Reconnect after 3 seconds
            setTimeout(() => this.connect(), 3000);
        });
    }

    public getRos(): ROSLIB.Ros | null {
        return this.ros;
    }

    public subscribeStatus(callback: (status: boolean) => void) {
        this.listeners.add(callback);
        callback(this.isConnected);
        return () => this.listeners.delete(callback);
    }

    private notifyListeners(status: boolean) {
        this.listeners.forEach(callback => callback(status));
    }

    /**
     * Creates a topic handle with latest-message-only queue semantics (queue_length: 1).
     * Prevents queue lag by dropping stale buffered messages on the server/Rosbridge side.
     */
    public createTopic(name: string, messageType: string, options?: { queue_length?: number; throttle_rate?: number; queue_size?: number }) {
        if (!this.ros) return null;

        // Topic-aware throttle rates to prevent network and client event-loop saturation
        let defaultThrottle = 0;
        if (name === '/map') {
            defaultThrottle = 500; // Max 2 Hz for OccupancyGrid (drops intermediate maps)
        } else if (name === '/odom' || name === '/odom_filtered' || name === '/odom_combined') {
            defaultThrottle = 50;  // 20 Hz for smooth odom tracking without queueing
        } else if (name.startsWith('/sensor/')) {
            defaultThrottle = 100; // 10 Hz for sensor telemetry
        } else if (name === '/planned_path') {
            defaultThrottle = 200; // 5 Hz for planned navigation paths
        } else if (name.includes('compressed')) {
            defaultThrottle = 150; // Max ~6-7 FPS for camera WS fallback
        }

        return new ROSLIB.Topic({
            ros: this.ros,
            name: name,
            messageType: messageType,
            queue_length: options?.queue_length ?? 1,
            queue_size: options?.queue_size ?? 1,
            throttle_rate: options?.throttle_rate ?? defaultThrottle,
            ...options
        });
    }

    /**
     * Publishes a reset signal to /reset_map to clear SLAM Toolbox and Nav2 costmaps.
     */
    public resetMap(): boolean {
        if (!this.ros) return false;
        try {
            const resetTopic = new ROSLIB.Topic({
                ros: this.ros,
                name: '/reset_map',
                messageType: 'std_msgs/Bool'
            });
            resetTopic.publish({ data: true } as any);
            return true;
        } catch (e) {
            console.error('Failed to publish /reset_map:', e);
            return false;
        }
    }

    /**
     * Updates Nav2 autonomous patrol speed (m/s) via /mrayap/patrol_speed
     */
    public setPatrolSpeed(speed: number): boolean {
        if (!this.ros) return false;
        try {
            const speedTopic = new ROSLIB.Topic({
                ros: this.ros,
                name: '/mrayap/patrol_speed',
                messageType: 'std_msgs/Float32'
            });
            speedTopic.publish({ data: speed } as any);
            return true;
        } catch (e) {
            console.error('Failed to publish /mrayap/patrol_speed:', e);
            return false;
        }
    }

    /**
     * Publishes 2D Pose Estimation to /initialpose (geometry_msgs/PoseWithCovarianceStamped)
     * Initializes robot's position and heading on the map for Nav2 AMCL, SLAM Toolbox, and path relay.
     */
    public setInitialPose(x: number, y: number, yaw: number): boolean {
        if (!this.ros) return false;
        try {
            const initialPoseTopic = new ROSLIB.Topic({
                ros: this.ros,
                name: '/initialpose',
                messageType: 'geometry_msgs/PoseWithCovarianceStamped'
            });

            const qz = Math.sin(yaw / 2.0);
            const qw = Math.cos(yaw / 2.0);

            const msg = {
                header: {
                    frame_id: 'map',
                    stamp: {
                        sec: Math.floor(Date.now() / 1000),
                        nanosec: (Date.now() % 1000) * 1000000
                    }
                },
                pose: {
                    pose: {
                        position: { x: Number(x.toFixed(3)), y: Number(y.toFixed(3)), z: 0.0 },
                        orientation: { x: 0.0, y: 0.0, z: Number(qz.toFixed(5)), w: Number(qw.toFixed(5)) }
                    },
                    covariance: [
                        0.25, 0, 0, 0, 0, 0,
                        0, 0.25, 0, 0, 0, 0,
                        0, 0, 0, 0, 0, 0,
                        0, 0, 0, 0, 0, 0,
                        0, 0, 0, 0, 0, 0,
                        0, 0, 0, 0, 0, 0.06853891945200942
                    ]
                }
            };

            initialPoseTopic.publish(msg as any);
            console.log(`[RosConnection] Published /initialpose: x=${x.toFixed(2)}, y=${y.toFixed(2)}, θ=${((yaw * 180) / Math.PI).toFixed(1)}°`);
            return true;
        } catch (e) {
            console.error('Failed to publish /initialpose:', e);
            return false;
        }
    }

    /**
     * Switches ROS 2 backend between live SLAM mapping ('collect_new')
     * and read-only static map server ('use_existing').
     */
    public setMapMode(
        mode: 'collect_new' | 'use_existing',
        staticMap?: { info: any; data: number[] } | null
    ): boolean {
        if (!this.ros) return false;
        try {
            const modeTopic = new ROSLIB.Topic({
                ros: this.ros,
                name: '/mrayap/map_mode',
                messageType: 'std_msgs/String'
            });
            modeTopic.publish({ data: mode } as any);

            if (mode === 'use_existing' && staticMap && staticMap.info && staticMap.data) {
                const staticMapTopic = new ROSLIB.Topic({
                    ros: this.ros,
                    name: '/mrayap/static_map',
                    messageType: 'nav_msgs/OccupancyGrid'
                });
                staticMapTopic.publish({
                    header: {
                        frame_id: 'map',
                        stamp: {
                            sec: Math.floor(Date.now() / 1000),
                            nanosec: (Date.now() % 1000) * 1000000
                        }
                    },
                    info: {
                        map_load_time: { sec: 0, nanosec: 0 },
                        resolution: staticMap.info.resolution,
                        width: staticMap.info.width,
                        height: staticMap.info.height,
                        origin: {
                            position: {
                                x: staticMap.info.origin?.position?.x ?? 0,
                                y: staticMap.info.origin?.position?.y ?? 0,
                                z: 0
                            },
                            orientation: {
                                x: staticMap.info.origin?.orientation?.x ?? 0,
                                y: staticMap.info.origin?.orientation?.y ?? 0,
                                z: staticMap.info.origin?.orientation?.z ?? 0,
                                w: staticMap.info.origin?.orientation?.w ?? 1
                            }
                        }
                    },
                    data: staticMap.data
                } as any);
            }
            console.log(`[RosConnection] Set map mode to: ${mode}`);
            return true;
        } catch (e) {
            console.error('Failed to publish map mode:', e);
            return false;
        }
    }

    /**
     * Immediately halts robot by publishing zero Twist to /cmd_vel
     */
    public publishZeroVelocity(): boolean {
        if (!this.ros) return false;
        try {
            const cmdVelTopic = new ROSLIB.Topic({
                ros: this.ros,
                name: '/cmd_vel',
                messageType: 'geometry_msgs/Twist'
            });
            cmdVelTopic.publish({
                linear: { x: 0, y: 0, z: 0 },
                angular: { x: 0, y: 0, z: 0 }
            } as any);
            return true;
        } catch (e) {
            console.error('Failed to publish zero velocity:', e);
            return false;
        }
    }

    /**
     * Cancels active Nav2 autonomous goals and halts chassis
     */
    public cancelNavigation(): boolean {
        if (!this.ros) return false;
        try {
            const cancelTopic = new ROSLIB.Topic({
                ros: this.ros,
                name: '/mrayap/cancel_navigation',
                messageType: 'std_msgs/Bool'
            });
            cancelTopic.publish({ data: true } as any);

            const legacyCancel = new ROSLIB.Topic({
                ros: this.ros,
                name: '/point_to_point/cancel',
                messageType: 'std_msgs/Bool'
            });
            legacyCancel.publish({ data: true } as any);

            // Also attempt direct Nav2 CancelGoal service call
            try {
                const cancelSvc = new ROSLIB.Service({
                    ros: this.ros,
                    name: '/navigate_to_pose/_action/cancel_goal',
                    serviceType: 'action_msgs/srv/CancelGoal'
                });
                cancelSvc.callService({} as any, () => {});
            } catch {
                // Ignore if action server not active
            }

            this.publishZeroVelocity();
            console.log('[RosConnection] Navigation paused/canceled and zero velocity sent.');
            return true;
        } catch (e) {
            console.error('Failed to cancel navigation:', e);
            return false;
        }
    }

    /**
     * Engages or releases software Emergency Stop (E-STOP).
     * When engaged, cancels all Nav2 goals and locks /cmd_vel to 0.
     */
    public setEmergencyStop(engaged: boolean): boolean {
        if (!this.ros) return false;
        try {
            const estopTopic = new ROSLIB.Topic({
                ros: this.ros,
                name: '/mrayap/emergency_stop',
                messageType: 'std_msgs/Bool'
            });
            estopTopic.publish({ data: engaged } as any);

            if (engaged) {
                this.cancelNavigation();
                this.publishZeroVelocity();
            }
            console.log(`[RosConnection] Emergency Stop ${engaged ? 'ENGAGED' : 'RELEASED'}`);
            return true;
        } catch (e) {
            console.error('Failed to toggle Emergency Stop:', e);
            return false;
        }
    }
}

export default RosConnection;
