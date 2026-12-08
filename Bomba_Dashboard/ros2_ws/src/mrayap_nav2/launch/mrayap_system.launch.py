

import os
from ament_index_python.packages import get_package_share_directory
from launch import LaunchDescription
from launch.actions import DeclareLaunchArgument, IncludeLaunchDescription
from launch.conditions import IfCondition, UnlessCondition
from launch.launch_description_sources import PythonLaunchDescriptionSource
from launch.substitutions import LaunchConfiguration
from launch_ros.actions import Node


def generate_launch_description():
    pkg_mrayap_nav2 = get_package_share_directory('mrayap_nav2')
    pkg_nav2_bringup = get_package_share_directory('nav2_bringup')
    pkg_slam_toolbox = get_package_share_directory('slam_toolbox')
    pkg_wheeltec = get_package_share_directory('turn_on_wheeltec_robot')

    # Config file paths
    nav2_params_file = os.path.join(pkg_mrayap_nav2, 'config', 'nav2_params.yaml')
    slam_params_file = os.path.join(pkg_mrayap_nav2, 'config', 'slam_toolbox_params.yaml')
    ekf_params_file = os.path.join(pkg_mrayap_nav2, 'config', 'ekf.yaml')

    # Launch configurations
    use_sim_time = LaunchConfiguration('use_sim_time', default='false')
    use_real_sensors = LaunchConfiguration('use_real_sensors', default='true')
    launch_wheeltec_sensors = LaunchConfiguration('launch_wheeltec_sensors', default='true')
    launch_ekf = LaunchConfiguration('launch_ekf', default='false')

    # 1. Wheeltec Robot Sensors & Chassis Bringup (Chassis serial, IMU, EKF, LSN10P Lidar, Astra Camera)
    # Automatically enabled by default (launch_wheeltec_sensors:=true).
    wheeltec_sensors_launch = IncludeLaunchDescription(
        PythonLaunchDescriptionSource(
            os.path.join(pkg_wheeltec, 'launch', 'wheeltec_sensors.launch.py')
        ),
        condition=IfCondition(launch_wheeltec_sensors)
    )

    # 2. Rosbridge WebSocket Server on port 9090 for Mrayap Dashboard
    rosbridge_node = Node(
        package='rosbridge_server',
        executable='rosbridge_websocket',
        name='rosbridge_websocket',
        output='screen',
        parameters=[{
            'port': 9090,
            'address': '0.0.0.0'
        }]
    )

    # 3. Standalone EKF - only used if launch_ekf:=true (when Wheeltec chassis is not launched)
    standalone_ekf_node = Node(
        package='robot_localization',
        executable='ekf_node',
        name='ekf_filter_node',
        output='screen',
        parameters=[ekf_params_file, {'use_sim_time': use_sim_time}],
        remappings=[
            ('odometry/filtered', '/odom_filtered')
        ],
        condition=IfCondition(launch_ekf)
    )

    # 4. TF Compatibility Alias: links Wheeltec Lidar frame 'laser' to 'laser_frame'
    tf_laser_alias = Node(
        package='tf2_ros',
        executable='static_transform_publisher',
        name='wheeltec_laser_alias_broadcaster',
        arguments=['0', '0', '0', '0', '0', '0', 'laser', 'laser_frame']
    )

    # 5. SLAM Toolbox (Managed dynamically by path_relay: active in 'collect_new', stopped in 'use_existing')
    slam_node = Node(
        package='slam_toolbox',
        executable='async_slam_toolbox_node',
        name='slam_toolbox',
        output='screen',
        parameters=[
            slam_params_file,
            {'use_sim_time': use_sim_time}
        ],
        respawn=False
    )

    # 5b. AMCL Monte Carlo Localization (Managed dynamically by path_relay: active in 'use_existing' mode)
    amcl_node = Node(
        package='nav2_amcl',
        executable='amcl',
        name='amcl',
        output='screen',
        parameters=[
            nav2_params_file,
            {'use_sim_time': use_sim_time}
        ],
        respawn=True,
        respawn_delay=2.0
    )

    # 6. Nav2 Navigation Stack (Configured for Wheeltec kinematics and base_footprint)
    nav2_launch = IncludeLaunchDescription(
        PythonLaunchDescriptionSource(
            os.path.join(pkg_nav2_bringup, 'launch', 'navigation_launch.py')
        ),
        launch_arguments={
            'use_sim_time': use_sim_time,
            'params_file': nav2_params_file,
            'autostart': 'true'
        }.items()
    )

    # 7. Hardware ADS1115 Gas Sensor Node (MQ-135 on A0, MQ-4 on A1, MQ-9 on A2)
    ads1115_gas_node = Node(
        package='ads1115_gas_sensor',
        executable='ads1115_gas_publisher',
        name='ads1115_gas_publisher',
        output='screen',
        condition=IfCondition(use_real_sensors)
    )

    # Simulated Telemetry Publisher (fallback when use_real_sensors:=false)
    sim_telemetry_node = Node(
        package='mrayap_nav2',
        executable='telemetry_publisher',
        name='mrayap_telemetry_publisher',
        output='screen',
        condition=UnlessCondition(use_real_sensors)
    )

    # 8. Path, Goal, and Odometry Relay for Dashboard
    path_relay_node = Node(
        package='mrayap_nav2',
        executable='path_relay',
        name='mrayap_path_relay',
        output='screen',
        respawn=True,
        respawn_delay=2.0
    )

    # 9. MJPEG Video Streamer for Dashboard Camera View (Port 8080, compressed & optimized)
    video_streamer_node = Node(
        package='mrayap_nav2',
        executable='video_streamer',
        name='mrayap_video_streamer',
        output='screen',
        respawn=True,
        respawn_delay=2.0,
        parameters=[{
            'camera_topic': '/camera/color/image_raw',
            'alt_topic': '/front_camera/image_raw',
            'port': 8080,
            'quality': 50,
            'max_width': 480
        }]
    )

    return LaunchDescription([
        DeclareLaunchArgument('use_sim_time', default_value='false', description='Use simulation clock'),
        DeclareLaunchArgument('use_real_sensors', default_value='true', description='Read real ADS1115 sensor on I2C'),
        DeclareLaunchArgument('launch_wheeltec_sensors', default_value='true', description='Launch Wheeltec chassis, lidar, and camera sensors automatically'),
        DeclareLaunchArgument('launch_ekf', default_value='false', description='Launch standalone EKF (turn_on_wheeltec_robot already includes EKF)'),
        wheeltec_sensors_launch,
        rosbridge_node,
        standalone_ekf_node,
        tf_laser_alias,
        slam_node,
        amcl_node,
        nav2_launch,
        ads1115_gas_node,
        sim_telemetry_node,
        path_relay_node,
        video_streamer_node
    ])
