// Realistic office layer: procedural humans (walk / sit), furniture, rooms, warm lighting with soft shadows.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const ease = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const SKIN = ["#f1c9a5", "#e8b893", "#d9a47f", "#f5d5b8", "#c98f6a"];
const HAIR = ["#1f1a17", "#2b211b", "#3a2a20", "#121212", "#4a3628", "#6b6b6b"];
const PANTS = ["#2b3340", "#3b3f46", "#1f2a37", "#4a4038", "#2f3a2f"];

// ---------------- shared geometry / materials ----------------
const G = {
  thigh: new THREE.CapsuleGeometry(0.09, 0.3, 4, 10).translate(0, -0.22, 0),
  shin: new THREE.CapsuleGeometry(0.075, 0.3, 4, 10).translate(0, -0.2, 0),
  foot: new RoundedBoxGeometry(0.12, 0.07, 0.24, 2, 0.03).translate(0, -0.4, 0.05),
  torso: new RoundedBoxGeometry(0.44, 0.6, 0.25, 3, 0.1),
  arm: new THREE.CapsuleGeometry(0.06, 0.48, 4, 8).translate(0, -0.3, 0),
  hand: new THREE.SphereGeometry(0.06, 10, 8).translate(0, -0.6, 0),
  head: new THREE.SphereGeometry(0.15, 20, 16),
  hair: new THREE.SphereGeometry(0.158, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
  neck: new THREE.CylinderGeometry(0.055, 0.06, 0.1, 10),
  ring: new THREE.RingGeometry(0.34, 0.42, 40).rotateX(-Math.PI / 2),
};
const MAT = {};
const mat = (c, o = {}) => (MAT[c + JSON.stringify(o)] ||= new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, metalness: 0.02, ...o }));

export class Humans {
  constructor(world, people, opts = {}) {
    this.w = world;
    this.people = people;
    this.idx = Object.fromEntries(people.map((p, i) => [p.id, i]));
    this.pos = people.map(() => new THREE.Vector3());
    this.from = people.map(() => new THREE.Vector3());
    this.to = people.map(() => new THREE.Vector3());
    this.k = people.map(() => 1);
    this.dur = people.map(() => 1);
    this.delay = people.map(() => 0);
    this.face = people.map(() => 0);
    this.seat = people.map(() => false);
    this.seatNext = people.map(() => false);
    this.glow = people.map(() => 0);
    this.root = new THREE.Group();
    world.scene.add(this.root);
    this.figs = people.map((p, i) => this._make(p, i, opts));
    this.t0 = 0;
    world.updaters.push((t) => this.update(t));
  }

  _make(p, i, opts) {
    const h = (s) => [...s].reduce((a, c) => a + c.charCodeAt(0), 0);
    const hs = h(p.id + (p.name || ""));
    const fem = p.gender === "여";
    const shirt = new THREE.MeshStandardMaterial({ color: p.color || "#7aa2d6", roughness: 0.8 });
    const skin = mat(SKIN[hs % SKIN.length], { roughness: 0.6 });
    const hairM = mat((p.age || 40) >= 52 && hs % 3 === 0 ? "#8d8d8d" : HAIR[hs % HAIR.length], { roughness: 0.9 });
    const pants = mat(PANTS[hs % PANTS.length]);
    const g = new THREE.Group();
    const scale = (fem ? 0.93 : 1.0) * (0.97 + ((hs % 7) - 3) * 0.012);
    const hip = new THREE.Group(); hip.position.y = 0.9; g.add(hip);
    const legL = new THREE.Group(), legR = new THREE.Group();
    legL.position.x = -0.1; legR.position.x = 0.1;
    const knees = [];
    for (const L of [legL, legR]) {
      L.add(new THREE.Mesh(G.thigh, pants));
      const knee = new THREE.Group(); knee.position.y = -0.44; L.add(knee);
      knee.add(new THREE.Mesh(G.shin, pants)); knee.add(new THREE.Mesh(G.foot, mat("#1b1b1f")));
      knees.push(knee); hip.add(L);
    }
    const torso = new THREE.Mesh(G.torso, shirt); torso.position.y = 0.33; hip.add(torso);
    const neck = new THREE.Mesh(G.neck, skin); neck.position.y = 0.68; hip.add(neck);
    const head = new THREE.Mesh(G.head, skin); head.position.y = 0.84; hip.add(head);
    const hair = new THREE.Mesh(G.hair, hairM); hair.position.y = 0.86; hair.rotation.x = -0.25; hip.add(hair);
    if (fem && hs % 2 === 0) { const bun = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), hairM); bun.position.set(0, 0.86, -0.15); hip.add(bun); }
    const armL = new THREE.Group(), armR = new THREE.Group();
    armL.position.set(-0.27, 0.58, 0); armR.position.set(0.27, 0.58, 0);
    for (const A of [armL, armR]) { A.add(new THREE.Mesh(G.arm, shirt)); A.add(new THREE.Mesh(G.hand, skin)); hip.add(A); }
    const ring = new THREE.Mesh(G.ring, new THREE.MeshBasicMaterial({ color: p.color || "#7dd3fc", transparent: true, opacity: 0.0, depthWrite: false }));
    ring.position.y = 0.02; g.add(ring);
    g.scale.setScalar(scale);
    g.traverse((o) => { if (o.isMesh && o !== ring) { o.castShadow = true; } });
    this.root.add(g);
    return { g, hip, legL, legR, knees, armL, armR, torso, head, ring, shirt, ph: (hs % 100) / 15 };
  }

  place(i, v, face = 0, seated = false) {
    this.pos[i].copy(v); this.from[i].copy(v); this.to[i].copy(v); this.k[i] = 1; this.face[i] = face; this.seat[i] = seated; this.seatNext[i] = seated;
  }

  moveTo(i, v, dur = 2.4, delay = 0, face, seated = false) {
    this.from[i].copy(this.pos[i]); this.to[i].copy(v); this.k[i] = 0;
    this.dur[i] = Math.min(7, Math.max(dur, this.from[i].distanceTo(v) / 5)); this.delay[i] = delay;
    this._endFace = this._endFace || []; this._endFace[i] = face;
    this.seat[i] = false; this.seatNext[i] = seated;
  }

  settle() {  // jump every walker to its destination (used by the headless screenshot check)
    for (let i = 0; i < this.people.length; i++) if (this.k[i] < 1) { this.pos[i].copy(this.to[i]); this.k[i] = 1; this.seat[i] = this.seatNext[i]; if (this._endFace && this._endFace[i] !== undefined) this.face[i] = this._endFace[i]; }
  }

  setGlow(id, g) { const i = this.idx[id]; if (i !== undefined) this.glow[i] = g; }
  clearGlow() { this.glow.fill(0); }
  setVisible(v) { this.root.visible = v; }

  update(t) {
    const dt = Math.min(0.05, t - this.t0); this.t0 = t;
    for (let i = 0; i < this.people.length; i++) {
      const F = this.figs[i];
      let walking = false;
      if (this.k[i] < 1) {
        if (this.delay[i] > 0) this.delay[i] -= dt;
        else {
          this.k[i] = Math.min(1, this.k[i] + dt / this.dur[i]);
          const e = ease(this.k[i]);
          this.pos[i].lerpVectors(this.from[i], this.to[i], e);
          const dx = this.to[i].x - this.from[i].x, dz = this.to[i].z - this.from[i].z;
          if (Math.abs(dx) + Math.abs(dz) > 0.01) this.face[i] = Math.atan2(dx, dz);
          walking = this.k[i] < 0.97;
          if (this.k[i] >= 1) { this.seat[i] = this.seatNext[i]; if (this._endFace && this._endFace[i] !== undefined) this.face[i] = this._endFace[i]; }
        }
      }
      const sw = walking ? Math.sin(t * 9 + F.ph) * 0.55 : 0;
      const seated = this.seat[i];
      F.legL.rotation.x = seated ? -1.5 : sw;
      F.legR.rotation.x = seated ? -1.5 : -sw;
      F.knees[0].rotation.x = seated ? 1.5 : Math.max(0, -sw) * 0.9;
      F.knees[1].rotation.x = seated ? 1.5 : Math.max(0, sw) * 0.9;
      const talk = this.glow[i] ? Math.sin(t * 7) * 0.25 : 0;
      F.armL.rotation.x = seated ? -0.75 + talk * 0.3 : -sw * 0.8;
      F.armR.rotation.x = seated ? -0.75 - talk : sw * 0.8;
      F.armR.rotation.z = this.glow[i] ? -0.25 - Math.abs(talk) * 0.4 : 0;
      F.hip.position.y = seated ? 0.5 : 0.9 + (walking ? Math.abs(Math.sin(t * 9 + F.ph)) * 0.04 : Math.sin(t * 1.4 + F.ph) * 0.006);
      F.head.rotation.y = this.glow[i] ? Math.sin(t * 2) * 0.15 : Math.sin(t * 0.4 + F.ph) * 0.12;
      F.g.position.copy(this.pos[i]);
      F.g.rotation.y = this.face[i];
      F.ring.material.opacity = this.glow[i] ? 0.55 + Math.sin(t * 6) * 0.25 : 0;
      F.shirt.emissive?.set(this.glow[i] ? "#3a2c10" : "#000000");
    }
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
  return { group: grp, env };
}

export function floorPlane(w = 90, d = 64) {
  const f = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.75, metalness: 0 }));
  f.rotation.x = -Math.PI / 2; f.receiveShadow = true;
  return f;
}

const box = (w, h, d, c, o = {}) => { const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.15), mat(c, o)); m.castShadow = m.receiveShadow = true; return m; };

export function desk(withMonitor = true, accent = "#4b5563") {
  const g = new THREE.Group();
  const top = box(1.5, 0.05, 0.75, "#f4efe6"); top.position.y = 0.74; g.add(top);
  for (const [x, z] of [[-0.68, -0.32], [0.68, -0.32], [-0.68, 0.32], [0.68, 0.32]]) { const l = box(0.04, 0.72, 0.04, "#6b7280"); l.position.set(x, 0.37, z); g.add(l); }
  if (withMonitor) {
    const mon = box(0.62, 0.38, 0.03, "#111827"); mon.position.set(0, 1.08, -0.22); g.add(mon);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.32), new THREE.MeshStandardMaterial({ color: "#0b1220", emissive: accent, emissiveIntensity: 0.55 }));
    scr.position.set(0, 1.08, -0.203); g.add(scr);
    const st = box(0.05, 0.2, 0.05, "#374151"); st.position.set(0, 0.86, -0.24); g.add(st);
    const kb = box(0.42, 0.02, 0.14, "#e5e7eb"); kb.position.set(0, 0.775, 0.05); g.add(kb);
  }
  return g;
}

export function chair(color = "#374151") {
  const g = new THREE.Group();
  const seat = box(0.48, 0.07, 0.46, color); seat.position.y = 0.47; g.add(seat);
  const back = box(0.46, 0.5, 0.06, color); back.position.set(0, 0.76, 0.21); g.add(back);
  const post = box(0.05, 0.4, 0.05, "#9ca3af"); post.position.y = 0.24; g.add(post);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 16), mat("#4b5563")); base.position.y = 0.03; g.add(base);
  return g;
}

export function plant(h = 1.2) {
  const g = new THREE.Group();
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.17, 0.36, 18), mat("#e7e1d6")); pot.position.y = 0.18; pot.castShadow = true; g.add(pot);
  const leafM = mat("#3f7d4a", { roughness: 0.6 }), leafM2 = mat("#5a9a5c", { roughness: 0.6 });
  for (let i = 0; i < 9; i++) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.22 + Math.random() * 0.12, 8, 6), i % 2 ? leafM : leafM2);
    l.scale.set(1, 0.55, 0.45);
    const a = (i / 9) * Math.PI * 2;
    l.position.set(Math.cos(a) * 0.2, 0.45 + (i / 9) * h * 0.8, Math.sin(a) * 0.2);
    l.rotation.set(Math.random(), a, 0.6);
    l.castShadow = true; g.add(l);
  }
  return g;
}

export function roundTable(r = 1.05, top = "#c8a27a", accent) {
  const g = new THREE.Group();
  const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.06, 40), mat(top, { roughness: 0.45 })); t.position.y = 0.74; t.castShadow = t.receiveShadow = true; g.add(t);
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.3, 0.72, 16), mat("#6b5a48")); leg.position.y = 0.36; leg.castShadow = true; g.add(leg);
  if (accent) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(r + 0.005, 0.025, 6, 60), new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.6 }));
    band.rotation.x = Math.PI / 2; band.position.y = 0.745; g.add(band);
  }
  return g;
}

export function partition(len, h = 1.25, color = "#e9e3d8") {
  const g = new THREE.Group();
  const wall = box(len, h * 0.62, 0.12, color); wall.position.y = h * 0.31; g.add(wall);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(len, h * 0.5, 0.03), new THREE.MeshPhysicalMaterial({ color: "#dfeaf2", transmission: 0.6, roughness: 0.1, transparent: true, opacity: 0.35 }));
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
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.01), new THREE.MeshBasicMaterial({ color: i % 3 ? "#22c55e" : "#38bdf8" }));
    led.position.set(0.28, 0.25 + i * 0.18, 0.475); g.add(led); leds.push(led);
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
  const b = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.4, 0.05), [mat("#d1d5db"), mat("#d1d5db"), mat("#d1d5db"), mat("#d1d5db"), new THREE.MeshStandardMaterial({ map: t, roughness: 0.4 }), mat("#d1d5db")]);
  b.position.y = 1.55; b.castShadow = true; g.add(b);
  for (const x2 of [-1.1, 1.1]) { const l = box(0.05, 1.0, 0.05, "#9ca3af"); l.position.set(x2, 0.5, 0); g.add(l); }
  return g;
}

export function cameraRig() {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) { const l = box(0.03, 1.3, 0.03, "#111827"); const a = (i / 3) * Math.PI * 2; l.position.set(Math.cos(a) * 0.25, 0.62, Math.sin(a) * 0.25); l.rotation.z = Math.cos(a) * 0.2; l.rotation.x = -Math.sin(a) * 0.2; g.add(l); }
  const cam = box(0.32, 0.22, 0.42, "#18181b"); cam.position.y = 1.35; g.add(cam);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.2, 16), mat("#27272a")); lens.rotation.x = Math.PI / 2; lens.position.set(0, 1.35, 0.3); g.add(lens);
  const soft = new THREE.Group();
  const pole = box(0.03, 1.9, 0.03, "#111827"); pole.position.y = 0.95; soft.add(pole);
  const sb = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.6, 8, 1, true), new THREE.MeshStandardMaterial({ color: "#fff7ed", emissive: "#fff1d6", emissiveIntensity: 0.9, side: THREE.DoubleSide }));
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
    const b = box(0.12, 0.3 + Math.random() * 0.08, 0.28, cols[(r * 9 + k) % cols.length]); b.position.set(-0.65 + k * 0.16, 0.25 + r * 0.45, 0.1); g.add(b);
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
