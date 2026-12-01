// Arena chapter: customer-task track (civil safety inspection drawings), how local models grew, iteration log.
import { esc } from "./results.js";

const ROLE_COL = { member: "#94a3b8", crack: "#ef4444", mesh_crack: "#f97316", scaling: "#eab308", spalling: "#a855f7", efflorescence: "#22d3ee",
  leakage: "#3b82f6", rebar: "#f43f5e", dimension: "#475569", axis: "#334155", text: "#64748b", ignore: "#1f2937" };
const ROLE_KO = { member: "부재", crack: "균열", mesh_crack: "망상균열", scaling: "박리", spalling: "박락", efflorescence: "백태", leakage: "누수", rebar: "철근노출",
  dimension: "치수", axis: "축선", text: "문자", ignore: "무시" };
const GRADE_COL = { a: "#22c55e", b: "#84cc16", c: "#eab308", d: "#f97316", e: "#ef4444" };
const SYS_NAME = { "gptoss20b+rule": "gpt-oss-20b", "qwen36a3b+rule": "Qwen3.6-35B-A3B", "qwen38_27b+rule": "Qwen3.8-27B", "team_vote+rule": "팀 투표 (모델 3종)",
  "midm_mini+rule": "Mi:dm 2.0 Mini (학습 전)", "midm_civ1": "Mi:dm Mini + 아레나 v1", "midm_civ2": "Mi:dm Mini + 아레나 v2 (다양화)", "qwen3_4b+rule": "Qwen3-4B" };

function drawing(s, mode) {
  const xs = [], ys = [];
  s.polys.forEach((p) => p.p.forEach(([x, y]) => (xs.push(x), ys.push(y))));
  s.lines.forEach((l) => (xs.push(l.a[0], l.b[0]), ys.push(l.a[1], l.b[1])));
  const x0 = Math.min(...xs) - 1, x1 = Math.max(...xs) + 1, y0 = Math.min(...ys) - 1, y1 = Math.max(...ys) + 1.5;
  const W = 640, sc = W / (x1 - x0), H = (y1 - y0) * sc;
  const X = (x) => ((x - x0) * sc).toFixed(1), Y = (y) => ((y1 - y) * sc).toFixed(1);
  const role = (l) => (mode === "ai" ? s.roles_ai[l] : null);
  let g = `<svg class="chart dwg" viewBox="0 0 ${W} ${H.toFixed(0)}" style="background:${mode === "ai" ? "#0b1120" : "#f8fafc"};border-radius:10px">`;
  for (const p of s.polys) {
    const r = role(p.l), col = mode === "ai" ? ROLE_COL[r] || "#334155" : "#111827";
    const pts = p.p.map(([x, y]) => `${X(x)},${Y(y)}`).join(" ");
    const w = mode === "ai" && r === "crack" && s.widths[p.id] != null ? Math.min(4, 0.8 + s.widths[p.id] * 3) : r === "member" ? 1.6 : 1;
    g += p.c ? `<polygon points="${pts}" fill="${mode === "ai" && r && r !== "member" ? col + "55" : "none"}" stroke="${col}" stroke-width="${w}"/>`
      : `<polyline points="${pts}" fill="none" stroke="${col}" stroke-width="${w}"/>`;
  }
  for (const l of s.lines) { const r = role(l.l); g += `<line x1="${X(l.a[0])}" y1="${Y(l.a[1])}" x2="${X(l.b[0])}" y2="${Y(l.b[1])}" stroke="${mode === "ai" ? ROLE_COL[r] || "#334155" : "#111827"}" stroke-width="${r === "rebar" ? 2.5 : 0.8}"/>`; }
  for (const t of s.texts) g += `<text x="${X(t.x)}" y="${Y(t.y)}" font-size="${Math.max(7, sc * 0.13).toFixed(1)}" fill="${mode === "ai" ? "#94a3b8" : "#111827"}">${esc(t.t)}</text>`;
  if (mode === "ai") {
    // member grade badges at the member outline's top-right
    const boxes = s.polys.filter((p) => s.roles_ai[p.l] === "member" && p.c);
    for (const [name, m] of Object.entries(s.members)) {
      const b = boxes.find((p) => s.texts.some((t) => t.t.trim() === name && Math.abs(t.x - Math.min(...p.p.map((q) => q[0]))) < 1 && Math.abs(t.y - Math.max(...p.p.map((q) => q[1]))) < 1));
      if (!b) continue;
      const bx = Math.max(...b.p.map((q) => q[0])), by = Math.max(...b.p.map((q) => q[1]));
      const ok = m.grade === m.truth_grade;
      g += `<g><rect x="${(+X(bx) - 30).toFixed(1)}" y="${(+Y(by) - 2).toFixed(1)}" width="30" height="18" rx="5" fill="${GRADE_COL[m.grade]}"/><text x="${(+X(bx) - 15).toFixed(1)}" y="${(+Y(by) + 11).toFixed(1)}" font-size="11" font-weight="800" text-anchor="middle" fill="#0b1120">${m.grade.toUpperCase()}${ok ? "" : "?"}</text></g>`;
    }
  }
  return g + "</svg>";
}

function bars(items, max = 100) {
  const W = 460, L = 190, rh = 30;
  return `<svg class="chart" viewBox="0 0 ${W} ${items.length * rh + 10}">` + items.map((it, i) => {
    const y = 6 + i * rh, w = ((W - L - 50) * Math.max(0, it.v)) / max;
    return `<text x="0" y="${y + 15}" fill="#a7b0cc" font-size="12">${esc(it.label)}</text><rect x="${L}" y="${y + 3}" width="${w}" height="15" rx="4" fill="${it.color}"/>
      <text x="${L + w + 6}" y="${y + 15}" fill="#e8ecf8" font-size="12" font-weight="650">${it.v.toFixed(1)}</text>`;
  }).join("") + "</svg>";
}

export function renderArena(root, A) {
  const S = A.sets, keys = ["team_vote+rule", "qwen36a3b+rule", "qwen38_27b+rule", "gptoss20b+rule", "midm_mini+rule", "midm_civ1", "midm_civ2"];
  const row = (k) => { const v = S.val[k], f = S.far[k], f2 = S.far2 && S.far2[k], f3 = S.far3 && S.far3[k], t = S.test && S.test[k]; if (!v && !f) return "";
    const c = (o, m) => (o && o[m] != null ? o[m].toFixed(1) : "–");
    return `<tr><td>${esc(SYS_NAME[k] || k)}</td><td>${c(v, "D1_layers")}</td><td><b>${c(v, "D3_grade")}</b></td><td>${c(f, "D1_layers")}</td><td>${c(f, "W_cracks")}</td><td><b>${c(f, "D3_grade")}</b></td><td><b>${c(f2, "D3_grade")}</b></td><td><b>${c(f3, "D3_grade")}</b></td><td><b>${c(t, "D3_grade")}</b></td></tr>`; };
  const g = (set, k) => (S[set] && S[set][k] ? S[set][k].D3_grade : 0);
  root.innerHTML = `
  <p class="eyebrow">아레나 · 고객 과제로 자라는 언어모델</p>
  <h2>시뮬레이션이 정답을 알면,<br>모델은 <em>스스로 자랄 수 있다</em></h2>
  <p>조직 실험실의 교훈을 AI 팀 설계에 그대로 썼습니다. 서로 다른 모델이 <b>독립적으로 먼저</b> 풀고(익명 사전 게시가 유일하게 효과), 결정적 엔진이 <b>실행 결과로</b> 검증하고(평가 모델끼리는 일치도가 낮았음),
    검증을 통과한 풀이만 작은 모델의 학습 데이터가 됩니다. 처음 보는 표기 관행으로 만든 <b>먼 시험</b>을 따로 두어, 생성기 스타일만 외운 성장은 걸러 냅니다.</p>
  <div class="box" style="margin-top:14px">${loopSvg()}</div>

  <h3>첫 트랙 · 토목 시설물 정밀안전점검 외관조사망도 (DXF)</h3>
  <div class="grid3">
    <div class="box"><h4>D1 레이어 해석</h4><p style="font-size:13px">회사마다 다른 명명(한글·영문·회사 코드+범례·펜 굵기)에서 균열·망상균열·박리·박락·백태·누수·철근노출·부재를 가려냅니다. <b>LLM</b></p></div>
    <div class="box"><h4>W 균열폭 판독</h4><p style="font-size:13px">"C0.3", "W=0.3 L=1.20", 폭이 레이어 이름에만 있는 경우, 펜 굵기 숫자 함정, 이웃 균열의 주기. <b>LLM + 결정적 판독</b></p></div>
    <div class="box"><h4>D2·D3 물량과 상태등급</h4><p style="font-size:13px">부재별 균열 길이(폭 구간별)·손상 면적·철근노출 길이를 계산하고 기준표로 부재 등급을 냅니다. <b>결정적 엔진</b> (기준표는 예시, 고객 기준으로 교체 예정)</p></div>
  </div>

  <div class="seg small" id="dwgSeg" style="margin-top:16px">${A.samples.map((s, i) => `<button data-i="${i}" class="${i ? "" : "on"}">${i ? "먼 시험2 도면 (MTEXT·블록)" : "val 도면"} · ${esc(s.style)} 명명 · ${esc(s.unit)}</button>`).join("")}</div>
  <div class="grid2" id="dwgPair"></div>
  <p class="note" id="dwgNote"></p>

  <h3>점수표 <span style="font-size:13px;color:var(--tx3)">(D1 레이어 · W 균열폭 · D3 부재 상태등급, %)</span></h3>
  <div class="box"><table class="t"><tr><th>시스템</th><th>val D1</th><th>val D3</th><th>먼 시험 D1</th><th>먼 시험 W</th><th>먼 시험 D3</th><th>먼 시험2 D3</th><th>먼 시험3 D3</th><th>봉인 test D3</th></tr>
    ${keys.map(row).join("")}</table>
    <p style="font-size:12.5px;margin:10px 0 0">val = 개발에 쓰지 않은 같은 관행의 도면 30장 · 먼 시험 = 학습에 없던 명명·주기·지시선·부재명·cm 단위 40장 · 먼 시험2 = 여기에 실제 CAD 습관(서식 코드 MTEXT, 블록 기호)까지 40장 · 먼 시험3 = 여기에 도형 종류 다양성(LINE 4개로 그린 부재, LINE 연결·구형 POLYLINE 균열, 해치만 칠한 손상 면적)까지 40장 · 봉인 test = 반복 11에서 한 번만 연 40장(그 뒤 개선은 먼 시험으로만 확인).</p>
    <p style="margin:12px 0 0"><a class="paperlink" href="data/sample_report.html" target="_blank">📄 고객용 판독 보고서 예시 (먼 시험2 도면 1장, Mi:dm Mini + 아레나 v2)</a></p></div>

  <h3>작은 모델의 성장 — Mi:dm 2.0 Mini (2.3B, 국산, 미니 PC 등급)</h3>
  <div class="grid2">
    <div class="box"><h4>val (익숙한 관행)</h4>${bars([{ label: "학습 전", v: g("val", "midm_mini+rule"), color: "#64748b" }, { label: "아레나 v1", v: g("val", "midm_civ1"), color: "#a78bfa" }, { label: "아레나 v2 (다양화)", v: g("val", "midm_civ2"), color: "#34d399" }, { label: "참고: 35B-A3B", v: g("val", "qwen36a3b+rule"), color: "#38bdf8" }])}</div>
    <div class="box"><h4>먼 시험 (처음 보는 관행)</h4>${bars([{ label: "학습 전", v: g("far", "midm_mini+rule"), color: "#64748b" }, { label: "아레나 v1", v: g("far", "midm_civ1"), color: "#a78bfa" }, { label: "아레나 v2 (다양화)", v: g("far", "midm_civ2"), color: "#34d399" }, { label: "참고: 35B-A3B", v: g("far", "qwen36a3b+rule"), color: "#38bdf8" }])}</div>
  </div>

  <h3>반복 기록 (자율 개선, 12/2 새벽)</h3>
  <div class="box"><table class="t"><tr><th>#</th><th>바꾼 것</th><th>발견</th><th>지표</th></tr>
    ${A.iterations.map((it) => `<tr><td>${it.n}<br><span style="color:var(--tx3);font-size:11px">${it.time}</span></td><td style="text-align:left">${esc(it.change)}</td><td style="text-align:left">${esc(it.finding)}</td><td style="text-align:left">${esc(it.metric)}</td></tr>`).join("")}</table></div>
  <div class="caveat">모든 도면은 생성기가 만든 합성 도면입니다. 상태평가 기준표는 예시이며 고객사 기준표로 교체해야 합니다. 실제 외관조사망도 표본으로 만든 숨김 세트가 최종 판정입니다. 고객 실자료는 고객 PC 안에서만 다룹니다.</div>`;
  const show = (i) => {
    const s = A.samples[i];
    document.getElementById("dwgPair").innerHTML = `<div class="box"><h4>엔지니어가 받는 도면</h4><div class="sub">${esc(s.file)} · 레이어 ${Object.keys(s.roles_true).length}개</div>${drawing(s, "raw")}</div>
      <div class="box"><h4>AI가 읽은 결과 · ${esc(SYS_NAME[s.model] || s.model)}</h4><div class="sub">색 = 레이어 역할, 균열 굵기 = 판독 폭, 배지 = 부재 상태등급 (?는 정답과 다름)</div>${drawing(s, "ai")}
      <div class="cards" style="margin-top:8px">${Object.entries(ROLE_COL).slice(0, 8).map(([r, c]) => `<span class="chip" style="color:${c}">● ${ROLE_KO[r]}</span>`).join("")}</div></div>`;
    const ok = Object.values(s.members).filter((m) => m.grade === m.truth_grade).length;
    document.getElementById("dwgNote").textContent = `부재 ${Object.keys(s.members).length}개 중 ${ok}개 등급 일치. 레이어 역할: ` +
      Object.entries(s.roles_true).map(([l, r]) => `${l}→${ROLE_KO[r]}${s.roles_ai[l] === r ? "" : "(AI:" + (ROLE_KO[s.roles_ai[l]] || "?") + ")"}`).join(", ");
    document.querySelectorAll("#dwgSeg button").forEach((b) => b.classList.toggle("on", +b.dataset.i === i));
  };
  document.querySelectorAll("#dwgSeg button").forEach((b) => (b.onclick = () => show(+b.dataset.i)));
  show(0);
}

function loopSvg() {
  const box = (x, y, w, t, s, c) => `<g><rect x="${x}" y="${y}" width="${w}" height="54" rx="12" fill="${c}22" stroke="${c}"/><text x="${x + w / 2}" y="${y + 23}" text-anchor="middle" fill="#e8ecf8" font-size="13" font-weight="700">${t}</text><text x="${x + w / 2}" y="${y + 41}" text-anchor="middle" fill="#a7b0cc" font-size="11">${s}</text></g>`;
  const ar = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#7dd3fc" stroke-width="1.6" marker-end="url(#ah)"/>`;
  return `<svg class="chart" viewBox="0 0 980 170"><defs><marker id="ah" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6" fill="#7dd3fc"/></marker></defs>
    ${box(10, 20, 150, "과제 생성기", "고객 업무 + 정답", "#a78bfa")}${ar(160, 47, 190, 47)}
    ${box(190, 20, 170, "관점 팀 (모델 3종)", "독립 초안 → 투표", "#38bdf8")}${ar(360, 47, 390, 47)}
    ${box(390, 20, 170, "결정적 엔진·검증기", "실행 결과로 채점", "#34d399")}${ar(560, 47, 590, 47)}
    ${box(590, 20, 160, "검증 데이터", "통과분만", "#fbbf24")}${ar(750, 47, 780, 47)}
    ${box(780, 20, 190, "작은 모델 LoRA", "16 GB 한 장 · 관문 통과만 채택", "#f472b6")}
    <path d="M875,74 C875,140 85,140 85,78" fill="none" stroke="#fb7185" stroke-width="1.4" stroke-dasharray="5 4" marker-end="url(#ah)"/>
    <text x="480" y="132" text-anchor="middle" fill="#fda4af" font-size="12">먼 시험 실패 유형 → 생성기를 더 다양하고 어렵게</text></svg>`;
}
