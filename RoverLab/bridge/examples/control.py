"""Simulation example. Position and next gate come from the simulator."""
import math


class Gates:
    def __init__(self):
        self.goal = None
        self.dx = self.dy = 0.

    def follow(self, s):
        target = s.get('target')
        x, y, z = s['position']
        if self.goal and self.goal != target:
            # Clear the old gate before turning, descending or landing.
            beyond = (x-self.goal[0])*self.dx + (y-self.goal[1])*self.dy
            if beyond < .45:
                target = self.goal
        if not target:
            # A course with no gates should simply hover.
            return {'land': self.goal is not None}
        if self.goal != target:
            a, b, _ = self.goal or (x, y, z)
            self.goal = target
            length = max(.01, math.hypot(target[0] - a, target[1] - b))
            self.dx = (target[0] - a) / length
            self.dy = (target[1] - b) / length
        dx, dy, dz = target[0] + .62*self.dx - x, target[1] + .62*self.dy - y, target[2] - z
        scale = min(1.6, .65 / max(.01, math.hypot(dx, dy))) if abs(dz) < .25 else 0.
        qx, qy, qz, qw = s['orientation']
        yaw = math.atan2(2*(qw*qz + qx*qy), 1 - 2*(qy*qy + qz*qz))
        c, t = math.cos(yaw), math.sin(yaw)
        return dict(forward=scale*(c*dx + t*dy), left=scale*(c*dy - t*dx),
                    up=max(-.65, min(.65, 1.1*dz - .8*s['linear'][2])))


gates = Gates()


def control(state):
    global gates
    if state['new_run']:
        gates = Gates()
    if state['done']:
        return {}
    if state['platform'] == 'quad':
        return gates.follow(state)

    line, dist = state.get('line'), state.get('range')
    if not line or sum(line) < .2 or (dist is not None and dist < .32):
        return {}
    error = sum((3-i)*value for i, value in enumerate(line)) / sum(line)
    return dict(forward=.32, yaw=max(-1.5, min(1.5, .52*error)))
