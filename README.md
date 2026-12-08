# Wheeltec Robot ROS 2 Workspace (`ros2_ws/src`)

Unified repository containing the full ROS 2 Humble workspace, hardware configuration, shell aliases, udev rules, web dashboard (`Bomba_Dashboard`), and diffusion navigation stack (`diffusion_mobile_robot`) for the Wheeltec mobile robot running on NVIDIA Jetson Orin Nano.

---

## 1. Platform & Hardware Configuration

| Component | Configuration |
| :--- | :--- |
| **Compute** | NVIDIA Jetson Orin Nano (`aarch64`, L4T `R36.4.7`, CUDA `12.6`) |
| **OS** | Ubuntu 22.04.5 LTS (Jammy Jellyfish) |
| **ROS 2 Distro** | ROS 2 Humble (`ROS_DOMAIN_ID=60`) |
| **Robot Chassis** | Wheeltec `flagship_4wd_bs_robot` (`base_footprint` → `base_link` z = `0.14917 m`) |
| **LiDAR** | Leishen `Lsn10p` (`wheeltec_lidar.launch.py` → `lslidar_driver/lsn10p_launch.py`) |
| **RGB-D Camera** | Orbbec `Astra_S` (`wheeltec_camera.launch.py` → `astra_camera/astra.launch.xml`) |
| **Gas Sensor** | ADS1115 I2C ADC (`ads1115_gas_sensor` in `Bomba_Dashboard/ros2_ws`) |

---

## 2. Workspace & Package Inventory

All packages are vendored directly into this repository so the entire robot stack can be cloned and built from a single source:

### Core Wheeltec ROS 2 Packages
- `turn_on_wheeltec_robot/` — Chassis serial driver (`base_serial.launch.py`), EKF (`wheeltec_ekf.launch.py`), Madgwick IMU filter, URDF/TF bringup, and top-level sensor launches (`wheeltec_sensors.launch.py`, `wheeltec_lidar.launch.py`, `wheeltec_camera.launch.py`).
- `wheeltec_robot_urdf/` — URDF/xacro models and STL meshes for Wheeltec robot platforms.
- `wheeltec_lidar_ros2/` — LiDAR drivers (`lslidar_driver`, `ldlidar_sl_ros2`, `ldlidar_stl_ros2`, `ldlidar`, `rplidar_ros`).
- `wheeltec_imu/` — IMU driver packages.
- `wheeltec_joy/` — Joystick teleoperation.
- `wheeltec_robot_keyboard/` — Keyboard teleoperation (`wheeltec_keyboard`).
- `wheeltec_robot_kcf/` — KCF visual object tracking.
- `wheeltec_robot_msg/` — Custom Wheeltec ROS 2 message definitions.
- `wheeltec_rviz2/` — Preconfigured RViz2 profiles.
- `wheeltec_bodyreader/` — Orbbec body tracking packages (`bodyreader`, `bodyreader_msg`).
- `ros2_astra_camera/` — Orbbec Astra camera ROS 2 driver (vendored from `https://github.com/orbbec/ros2_astra_camera.git` with local launch edits).
- `depend/` — Shared dependencies including `serial_ros2` (vendored from `https://github.com/jinmenglei/serial_ros2` with local edits).
- `ROS2-V5.0(humble)常用指令.txt` — Wheeltec ROS 2 Humble quick-reference command sheet.

### Custom Application & AI Stacks (Git Submodules)
- `Bomba_Dashboard/` — Git submodule (`https://github.com/Shadowpasha/Bomba_Dashboard.git`), Next.js (`mrayap_dashboard`) web control & telemetry dashboard plus its nested `Bomba_Dashboard/ros2_ws/src/`:
  - `mrayap_nav2/` — Integrated bringup (`mrayap_system.launch.py`) launching Wheeltec sensors, `rosbridge_websocket` (port `9090`), `slam_toolbox` / `amcl`, and `nav2_bringup`.
  - `ads1115_gas_sensor/` — ROS 2 publisher node (`ads1115_gas_publisher`) for the ADS1115 I2C gas sensor.
- `diffusion_mobile_robot/` — Git submodule (`https://github.com/Shadowpasha/diffusion_mobile_robot.git`), goal-conditioned diffusion trajectory planner (`MobileRobotNav-v0`, DDIM + ONNX) and `ros2/diffuser_nav` deployment package.

### Setup & System Files
- `setup/bash_aliases.sh` — Copy of `~/.bash_aliases` for ROS 2 and USB serial management.
- `setup/udev_rules/` — Copy of `/etc/udev/rules.d/` rules for Wheeltec serial devices (`wheeltec_controller`, `wheeltec_lidar`, `wheeltec_IMU`, `wheeltec_mic`, `wheeltec_gnss`, etc.) and Orbbec Astra cameras.

---

## 3. Fresh Setup Process

### 3.0 Clone with Submodules
```bash
git clone --recurse-submodules https://github.com/Shadowpasha/Cairo-Wheeltec.git ~/ros2_ws/src
```

### 3.1 Shell Environment (`~/.bashrc`)
Ensure the following environment setup is present in `~/.bashrc`:

```bash
# CUDA 12.6 (Jetson Orin Nano)
export PATH=/usr/local/cuda-12.6/bin:$PATH
export LD_LIBRARY_PATH=/usr/local/cuda-12.6/lib64:$LD_LIBRARY_PATH

# ROS 2 Humble & Workspace
source /opt/ros/humble/setup.bash
export ROS_DOMAIN_ID=60
if [ -f /home/wheeltec/ros2_ws/install/setup.bash ]; then
    source /home/wheeltec/ros2_ws/install/setup.bash
fi
```

### 3.2 Shell Aliases (`~/.bash_aliases`)
Install the robot management aliases from `setup/bash_aliases.sh`:

```bash
cp ~/ros2_ws/src/setup/bash_aliases.sh ~/.bash_aliases
source ~/.bash_aliases
```

Included aliases:
| Alias | Description |
| :--- | :--- |
| `killros` | Force-stops all ROS 2 nodes, `ros2-daemon`, `wheeltec_robot_node`, `astra_camera_node`, `async_slam_toolbox_node`, `rosbridge_websocket`, `mrayap`, and `turn_on_wheeltec` launch processes. |
| `freeusb` | Kills any process holding `/dev/ttyACM*`, `/dev/ttyUSB*`, or `/dev/wheeltec_*` serial/USB ports. |
| `checkusb` | Lists `/dev/wheeltec*` and `/dev/ttyACM*` device nodes and shows any processes holding serial/USB ports via `lsof`. |
| `stopall` | Runs `killros` followed by `freeusb` for a full hardware & ROS reset. |

### 3.3 Hardware Udev Rules
Install the udev rules so serial devices bind consistently to `/dev/wheeltec_controller`, `/dev/wheeltec_lidar`, `/dev/wheeltec_IMU`, and Orbbec cameras:

```bash
sudo cp ~/ros2_ws/src/setup/udev_rules/*.rules /etc/udev/rules.d/
sudo udevadm control --reload-rules
sudo udevadm trigger
```

Verify your user is in the `dialout` and `video` groups:
```bash
sudo usermod -aG dialout,video $USER
```

### 3.4 Build the Main ROS 2 Workspace
```bash
cd ~/ros2_ws
source /opt/ros/humble/setup.bash
colcon build --symlink-install
source install/setup.bash
```

### 3.5 Build `Bomba_Dashboard` & Nested `ros2_ws`
Build the nested ROS 2 packages (`mrayap_nav2` and `ads1115_gas_sensor`):
```bash
cd ~/ros2_ws/src/Bomba_Dashboard/ros2_ws
source /opt/ros/humble/setup.bash
source ~/ros2_ws/install/setup.bash
colcon build --symlink-install
source install/setup.bash
```

Install and build the Next.js web dashboard:
```bash
cd ~/ros2_ws/src/Bomba_Dashboard
npm install
npm run build
```

---

## 4. Running the Robot

### 4.1 Basic Hardware Bringup
- **Chassis only** (serial, EKF, IMU, URDF):
  ```bash
  ros2 launch turn_on_wheeltec_robot turn_on_wheeltec_robot.launch.py
  ```
- **LiDAR only** (`Lsn10p`):
  ```bash
  ros2 launch turn_on_wheeltec_robot wheeltec_lidar.launch.py
  ```
- **Camera only** (`Astra_S`):
  ```bash
  ros2 launch turn_on_wheeltec_robot wheeltec_camera.launch.py
  ```
- **Chassis + LiDAR + Camera together**:
  ```bash
  ros2 launch turn_on_wheeltec_robot wheeltec_sensors.launch.py
  ```
- **Keyboard Teleop**:
  ```bash
  ros2 run wheeltec_robot_keyboard wheeltec_keyboard
  ```

### 4.2 Bomba / Mrayap Full System & Web Dashboard
1. **Launch the ROS 2 navigation + rosbridge stack** (includes `wheeltec_sensors.launch.py`, `rosbridge_websocket` on port `9090`, `slam_toolbox` / `amcl`, and `nav2_bringup`):
   ```bash
   source ~/ros2_ws/src/Bomba_Dashboard/ros2_ws/install/setup.bash
   ros2 launch mrayap_nav2 mrayap_system.launch.py
   ```
2. **Launch the ADS1115 Gas Sensor node** (in a separate terminal):
   ```bash
   source ~/ros2_ws/src/Bomba_Dashboard/ros2_ws/install/setup.bash
   ros2 launch ads1115_gas_sensor ads1115_gas_sensor.launch.py
   ```
3. **Start the Web Dashboard** (in a separate terminal):
   ```bash
   cd ~/ros2_ws/src/Bomba_Dashboard
   npm run dev   # or: npm run start
   ```
   Open `http://localhost:3000` (or `http://<jetson-ip>:3000`) in a browser.

### 4.3 Diffusion Mobile Robot Navigation
See `diffusion_mobile_robot/README.md` for MuJoCo training, ONNX export, and `diffuser_nav` ROS 2 deployment:
```bash
ros2 launch diffuser_nav mapping.launch.py use_sim_time:=false
ros2 launch diffuser_nav diffuser_nav.launch.py mode:=infer repo_root:=/home/wheeltec/ros2_ws/src/diffusion_mobile_robot backend:=onnx ddim_steps:=10
```

---

## 5. Troubleshooting

- **Serial port busy / robot won't connect after crash**:
  ```bash
  checkusb   # inspect /dev/wheeltec* and holding processes
  stopall    # kill all ROS 2 nodes and free serial/USB ports
  ```
- **Multiple machines on network**:
  Ensure `ROS_DOMAIN_ID=60` is set on both the Jetson and any remote workstation running RViz2.
