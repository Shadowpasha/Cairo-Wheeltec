#!/usr/bin/env python3
import fcntl
import glob
import os
import struct
import time

# I2C definitions
I2C_SLAVE = 0x0703

# ADS1115 Registers
REG_CONVERSION = 0x00
REG_CONFIG = 0x01
REG_LO_THRESH = 0x02
REG_HI_THRESH = 0x03

# Config Register bits
# OS (bit 15): 1 = start single conversion
OS_SINGLE = 0x8000

# MUX (bits 14:12) Single-ended inputs vs GND
MUX_AIN0 = 0x4000  # AIN0 vs GND
MUX_AIN1 = 0x5000  # AIN1 vs GND
MUX_AIN2 = 0x6000  # AIN2 vs GND
MUX_AIN3 = 0x7000  # AIN3 vs GND

CHANNEL_MUX = [MUX_AIN0, MUX_AIN1, MUX_AIN2, MUX_AIN3]

# Programmable Gain Amplifier (bits 11:9)
# (PGA_BITS, FULL_SCALE_VOLTAGE)
PGA_RANGES = {
    6.144: (0x0000, 6.144),
    4.096: (0x0200, 4.096),
    2.048: (0x0400, 2.048),
    1.024: (0x0600, 1.024),
    0.512: (0x0800, 0.512),
    0.256: (0x0A00, 0.256),
}

# Operating mode (bit 8): 1 = Single-shot, 0 = Continuous
MODE_SINGLE_SHOT = 0x0100

# Data rate (bits 7:5): 100 = 128 SPS (default)
DR_128_SPS = 0x0080
DR_250_SPS = 0x00A0
DR_860_SPS = 0x00E0

# Comparator disable (bits 1:0): 11 = disabled
COMP_DISABLE = 0x0003


class ADS1115Driver:
    """Driver for Texas Instruments ADS1115 16-bit ADC over Linux I2C.

    Specialized for NVIDIA Jetson platforms where header I2C1 (Pins 3/5)
    maps to Linux bus /dev/i2c-7 (c250000.i2c) or /dev/i2c-1.
    """

    def __init__(self, bus=7, address=0x48, pga=6.144, auto_detect=True):
        self.requested_bus = bus
        self.address = address
        self.auto_detect = auto_detect
        self.pga_voltage = pga
        self.pga_bits, self.fsr = self._resolve_pga(pga)

        self.active_bus = None
        self.fd = None

        self._connect()

    def _resolve_pga(self, pga_val):
        best_key = min(PGA_RANGES.keys(), key=lambda k: abs(k - pga_val))
        return PGA_RANGES[best_key]

    def _probe_address(self, bus_num, addr):
        dev = f'/dev/i2c-{bus_num}'
        if not os.path.exists(dev):
            return False
        fd = None
        try:
            fd = os.open(dev, os.O_RDWR)
            fcntl.ioctl(fd, I2C_SLAVE, addr)
            os.write(fd, bytes([REG_CONFIG]))
            data = os.read(fd, 2)
            return len(data) == 2
        except Exception:
            return False
        finally:
            if fd is not None:
                try:
                    os.close(fd)
                except Exception:
                    pass

    def _find_active_bus(self):
        # Priority order:
        # 1. User specified bus
        # 2. Bus 7 (Jetson Orin Nano 40-pin header I2C1)
        # 3. Bus 1
        # 4. Any other /dev/i2c-*
        candidates = []
        if isinstance(self.requested_bus, int):
            candidates.append(self.requested_bus)
        elif str(self.requested_bus).isdigit():
            candidates.append(int(self.requested_bus))

        for preferred in [7, 1]:
            if preferred not in candidates:
                candidates.append(preferred)

        all_devs = sorted(glob.glob('/dev/i2c-*'))
        for d in all_devs:
            try:
                b_num = int(d.split('-')[-1])
                if b_num not in candidates:
                    candidates.append(b_num)
            except ValueError:
                pass

        for b in candidates:
            if self._probe_address(b, self.address):
                return b
        return None

    def _connect(self):
        if self.fd is not None:
            try:
                os.close(self.fd)
            except Exception:
                pass
            self.fd = None

        target_bus = None
        if not self.auto_detect and isinstance(self.requested_bus, int):
            target_bus = self.requested_bus
        else:
            target_bus = self._find_active_bus()

        if target_bus is None:
            raise IOError(
                f"ADS1115 sensor not detected at address 0x{self.address:02x}. "
                f"Checked candidate I2C buses (including bus 7 and bus 1)."
            )

        dev_path = f'/dev/i2c-{target_bus}'
        self.fd = os.open(dev_path, os.O_RDWR)
        fcntl.ioctl(self.fd, I2C_SLAVE, self.address)
        self.active_bus = target_bus

    def close(self):
        if self.fd is not None:
            try:
                os.close(self.fd)
            except Exception:
                pass
            self.fd = None

    def read_channel_raw(self, channel):
        """Read 16-bit raw signed ADC conversion for channel (0-3)."""
        if not (0 <= channel <= 3):
            raise ValueError(f"Channel must be 0, 1, 2, or 3, got {channel}")

        if self.fd is None:
            self._connect()

        mux = CHANNEL_MUX[channel]
        # Construct config: OS=1 (start conversion), MUX, PGA, Single-shot, 128 SPS, disable comparator
        config = OS_SINGLE | mux | self.pga_bits | MODE_SINGLE_SHOT | DR_128_SPS | COMP_DISABLE

        try:
            # Write config register to trigger conversion
            cfg_packet = struct.pack('>BH', REG_CONFIG, config)
            os.write(self.fd, cfg_packet)

            # Wait / Poll until bit 15 (OS) becomes 1, indicating conversion is complete
            # At 128 SPS, each conversion takes ~7.8ms
            time.sleep(0.008)
            for _ in range(20):
                os.write(self.fd, bytes([REG_CONFIG]))
                status = struct.unpack('>H', os.read(self.fd, 2))[0]
                if status & OS_SINGLE:
                    break
                time.sleep(0.002)

            # Read conversion register
            os.write(self.fd, bytes([REG_CONVERSION]))
            raw_bytes = os.read(self.fd, 2)
            raw_val = struct.unpack('>h', raw_bytes)[0]
            return raw_val

        except Exception as e:
            # Attempt reconnect on error
            try:
                self._connect()
            except Exception:
                pass
            raise e

    def read_channel_voltage(self, channel):
        """Read voltage in Volts for channel (0-3)."""
        raw = self.read_channel_raw(channel)
        # ADS1115 full scale is 32767 for positive full scale voltage
        voltage = (raw / 32768.0) * self.fsr
        return max(0.0, voltage)

    def read_all_channels(self):
        """Returns dict of raw and voltage for all 4 channels."""
        raws = []
        volts = []
        for ch in range(4):
            raw = self.read_channel_raw(ch)
            v = max(0.0, (raw / 32768.0) * self.fsr)
            raws.append(raw)
            volts.append(round(v, 4))
        return {'raw': raws, 'voltage': volts}


if __name__ == '__main__':
    print("Testing ADS1115Driver...")
    driver = ADS1115Driver(bus=7, address=0x48, pga=6.144)
    print(f"Connected to ADS1115 on I2C bus {driver.active_bus} at address 0x{driver.address:02x}")
    for _ in range(3):
        res = driver.read_all_channels()
        print("Raw counts:", res['raw'])
        print("Voltages (V):", res['voltage'])
        time.sleep(0.5)
    driver.close()
