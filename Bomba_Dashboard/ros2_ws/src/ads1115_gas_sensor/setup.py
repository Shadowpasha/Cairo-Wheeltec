import os
from glob import glob
from setuptools import setup

package_name = 'ads1115_gas_sensor'

setup(
    name=package_name,
    version='1.0.0',
    packages=[package_name],
    data_files=[
        ('share/ament_index/resource_index/packages',
            ['resource/' + package_name]),
        ('share/' + package_name, ['package.xml']),
        (os.path.join('share', package_name, 'launch'), glob('launch/*.launch.py')),
        (os.path.join('share', package_name, 'config'), glob('config/*.yaml')),
    ],
    install_requires=['setuptools'],
    zip_safe=True,
    maintainer='wheeltec',
    maintainer_email='wheeltec@todo.todo',
    description='ROS 2 Humble package to read ADS1115 16-bit ADC over I2C and publish gas sensor data',
    license='Apache-2.0',
    tests_require=['pytest'],
    entry_points={
        'console_scripts': [
            'ads1115_gas_publisher = ads1115_gas_sensor.ads1115_gas_publisher:main',
        ],
    },
)
