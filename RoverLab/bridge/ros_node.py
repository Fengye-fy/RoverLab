"""ROS 2 Jazzy simulation adapter. Invoked from bridge.py --ros."""
import base64
import json
import math
import os
import sys
import threading
import time

# Keep this demonstration off the LAN and out of the default robot graph.
os.environ['ROS_DOMAIN_ID'] = '42'
os.environ['ROS_AUTOMATIC_DISCOVERY_RANGE'] = 'LOCALHOST'
os.environ.pop('ROS_STATIC_PEERS', None)

import rclpy
from rclpy.node import Node
from builtin_interfaces.msg import Time
from geometry_msgs.msg import PointStamped, TransformStamped, Twist
from nav_msgs.msg import Odometry
from rosgraph_msgs.msg import Clock
from sensor_msgs.msg import CameraInfo, Image, Imu, Range
from std_msgs.msg import Bool, Float32MultiArray, String
from tf2_ros import TransformBroadcaster


def xyz(obj, array):
    obj.x, obj.y, obj.z = map(float, array)


def rotate(q, v, inverse=False):
    """Rotate a vector by a unit quaternion in XYZW order."""
    x, y, z, w = q
    if inverse:
        x, y, z = -x, -y, -z
    a, b, c = v
    tx, ty, tz = 2*(y*c-z*b), 2*(z*a-x*c), 2*(x*b-y*a)
    return a+w*tx+y*tz-z*ty, b+w*ty+z*tx-x*tz, c+w*tz+x*ty-y*tx


def sensor_tf(stamp, frame, position, tilt=None):
    tf = TransformStamped()
    tf.header.stamp = stamp
    tf.header.frame_id = 'base_link'
    tf.child_frame_id = frame
    xyz(tf.transform.translation, position)
    q = tf.transform.rotation
    if tilt is None:
        q.w = 1.
    else:
        # Downward pitch about body Y followed by the optical right/down/forward basis.
        c, s = math.cos(tilt/2) * .5, math.sin(tilt/2) * .5
        q.x, q.y, q.z, q.w = -c-s, c+s, -c+s, c-s
    return tf


class Adapter(Node):
    def __init__(self):
        super().__init__('roverlab_simulator', namespace='/roverlab')
        self.guard = threading.Lock()
        self.velocity, self.landing = {}, False
        self.t_cmd = self.t_land = 0.
        self.create_subscription(Twist, 'cmd_vel', self.receive_cmd, 1)
        self.create_subscription(Float32MultiArray, 'pwm', self.receive_pwm, 1)
        self.create_subscription(Bool, 'land', self.receive_land, 1)
        self.clock_pub = self.create_publisher(Clock, '/clock', 1)
        self.odom = self.create_publisher(Odometry, 'odom', 2)
        self.imu = self.create_publisher(Imu, 'imu', 2)
        self.last_motion = None
        self.rgb = self.create_publisher(Image, 'camera/image_raw', 1)
        self.info = self.create_publisher(CameraInfo, 'camera/camera_info', 1)
        self.range = self.create_publisher(Range, 'range', 2)
        self.line = self.create_publisher(Float32MultiArray, 'line', 2)
        self.goal = self.create_publisher(PointStamped, 'target', 1)
        self.state = self.create_publisher(String, 'state', 1)
        self.tf = TransformBroadcaster(self)

    def receive_cmd(self, msg):
        values = dict(forward=msg.linear.x, left=msg.linear.y, up=msg.linear.z, yaw=msg.angular.z)
        with self.guard:
            self.velocity = values if all(map(math.isfinite, values.values())) else {}
            self.t_cmd = time.monotonic()

    def receive_land(self, msg):
        with self.guard:
            self.landing = msg.data
            self.t_land = time.monotonic()

    def receive_pwm(self, msg):
        pwm = list(msg.data)
        with self.guard:
            self.velocity = {'pwm': pwm} if len(pwm) == 2 and all(-1 <= v <= 1 for v in pwm) else {}
            self.t_cmd = time.monotonic()

    def publish_imu(self, s, stamp, odom):
        imu = Imu()
        imu.header.stamp = stamp
        imu.header.frame_id = 'base_link'
        imu.orientation = odom.pose.pose.orientation
        imu.angular_velocity = odom.twist.twist.angular
        q = s['orientation']
        velocity = rotate(q, s['linear'])
        prev = self.last_motion
        if s['new_run'] or prev is None or s['time'] <= prev[0]:
            imu.linear_acceleration_covariance[0] = -1.
        else:
            dt = s['time'] - prev[0]
            force = [(v-u)/dt for v, u in zip(velocity, prev[1])]
            force[2] += 9.81  # specific force = d(v_world)/dt - g_world
            xyz(imu.linear_acceleration, rotate(q, force, inverse=True))
        self.last_motion = s['time'], velocity
        self.imu.publish(imu)

    def on_frame(self, s):
        # A new or completed trial must never reuse the previous setpoint.
        with self.guard:
            now = time.monotonic()
            if s['new_run'] or s['done']:
                self.velocity, self.landing = {}, False
            command = self.velocity.copy() if now - self.t_cmd <= .35 else {}
            if s['platform'] != 'car':
                command.pop('pwm', None)
            command['land'] = self.landing and now - self.t_land <= .35

        sec, nsec = divmod(round(s['time'] * 1e9), 10**9)
        stamp = Time(sec=sec, nanosec=nsec)
        self.clock_pub.publish(Clock(clock=stamp))
        odom = Odometry()
        odom.header.stamp = stamp
        odom.header.frame_id = 'odom'
        odom.child_frame_id = 'base_link'
        xyz(odom.pose.pose.position, s['position'])
        xyz(odom.pose.pose.orientation, s['orientation'][:3])
        odom.pose.pose.orientation.w = float(s['orientation'][3])
        xyz(odom.twist.twist.linear, s['linear'])
        xyz(odom.twist.twist.angular, s['angular'])
        self.odom.publish(odom)
        self.publish_imu(s, stamp, odom)
        tf = TransformStamped()
        tf.header, tf.child_frame_id = odom.header, odom.child_frame_id
        xyz(tf.transform.translation, s['position'])
        tf.transform.rotation = odom.pose.pose.orientation
        frames = [tf]
        if s.get('cameraPosition') is not None:
            frames.append(sensor_tf(stamp, 'camera_optical_frame', s['cameraPosition'],
                                    s.get('cameraTilt') or 0.))
        if s.get('rangePosition') is not None:
            frames.append(sensor_tf(stamp, 'range_link', s['rangePosition']))
        self.tf.sendTransform(frames)

        if s.get('target') is not None:
            goal = PointStamped()
            goal.header = odom.header
            xyz(goal.point, s['target'])
            self.goal.publish(goal)
        if s.get('line') is not None:
            self.line.publish(Float32MultiArray(data=[float(v) for v in s['line']]))
        if s.get('rangeMax') or s.get('range') is not None:
            dist = Range()
            dist.header.frame_id = 'range_link'
            dist.header.stamp = stamp
            dist.radiation_type = Range.INFRARED
            dist.field_of_view = float(s.get('rangeFov') or .28)
            dist.min_range, dist.max_range = 0., float(s.get('rangeMax') or 3.)
            dist.range = float(s['range']) if s.get('range') is not None else float('inf')
            self.range.publish(dist)

        image = s.pop('image', None)
        if image:
            msg = Image()
            msg.header.stamp = stamp
            msg.header.frame_id = 'camera_optical_frame'
            msg.height, msg.width = 112, 192
            msg.encoding, msg.step = 'rgb8', 192 * 3
            msg.data = base64.b64decode(image)
            fov = float(s.get('cameraFov') or math.radians(60))
            if not .01 < fov < math.pi:
                raise ValueError('cameraFov must be in radians')
            f = 56.0 / math.tan(fov / 2.0)
            info = CameraInfo()
            info.header, info.height, info.width = msg.header, msg.height, msg.width
            info.distortion_model = 'plumb_bob'
            info.d = [0.] * 5
            info.k = [f, 0., 95.5, 0., f, 55.5, 0., 0., 1.]
            info.r = [1., 0., 0., 0., 1., 0., 0., 0., 1.]
            info.p = [f, 0., 95.5, 0., 0., f, 55.5, 0., 0., 0., 1., 0.]
            self.info.publish(info)
            self.rgb.publish(msg)
        self.state.publish(String(data=json.dumps(s, allow_nan=False)))
        return command


def main():
    # Reserve a clean pipe for the bridge, even when middleware writes to fd 1.
    channel = os.fdopen(os.dup(1), 'w', encoding='utf-8', buffering=1)
    os.dup2(2, 1)
    rclpy.init(args=[])
    node = Adapter()
    executor = rclpy.executors.SingleThreadedExecutor()
    executor.add_node(node)
    worker = threading.Thread(target=executor.spin, daemon=True)
    worker.start()
    try:
        print('READY', file=channel)
        for packet in sys.stdin.buffer:
            if not worker.is_alive() or not rclpy.ok():
                raise RuntimeError('ROS executor stopped')
            print(json.dumps(node.on_frame(json.loads(packet)), allow_nan=False), file=channel)
    finally:
        executor.shutdown()
        worker.join(timeout=1.)
        node.destroy_node()
        rclpy.try_shutdown()
        channel.close()


if __name__ == '__main__':
    main()

