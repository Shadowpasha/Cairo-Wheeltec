#!/usr/bin/env python3
import rclpy
from rclpy.executors import ExternalShutdownException
from rclpy.node import Node
from std_msgs.msg import Float32, Float32MultiArray, Int32MultiArray

from ads1115_gas_sensor.ads1115_driver import ADS1115Driver


class ADS1115GasPublisher(Node):
    """ROS 2 Node that reads an ADS1115 ADC over I2C and publishes gas metrics

    and raw voltages for the Mrayap Dashboard.

    Hardware Configuration:
      - A0: MQ-135 (Air Quality Sensor -> /sensor/air_quality, AQI)
      - A1: MQ-4   (Methane Sensor     -> /sensor/methane, PPM)
      - A2: MQ-9   (Flammable/CO Sensor-> /sensor/flammable, % LEL)
      - A3: Aux
    """

    def __init__(self):
        super().__init__('ads1115_gas_publisher')

        # Declare parameters
        self.declare_parameter('i2c_bus', 7)
        self.declare_parameter('i2c_address', 0x48)
        self.declare_parameter('auto_detect_bus', True)
        self.declare_parameter('publish_rate_hz', 5.0)
        self.declare_parameter('pga_voltage', 6.144)

        # Channel mapping (0 to 3)
        # Default: A0=MQ-135, A1=MQ-4, A2=MQ-9, A3=Aux
        self.declare_parameter('channel_air_quality', 0)
        self.declare_parameter('channel_methane', 1)
        self.declare_parameter('channel_flammable', 2)
        self.declare_parameter('channel_aux', 3)

        # EMA Filter coefficient (0.0 to 1.0, lower = smoother)
        self.declare_parameter('filter_alpha', 0.25)

        # A0: MQ-135 Air Quality (AQI) calibration
        self.declare_parameter('air_quality_clean_air_voltage', 0.485)
        self.declare_parameter('air_quality_baseline_aqi', 32.0)
        self.declare_parameter('air_quality_sensitivity', 150.0)
        self.declare_parameter('air_quality_min_aqi', 0.0)
        self.declare_parameter('air_quality_max_aqi', 500.0)

        # A1: MQ-4 Methane (CH4) PPM calibration
        self.declare_parameter('methane_clean_air_voltage', 0.460)
        self.declare_parameter('methane_baseline_ppm', 42.0)
        self.declare_parameter('methane_sensitivity', 800.0)
        self.declare_parameter('methane_min_ppm', 0.0)
        self.declare_parameter('methane_max_ppm', 5000.0)

        # A2: MQ-9 Flammable Gas (% LEL / CO) calibration
        self.declare_parameter('flammable_clean_air_voltage', 1.928)
        self.declare_parameter('flammable_baseline_lel', 2.3)
        self.declare_parameter('flammable_sensitivity', 15.0)
        self.declare_parameter('flammable_min_lel', 0.0)
        self.declare_parameter('flammable_max_lel', 100.0)

        # Retrieve parameter values
        self.i2c_bus = self.get_parameter('i2c_bus').value
        self.i2c_address = self.get_parameter('i2c_address').value
        self.auto_detect = self.get_parameter('auto_detect_bus').value
        self.publish_rate = float(self.get_parameter('publish_rate_hz').value)
        self.pga_voltage = float(self.get_parameter('pga_voltage').value)

        self.ch_air_quality = int(self.get_parameter('channel_air_quality').value)
        self.ch_methane = int(self.get_parameter('channel_methane').value)
        self.ch_flammable = int(self.get_parameter('channel_flammable').value)
        self.ch_aux = int(self.get_parameter('channel_aux').value)

        self.filter_alpha = float(self.get_parameter('filter_alpha').value)

        # Initialize filtered voltage state
        self.filtered_voltages = [None, None, None, None]

        # Initialize Publishers
        # 1. Dashboard standard topics (consumed by Mrayap Dashboard SensorGrid.tsx)
        self.air_quality_pub = self.create_publisher(Float32, '/sensor/air_quality', 10)
        self.methane_pub = self.create_publisher(Float32, '/sensor/methane', 10)
        self.flammable_pub = self.create_publisher(Float32, '/sensor/flammable', 10)

        # 2. Individual sensor voltage topics for monitoring & calibration
        self.mq135_volt_pub = self.create_publisher(Float32, '/sensor/mq135/voltage', 10)
        self.mq4_volt_pub = self.create_publisher(Float32, '/sensor/mq4/voltage', 10)
        self.mq9_volt_pub = self.create_publisher(Float32, '/sensor/mq9/voltage', 10)

        # 3. Raw / Diagnostic multi-channel topics
        self.voltages_pub = self.create_publisher(Float32MultiArray, '/sensor/ads1115/voltages', 10)
        self.raw_pub = self.create_publisher(Int32MultiArray, '/sensor/ads1115/raw', 10)

        # Connect to ADS1115
        self.driver = None
        self._init_driver()

        # Create sampling and publishing timer
        timer_period = 1.0 / max(0.1, self.publish_rate)
        self.timer = self.create_timer(timer_period, self.timer_callback)

        self.log_counter = 0
        self.get_logger().info('ADS1115 Gas Publisher initialized. Mappings: A0=MQ-135, A1=MQ-4, A2=MQ-9.')

    def _init_driver(self):
        try:
            self.driver = ADS1115Driver(
                bus=self.i2c_bus,
                address=self.i2c_address,
                pga=self.pga_voltage,
                auto_detect=self.auto_detect
            )
            self.get_logger().info(
                f'Connected to ADS1115 on Linux I2C bus {self.driver.active_bus} '
                f'(address 0x{self.driver.address:02x}, PGA +/-{self.driver.fsr}V). '
                f'Note: On Jetson Orin Nano, 40-pin header I2C1 (Pins 3/5) corresponds to Linux bus /dev/i2c-7.'
            )
        except Exception as e:
            self.get_logger().error(f'Failed to initialize ADS1115: {e}')
            self.driver = None

    def timer_callback(self):
        if self.driver is None:
            self.log_counter += 1
            if self.log_counter % 20 == 0:
                self.get_logger().warn('Retrying connection to ADS1115...')
                self._init_driver()
            return

        try:
            # Read all 4 channels
            res = self.driver.read_all_channels()
            raws = res['raw']
            volts = res['voltage']

            # Apply Exponential Moving Average (EMA) filter
            for i in range(4):
                if self.filtered_voltages[i] is None:
                    self.filtered_voltages[i] = volts[i]
                else:
                    self.filtered_voltages[i] = (
                        self.filter_alpha * volts[i] + (1.0 - self.filter_alpha) * self.filtered_voltages[i]
                    )

            # Extract calibrated channel voltages
            v_air = self.filtered_voltages[self.ch_air_quality]     # A0: MQ-135
            v_methane = self.filtered_voltages[self.ch_methane]     # A1: MQ-4
            v_flammable = self.filtered_voltages[self.ch_flammable] # A2: MQ-9

            # Calculate Gas values
            air_val = self._calc_air_quality(v_air)
            methane_val = self._calc_methane(v_methane)
            flammable_val = self._calc_flammable(v_flammable)

            # Publish Dashboard topics
            msg_a = Float32()
            msg_a.data = float(round(air_val, 1))
            self.air_quality_pub.publish(msg_a)

            msg_m = Float32()
            msg_m.data = float(round(methane_val, 1))
            self.methane_pub.publish(msg_m)

            msg_f = Float32()
            msg_f.data = float(round(flammable_val, 1))
            self.flammable_pub.publish(msg_f)

            # Publish individual sensor voltage topics
            v_mq135_msg = Float32()
            v_mq135_msg.data = float(round(v_air, 4))
            self.mq135_volt_pub.publish(v_mq135_msg)

            v_mq4_msg = Float32()
            v_mq4_msg.data = float(round(v_methane, 4))
            self.mq4_volt_pub.publish(v_mq4_msg)

            v_mq9_msg = Float32()
            v_mq9_msg.data = float(round(v_flammable, 4))
            self.mq9_volt_pub.publish(v_mq9_msg)

            # Publish Diagnostic multi-channel topics
            v_msg = Float32MultiArray()
            v_msg.data = [float(round(v, 4)) for v in self.filtered_voltages]
            self.voltages_pub.publish(v_msg)

            r_msg = Int32MultiArray()
            r_msg.data = [int(r) for r in raws]
            self.raw_pub.publish(r_msg)

            # Periodic log output (approx every 5 seconds)
            self.log_counter += 1
            if self.log_counter % int(max(1.0, self.publish_rate * 5)) == 0:
                self.get_logger().info(
                    f'Gas Telemetry -> '
                    f'MQ-135 (A0): {v_air:.3f}V -> AQI: {air_val:.1f} | '
                    f'MQ-4 (A1): {v_methane:.3f}V -> CH4: {methane_val:.1f} PPM | '
                    f'MQ-9 (A2): {v_flammable:.3f}V -> Flammable: {flammable_val:.1f}% LEL'
                )

        except Exception as e:
            self.get_logger().error(f'Error reading ADS1115: {e}')

    def _calc_air_quality(self, voltage):
        v_clean = self.get_parameter('air_quality_clean_air_voltage').value
        base = self.get_parameter('air_quality_baseline_aqi').value
        sens = self.get_parameter('air_quality_sensitivity').value
        min_val = self.get_parameter('air_quality_min_aqi').value
        max_val = self.get_parameter('air_quality_max_aqi').value

        delta = max(0.0, voltage - v_clean)
        val = base + (delta * sens)
        return float(min(max_val, max(min_val, val)))

    def _calc_methane(self, voltage):
        v_clean = self.get_parameter('methane_clean_air_voltage').value
        base = self.get_parameter('methane_baseline_ppm').value
        sens = self.get_parameter('methane_sensitivity').value
        min_val = self.get_parameter('methane_min_ppm').value
        max_val = self.get_parameter('methane_max_ppm').value

        delta = max(0.0, voltage - v_clean)
        val = base + (delta * sens)
        return float(min(max_val, max(min_val, val)))

    def _calc_flammable(self, voltage):
        v_clean = self.get_parameter('flammable_clean_air_voltage').value
        base = self.get_parameter('flammable_baseline_lel').value
        sens = self.get_parameter('flammable_sensitivity').value
        min_val = self.get_parameter('flammable_min_lel').value
        max_val = self.get_parameter('flammable_max_lel').value

        delta = max(0.0, voltage - v_clean)
        val = base + (delta * sens)
        return float(min(max_val, max(min_val, val)))

    def destroy_node(self):
        if self.driver:
            self.driver.close()
        super().destroy_node()


def main(args=None):
    rclpy.init(args=args)
    node = ADS1115GasPublisher()
    try:
        rclpy.spin(node)
    except (KeyboardInterrupt, ExternalShutdownException):
        pass
    finally:
        node.destroy_node()
        if rclpy.ok():
            rclpy.shutdown()


if __name__ == '__main__':
    main()
