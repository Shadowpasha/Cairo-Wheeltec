# ADS1115 Gas Sensor ROS 2 Package

ROS 2 Humble package designed for NVIDIA Jetson Orin Nano Super to read 16-bit analog data from a Texas Instruments ADS1115 ADC over I2C and publish calibrated gas telemetry for the **Mrayap Dashboard**.

---

## Hardware Wiring (Jetson Orin Nano 40-Pin Header)

The ADS1115 is connected to the Jetson Orin Nano 40-pin expansion header (labeled **I2C1**):

| Jetson Pin | Jetson Header Label | ADS1115 Pin | Description |
| :--- | :--- | :--- | :--- |
| **Pin 1 / Pin 2** | 3.3V / 5.0V | `VDD` | Power Supply |
| **Pin 6 / 9 / 14**| GND | `GND` | Ground |
| **Pin 3** | `I2C1_SDA` | `SDA` | I2C Data line (maps to Linux `/dev/i2c-7`) |
| **Pin 5** | `I2C1_SCL` | `SCL` | I2C Clock line (maps to Linux `/dev/i2c-7`) |
| **Pin 6 / 9** | GND | `ADDR` | Sets I2C address to `0x48` |
| Analog In | Gas Sensor Analog Out | `AIN0` | Methane Sensor (CH₄) |
| Analog In | Gas Sensor Analog Out | `AIN1` | Flammable Gas Sensor (LPG/Propane/H₂) |
| Analog In | Gas Sensor Analog Out | `AIN2` | Air Quality Sensor (Multi-atmosphere) |
| Analog In | Gas Sensor Analog Out | `AIN3` | Auxiliary Sensor |

> [!NOTE]
> On the NVIDIA Jetson Orin Nano / NX architecture, the physical 40-pin header pins 3 & 5 labeled **I2C1** correspond to Linux device `/dev/i2c-7` (`c250000.i2c`). This package defaults to bus `7` and includes automatic probing for seamless operation.

---

## Published Topics

| Topic | Type | Unit | Description |
| :--- | :--- | :--- | :--- |
| `/sensor/methane` | `std_msgs/msg/Float32` | PPM | Real-time CH₄ concentration (consumed by Dashboard SensorGrid) |
| `/sensor/flammable` | `std_msgs/msg/Float32` | % LEL | Real-time flammable gas concentration |
| `/sensor/air_quality` | `std_msgs/msg/Float32` | AQI | Real-time Air Quality Index |
| `/sensor/ads1115/voltages` | `std_msgs/msg/Float32MultiArray` | V | Raw filtered voltages on [AIN0, AIN1, AIN2, AIN3] |
| `/sensor/ads1115/raw` | `std_msgs/msg/Int32MultiArray` | Counts | 16-bit raw ADC counts on [AIN0, AIN1, AIN2, AIN3] |

---

## Building

From the workspace root (`/home/wheeltec/ros2_ws`):

```bash
source /opt/ros/humble/setup.bash
colcon build --packages-select ads1115_gas_sensor --symlink-install
source install/setup.bash
```

---

## Running

Launch the standalone gas publisher:

```bash
ros2 launch ads1115_gas_sensor ads1115_gas_sensor.launch.py
```

Or run the node directly:

```bash
ros2 run ads1115_gas_sensor ads1115_gas_publisher
```

---

## Calibration and Parameters

Parameters can be adjusted in `config/ads1115_params.yaml`:

- `i2c_bus`: Linux I2C bus number (default: `7` for Orin Nano header I2C1, with fallback auto-probe).
- `i2c_address`: `0x48`.
- `pga_voltage`: `6.144` V (safe for 5V analog sensors).
- `channel_methane`: ADC channel index (0..3).
- `channel_flammable`: ADC channel index (0..3).
- `channel_air_quality`: ADC channel index (0..3).
- Clean-air baselines and sensitivities for PPM, % LEL, and AQI.
