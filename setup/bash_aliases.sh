# Handy aliases for ROS 2 and Hardware USB management on Jetson Orin Nano

# Stop all running ROS 2 nodes, launch files, and background daemons
alias killros='killall -9 ros2 ros2-daemon wheeltec_robot_node astra_camera_node async_slam_toolbox_node rosbridge_websocket 2>/dev/null; pkill -9 -f "ros2 launch"; pkill -9 -f "mrayap"; pkill -9 -f "turn_on_wheeltec"; ros2 daemon stop 2>/dev/null; echo "All ROS 2 processes stopped."'

# Free any busy serial and USB devices (microcontroller, lidar, camera)
alias freeusb='fuser -k /dev/ttyACM* /dev/ttyUSB* /dev/wheeltec_* 2>/dev/null; echo "USB and serial ports freed."'

# Inspect active USB/serial devices and check which processes are holding them
alias checkusb='echo "=== Device Nodes ==="; ls -la /dev/wheeltec* /dev/ttyACM* 2>/dev/null; echo "=== Processes Using Serial/USB ==="; lsof /dev/ttyACM* /dev/ttyUSB* 2>/dev/null || echo "No processes holding serial ports."'

# Clean shutdown and reset of all ROS and USB hardware
alias stopall='killros; freeusb; echo "System hardware & ROS reset complete."'
