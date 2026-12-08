import os
from ament_index_python.packages import get_package_share_directory
from launch import LaunchDescription
from launch.actions import DeclareLaunchArgument
from launch.substitutions import LaunchConfiguration
from launch_ros.actions import Node


def generate_launch_description():
    pkg_share = get_package_share_directory('ads1115_gas_sensor')
    default_params_file = os.path.join(pkg_share, 'config', 'ads1115_params.yaml')

    params_file_arg = DeclareLaunchArgument(
        'params_file',
        default_value=default_params_file,
        description='Path to ROS 2 parameters file for ADS1115 Gas Publisher'
    )

    ads1115_node = Node(
        package='ads1115_gas_sensor',
        executable='ads1115_gas_publisher',
        name='ads1115_gas_publisher',
        output='screen',
        parameters=[LaunchConfiguration('params_file')]
    )

    return LaunchDescription([
        params_file_arg,
        ads1115_node
    ])
