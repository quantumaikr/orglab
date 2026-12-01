// Realistic office layer.
// Humans are GPU-instanced: one InstancedMesh per body part for the whole crowd (≈18 draw calls for 240 people),
// driven by a light CPU skeleton per person (walk / sit / type / nod / head-down / raise hand / gesture / carry paper).
// Static furniture is merged per material by bake() so a whole office floor costs a few dozen draw calls.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const ease = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const SKIN = ["#f1c9a5", "#e8b893", "#d9a47f", "#f5d5b8", "#c98f6a"];
const HAIR = ["#1f1a17", "#2b211b", "#3a2a20", "#121212", "#4a3628", "#6b6b6b"];
const PANTS = ["#2b3340", "#3b3f46", "#1f2a37", "#4a4038", "#2f3a2f"];

// ---------------- body part geometry (pivot-relative) ----------------
const PART = {
  thighL: [new THREE.CapsuleGeometry(0.09, 0.3, 3, 8).translate(0, -0.22, 0), "pants"],
  thighR: [null, "pants"],
  shinL: [new THREE.CapsuleGeometry(0.075, 0.3, 3, 8).translate(0, -0.2, 0), "pants"],
  shinR: [null, "pants"],
  footL: [new RoundedBoxGeometry(0.12, 0.07, 0.24, 2, 0.03).translate(0, -0.4, 0.05), "shoe"],
  footR: [null, "shoe"],
  torso: [new RoundedBoxGeometry(0.44, 0.6, 0.25, 2, 0.1), "shirt"],
  neck: [new THREE.CylinderGeometry(0.055, 0.06, 0.1, 10), "skin"],
  head: [new THREE.SphereGeometry(0.15, 14, 10), "skin"],
  hair: [new THREE.SphereGeometry(0.158, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.55), "hair"],
  armL: [new THREE.CapsuleGeometry(0.06, 0.48, 3, 7).translate(0, -0.3, 0), "shirt"],
  armR: [null, "shirt"],
  handL: [new THREE.SphereGeometry(0.06, 8, 6).translate(0, -0.6, 0), "skin"],
  handR: [null, "skin"],
  paper: [new THREE.BoxGeometry(0.22, 0.3, 0.01).translate(0, -0.66, 0.08), "paper"],
  ring: [new THREE.RingGeometry(0.34, 0.42, 40).rotateX(-Math.PI / 2), "ring"],
};
for (const k of ["thigh", "shin", "foot", "arm", "hand"]) PART[k + "R"][0] = PART[k + "L"][0];

const MAT = {};
const mat = (c, o = {}) => (MAT[c + JSON.stringify(o)] ||= new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, metalness: 0.02, ...o }));
const WHITE = new THREE.Color("#ffffff");
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

export class Humans {
  constructor(world, people) {
    this.w = world;
    this.people = people;
    const n = people.length;
    this.idx = Object.fromEntries(people.map((p, i) => [p.id, i]));
    this.pos = people.map(() => new THREE.Vector3());
    this.path = people.map(() => []);          // queued waypoints
    this.from = people.map(() => new THREE.Vector3());
    this.to = people.map(() => new THREE.Vector3());
    this.k = new Float32Array(n).fill(1);
    this.dur = new Float32Array(n).fill(1);
    this.delay = new Float32Array(n);
    this.face = new Float32Array(n);
    this.endFace = people.map(() => null);
    this.seat = people.map(() => false);
    this.seatNext = people.map(() => false);
    this.glow = new Float32Array(n);
    this.pose = people.map(() => "idle");       // idle | type | nod | down | raise | gesture
    this.carry = people.map(() => false);
    this.hidden = people.map(() => false);
    this.root = new THREE.Group();
    world.scene.add(this.root);
    // instanced parts
    this.meshes = {};
    const colors = { shirt: [], pants: [], skin: [], hair: [], shoe: [], paper: [], ring: [] };
    people.forEach((p, i) => {
      const hs = [...(p.id + (p.name || ""))].reduce((a, c) => a + c.charCodeAt(0), 0);
      colors.shirt.push(new THREE.Color(p.color || "#7aa2d6"));
      colors.pants.push(new THREE.Color(PANTS[hs % PANTS.length]));
      colors.skin.push(new THREE.Color(SKIN[hs % SKIN.length]));
      colors.hair.push(new THREE.Color((p.age || 40) >= 52 && hs % 3 === 0 ? "#8d8d8d" : HAIR[hs % HAIR.length]));
      colors.shoe.push(new THREE.Color("#1b1b1f"));
      colors.paper.push(new THREE.Color("#ffffff"));
      colors.ring.push(new THREE.Color(p.color || "#7dd3fc"));
    });
    this.baseShirt = colors.shirt.map((c) => c.clone());
    for (const [name, [geo, ckey]] of Object.entries(PART)) {
      const m = ckey === "ring"
        ? new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.7, depthWrite: false })
        : new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: ckey === "skin" ? 0.6 : ckey === "hair" ? 0.9 : 0.75, metalness: 0.02 });
      const im = new THREE.InstancedMesh(geo, m, n);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      colors[ckey].forEach((c, i) => im.setColorAt(i, c));
      im.castShadow = ckey !== "ring";
      im.frustumCulled = false;
      im.userData.ckey = ckey;
      this.root.add(im);
      this.meshes[name] = im;
    }
    // per-person skeleton of plain Object3D anchors (never rendered)
    this.sk = people.map((p, i) => this._skeleton(p));
    this.t0 = 0;
    world.updaters.push((t) => this.root.visible && this.update(t));
  }

  _skeleton(p) {
    const O = () => new THREE.Object3D();
    const g = O(), hip = O(); hip.position.y = 0.9; g.add(hip);
    const s = { g, hip };
    for (const side of ["L", "R"]) {
      const leg = O(); leg.position.x = side === "L" ? -0.1 : 0.1; hip.add(leg);
      const knee = O(); knee.position.y = -0.44; leg.add(knee);
      const arm = O(); arm.position.set(side === "L" ? -0.27 : 0.27, 0.58, 0); hip.add(arm);
      s["leg" + side] = leg; s["knee" + side] = knee; s["armJ" + side] = arm;
      s["thigh" + side] = leg; s["shin" + side] = knee; s["foot" + side] = knee; s["arm" + side] = arm; s["hand" + side] = arm;
    }
    s.paper = s.armR;
    const at = (y) => { const o = O(); o.position.y = y; hip.add(o); return o; };
    s.torso = at(0.33); s.neck = at(0.68);
    s.headJ = at(0.84); s.head = s.headJ;
    s.hair = O(); s.hair.position.y = 0.02; s.hair.rotation.x = -0.25; s.headJ.add(s.hair);
    s.ring = O(); s.ring.position.y = 0.02; g.add(s.ring);
    const hs = [...(p.id + (p.name || ""))].reduce((a, c) => a + c.charCodeAt(0), 0);
    g.scale.setScalar((p.gender === "여" ? 0.93 : 1.0) * (0.97 + ((hs % 7) - 3) * 0.012));
    s.ph = (hs % 100) / 15;
    return s;
  }

  // ---- API ----
  place(i, v, face = 0, seated = false) {
    this.pos[i].copy(v); this.from[i].copy(v); this.to[i].copy(v); this.k[i] = 1; this.face[i] = face;
    this.seat[i] = this.seatNext[i] = seated; this.path[i] = []; this.hidden[i] = v.y < -1;
  }

  moveTo(i, v, dur = 2.4, delay = 0, face, seated = false) { this.moveVia(i, [v], dur, delay, face, seated); }

  moveVia(i, pts, dur = 2.4, delay = 0, face, seated = false) {
    this.path[i] = pts.map((p) => p.clone());
    this.delay[i] = delay; this.endFace[i] = face ?? null; this.seat[i] = false; this.seatNext[i] = seated; this.minDur = dur;
    this._next(i);
  }

  _next(i) {
    const v = this.path[i].shift();
    if (!v) return false;
    this.from[i].copy(this.pos[i]); this.to[i].copy(v); this.k[i] = 0;
    const d = this.from[i].distanceTo(v);
    this.dur[i] = this.path[i].length ? Math.max(0.3, d / 3.2) : Math.min(7, Math.max(this.minDur || 1, d / 3.2));
    return true;
  }

  settle() {
    for (let i = 0; i < this.people.length; i++) {
      if (this.k[i] < 1 || this.path[i].length) {
        const last = this.path[i].length ? this.path[i][this.path[i].length - 1] : this.to[i];
        this.pos[i].copy(last); this.path[i] = []; this.k[i] = 1; this.delay[i] = 0;
        this.seat[i] = this.seatNext[i]; if (this.endFace[i] != null) this.face[i] = this.endFace[i];
      }
    }
  }

  recolor(i, color) { this.baseShirt[i].set(color); this.meshes.ring.setColorAt(i, new THREE.Color(color)); this.meshes.ring.instanceColor.needsUpdate = true; }
  setGlow(id, g) { const i = this.idx[id]; if (i !== undefined) this.glow[i] = g; }
  clearGlow() { this.glow.fill(0); }
  setPose(id, pose) { const i = typeof id === "number" ? id : this.idx[id]; if (i !== undefined) this.pose[i] = pose; }
  clearPoses(except = "type") { this.pose = this.pose.map((p) => (p === except ? p : "idle")); }
  setCarry(id, c) { const i = typeof id === "number" ? id : this.idx[id]; if (i !== undefined) this.carry[i] = c; }
  setVisible(v) { this.root.visible = v; }
  busy(i) { return this.k[i] < 1 || this.path[i].length > 0 || this.delay[i] > 0; }

  update(t) {
    const dt = Math.min(0.05, t - this.t0); this.t0 = t;
    const M = this.meshes, tmp = new THREE.Color();
    for (let i = 0; i < this.people.length; i++) {
      const S = this.sk[i];
      let walking = false;
      if (this.k[i] < 1) {
        if (this.delay[i] > 0) this.delay[i] -= dt;
        else {
          this.k[i] = Math.min(1, this.k[i] + dt / this.dur[i]);
          const e = this.path[i].length ? this.k[i] : ease(this.k[i]);
          this.pos[i].lerpVectors(this.from[i], this.to[i], e);
          const dx = this.to[i].x - this.from[i].x, dz = this.to[i].z - this.from[i].z;
          if (Math.abs(dx) + Math.abs(dz) > 0.01) this.face[i] = Math.atan2(dx, dz);
          walking = this.k[i] < 0.97 || this.path[i].length > 0;
          if (this.k[i] >= 1 && !this._next(i)) {
            this.seat[i] = this.seatNext[i];
            if (this.endFace[i] != null) this.face[i] = this.endFace[i];
          }
        }
      }
      this.hidden[i] = this.pos[i].y < -1;
      const ph = S.ph, seated = this.seat[i], pose = this.pose[i], talk = this.glow[i] > 0;
      const sw = walking ? Math.sin(t * 9 + ph) * 0.55 : 0;
      S.legL.rotation.x = seated ? -1.5 : sw;
      S.legR.rotation.x = seated ? -1.5 : -sw;
      S.kneeL.rotation.x = seated ? 1.5 : Math.max(0, -sw) * 0.9;
      S.kneeR.rotation.x = seated ? 1.5 : Math.max(0, sw) * 0.9;
      let aL = seated ? -0.75 : -sw * 0.8, aR = seated ? -0.75 : sw * 0.8, zR = 0, zL = 0;
      let headX = 0, headY = Math.sin(t * 0.4 + ph) * 0.12, spine = 0;
      if (walking && this.carry[i]) aR = -0.9;
      if (pose === "type" && seated && !talk) { aL = -1.05 + Math.sin(t * 14 + ph) * 0.06; aR = -1.05 + Math.sin(t * 13 + ph + 1) * 0.06; headX = 0.18; headY = 0; }
      if (pose === "nod") { headX = 0.12 + Math.max(0, Math.sin(t * 6 + ph)) * 0.28; }
      if (pose === "down") { headX = 0.5; spine = 0.12; aL = aR = seated ? -0.35 : -0.1; }
      if (pose === "raise") { aR = -2.9; zR = -0.15; }
      if (talk) { const g = Math.sin(t * 7) * 0.25; aR = -1.0 - Math.abs(g); zR = -0.3 - Math.abs(g) * 0.4; aL = -0.85 + g * 0.3; headY = Math.sin(t * 2) * 0.2; headX = -0.05; }
      S.armJL.rotation.set(aL, 0, zL);
      S.armJR.rotation.set(aR, 0, zR);
      S.headJ.rotation.set(headX, headY, 0);
      S.hip.rotation.x = spine;
      S.hip.position.y = seated ? 0.5 : 0.9 + (walking ? Math.abs(Math.sin(t * 9 + ph)) * 0.04 : Math.sin(t * 1.4 + ph) * 0.006);
      S.g.position.copy(this.pos[i]);
      S.g.rotation.y = this.face[i];
      const ringScale = talk ? 1 + Math.sin(t * 6) * 0.08 : 0;
      S.ring.scale.setScalar(ringScale || 1e-4);
      S.g.updateMatrixWorld(true);
      for (const name in M) {
        const node = S[name];
        if (this.hidden[i] || (name === "paper" && !this.carry[i]) || (name === "ring" && !talk)) M[name].setMatrixAt(i, ZERO);
        else M[name].setMatrixAt(i, node.matrixWorld);
      }
      tmp.copy(this.baseShirt[i]);
      if (talk) tmp.lerp(WHITE, 0.25);
      M.torso.setColorAt(i, tmp); M.armL.setColorAt(i, tmp); M.armR.setColorAt(i, tmp);
    }
    for (const name in M) M[name].instanceMatrix.needsUpdate = true;
    M.torso.instanceColor.needsUpdate = M.armL.instanceColor.needsUpdate = M.armR.instanceColor.needsUpdate = true;
  }
}

// ---------------- materials & textures ----------------
function woodTexture() {
  const c = document.createElement("canvas"); c.width = 512; c.height = 512;
  const x = c.getContext("2d");
  for (let r = 0; r < 16; r++) {
    const base = 196 + Math.random() * 22;
    x.fillStyle = `rgb(${base},${base * 0.84},${base * 0.66})`;
    x.fillRect(0, r * 32, 512, 32);
    x.fillStyle = "rgba(90,60,30,.08)";
    for (let k = 0; k < 18; k++) x.fillRect(Math.random() * 512, r * 32 + Math.random() * 32, 40 + Math.random() * 120, 1);
    x.fillStyle = "rgba(60,40,20,.18)"; x.fillRect(0, r * 32, 512, 1);
    x.fillRect(((r * 137) % 512), r * 32, 1, 32);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 10); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function officeLights(world) {
  const r = world.renderer;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  const pm = new THREE.PMREMGenerator(r);
  const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  const grp = new THREE.Group();
  const sun = new THREE.DirectionalLight("#ffe9cc", 1.9);
  sun.position.set(-30, 55, 25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 40, bottom: -40, near: 1, far: 140 });
  sun.shadow.bias = -0.0004; sun.shadow.radius = 4;
  grp.add(sun);
  grp.add(new THREE.HemisphereLight("#fff6ea", "#8f7a62", 0.35));
  return { group: grp, env, sun };
}

export function floorPlane(w = 90, d = 64) {
  const f = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.75, metalness: 0 }));
  f.rotation.x = -Math.PI / 2; f.receiveShadow = true;
  f.userData.keep = true;
  return f;
}

const GEO = {};
const rbox = (w, h, d) => (GEO[`${w}|${h}|${d}`] ||= new RoundedBoxGeometry(w, h, d, 1, Math.min(w, h, d) * 0.12));
const box = (w, h, d, c, o = {}) => { const m = new THREE.Mesh(rbox(w, h, d), mat(c, o)); m.castShadow = m.receiveShadow = true; return m; };
const cyl = (a, b, h, s) => (GEO[`c${a}|${b}|${h}|${s}`] ||= new THREE.CylinderGeometry(a, b, h, s));

export function desk(withMonitor = true, accent = "#4b5563") {
  const g = new THREE.Group();
  const top = box(1.5, 0.05, 0.75, "#f4efe6"); top.position.y = 0.74; g.add(top);
  for (const [x, z] of [[-0.68, -0.32], [0.68, -0.32], [-0.68, 0.32], [0.68, 0.32]]) { const l = box(0.04, 0.72, 0.04, "#6b7280"); l.position.set(x, 0.37, z); g.add(l); }
  if (withMonitor) {
    const mon = box(0.62, 0.38, 0.03, "#111827"); mon.position.set(0, 1.08, -0.22); g.add(mon);
    const scr = new THREE.Mesh(GEO.scr ||= new THREE.PlaneGeometry(0.56, 0.32), mat("#0b1220", { emissive: accent, emissiveIntensity: 0.55 }));
    scr.position.set(0, 1.08, -0.203); g.add(scr);
    const st = box(0.05, 0.2, 0.05, "#374151"); st.position.set(0, 0.86, -0.24); g.add(st);
    const kb = box(0.42, 0.02, 0.14, "#e5e7eb"); kb.position.set(0, 0.775, 0.05); g.add(kb);
    const mug = new THREE.Mesh(cyl(0.04, 0.035, 0.09, 12), mat("#e7e1d6")); mug.position.set(0.5, 0.81, 0.1); g.add(mug);
  }
  return g;
}

export function chair(color = "#374151") {
  const g = new THREE.Group();
  const seat = box(0.48, 0.07, 0.46, color); seat.position.y = 0.47; g.add(seat);
  const back = box(0.46, 0.5, 0.06, color); back.position.set(0, 0.76, 0.21); g.add(back);
  const post = box(0.05, 0.4, 0.05, "#9ca3af"); post.position.y = 0.24; g.add(post);
  const base = new THREE.Mesh(cyl(0.28, 0.28, 0.04, 16), mat("#4b5563")); base.position.y = 0.03; g.add(base);
  return g;
}

export function plant(h = 1.2) {
  const g = new THREE.Group();
  const pot = new THREE.Mesh(cyl(0.22, 0.17, 0.36, 18), mat("#e7e1d6")); pot.position.y = 0.18; pot.castShadow = true; g.add(pot);
  const leafM = mat("#3f7d4a", { roughness: 0.6 }), leafM2 = mat("#5a9a5c", { roughness: 0.6 });
  const leaf = GEO.leaf ||= new THREE.SphereGeometry(0.28, 6, 5);
  for (let i = 0; i < 9; i++) {
    const l = new THREE.Mesh(leaf, i % 2 ? leafM : leafM2);
    l.scale.set(1, 0.55, 0.45).multiplyScalar(0.85 + Math.random() * 0.4);
    const a = (i / 9) * Math.PI * 2;
    l.position.set(Math.cos(a) * 0.2, 0.45 + (i / 9) * h * 0.8, Math.sin(a) * 0.2);
    l.rotation.set(Math.random(), a, 0.6);
    l.castShadow = true; g.add(l);
  }
  return g;
}

export function roundTable(r = 1.05, top = "#c8a27a", accent) {
  const g = new THREE.Group();
  const t = new THREE.Mesh(cyl(r, r, 0.06, 28), mat(top, { roughness: 0.45 })); t.position.y = 0.74; t.castShadow = t.receiveShadow = true; g.add(t);
  const leg = new THREE.Mesh(cyl(0.08, 0.3, 0.72, 16), mat("#6b5a48")); leg.position.y = 0.36; leg.castShadow = true; g.add(leg);
  if (accent) {
    const band = new THREE.Mesh(GEO[`band${r}`] ||= new THREE.TorusGeometry(r + 0.005, 0.025, 6, 60), mat(accent, { emissive: accent, emissiveIntensity: 0.6 }));
    band.rotation.x = Math.PI / 2; band.position.y = 0.745; g.add(band);
  }
  return g;
}

export function partition(len, h = 1.25, color = "#e9e3d8") {
  const g = new THREE.Group();
  const wall = box(len, h * 0.62, 0.12, color); wall.position.y = h * 0.31; g.add(wall);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(len, h * 0.5, 0.03), MAT.glass ||= new THREE.MeshPhysicalMaterial({ color: "#dfeaf2", transmission: 0.6, roughness: 0.1, transparent: true, opacity: 0.35 }));
  glass.position.y = h * 0.62 + h * 0.25; g.add(glass);
  const cap = box(len, 0.04, 0.14, "#b9a78f"); cap.position.y = h * 0.62; g.add(cap);
  return g;
}

export function serverRack() {
  const g = new THREE.Group();
  const b = box(0.8, 2.1, 0.9, "#1f2329", { metalness: 0.5, roughness: 0.35 }); b.position.y = 1.05; g.add(b);
  const leds = [];
  for (let i = 0; i < 10; i++) {
    const s = box(0.7, 0.12, 0.02, "#2b3038"); s.position.set(0, 0.25 + i * 0.18, 0.46); g.add(s);
    const led = new THREE.Mesh(GEO.led ||= new THREE.BoxGeometry(0.04, 0.03, 0.01), new THREE.MeshBasicMaterial({ color: i % 3 ? "#22c55e" : "#38bdf8" }));
    led.position.set(0.28, 0.25 + i * 0.18, 0.475); led.userData.dynamic = true; g.add(led); leds.push(led);
  }
  g.userData.leds = leds;
  return g;
}

export function whiteboard() {
  const g = new THREE.Group();
  const c = document.createElement("canvas"); c.width = 512; c.height = 300;
  const x = c.getContext("2d"); x.fillStyle = "#fbfbf8"; x.fillRect(0, 0, 512, 300);
  x.strokeStyle = "#2563eb"; x.lineWidth = 4;
  [[40, 40, 130, 60], [220, 40, 130, 60], [130, 170, 130, 60], [340, 170, 130, 60]].forEach(([a, b, w, h]) => x.strokeRect(a, b, w, h));
  x.strokeStyle = "#ef4444"; x.beginPath(); x.moveTo(170, 100); x.lineTo(195, 170); x.moveTo(285, 100); x.lineTo(240, 170); x.moveTo(350, 70); x.lineTo(405, 170); x.stroke();
  x.fillStyle = "#111"; x.font = "bold 22px sans-serif"; x.fillText("Agent", 62, 76); x.fillText("RAG", 258, 76); x.fillText("Eval", 168, 206); x.fillText("Deploy", 368, 206);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const frame = box(2.5, 1.5, 0.05, "#d1d5db"); frame.position.y = 1.55; g.add(frame);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.4), new THREE.MeshStandardMaterial({ map: t, roughness: 0.4 }));
  face.position.set(0, 1.55, 0.03); g.add(face);
  for (const x2 of [-1.1, 1.1]) { const l = box(0.05, 1.0, 0.05, "#9ca3af"); l.position.set(x2, 0.5, 0); g.add(l); }
  return g;
}

export function bulletinBoard(title = "제안 게시판") {
  const g = new THREE.Group();
  const c = document.createElement("canvas"); c.width = 512; c.height = 320;
  const x = c.getContext("2d"); x.fillStyle = "#b8865b"; x.fillRect(0, 0, 512, 320);
  x.fillStyle = "#2b1d12"; x.font = "bold 34px sans-serif"; x.fillText(title, 24, 46);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.9), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }));
  face.position.set(0, 1.55, 0.04); face.userData.keep = true; g.add(face);
  const frame = box(3.15, 2.05, 0.06, "#6b4f35"); frame.position.y = 1.55; g.add(frame);
  for (const x2 of [-1.4, 1.4]) { const l = box(0.06, 0.6, 0.06, "#6b4f35"); l.position.set(x2, 0.3, 0); g.add(l); }
  g.userData.notes = [];
  g.userData.addNote = (color = "#fef9c3") => {
    const k = g.userData.notes.length;
    const n = new THREE.Mesh(GEO.note ||= new THREE.PlaneGeometry(0.34, 0.42), mat(color, { roughness: 1 }));
    n.position.set(-1.25 + (k % 8) * 0.36, 2.15 - Math.floor(k / 8) * 0.5, 0.07); n.rotation.z = (Math.random() - 0.5) * 0.15;
    n.userData.dynamic = true; g.add(n); g.userData.notes.push(n);
  };
  return g;
}

export function waterCooler() {
  const g = new THREE.Group();
  const b = box(0.4, 1.0, 0.4, "#e5e7eb"); b.position.y = 0.5; g.add(b);
  const bottle = new THREE.Mesh(cyl(0.16, 0.16, 0.42, 16), new THREE.MeshPhysicalMaterial({ color: "#93c5fd", transmission: 0.5, transparent: true, opacity: 0.7, roughness: 0.1 }));
  bottle.position.y = 1.22; g.add(bottle);
  return g;
}

export function printer() {
  const g = new THREE.Group();
  const b = box(0.9, 0.9, 0.7, "#d4d4d8"); b.position.y = 0.45; g.add(b);
  const top = box(0.8, 0.08, 0.5, "#52525b"); top.position.y = 0.94; g.add(top);
  return g;
}

export function cameraRig() {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) { const l = box(0.03, 1.3, 0.03, "#111827"); const a = (i / 3) * Math.PI * 2; l.position.set(Math.cos(a) * 0.25, 0.62, Math.sin(a) * 0.25); l.rotation.z = Math.cos(a) * 0.2; l.rotation.x = -Math.sin(a) * 0.2; g.add(l); }
  const cam = box(0.32, 0.22, 0.42, "#18181b"); cam.position.y = 1.35; g.add(cam);
  const lens = new THREE.Mesh(cyl(0.08, 0.09, 0.2, 16), mat("#27272a")); lens.rotation.x = Math.PI / 2; lens.position.set(0, 1.35, 0.3); g.add(lens);
  const soft = new THREE.Group();
  const pole = box(0.03, 1.9, 0.03, "#111827"); pole.position.y = 0.95; soft.add(pole);
  const sb = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.6, 8, 1, true), mat("#fff7ed", { emissive: "#fff1d6", emissiveIntensity: 0.9, side: THREE.DoubleSide }));
  sb.rotation.x = -Math.PI / 2 - 0.4; sb.position.set(0, 1.95, 0.2); soft.add(sb);
  soft.position.set(1.4, 0, -0.5);
  g.add(soft);
  return g;
}

export function bookshelf() {
  const g = new THREE.Group();
  const frame = box(1.6, 1.9, 0.4, "#c9a67f"); frame.position.y = 0.95; g.add(frame);
  const cols = ["#b91c1c", "#1d4ed8", "#047857", "#a16207", "#6d28d9", "#be185d"];
  for (let r = 0; r < 4; r++) for (let k = 0; k < 9; k++) {
    const b = box(0.12, 0.32, 0.28, cols[(r * 9 + k) % cols.length]); b.position.set(-0.65 + k * 0.16, 0.25 + r * 0.45, 0.1); g.add(b);
  }
  return g;
}

export function sofa(color = "#8b9cb3") {
  const g = new THREE.Group();
  const s = box(2.2, 0.45, 0.85, color); s.position.y = 0.3; g.add(s);
  const b = box(2.2, 0.55, 0.2, color); b.position.set(0, 0.65, -0.35); g.add(b);
  for (const x of [-1.05, 1.05]) { const a = box(0.18, 0.35, 0.85, color); a.position.set(x, 0.6, 0); g.add(a); }
  return g;
}

export function paperStack(n = 3) {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) { const p = box(0.36, 0.05, 0.27, i % 2 ? "#ffffff" : "#f3f4f6"); p.position.y = i * 0.055; p.rotation.y = (Math.random() - .5) * 0.3; g.add(p); }
  return g;
}

// Merge every static mesh under `group` into one mesh per material (draw calls ≈ number of materials).
export function bake(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map(), drop = [];
  group.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.dynamic || o.userData.keep || Array.isArray(o.material) || !o.material.visible) return;
    let p = o.parent, skip = false;
    while (p && p !== group) { if (p.userData.dynamic) { skip = true; break; } p = p.parent; }
    if (skip) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const key = o.material.uuid;
    if (!buckets.has(key)) buckets.set(key, { mat: o.material, geos: [], cast: false });
    const b = buckets.get(key); b.geos.push(g); b.cast ||= o.castShadow;
    drop.push(o);
  });
  drop.forEach((o) => o.parent.remove(o));
  let n = 0;
  for (const { mat: m, geos, cast } of buckets.values()) {
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, m);
    mesh.castShadow = cast; mesh.receiveShadow = true;
    group.add(mesh); n++;
  }
  return { merged: drop.length, meshes: n };
}
