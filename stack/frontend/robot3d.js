// 3D robot view: kinematic tree from scripts/export-robot-model.py (model.json + model.bin), posed by joint name.
// Links take their joint's PHM condition colour (alert / fault pulse), joints with a condition or the selection get
// a floating label, and the camera can fly to a joint. Without WebGL the same tree is drawn as a 2D skeleton.
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';

const COND = { watch: 0xf2b600, alert: 0xff4f00, fault: 0xd0021b };  // normal keeps the model's own colour
const SELECT = 0x1f6feb;
const quat = (q) => new THREE.Quaternion(q[1], q[2], q[3], q[0]);    // MuJoCo (w, x, y, z) -> three (x, y, z, w)
const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;

export class Robot3D {
  constructor(el, labels, onPick) {
    this.el = el;
    this.labelEl = labels;
    this.joints = {};       // joint name -> { group, axis, q, target, meshes }
    this.selected = null;
    this.cond = {};
    this.info = {};         // joint name -> label text
    this.tags = {};         // joint name -> label element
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
    el.prepend(cv);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.01, 50);
    this.camera.up.set(0, 0, 1);                                     // MuJoCo models are z-up
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x777777, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 2.0);
    sun.position.set(2, -3, 4);
    this.scene.add(sun);
    const grid = new THREE.GridHelper(4, 16, 0xa9b2bd, 0xcdd3da);
    grid.rotation.x = Math.PI / 2;
    grid.material.opacity = 0.6;
    grid.material.transparent = true;
    this.scene.add(grid);
    this.controls = new OrbitControls(this.camera, cv);
    this.controls.enableDamping = true;
    new ResizeObserver(() => this.resize()).observe(el);
    this.resize();
    const ray = new THREE.Raycaster(), p = new THREE.Vector2();
    const pick = (e) => {
      const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
      if (this.flat) {                                               // nearest joint dot within 16 px
        const near = this.bones.filter((k) => k[2]).map((k) => [Math.hypot(k.sx - x, k.sy - y), k[2]]).sort((u, v) => u[0] - v[0])[0];
        return near && near[0] < 16 ? near[1] : null;
      }
      p.set((x / b.width) * 2 - 1, -(y / b.height) * 2 + 1);
      ray.setFromCamera(p, this.camera);
      return ray.intersectObject(this.root, true)[0]?.object.userData.joint || null;
    };
    let down = null;
    cv.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    cv.addEventListener('pointerup', (e) => {                        // a click, not the end of an orbit drag
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4 || !this.root) return;
      const j = pick(e);
      if (j) onPick(j);
    });
    cv.addEventListener('dblclick', (e) => { const j = this.root && pick(e); if (j) this.focus(j); });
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
    Object.assign(this, { joints: {}, selected: null, bones: [], cond: {}, info: {} });
    this.labelEl.innerHTML = '';
    this.tags = {};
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
    this.size = bb.getSize(new THREE.Vector3()).length();
    this.home = [c.clone(), new THREE.Vector3(c.x + this.size * 1.3, c.y - this.size * 1.1, c.z + this.size * 0.4)];
    this.fly = null;
    this.controls.target.copy(this.home[0]);
    this.camera.position.copy(this.home[1]);
  }

  setPose(q) {              // { jointName: rad }
    for (const [n, v] of Object.entries(q)) if (this.joints[n] && Number.isFinite(v)) this.joints[n].target = v;
  }

  setConditions(cond, info) {  // { jointName: condition }, { jointName: label text }
    this.cond = cond;
    this.info = info || {};
    this.paint();
  }

  select(name) {
    this.selected = name;
    this.paint();
  }

  // Fly the camera to a joint (closer view, same direction), or back to the whole robot with reset().
  focus(name) {
    const j = this.joints[name];
    if (!j) return;
    const to = j.group.getWorldPosition(new THREE.Vector3());
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    this.flyTo(to, to.clone().add(dir.multiplyScalar(this.size * 0.45)));
  }

  reset() { if (this.home) this.flyTo(...this.home); }

  flyTo(target, pos) {
    this.fly = { t: performance.now(), a: [this.controls.target.clone(), this.camera.position.clone()], b: [target.clone(), pos.clone()] };
  }

  paint() {
    if (this.flat) return;
    for (const [n, j] of Object.entries(this.joints)) {
      const c = COND[this.cond[n]];
      for (const m of j.meshes) {
        m.material.color.copy(c ? new THREE.Color(c) : m.userData.base);
        const glow = n === this.selected && !c;                      // a condition colour is never tinted
        m.material.emissive.setHex(glow ? SELECT : c || 0);
        m.material.emissiveIntensity = glow ? 0.6 : 0;
      }
    }
  }

  frame() {
    if (!this.el.clientWidth) return;                 // hidden tab or page: nothing to draw
    const now = performance.now();
    for (const j of Object.values(this.joints)) {                    // ease towards the latest twin state
      j.q += (j.target - j.q) * 0.25;
      j.group.quaternion.setFromAxisAngle(j.axis, j.q);
    }
    if (this.fly) {
      const k = Math.min(1, (now - this.fly.t) / 700), e = k * k * (3 - 2 * k);
      this.controls.target.lerpVectors(this.fly.a[0], this.fly.b[0], e);
      this.camera.position.lerpVectors(this.fly.a[1], this.fly.b[1], e);
      if (k === 1) this.fly = null;
    }
    const pulse = 0.25 + 0.25 * Math.sin(now / 160);                // alert / fault links pulse
    if (!this.flat) {
      for (const [n, j] of Object.entries(this.joints)) {
        if (this.cond[n] !== 'alert' && this.cond[n] !== 'fault') continue;
        for (const m of j.meshes) m.material.emissiveIntensity = pulse;
      }
    }
    this.controls.update();
    if (this.flat) this.draw(pulse);
    else this.renderer.render(this.scene, this.camera);
    this.labels();
  }

  // HTML labels next to the selected joint and the (at most 5) worst joints that have a condition.
  labels() {
    const w = this.el.clientWidth, h = this.el.clientHeight, v = new THREE.Vector3(), rank = { fault: 3, alert: 2, watch: 1 };
    const want = Object.keys(this.joints).filter((n) => rank[this.cond[n]]).sort((a, b) => rank[this.cond[b]] - rank[this.cond[a]]).slice(0, 5);
    if (this.selected && this.joints[this.selected] && !want.includes(this.selected)) want.push(this.selected);
    for (const n of Object.keys(this.tags)) if (!want.includes(n)) { this.tags[n].remove(); delete this.tags[n]; }
    for (const n of want) {
      const el = this.tags[n] || (this.tags[n] = Object.assign(document.createElement('div'), { className: 'tag3d' }));
      if (!el.parentNode) this.labelEl.append(el);
      el.className = `tag3d ${this.cond[n] || ''}${n === this.selected ? ' sel' : ''}`;
      if (el.textContent !== (this.info[n] || n)) el.textContent = this.info[n] || n;
      this.joints[n].group.getWorldPosition(v).project(this.camera);
      el.hidden = v.z > 1;
      el.style.transform = `translate(${((v.x + 1) * w) / 2 + 10}px, ${((1 - v.y) * h) / 2 - 10}px)`;
    }
  }

  draw(pulse) {             // skeleton: one segment per body, a dot per joint, coloured like the 3D links
    const g = this.canvas.getContext('2d'), w = this.canvas.width, h = this.canvas.height, v = new THREE.Vector3();
    const ink = getComputedStyle(this.el).color;
    const at = (o) => { v.setFromMatrixPosition(o.matrixWorld).project(this.camera); return [(v.x + 1) * w / 2, (1 - v.y) * h / 2]; };
    this.scene.updateMatrixWorld();
    this.camera.updateMatrixWorld();
    g.clearRect(0, 0, w, h);
    g.lineCap = 'round';
    for (const b of this.bones) {
      const [x0, y0] = at(b[0]), [x1, y1] = at(b[1]), cn = this.cond[b[2]], c = COND[cn], sel = b[2] && b[2] === this.selected;
      Object.assign(b, { sx: x1, sy: y1 });
      g.globalAlpha = cn === 'alert' || cn === 'fault' ? 0.5 + pulse * 2 : 1;
      g.strokeStyle = g.fillStyle = c ? hex(c) : sel ? hex(SELECT) : ink;
      g.lineWidth = c || sel ? 7 : 4;
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      if (b[2]) { g.beginPath(); g.arc(x1, y1, 5, 0, 7); g.fill(); }
    }
    g.globalAlpha = 1;
  }
}
