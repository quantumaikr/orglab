import { World, gpuBlock, THREE, COND_COLORS, DEPT_COLORS, STRUCT_COLORS } from "./world3d.js";
import { Humans, officeLights, floorPlane, desk, chair, plant, roundTable, partition, serverRack, whiteboard, cameraRig, bookshelf, sofa, paperStack, bake, bulletinBoard, waterCooler, printer } from "./office.js";
import { renderResults, esc, md } from "./results.js";
import { renderArena } from "./arena.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MODEL_NAME = {};
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

let D, W, crowd, staff, OFFICE;
const G = {};
const POD = {};
let chapter = "prologue";
let playToken = 0;

// ------------------------------------------------------------------ boot
(async function boot() {
  try {
    D = await (await fetch("data/run.json", { cache: "no-store" })).json();
  } catch (e) {
    $("#loading p").textContent = "실험 데이터를 불러오지 못했습니다.";
    return;
  }
  try {
    const names = await (await fetch("data/club_names.json", { cache: "no-store" })).json();
    D.groups.forEach((g) => { const k = g.id.replace(/^S7-/, ""); if (!g.name && names[k]) g.name = names[k]; });
  } catch (e) { /* optional */ }
  for (const m of D.models) MODEL_NAME[m.key] = m.name;
  D.people.forEach((p) => (p.color = DEPT_COLORS[p.dept]));
  W = new World($("#gl"), $("#labels"));
  OFFICE = officeLights(W);
  W.scene.add(OFFICE.group);
  buildAct1();
  buildAct2();
  buildStars();
  buildEngine();
  buildPrologue();
  W.start();
  wireUI();
  renderResults($("#resultsSheet"), D);
  setTimeout(() => { $("#loading").style.opacity = 0; setTimeout(() => $("#loading").remove(), 800); }, 300);
  go(location.hash.slice(1) || "prologue");
})();

// ------------------------------------------------------------------ look: dark lab vs warm office
function setLook(office) {
  W.scene.background.set(office ? "#cfc6b8" : "#05070f");
  W.scene.fog.color.set(office ? "#cfc6b8" : "#05070f");
  W.scene.fog.density = office ? 0.0045 : 0.012;
  W.scene.environment = office ? OFFICE.env : null;
  W.scene.environmentIntensity = office ? 0.35 : 1;
  OFFICE.group.visible = office;
  W.stars.visible = W.dust.visible = !office;
  W.floor.visible = false;
  W.coreLight.visible = !office;
  W.bloom.threshold = office ? 0.92 : 0.18;
  W.bloom.strength = office ? 0.25 : 0.85;
  W.renderer.toneMappingExposure = office ? 0.82 : 1.05;
  document.body.classList.toggle("office", office);
}

function go(ch) {
  if (!$("#" + ch)) ch = "prologue";
  chapter = ch;
  playToken++;
  history.replaceState(null, "", "#" + ch);
  $$("#chapters button").forEach((b) => b.classList.toggle("on", b.dataset.ch === ch));
  $$(".chapter").forEach((s) => s.classList.toggle("on", s.id === ch));
  W.clearLabels();
  W.pickables = [];
  W.onPick = W.onHover = null;
  W.autoRotate = 0;
  W.controls.enabled = true;
  W.controls.maxPolarAngle = Math.PI * 0.49;
  crowd.clearGlow();
  staff.clearGlow();
  $("#starTip").hidden = true;
  for (const k in G) G[k].visible = false;
  crowd.setVisible(false);
  staff.setVisible(false);
  setLook(ch === "act1" || ch === "act2" || ch === "lab");
  if (labCrowds) labCrowds.forEach((c) => c.setVisible(false));
  ({ prologue: enterPrologue, act1: enterAct1, act2: enterAct2, lab: enterLab, arena: enterArena, stars: enterStars, results: enterResults, engine: enterEngine })[ch]();
}

function wireUI() {
  $$("#chapters button").forEach((b) => (b.onclick = () => go(b.dataset.ch)));
  $$("[data-go]").forEach((b) => (b.onclick = () => go(b.dataset.go)));
  addEventListener("hashchange", () => { const h = location.hash.slice(1); if (h && h !== chapter) go(h); });
}

// ------------------------------------------------------------------ prologue
function buildPrologue() {
  const nCalls = D.models.reduce((a, m) => a + m.calls, 0);
  const nTok = D.models.reduce((a, m) => a + m.gen_tokens, 0);
  const nTurns = D.meetings.reduce((a, m) => a + m.turns.length, 0);
  $("#nPeople").textContent = D.people.length;
  $("#heroKpis").innerHTML = [[D.people.length, "AI 직원"], [nTurns.toLocaleString(), "회의 발언"], [nCalls.toLocaleString(), "로컬 모델 호출"], [nTok >= 1e6 ? (nTok / 1e6).toFixed(2) + "M" : (nTok / 1000).toFixed(0) + "K", "생성 토큰"]]
    .map(([v, l]) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`).join("");
}

function enterPrologue() {
  crowd.setVisible(true);
  W.floor.visible = false;
  const n = D.people.length;
  D.people.forEach((p, i) => {
    const arm = i % 3, k = Math.floor(i / 3) / (n / 3);
    const a = arm * (Math.PI * 2 / 3) + k * 5.2, r = 4 + k * 30;
    crowd.place(crowd.idx[p.id], V3(Math.cos(a) * r, Math.sin(k * 9 + arm) * 1.2, Math.sin(a) * r), -a + Math.PI / 2);
  });
  W.flyCamera([10, 30, 64], [-18, 0, 0], 2.6);
  W.autoRotate = 1;
}

// ------------------------------------------------------------------ act 1: Hanbit office
const DEPTS = Object.keys(DEPT_COLORS);
function deptZone(d) {
  const i = DEPTS.indexOf(d);
  const top = i < 3;
  return { x: [-28, 0, 28][i % 3], z: top ? -21 : 21, top };
}

function buildAct1() {
  const g = (G.act1 = new THREE.Group());
  W.scene.add(g);
  g.add(floorPlane(100, 76));
  // desks: one per person, grouped by department
  const perDept = {};
  D.people.forEach((p) => (perDept[p.dept] = perDept[p.dept] || []).push(p));
  // people of both seeds share the same office; seat each seed in its own half of the zone
  for (const d of DEPTS) {
    const Z = deptZone(d), list = perDept[d] || [];
    const cols = 10;
    list.forEach((p, k) => {
      const c = k % cols, r = Math.floor(k / cols);
      const x = Z.x + (c - (cols - 1) / 2) * 1.6;
      const z = Z.z + (Z.top ? -1 : 1) * (r * 2.05 - 2);
      const dk = desk(true, DEPT_COLORS[d]);
      dk.position.set(x, 0, z + (Z.top ? -0.55 : 0.55));
      dk.rotation.y = Z.top ? 0 : Math.PI;
      g.add(dk);
      const ch = chair("#4b5563");
      ch.position.set(x, 0, z + (Z.top ? 0.15 : -0.15));
      ch.rotation.y = Z.top ? 0 : Math.PI;
      g.add(ch);
      p._home = V3(x, 0, z + (Z.top ? 0.1 : -0.1));
      p._face = Z.top ? Math.PI : 0;
    });
    const back = partition(17, 1.5);
    back.position.set(Z.x, 0, Z.z + (Z.top ? -10.5 : 10.5));
    g.add(back);
    for (const sx of [-8, 8]) { const pl = plant(1.3); pl.position.set(Z.x + sx, 0, Z.z + (Z.top ? 4.2 : -4.2)); g.add(pl); }
  }
  // creative lounge: 4 tables per condition column, seeds interleaved
  const conds = Object.keys(D.conditions);
  conds.forEach((c, ci) => {
    const x = (ci - 2) * 11.5;
    const gs = D.groups.filter((x2) => x2.cond === c);
    gs.forEach((gr, k) => {
      const col = k % 2, row = Math.floor(k / 2);
      const cx = x + (col - 0.5) * 4.6, cz = (row - (Math.ceil(gs.length / 2) - 1) / 2) * 3.9;
      const tb = roundTable(1.05, "#c8a27a", COND_COLORS[c]);
      tb.position.set(cx, 0, cz);
      g.add(tb);
      const seats = gr.members.map((_, j) => {
        const a = (j / 6) * Math.PI * 2;
        const ch = chair("#7c6f64");
        ch.position.set(cx + Math.cos(a) * 1.55, 0, cz + Math.sin(a) * 1.55);
        ch.rotation.y = -a - Math.PI / 2;
        g.add(ch);
        return { pos: V3(cx + Math.cos(a) * 1.5, 0, cz + Math.sin(a) * 1.5), face: -a - Math.PI / 2 + Math.PI };
      });
      const hit = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 2.2, 12), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.set(cx, 1.1, cz);
      hit.userData = { gid: gr.id };
      g.add(hit);
      POD[gr.id] = { pos: V3(cx, 0, cz), seats, cond: c, hit, col: x };
    });
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(10.4, 16.6), new THREE.MeshStandardMaterial({ color: COND_COLORS[c], roughness: 1, transparent: true, opacity: 0.13 }));
    rug.rotation.x = -Math.PI / 2; rug.position.set(x, 0.01, 0); rug.receiveShadow = true;
    g.add(rug);
  });
  // office life: water coolers and printers by the aisles, a proposal board facing the lounge
  G.spots = [];
  for (const [x, z, kind] of [[-15, -13.2, "c"], [15, 13.2, "c"], [15, -13.2, "p"], [-15, 13.2, "p"], [-42, 0, "c"], [42, 0, "p"]]) {
    const o = kind === "c" ? waterCooler() : printer();
    o.position.set(x, 0, z); g.add(o);
    G.spots.push(V3(x + (x > 0 ? -0.9 : 0.9) * (Math.abs(x) > 30 ? 1 : 0), 0, z + (Math.abs(x) > 30 ? 0 : z > 0 ? -0.9 : 0.9)));
  }
  G.board = bulletinBoard("한빛 제안 게시판");
  G.board.position.set(0, 0, -11.4);
  g.add(G.board);
  console.log("act1 baked", bake(g));
  G.trust = new THREE.Group(); g.add(G.trust);
  crowd = new Humans(W, D.people);
  D.people.forEach((p) => { crowd.place(crowd.idx[p.id], p._home, p._face, true); crowd.setPose(crowd.idx[p.id], "type"); });
  // ambient life: a few people get up for water / the printer and come back
  let nextAmbient = 0;
  W.updaters.push((t) => {
    if (chapter !== "act1" || t < nextAmbient) return;
    nextAmbient = t + 1.2;
    const walkers = crowd.people.filter((_, i) => crowd.busy(i)).length;
    if (walkers > 8) return;
    for (let tries = 0; tries < 6; tries++) {
      const i = Math.floor(Math.random() * crowd.people.length), p = crowd.people[i];
      if (crowd.busy(i) || crowd.pos[i].distanceTo(p._home) > 0.3 || meetingIds.has(p.id)) continue;
      const spot = G.spots.reduce((a, b) => (b.distanceTo(p._home) < a.distanceTo(p._home) ? b : a));
      const aisle = (v) => V3(v.x, 0, deptZone(p.dept).top ? -16.5 : 16.5);
      crowd.setPose(i, "idle");
      crowd.moveVia(i, [aisle(p._home), V3(spot.x, 0, aisle(p._home).z), spot], 1.5, 0, undefined, false);
      setTimeout(() => {
        if (meetingIds.has(p.id)) return;
        crowd.moveVia(i, [V3(spot.x, 0, aisle(p._home).z), aisle(p._home), p._home], 1.5, 0, p._face, true);
        setTimeout(() => crowd.setPose(i, "type"), 6000);
      }, 7000 + Math.random() * 4000);
      break;
    }
  });
  const st = D.stats && D.stats.cond;
  $("#condLegend").innerHTML = Object.entries(D.conditions).map(([k, c]) =>
    `<div class="lg"><i style="color:${COND_COLORS[k]};background:${COND_COLORS[k]}"></i><b>${c.label}</b>${c.desc}` +
    (st ? `<span class="v" title="논문식 성과 Y 평균">Y ${st[k].Y[0].toFixed(2)}</span>` : "") + "</div>").join("");
  $("#btnForm").onclick = () => formClubs(true);
  $("#btnFloor").onclick = () => formClubs(false);
}

let formed = false;
let meetingIds = new Set();
// walk between a desk and the lounge along the aisle in front of the department zone
function routeToSeat(p, seat) {
  const top = deptZone(p.dept).top, az = top ? -16.5 : 16.5;
  return [V3(p._home.x, 0, az), V3(seat.x, 0, Math.sign(az) * 9.2), seat];
}
function routeHome(p, from) {
  const top = deptZone(p.dept).top, az = top ? -16.5 : 16.5;
  return [V3(from.x, 0, Math.sign(az) * 9.2), V3(p._home.x, 0, az), p._home];
}
function sendToSeat(i, seat, face, delay = 0) {
  const p = crowd.people[i];
  crowd.setPose(i, "idle");
  if (crowd.pos[i].distanceTo(seat) < 0.2) return;
  const fromDesk = crowd.pos[i].distanceTo(p._home) < 0.5;
  crowd.moveVia(i, fromDesk ? routeToSeat(p, seat) : [seat], 1.6, delay, face, true);
}
function sendHome(i, delay = 0) {
  const p = crowd.people[i];
  if (crowd.pos[i].distanceTo(p._home) < 0.2) { crowd.setPose(i, "type"); return; }
  crowd.moveVia(i, routeHome(p, crowd.pos[i]), 1.6, delay, p._face, true);
  setTimeout(() => !meetingIds.has(p.id) && crowd.setPose(i, "type"), 9000 + delay * 1000);
}

function formClubs(on) {
  formed = on;
  playToken++;
  W.clearLabels();
  G.trust.clear();
  meetingIds = new Set(on ? D.groups.flatMap((g) => g.members) : []);
  D.groups.forEach((gr) => {
    const P = POD[gr.id];
    gr.members.forEach((pid, j) => {
      const i = crowd.idx[pid];
      if (on) sendToSeat(i, P.seats[j].pos, P.seats[j].face, Math.random() * 2.5);
      else sendHome(i, Math.random() * 2);
    });
  });
  W.flyCamera(on ? [0, 50, 40] : [0, 58, 50], [0, 0, 2], 2.4);
  if (on) Object.entries(D.conditions).forEach(([k, c], ci) => W.label(`<b style="color:${COND_COLORS[k]}">${c.label}</b> · ${c.desc}`, [(ci - 2) * 11.5, 3.2, -9.6], "l3 big light"));
  else DEPTS.forEach((d) => { const Z = deptZone(d); W.label(`<span style="color:${DEPT_COLORS[d]}">●</span> ${d}부`, [Z.x, 2.6, Z.z + (Z.top ? -6.5 : 6.5)], "l3 light"); });
}

function enterAct1() {
  G.act1.visible = true;
  crowd.setVisible(true);
  $("#a1Player").hidden = true;
  $("#a1Detail").innerHTML = `<div class="empty">라운지의 원탁(동아리)을 클릭하면<br>석 달 치 회의를 재생합니다.<br><br><span style="font-size:12px">탁자 띠 색 = 구성 유형 · 옷 색 = 소속 부서<br>불참한 사람은 자기 자리에 남습니다</span></div>`;
  formClubs(true);
  W.pickables = Object.values(POD).map((p) => p.hit);
  W.onPick = (u) => u.gid && openClub(u.gid);
  W.onHover = (o) => { W.canvas.style.cursor = o ? "pointer" : ""; };
}

function drawTrust(m, P, presentIds) {
  G.trust.clear();
  if (!m.trust_end) return;
  for (const [k, v] of Object.entries(m.trust_end)) {
    const [a, b] = k.split("|");
    if (a > b || !presentIds.has(a) || !presentIds.has(b)) continue;
    const v2 = (v + (m.trust_end[`${b}|${a}`] ?? v)) / 2;
    const pa = crowd.pos[crowd.idx[a]], pb = crowd.pos[crowd.idx[b]];
    const A = V3(pa.x, 1.25, pa.z), B = V3(pb.x, 1.25, pb.z), M = A.clone().lerp(B, 0.5); M.y += 0.6;
    const col = v2 >= 0.6 ? "#16a34a" : v2 >= 0.45 ? "#a3a3a3" : "#dc2626";
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(A, M, B), 16, 0.012 + v2 * 0.035, 6),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.75 }));
    G.trust.add(tube);
  }
}

function gauge(v) {
  const pct = Math.round(v * 100), col = v >= 0.6 ? "var(--good)" : v >= 0.45 ? "var(--warm)" : "var(--bad)";
  return `<div class="gauge"><span>심리적 안전감</span><div class="gbar"><i style="width:${pct}%;background:${col}"></i></div><b>${v.toFixed(2)}</b></div>`;
}

async function openClub(gid, topicIdx = 0) {
  const my = ++playToken;
  const gr = D.groups.find((x) => x.id === gid), P = POD[gid], cond = D.conditions[gr.cond];
  const meets = D.meetings.filter((m) => m.group === gid);
  const meet = meets[topicIdx], topic = D.topics[topicIdx];
  const mems = gr.members.map((id) => D.people.find((p) => p.id === id));
  const present = new Set((meet.attendance || mems.map((m) => ({ pid: m.id, present: true }))).filter((a) => a.present).map((a) => a.pid));
  // move people: present to the table, absent back to their desk (they keep typing there)
  gr.members.forEach((pid, j) => {
    const i = crowd.idx[pid];
    if (present.has(pid)) { meetingIds.add(pid); sendToSeat(i, P.seats[j].pos, P.seats[j].face); }
    else { meetingIds.delete(pid); sendHome(i); }
  });
  const side = P.pos.x >= 0 ? 1 : -1;
  W.flyCamera([P.pos.x + 4.2 * side, 4.4, P.pos.z + 5.6], [P.pos.x, 1.0, P.pos.z], 1.8);
  W.clearLabels();
  G.trust.clear();
  crowd.clearGlow();
  const gstat = D.stats ? D.stats.groups.find((x) => x.group === gid) : null;
  const panel = $("#a1Detail");
  const held = new Set(mems.filter((m) => present.has(m.id)).flatMap((m) => m.cards));
  panel.innerHTML = `
    <div class="dh"><h3>${esc(gr.name || gid)}</h3><span class="tag"><i style="background:${COND_COLORS[gr.cond]}"></i>${cond.label} · ${cond.desc}</span></div>
    <p style="margin:8px 0 0;font-size:12.5px">시드 ${gr.seed ?? ""} · 적극성 평균 ${gr.act_mean}${gstat ? ` · 논문식 Y <b>${gstat.Y.toFixed(2)}</b> · 전문가 ${gstat.expert.toFixed(2)} · 말 삼킴 ${(gstat.suppression * 100 || 0).toFixed(0)}%` : ""}</p>
    <div id="a1Gauge">${gauge(meet.safety_start ?? 0.5)}</div>
    <div class="members">${mems.map((m) => `<div class="mem ${present.has(m.id) ? "" : "absent"}" data-pid="${m.id}"><b>${esc(m.name)}</b>${m.dept} · ${m.title}<br>${m.age}세 · 적극성 ${m.activeness}${present.has(m.id) ? "" : "<br><span class='chip warn'>불참</span>"}</div>`).join("")}</div>
    <p style="margin:12px 0 2px;font-size:12px;color:var(--tx3)">${topic.month} · ${esc(topic.title)} — 정보 카드 (테두리 = 참석자가 가진 카드, 채워짐 = 실제로 나온 카드)</p>
    <div class="cards">${Object.keys(topic.cards).map((k) => `<span class="card ${held.has(k) ? "held" : ""}" data-card="${k}" title="${esc(topic.cards[k])}">${cardName(k)}</span>`).join("")}</div>
    <div class="log" id="a1Log"></div>`;
  $("#a1Player").hidden = false;
  $("#a1Topics").innerHTML = D.topics.map((t, i) => `<button class="${i === topicIdx ? "on" : ""}" data-i="${i}">${t.month}</button>`).join("");
  $$("#a1Topics button").forEach((b) => (b.onclick = () => openClub(gid, +b.dataset.i)));
  let paused = false;
  $("#a1Play").textContent = "❚❚";
  $("#a1Play").onclick = () => { paused = !paused; $("#a1Play").textContent = paused ? "▶" : "❚❚"; };
  const log = $("#a1Log");
  await sleep(1700);
  if (meet.cancelled) {
    log.insertAdjacentHTML("beforeend", `<div class="prop" style="border-color:rgba(251,113,133,.4)"><h4>회의 무산</h4><div style="font-size:12.5px;color:var(--tx2)">참석자가 부족해 이번 달 회의가 열리지 않았습니다.</div></div>`);
  }
  let bubble = null, thought = null;
  const spd = () => +$("#a1Speed").value;
  for (let ti = 0; ti < meet.turns.length; ti++) {
    if (my !== playToken) return;
    while (paused) { await sleep(150); if (my !== playToken) return; }
    const t = meet.turns[ti], i = crowd.idx[t.pid];
    crowd.clearGlow();
    gr.members.forEach((pid) => present.has(pid) && crowd.setPose(pid, "idle"));
    $$(".mem", panel).forEach((e) => e.classList.toggle("talk", e.dataset.pid === t.pid));
    W.removeLabel(bubble); W.removeLabel(thought);
    const seat = crowd.pos[i];
    if (t.inner) {
      if (t.suppressed) crowd.setPose(t.pid, "down");     // hesitates, looks down
      thought = W.label(`<div class="bw">${esc(t.name)}의 속마음${t.suppressed ? " · 말하지 않기로 함" : ""}</div>${esc(t.inner)}`, [seat.x, 2.7, seat.z], "thought" + (t.suppressed ? " held" : ""));
      await sleep((t.suppressed ? 2600 : 1500) / spd());
      if (my !== playToken) return;
    }
    crowd.setPose(t.pid, "idle");
    crowd.setGlow(t.pid, 1);
    // listeners react: the person addressed nods when agreed with; one or two others nod along
    if (t.react_to && ["동의", "보완"].includes(t.said_as)) crowd.setPose(t.react_to, "nod");
    if (t.suppressed || t.said_as === "동의") gr.members.filter((pid) => present.has(pid) && pid !== t.pid).slice(0, 2).forEach((pid) => crowd.setPose(pid, "nod"));
    if (t.suppressed) crowd.setPose(t.pid, "down");
    bubble = W.label(`<div class="bw">${esc(t.title)} ${esc(t.name)}</div>${esc(t.text)}`, [seat.x, 2.05, seat.z], "bubble" + (t.suppressed ? " press" : ""));
    const chips = [
      t.suppressed ? `<span class="chip warn">삼킴 · 발화 확률 ${Math.round((t.p_voice || 0) * 100)}%</span>` : t.p_voice != null ? `<span class="chip">발화 확률 ${Math.round(t.p_voice * 100)}% → 말함</span>` : "",
      `<span class="chip">${esc(t.said_as || t.stance || "")}</span>`,
      ...(t.new_cards || []).map((c) => `<span class="chip gold">새 정보 · ${cardName(c)}</span>`),
      `<span class="chip model">${MODEL_NAME[t.model] || t.model} · ${t.tps} tok/s</span>`];
    log.insertAdjacentHTML("beforeend", `<div class="ln ${t.suppressed ? "pressure" : ""}"><div class="who"><b>${esc(t.title)} ${esc(t.name)}</b>${chips.join("")}</div>
      ${t.inner ? `<div class="inner">속마음: ${esc(t.inner)}</div>` : ""}${esc(t.text)}</div>`);
    log.lastElementChild.scrollIntoView({ block: "nearest", behavior: "smooth" });
    if (t.safety != null) $("#a1Gauge").innerHTML = gauge(t.safety);
    for (const c of t.new_cards || []) {
      W.fly([seat.x, 1.8, seat.z], [P.pos.x, 0.85, P.pos.z], "#f59e0b", 0.9, 0.9, 1.2);
      const el = $(`.card[data-card="${c}"]`, panel); el && el.classList.add("on");
    }
    $("#a1Fill").style.width = ((ti + 1) / meet.turns.length) * 100 + "%";
    await sleep(Math.min(6500, Math.max(2200, t.text.length * 38)) / spd());
  }
  W.removeLabel(bubble); W.removeLabel(thought);
  crowd.clearGlow();
  if (my !== playToken) return;
  drawTrust(meet, P, present);
  if (meet.safety_end != null) $("#a1Gauge").innerHTML = gauge(meet.safety_end);
  const pr = meet.proposal;
  const avg = (a) => (a && a.length ? (a.reduce((x, y) => x + y.score, 0) / a.length).toFixed(2) : "–");
  gr.members.forEach((pid) => present.has(pid) && crowd.setPose(pid, "idle"));
  if (pr.submit && crowd.idx[pr.leader] !== undefined) {
    // the leader walks to the proposal board with the printed proposal, pins it, and comes back
    const li = crowd.idx[pr.leader], back = crowd.pos[li].clone(), bf = crowd.face[li];
    const spot = V3(G.board.position.x + (Math.random() - 0.5) * 1.6, 0, G.board.position.z + 1.0);
    crowd.setCarry(li, true);
    crowd.moveVia(li, [V3(back.x, 0, Math.min(back.z, -8.6)), V3(spot.x, 0, -8.6), spot], 1.2, 0.3, Math.PI, false);
    setTimeout(() => {
      if (my !== playToken) return;
      crowd.setCarry(li, false); crowd.setPose(li, "raise");
      G.board.userData.addNote(COND_COLORS[gr.cond]);
      setTimeout(() => { crowd.setPose(li, "idle"); crowd.moveVia(li, [V3(spot.x, 0, -8.6), V3(back.x, 0, Math.min(back.z, -8.6)), back], 1.2, 0, bf, true); }, 1400);
    }, 6500);
  }
  log.insertAdjacentHTML("beforeend", pr.submit ? `
    <div class="prop"><span class="chip model">${MODEL_NAME[pr.model] || ""} · 동아리 대표 작성</span><h4 style="margin-top:8px">${esc(pr.title)}</h4>
      <div style="font-size:12.5px;color:var(--tx2);line-height:1.6">${esc(pr.summary)}</div>
      <ul>${(pr.actions || []).map((a) => `<li>${esc(a)}</li>`).join("")}</ul>
      <div class="cards">${(pr.cards_used || []).map((c) => `<span class="card on">${cardName(c)}</span>`).join("") || '<span class="chip">결합된 카드 없음</span>'}</div>
      <div class="scores">
        <div class="score"><b>${pr.peer_score != null ? pr.peer_score.toFixed(2) : avg(pr.peer)}</b>동료 ${pr.peer_games != null ? `쌍대비교 ${pr.peer_wins}/${pr.peer_games}승` : "평가"}</div>
        <div class="score"><b>${avg(pr.expert)}</b>전문가 · gpt-oss</div>
        <div class="score"><b>${(pr.ideal_covered || []).length}/${topic.ideal.length}</b>해법 요소</div></div>
      ${(pr.expert || []).map((e) => `<p style="font-size:12px;margin:8px 0 0"><b>${esc(e.lens)} ${e.score}</b> ${esc(e.reason)}</p>`).join("")}
    </div>` : `<div class="prop" style="border-color:rgba(251,113,133,.4)"><h4>이번 달은 제출하지 않음</h4><div style="font-size:12.5px;color:var(--tx2)">${esc(pr.reason || "")}</div></div>`);
  log.insertAdjacentHTML("beforeend", `<p class="note" style="margin-top:10px">탁자 위 선 = 회의 후 구성원 간 신뢰 (초록 높음 · 회색 보통 · 빨강 낮음, 굵기 = 신뢰도)</p>`);
  log.lastElementChild.scrollIntoView({ block: "nearest", behavior: "smooth" });
  await sleep(7000 / spd());
  if (my === playToken && topicIdx < D.topics.length - 1) openClub(gid, topicIdx + 1);
}
window.__openFirst = () => openClub(D.groups[0].id);
window.__settle = () => { crowd.settle(); staff.settle(); (labCrowds || []).forEach((c) => c.settle()); W.tweens.forEach((t) => (t.t0 = -999)); };
window.__playLab = () => playLab(0);
window.__info = () => { const i = W.renderer.info; let meshes = 0; W.scene.traverseVisible((o) => o.isMesh && meshes++); return { calls: i.render.calls, tris: i.render.triangles, meshes, geometries: i.memory.geometries, dpr: W.renderer.getPixelRatio(), fps: W.fps }; };

function cardName(k) {
  return { H: "주택관리", C: "건설기술", F: "시설안전", U: "도시재생", M: "경영지원", D: "디지털", V: "고참 경험", Y: "청년 감각" }[k] || k;
}

// ------------------------------------------------------------------ act 2: H3Lab office
const NODE = {};
const ROOM = { infra: [-10, -7.5], ai: [10, -7.5], content: [-10, 7.5], edu: [10, 7.5], domain: [0, -10] };
function buildAct2() {
  const g = (G.act2 = new THREE.Group());
  W.scene.add(g);
  g.add(floorPlane(64, 50));
  // central H3Lab table
  const tb = roundTable(2.7, "#b9875a", "#f59e0b");
  g.add(tb);
  NODE.center = V3(0, 1.4, 0);
  // team rooms
  for (const [t, [x, z]] of Object.entries(ROOM)) {
    const room = new THREE.Group();
    room.position.set(x, 0, z);
    g.add(room);
    if (t !== "domain") {
      const sx = Math.sign(x), sz = Math.sign(z);
      const p1 = partition(8, 1.6); p1.position.set(0, 0, sz * 4); room.add(p1);
      const p2 = partition(8, 1.6); p2.rotation.y = Math.PI / 2; p2.position.set(sx * 4, 0, 0); room.add(p2);
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshStandardMaterial({ color: D.teams[t].color, transparent: true, opacity: 0.12 }));
      pad.rotation.x = -Math.PI / 2; pad.position.y = 0.012; pad.receiveShadow = true; room.add(pad);
      const pl = plant(1.4); pl.position.set(sx * 3.3, 0, -sz * 3.3); room.add(pl);
    }
    const d1 = desk(true, D.teams[t].color); d1.position.set(-1, 0, 0.2); room.add(d1);
    const d2 = desk(true, D.teams[t].color); d2.position.set(1, 0, 0.2); room.add(d2);
    for (const cx of [-1, 1]) { const c = chair(); c.position.set(cx, 0, 0.95); room.add(c); }
    if (t === "infra") for (let k = 0; k < 3; k++) { const r = serverRack(); r.position.set(-3 + k * 0.9, 0, -3.2); room.add(r); }
    if (t === "ai") { const wb = whiteboard(); wb.position.set(0, 0, -3.4); room.add(wb); }
    if (t === "content") { const cr = cameraRig(); cr.position.set(-2.2, 0, 3); cr.rotation.y = 2.4; room.add(cr); }
    if (t === "edu") { const bs = bookshelf(); bs.position.set(2.4, 0, 3.9); bs.rotation.y = Math.PI; room.add(bs); const rt = roundTable(0.9, "#d6b48c"); rt.position.set(-2.2, 0, 2.6); room.add(rt); }
    NODE[t] = V3(x, 1.4, z + 0.9);
  }
  G.racks = [];
  g.traverse((o) => o.userData && o.userData.leds && G.racks.push(o));
  W.updaters.push((t) => { if (g.visible) G.racks.forEach((r) => r.userData.leds.forEach((l, i) => (l.visible = Math.sin(t * (3 + i) + i * 7) > -0.3))); });
  // reception for clients
  for (const sx of [-5.5, 5.5]) { const s = sofa(); s.position.set(sx, 0, 15.5); s.rotation.y = Math.PI; g.add(s); }
  D.clients.forEach((c, i) => (NODE["client_" + c.id] = V3((i - 1) * 3.6, 1.4, 12.5)));
  // CEO / PM seats at the table
  NODE.ceo = V3(0, 1.3, -2.1);
  NODE.pm = V3(0, 1.3, 2.1);
  console.log("act2 baked", bake(g));
  G.links = new THREE.Group(); g.add(G.links);
  G.queue = new THREE.Group(); g.add(G.queue);
  const teams = Object.keys(D.teams);
  const people = [
    { id: "ceo", color: "#b45309", gender: "남", age: 52 }, { id: "pm", color: "#0284c7", gender: "여", age: 38 },
    ...teams.map((t) => ({ id: t, color: D.teams[t].color, gender: "남", age: 35 })),
    ...teams.map((t) => ({ id: t + "2", color: D.teams[t].color, gender: "여", age: 31 })),
    ...["g1", "g2", "g3", "g4"].map((id, k) => ({ id, color: "#94a3b8", gender: k % 2 ? "여" : "남", age: 33 })),
    ...D.clients.map((c, k) => ({ id: "cl_" + c.id, color: "#334155", gender: k === 1 ? "여" : "남", age: 48 })),
  ];
  staff = new Humans(W, people);
  for (const t of teams) {
    const [x, z] = ROOM[t];
    staff.place(staff.idx[t], V3(x - 1, 0, z + 0.9), Math.PI, true);
    staff.place(staff.idx[t + "2"], V3(x + 1, 0, z + 0.9), Math.PI, true);
  }
  D.clients.forEach((c) => { const v = NODE["client_" + c.id]; staff.place(staff.idx["cl_" + c.id], V3(v.x, 0, v.z), Math.PI, false); });
  $("#structSeg").innerHTML = Object.entries(D.structures).map(([k, s]) => `<button data-s="${k}"><b style="color:${STRUCT_COLORS[k]}">●</b> ${s.name}</button>`).join("");
  $("#clientSeg").innerHTML = D.clients.map((c) => `<button data-c="${c.id}">${c.short}</button>`).join("");
  $$("#structSeg button").forEach((b) => (b.onclick = () => setStruct(b.dataset.s)));
  $$("#clientSeg button").forEach((b) => (b.onclick = () => setClient(b.dataset.c)));
  $("#a2Play").onclick = () => playProject();
}

let S2 = "B", C2 = "C1";
function setStruct(s) {
  S2 = s; playToken++;
  $$("#structSeg button").forEach((b) => b.classList.toggle("on", b.dataset.s === s));
  $("#structDesc").textContent = D.structures[s].desc;
  layoutStruct();
  showProjectSummary();
}
function setClient(c) {
  C2 = c; playToken++;
  $$("#clientSeg button").forEach((b) => b.classList.toggle("on", b.dataset.c === c));
  layoutStruct();
  showProjectSummary();
}

function link(a, b, color, opacity = 0.5, width = 1) {
  const A = a.clone(), B = b.clone(), M = A.clone().lerp(B, 0.5); M.y += 1.5 + A.distanceTo(B) * 0.08;
  const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(A, M, B), 40, 0.03 * width, 6), new THREE.MeshBasicMaterial({ color, transparent: true, opacity }));
  G.links.add(tube);
}

const tableSeat = (k, n, r = 3.3) => { const a = (k / n) * Math.PI * 2 + Math.PI / 2; return [V3(Math.cos(a) * r, 0, Math.sin(a) * r), Math.atan2(-Math.cos(a), -Math.sin(a))]; };
function layoutStruct() {
  G.links.clear(); G.queue.clear();
  const teams = Object.keys(D.teams), isC = S2 === "C";
  const hide = V3(0, -9, 0);
  // the lead sits at the table; specialists sit in their rooms (or step out in C); generalists sit at the table in C
  staff.moveTo(staff.idx.ceo, S2 === "A" ? V3(0, 0, -3.3) : hide, 1.2, 0, 0, true);
  staff.moveTo(staff.idx.pm, S2 === "B" ? V3(0, 0, 3.3) : hide, 1.2, 0, Math.PI, true);
  for (const t of teams) {
    const [x, z] = ROOM[t];
    staff.moveTo(staff.idx[t], isC ? V3(x - 1, -9, z) : V3(x - 1, 0, z + 0.9), 1.4, 0, Math.PI, true);
    staff.moveTo(staff.idx[t + "2"], isC ? V3(x + 1, -9, z) : V3(x + 1, 0, z + 0.9), 1.4, 0, Math.PI, true);
  }
  ["g1", "g2", "g3", "g4"].forEach((id, k) => { const [p, f] = tableSeat(k, 4); staff.moveTo(staff.idx[id], isC ? p : V3(p.x, -9, p.z), 1.4, 0, f, true); });
  for (const t of teams) { staff.setPose(t, "type"); staff.setPose(t + "2", "type"); }
  D.clients.forEach((c) => { const v = NODE["client_" + c.id], ci = staff.idx["cl_" + c.id]; staff.setCarry(ci, false); staff.moveTo(ci, V3(v.x, 0, v.z), 1, 0, Math.PI, false); });
  const cl = NODE["client_" + C2];
  if (S2 === "A") { teams.forEach((t) => link(NODE[t], NODE.ceo, STRUCT_COLORS.A, 0.55, 1.2)); link(NODE.ceo, cl, "#b45309", 0.7, 1.5); }
  else if (S2 === "B") { teams.forEach((t) => { link(NODE[t], NODE.pm, D.teams[t].color, 0.6, 1.1); link(NODE[t], cl, D.teams[t].color, 0.3, 0.7); }); link(NODE.pm, cl, "#0284c7", 0.75, 1.5); }
  else { link(NODE.center, cl, "#64748b", 0.6, 1.4); }
  W.clearLabels();
  if (!isC) teams.forEach((t) => W.label(`<span style="color:${D.teams[t].color}">◆</span> ${D.teams[t].name}`, [NODE[t].x, 3.4, NODE[t].z - 1], "l3 light"));
  else W.label("제너럴리스트 4명", [0, 3.4, 0], "l3 light");
  W.label("H3Lab", [0, 2.4, 0], "l3 big light");
  if (S2 === "A") W.label("대표", [0, 2.6, -3.3], "l3 dim light");
  if (S2 === "B") W.label("PM", [0, 2.6, 3.3], "l3 dim light");
  D.clients.forEach((c) => W.label(c.name, [NODE["client_" + c.id].x, 2.9, NODE["client_" + c.id].z], c.id === C2 ? "l3 big light" : "l3 dim light"));
}

function proj() { return D.projects.find((p) => p.client === C2 && p.struct === S2 && p.rep === 0); }

function gantt(p) {
  if (!p.timeline) return "";
  const rows = [...new Set(p.timeline.map((x) => x.who))];
  const max = Math.max(...p.timeline.map((x) => x.end)), W2 = 340, L = 86, rh = 18;
  const tn = (w) => (D.teams[w] ? D.teams[w].name : w);
  const col = (w) => (w === "고객" ? "#94a3b8" : w === "대표" ? "#fb7185" : w === "PM" ? "#38bdf8" : D.teams[w] ? D.teams[w].color : w === "리더" ? "#a3a3a3" : "#a78bfa");
  let s = `<svg class="chart" viewBox="0 0 ${L + W2 + 10} ${rows.length * rh + 26}">`;
  for (let d = 0; d <= Math.ceil(max); d++) { const x = L + (W2 * d) / Math.ceil(max); s += `<line x1="${x}" x2="${x}" y1="0" y2="${rows.length * rh}" stroke="#ffffff14"/><text x="${x}" y="${rows.length * rh + 14}" fill="#6f7895" font-size="10" text-anchor="middle">${d}</text>`; }
  rows.forEach((w, i) => {
    s += `<text x="0" y="${i * rh + 13}" fill="#a7b0cc" font-size="11">${esc(tn(w)).slice(0, 8)}</text>`;
    p.timeline.filter((x) => x.who === w).forEach((x) => {
      const x0 = L + (W2 * x.start) / Math.ceil(max), x1 = L + (W2 * x.end) / Math.ceil(max);
      s += `<rect x="${x0}" y="${i * rh + 3}" width="${Math.max(2, x1 - x0)}" height="${rh - 6}" rx="3" fill="${col(w)}" opacity=".85"><title>${esc(x.task)} ${x.start}–${x.end}일</title></rect>`;
    });
  });
  return s + `<text x="${L + W2}" y="${rows.length * rh + 24}" fill="#a7b0cc" font-size="10" text-anchor="end">일(근무일)</text></svg>`;
}

function showProjectSummary() {
  const p = proj(), c = D.clients.find((x) => x.id === C2), sp = D.stats && D.stats.projects.find((x) => x.id === p.id);
  const allS = D.stats ? D.stats.struct[S2] : null;
  $("#a2Detail").innerHTML = `
    <div class="dh"><h3>${esc(c.name)}</h3></div>
    <p style="font-size:13px">${esc(c.brief)}</p>
    <div class="scores">
      <div class="score"><b>${sp ? sp.expert.toFixed(1) : "–"}</b>전문가</div>
      <div class="score"><b>${sp ? sp.panel_final.toFixed(1) : "–"}</b>고객 현업</div>
      <div class="score"><b>${sp ? sp.covered : "–"}/5</b>숨은 사정</div>
      <div class="score"><b>${sp ? sp.days.toFixed(1) : "–"}</b>근무일</div>
    </div>
    ${p.timeline ? `<h4 style="margin:16px 0 6px;font-size:13px">일정 시뮬레이션 (이산사건${p.lead_blocked_days ? ` · 대표 다른 일정 ${p.lead_blocked_days}일` : ""})</h4>${gantt(p)}` : ""}
    ${allS ? `<p class="note" style="margin-top:10px">${D.structures[S2].name} 전체 평균 — 전문가 ${allS.expert[0].toFixed(2)}, 고객 ${allS.panel_final[0].toFixed(2)}, 숨은 사정 ${allS.covered[0].toFixed(1)}/5, ${allS.days[0].toFixed(1)}일</p>` : ""}
    <div class="log" id="a2Log"></div>`;
}

function enterAct2() {
  G.act2.visible = true;
  staff.setVisible(true);
  W.flyCamera([0, 15, 21], [0, 0, 0], 2.2);
  setStruct(S2);
  setClient(C2);
  $("#a2Player").hidden = true;
}

async function playProject() {
  const my = ++playToken;
  const p = proj();
  showProjectSummary();
  layoutStruct();
  const L = $("#a2Log");
  $("#a2Player").hidden = false;
  W.flyCamera([10, 15, 21], [0, 0, 2], 1.8);
  const cl = NODE["client_" + C2];
  const integ = S2 === "A" ? NODE.ceo : S2 === "B" ? NODE.pm : NODE.center;
  const teamNode = (who) => {
    const k = Object.keys(D.teams).find((t) => D.teams[t].name === who || t === who);
    if (k) return S2 === "C" ? NODE.center : NODE[k];
    return integ;
  };
  let q = 0;
  for (let i = 0; i < p.events.length; i++) {
    if (my !== playToken) return;
    const e = p.events[i];
    $("#a2Fill").style.width = ((i + 1) / p.events.length) * 100 + "%";
    $("#a2Meta").textContent = `${D.structures[S2].name} · ${i + 1}/${p.events.length}`;
    let html = "", wait = 2600;
    const mtag = e.model ? `<span class="chip model">${MODEL_NAME[e.model] || e.model}${e.tps ? " · " + e.tps + " tok/s" : ""}</span>` : "";
    if (e.t === "kickoff") {
      // the client walks in from reception and briefs at the table
      const ci = staff.idx["cl_" + C2];
      staff.setCarry(ci, true);
      staff.moveVia(ci, [V3(cl.x, 0, 7), V3(0.9, 0, 4.2)], 1.5, 0, Math.PI, false);
      setTimeout(() => { staff.setCarry(ci, false); staff.setGlow("cl_" + C2, 1); }, 4200);
      setTimeout(() => staff.setGlow("cl_" + C2, 0), 9000);
      html = `<div class="who"><b>고객 브리핑</b></div>${esc(e.text)}`;
      wait = 6500;
    }
    else if (e.t === "qa") {
      const from = e.who === "대표" ? NODE.ceo : e.who === "PM" ? NODE.pm : e.who === "팀 리더" ? NODE.center : teamNode(e.who);
      W.fly(from.toArray(), cl.toArray(), "#0ea5e9", 1.3, 0.9, 3);
      setTimeout(() => W.fly(cl.toArray(), from.toArray(), "#db2777", 1.3, 1, 3), 1300);
      html = `<div class="who"><b>${esc(e.who)} → 고객</b>${mtag}</div><b style="color:var(--tx)">Q.</b> ${esc(e.q)}<br><b style="color:#f0abfc">A.</b> ${esc(e.a)}`;
      wait = 5200;
    } else if (e.t === "plan") {
      if (S2 !== "C" && staff.idx[e.who] !== undefined && ROOM[e.who]) {
        // the team lead stands up, carries the plan to the integrator, then goes back to the team room
        const si = staff.idx[e.who], home = staff.pos[si].clone(), hf = staff.face[si];
        const dir = V3(home.x, 0, home.z).normalize(), drop = dir.multiplyScalar(3.6);
        staff.setCarry(si, true);
        staff.moveVia(si, [drop], 1.4, 0, Math.atan2(-drop.x, -drop.z), false);
        setTimeout(() => { staff.setCarry(si, false); staff.setPose(si, "raise"); setTimeout(() => staff.setPose(si, "idle"), 900); }, 3000);
        setTimeout(() => staff.moveVia(si, [home], 1.4, 0, hf, true), 4300);
      }
      W.fly(teamNode(e.who).toArray(), integ.toArray(), "#7c3aed", 1.2, 0.9, 2);
      html = `<div class="who"><b>${esc(D.teams[e.who] ? D.teams[e.who].name : e.who)} 실행안</b>${mtag}</div>${esc(e.text).replace(/\n/g, "<br>")}`;
      wait = 3600;
    } else if (e.t === "bottleneck") {
      for (let k = 0; k < 2; k++) { const st = paperStack(4); st.position.set(-0.9 + q * 0.42, 0.78, -2.25); G.queue.add(st); q++; }
      W.burst(NODE.ceo, "#e11d48", 24, 0.8);
      const lb = W.label(`⚠ ${esc(e.text)}`, [NODE.ceo.x, 3.4, NODE.ceo.z], "l3 light"); lb.tag = "tmp";
      html = `<div class="who"><b style="color:var(--bad)">병목</b></div>${esc(e.text)}`;
      wait = 3200;
    } else if (e.t === "wait") {
      const st = paperStack(6); st.position.set(-0.9 + q * 0.42, 0.78, -2.25); G.queue.add(st); q++;
      html = `<div class="who"><b style="color:var(--warm)">대기</b></div>${esc(e.text)} <span class="chip">일정 시뮬레이션 기준 위 간트 차트 참고</span>`;
    } else if (e.t === "review") { W.fly(NODE.domain.toArray(), NODE.pm.toArray(), "#db2777", 1.2, 1, 2); html = `<div class="who"><b>도메인 자문 검토</b>${mtag}</div>${esc(e.text)}`; wait = 3800; }
    else if (e.t === "draft" || e.t === "final") {
      W.fly(integ.toArray(), cl.toArray(), e.t === "final" ? "#16a34a" : "#0ea5e9", 1.8, e.t === "final" ? 1.8 : 1.3, 4);
      if (e.t === "final") {
        setTimeout(() => W.burst(cl, "#16a34a", 60, 1.6), 1800);
        const ci = staff.idx["cl_" + C2];
        setTimeout(() => { staff.setCarry(ci, true); staff.moveVia(ci, [V3(cl.x, 0, 7), V3(cl.x, 0, cl.z)], 1.5, 0, Math.PI, false); }, 2500);
        setTimeout(() => staff.setCarry(ci, false), 8000);
      }
      html = `<div class="who"><b>${e.t === "final" ? "최종 제안" : "초안"} · ${esc(e.who)}</b>${mtag}</div><div style="white-space:pre-wrap;font-size:12.5px">${esc(e.text)}</div>`;
      wait = 6000;
    } else if (e.t === "feedback") {
      W.fly(cl.toArray(), integ.toArray(), e.score >= 4 ? "#16a34a" : e.score >= 3 ? "#d97706" : "#e11d48", 1.3, 0.9, 3);
      html = `<div class="who"><b>${esc(e.who)} 피드백 · ${e.score}/5</b>${mtag}</div>${esc(e.text)}`;
      wait = 3600;
    } else if (e.t === "route") { W.fly(NODE.pm.toArray(), teamNode((e.text.split("-")[0] || "").trim()).toArray(), "#0ea5e9", 1.1, 0.8, 2); html = `<div class="who"><b>PM 배분</b>${mtag}</div>${esc(e.text)}`; wait = 2600; }
    L.insertAdjacentHTML("beforeend", `<div class="ln ${e.t === "bottleneck" ? "pressure" : ""}">${html}</div>`);
    L.lastElementChild.scrollIntoView({ block: "nearest", behavior: "smooth" });
    await sleep(wait);
    W.clearLabels("tmp");
  }
  const c = D.clients.find((x) => x.id === C2);
  L.insertAdjacentHTML("beforeend", `<div class="prop"><h4>숨은 사정 — 드러남 / 반영</h4>
    ${Object.entries(c.hidden).map(([k, v]) => `<p style="font-size:12px;margin:6px 0"><span class="chip ${p.covered && p.covered.includes(k) ? "gold" : p.revealed && p.revealed.includes(k) ? "" : "warn"}">${p.covered && p.covered.includes(k) ? "반영" : p.revealed && p.revealed.includes(k) ? "들었지만 미반영" : "모름"}</span> ${esc(v)}</p>`).join("")}
    ${(p.expert || []).map((e) => `<p style="font-size:12px;margin:8px 0 0"><b>${esc(e.lens)} ${e.score}/5</b> ${esc(e.reason)}</p>`).join("")}</div>`);
  L.lastElementChild.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

// ------------------------------------------------------------------ policy lab (same club, two rule sets, side by side)
let LAB = null, labCrowds = null, ARM = "anon", LABG = null, SUBG = "all";
const LAB_T = { L: V3(-3.1, 0, 0), R: V3(3.1, 0, 0) };
const seatAt = (c, j, n = 6) => { const a = (j / n) * Math.PI * 2 + Math.PI / 2; return [V3(c.x + Math.cos(a) * 1.5, 0, c.z + Math.sin(a) * 1.5), -a - Math.PI / 2 + Math.PI]; };

async function enterLab() {
  if (!LAB) {
    try { LAB = await (await fetch("data/lab.json", { cache: "no-store" })).json(); }
    catch (e) { $("#labDetail").innerHTML = `<div class="empty">정책 실험 데이터가 아직 없습니다.</div>`; return; }
    buildLab();
  }
  if (chapter !== "lab") return;
  G.lab.visible = true;
  labCrowds.forEach((c) => c.setVisible(true));
  W.flyCamera([0, 8.2, 9.8], [0, 0.8, 0.4], 2);
  labLabels();
  showEffects();
}

function buildLab() {
  const g = (G.lab = new THREE.Group());
  W.scene.add(g);
  g.add(floorPlane(40, 30));
  for (const [k, c] of Object.entries(LAB_T)) {
    const tb = roundTable(1.05, "#c8a27a", k === "L" ? "#94a3b8" : "#22c55e");
    tb.position.copy(c); g.add(tb);
    for (let j = 0; j < 6; j++) { const [p, f] = seatAt(c, j); const ch = chair("#7c6f64"); ch.position.copy(p).add(V3(Math.cos((j / 6) * Math.PI * 2 + Math.PI / 2) * 0.05, 0, 0)); ch.rotation.y = f + Math.PI; g.add(ch); }
  }
  const div = partition(9, 1.4); div.rotation.y = Math.PI / 2; div.position.set(0, 0, -1.5); g.add(div);
  for (const x of [-9, 9]) { const pl = plant(1.4); pl.position.set(x, 0, -3); g.add(pl); }
  bake(g);
  const mk = (side) => new Humans(W, Array.from({ length: 6 }, (_, j) => ({ id: side + j, color: "#999", gender: j % 2 ? "여" : "남", age: 40 })));
  labCrowds = [mk("L"), mk("R")];
  labCrowds.forEach((c) => c.setVisible(false));
  $("#armSeg").innerHTML = Object.entries(LAB.meta.arms).filter(([k]) => k !== "base").map(([k, a]) => `<button data-a="${k}">${a.name}</button>`).join("");
  $$("#armSeg button").forEach((b) => (b.onclick = () => { ARM = b.dataset.a; playToken++; markArm(); labLabels(); showEffects(); }));
  $("#labClub").innerHTML = LAB.groups.map((g2) => `<option value="${g2.id}">${esc(g2.name || g2.id)} · ${D.conditions[g2.cond].label} ${D.conditions[g2.cond].desc}</option>`).join("");
  LABG = LAB.groups.find((g2) => D.conditions[g2.cond].v === "high").id;
  $("#labClub").value = LABG;
  $("#labClub").onchange = (e) => { LABG = e.target.value; playToken++; seatLab(0); };
  $("#labPlay").onclick = () => playLab(0);
  markArm();
  seatLab(0);
}

function markArm() {
  $$("#armSeg button").forEach((b) => b.classList.toggle("on", b.dataset.a === ARM));
  $("#armDesc").textContent = LAB.meta.arms[ARM].desc;
}

function labLabels() {
  W.clearLabels();
  W.label("기준안", [LAB_T.L.x, 2.9, LAB_T.L.z - 1.6], "l3 big light");
  W.label(LAB.meta.arms[ARM].name, [LAB_T.R.x, 2.9, LAB_T.R.z - 1.6], "l3 big light");
}

function labMeet(arm, mi) { return LAB.meetings.filter((m) => m.arm === arm && m.group === LABG)[mi]; }

function seatLab(mi) {
  const gr = LAB.groups.find((x) => x.id === LABG);
  const pm = Object.fromEntries(LAB.people.map((p) => [p.id, p]));
  const att = new Set((labMeet("base", mi).attendance || []).filter((a) => a.present).map((a) => a.pid));
  [["L", 0], ["R", 1]].forEach(([k, ci]) => {
    gr.members.forEach((pid, j) => {
      const c = labCrowds[ci], [p, f] = seatAt(LAB_T[k], j);
      c.recolor(j, DEPT_COLORS[pm[pid].dept]);
      c.place(j, att.has(pid) ? p : V3(p.x, -9, p.z), f, true);
    });
  });
}

function fx(v, k) { return k === "suppression" ? (v * 100).toFixed(0) + "%p" : k === "safety_end" ? v.toFixed(2) : v.toFixed(2); }

function forest(eff, k, label) {
  const arms = Object.keys(LAB.meta.arms).filter((a) => a !== "base");
  const vals = arms.flatMap((a) => eff[a][SUBG][k].slice(0, 3));
  const m = Math.max(...vals.map(Math.abs), 1e-6) * 1.15, W2 = 360, L = 118, rh = 26;
  const x = (v) => L + ((v + m) / (2 * m)) * (W2 - L - 10);
  let s = `<svg class="chart" viewBox="0 0 ${W2} ${arms.length * rh + 24}"><line x1="${x(0)}" x2="${x(0)}" y1="0" y2="${arms.length * rh}" stroke="#ffffff40" stroke-dasharray="3 3"/>`;
  arms.forEach((a, i) => {
    const [d, lo, hi] = eff[a][SUBG][k];
    const good = k === "suppression" ? hi < 0 : lo > 0, bad = k === "suppression" ? lo > 0 : hi < 0;
    const col = good ? "#34d399" : bad ? "#fb7185" : "#a7b0cc";
    const y = i * rh + 13;
    s += `<text x="0" y="${y + 4}" fill="${a === ARM ? "#e8ecf8" : "#a7b0cc"}" font-size="11.5" font-weight="${a === ARM ? 700 : 400}">${esc(LAB.meta.arms[a].name)}</text>
      <line x1="${x(lo)}" x2="${x(hi)}" y1="${y}" y2="${y}" stroke="${col}" stroke-width="2"/><circle cx="${x(d)}" cy="${y}" r="5" fill="${col}"/>
      <text x="${W2}" y="${y + 4}" fill="${col}" font-size="11" text-anchor="end">${d > 0 ? "+" : ""}${fx(d, k)}</text>`;
  });
  return `<div style="margin-top:10px"><div style="font-size:12.5px;color:var(--tx)">${label}</div>${s}</svg></div>`;
}

function heat(sw) {
  const all = sw.grid.flat(), lo = Math.min(...all), hi = Math.max(...all);
  const col = (v) => { const t = (v - lo) / (hi - lo || 1); return `hsl(${140 - t * 140}, 70%, ${70 - t * 15}%)`; };
  return `<table class="t heat"><tr><th>위임 \\ 대표 시간</th>${sw.hours.map((h) => `<th>${h}h/일</th>`).join("")}</tr>` +
    sw.grid.map((r, i) => `<tr><td style="color:var(--tx2) !important;font-weight:400">${Math.round(sw.deleg[i] * 100)}%</td>${r.map((v) => `<td style="background:${col(v)}">${v.toFixed(1)}</td>`).join("")}</tr>`).join("") + "</table>";
}

function labNotes(E) {
  const names = { coverage_total: "해법 요소 합계", cards: "회의에 나온 정보", suppression: "말 삼킴", submitted: "제출 수", safety_end: "심리적 안전감" };
  const out = [];
  for (const [a, v] of Object.entries(E.effects)) {
    const sure = Object.keys(names).filter((k) => { const [, lo, hi] = v[SUBG][k]; return lo > 0 || hi < 0; });
    const nm = LAB.meta.arms[a].name;
    if (!sure.length) out.push(`<li><b>${esc(nm)}</b>: 기준안과 확실히 구별되는 변화 없음.</li>`);
    else out.push(`<li><b>${esc(nm)}</b>: ` + sure.map((k) => { const d = v[SUBG][k][0]; return `${names[k]} ${d > 0 ? "증가" : "감소"}(${d > 0 ? "+" : ""}${fx(d, k)})`; }).join(", ") + ".</li>");
  }
  if (E.judges.alpha_coverage != null && E.judges.alpha_coverage < 0.4)
    out.push(`<li><b>주의</b>: 두 평가 모델의 일치도가 낮습니다(α ${E.judges.alpha_coverage}). gpt-oss는 평균 ${E.judges.mean_cov_gptoss}개, 27B는 ${E.judges.mean_cov_q27}개를 인정해, 해법 요소 결과는 약한 증거입니다. '회의에 나온 정보'는 핵심어로 판정해 더 단단합니다.</li>`);
  out.push(`<li><b>주의</b>: 안전감 교육의 심리적 안전감 상승 중 +${LAB.meta.params.SAFETY_WORKSHOP}은 시작값 가정에서 옵니다. 그 상승이 말·정보·해법으로 이어졌는지가 실제로 볼 부분입니다.</li>`);
  return out.join("");
}

function showEffects() {
  const E = LAB.effects, a = E.arms, j = E.judges;
  const nh = E.effects[ARM].hier.coverage_total[3];
  $("#labDetail").innerHTML = `
    <div class="dh"><h3>정책 효과</h3></div>
    <div class="seg small" id="subSeg"><button data-s="all" class="${SUBG === "all" ? "on" : ""}">동아리 20곳 전체</button><button data-s="hier" class="${SUBG === "hier" ? "on" : ""}">직급 섞인 ${nh}곳</button></div>
    <p style="font-size:12.5px;margin:6px 0 0">점 = 같은 동아리끼리 짝지은 기준안 대비 차이, 선 = 부트스트랩 95% 구간. 초록 = 확실한 개선, 빨강 = 확실한 악화.</p>
    ${forest(E.effects, "coverage_total", "석 달간 해법 요소 합계 (평가 앙상블)")}
    ${forest(E.effects, "cards", "회의에 나온 정보 카드 (회의당)")}
    ${forest(E.effects, "suppression", "말하려다 삼킨 비율")}
    ${forest(E.effects, "submitted", "제출 수 (3개월)")}
    ${forest(E.effects, "safety_end", "석 달 뒤 심리적 안전감")}
    <div class="prop" style="margin-top:14px"><h4>해석</h4><ul style="margin:4px 0 0">${labNotes(E)}</ul></div>
    <p class="note" style="margin-top:12px">평가 앙상블: gpt-oss-20b + Qwen3.8-27B, 제안 ${j.n}건. 평가자 간 일치도 Krippendorff α — 해법 요소 수 ${j.alpha_coverage}, 점수 ${j.alpha_score} (평균 포함 요소 ${j.mean_cov_gptoss} vs ${j.mean_cov_q27}).</p>
    <h4 style="margin:18px 0 6px;font-size:14px">2막 · 대표가 얼마나 위임하면 빨라지나</h4>
    <p style="font-size:12.5px;margin:0 0 6px">대표 집중형 프로젝트 ${LAB.sweep.n_projects}개 × 반복 ${LAB.sweep.reps}회의 평균 소요 근무일. 행 = 대표 판단을 PM에게 넘긴 비율, 열 = 대표가 이 일에 쓰는 하루 시간(다른 일정 확률 35%).</p>
    ${heat(LAB.sweep)}
    <div class="log" id="labLog"></div>`;
  $$("#subSeg button").forEach((b) => (b.onclick = () => { SUBG = b.dataset.s; showEffects(); }));
}

async function playLab(mi = 0) {
  const my = ++playToken;
  seatLab(mi);
  $("#labPlayer").hidden = false;
  $("#labTopics").innerHTML = D.topics.map((t, i) => `<button class="${i === mi ? "on" : ""}" data-i="${i}">${t.month}</button>`).join("");
  $$("#labTopics button").forEach((b) => (b.onclick = () => playLab(+b.dataset.i)));
  const L = labMeet("base", mi), R = labMeet(ARM, mi);
  const gr = LAB.groups.find((x) => x.id === LABG);
  const idx = Object.fromEntries(gr.members.map((p, j) => [p, j]));
  W.flyCamera([0, 7.6, 9.2], [0, 0.8, 0.4], 1.4);
  labLabels();
  showEffects();
  const log = $("#labLog");
  const topic = D.topics[mi];
  log.insertAdjacentHTML("beforeend", `<h4 style="margin:16px 0 6px;font-size:14px">${topic.month} · ${esc(topic.title)}</h4>
    <div class="vs"><div class="col"><h5>기준안</h5><div id="vsL"></div></div><div class="col"><h5>${esc(LAB.meta.arms[ARM].name)}</h5><div id="vsR"></div></div></div>`);
  if (R.board && R.board.length) {
    $("#vsR").insertAdjacentHTML("beforeend", `<div class="ln"><div class="who"><b>익명 게시판</b><span class="chip gold">${R.board.length}건</span></div>${R.board.map((b) => "· " + esc(b.text)).join("<br>")}</div>`);
    W.label(`📌 익명 게시판 ${R.board.length}건`, [LAB_T.R.x, 2.2, LAB_T.R.z], "l3 light").tag = "tmp";
    await sleep(2500 / +$("#labSpeed").value);
  }
  const n = Math.max(L.turns.length, R.turns.length);
  const bub = { L: [], R: [] };
  for (let i = 0; i < n; i++) {
    if (my !== playToken) return;
    for (const [k, M, ci] of [["L", L, 0], ["R", R, 1]]) {
      bub[k].forEach((b) => W.removeLabel(b)); bub[k] = [];
      const t = M.turns[i];
      labCrowds[ci].clearGlow();
      if (!t) continue;
      const j = idx[t.pid], c = labCrowds[ci];
      c.clearPoses("none");
      if (t.invited) c.setPose(j, "raise");
      if (t.suppressed) c.setPose(j, "down");
      else if (t.react_to && idx[t.react_to] !== undefined && ["동의", "보완"].includes(t.said_as)) c.setPose(idx[t.react_to], "nod");
      labCrowds[ci].setGlow(k + j, t.invited ? 0 : 1);
      if (t.invited) setTimeout(() => { c.setPose(j, "idle"); c.setGlow(k + j, 1); }, 1200);
      const p = c.pos[j];
      if (t.suppressed) bub[k].push(W.label(`<div class="bw">${esc(t.name)} 속마음 · 말하지 않음</div>${esc(t.inner)}`, [p.x, 2.9, p.z], "thought held"));
      bub[k].push(W.label(`<div class="bw">${esc(t.title)} ${esc(t.name)}${t.invited ? " · 진행자 초대" : ""}</div>${esc(t.text.slice(0, 120))}${t.text.length > 120 ? "…" : ""}`, [p.x, 2.0, p.z], "bubble" + (t.suppressed ? " press" : "")));
      $(k === "L" ? "#vsL" : "#vsR").insertAdjacentHTML("beforeend", `<div class="ln ${t.suppressed ? "pressure" : ""}"><div class="who"><b>${esc(t.name)}</b>${t.suppressed ? '<span class="chip warn">삼킴</span>' : ""}${t.invited ? '<span class="chip gold">초대</span>' : ""}${(t.new_cards || []).map((c2) => `<span class="chip gold">${cardName(c2)}</span>`).join("")}</div>${t.inner ? `<div class="inner">${esc(t.inner)}</div>` : ""}${esc(t.text)}</div>`);
      for (const c2 of t.new_cards || []) W.fly([p.x, 1.8, p.z], [LAB_T[k].x, 0.85, LAB_T[k].z], "#f59e0b", 0.8, 0.8, 1);
    }
    $("#labFill").style.width = ((i + 1) / n) * 100 + "%";
    await sleep(4200 / +$("#labSpeed").value);
  }
  if (my !== playToken) return;
  ["L", "R"].forEach((k) => bub[k].forEach((b) => W.removeLabel(b)));
  labCrowds.forEach((c) => c.clearGlow());
  const sum = (M) => M.proposal.submit ? `<div class="prop"><h4>${esc(M.proposal.title)}</h4><div style="font-size:12px;color:var(--tx2)">${esc(M.proposal.summary)}</div>
      <div class="cards">${(M.surfaced || []).map((c2) => `<span class="card on">${cardName(c2)}</span>`).join("")}</div>
      <p style="font-size:12px;margin:6px 0 0">해법 요소 ${M.proposal.judges ? Object.values(M.proposal.judges).map((j) => j.covered.length).join(" / ") : "–"} (gpt-oss / 27B)</p></div>`
    : `<div class="prop" style="border-color:rgba(251,113,133,.4)"><h4>미제출</h4><div style="font-size:12px;color:var(--tx2)">${esc(M.proposal.reason || "")}</div></div>`;
  $("#vsL").insertAdjacentHTML("beforeend", sum(L));
  $("#vsR").insertAdjacentHTML("beforeend", sum(R));
  $("#vsR").lastElementChild.scrollIntoView({ block: "nearest", behavior: "smooth" });
  await sleep(6000 / +$("#labSpeed").value);
  if (my === playToken && mi < D.topics.length - 1) playLab(mi + 1);
}

// ------------------------------------------------------------------ constellation
const STAR = [];
function buildStars() {
  const g = (G.stars = new THREE.Group());
  W.scene.add(g);
  const items = [];
  D.meetings.forEach((m) => m.proposal.submit && m.proposal.embed3 && items.push({ kind: 1, m, e: m.proposal.embed3, idx: m.proposal.emb_idx }));
  D.projects.forEach((p) => p.final && p.embed3 && items.push({ kind: 2, p, e: p.embed3, idx: p.emb_idx }));
  if (!items.length) return;
  for (let d = 0; d < 3; d++) {
    const v = items.map((it) => it.e[d]), mu = v.reduce((a, b) => a + b, 0) / v.length;
    const sd = Math.sqrt(v.reduce((a, b) => a + (b - mu) ** 2, 0) / v.length) || 1;
    items.forEach((it) => { it.z = it.z || []; it.z[d] = Math.max(-2.4, Math.min(2.4, (it.e[d] - mu) / sd)); });
  }
  const byIdx = {};
  items.forEach((it) => {
    const gr = it.kind === 1 ? D.groups.find((x) => x.id === it.m.group) : null;
    const color = it.kind === 1 ? COND_COLORS[gr.cond] : STRUCT_COLORS[it.p.struct];
    const ex = it.kind === 1 ? it.m.proposal.expert : it.p.expert;
    const sc = ex && ex.length ? ex.reduce((a, b) => a + b.score, 0) / ex.length : 3;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: W.glowTex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    const pos = V3(it.z[0] * 9, it.z[1] * 6 + 12, it.z[2] * 9);
    s.position.copy(pos);
    const base = (it.kind === 2 ? 1.5 : 0.6) + sc * 0.2;
    s.scale.setScalar(base);
    s.userData = { it, base, color, score: sc, gr };
    g.add(s);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.1 + sc * 0.025, 12, 10), new THREE.MeshBasicMaterial({ color: "#ffffff" }));
    core.position.copy(pos); g.add(core);
    STAR.push(s);
    byIdx[it.idx] = s;
  });
  const lp = [];
  items.forEach((it) => {
    const near = it.kind === 1 ? it.m.proposal.near : it.p.near;
    (near || []).slice(0, 2).forEach((j) => { const a = byIdx[it.idx], b = byIdx[j]; if (a && b) lp.push(a.position.x, a.position.y, a.position.z, b.position.x, b.position.y, b.position.z); });
  });
  const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.Float32BufferAttribute(lp, 3));
  g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: "#8aa4ff", transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending })));
  W.updaters.push((t) => { if (g.visible) STAR.forEach((s, i) => s.scale.setScalar(s.userData.base * (1 + Math.sin(t * 1.7 + i) * 0.08) * (s.userData.hot ? 1.8 : 1))); });
  $("#starLegend").innerHTML = Object.entries(D.conditions).map(([k, c]) => `<div class="lg"><i style="color:${COND_COLORS[k]};background:${COND_COLORS[k]}"></i><b>${c.label}</b>${c.desc}</div>`).join("") +
    Object.entries(D.structures).map(([k, s]) => `<div class="lg"><i style="color:${STRUCT_COLORS[k]};background:${STRUCT_COLORS[k]};width:15px;height:15px"></i><b>2막</b>${s.name}</div>`).join("");
}

function enterStars() {
  G.stars.visible = true;
  W.scene.fog.density = 0.004;
  W.bloom.strength = 0.6;
  W.flyCamera([6, 20, 40], [0, 12, 0], 2.4);
  W.autoRotate = 0.6;
  W.pickables = STAR;
  const tip = $("#starTip");
  W.onHover = (o, x, y) => {
    STAR.forEach((s) => (s.userData.hot = s === o));
    if (!o) { tip.hidden = true; W.canvas.style.cursor = ""; return; }
    W.canvas.style.cursor = "pointer";
    const { it, score, gr } = o.userData;
    if (it.kind === 1) {
      const t = D.topics.find((z) => z.id === it.m.topic);
      tip.innerHTML = `<b>${esc(it.m.proposal.title)}</b>${D.conditions[gr.cond].label} · ${esc(gr.name)} · ${t.month} ${esc(t.title)}<br>${esc(it.m.proposal.summary)}<br><span class="chip model">전문가 ${score.toFixed(2)}</span>`;
    } else {
      const c = D.clients.find((z) => z.id === it.p.client);
      tip.innerHTML = `<b>${esc(it.p.final.title)}</b>2막 · ${D.structures[it.p.struct].name} · ${esc(c.name)}<br>${esc(it.p.final.summary)}<br><span class="chip model">전문가 ${score.toFixed(2)}</span>`;
    }
    tip.hidden = false;
    tip.style.left = Math.min(innerWidth - 340, x + 16) + "px";
    tip.style.top = Math.min(innerHeight - 160, y + 16) + "px";
  };
}

let ARENA = null;
async function enterArena() {
  enterResults();
  if (!ARENA) {
    try { ARENA = await (await fetch("data/arena.json", { cache: "no-store" })).json(); }
    catch (e) { $("#arenaSheet").innerHTML = "<p>아레나 데이터가 아직 없습니다.</p>"; return; }
  }
  renderArena($("#arenaSheet"), ARENA);
}

function enterResults() {
  G.stars.visible = true;
  W.flyCamera([0, 10, 70], [0, 10, 0], 2);
  W.autoRotate = 0.4;
  W.controls.enabled = false;
}

// ------------------------------------------------------------------ engine room
const CART = [];
function buildEngine() {
  const g = (G.engine = new THREE.Group());
  W.scene.add(g);
  const gpu = gpuBlock();
  gpu.position.set(0, 4, 0);
  g.add(gpu);
  W.updaters.push(() => { if (g.visible) gpu.userData.fans.forEach((f, i) => f.children.slice(1, 10).forEach((p) => (p.rotation.z += 0.25 + i * 0.03))); });
  const makerColor = { "Alibaba Qwen": "#7dd3fc", KT: "#f43f5e", "OpenAI (open weights)": "#34d399" };
  const maxTok = Math.max(...D.models.map((m) => m.gen_tokens || 1));
  D.models.forEach((m, i) => {
    const a = (i / D.models.length) * Math.PI * 2, R = 13;
    const col = makerColor[m.maker] || "#a78bfa";
    const box = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.4 + m.file_gb * 0.12, 0.6), new THREE.MeshStandardMaterial({ color: "#121a30", metalness: 0.7, roughness: 0.25, emissive: col, emissiveIntensity: 0.25 }));
    box.position.set(Math.cos(a) * R, 6 + Math.sin(i) * 1.2, Math.sin(a) * R);
    box.lookAt(0, box.position.y, 0);
    box.userData = { model: m, col };
    g.add(box);
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(box.geometry), new THREE.LineBasicMaterial({ color: col }));
    edge.position.copy(box.position); edge.quaternion.copy(box.quaternion); g.add(edge);
    CART.push(box);
    const n = 8 + Math.round(((m.gen_tokens || 0) / maxTok) * 40);
    const pos = new Float32Array(n * 3), ph = Array.from({ length: n }, () => Math.random());
    const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.add(new THREE.Points(pg, new THREE.PointsMaterial({ map: W.glowTex, color: col, size: 0.45, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
    const A = box.position.clone(), B = V3(0, 4.6, 0);
    W.updaters.push((t) => {
      if (!g.visible) return;
      for (let k = 0; k < n; k++) { const u = (ph[k] + t * 0.25) % 1; pos[k * 3] = A.x + (B.x - A.x) * u; pos[k * 3 + 1] = A.y + (B.y - A.y) * u + Math.sin(u * Math.PI) * 2; pos[k * 3 + 2] = A.z + (B.z - A.z) * u; }
      pg.attributes.position.needsUpdate = true;
    });
  });
  $("#modelCards").innerHTML = D.models.map((m, i) => `<div class="mc" data-i="${i}"><div class="bar" style="background:${makerColor[m.maker] || "#a78bfa"}"></div>
    <div><b>${esc(m.name)}</b> <span class="r">${esc(m.maker)}</span><div class="r">${esc(m.role)}</div><div class="r">${esc(m.file)} · ${m.file_gb} GB${m.vram_mib ? ` · VRAM ${(m.vram_mib / 1024).toFixed(1)} GB` : ""}${m.load_secs ? ` · 로드 ${m.load_secs}s` : ""}</div></div>
    <div class="n"><b>${m.calls.toLocaleString()}</b> 호출<br>${(m.gen_tokens / 1000).toFixed(1)}K 토큰<br>${m.median_tps ? m.median_tps + " tok/s" : "임베딩"}</div></div>`).join("");
  $$("#modelCards .mc").forEach((el) => (el.onclick = () => focusModel(+el.dataset.i)));
}

function focusModel(i) {
  $$("#modelCards .mc").forEach((e) => e.classList.toggle("on", +e.dataset.i === i));
  const b = CART[i], out = b.position.clone().normalize();
  W.autoRotate = 0;
  W.flyCamera([b.position.x + out.x * 9, b.position.y + 2, b.position.z + out.z * 9], b.position.toArray(), 1.4);
  W.burst(b.position, b.userData.col, 40, 1);
}

function enterEngine() {
  G.engine.visible = true;
  W.floor.visible = true;
  W.flyCamera([30, 20, 32], [0, 5, 0], 2.4);
  W.autoRotate = 0.8;
  CART.forEach((b) => W.label(esc(b.userData.model.name), [b.position.x, b.position.y + 2.8, b.position.z], "l3"));
  W.label("RTX 5070 Ti · 16 GB", [0, 6.2, 0], "l3 big");
  W.pickables = CART;
  W.onPick = (u) => focusModel(D.models.indexOf(u.model));
  W.onHover = (o) => (W.canvas.style.cursor = o ? "pointer" : "");
}
