// 3D world: one renderer, several "stages" (prologue swirl, office floor, club pods, H3Lab hub, constellation, engine room).
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export const COND_COLORS = { T1: "#60a5fa", T2: "#f472b6", T3: "#34d399", T4: "#fbbf24", T5: "#a78bfa" };
export const DEPT_COLORS = { 주택관리: "#f59e0b", 건설기술: "#ef4444", 시설안전: "#22d3ee", 도시재생: "#84cc16", 경영지원: "#e879f9", 디지털혁신: "#6366f1" };
export const STRUCT_COLORS = { A: "#fb7185", B: "#7dd3fc", C: "#94a3b8" };
const ease = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerp = (a, b, t) => a + (b - a) * t;

export class World {
  constructor(canvas, labelRoot) {
    this.canvas = canvas;
    this.labelRoot = labelRoot;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" }));
    r.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#05070f");
    this.scene.fog = new THREE.FogExp2("#05070f", 0.012);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 600);
    this.camera.position.set(0, 26, 58);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.maxDistance = 160;
    this.controls.minDistance = 6;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.target.set(0, 4, 0);
    this.composer = new EffectComposer(r);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.85, 0.55, 0.18);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.clock = new THREE.Clock();
    this.tweens = [];
    this.updaters = [];
    this.labels = [];
    this.flyers = [];
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2(-9, -9);
    this.pickables = [];
    this.onPick = null;
    this.onHover = null;
    this.autoRotate = 0;
    this._lights();
    this._env();
    addEventListener("resize", () => this.resize());
    canvas.addEventListener("pointermove", (e) => this._pmove(e));
    canvas.addEventListener("click", (e) => this._click(e));
    this.resize();
  }

  // ---------- basics ----------
  _lights() {
    this.scene.add(new THREE.HemisphereLight("#9fb5ff", "#0a0d1a", 0.55));
    const d = new THREE.DirectionalLight("#ffffff", 1.1);
    d.position.set(20, 40, 18);
    this.scene.add(d);
    const p = (this.coreLight = new THREE.PointLight("#7dd3fc", 60, 60, 1.6));
    p.position.set(0, 8, 0);
    this.scene.add(p);
  }

  _env() {
    // stars
    const n = 2600, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const rr = 140 + Math.random() * 260, th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
      pos.set([rr * Math.sin(ph) * Math.cos(th), Math.abs(rr * Math.cos(ph)) * 0.8 - 20, rr * Math.sin(ph) * Math.sin(th)], i * 3);
      const c = new THREE.Color().setHSL(0.58 + Math.random() * 0.2, 0.6, 0.6 + Math.random() * 0.4);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.9, vertexColors: true, transparent: true, opacity: 0.8, fog: false, sizeAttenuation: true }));
    this.scene.add(this.stars);

    // holographic floor (shader grid with radial fade + pulse rings)
    const fm = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color("#4f7cff") }, uFade: { value: 1 } },
      vertexShader: `varying vec2 vUv; varying vec3 vP; void main(){ vUv=uv; vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform float uTime; uniform vec3 uColor; uniform float uFade; varying vec3 vP;
        float line(float x, float w){ float f=abs(fract(x)-.5); return smoothstep(w, 0., .5-f); }
        void main(){ vec2 p=vP.xy; float r=length(p);
          float g=max(line(p.x/2.,.04), line(p.y/2.,.04))*.35 + max(line(p.x/10.,.015), line(p.y/10.,.015))*.5;
          float ring=smoothstep(.25,0.,abs(fract(r/9.-uTime*.08)-.5)-.47)*.6;
          float circ=smoothstep(.3,0.,abs(r-30.))*.9 + smoothstep(.2,0.,abs(r-14.))*.35;
          float fade=smoothstep(62.,6.,r);
          vec3 c=uColor*(g+ring*.6+circ)*fade;
          gl_FragColor=vec4(c, (g*.8+ring*.4+circ+.04)*fade*uFade); }`,
    });
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), fm);
    this.floor.rotation.x = -Math.PI / 2;
    this.scene.add(this.floor);
    this.updaters.push((t) => (fm.uniforms.uTime.value = t));

    // drifting dust
    const dn = 500, dp = new Float32Array(dn * 3);
    for (let i = 0; i < dn; i++) dp.set([(Math.random() - .5) * 90, Math.random() * 30, (Math.random() - .5) * 90], i * 3);
    const dg = new THREE.BufferGeometry();
    dg.setAttribute("position", new THREE.BufferAttribute(dp, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ size: 0.12, color: "#9fc3ff", transparent: true, opacity: 0.5 }));
    this.scene.add(this.dust);
    this.updaters.push((t) => { this.dust.rotation.y = t * 0.01; this.stars.rotation.y = t * 0.003; });
    this.glowTex = this._glowTexture();
  }

  _glowTexture() {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const x = c.getContext("2d");
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.2, "rgba(255,255,255,.75)");
    g.addColorStop(0.5, "rgba(255,255,255,.18)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  _pmove(e) {
    this.pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    this._px = e.clientX; this._py = e.clientY;
  }

  _hit() {
    if (!this.pickables.length) return null;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    this.raycaster.params.Points = { threshold: 0.6 };
    const h = this.raycaster.intersectObjects(this.pickables, false)[0];
    return h ? h.object : null;
  }

  _click() {
    const o = this._hit();
    if (o && this.onPick) this.onPick(o.userData);
  }

  // ---------- tweens & flyers ----------
  tween(dur, fn, done) {
    const tw = { t0: this.clock.elapsedTime, dur, fn, done };
    this.tweens.push(tw);
    return tw;
  }

  flyCamera(pos, target, dur = 2.2) {
    const p0 = this.camera.position.clone(), t0 = this.controls.target.clone();
    const p1 = new THREE.Vector3(...pos), t1 = new THREE.Vector3(...target);
    this._flying = true;
    this.tween(dur, (k) => {
      const e = ease(k);
      this.camera.position.lerpVectors(p0, p1, e);
      this.camera.position.y += Math.sin(e * Math.PI) * 4;
      this.controls.target.lerpVectors(t0, t1, e);
    }, () => (this._flying = false));
  }

  // a glowing orb travelling along an arc from a to b
  fly(a, b, color = "#fbbf24", dur = 1.2, size = 1.2, arc = 3, done) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.scale.setScalar(size);
    this.scene.add(s);
    const core = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.07, size * 0.09), 12, 10), new THREE.MeshBasicMaterial({ color }));
    s.add(core);
    core.scale.setScalar(1 / size);
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const M = A.clone().lerp(B, 0.5); M.y += arc;
    const curve = new THREE.QuadraticBezierCurve3(A, M, B);
    // trail
    const tn = 18, tp = new Float32Array(tn * 3);
    const tg = new THREE.BufferGeometry(); tg.setAttribute("position", new THREE.BufferAttribute(tp, 3));
    const trail = new THREE.Points(tg, new THREE.PointsMaterial({ map: this.glowTex, color, size: size * 0.45, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.scene.add(trail);
    this.tween(dur, (k) => {
      const e = ease(k);
      s.position.copy(curve.getPoint(e));
      for (let i = 0; i < tn; i++) { const q = curve.getPoint(Math.max(0, e - i * 0.015)); tp.set([q.x, q.y, q.z], i * 3); }
      tg.attributes.position.needsUpdate = true;
    }, () => {
      this.scene.remove(s); this.scene.remove(trail);
      this.burst(B, color, 18, 0.5);
      done && done();
    });
  }

  burst(at, color = "#fff", n = 24, spread = 1) {
    const pos = new Float32Array(n * 3), vel = [];
    for (let i = 0; i < n; i++) {
      pos.set([at.x, at.y, at.z], i * 3);
      vel.push(new THREE.Vector3(Math.random() - .5, Math.random() * .8, Math.random() - .5).normalize().multiplyScalar(spread * (2 + Math.random() * 3)));
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ map: this.glowTex, color, size: 0.5, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const p = new THREE.Points(g, m);
    this.scene.add(p);
    this.tween(1.1, (k) => {
      for (let i = 0; i < n; i++) { const v = vel[i]; pos[i * 3] = at.x + v.x * k; pos[i * 3 + 1] = at.y + v.y * k - 2 * k * k; pos[i * 3 + 2] = at.z + v.z * k; }
      g.attributes.position.needsUpdate = true;
      m.opacity = 1 - k;
    }, () => this.scene.remove(p));
  }

  // ---------- HTML labels pinned to 3D points ----------
  label(html, pos, cls = "l3", obj = null) {
    const el = document.createElement("div");
    el.className = cls;
    el.innerHTML = html;
    this.labelRoot.appendChild(el);
    const L = { el, pos: new THREE.Vector3(...pos), obj, off: 0 };
    this.labels.push(L);
    return L;
  }

  removeLabel(L) {
    if (!L) return;
    L.el.remove();
    this.labels = this.labels.filter((x) => x !== L);
  }

  clearLabels(tag) {
    this.labels.filter((L) => !tag || L.tag === tag).forEach((L) => L.el.remove());
    this.labels = tag ? this.labels.filter((L) => L.tag !== tag) : [];
  }

  _placeLabels() {
    const v = new THREE.Vector3(), w = innerWidth, h = innerHeight;
    for (const L of this.labels) {
      v.copy(L.pos);
      if (L.obj) L.obj.getWorldPosition(v), v.y += L.off;
      v.project(this.camera);
      const vis = v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2 && !L.hidden;
      L.el.style.display = vis ? "" : "none";
      if (vis) L.el.style.left = ((v.x + 1) / 2) * w + "px", (L.el.style.top = ((1 - v.y) / 2) * h + "px");
    }
  }

  // ---------- loop ----------
  start() {
    this.renderer.info.autoReset = false;
    let acc = 0, frames = 0, last = performance.now();
    const loop = () => {
      requestAnimationFrame(loop);
      // adaptive resolution: if the last ~2 s averaged under ~40 fps, step the pixel ratio down (never below 1)
      const pnow = performance.now(); acc += pnow - last; last = pnow; frames++;
      if (acc > 2000) {
        const fps = (frames * 1000) / acc, pr = this.renderer.getPixelRatio();
        if (fps < 40 && pr > 1) { this.renderer.setPixelRatio(Math.max(1, pr - 0.25)); this.resize(); }
        else if (fps > 57 && pr < Math.min(devicePixelRatio, 1.75)) { this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75, pr + 0.25)); this.resize(); }
        this.fps = Math.round(fps); acc = 0; frames = 0;
      }
      this.renderer.info.reset();
      const t = this.clock.getElapsedTime();
      const now = t;
      this.tweens = this.tweens.filter((tw) => {
        const k = Math.min(1, (now - tw.t0) / tw.dur);
        tw.fn(k);
        if (k >= 1) { tw.done && tw.done(); return false; }
        return true;
      });
      for (const u of this.updaters) u(t);
      if (this.autoRotate && !this._flying) {
        const p = this.camera.position, c = this.controls.target;
        const a = this.autoRotate * 0.0015, x = p.x - c.x, z = p.z - c.z;
        p.x = c.x + x * Math.cos(a) - z * Math.sin(a);
        p.z = c.z + x * Math.sin(a) + z * Math.cos(a);
      }
      this.controls.update();
      if (this.onHover && this.pickables.length) this.onHover(this._hit(), this._px, this._py);
      this.composer.render();
      this._placeLabels();
    };
    loop();
  }
}

// ---------- people: instanced avatars that can move between anchors ----------
export class Crowd {
  constructor(world, people) {
    this.w = world;
    this.people = people;
    const n = people.length;
    const body = new THREE.CapsuleGeometry(0.32, 0.7, 4, 10);
    body.translate(0, 0.67, 0);
    const head = new THREE.SphereGeometry(0.27, 18, 14);
    head.translate(0, 1.55, 0);
    this.bodies = new THREE.InstancedMesh(body, new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.15 }), n);
    this.heads = new THREE.InstancedMesh(head, new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.05, color: "#f1f5ff", emissive: "#000" }), n);
    this.halo = new THREE.InstancedMesh(new THREE.RingGeometry(0.42, 0.55, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), n);
    this.pos = people.map(() => new THREE.Vector3());
    this.from = people.map(() => new THREE.Vector3());
    this.to = people.map(() => new THREE.Vector3());
    this.k = people.map(() => 1);
    this.dur = people.map(() => 1);
    this.delay = people.map(() => 0);
    this.face = people.map(() => 0);
    this.scale = people.map((p) => 0.86 + (8 - (p.grade || 5)) * 0.045);
    this.glow = people.map(() => 0);
    this.idx = Object.fromEntries(people.map((p, i) => [p.id, i]));
    const c = new THREE.Color();
    people.forEach((p, i) => {
      c.set(p.color || DEPT_COLORS[p.dept] || "#7dd3fc");
      this.bodies.setColorAt(i, c);
      this.halo.setColorAt(i, c);
      this.heads.setColorAt(i, new THREE.Color("#e9eefc"));
    });
    [this.bodies, this.heads, this.halo].forEach((m) => { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); world.scene.add(m); });
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.s = new THREE.Vector3();
    this.e = new THREE.Euler();
    this.t0 = 0;
    world.updaters.push((t) => this.update(t));
  }

  place(i, v, face = 0) { this.pos[i].copy(v); this.from[i].copy(v); this.to[i].copy(v); this.k[i] = 1; this.face[i] = face; }

  moveTo(i, v, dur = 2.2, delay = 0, face) {
    this.from[i].copy(this.pos[i]); this.to[i].copy(v); this.k[i] = 0; this.dur[i] = dur; this.delay[i] = delay;
    if (face !== undefined) this.face[i] = face;
  }

  setGlow(id, g) { const i = this.idx[id]; if (i !== undefined) this.glow[i] = g; }
  clearGlow() { this.glow.fill(0); }

  update(t) {
    const dt = Math.min(0.05, t - this.t0); this.t0 = t;
    const white = new THREE.Color("#e9eefc"), hot = new THREE.Color("#fff7c2");
    for (let i = 0; i < this.people.length; i++) {
      if (this.k[i] < 1) {
        if (this.delay[i] > 0) this.delay[i] -= dt;
        else {
          this.k[i] = Math.min(1, this.k[i] + dt / this.dur[i]);
          const e = ease(this.k[i]);
          this.pos[i].lerpVectors(this.from[i], this.to[i], e);
          this.pos[i].y += Math.sin(e * Math.PI) * Math.min(8, this.from[i].distanceTo(this.to[i]) * 0.35);
        }
      }
      const bob = Math.sin(t * 2 + i) * 0.04 + (this.glow[i] ? Math.abs(Math.sin(t * 9)) * 0.08 : 0);
      this.e.set(0, this.face[i], 0); this.q.setFromEuler(this.e);
      const sc = this.scale[i] * (1 + this.glow[i] * 0.12);
      this.s.set(sc, sc, sc);
      this.m.compose(new THREE.Vector3(this.pos[i].x, this.pos[i].y + bob, this.pos[i].z), this.q, this.s);
      this.bodies.setMatrixAt(i, this.m);
      this.heads.setMatrixAt(i, this.m);
      this.s.setScalar(sc * (1 + this.glow[i] * 0.9 + Math.sin(t * 3 + i) * 0.04));
      this.m.compose(new THREE.Vector3(this.pos[i].x, this.pos[i].y + 0.03, this.pos[i].z), this.q, this.s);
      this.halo.setMatrixAt(i, this.m);
      this.heads.setColorAt(i, this.glow[i] ? hot : white);
    }
    this.bodies.instanceMatrix.needsUpdate = this.heads.instanceMatrix.needsUpdate = this.halo.instanceMatrix.needsUpdate = true;
    this.heads.instanceColor.needsUpdate = true;
  }

  setVisible(v) { [this.bodies, this.heads, this.halo].forEach((m) => (m.visible = v)); }
}

// ---------- building blocks ----------
export function hexPad(color, r = 5) {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.25, 6), new THREE.MeshStandardMaterial({ color: "#0d1430", metalness: 0.4, roughness: 0.35, emissive: color, emissiveIntensity: 0.06 }));
  g.add(top);
  const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.CylinderGeometry(r, r, 0.25, 6)), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 }));
  g.add(edge);
  const glow = new THREE.Mesh(new THREE.RingGeometry(r * 0.96, r * 1.06, 6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.position.y = 0.14;
  g.add(glow);
  return g;
}

export function pod(color) {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.5, 0.18, 48), new THREE.MeshPhysicalMaterial({ color: "#0e1838", metalness: 0.2, roughness: 0.15, transmission: 0.35, transparent: true, opacity: 0.9, emissive: color, emissiveIntensity: 0.08 }));
  g.add(disc);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.05, 8, 80), new THREE.MeshBasicMaterial({ color }));
  ring.rotation.x = Math.PI / 2;
  g.add(ring);
  const table = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.55, 32), new THREE.MeshStandardMaterial({ color: "#111a3a", emissive: color, emissiveIntensity: 0.5 }));
  table.position.y = 0.35;
  g.add(table);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.6, 9, 24, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = -4.5;
  g.add(beam);
  g.userData.ring = ring;
  g.userData.table = table;
  return g;
}

export function tower() {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 14, 6, 1, true), new THREE.MeshBasicMaterial({ color: "#7dd3fc", wireframe: true, transparent: true, opacity: 0.35 }));
  core.position.y = 7;
  g.add(core);
  for (let i = 0; i < 5; i++) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(1.6 + i * 0.12, 0.03, 6, 64), new THREE.MeshBasicMaterial({ color: i % 2 ? "#a78bfa" : "#7dd3fc", transparent: true, opacity: 0.7 }));
    r.rotation.x = Math.PI / 2; r.position.y = 2 + i * 2.6;
    g.add(r);
  }
  g.userData.core = core;
  return g;
}

export function gpuBlock() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(12, 1.6, 5, 4, 0.25), new THREE.MeshStandardMaterial({ color: "#11151f", metalness: 0.85, roughness: 0.28 }));
  g.add(body);
  const strip = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.08, 0.08), new THREE.MeshBasicMaterial({ color: "#7dd3fc" }));
  strip.position.set(0, 0.82, 2.48);
  g.add(strip);
  const fans = [];
  for (const x of [-3.6, 0, 3.6]) {
    const f = new THREE.Group();
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.2, 24), new THREE.MeshStandardMaterial({ color: "#1d2433", metalness: 0.6, roughness: 0.4 }));
    hub.rotation.x = Math.PI / 2;
    f.add(hub);
    for (let b = 0; b < 9; b++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.5, 0.04), new THREE.MeshStandardMaterial({ color: "#2a3346", metalness: 0.5, roughness: 0.5 }));
      blade.position.y = 0.85; blade.rotation.y = 0.5;
      const piv = new THREE.Group(); piv.add(blade); piv.rotation.z = (b / 9) * Math.PI * 2;
      f.add(piv);
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.06, 8, 48), new THREE.MeshBasicMaterial({ color: "#a78bfa" }));
    f.add(ring);
    f.position.set(x, -0.85, 0); f.rotation.x = Math.PI / 2;
    g.add(f); fans.push(f);
  }
  g.userData.fans = fans;
  return g;
}

export function textSprite(text, color = "#e8ecf8", size = 64) {
  const c = document.createElement("canvas"), x = c.getContext("2d");
  x.font = `800 ${size}px Pretendard Variable, sans-serif`;
  const w = Math.ceil(x.measureText(text).width) + 40;
  c.width = w; c.height = size * 1.5;
  x.font = `800 ${size}px Pretendard Variable, sans-serif`;
  x.fillStyle = color; x.textBaseline = "middle";
  x.fillText(text, 20, c.height / 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  s.scale.set(w / size, c.height / size, 1);
  return s;
}

export { THREE };
