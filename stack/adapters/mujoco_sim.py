"""MuJoCo robot simulator for the adapters' `--backend sim` (MuJoCo Menagerie MJCF, wall-clock real time).

Joints follow a smooth periodic trajectory under the model's own position servos, so velocities and
torques come from real rigid-body dynamics (gravity, inertia, damping). On top: a first-order thermal
model per joint (winding and driver heat from torque^2), measurement noise, and optional wear
injection (`wear={"joint3": 2.0}` adds that much damping and friction loss per hour) so the PHM pipeline has
something to detect. Wear hours count from process start, or with `wear_cycle_h` from the last multiple of
that period on the wall clock (UTC), so a restart keeps the wear and each cycle ends in a 'repair'. Only the adapter's SDK-shaped wrappers call this module.
Faults can also be injected at run time from the dashboard (serve_faults): simulator twin lab.sims:<name>, actions
injectFault / clearFaults, delivered by Ditto on MQTT phm/cmd/<sim twin>; active faults are reported back as its attributes.
"""
import json
import math
import threading
import time
from datetime import datetime, timezone

import mujoco
import numpy as np

DT = 0.001  # physics step [s]


class ArmSim:
    def __init__(self, mjcf, joints, tau_rated, wear=None, wear_cycle_h=0.0, seed=0, t_amb=25.0,
                 rise_w=60.0, rise_d=35.0, tc_w=300.0, tc_d=900.0):
        m = self.m = mujoco.MjModel.from_xml_path(mjcf)
        m.opt.timestep = DT
        m.body_gravcomp[:] = 0  # the drives carry gravity, as on the real arm (Menagerie PiPER compensates it)
        d = self.d = mujoco.MjData(m)
        if m.nkey:
            mujoco.mj_resetDataKeyframe(m, d, 0)  # Menagerie 'home' pose and servo targets
        # Floating-base robots (G1) are hung in the air: base pose pinned every step, contacts off.
        self.base = d.qpos[:7].copy() if m.njnt and m.jnt_type[0] == mujoco.mjtJoint.mjJNT_FREE else None
        if self.base is not None:
            m.opt.disableflags |= mujoco.mjtDisableBit.mjDSBL_CONTACT
        jid = [m.joint(n).id for n in joints]
        self.dof = np.array([m.jnt_dofadr[j] for j in jid])
        self.qadr = np.array([m.jnt_qposadr[j] for j in jid])
        self.act = np.array([next(a for a in range(m.nu) if m.actuator_trntype[a] == mujoco.mjtTrn.mjTRN_JOINT
                                  and m.actuator_trnid[a][0] == j) for j in jid])
        lo, hi = m.jnt_range[jid].T
        home = d.qpos[self.qadr].copy()
        span = np.minimum(home - lo, hi - home)  # stay inside the joint range around home
        self.home, self.amp = home, 0.6 * np.clip(span, 0.0, 0.8)
        rng = np.random.default_rng(seed)
        self.freq, self.phase = rng.uniform(0.04, 0.12, len(jid)), rng.uniform(0, 2 * math.pi, len(jid))
        self.base_damp = m.dof_damping[self.dof].copy()
        self.base_fric = m.dof_frictionloss[self.dof].copy()
        self.wear = {joints.index(k): v for k, v in (wear or {}).items()}
        self.wear_cycle_h = wear_cycle_h
        self.faults = {}  # (joint index, kind) -> (level, until, since) [epoch s]; kinds: friction, overheat
        self.tau_rated = np.asarray(tau_rated, float)
        self.t_amb, self.rise_w, self.rise_d, self.tc_w, self.tc_d = t_amb, rise_w, rise_d, tc_w, tc_d
        self.temp_w = np.full(len(jid), t_amb + 5.0)
        self.temp_d = np.full(len(jid), t_amb + 3.0)
        self.rng, self.t = rng, 0.0

    def step(self, dt):
        """Advance the physics and the thermal state by dt seconds (multiple of DT)."""
        m, d = self.m, self.d
        hours = (time.time() / 3600) % self.wear_cycle_h if self.wear_cycle_h > 0 else self.t / 3600
        extra, hot = np.zeros(len(self.dof)), np.zeros(len(self.dof))
        for i, rate in self.wear.items():
            extra[i] += rate * hours
        for (i, kind), (level, *_) in self.active().items():
            (extra if kind == "friction" else hot)[i] += level
        m.dof_damping[self.dof] = self.base_damp + extra
        m.dof_frictionloss[self.dof] = self.base_fric + extra
        n = max(1, round(dt / DT))
        for _ in range(n):
            self.t += DT
            # slow sinusoids with a pause around each turning point, like a pick-and-place cycle
            s = np.sin(2 * math.pi * self.freq * self.t + self.phase)
            ramp = min(1.0, self.t / 10)  # start from home without a step in the servo target
            d.ctrl[self.act] = self.home + ramp * self.amp * np.clip(1.25 * s, -1, 1)
            if self.base is not None:
                d.qpos[:7], d.qvel[:6] = self.base, 0
            mujoco.mj_step(m, d)
        load = (self.tau() / self.tau_rated) ** 2
        a_w, a_d = 1 - math.exp(-n * DT / self.tc_w), 1 - math.exp(-n * DT / self.tc_d)
        self.temp_w += a_w * (self.t_amb + self.rise_w * load + hot - self.temp_w)
        self.temp_d += a_d * (self.t_amb + self.rise_d * load + 0.5 * hot - self.temp_d)

    def active(self):
        now = time.time()
        return {k: v for k, v in list(self.faults.items()) if v[1] > now}

    def q(self):
        return self.d.qpos[self.qadr] + self.rng.normal(0, 2e-5, len(self.qadr))

    def dq(self):
        return self.d.qvel[self.dof] + self.rng.normal(0, 2e-4, len(self.dof))

    def tau(self):
        """Joint torque the drive delivers (servo force on the joint), with sensor noise."""
        return self.d.qfrc_actuator[self.dof] + self.rng.normal(0, 0.003, len(self.dof)) * self.tau_rated

    def temps(self):
        """(winding, driver) temperatures [degC] with 0.1 degC sensor noise."""
        k = len(self.dof)
        return self.temp_w + self.rng.normal(0, 0.1, k), self.temp_d + self.rng.normal(0, 0.1, k)


def parse_wear(items):
    """['joint3=2.0', ...] -> {'joint3': 2.0}"""
    return {k: float(v) for k, v in (s.split("=", 1) for s in items or [])}


def _iso(t):
    return datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def serve_faults(client, sim_twin, sim, joints, engine="mujoco"):
    """Apply injectFault / clearFaults messages from Ditto (MQTT phm/cmd/<sim_twin>) to `sim` and report the
    active faults, the last 20 ended ones and a heartbeat as the simulator twin's attributes every 10 s."""
    cmd, state, log, lock = f"phm/cmd/{sim_twin}", f"phm/state/{sim_twin}", [], threading.Lock()
    ns, name = sim_twin.split(":")
    limits = {"friction": 20.0, "overheat": 60.0}

    def report():
        now = time.time()
        with lock:
            for (i, kind), (level, until, since) in list(sim.faults.items()):
                if until <= now:  # expired: move to the log
                    del sim.faults[(i, kind)]
                    log.append({"joint": joints[i], "kind": kind, "level": level, "since": _iso(since), "endedAt": _iso(until)})
            faults = [{"joint": joints[i], "kind": k, "level": lv, "since": _iso(t0), "until": _iso(u)}
                      for (i, k), (lv, u, t0) in sim.faults.items()]
            del log[:-20]
            attrs = {"engine": engine, "joints": list(joints), "faults": faults, "log": list(log), "updatedAt": _iso(now)}
        client.publish(state, json.dumps({"topic": f"{ns}/{name}/things/twin/commands/merge",
                                          "headers": {"content-type": "application/merge-patch+json", "response-required": False},
                                          "path": "/attributes", "value": attrs}), qos=0)

    def on_message(_c, _u, msg):
        try:
            m = json.loads(msg.payload)
            subject, v, now = m["topic"].rsplit("/", 1)[-1], m.get("value") or {}, time.time()
            with lock:
                if subject == "clearFaults":
                    for (i, kind), (level, _, since) in sim.faults.items():
                        log.append({"joint": joints[i], "kind": kind, "level": level, "since": _iso(since), "endedAt": _iso(now)})
                    sim.faults = {}
                elif subject == "injectFault" and v.get("joint") in joints and v.get("kind") in limits:
                    level = min(max(float(v["level"]), 0.0), limits[v["kind"]])
                    minutes = min(max(float(v.get("minutes", 30)), 1.0), 240.0)
                    sim.faults = {**sim.faults, (joints.index(v["joint"]), v["kind"]): (level, now + 60 * minutes, now)}
                else:
                    raise ValueError(f"ignored {subject}: {v}")
            print(f"[faults] {subject} {v}", flush=True)
            report()
        except Exception as e:  # a bad message must not stop the adapter
            print(f"[faults] {e}", flush=True)

    client.on_message = on_message
    client.on_connect = lambda c, *a: c.subscribe(cmd, qos=0)  # also after a reconnect
    client.subscribe(cmd, qos=0)

    def beat():
        while True:
            report()
            time.sleep(10)
    threading.Thread(target=beat, daemon=True).start()
