#!/usr/bin/env python3
"""Isaac Lab-Arena G1 loco-manipulation replay -> MQTT adapter (simulation, demo data).

Replays recorded episodes of an Arena G1 task (whole-body controller in the loop, 50 Hz env) and
publishes the 29 body joints in the same contract as the real-robot adapter (stack/README.md):
  phm/raw/<thing>/<joint>   batched samples     phm/state/<thing>   Ditto merge patch at --state-hz
Joint temperatures are not simulated by Isaac: a first-order thermal model driven by torque^2 fills
them in (same model as mujoco_sim.py). Read-only towards the Isaac workspace: run it from your own
directory inside the Arena venv, e.g.
  source <isaac>/ops/arena/env.sh && source <isaac>/ops/arena/lib/common.sh && arena_activate
  PYTHONPATH=<dir with paho>:$PYTHONPATH python g1_arena_mqtt.py --headless --device cpu --enable_cameras \\
    --task galileo_g1_locomanip_pick_and_place --object brown_box --embodiment g1_wbc_pink \\
    --dataset_file <...>.hdf5 --mqtt-host <DGX> --loop
"""
import warp as wp

wp.config.enable_backward = False

import argparse
import sys

from isaaclab.app import AppLauncher
from isaaclab_tasks.utils import setup_preset_cli

p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
p.add_argument("--task", default="galileo_g1_locomanip_pick_and_place")
p.add_argument("--dataset_file", required=True)
p.add_argument("--loop", action="store_true", help="cycle through the episodes forever")
p.add_argument("--max-steps", type=int, default=-1, help="stop after N env steps (-1: no limit)")
p.add_argument("--thing", default="lab.robots:g1-arena-001")
p.add_argument("--mqtt-host", default="127.0.0.1")
p.add_argument("--mqtt-port", type=int, default=11883)
p.add_argument("--mqtt-user", default="edge")
p.add_argument("--raw-batch-ms", type=int, default=200)
p.add_argument("--state-hz", type=float, default=10)
p.add_argument("--dry-run", action="store_true", help="print instead of publishing to MQTT")
AppLauncher.add_app_launcher_args(p)
args, _ = setup_preset_cli(p)
args.enable_cameras = True  # the task's scene has a head camera
simulation_app = AppLauncher(args).app

# Arena registers its environment from sys.argv (--task, --object, --embodiment, --enable_cameras).
if "--enable_cameras" not in sys.argv:
    sys.argv.append("--enable_cameras")
import isaaclab_arena.environments.isaaclab_interop as arena_interop  # noqa: E402

arena_interop.is_simulation_app_running = lambda: True  # the app is already launched above
arena_interop.environment_registration_callback()
sys.argv = sys.argv[:1]  # no Hydra overrides: leftover CLI words would send the env cfg through Hydra's dict conversion

import json  # noqa: E402
import math  # noqa: E402
import os  # noqa: E402
import time  # noqa: E402

import gymnasium as gym  # noqa: E402
import numpy as np  # noqa: E402
import torch  # noqa: E402
from isaaclab.utils.datasets import HDF5DatasetFileHandler  # noqa: E402
from isaaclab_tasks.utils import resolve_task_config  # noqa: E402

# Menagerie unitree_g1 joint names (= Ditto Feature ids), same list as g1_dds_mqtt.py.
JOINTS = [f"{s}_{j}_joint" for s in ("left", "right") for j in
          ("hip_pitch", "hip_roll", "hip_yaw", "knee", "ankle_pitch", "ankle_roll")]
JOINTS += ["waist_yaw_joint", "waist_roll_joint", "waist_pitch_joint"]
for side in ("left", "right"):
    JOINTS += [f"{side}_{j}_joint" for j in
               ("shoulder_pitch", "shoulder_roll", "shoulder_yaw", "elbow", "wrist_roll", "wrist_pitch", "wrist_yaw")]
# peak torque [N*m]; continuous rating assumed 35 % of peak (as in g1_dds_mqtt.py SimG1)
TAU_RATED = 0.35 * np.array((88, 88, 88, 139, 50, 50) * 2 + (88, 50, 50) + (25, 25, 25, 25, 25, 5, 5) * 2, float)
T_AMB, RISE_W, RISE_D, TC_W, TC_D = 25.0, 60.0, 35.0, 300.0, 900.0  # thermal model, see mujoco_sim.py


def to_np(x):
    """Isaac Lab articulation data is a torch tensor or a warp array depending on the version."""
    x = x.torch if hasattr(x, "torch") else x
    return (x.detach().cpu().numpy() if isinstance(x, torch.Tensor) else np.asarray(x.numpy()))[0]


def mqtt_client():
    import paho.mqtt.client as mqtt
    try:
        c = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=f"g1-arena-{os.getpid()}")
    except AttributeError:  # paho-mqtt 1.x
        c = mqtt.Client(client_id=f"g1-arena-{os.getpid()}")
    c.username_pw_set(args.mqtt_user, os.environ["MQTT_EDGE_PASSWORD"])
    c.connect(args.mqtt_host, args.mqtt_port, keepalive=30)
    c.loop_start()
    return c


def main():
    handler = HDF5DatasetFileHandler()
    handler.open(args.dataset_file)
    episodes = list(handler.get_episode_names())
    env_cfg, _ = resolve_task_config(args.task, "")
    env_cfg.sim.device, env_cfg.scene.num_envs = args.device, 1
    env_cfg.recorders, env_cfg.terminations = {}, {}
    env = gym.make(args.task, cfg=env_cfg).unwrapped
    robot = env.scene["robot"]
    names = list(robot.joint_names)
    missing = [j for j in JOINTS if j not in names]
    if missing:
        raise RuntimeError(f"joints not in the Arena G1 articulation: {missing}; it has {names}")
    idx = [names.index(j) for j in JOINTS]
    dt = float(env.step_dt)
    print(f"[arena] {len(episodes)} episodes, env step {dt * 1000:.0f} ms, {len(names)} joints in articulation", flush=True)

    mq = None if args.dry_run else mqtt_client()
    pub = (lambda t, m: print(t, m[:200])) if mq is None else (lambda t, m: mq.publish(t, m, qos=0))
    ns, name = args.thing.split(":")
    temp_w, temp_d = np.full(29, T_AMB + 5.0), np.full(29, T_AMB + 3.0)
    a_w, a_d = 1 - math.exp(-dt / TC_W), 1 - math.exp(-dt / TC_D)
    raw = [[] for _ in JOINTS]
    step = n_stat = 0
    nxt = last_raw = last_state = last_stat = time.monotonic()
    ep = 0
    with torch.inference_mode():
        while simulation_app.is_running():
            episode = handler.load_episode(episodes[ep % len(episodes)], env.device)
            env.reset()
            env.reset_to(episode.get_initial_state(), torch.tensor([0], device=env.device), is_relative=True)
            action = episode.get_next_action()
            while action is not None and simulation_app.is_running() and not 0 < args.max_steps <= step:
                env.step(action.unsqueeze(0))
                nxt += dt                                   # pace to real time: timestamps are wall clock
                time.sleep(max(0.0, nxt - time.monotonic()))
                now = time.monotonic()
                nxt = max(nxt, now - 0.05)
                q, dq = to_np(robot.data.joint_pos)[idx], to_np(robot.data.joint_vel)[idx]
                tau = to_np(robot.data.applied_torque)[idx]
                load = (tau / TAU_RATED) ** 2
                temp_w += a_w * (T_AMB + RISE_W * load - temp_w)
                temp_d += a_d * (T_AMB + RISE_D * load - temp_d)
                ts = time.time_ns() // 1000
                for i in range(29):
                    raw[i].append({"ts": ts, "position": round(float(q[i]), 5), "velocity": round(float(dq[i]), 4),
                                   "torque": round(float(tau[i]), 3), "windingTemperature": round(float(temp_w[i]), 1),
                                   "driverTemperature": round(float(temp_d[i]), 1), "faultCode": 0})
                step += 1
                n_stat += 1
                if now - last_raw >= args.raw_batch_ms / 1000:
                    for j, samples in zip(JOINTS, raw):
                        pub(f"phm/raw/{args.thing}/{j}", json.dumps({"samples": samples}, separators=(",", ":")))
                    raw, last_raw = [[] for _ in JOINTS], now
                if now - last_state >= 1 / args.state_hz:
                    feats = {j: {"properties": {"status": dict(raw_i)}} for j, raw_i in zip(JOINTS, (
                        {"position": float(q[i]), "velocity": float(dq[i]), "torque": float(tau[i]),
                         "windingTemperature": round(float(temp_w[i]), 1), "driverTemperature": round(float(temp_d[i]), 1),
                         "faultCode": 0} for i in range(29)))}
                    feats["controller"] = {"properties": {"status": {"mode": f"arena:{args.task}:episode{ep % len(episodes)}"}}}
                    pub(f"phm/state/{args.thing}", json.dumps({
                        "topic": f"{ns}/{name}/things/twin/commands/merge",
                        "headers": {"content-type": "application/merge-patch+json", "response-required": False},
                        "path": "/features", "value": feats}))
                    last_state = now
                if now - last_stat >= 10:
                    print(f"[stats] {n_stat / (now - last_stat):.0f} Hz (env nominal {1 / dt:.0f} Hz), episode {ep}, step {step}", flush=True)
                    n_stat, last_stat = 0, now
                action = episode.get_next_action()
            ep += 1
            if not args.loop or 0 < args.max_steps <= step:
                break
    env.close()


if __name__ == "__main__":
    main()
    simulation_app.close()
