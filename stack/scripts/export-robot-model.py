#!/usr/bin/env python3
"""Export a MuJoCo MJCF as a browser-loadable kinematic model for stack/frontend.

  export-robot-model.py <model.xml> <out_dir>      e.g. .../unitree_g1/g1.xml frontend/models/g1

Writes model.json (body tree, hinge joints, visual mesh geoms) and model.bin (float32 vertices then
uint32 triangle indices, taken from the compiled model so STL/OBJ sources need no loader in the browser).
Joint names are the MJCF names, i.e. the Ditto Feature ids. Output is derived from the model's assets:
keep it out of git (frontend/models/ is ignored) and mind the model's licence when redistributing.
"""
import json
import os
import sys

import mujoco
import numpy as np

HINGE, MESH = mujoco.mjtJoint.mjJNT_HINGE, mujoco.mjtGeom.mjGEOM_MESH


def export(xml, out):
    m = mujoco.MjModel.from_xml_path(xml)
    r = lambda a: [round(float(v), 6) for v in a]
    verts, faces, meshes, bodies = [], [], {}, []
    nv = nf = 0
    for b in range(1, m.nbody):
        hinge = next((j for j in range(m.njnt) if m.jnt_bodyid[j] == b and m.jnt_type[j] == HINGE), None)
        geoms = []
        for g in range(m.ngeom):
            visual = m.geom_contype[g] == 0 and m.geom_conaffinity[g] == 0
            if m.geom_bodyid[g] != b or m.geom_type[g] != MESH or not visual:
                continue
            k = int(m.geom_dataid[g])
            if k not in meshes:  # each mesh once; vertex and index offsets are in elements
                v = m.mesh_vert[m.mesh_vertadr[k]:m.mesh_vertadr[k] + m.mesh_vertnum[k]]
                f = m.mesh_face[m.mesh_faceadr[k]:m.mesh_faceadr[k] + m.mesh_facenum[k]]
                meshes[k] = {"v0": nv, "nv": len(v), "f0": nf, "nf": len(f)}
                verts.append(v.astype("<f4")); faces.append(f.astype("<u4"))
                nv += len(v); nf += len(f)
            rgba = m.mat_rgba[m.geom_matid[g]] if m.geom_matid[g] >= 0 else m.geom_rgba[g]
            geoms.append({"mesh": k, "pos": r(m.geom_pos[g]), "quat": r(m.geom_quat[g]), "rgba": r(rgba)})
        bodies.append({
            "name": m.body(b).name, "parent": int(m.body_parentid[b]) - 1,  # -1 = world
            "pos": r(m.body_pos[b]), "quat": r(m.body_quat[b]),             # quaternions are (w, x, y, z)
            "joint": None if hinge is None else {"name": m.joint(hinge).name, "axis": r(m.jnt_axis[hinge]),
                                                 "anchor": r(m.jnt_pos[hinge])},
            "geoms": geoms})
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, "model.bin"), "wb") as fh:
        fh.write(np.concatenate(verts).tobytes())
        fh.write(np.concatenate(faces).tobytes())
    with open(os.path.join(out, "model.json"), "w") as fh:
        json.dump({"source": os.path.basename(xml), "nv": nv, "nf": nf,
                   "meshes": {str(k): v for k, v in meshes.items()}, "bodies": bodies}, fh, separators=(",", ":"))
    print(f"{out}: {len(bodies)} bodies, {sum(b['joint'] is not None for b in bodies)} hinge joints, "
          f"{len(meshes)} meshes, {nv} vertices, {nf} triangles")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    export(sys.argv[1], sys.argv[2])
