import { World, Crowd, hexPad, pod, tower, gpuBlock, THREE, COND_COLORS, DEPT_COLORS, STRUCT_COLORS } from "./world3d.js";
import { renderResults, esc, md } from "./results.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MODEL_NAME = {};

let D, W, crowd, staff;
const G = {};            // stage groups
const POD = {};          // group id -> {obj, pos, seats[]}
let chapter = "prologue";
let playToken = 0;

// ------------------------------------------------------------------ boot
(async function boot() {
  try {
    D = await (await fetch("data/run.json", { cache: "no-store" })).json();
  } catch (e) {
    $("#loading p").textContent = "실험 데이터가 아직 없습니다. 시뮬레이션이 끝나면 다시 열어 주세요.";
    return;
  }
  try {
    const names = await (await fetch("data/club_names.json", { cache: "no-store" })).json();
    D.groups.forEach((g) => names[g.id] && (g.name = names[g.id]));
    if (D.stats) D.stats.groups.forEach((g) => names[g.group] && (g.name = names[g.group]));
  } catch (e) { /* optional */ }
  for (const m of D.models) MODEL_NAME[m.key] = m.name;
  W = new World($("#gl"), $("#labels"));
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

// ------------------------------------------------------------------ chapters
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
  crowd.clearGlow();
  $("#starTip").hidden = true;
  for (const k in G) G[k].visible = false;
  crowd.setVisible(false);
  staff.setVisible(false);
  W.floor.visible = true;
  W.scene.fog.density = 0.012;
  W.bloom.strength = 0.85;
  ({ prologue: enterPrologue, act1: enterAct1, act2: enterAct2, stars: enterStars, results: enterResults, engine: enterEngine })[ch]();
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
  $("#heroKpis").innerHTML = [
    [D.people.length, "AI 직원"], [nTurns.toLocaleString(), "회의 발언"],
    [nCalls.toLocaleString(), "로컬 모델 호출"], [(nTok / 1000).toFixed(0) + "K", "생성 토큰"]]
    .map(([v, l]) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`).join("");
}

function enterPrologue() {
  crowd.setVisible(true);
  W.floor.visible = false;
  // galaxy spiral of everyone
  D.people.forEach((p, i) => {
    const arm = i % 3, k = Math.floor(i / 3) / (D.people.length / 3);
    const a = arm * (Math.PI * 2 / 3) + k * 5.2, r = 4 + k * 26;
    crowd.moveTo(crowd.idx[p.id], new THREE.Vector3(Math.cos(a) * r, Math.sin(k * 9 + arm) * 1.2 + 2, Math.sin(a) * r), 2.6, i * 0.006, -a);
  });
  W.flyCamera([10, 26, 58], [-16, 2, 0], 2.6);
  W.autoRotate = 1;
}

// ------------------------------------------------------------------ act 1
function deptAnchor(dept) {
  const i = Object.keys(DEPT_COLORS).indexOf(dept), a = (i / 6) * Math.PI * 2 + Math.PI / 6;
  return { x: Math.cos(a) * 15, z: Math.sin(a) * 15, a };
}

function buildAct1() {
  const g = (G.act1 = new THREE.Group());
  W.scene.add(g);
  // department pads
  for (const d of Object.keys(DEPT_COLORS)) {
    const A = deptAnchor(d), p = hexPad(DEPT_COLORS[d], 5.2);
    p.position.set(A.x, 0.12, A.z);
    g.add(p);
  }
  g.add((G.tower = tower()));
  // club pods: 5 condition clusters
  const conds = Object.keys(D.conditions);
  conds.forEach((c, ci) => {
    const a = (ci / conds.length) * Math.PI * 2 - Math.PI / 2, R = 24;
    const cx = Math.cos(a) * R, cz = Math.sin(a) * R;
    const gs = D.groups.filter((x) => x.cond === c);
    gs.forEach((gr, k) => {
      const ox = (k % 2 - 0.5) * 6.2, oz = (Math.floor(k / 2) - 0.5) * 6.2;
      const px = cx + ox * Math.cos(a + Math.PI / 2) + oz * Math.cos(a), pz = cz + ox * Math.sin(a + Math.PI / 2) + oz * Math.sin(a);
      const obj = pod(COND_COLORS[c]);
      obj.position.set(px, 9, pz);
      obj.userData = { ...obj.userData, gid: gr.id };
      g.add(obj);
      const seats = gr.members.map((_, j) => {
        const t = (j / 6) * Math.PI * 2;
        return new THREE.Vector3(px + Math.cos(t) * 1.75, 9.1, pz + Math.sin(t) * 1.75);
      });
      POD[gr.id] = { obj, pos: new THREE.Vector3(px, 9, pz), seats, cond: c, angle: a };
      // pickable invisible disc
      const hit = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.7, 2.6, 16), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.set(px, 10, pz);
      hit.userData = { gid: gr.id };
      g.add(hit);
      POD[gr.id].hit = hit;
    });
  });
  // crowd (act1 people)
  crowd = new Crowd(W, D.people);
  const perDept = {};
  D.people.forEach((p) => {
    const A = deptAnchor(p.dept), k = (perDept[p.dept] = (perDept[p.dept] || 0) + 1) - 1;
    const col = k % 6, row = Math.floor(k / 6);
    const lx = (col - 2.5) * 1.15, lz = (row - 2) * 1.15;
    p._home = new THREE.Vector3(A.x + lx * Math.cos(A.a + Math.PI / 2) + lz * Math.cos(A.a), 0.25, A.z + lx * Math.sin(A.a + Math.PI / 2) + lz * Math.sin(A.a));
    p._face = -A.a - Math.PI / 2;
    crowd.place(crowd.idx[p.id], p._home, p._face);
  });
  // legend
  const st = D.stats && D.stats.cond;
  $("#condLegend").innerHTML = Object.entries(D.conditions).map(([k, c]) =>
    `<div class="lg" data-cond="${k}"><i style="color:${COND_COLORS[k]};background:${COND_COLORS[k]}"></i><b>${c.label}</b>${c.desc}` +
    (st ? `<span class="v" title="논문식 성과 Y 평균">Y ${st[k].Y[0].toFixed(2)}</span>` : "") + "</div>").join("");
  $("#btnForm").onclick = () => formClubs(true);
  $("#btnFloor").onclick = () => formClubs(false);
}

let formed = false;
function formClubs(on, instant = false) {
  formed = on;
  W.clearLabels();
  D.groups.forEach((gr) => {
    const P = POD[gr.id];
    gr.members.forEach((pid, j) => {
      const i = crowd.idx[pid], p = D.people[i];
      if (on) crowd.moveTo(i, P.seats[j], instant ? 0.01 : 2.4, instant ? 0 : Math.random() * 1.2, Math.atan2(P.pos.x - P.seats[j].x, P.pos.z - P.seats[j].z));
      else crowd.moveTo(i, p._home, instant ? 0.01 : 2.2, instant ? 0 : Math.random() * 0.8, p._face);
    });
  });
  if (on) {
    W.flyCamera([0, 58, 68], [0, 5, 4], 2.4);
    Object.entries(D.conditions).forEach(([k, c]) => {
      const gs = D.groups.filter((x) => x.cond === k), P = POD[gs[0].id];
      const a = P.angle, L = W.label(`<b style="color:${COND_COLORS[k]}">${c.label}</b> · ${c.desc}`, [Math.cos(a) * 31, 13, Math.sin(a) * 31], "l3 big");
    });
  } else {
    W.flyCamera([0, 30, 44], [0, 2, 0], 2.2);
    for (const d of Object.keys(DEPT_COLORS)) {
      const A = deptAnchor(d);
      W.label(`<span style="color:${DEPT_COLORS[d]}">●</span> ${d}부`, [A.x * 1.32, 1.2, A.z * 1.32], "l3");
    }
  }
}

function enterAct1() {
  G.act1.visible = true;
  crowd.setVisible(true);
  $("#a1Player").hidden = true;
  $("#a1Detail").innerHTML = `<div class="empty">공중의 회의실(동아리)을 클릭하면<br>석 달 치 회의를 재생합니다.<br><br><span style="font-size:12px">색 = 구성 유형 · 사람 색 = 소속 부서 · 키 = 직급</span></div>`;
  formClubs(true);
  W.pickables = Object.values(POD).map((p) => p.hit);
  W.onPick = (u) => u.gid && openClub(u.gid);
  W.onHover = (o) => { W.canvas.style.cursor = o ? "pointer" : ""; };
}

// meeting playback ---------------------------------------------------------
async function openClub(gid, topicIdx = 0) {
  const my = ++playToken;
  const gr = D.groups.find((x) => x.id === gid), P = POD[gid], cond = D.conditions[gr.cond];
  if (!formed) formClubs(true, true);
  const out = new THREE.Vector3(P.pos.x, 0, P.pos.z).normalize();
  W.flyCamera([P.pos.x + out.x * 9, P.pos.y + 6.5, P.pos.z + out.z * 9], [P.pos.x, P.pos.y + 1.2, P.pos.z], 1.8);
  W.clearLabels();
  crowd.clearGlow();
  const mems = gr.members.map((id) => D.people.find((p) => p.id === id));
  const meets = D.meetings.filter((m) => m.group === gid);
  const gstat = D.stats ? D.stats.groups.find((x) => x.group === gid) : null;
  const panel = $("#a1Detail");
  const topic = D.topics[topicIdx], meet = meets[topicIdx];
  const held = new Set(mems.flatMap((m) => m.cards));
  panel.innerHTML = `
    <div class="dh"><h3>${esc(gr.name || gid)}</h3><span class="tag"><i style="background:${COND_COLORS[gr.cond]}"></i>${cond.label} · ${cond.desc}</span></div>
    <p style="margin:8px 0 0;font-size:12.5px">적극성 평균 ${gr.act_mean}${gstat ? ` · 논문식 성과 Y <b>${gstat.Y.toFixed(2)}</b> · 전문가 ${gstat.expert.toFixed(2)} · 동료 ${gstat.peer.toFixed(2)}` : ""}</p>
    <div class="members">${mems.map((m) => `<div class="mem" data-pid="${m.id}"><b>${esc(m.name)}</b>${m.dept} · ${m.title}<br>${m.age}세 · 적극성 ${m.activeness}</div>`).join("")}</div>
    <p style="margin:14px 0 2px;font-size:12px;color:var(--tx3)">${topic.month} · ${esc(topic.title)} — 정보 카드 (금색 테두리 = 구성원이 가진 카드, 채워짐 = 회의에서 나온 카드)</p>
    <div class="cards">${Object.keys(topic.cards).map((k) => `<span class="card ${held.has(k) ? "held" : ""}" data-card="${k}" title="${esc(topic.cards[k])}">${cardName(k)}</span>`).join("")}</div>
    <div class="log" id="a1Log"></div>`;
  // player
  $("#a1Player").hidden = false;
  $("#a1Topics").innerHTML = D.topics.map((t, i) => `<button class="${i === topicIdx ? "on" : ""}" data-i="${i}">${t.month}</button>`).join("");
  $$("#a1Topics button").forEach((b) => (b.onclick = () => openClub(gid, +b.dataset.i)));
  let paused = false;
  $("#a1Play").textContent = "❚❚";
  $("#a1Play").onclick = () => { paused = !paused; $("#a1Play").textContent = paused ? "▶" : "❚❚"; };
  const log = $("#a1Log");
  let bubble = null;
  for (let ti = 0; ti < meet.turns.length; ti++) {
    if (my !== playToken) return;
    while (paused) { await sleep(150); if (my !== playToken) return; }
    const t = meet.turns[ti], i = crowd.idx[t.pid];
    crowd.clearGlow(); crowd.setGlow(t.pid, 1);
    $$(".mem", panel).forEach((e) => e.classList.toggle("talk", e.dataset.pid === t.pid));
    W.removeLabel(bubble);
    const seat = crowd.pos[i];
    bubble = W.label(`<div class="bw">${esc(t.title)} ${esc(t.name)}${t.pressure ? " · 위계 압력" : ""}</div>${esc(t.text)}`, [seat.x, seat.y + 2.3, seat.z], "bubble" + (t.pressure ? " press" : ""));
    const chips = [`<span class="chip">${esc(t.stance || "")}</span>`,
      ...(t.new_cards || t.cards || []).map((c) => `<span class="chip gold">새 정보 · ${cardName(c)}</span>`),
      t.own_share ? `<span class="chip">자기 카드 공개</span>` : "",
      t.pressure ? `<span class="chip warn">위계 압력</span>` : "", `<span class="chip model">${MODEL_NAME[t.model] || t.model} · ${t.tps} tok/s</span>`];
    log.insertAdjacentHTML("beforeend", `<div class="ln ${t.pressure ? "pressure" : ""}"><div class="who"><b>${esc(t.title)} ${esc(t.name)}</b>${chips.join("")}</div>${esc(t.text)}</div>`);
    log.lastElementChild.scrollIntoView({ block: "nearest", behavior: "smooth" });
    for (const c of t.new_cards || t.cards || []) {
      W.fly([seat.x, seat.y + 1.6, seat.z], [P.pos.x, P.pos.y + 0.8, P.pos.z], "#fbbf24", 0.9, 1.1, 1.5);
      const el = $(`.card[data-card="${c}"]`, panel);
      el && el.classList.add("on");
    }
    $("#a1Fill").style.width = ((ti + 1) / meet.turns.length) * 100 + "%";
    const dur = Math.min(7000, Math.max(2300, t.text.length * 42)) / +$("#a1Speed").value;
    await sleep(dur);
  }
  W.removeLabel(bubble);
  crowd.clearGlow();
  if (my !== playToken) return;
  const pr = meet.proposal;
  if (pr.submit) {
    W.fly([P.pos.x, P.pos.y + 1, P.pos.z], [0, 12, 0], "#7dd3fc", 1.6, 2.2, 6);
    await sleep(1500);
    for (const r of pr.peer || []) {
      const rp = crowd.pos[crowd.idx[r.rater]];
      W.fly([rp.x, rp.y + 1.6, rp.z], [0, 12, 0], "#fbbf24", 1.1 + Math.random() * 0.6, 0.7, 4);
    }
    (pr.expert || []).forEach((e, k) => W.fly([Math.cos(k * 2.1) * 30, 26, Math.sin(k * 2.1) * 30], [0, 12, 0], "#c084fc", 1.4, 1.3, 2));
  }
  const avg = (a) => (a && a.length ? (a.reduce((x, y) => x + y.score, 0) / a.length).toFixed(2) : "–");
  log.insertAdjacentHTML("beforeend", pr.submit ? `
    <div class="prop"><span class="chip model">${MODEL_NAME[pr.model] || ""} · 동아리 대표 작성</span><h4 style="margin-top:8px">${esc(pr.title)}</h4>
      <div style="font-size:12.5px;color:var(--tx2);line-height:1.6">${esc(pr.summary)}</div>
      <ul>${(pr.actions || []).map((a) => `<li>${esc(a)}</li>`).join("")}</ul>
      <div class="cards">${(pr.cards_used || []).map((c) => `<span class="card on">${cardName(c)}</span>`).join("") || '<span class="chip">결합된 카드 없음</span>'}</div>
      <div class="scores"><div class="score"><b>${avg(pr.peer)}</b>동료 8명 · Mi:dm</div><div class="score"><b>${avg(pr.expert)}</b>전문가 3명 · gpt-oss</div></div>
      ${(pr.expert || []).map((e) => `<p style="font-size:12px;margin:8px 0 0"><b>${esc(e.lens)} ${e.score}</b> ${esc(e.reason)}</p>`).join("")}
    </div>` : `<div class="prop" style="border-color:rgba(251,113,133,.4)"><h4>이번 달은 제출하지 않음</h4><div style="font-size:12.5px;color:var(--tx2)">${esc(pr.reason || "")}</div></div>`);
  log.lastElementChild.scrollIntoView({ block: "nearest", behavior: "smooth" });
  await sleep(6000 / +$("#a1Speed").value);
  if (my === playToken && topicIdx < D.topics.length - 1) openClub(gid, topicIdx + 1);
}

window.__openFirst = () => openClub(D.groups[0].id);

function cardName(k) {
  return { H: "주택관리", C: "건설기술", F: "시설안전", U: "도시재생", M: "경영지원", D: "디지털", V: "고참 경험", Y: "청년 감각" }[k] || k;
}

// ------------------------------------------------------------------ act 2
const NODE = {};
function buildAct2() {
  const g = (G.act2 = new THREE.Group());
  W.scene.add(g);
  // central H3Lab table
  const table = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.6, 0.9, 64), new THREE.MeshStandardMaterial({ color: "#3a2a1c", roughness: 0.55, metalness: 0.1, emissive: "#ff9a3c", emissiveIntensity: 0.05 }));
  table.position.y = 0.6;
  g.add(table);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(3.55, 0.06, 8, 96), new THREE.MeshBasicMaterial({ color: "#fbbf24" }));
  rim.rotation.x = Math.PI / 2; rim.position.y = 1.06; g.add(rim);
  NODE.center = new THREE.Vector3(0, 2.2, 0);
  const teams = Object.keys(D.teams);
  teams.forEach((t, i) => {
    const a = (i / teams.length) * Math.PI * 2 - Math.PI / 2 + Math.PI, R = 11;
    const p = hexPad(D.teams[t].color, 3.3);
    p.position.set(Math.cos(a) * R, 0.12, Math.sin(a) * R);
    g.add(p);
    NODE[t] = new THREE.Vector3(Math.cos(a) * R, 2.2, Math.sin(a) * R);
    NODE[t + "_pad"] = p;
  });
  NODE.ceo = new THREE.Vector3(0, 2.6, -1.4);
  NODE.pm = new THREE.Vector3(0, 2.6, 1.4);
  // client portals
  D.clients.forEach((c, i) => {
    const x = (i - 1) * 14, z = -26;
    const arch = new THREE.Mesh(new THREE.TorusGeometry(4, 0.22, 12, 64, Math.PI), new THREE.MeshBasicMaterial({ color: "#e2e8f0" }));
    arch.position.set(x, 0, z); g.add(arch);
    const fill = new THREE.Mesh(new THREE.CircleGeometry(3.8, 48, 0, Math.PI), new THREE.MeshBasicMaterial({ color: "#7dd3fc", transparent: true, opacity: 0.08, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    fill.position.set(x, 0, z); g.add(fill);
    NODE["client_" + c.id] = new THREE.Vector3(x, 3, z);
    NODE["arch_" + c.id] = { arch, fill };
  });
  // topology lines container + bottleneck queue
  G.links = new THREE.Group(); g.add(G.links);
  G.queue = new THREE.Group(); g.add(G.queue);
  // staff avatars
  const people = [
    { id: "ceo", color: "#fbbf24", grade: 2 }, { id: "pm", color: "#7dd3fc", grade: 4 },
    ...teams.map((t) => ({ id: t, color: D.teams[t].color, grade: 5 })),
    ...teams.map((t) => ({ id: t + "2", color: D.teams[t].color, grade: 6 })),
    ...["g1", "g2", "g3", "g4"].map((id) => ({ id, color: "#94a3b8", grade: 5 })),
    ...D.clients.map((c) => ({ id: "cl_" + c.id, color: "#e2e8f0", grade: 3 })),
  ];
  staff = new Crowd(W, people);
  staff.place(staff.idx.ceo, new THREE.Vector3(0, 1.05, -1.4), 0);
  staff.place(staff.idx.pm, new THREE.Vector3(0, 1.05, 1.4), Math.PI);
  teams.forEach((t) => {
    const v = NODE[t];
    staff.place(staff.idx[t], new THREE.Vector3(v.x - 0.8, 0.25, v.z), Math.atan2(-v.x, -v.z));
    staff.place(staff.idx[t + "2"], new THREE.Vector3(v.x + 0.8, 0.25, v.z), Math.atan2(-v.x, -v.z));
  });
  ["g1", "g2", "g3", "g4"].forEach((id, k) => {
    const a = (k / 4) * Math.PI * 2;
    staff.place(staff.idx[id], new THREE.Vector3(Math.cos(a) * 5.5, 0.25, Math.sin(a) * 5.5 + 30), 0);
  });
  D.clients.forEach((c) => { const v = NODE["client_" + c.id]; staff.place(staff.idx["cl_" + c.id], new THREE.Vector3(v.x, 0.25, v.z + 1.5), 0); });
  // UI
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
  showProjectSummary();
}

function link(a, b, color, opacity = 0.5, width = 1) {
  const A = a.clone(), B = b.clone(), M = A.clone().lerp(B, 0.5); M.y += 2.5 + A.distanceTo(B) * 0.08;
  const pts = new THREE.QuadraticBezierCurve3(A, M, B).getPoints(40);
  const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.035 * width, 6), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
  G.links.add(tube);
}

function layoutStruct() {
  G.links.clear();
  G.queue.clear();
  const teams = Object.keys(D.teams);
  const cl = NODE["client_" + C2];
  const isC = S2 === "C";
  teams.forEach((t) => {
    NODE[t + "_pad"].visible = !isC;
    staff.setGlow(t, 0);
  });
  // move avatars: in C the specialists step back and generalists come in
  teams.forEach((t, k) => {
    const v = NODE[t];
    const far = new THREE.Vector3(v.x, -8, v.z);
    staff.moveTo(staff.idx[t], isC ? far : new THREE.Vector3(v.x - 0.8, 0.25, v.z), 1.6);
    staff.moveTo(staff.idx[t + "2"], isC ? far : new THREE.Vector3(v.x + 0.8, 0.25, v.z), 1.6);
  });
  ["g1", "g2", "g3", "g4"].forEach((id, k) => {
    const v = NODE[teams[k]];
    staff.moveTo(staff.idx[id], isC ? new THREE.Vector3(v.x * 0.55, 0.25, v.z * 0.55) : new THREE.Vector3(v.x * 0.55, -8, v.z * 0.55), 1.6);
  });
  staff.moveTo(staff.idx.ceo, S2 === "A" ? new THREE.Vector3(0, 1.05, -1.4) : new THREE.Vector3(0, -8, -1.4), 1);
  staff.moveTo(staff.idx.pm, S2 === "B" ? new THREE.Vector3(0, 1.05, 1.4) : new THREE.Vector3(0, -8, 1.4), 1.4);
  if (S2 === "A") {
    teams.forEach((t) => link(NODE[t], NODE.ceo, STRUCT_COLORS.A, 0.55, 1.4));
    link(NODE.ceo, cl, "#fbbf24", 0.6, 1.6);
  } else if (S2 === "B") {
    teams.forEach((t) => { link(NODE[t], NODE.pm, D.teams[t].color, 0.5, 1.1); link(NODE[t], cl, D.teams[t].color, 0.22, 0.7); });
    link(NODE.pm, cl, "#7dd3fc", 0.65, 1.6);
    for (let i = 0; i < teams.length; i++) link(NODE[teams[i]], NODE[teams[(i + 1) % teams.length]], "#a78bfa", 0.14, 0.6);
  } else {
    teams.slice(0, 4).forEach((t) => link(new THREE.Vector3(NODE[t].x * 0.55, 2, NODE[t].z * 0.55), NODE.center, "#94a3b8", 0.45, 1));
    link(NODE.center, cl, "#94a3b8", 0.55, 1.4);
  }
  D.clients.forEach((c) => { const a = NODE["arch_" + c.id]; a.fill.material.opacity = c.id === C2 ? 0.22 : 0.05; a.arch.material.color.set(c.id === C2 ? "#7dd3fc" : "#475569"); });
  W.clearLabels();
  teams.forEach((t) => !isC && W.label(`<span style="color:${D.teams[t].color}">◆</span> ${D.teams[t].name}`, [NODE[t].x, 4.2, NODE[t].z], "l3"));
  if (isC) ["기술 구현", "사업·운영", "콘텐츠·디자인", "교육·지원"].forEach((r, k) => W.label(`제너럴리스트 · ${r}`, [NODE[teams[k]].x * 0.55, 3.2, NODE[teams[k]].z * 0.55], "l3 dim"));
  W.label("H3Lab", [0, 4.4, 0], "l3 big");
  if (S2 === "A") W.label("대표", [0, 3.8, -1.4], "l3 dim");
  if (S2 === "B") W.label("PM", [0, 3.8, 1.4], "l3 dim");
  D.clients.forEach((c) => W.label(c.name, [NODE["client_" + c.id].x, 5.4, NODE["client_" + c.id].z], c.id === C2 ? "l3 big" : "l3 dim"));
}

function proj() { return D.projects.find((p) => p.client === C2 && p.struct === S2 && p.rep === 0); }

function showProjectSummary() {
  const p = proj(), c = D.clients.find((x) => x.id === C2), sp = D.stats && D.stats.projects.find((x) => x.id === p.id);
  const allS = D.stats ? D.stats.struct[S2] : null;
  $("#a2Detail").innerHTML = `
    <div class="dh"><h3>${esc(c.name)}</h3></div>
    <p style="font-size:13px">${esc(c.brief)}</p>
    <div class="scores">
      <div class="score"><b>${sp ? sp.expert.toFixed(1) : "–"}</b>전문가 · gpt-oss</div>
      <div class="score"><b>${sp ? sp.panel_final.toFixed(1) : "–"}</b>고객 현업 · Mi:dm</div>
      <div class="score"><b>${sp ? sp.covered : "–"}/5</b>숨은 사정 반영</div>
      <div class="score"><b>${sp ? sp.days.toFixed(1) : "–"}</b>소요(가상일)</div>
    </div>
    ${allS ? `<p class="note" style="margin-top:12px">${D.structures[S2].name} 전체(${D.stats.projects.filter((x) => x.struct === S2).length}개 프로젝트) 평균 — 전문가 ${allS.expert[0].toFixed(2)}, 고객 ${allS.panel_final[0].toFixed(2)}, 사정 반영 ${allS.covered[0].toFixed(1)}/5, ${allS.days[0].toFixed(1)}일</p>` : ""}
    <div class="log" id="a2Log"></div>`;
}

function enterAct2() {
  G.act2.visible = true;
  staff.setVisible(true);
  W.flyCamera([0, 30, 34], [0, 1, -6], 2.2);
  setStruct(S2);
  setClient(C2);
  $("#a2Player").hidden = true;
}

async function playProject() {
  const my = ++playToken;
  const p = proj(), log = $("#a2Log");
  showProjectSummary();
  const L = $("#a2Log");
  layoutStruct();
  $("#a2Player").hidden = false;
  W.flyCamera([12, 22, 26], [0, 2, -8], 1.8);
  const cl = NODE["client_" + C2];
  const integ = S2 === "A" ? NODE.ceo : S2 === "B" ? NODE.pm : NODE.center;
  const teamNode = (who) => {
    const k = Object.keys(D.teams).find((t) => D.teams[t].name === who || t === who);
    if (k) return S2 === "C" ? new THREE.Vector3(NODE[k].x * 0.55, 2, NODE[k].z * 0.55) : NODE[k];
    const roles = ["기술 구현", "사업·운영", "콘텐츠·디자인", "교육·지원"], ri = roles.indexOf(who);
    if (ri >= 0) { const t = Object.keys(D.teams)[ri]; return new THREE.Vector3(NODE[t].x * 0.55, 2, NODE[t].z * 0.55); }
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
    if (e.t === "kickoff") { W.fly(cl.toArray(), NODE.center.toArray(), "#e2e8f0", 1.6, 2, 6); html = `<div class="who"><b>고객 브리핑</b></div>${esc(e.text)}`; }
    else if (e.t === "qa") {
      const from = e.who === "대표" ? NODE.ceo : e.who === "PM" ? NODE.pm : e.who === "팀 리더" ? NODE.center : teamNode(e.who);
      W.fly(from.toArray(), cl.toArray(), "#7dd3fc", 1.3, 1, 5);
      setTimeout(() => W.fly(cl.toArray(), from.toArray(), "#f0abfc", 1.3, 1.2, 5), 1300);
      html = `<div class="who"><b>${esc(e.who)} → 고객</b>${mtag}</div><b style="color:var(--tx)">Q.</b> ${esc(e.q)}<br><b style="color:#f0abfc">A.</b> ${esc(e.a)}`;
      wait = 5200;
    } else if (e.t === "plan") {
      const from = teamNode(e.who);
      W.fly(from.toArray(), integ.toArray(), "#a78bfa", 1.2, 1, 3);
      html = `<div class="who"><b>${esc(D.teams[e.who] ? D.teams[e.who].name : e.who)} 실행안</b>${mtag}</div>${esc(e.text).replace(/\n/g, "<br>")}`;
      wait = 3600;
    } else if (e.t === "bottleneck") {
      for (let k = 0; k < 3; k++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.22, 0.65), new THREE.MeshBasicMaterial({ color: "#fb7185" }));
        b.position.set(1.2, 1.2 + q * 0.26, -1.4); q++;
        G.queue.add(b);
      }
      W.burst(NODE.ceo, "#fb7185", 30, 1);
      W.label(`⚠ ${esc(e.text)}`, [NODE.ceo.x, NODE.ceo.y + 3.2, NODE.ceo.z], "l3").tag = "tmp";
      html = `<div class="who"><b style="color:var(--bad)">병목</b></div>${esc(e.text)}`;
      wait = 3200;
    } else if (e.t === "wait") {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.06, 8, 64, Math.PI * 1.6), new THREE.MeshBasicMaterial({ color: "#fbbf24" }));
      ring.position.copy(NODE.ceo).add(new THREE.Vector3(0, 0.6, 0)); ring.rotation.x = Math.PI / 2;
      G.queue.add(ring);
      W.tween(2.6, (k) => (ring.rotation.z = k * 12), () => G.queue.remove(ring));
      html = `<div class="who"><b style="color:var(--warm)">대기</b></div>${esc(e.text)}`;
    } else if (e.t === "review") { W.fly(NODE.domain.toArray(), NODE.pm.toArray(), "#f472b6", 1.2, 1.2, 3); html = `<div class="who"><b>도메인 자문 검토</b>${mtag}</div>${esc(e.text)}`; wait = 3800; }
    else if (e.t === "draft" || e.t === "final") {
      W.fly(integ.toArray(), cl.toArray(), e.t === "final" ? "#34d399" : "#7dd3fc", 1.8, e.t === "final" ? 3 : 2, 7);
      if (e.t === "final") setTimeout(() => { W.burst(cl, "#34d399", 80, 2); NODE["arch_" + C2].fill.material.opacity = 0.45; }, 1800);
      html = `<div class="who"><b>${e.t === "final" ? "최종 제안" : "초안"} · ${esc(e.who)}</b>${mtag}</div><div style="white-space:pre-wrap;font-size:12.5px">${esc(e.text)}</div>`;
      wait = 6000;
    } else if (e.t === "feedback") {
      W.fly(cl.toArray(), integ.toArray(), e.score >= 4 ? "#34d399" : e.score >= 3 ? "#fbbf24" : "#fb7185", 1.3, 1, 4);
      html = `<div class="who"><b>${esc(e.who)} 피드백 · ${e.score}/5</b>${mtag}</div>${esc(e.text)}`;
      wait = 3600;
    } else if (e.t === "route") { const tn = teamNode((e.text.split("-")[0] || "").trim()); W.fly(NODE.pm.toArray(), tn.toArray(), "#7dd3fc", 1.1, 0.9, 2); html = `<div class="who"><b>PM 배분</b>${mtag}</div>${esc(e.text)}`; wait = 2600; }
    L.insertAdjacentHTML("beforeend", `<div class="ln ${e.t === "bottleneck" ? "pressure" : ""}">${html}</div>`);
    L.lastElementChild.scrollIntoView({ block: "nearest", behavior: "smooth" });
    await sleep(wait);
    W.clearLabels("tmp");
  }
  // outcome
  const c = D.clients.find((x) => x.id === C2);
  L.insertAdjacentHTML("beforeend", `<div class="prop"><h4>숨은 사정 — 드러남 / 반영</h4>
    ${Object.entries(c.hidden).map(([k, v]) => `<p style="font-size:12px;margin:6px 0"><span class="chip ${p.covered && p.covered.includes(k) ? "gold" : p.revealed && p.revealed.includes(k) ? "" : "warn"}">${p.covered && p.covered.includes(k) ? "반영" : p.revealed && p.revealed.includes(k) ? "들었지만 미반영" : "모름"}</span> ${esc(v)}</p>`).join("")}
    ${(p.expert || []).map((e) => `<p style="font-size:12px;margin:8px 0 0"><b>${esc(e.lens)} ${e.score}/5</b> ${esc(e.reason)}</p>`).join("")}</div>`);
  L.lastElementChild.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

// ------------------------------------------------------------------ constellation
const STAR = [];
function buildStars() {
  const g = (G.stars = new THREE.Group());
  W.scene.add(g);
  const items = [];
  D.meetings.forEach((m) => m.proposal.submit && m.proposal.embed3 && items.push({ kind: 1, m, e: m.proposal.embed3, idx: m.proposal.emb_idx }));
  D.projects.forEach((p) => p.final && p.embed3 && items.push({ kind: 2, p, e: p.embed3, idx: p.emb_idx }));
  const byIdx = {};
  // standardize each axis (PCA output is dominated by a few outliers), clip, then spread
  for (let d = 0; d < 3; d++) {
    const v = items.map((it) => it.e[d]), mu = v.reduce((a, b) => a + b, 0) / v.length;
    const sd = Math.sqrt(v.reduce((a, b) => a + (b - mu) ** 2, 0) / v.length) || 1;
    items.forEach((it) => { it.z = it.z || []; it.z[d] = Math.max(-2.4, Math.min(2.4, (it.e[d] - mu) / sd)); });
  }
  items.forEach((it) => {
    const gr = it.kind === 1 ? D.groups.find((x) => x.id === it.m.group) : null;
    const color = it.kind === 1 ? COND_COLORS[gr.cond] : STRUCT_COLORS[it.p.struct];
    const ex = it.kind === 1 ? it.m.proposal.expert : it.p.expert;
    const sc = ex && ex.length ? ex.reduce((a, b) => a + b.score, 0) / ex.length : 3;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: W.glowTex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    const pos = new THREE.Vector3(it.z[0] * 9, it.z[1] * 6 + 12, it.z[2] * 9);
    s.position.copy(pos);
    const base = (it.kind === 2 ? 1.5 : 0.7) + sc * 0.22;
    s.scale.setScalar(base);
    s.userData = { it, base, color, score: sc, gr };
    g.add(s);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.12 + sc * 0.03, 12, 10), new THREE.MeshBasicMaterial({ color: "#ffffff" }));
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
  g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: "#8aa4ff", transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending })));
  W.updaters.push((t) => { if (g.visible) STAR.forEach((s, i) => s.scale.setScalar(s.userData.base * (1 + Math.sin(t * 1.7 + i) * 0.08) * (s.userData.hot ? 1.8 : 1))); });
  $("#starLegend").innerHTML = Object.entries(D.conditions).map(([k, c]) => `<div class="lg"><i style="color:${COND_COLORS[k]};background:${COND_COLORS[k]}"></i><b>${c.label}</b>${c.desc}</div>`).join("") +
    Object.entries(D.structures).map(([k, s]) => `<div class="lg"><i style="color:${STRUCT_COLORS[k]};background:${STRUCT_COLORS[k]};width:15px;height:15px"></i><b>2막</b>${s.name}</div>`).join("");
}

function enterStars() {
  G.stars.visible = true;
  W.floor.visible = false;
  W.scene.fog.density = 0.004;
  W.flyCamera([6, 20, 40], [0, 12, 0], 2.4);
  W.autoRotate = 0.6;
  W.bloom.strength = 0.6;
  W.tween(0.1, () => {}, () => {});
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

// ------------------------------------------------------------------ results
function enterResults() {
  W.floor.visible = false;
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
  W.updaters.push((t) => { if (g.visible) gpu.userData.fans.forEach((f, i) => (f.children.slice(1, 10).forEach((p) => (p.rotation.z += 0.25 + i * 0.03)))); });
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
    // data stream particles to the GPU, density by generated tokens
    const n = 8 + Math.round(((m.gen_tokens || 0) / maxTok) * 40);
    const pos = new Float32Array(n * 3), ph = Array.from({ length: n }, () => Math.random());
    const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(pg, new THREE.PointsMaterial({ map: W.glowTex, color: col, size: 0.45, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    g.add(pts);
    const A = box.position.clone(), B = new THREE.Vector3(0, 4.6, 0);
    W.updaters.push((t) => {
      if (!g.visible) return;
      for (let k = 0; k < n; k++) {
        const u = (ph[k] + t * 0.25) % 1;
        pos[k * 3] = lerpN(A.x, B.x, u); pos[k * 3 + 1] = lerpN(A.y, B.y, u) + Math.sin(u * Math.PI) * 2; pos[k * 3 + 2] = lerpN(A.z, B.z, u);
      }
      pg.attributes.position.needsUpdate = true;
    });
  });
  // cards
  $("#modelCards").innerHTML = D.models.map((m, i) => `<div class="mc" data-i="${i}"><div class="bar" style="background:${makerColor[m.maker] || "#a78bfa"}"></div>
    <div><b>${esc(m.name)}</b> <span class="r">${esc(m.maker)}</span><div class="r">${esc(m.role)}</div><div class="r">${esc(m.file)} · ${m.file_gb} GB${m.vram_mib ? ` · VRAM ${(m.vram_mib / 1024).toFixed(1)} GB` : ""}${m.load_secs ? ` · 로드 ${m.load_secs}s` : ""}</div></div>
    <div class="n"><b>${m.calls.toLocaleString()}</b> 호출<br>${(m.gen_tokens / 1000).toFixed(1)}K 토큰<br>${m.median_tps ? m.median_tps + " tok/s" : "임베딩"}</div></div>`).join("");
  $$("#modelCards .mc").forEach((el) => (el.onclick = () => focusModel(+el.dataset.i)));
}
const lerpN = (a, b, t) => a + (b - a) * t;

function focusModel(i) {
  $$("#modelCards .mc").forEach((e) => e.classList.toggle("on", +e.dataset.i === i));
  const b = CART[i];
  const out = b.position.clone().normalize();
  W.autoRotate = 0;
  W.flyCamera([b.position.x + out.x * 9, b.position.y + 2, b.position.z + out.z * 9], b.position.toArray(), 1.4);
  W.burst(b.position, b.userData.col, 40, 1);
}

function enterEngine() {
  G.engine.visible = true;
  W.flyCamera([30, 20, 32], [0, 5, 0], 2.4);
  W.autoRotate = 0.8;
  W.clearLabels();
  CART.forEach((b) => W.label(esc(b.userData.model.name), [b.position.x, b.position.y + 2.8, b.position.z], "l3"));
  W.label("RTX 5070 Ti · 16 GB", [0, 6.2, 0], "l3 big");
  W.pickables = CART;
  W.onPick = (u) => focusModel(D.models.indexOf(u.model));
  W.onHover = (o) => (W.canvas.style.cursor = o ? "pointer" : "");
}
