#!/usr/bin/env python3
"""
Lightweight High-Efficiency ROS2 MJPEG Video Streaming Node for Mrayap Dashboard.
Subscribes to camera image topics (e.g., /camera/color/image_raw), compresses frames
using optimized JPEG compression (default 480px, quality 50), and serves an HTTP MJPEG
stream with zero-latency frame dropping to ensure the dashboard always views real-time video.
"""

import sys
import time
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

import rclpy
from rclpy.node import Node
from rclpy.qos import qos_profile_sensor_data
from sensor_msgs.msg import Image, CompressedImage
import cv2
from cv_bridge import CvBridge, CvBridgeError
import numpy as np


class StreamingHandler(BaseHTTPRequestHandler):
    """HTTP Request Handler providing zero-latency MJPEG stream and snapshots."""

    server_node = None  # Reference to VideoStreamerNode set on server startup

    def log_message(self, format, *args):
        # Silence default HTTP access logging to keep terminal output clean
        return

    def do_HEAD(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Content-Type', 'text/plain')
        self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
        self.end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'X-Requested-With, Content-Type')
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path in ['/stream', '/video_feed', '/']:
            self.send_response(200)
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Age', '0')
            self.send_header('Cache-Control', 'no-cache, private, no-store, must-revalidate')
            self.send_header('Pragma', 'no-cache')
            self.send_header('Content-Type', 'multipart/x-mixed-replace; boundary=frame')
            self.end_headers()

            last_sent_seq = -1
            last_send_time = 0.0

            while self.server_node and self.server_node.is_running:
                # Wait for next NEW frame (or timeout to resend keepalive/standby frame)
                with self.server_node.frame_condition:
                    if self.server_node.frame_seq == last_sent_seq:
                        self.server_node.frame_condition.wait(timeout=0.5)
                    jpeg_bytes = self.server_node.latest_jpeg
                    current_seq = self.server_node.frame_seq

                now = time.time()
                # Resend every ~1.0s if no new frame arrived so browser paints multipart boundary immediately
                if jpeg_bytes is None or (current_seq == last_sent_seq and (now - last_send_time) < 1.0):
                    continue

                last_sent_seq = current_seq
                last_send_time = now

                try:
                    header = (
                        b'--frame\r\n'
                        b'Content-Type: image/jpeg\r\n'
                        b'Content-Length: ' + str(len(jpeg_bytes)).encode('ascii') + b'\r\n\r\n'
                    )
                    self.wfile.write(header)
                    self.wfile.write(jpeg_bytes)
                    self.wfile.write(b'\r\n')
                    self.wfile.flush()
                except (BrokenPipeError, ConnectionResetError):
                    break
                except Exception:
                    break

        elif path in ['/snapshot', '/frame.jpg']:
            jpeg_bytes = self.server_node.get_latest_jpeg()
            if jpeg_bytes is not None:
                self.send_response(200)
                self.send_header('Access-Control-Allow-Origin', '*')
                self.send_header('Content-Type', 'image/jpeg')
                self.send_header('Content-Length', str(len(jpeg_bytes)))
                self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
                self.end_headers()
                try:
                    self.wfile.write(jpeg_bytes)
                    self.wfile.flush()
                except Exception:
                    pass
            else:
                self.send_response(503)
                self.end_headers()

        elif path == '/health':
            self.send_response(200)
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Content-Type', 'text/plain')
            self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
            self.end_headers()
            self.wfile.write(b'OK')

        else:
            self.send_response(404)
            self.end_headers()


class VideoStreamerNode(Node):
    """ROS 2 Node that receives camera images, compresses them efficiently, and serves HTTP MJPEG."""

    def __init__(self):
        super().__init__('mrayap_video_streamer')

        # Declare parameters (optimized defaults: 480px width, 50% JPEG quality)
        self.declare_parameter('camera_topic', '/camera/color/image_raw')
        self.declare_parameter('alt_topic', '/front_camera/image_raw')
        self.declare_parameter('port', 8080)
        self.declare_parameter('quality', 50)       # 50% quality saves ~70% bandwidth with sharp visuals
        self.declare_parameter('max_width', 480)    # 480px width ideal for dashboard preview

        self.camera_topic = self.get_parameter('camera_topic').get_parameter_value().string_value
        self.alt_topic = self.get_parameter('alt_topic').get_parameter_value().string_value
        self.port = self.get_parameter('port').get_parameter_value().integer_value
        self.jpeg_quality = self.get_parameter('quality').get_parameter_value().integer_value
        self.max_width = self.get_parameter('max_width').get_parameter_value().integer_value

        self.bridge = CvBridge()
        self.is_running = True
        self.latest_jpeg = None
        self.frame_seq = 0
        self.frame_condition = threading.Condition()
        self.frame_count = 0
        self.last_frame_time = time.time()
        self.last_compressed_pub_time = 0.0

        # Create placeholder frame
        self._set_placeholder_frame("Waiting for camera stream...")

        # Subscriptions using sensor_data QoS (compatible with BOTH RELIABLE and BEST_EFFORT cameras)
        self.sub_primary = self.create_subscription(
            Image,
            self.camera_topic,
            self.image_callback,
            qos_profile_sensor_data
        )
        self.sub_alt = self.create_subscription(
            Image,
            self.alt_topic,
            self.image_callback,
            qos_profile_sensor_data
        )
        self.sub_color = self.create_subscription(
            Image,
            '/color/image_raw',
            self.image_callback,
            qos_profile_sensor_data
        )
        self.sub_rgb = self.create_subscription(
            Image,
            '/camera/rgb/image_raw',
            self.image_callback,
            qos_profile_sensor_data
        )
        self.sub_raw = self.create_subscription(
            Image,
            '/image_raw',
            self.image_callback,
            qos_profile_sensor_data
        )

        # Fallback ROS CompressedImage topic (max 5 FPS, 40% quality, 360px)
        self.compressed_pub = self.create_publisher(
            CompressedImage,
            '/camera/color/image_raw/compressed',
            10
        )

        # Start HTTP Server on dedicated thread
        StreamingHandler.server_node = self
        self.server = None
        self.server_thread = threading.Thread(target=self._run_server, daemon=True)
        self.server_thread.start()

        self.get_logger().info(
            f'Optimized Video Streamer started. Quality={self.jpeg_quality}%, MaxWidth={self.max_width}px. '
            f'MJPEG stream active at http://0.0.0.0:{self.port}/stream'
        )

    def _set_placeholder_frame(self, text: str):
        h, w = 360, 480
        img = np.zeros((h, w, 3), dtype=np.uint8)
        img[:] = (28, 28, 30)  # Dark charcoal theme background

        # Add grid lines
        for y in range(0, h, 30):
            cv2.line(img, (0, y), (w, y), (40, 40, 44), 1)
        for x in range(0, w, 30):
            cv2.line(img, (x, 0), (x, h), (40, 40, 44), 1)

        # Add text
        cv2.putText(img, "MRAYAP OS - CAMERA FEED STANDBY", (20, 50),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255, 59, 48), 2, cv2.LINE_AA)
        cv2.putText(img, text, (20, 180),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.5, (200, 200, 200), 1, cv2.LINE_AA)
        cv2.putText(img, f"Target Topics: {self.camera_topic} / {self.alt_topic}", (20, 220),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.4, (120, 120, 120), 1, cv2.LINE_AA)

        success, encoded = cv2.imencode('.jpg', img, [cv2.IMWRITE_JPEG_QUALITY, 50])
        if success:
            with self.frame_condition:
                self.latest_jpeg = encoded.tobytes()
                self.frame_seq += 1
                self.frame_condition.notify_all()

    def image_callback(self, msg: Image):
        try:
            # Handle encoding conversion safely (supports rgb8, bgr8, yuv422, rgba8, mono8, etc.)
            try:
                cv_img = self.bridge.imgmsg_to_cv2(msg, desired_encoding='bgr8')
            except CvBridgeError:
                cv_img = self.bridge.imgmsg_to_cv2(msg, desired_encoding='passthrough')
                if len(cv_img.shape) == 2:
                    cv_img = cv2.cvtColor(cv_img, cv2.COLOR_GRAY2BGR)
                elif len(cv_img.shape) == 3 and cv_img.shape[2] == 4:
                    cv_img = cv2.cvtColor(cv_img, cv2.COLOR_BGRA2BGR)

            # High-efficiency downscale for low bandwidth and quick transfer
            h, w = cv_img.shape[:2]
            if self.max_width > 0 and w > self.max_width:
                new_h = int(h * (self.max_width / w))
                cv_img = cv2.resize(cv_img, (self.max_width, new_h), interpolation=cv2.INTER_AREA)

            encode_param = [
                int(cv2.IMWRITE_JPEG_QUALITY), self.jpeg_quality,
                int(cv2.IMWRITE_JPEG_OPTIMIZE), 1
            ]
            success, encoded_frame = cv2.imencode('.jpg', cv_img, encode_param)

            if success:
                jpeg_bytes = encoded_frame.tobytes()
                with self.frame_condition:
                    self.latest_jpeg = jpeg_bytes
                    self.frame_seq += 1
                    self.frame_condition.notify_all()

                now = time.time()
                # Publish ROS CompressedImage topic at max 5 FPS for WebSocket fallback
                if now - self.last_compressed_pub_time >= 0.2:
                    self.last_compressed_pub_time = now
                    comp_msg = CompressedImage()
                    comp_msg.header = msg.header
                    comp_msg.format = 'jpeg'
                    comp_msg.data = jpeg_bytes
                    self.compressed_pub.publish(comp_msg)

                self.frame_count += 1
                if now - self.last_frame_time >= 10.0:
                    fps = self.frame_count / (now - self.last_frame_time)
                    self.get_logger().info(f'Stream active: {fps:.1f} FPS, frame size: {len(jpeg_bytes)/1024:.1f} KB (optimized)')
                    self.frame_count = 0
                    self.last_frame_time = now

        except CvBridgeError as e:
            self.get_logger().error(f'CvBridge error: {e}')
        except Exception as e:
            self.get_logger().error(f'Error processing camera frame: {e}')

    def get_latest_jpeg(self):
        with self.frame_condition:
            return self.latest_jpeg

    def _run_server(self):
        ThreadingHTTPServer.allow_reuse_address = True
        try:
            self.server = ThreadingHTTPServer(('0.0.0.0', self.port), StreamingHandler)
            self.server.serve_forever()
        except Exception as e:
            self.get_logger().error(f'Failed to start HTTP server on port {self.port}: {e}')

    def destroy_node(self):
        self.is_running = False
        with self.frame_condition:
            self.frame_condition.notify_all()
        if self.server:
            try:
                self.server.shutdown()
                self.server.server_close()
            except Exception:
                pass
        super().destroy_node()


def main(args=None):
    rclpy.init(args=args)
    node = VideoStreamerNode()
    try:
        rclpy.spin(node)
    except KeyboardInterrupt:
        pass
    except Exception as e:
        if rclpy.ok():
            node.get_logger().warn(f'Video streamer exception: {e}')
    finally:
        node.destroy_node()
        if rclpy.ok():
            try:
                rclpy.shutdown()
            except Exception:
                pass


if __name__ == '__main__':
    main()
