"""Simulated line following and gate flight using ROS 2 Jazzy."""
import json
import os
os.environ['ROS_DOMAIN_ID'] = '42'
os.environ['ROS_AUTOMATIC_DISCOVERY_RANGE'] = 'LOCALHOST'
os.environ.pop('ROS_STATIC_PEERS', None)

import rclpy
from rclpy.node import Node
from geometry_msgs.msg import Twist
from std_msgs.msg import String, Bool
from control import control


class Pilot(Node):
    def __init__(self):
        super().__init__('example_pilot', namespace='/roverlab')
        self.cmd = self.create_publisher(Twist, 'cmd_vel', 1)
        self.land = self.create_publisher(Bool, 'land', 1)
        self.create_subscription(String, 'state', self.on_state, 1)
        self.run_id = None

    def on_state(self, msg):
        state = json.loads(msg.data)
        if self.run_id != state['run']:
            self.run_id = state['run']
            state['new_run'] = True
        result = control(state)
        cmd = Twist()
        cmd.linear.x = result.get('forward', 0.)
        cmd.linear.y = result.get('left', 0.)
        cmd.linear.z = result.get('up', 0.)
        cmd.angular.z = result.get('yaw', 0.)
        self.cmd.publish(cmd)
        self.land.publish(Bool(data=result.get('land', False)))


if __name__ == '__main__':
    rclpy.init()
    node = Pilot()
    node.get_logger().info('Ready, waiting for /roverlab/state (domain 42)')
    try:
        rclpy.spin(node)
    except (KeyboardInterrupt, rclpy.executors.ExternalShutdownException):
        pass
    finally:
        node.destroy_node()
        rclpy.try_shutdown()
