#!/usr/bin/env python3
import os
import math
import subprocess
import threading
import time

import rclpy
from rclpy.node import Node
from rclpy.qos import QoSProfile, DurabilityPolicy, ReliabilityPolicy
import tf2_ros
from ament_index_python.packages import get_package_share_directory
from nav_msgs.msg import Path, Odometry, OccupancyGrid
from geometry_msgs.msg import PoseStamped, PoseWithCovarianceStamped, Twist
from std_msgs.msg import Bool, Empty, Float32, String
from action_msgs.srv import CancelGoal
from lifecycle_msgs.srv import GetState, ChangeState
from lifecycle_msgs.msg import Transition
from nav2_msgs.srv import ClearEntireCostmap
from rcl_interfaces.srv import SetParameters
from rcl_interfaces.msg import Parameter, ParameterType, ParameterValue
try:
    from slam_toolbox.srv import Clear as SlamClear, Pause as SlamPause
except ImportError:
    SlamClear = None
    SlamPause = None


class PathRelay(Node):
    """Bridge node connecting Wheeltec robot topics, Nav2, and Map Management with Mrayap Dashboard."""

    def __init__(self):
        super().__init__('mrayap_path_relay')

        # 1. Relay Nav2 global plan (/plan & /plan_smoothed) to dashboard /planned_path topic
        self.path_sub = self.create_subscription(
            Path,
            '/plan',
            self.plan_callback,
            10
        )
        self.smoothed_path_sub = self.create_subscription(
            Path,
            '/plan_smoothed',
            self.plan_callback,
            10
        )
        self.path_pub = self.create_publisher(Path, '/planned_path', 10)

        # 2. Relay legacy move_base goals to Nav2 goal_pose
        self.legacy_goal_sub = self.create_subscription(
            PoseStamped,
            '/move_base_simple/goal',
            self.legacy_goal_callback,
            10
        )
        self.goal_pub = self.create_publisher(PoseStamped, '/goal_pose', 10)

        # 3. TF2 Listener (map -> base_footprint) & Odometry Relay to /odom_filtered
        self.tf_buffer = tf2_ros.Buffer()
        self.tf_listener = tf2_ros.TransformListener(self.tf_buffer, self)
        self.last_raw_odom = (0.0, 0.0, 0.0)
        self.initial_map_pose = None
        self.initial_odom_pose = None

        self.odom_combined_sub = self.create_subscription(
            Odometry,
            '/odom_combined',
            self.odom_combined_callback,
            10
        )
        self.odom_filtered_pub = self.create_publisher(Odometry, '/odom_filtered', 10)
        self.tf_odom_timer = self.create_timer(0.05, self.publish_tf_odom_timer)

        # Initial Pose subscriber (2D Pose Estimation from Dashboard or RViz)
        self.initial_pose_sub = self.create_subscription(
            PoseWithCovarianceStamped,
            '/initialpose',
            self.initial_pose_callback,
            10
        )

        # 4. Map Reset Listener (triggered from Dashboard "Reset Map" button)
        self.reset_map_sub = self.create_subscription(
            Bool,
            '/reset_map',
            self.reset_map_callback,
            10
        )
        self.empty_reset_sub = self.create_subscription(
            Empty,
            '/map_reset_trigger',
            lambda msg: self.reset_map_callback(Bool(data=True)),
            10
        )
        map_qos = QoSProfile(
            depth=1,
            durability=DurabilityPolicy.TRANSIENT_LOCAL,
            reliability=ReliabilityPolicy.RELIABLE,
        )
        self.map_pub = self.create_publisher(OccupancyGrid, '/map', map_qos)

        # Lifecycle clients for AMCL Monte Carlo Localization
        self.amcl_get_state_cli = self.create_client(GetState, '/amcl/get_state')
        self.amcl_change_state_cli = self.create_client(ChangeState, '/amcl/change_state')
        self.managed_slam_proc = None

        # Service clients for Nav2 costmap clearing
        self.clear_global_costmap_cli = self.create_client(
            ClearEntireCostmap, '/global_costmap/clear_entirely_global_costmap'
        )
        self.clear_local_costmap_cli = self.create_client(
            ClearEntireCostmap, '/local_costmap/clear_entirely_local_costmap'
        )

        # Service client for SLAM Toolbox clear & pause
        if SlamClear:
            self.clear_slam_cli = self.create_client(SlamClear, '/slam_toolbox/clear_changes')
        else:
            self.clear_slam_cli = None

        if SlamPause:
            self.pause_slam_cli = self.create_client(SlamPause, '/slam_toolbox/pause_new_measurements')
        else:
            self.pause_slam_cli = None

        # 5. Autonomous Patrol Speed Control Listener
        self.patrol_speed_sub = self.create_subscription(
            Float32,
            '/mrayap/patrol_speed',
            self.patrol_speed_callback,
            10
        )
        self.set_param_cli = self.create_client(
            SetParameters, '/controller_server/set_parameters'
        )

        # 6. Map Mode Management ('collect_new' vs 'use_existing' static map server)
        self.is_static_map_mode = False
        self.slam_paused_state = False
        self.static_map_msg = None
        self.map_mode_sub = self.create_subscription(
            String,
            '/mrayap/map_mode',
            self.map_mode_callback,
            10
        )
        self.static_map_sub = self.create_subscription(
            OccupancyGrid,
            '/mrayap/static_map',
            self.static_map_callback,
            10
        )
        self.static_map_timer = self.create_timer(1.5, self.publish_static_map_timer)

        # 7. Navigation Pause/Cancel & Emergency Stop (E-STOP)
        self.estop_active = False
        self.cmd_vel_pub = self.create_publisher(Twist, '/cmd_vel', 10)
        self.cmd_vel_nav_pub = self.create_publisher(Twist, '/cmd_vel_nav', 10)

        self.cancel_nav_to_pose_cli = self.create_client(
            CancelGoal, '/navigate_to_pose/_action/cancel_goal'
        )
        self.cancel_nav_through_poses_cli = self.create_client(
            CancelGoal, '/navigate_through_poses/_action/cancel_goal'
        )

        self.cancel_nav_sub = self.create_subscription(
            Bool,
            '/mrayap/cancel_navigation',
            self.cancel_navigation_callback,
            10
        )
        self.legacy_cancel_sub = self.create_subscription(
            Bool,
            '/point_to_point/cancel',
            self.cancel_navigation_callback,
            10
        )
        self.estop_sub = self.create_subscription(
            Bool,
            '/mrayap/emergency_stop',
            self.emergency_stop_callback,
            10
        )
        self.estop_timer = self.create_timer(0.05, self.estop_hold_timer)

        self.get_logger().info('Mrayap Wheeltec Path, Goal, Odometry, Speed Control, Map Mode, InitialPose & E-STOP relay initialized.')

    def _publish_zero_velocity(self):
        stop_twist = Twist()
        self.cmd_vel_pub.publish(stop_twist)
        self.cmd_vel_nav_pub.publish(stop_twist)

    def _cancel_all_nav2_goals(self):
        req = CancelGoal.Request()
        if self.cancel_nav_to_pose_cli.service_is_ready():
            self.cancel_nav_to_pose_cli.call_async(req)
        if self.cancel_nav_through_poses_cli.service_is_ready():
            self.cancel_nav_through_poses_cli.call_async(req)
        empty_path = Path()
        empty_path.header.frame_id = 'map'
        empty_path.header.stamp = self.get_clock().now().to_msg()
        self.path_pub.publish(empty_path)

    def cancel_navigation_callback(self, msg: Bool):
        if not msg.data:
            return
        self.get_logger().warn('Navigation PAUSE/CANCEL requested! Canceling active Nav2 goals and halting chassis.')
        self._cancel_all_nav2_goals()
        self._publish_zero_velocity()

    def emergency_stop_callback(self, msg: Bool):
        self.estop_active = bool(msg.data)
        if self.estop_active:
            self.get_logger().error('EMERGENCY STOP ENGAGED! Canceling all goals and locking zero velocity.')
            self._cancel_all_nav2_goals()
            self._publish_zero_velocity()
        else:
            self.get_logger().info('Emergency Stop RELEASED. Motion control unlocked.')

    def estop_hold_timer(self):
        if self.estop_active:
            self._publish_zero_velocity()

    def map_mode_callback(self, msg: String):
        mode = msg.data.strip()
        if mode == 'use_existing':
            self.is_static_map_mode = True
            self.initial_map_pose = None
            self.initial_odom_pose = None
            self.get_logger().info('Switched to STATIC MAP + AMCL LOCALIZATION mode (use_existing).')
            threading.Thread(target=self._switch_to_amcl, daemon=True).start()
        elif mode == 'collect_new':
            self.is_static_map_mode = False
            self.static_map_msg = None
            self.get_logger().info('Switched to LIVE SLAM MAPPING mode (collect_new).')
            threading.Thread(target=self._switch_to_slam, daemon=True).start()

    def static_map_callback(self, msg: OccupancyGrid):
        self.static_map_msg = msg
        self.is_static_map_mode = True
        self.initial_map_pose = None
        self.initial_odom_pose = None
        msg.header.stamp = self.get_clock().now().to_msg()
        msg.header.frame_id = 'map'
        self.map_pub.publish(msg)
        self.get_logger().info(f'Loaded static map ({msg.info.width}x{msg.info.height}) into map server for AMCL localization.')
        threading.Thread(target=self._switch_to_amcl, daemon=True).start()

    def publish_static_map_timer(self):
        if self.is_static_map_mode and self.static_map_msg is not None:
            self.static_map_msg.header.stamp = self.get_clock().now().to_msg()
            self.map_pub.publish(self.static_map_msg)

    def _call_amcl_transition(self, transition_id: int) -> bool:
        if not self.amcl_change_state_cli.wait_for_service(timeout_sec=2.0):
            return False
        req = ChangeState.Request()
        req.transition.id = transition_id
        fut = self.amcl_change_state_cli.call_async(req)
        deadline = time.time() + 3.0
        while not fut.done() and time.time() < deadline:
            time.sleep(0.05)
        return fut.done() and fut.result() is not None and fut.result().success

    def _get_amcl_state(self) -> int:
        if not self.amcl_get_state_cli.wait_for_service(timeout_sec=2.0):
            return 0
        fut = self.amcl_get_state_cli.call_async(GetState.Request())
        deadline = time.time() + 2.0
        while not fut.done() and time.time() < deadline:
            time.sleep(0.05)
        if fut.done() and fut.result() is not None:
            return fut.result().current_state.id
        return 0

    def _stop_slam_process(self):
        if self.managed_slam_proc is not None:
            try:
                self.managed_slam_proc.terminate()
                self.managed_slam_proc.wait(timeout=2.0)
            except Exception:
                pass
            self.managed_slam_proc = None
        subprocess.run(['killall', '-9', 'async_slam_toolbox_node'], check=False)

    def _switch_to_amcl(self):
        try:
            # 1. Stop SLAM Toolbox so it does not publish conflicting map->odom TF or overwrite /map
            self._stop_slam_process()
            self.slam_paused_state = False

            # 2. Publish static map immediately so AMCL can initialize on it
            if self.static_map_msg is not None:
                self.static_map_msg.header.stamp = self.get_clock().now().to_msg()
                self.map_pub.publish(self.static_map_msg)

            # 3. Configure and Activate AMCL lifecycle node
            state = self._get_amcl_state()
            if state == 1:  # unconfigured
                self._call_amcl_transition(Transition.TRANSITION_CONFIGURE)
                time.sleep(0.2)
                state = self._get_amcl_state()
            if state == 2:  # inactive
                ok = self._call_amcl_transition(Transition.TRANSITION_ACTIVATE)
                self.get_logger().info(f'AMCL Monte Carlo Localization activated: {ok}')
            elif state == 3:  # already active
                self.get_logger().info('AMCL Monte Carlo Localization already active.')
        except Exception as e:
            self.get_logger().error(f'Error switching to AMCL mode: {e}')

    def _switch_to_slam(self):
        try:
            # 1. Deactivate AMCL so it stops publishing map->odom TF
            state = self._get_amcl_state()
            if state == 3:  # active
                self._call_amcl_transition(Transition.TRANSITION_DEACTIVATE)
                self.get_logger().info('AMCL deactivated for live SLAM mapping.')

            # 2. Ensure async_slam_toolbox_node is running
            chk = subprocess.run(['pgrep', '-x', 'async_slam_toolbox_node'], capture_output=True)
            if chk.returncode != 0:
                pkg_dir = get_package_share_directory('mrayap_nav2')
                slam_params = os.path.join(pkg_dir, 'config', 'slam_toolbox_params.yaml')
                self.managed_slam_proc = subprocess.Popen([
                    'ros2', 'run', 'slam_toolbox', 'async_slam_toolbox_node',
                    '--ros-args', '-r', '__node:=slam_toolbox',
                    '--params-file', slam_params,
                ])
                self.get_logger().info('Started async_slam_toolbox_node for live SLAM mapping.')
        except Exception as e:
            self.get_logger().error(f'Error switching to SLAM mode: {e}')

    def patrol_speed_callback(self, msg: Float32):
        speed = float(msg.data)
        if speed <= 0.05 or speed > 1.2:
            return
        self.get_logger().info(f'Received new autonomous patrol speed limit: {speed:.2f} m/s')
        if not self.set_param_cli.service_is_ready():
            self.get_logger().warn('controller_server /set_parameters service not ready yet.')
            return

        req = SetParameters.Request()
        p1 = Parameter()
        p1.name = 'FollowPath.max_vel_x'
        p1.value = ParameterValue(type=ParameterType.PARAMETER_DOUBLE, double_value=speed)

        p2 = Parameter()
        p2.name = 'FollowPath.max_speed_xy'
        p2.value = ParameterValue(type=ParameterType.PARAMETER_DOUBLE, double_value=speed)

        req.parameters = [p1, p2]
        future = self.set_param_cli.call_async(req)
        def on_param_done(f):
            try:
                res = f.result()
                self.get_logger().info(f'Nav2 controller speed successfully set to {speed:.2f} m/s')
            except Exception as e:
                self.get_logger().error(f'Failed setting Nav2 speed: {e}')
        future.add_done_callback(on_param_done)

    def plan_callback(self, msg: Path):
        if self.initial_map_pose is not None and self.initial_odom_pose is not None:
            init_x, init_y, init_yaw = self.initial_map_pose
            base_ox, base_oy, base_oyaw = self.initial_odom_pose
            delta_yaw = init_yaw - base_oyaw
            cos_d = math.cos(delta_yaw)
            sin_d = math.sin(delta_yaw)

            out_path = Path()
            out_path.header = msg.header
            out_path.header.frame_id = 'map'
            for ps in msg.poses:
                px = ps.pose.position.x
                py = ps.pose.position.y
                dx = px - base_ox
                dy = py - base_oy
                new_ps = PoseStamped()
                new_ps.header = ps.header
                new_ps.pose.position.x = init_x + dx * cos_d - dy * sin_d
                new_ps.pose.position.y = init_y + dx * sin_d + dy * cos_d
                new_ps.pose.position.z = ps.pose.position.z
                new_ps.pose.orientation = ps.pose.orientation
                out_path.poses.append(new_ps)
            self.path_pub.publish(out_path)
        else:
            self.path_pub.publish(msg)

    def legacy_goal_callback(self, msg: PoseStamped):
        if self.estop_active:
            self.get_logger().warn('Blocked navigation goal: EMERGENCY STOP is active.')
            return

        if self.initial_map_pose is not None and self.initial_odom_pose is not None:
            init_x, init_y, init_yaw = self.initial_map_pose
            base_ox, base_oy, base_oyaw = self.initial_odom_pose
            delta_yaw = init_yaw - base_oyaw

            gx = msg.pose.position.x
            gy = msg.pose.position.y
            q = msg.pose.orientation
            gyaw = math.atan2(2.0 * (q.w * q.z + q.x * q.y), 1.0 - 2.0 * (q.y * q.y + q.z * q.z))

            # Inverse transform: User Map Frame -> Nav2 ROS Frame
            dx = gx - init_x
            dy = gy - init_y
            cos_inv = math.cos(-delta_yaw)
            sin_inv = math.sin(-delta_yaw)

            ros_x = base_ox + dx * cos_inv - dy * sin_inv
            ros_y = base_oy + dx * sin_inv + dy * cos_inv
            ros_yaw = gyaw - delta_yaw

            out_goal = PoseStamped()
            out_goal.header = msg.header
            out_goal.header.frame_id = 'map'
            out_goal.pose.position.x = ros_x
            out_goal.pose.position.y = ros_y
            out_goal.pose.position.z = msg.pose.position.z
            out_goal.pose.orientation.x = 0.0
            out_goal.pose.orientation.y = 0.0
            out_goal.pose.orientation.z = math.sin(ros_yaw / 2.0)
            out_goal.pose.orientation.w = math.cos(ros_yaw / 2.0)
            self.get_logger().info(
                f'Transformed goal: user_map({gx:.2f}, {gy:.2f}) -> nav2_map({ros_x:.2f}, {ros_y:.2f})'
            )
            self.goal_pub.publish(out_goal)
        else:
            self.goal_pub.publish(msg)

    def _get_ros_map_pose(self):
        try:
            tf = self.tf_buffer.lookup_transform('map', 'base_footprint', rclpy.time.Time())
            tx = tf.transform.translation.x
            ty = tf.transform.translation.y
            q = tf.transform.rotation
            tyaw = math.atan2(2.0 * (q.w * q.z + q.x * q.y), 1.0 - 2.0 * (q.y * q.y + q.z * q.z))
            return (tx, ty, tyaw)
        except Exception:
            return self.last_raw_odom

    def initial_pose_callback(self, msg: PoseWithCovarianceStamped):
        x = msg.pose.pose.position.x
        y = msg.pose.pose.position.y
        q = msg.pose.pose.orientation
        yaw = math.atan2(2.0 * (q.w * q.z + q.x * q.y), 1.0 - 2.0 * (q.y * q.y + q.z * q.z))

        if self.is_static_map_mode:
            # In AMCL localization mode, /amcl natively handles /initialpose and updates map->odom_combined TF
            self.initial_map_pose = None
            self.initial_odom_pose = None
            self.get_logger().info(
                f'AMCL 2D Pose Estimate received: x={x:.2f}, y={y:.2f}, θ={math.degrees(yaw):.1f}°'
            )
            return

        ros_ref = self._get_ros_map_pose()
        self.initial_map_pose = (x, y, yaw)
        self.initial_odom_pose = ros_ref
        self.get_logger().info(
            f'Initialized robot pose (SLAM offset): user_map(x={x:.2f}, y={y:.2f}, θ={math.degrees(yaw):.1f}°), '
            f'tf_ref(x={ros_ref[0]:.2f}, y={ros_ref[1]:.2f}, θ={math.degrees(ros_ref[2]):.1f}°)'
        )

    def odom_combined_callback(self, msg: Odometry):
        px = msg.pose.pose.position.x
        py = msg.pose.pose.position.y
        q = msg.pose.pose.orientation
        pyaw = math.atan2(2.0 * (q.w * q.z + q.x * q.y), 1.0 - 2.0 * (q.y * q.y + q.z * q.z))
        self.last_raw_odom = (px, py, pyaw)

    def publish_tf_odom_timer(self):
        px, py, pyaw = self._get_ros_map_pose()

        out_msg = Odometry()
        out_msg.header.stamp = self.get_clock().now().to_msg()
        out_msg.header.frame_id = 'map'
        out_msg.child_frame_id = 'base_footprint'

        if self.initial_map_pose is not None and self.initial_odom_pose is not None:
            init_x, init_y, init_yaw = self.initial_map_pose
            base_ox, base_oy, base_oyaw = self.initial_odom_pose

            delta_yaw = init_yaw - base_oyaw
            dx = px - base_ox
            dy = py - base_oy

            map_x = init_x + dx * math.cos(delta_yaw) - dy * math.sin(delta_yaw)
            map_y = init_y + dx * math.sin(delta_yaw) + dy * math.cos(delta_yaw)
            map_yaw = init_yaw + (pyaw - base_oyaw)
        else:
            map_x, map_y, map_yaw = px, py, pyaw

        out_msg.pose.pose.position.x = map_x
        out_msg.pose.pose.position.y = map_y
        out_msg.pose.pose.position.z = 0.0
        out_msg.pose.pose.orientation.x = 0.0
        out_msg.pose.pose.orientation.y = 0.0
        out_msg.pose.pose.orientation.z = math.sin(map_yaw / 2.0)
        out_msg.pose.pose.orientation.w = math.cos(map_yaw / 2.0)
        self.odom_filtered_pub.publish(out_msg)

    def reset_map_callback(self, msg: Bool):
        if not msg.data:
            return
        self.initial_map_pose = None
        self.initial_odom_pose = None
        self.slam_paused_state = False
        self.is_static_map_mode = False
        self.static_map_msg = None
        self.get_logger().warn('Map reset signal received from dashboard! Clearing SLAM Toolbox & Costmaps...')
        threading.Thread(target=self._execute_map_reset, daemon=True).start()

    def _execute_map_reset(self):
        try:
            # 0. Ensure AMCL is deactivated if previously in static map mode
            state = self._get_amcl_state()
            if state == 3:
                self._call_amcl_transition(Transition.TRANSITION_DEACTIVATE)

            # 1. Immediately publish a clean empty map on /map
            empty_map = OccupancyGrid()
            empty_map.header.stamp = self.get_clock().now().to_msg()
            empty_map.header.frame_id = 'map'
            empty_map.info.resolution = 0.05
            empty_map.info.width = 100
            empty_map.info.height = 100
            empty_map.info.origin.position.x = -2.5
            empty_map.info.origin.position.y = -2.5
            empty_map.info.origin.orientation.w = 1.0
            empty_map.data = [-1] * 10000
            self.map_pub.publish(empty_map)

            # 2. Reset SLAM Toolbox graph via official service if ready, or restart binary
            if self.clear_slam_cli and self.clear_slam_cli.service_is_ready():
                self.get_logger().info('Calling /slam_toolbox/clear_changes service...')
                self.clear_slam_cli.call_async(SlamClear.Request())
            else:
                self.get_logger().warn('SLAM clear service not ready; restarting async_slam_toolbox_node...')
                subprocess.run(['killall', '-9', 'async_slam_toolbox_node'], check=False)
                time.sleep(0.5)

            # 3. Clear Nav2 costmaps
            req = ClearEntireCostmap.Request()
            if self.clear_global_costmap_cli.service_is_ready():
                self.clear_global_costmap_cli.call_async(req)
            if self.clear_local_costmap_cli.service_is_ready():
                self.clear_local_costmap_cli.call_async(req)

            # 4. Check if SLAM Toolbox is running; if not, launch it directly
            check = subprocess.run(['pidof', 'async_slam_toolbox_node'], stdout=subprocess.PIPE)
            if not check.stdout.strip():
                self.get_logger().info('Launching clean SLAM Toolbox instance...')
                cmd = (
                    "bash -c 'source /home/wheeltec/ros2_ws/install/setup.bash && "
                    "ros2 run slam_toolbox async_slam_toolbox_node --ros-args -r __node:=slam_toolbox "
                    "--params-file /home/wheeltec/ros2_ws/install/mrayap_nav2/share/mrayap_nav2/config/slam_toolbox_params.yaml >/dev/null 2>&1 &'"
                )
                subprocess.Popen(cmd, shell=True)

            self.get_logger().info('Map reset sequence completed.')
        except Exception as e:
            self.get_logger().error(f'Error executing map reset: {e}')


def main(args=None):
    rclpy.init(args=args)
    node = PathRelay()
    try:
        rclpy.spin(node)
    except (KeyboardInterrupt, Exception):
        pass
    finally:
        node.destroy_node()
        if rclpy.ok():
            try:
                rclpy.shutdown()
            except Exception:
                pass


if __name__ == '__main__':
    main()
