// 3D robot view: kinematic tree from scripts/export-robot-model.py (model.json + model.bin), posed by joint name.
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';

const COND = { watch: 0xf2b600, alert: 0xff4f00, fault: 0xd0021b };  // normal keeps the model's own colour
const SELECT = 0x1f6feb;
const quat = (q) => new THREE.Quaternion(q[1], q[2], q[3], q[0]);    // MuJoCo (w, x, y, z) -> three (x, y, z, w)

export class Robot3D {
  constructor(el, onPick) {
    this.el = el;
    this.joints = {};       // joint name -> { group, axis, q, target, meshes }
    this.selected = null;
    let r, cv;
    try {
      r = this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      r.setPixelRatio(Math.min(devicePixelRatio, 2));
      cv = r.domElement;
    } catch (e) {           // no WebGL: same kinematic tree and camera, drawn as a skeleton on a 2D canvas
      this.flat = true;
      cv = document.createElement('canvas');
      cv.style.cssText = 'width:100%;height:100%';
    }
    this.canvas = cv;
    this.bones = [];        // [parent body group, body group, driving joint] for the skeleton and its picking
    el.appendChild(cv);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.01, 50);
    this.camera.up.set(0, 0, 1);                                     // MuJoCo models are z-up
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x777777, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 2.0);
    sun.position.set(2, -3, 4);
    this.scene.add(sun);
    const grid = new THREE.GridHelper(4, 16, 0x888888, 0x888888);
    grid.rotation.x = Math.PI / 2;
    grid.material.opacity = 0.35;
    grid.material.transparent = true;
    this.scene.add(grid);
    this.controls = new OrbitControls(this.camera, cv);
    this.controls.enableDamping = true;
    new ResizeObserver(() => this.resize()).observe(el);
    this.resize();
    const ray = new THREE.Raycaster(), p = new THREE.Vector2();
    let down = null;
    cv.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    cv.addEventListener('pointerup', (e) => {                        // a click, not the end of an orbit drag
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4 || !this.root) return;
      const b = cv.getBoundingClientRect();
      if (this.flat) {                                               // nearest joint dot within 16 px
        const near = this.bones.filter((x) => x[2]).map((x) => [Math.hypot(x.sx - (e.clientX - b.left), x.sy - (e.clientY - b.top)), x[2]])
          .sort((u, v) => u[0] - v[0])[0];
        if (near && near[0] < 16) onPick(near[1]);
        return;
      }
      p.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
      ray.setFromCamera(p, this.camera);
      const hit = ray.intersectObject(this.root, true)[0];
      if (hit && hit.object.userData.joint) onPick(hit.object.userData.joint);
    });
    const loop = () => { this.frame(); requestAnimationFrame(loop); };
    r ? r.setAnimationLoop(() => this.frame()) : loop();
  }

  resize() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    if (this.flat) Object.assign(this.canvas, { width: w, height: h });
    else this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  async load(name) {
    const [model, buf] = await Promise.all([
      fetch(`models/${name}/model.json`).then((x) => { if (!x.ok) throw new Error(`models/${name}: ${x.status}`); return x.json(); }),
      this.flat ? null : fetch(`models/${name}/model.bin`).then((x) => x.arrayBuffer())]);
    if (this.root) this.scene.remove(this.root);
    this.root = new THREE.Group();
    this.joints = {};
    this.selected = null;
    this.bones = [];
    const geo = {};
    for (const [k, m] of Object.entries(this.flat ? {} : model.meshes)) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf, m.v0 * 12, m.nv * 3), 3));
      g.setIndex(new THREE.BufferAttribute(new Uint32Array(buf, model.nv * 12 + m.f0 * 12, m.nf * 3), 1));
      g.computeVertexNormals();
      geo[k] = g;
    }
    const inner = [], owner = [];                                    // per body: container group, driving joint
    model.bodies.forEach((b, i) => {
      const body = new THREE.Group();
      body.position.fromArray(b.pos);
      body.quaternion.copy(quat(b.quat));
      (b.parent < 0 ? this.root : inner[b.parent]).add(body);
      if (b.parent >= 0) this.bones.push([inner[b.parent], body, b.joint?.name]);
      let box = body, joint = b.parent < 0 ? null : owner[b.parent];
      if (b.joint) {                                                 // rotate about the joint anchor, in the body frame
        const pivot = new THREE.Group();
        pivot.position.fromArray(b.joint.anchor);
        box = new THREE.Group();
        box.position.fromArray(b.joint.anchor).negate();
        body.add(pivot);
        pivot.add(box);
        joint = b.joint.name;
        this.joints[joint] = { group: pivot, axis: new THREE.Vector3(...b.joint.axis).normalize(), q: 0, target: 0, meshes: [] };
      }
      inner[i] = box;
      owner[i] = joint;
      for (const g of this.flat ? [] : b.geoms) {
        const base = new THREE.Color(g.rgba[0], g.rgba[1], g.rgba[2]);
        const mesh = new THREE.Mesh(geo[g.mesh], new THREE.MeshStandardMaterial({ color: base, roughness: 0.55, metalness: 0.2 }));
        mesh.position.fromArray(g.pos);
        mesh.quaternion.copy(quat(g.quat));
        mesh.userData = { joint, base };
        box.add(mesh);
        if (joint) this.joints[joint].meshes.push(mesh);
      }
    });
    this.scene.add(this.root);
    const bb = new THREE.Box3(), v = new THREE.Vector3();
    this.root.updateMatrixWorld(true);
    if (this.flat) this.root.traverse((o) => bb.expandByPoint(v.setFromMatrixPosition(o.matrixWorld)));
    else bb.setFromObject(this.root);
    const c = bb.getCenter(new THREE.Vector3());
    const d = bb.getSize(new THREE.Vector3()).length();
    this.controls.target.copy(c);
    this.camera.position.set(c.x + d * 1.3, c.y - d * 1.1, c.z + d * 0.4);
  }

  setPose(q) {              // { jointName: rad }
    for (const [n, v] of Object.entries(q)) if (this.joints[n] && Number.isFinite(v)) this.joints[n].target = v;
  }

  setConditions(cond) {     // { jointName: 'normal' | 'watch' | 'alert' | 'fault' }
    this.cond = cond;
    this.paint();
  }

  select(name) {
    this.selected = name;
    this.paint();
  }

  paint() {
    for (const [n, j] of Object.entries(this.joints)) {
      const c = COND[(this.cond || {})[n]];
      for (const m of j.meshes) {
        m.material.color.copy(c ? new THREE.Color(c) : m.userData.base);
        const glow = n === this.selected && !c;                      // a condition colour is never tinted
        m.material.emissive.setHex(glow ? SELECT : 0x000000);
        m.material.emissiveIntensity = glow ? 0.6 : 0;
      }
    }
  }

  frame() {
    for (const j of Object.values(this.joints)) {                    // ease towards the latest twin state (polled at a few Hz)
      j.q += (j.target - j.q) * 0.25;
      j.group.quaternion.setFromAxisAngle(j.axis, j.q);
    }
    this.controls.update();
    if (this.flat) this.draw();
    else this.renderer.render(this.scene, this.camera);
  }

  draw() {                  // skeleton: one segment per body, a dot per joint, coloured like the 3D links
    const g = this.canvas.getContext('2d'), w = this.canvas.width, h = this.canvas.height, v = new THREE.Vector3();
    const ink = getComputedStyle(this.el).color, hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
    const at = (o) => { v.setFromMatrixPosition(o.matrixWorld).project(this.camera); return [(v.x + 1) * w / 2, (1 - v.y) * h / 2]; };
    this.scene.updateMatrixWorld();
    this.camera.updateMatrixWorld();
    g.clearRect(0, 0, w, h);
    g.lineCap = 'round';
    for (const b of this.bones) {
      const [x0, y0] = at(b[0]), [x1, y1] = at(b[1]), c = COND[(this.cond || {})[b[2]]];
      Object.assign(b, { sx: x1, sy: y1 });
      g.strokeStyle = g.fillStyle = c ? hex(c) : b[2] === this.selected && b[2] ? hex(SELECT) : ink;
      g.lineWidth = c || (b[2] && b[2] === this.selected) ? 7 : 4;
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      if (b[2]) { g.beginPath(); g.arc(x1, y1, 5, 0, 7); g.fill(); }
    }
  }
}
