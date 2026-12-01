const COND_COLORS = { T1: "#60a5fa", T2: "#f472b6", T3: "#34d399", T4: "#fbbf24", T5: "#a78bfa" };
const STRUCT_COLORS = { A: "#fb7185", B: "#7dd3fc", C: "#94a3b8" };

export const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export function md(s) {
  const lines = esc(s || "").split("\n");
  let html = "", inList = false;
  for (let l of lines) {
    l = l.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    if (/^#{1,3} /.test(l)) { if (inList) html += "</ul>", (inList = false); html += `<h2>${l.replace(/^#+ /, "")}</h2>`; }
    else if (/^\s*[-*] /.test(l)) { if (!inList) html += "<ul>", (inList = true); html += `<li>${l.replace(/^\s*[-*] /, "")}</li>`; }
    else if (l.trim()) { if (inList) html += "</ul>", (inList = false); html += `<p>${l}</p>`; }
  }
  return html + (inList ? "</ul>" : "");
}

// horizontal bar chart with bootstrap intervals
function bars(items, { max, fmt = (v) => v.toFixed(2), w = 460, label = 120 } = {}) {
  const rowH = 34, h = items.length * rowH + 14;
  max = max ?? (Math.max(...items.map((i) => i.hi ?? i.v)) * 1.12 || 1);
  const x = (v) => label + ((w - label - 50) * v) / max;
  return `<svg class="chart" viewBox="0 0 ${w} ${h}">` + items.map((it, k) => {
    const y = 8 + k * rowH;
    return `<text x="0" y="${y + 17}" fill="#a7b0cc" font-size="12.5">${esc(it.label)}</text>
      <rect x="${label}" y="${y + 6}" width="${Math.max(2, x(it.v) - label)}" height="16" rx="5" fill="${it.color}" opacity=".85"/>
      ${it.lo != null ? `<line x1="${x(it.lo)}" x2="${x(it.hi)}" y1="${y + 14}" y2="${y + 14}" stroke="#e8ecf8" stroke-width="1.5" opacity=".75"/>
      <line x1="${x(it.lo)}" x2="${x(it.lo)}" y1="${y + 9}" y2="${y + 19}" stroke="#e8ecf8" opacity=".75"/><line x1="${x(it.hi)}" x2="${x(it.hi)}" y1="${y + 9}" y2="${y + 19}" stroke="#e8ecf8" opacity=".75"/>` : ""}
      <text x="${Math.max(x(it.v), x(it.hi ?? it.v)) + 8}" y="${y + 19}" fill="#e8ecf8" font-size="12.5" font-weight="650">${fmt(it.v)}</text>`;
  }).join("") + "</svg>";
}

function scatter(pts, { w = 460, h = 260, xl = "", yl = "", xr = [1, 5], yr = [1, 5] } = {}) {
  const px = (v) => 40 + ((w - 60) * (v - xr[0])) / (xr[1] - xr[0]), py = (v) => h - 30 - ((h - 50) * (v - yr[0])) / (yr[1] - yr[0]);
  let s = `<svg class="chart" viewBox="0 0 ${w} ${h}">`;
  for (let v = xr[0]; v <= xr[1]; v++) s += `<line x1="${px(v)}" x2="${px(v)}" y1="20" y2="${h - 30}" stroke="#ffffff10"/><text x="${px(v)}" y="${h - 12}" fill="#6f7895" font-size="11" text-anchor="middle">${v}</text>`;
  for (let v = yr[0]; v <= yr[1]; v++) s += `<line x1="40" x2="${w - 20}" y1="${py(v)}" y2="${py(v)}" stroke="#ffffff10"/><text x="28" y="${py(v) + 4}" fill="#6f7895" font-size="11" text-anchor="end">${v}</text>`;
  s += `<line x1="${px(xr[0])}" y1="${py(yr[0])}" x2="${px(xr[1])}" y2="${py(yr[1])}" stroke="#ffffff30" stroke-dasharray="4 4"/>`;
  s += pts.map((p) => `<circle cx="${px(p.x)}" cy="${py(p.y)}" r="5" fill="${p.c}" opacity=".85"><title>${esc(p.t)}</title></circle>`).join("");
  s += `<text x="${w / 2}" y="${h - 0}" fill="#a7b0cc" font-size="11.5" text-anchor="middle">${esc(xl)}</text><text x="10" y="12" fill="#a7b0cc" font-size="11.5">${esc(yl)}</text></svg>`;
  return s;
}

const avg = (a) => (a && a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

export function renderResults(root, D) {
  const S = D.stats;
  if (!S) { root.innerHTML = `<h2>결과 집계 중</h2><p>평가 단계가 끝나면 여기에 결과가 나타납니다.</p>`; return; }
  const C = D.conditions, cond = S.cond, ols = S.ols;
  const condBars = (key, fmt) => bars(Object.keys(C).map((k) => ({ label: `${C[k].label} ${C[k].desc.replace(/ · /g, "·")}`.slice(0, 18), color: COND_COLORS[k], v: cond[k][key][0], lo: cond[k][key][1], hi: cond[k][key][2] })), { fmt, label: 150 });
  const structBars = (key, fmt, max) => bars(Object.keys(D.structures).map((k) => ({ label: D.structures[k].name, color: STRUCT_COLORS[k], v: S.struct[k][key][0], lo: S.struct[k][key][1], hi: S.struct[k][key][2] })), { fmt, max, label: 110 });
  const o = ols.Y, oe = ols.expert;
  const sign = (b, t) => (t == null ? "–" : `<span class="${b > 0 ? "pos" : "neg"}">${b > 0 ? "+" : ""}${b.toFixed(2)}</span> <span style="color:var(--tx3)">(t ${t})</span>`);
  const pe = [];
  D.meetings.forEach((m) => {
    const p = m.proposal; if (!p.submit || !p.peer || !p.expert) return;
    const g = D.groups.find((x) => x.id === m.group);
    pe.push({ x: avg(p.peer.map((r) => r.score)), y: avg(p.expert.map((r) => r.score)), c: COND_COLORS[g.cond], t: p.title });
  });
  const press = S.groups.filter((g) => g.pressured_share_rate != null);
  const allTurns = D.meetings.flatMap((m) => m.turns);
  const pT = allTurns.filter((t) => t.pressure), nT = allTurns.filter((t) => !t.pressure);
  const shareRate = (a) => (a.length ? (a.filter((t) => (t.cards || []).length).length / a.length) * 100 : 0);
  const dissent = (a) => (a.length ? (a.filter((t) => t.stance === "이견").length / a.length) * 100 : 0);
  const best = Object.keys(C).sort((a, b) => cond[b].Y[0] - cond[a].Y[0])[0];
  const bestS = Object.keys(D.structures).sort((a, b) => S.struct[b].expert[0] - S.struct[a].expert[0])[0];

  root.innerHTML = `
  <p class="eyebrow">결과</p>
  <h2>구성은 정보가 <em>어디에 있는지</em>를 바꾸고,<br>구조는 그 정보가 <em>어디까지 닿는지</em>를 바꿨다</h2>
  <p>1막 20개 동아리 × 석 달(제안 ${D.meetings.filter((m) => m.proposal.submit).length}건), 2막 ${D.projects.length}개 프로젝트. 아래 막대의 가는 선은 부트스트랩 95% 구간입니다. 표본이 작아 구간이 넓습니다.</p>

  <h3>1막 · 구성 유형별 성과</h3>
  <div class="grid2">
    <div class="box"><h4>논문식 성과 Y</h4><div class="sub">제출 수 × (동료 평균 + 전문가 평균)/5, 동아리별</div>${condBars("Y")}</div>
    <div class="box"><h4>전문가 평균 점수</h4><div class="sub">gpt-oss-20b, 이상적 해법 기준표 보유</div>${condBars("expert")}</div>
    <div class="box"><h4>회의에서 나온 정보 카드 수</h4><div class="sub">한 달 회의당 고유 카드(최대 8), 카드별 고유 핵심어로 판정</div>${condBars("cards_shared", (v) => v.toFixed(1))}</div>
    <div class="box"><h4>제안서에 결합된 카드 수</h4><div class="sub">숨은 정보가 실제 해법으로 이어졌나</div>${condBars("cards_used", (v) => v.toFixed(1))}</div>
  </div>

  <div class="grid3" style="margin-top:14px">
    ${S.pressure ? `<div class="box"><h4>위계 압력의 비용</h4><div class="sub">수직 다양 동아리의 하급자 발언: 압력 규칙 발동 vs 미발동</div>
      <div class="big">${(S.pressure.own_share_pressured * 100).toFixed(0)}% <span style="font-size:16px;color:var(--tx3)">vs ${(S.pressure.own_share_calm_junior * 100).toFixed(0)}%</span></div>
      <p style="font-size:12.5px;margin:4px 0 0">자기만 아는 정보 카드를 꺼낸 발언 비율 (압력 ${S.pressure.n_pressured}회 vs ${S.pressure.n_calm_junior}회). 이견 ${(S.pressure.dissent_pressured * 100).toFixed(0)}% vs ${(S.pressure.dissent_calm_junior * 100).toFixed(0)}%, 발언 길이 ${S.pressure.len_pressured}자 vs ${S.pressure.len_calm_junior}자.</p></div>` : ""}
    <div class="box"><h4>동료 평가는 변별했나</h4><div class="sub">동료(Mi:dm, 기준표 없음) 점수 분포와 전문가 점수와의 상관</div>
      <div class="big">r = ${S.peer_expert_corr ?? "–"}</div>
      ${S.peer_spread ? `<p style="font-size:12.5px;margin:4px 0 0">점수 분포 ${Object.entries(S.peer_spread).map(([k, v]) => `${k}점 ${v}`).join(" · ")}. 동료 평가가 한 점수에 몰리면 원 논문식 Y는 사실상 '제출 수'와 '전문가 점수'로 정해집니다.</p>` : ""}</div>
    <div class="box"><h4>가장 높은 Y</h4><div class="sub">구성 유형</div><div class="big" style="color:${COND_COLORS[best]}">${C[best].label}</div>
      <p style="font-size:12.5px;margin:4px 0 0">${C[best].desc} · Y ${cond[best].Y[0].toFixed(2)} [${cond[best].Y[1].toFixed(2)}, ${cond[best].Y[2].toFixed(2)}]</p></div>
  </div>

  <div class="grid2" style="margin-top:14px">
    <div class="box"><h4>회귀: 무엇이 성과를 움직였나 (동아리 20개)</h4><div class="sub">계수와 t값. 표본이 작아 |t| ≥ 2 정도만 의미 있게 봅니다.</div>
      <table class="t"><tr><th>변수</th><th>Y (논문식)</th><th>전문가 점수</th></tr>
      ${o.terms.slice(1).map((n, i) => `<tr><td>${n}</td><td>${sign(o.beta[i + 1], o.t[i + 1])}</td><td>${sign(oe.beta[i + 1], oe.t[i + 1])}</td></tr>`).join("")}
      <tr><td>R²</td><td>${o.r2}</td><td>${oe.r2}</td></tr></table></div>
    <div class="box"><h4>동료 점수 vs 전문가 점수</h4><div class="sub">점 하나 = 제안 하나, 색 = 구성 유형</div>${scatter(pe, { xl: "동료 평균(Mi:dm)", yl: "전문가 평균(gpt-oss)" })}</div>
  </div>

  <div class="box" style="margin-top:14px"><h4>원 논문(2009)과 비교</h4>
    <table class="t"><tr><th>항목</th><th>원 논문 (실제 46개 동아리, 자기선택)</th><th>이 시뮬레이션 (AI 120명, 무작위 배정)</th></tr>
      <tr><td>수평 다양성</td><td>성과와 부(−) 관계 (t −2.0)</td><td>Y ${sign(o.beta[1], o.t[1])}</td></tr>
      <tr><td>직급 다양성</td><td>부(−) 경향 (p 0.08)</td><td>Y ${sign(o.beta[2], o.t[2])}</td></tr>
      <tr><td>연령 다양성</td><td>정(+) 경향 (p 0.08)</td><td>Y ${sign(o.beta[3], o.t[3])}</td></tr>
      <tr><td>활동·적극성</td><td>가장 강한 변수 (t 5.5)</td><td>Y ${sign(o.beta[4], o.t[4])}</td></tr></table></div>

  <h3>2막 · H3Lab 조직 구조 실험</h3>
  <div class="grid2">
    <div class="box"><h4>전문가 심사 (실행가능성·규제·가치)</h4><div class="sub">gpt-oss-20b, 프로젝트 ${D.projects.length / 3}개씩</div>${structBars("expert", undefined, 5)}</div>
    <div class="box"><h4>고객 현업 만족도 (최종안)</h4><div class="sub">Mi:dm 고객 패널 3명</div>${structBars("panel_final", undefined, 5)}</div>
    <div class="box"><h4>고객의 숨은 사정 반영 (5개 중)</h4><div class="sub">질문받아야만 말하는 제약을 최종안에 담았나</div>${structBars("covered", (v) => v.toFixed(1), 5)}</div>
    <div class="box"><h4>소요 시간 (가상일)</h4><div class="sub">규칙 기반: 대표 결재 대기 포함</div>${structBars("days", (v) => v.toFixed(1))}</div>
  </div>
  ${(D.client_choice || []).length ? (() => {
    const cc = D.client_choice, cnt = {}, pos = [0, 0, 0];
    cc.forEach((x) => { cnt[x.chosen] = (cnt[x.chosen] || 0) + 1; pos[x.order.indexOf(x.chosen)]++; });
    return `<h3>고객은 어느 제안을 골랐나 <span style="font-size:13px;color:var(--tx3)">(Qwen3.8-27B가 고객 책임자로서 블라인드 선택 · 제시 순서를 바꿔 고객당 3번)</span></h3>
    <div class="grid2"><div class="box"><h4>선택 횟수 (${cc.length}회)</h4><div class="sub">제시 위치별 선택: 첫째 ${pos[0]} · 둘째 ${pos[1]} · 셋째 ${pos[2]} — 위치 편향이 있어 근소한 차이는 구별되지 않습니다</div>
      ${bars(Object.keys(D.structures).map((k) => ({ label: D.structures[k].name, color: STRUCT_COLORS[k], v: cnt[k] || 0 })), { fmt: (v) => v + "회", max: cc.length / 3 * 2, label: 110 })}</div>
    <div class="box"><h4>고객의 말</h4>${D.clients.map((cl) => { const x = cc.find((y) => y.client === cl.id); return `<div class="quote" style="font-size:13px">${esc(x.text)}<small>${esc(cl.name)} → ${D.structures[x.chosen].name} 선택</small></div>`; }).join("")}</div></div>`;
  })() : ""}

  ${(D.interviews2 || []).length ? `<h3>현장의 목소리 <span style="font-size:13px;color:var(--tx3)">(심층면접 · Qwen3.8-27B)</span></h3>
  <div class="grid3">${D.interviews2.map((i) => `<div class="box"><div class="quote">${esc(i.text)}<small>${esc(i.who)}</small></div></div>`).join("")}</div>` : ""}
  ${(D.interviews1 || []).length ? `<div class="grid2" style="margin-top:14px">${D.interviews1.filter((_, k) => k % 7 === 0).slice(0, 6).map((i) => { const p = D.people.find((x) => x.id === i.pid), g = D.groups.find((x) => x.id === i.group); return `<div class="box"><div class="quote">${esc(i.text)}<small>${esc(p.dept)} ${esc(p.title)} ${esc(p.name)} · ${esc(g.name)} (${D.conditions[g.cond].label}) ${esc(i.role)}</small></div></div>`; }).join("")}</div>` : ""}

  ${D.report ? `<h3>연구 보고서 <span style="font-size:13px;color:var(--tx3)">(Qwen3.8-27B가 코드로 계산한 사실 목록과 면접을 읽고 작성)</span></h3><div class="box md">${md(D.report.text)}</div>` : ""}
  ${D.facts ? `<details class="box" style="margin-top:14px"><summary style="cursor:pointer;font-weight:650">보고서가 참고한 사실 목록 (Python으로 계산, 모델이 숫자를 지어내지 않도록)</summary><div class="md" style="margin-top:10px">${md(D.facts)}</div></details>` : ""}

  <div class="caveat"><b>이것은 사고 실험입니다.</b> 에이전트는 언어모델이며 사람이 아닙니다. 위계 압력·친숙도·대표의 검토 용량은 규칙으로 넣은 가정이고, 그 가정 아래에서 정보가 어떻게 흐르는지를 관찰한 것입니다.
  1막은 동아리 20개, 2막은 프로젝트 ${D.projects.length}개로 표본이 작습니다. 모든 인물·기관·고객은 가상이며 실제 조직의 평가가 아닙니다.
  생성 ${D.meta.started} ~ ${D.meta.generated} · seed ${D.meta.seed}</div>`;
}
