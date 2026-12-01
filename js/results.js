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

function bars(items, { max, fmt = (v) => v.toFixed(2), w = 460, label = 120 } = {}) {
  const rowH = 34, h = items.length * rowH + 14;
  max = max ?? (Math.max(...items.map((i) => i.hi ?? i.v)) * 1.12 || 1);
  const x = (v) => label + ((w - label - 56) * Math.max(0, v)) / max;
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
  s += pts.map((p) => `<circle cx="${px(p.x)}" cy="${py(p.y)}" r="4.5" fill="${p.c}" opacity=".8"><title>${esc(p.t)}</title></circle>`).join("");
  s += `<text x="${w / 2}" y="${h}" fill="#a7b0cc" font-size="11.5" text-anchor="middle">${esc(xl)}</text><text x="10" y="12" fill="#a7b0cc" font-size="11.5">${esc(yl)}</text></svg>`;
  return s;
}

const avg = (a) => (a && a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

export function renderResults(root, D) {
  const S = D.stats;
  if (!S) { root.innerHTML = `<h2>결과 집계 중</h2><p>평가 단계가 끝나면 여기에 결과가 나타납니다.</p>`; return; }
  const C = D.conditions, cond = S.cond;
  const v2 = D.meta && D.meta.version === 2;
  const lab = (k) => `${C[k].label} ${C[k].desc.replace(/ · /g, "·")}`.slice(0, 18);
  const condBars = (key, fmt, max) => bars(Object.keys(C).map((k) => ({ label: lab(k), color: COND_COLORS[k], v: cond[k][key][0], lo: cond[k][key][1], hi: cond[k][key][2] })), { fmt, label: 150, max });
  const structBars = (key, fmt, max) => bars(Object.keys(D.structures).map((k) => ({ label: D.structures[k].name, color: STRUCT_COLORS[k], v: S.struct[k][key][0], lo: S.struct[k][key][1], hi: S.struct[k][key][2] })), { fmt, max, label: 110 });
  const sign = (b, t) => (t == null ? "–" : `<span class="${b > 0 ? "pos" : "neg"}">${b > 0 ? "+" : ""}${b.toFixed(2)}</span> <span style="color:var(--tx3)">(t ${t})</span>`);
  const reg = S.ols;
  const regCols = v2 ? ["Y", "coverage", "submitted"] : ["Y", "expert"];
  const regName = { Y: "Y (논문식)", coverage: "해법 요소 수", submitted: "제출 수", expert: "전문가 점수" };
  const terms = reg[regCols[0]].terms;
  const pe = [];
  D.meetings.forEach((m) => {
    const p = m.proposal; if (!p.submit || !p.expert) return;
    const g = D.groups.find((x) => x.id === m.group);
    const px = p.peer_score ?? avg((p.peer || []).map((r) => r.score));
    pe.push({ x: px, y: avg(p.expert.map((r) => r.score)), c: COND_COLORS[g.cond], t: p.title });
  });
  const nSub = D.meetings.filter((m) => m.proposal.submit).length;

  root.innerHTML = `
  <p class="eyebrow">결과 ${v2 ? "· v2 행동 모델" : ""}</p>
  <h2>구성은 정보가 <em>어디에 있는지</em>를 바꾸고,<br>분위기는 그 정보가 <em>입 밖으로 나오는지</em>를 바꿨다</h2>
  <p>${v2 ? `시드 2개 × 동아리 20개 = ${S.n_groups}개 동아리, 회의 ${S.n_meetings}회, 발언 ${S.n_turns.toLocaleString()}개, 제안 ${nSub}건. 각 발언은 속마음을 먼저 만들고, 정보 공유·이견을 실제로 말할지는 보정된 발언 확률 모델이 정했습니다.` : `동아리 ${S.groups.length}개, 제안 ${nSub}건.`}
  막대의 가는 선은 부트스트랩 95% 구간입니다.</p>

  ${S.calibration ? `<h3>모델은 현실과 얼마나 닮았나 — 보정 점검</h3>
  <div class="box"><table class="t calib"><tr><th>정형화된 사실 (문헌)</th><th>기준</th><th>시뮬레이션</th><th></th></tr>
    ${S.calibration.map((c) => `<tr><td>${esc(c.fact)}<br><span style="color:var(--tx3);font-size:11.5px">${esc(c.source)}</span></td><td>${esc(c.target)}</td><td>${esc(c.sim)}</td><td>${c.ok ? '<span class="pos">방향 일치</span>' : '<span class="neg">불일치</span>'}</td></tr>`).join("")}
  </table>
  <p style="font-size:12.5px;margin:10px 0 0">발언 확률 모델 매개변수: ${D.meta.calibration_params ? Object.entries(D.meta.calibration_params).map(([k, v]) => `${k}=${v}`).join(" · ") : ""}. 숫자는 문헌의 방향을 재현하도록 정했고, 크기는 가정입니다.</p></div>` : ""}

  <h3>1막 · 구성 유형별 결과</h3>
  <div class="grid2">
    <div class="box"><h4>논문식 성과 Y</h4><div class="sub">제출 수 × (동료 점수 + 전문가 점수)/5</div>${condBars("Y")}</div>
    ${v2 ? `<div class="box"><h4>이상적 해법 요소를 몇 개 담았나</h4><div class="sub">gpt-oss-20b가 기준표 항목별로 판정, 제안당 평균(최대 5)</div>${condBars("coverage", (v) => v.toFixed(1), 5)}</div>` :
      `<div class="box"><h4>전문가 평균 점수</h4><div class="sub">gpt-oss-20b</div>${condBars("expert")}</div>`}
    ${v2 ? `<div class="box"><h4>말하려다 삼킨 비율</h4><div class="sub">정보 공유·이견 의도가 있었던 발언 중 실제로 말하지 않은 비율</div>${condBars("suppression", (v) => (v * 100).toFixed(0) + "%", 1)}</div>` : ""}
    <div class="box"><h4>회의에서 나온 정보 카드</h4><div class="sub">한 달 회의당 고유 카드(최대 8), 카드별 핵심어로 판정</div>${condBars("cards_shared", (v) => v.toFixed(1))}</div>
    ${v2 ? `<div class="box"><h4>동아리당 제출 수 (3개월)</h4><div class="sub">참석 부족·근거 부족이면 내지 않음</div>${condBars("submitted", (v) => v.toFixed(1), 3)}</div>
    <div class="box"><h4>석 달 뒤 심리적 안전감</h4><div class="sub">시작값: 같은 부서 0.62 / 낯선 사이 0.42</div>${condBars("safety_end", (v) => v.toFixed(2), 1)}</div>` : ""}
  </div>

  <div class="grid2" style="margin-top:14px">
    <div class="box"><h4>회귀: 무엇이 결과를 움직였나 (동아리 ${reg[regCols[0]].n || S.groups.length}개)</h4><div class="sub">계수와 t값. 표본이 작아 |t| ≥ 2 정도만 의미 있게 봅니다.</div>
      <table class="t"><tr><th>변수</th>${regCols.map((k) => `<th>${regName[k]}</th>`).join("")}</tr>
      ${terms.slice(1).map((n, i) => `<tr><td>${n}</td>${regCols.map((k) => `<td>${sign(reg[k].beta[i + 1], reg[k].t[i + 1])}</td>`).join("")}</tr>`).join("")}
      <tr><td>R²</td>${regCols.map((k) => `<td>${reg[k].r2}</td>`).join("")}</tr></table></div>
    <div class="box"><h4>동료 평가 vs 전문가 평가</h4><div class="sub">${S.peer ? `동료: Mi:dm 쌍대 비교 ${S.peer.games}회 → Bradley–Terry 점수 (제시 순서 무작위, 같은 부서 편들기 규칙 ${S.peer.biased}회 발동, 먼저 제시된 쪽 승률 ${S.peer.first_position_win})` : "동료 점수와 전문가 점수"} · r = ${S.peer_expert_corr}</div>
      ${scatter(pe, { xl: "동료 점수", yl: "전문가 점수" })}</div>
  </div>

  <div class="box" style="margin-top:14px"><h4>원 논문(2009)과 비교 <a class="paperlink" style="margin-left:8px" href="paper/kjpa_47_4_109_135.pdf" download>📄 논문 PDF</a></h4>
    <table class="t"><tr><th>항목</th><th>원 논문 (실제 46개 동아리, 자기선택)</th><th>이 시뮬레이션 (무작위 배정)</th></tr>
      <tr><td>수평 다양성</td><td>성과와 부(−) 관계 (t −2.0)</td><td>Y ${sign(reg.Y.beta[1], reg.Y.t[1])}</td></tr>
      <tr><td>직급 다양성</td><td>부(−) 경향 (p 0.08)</td><td>Y ${sign(reg.Y.beta[2], reg.Y.t[2])}</td></tr>
      <tr><td>연령 다양성</td><td>정(+) 경향 (p 0.08)</td><td>Y ${sign(reg.Y.beta[3], reg.Y.t[3])}</td></tr>
      <tr><td>활동·적극성</td><td>가장 강한 변수 (t 5.5)</td><td>Y ${sign(reg.Y.beta[4], reg.Y.t[4])}</td></tr></table></div>

  <h3>2막 · H3Lab 조직 구조 실험</h3>
  <div class="grid2">
    <div class="box"><h4>소요 근무일 ${v2 ? "(이산사건 일정 시뮬레이션)" : ""}</h4><div class="sub">${v2 && D.meta.des_params ? `대표는 이 프로젝트에 하루 ${D.meta.des_params.cap.A["대표"]}시간, ${Math.round(D.meta.des_params.ceo_other_duty_p * 100)}% 확률로 다른 일정 · PM·팀 하루 5시간 · 제너럴리스트 ×${D.meta.des_params.generalist_factor}` : "규칙 기반"}</div>${structBars("days", (v) => v.toFixed(1))}</div>
    <div class="box"><h4>고객의 숨은 사정 — 드러남</h4><div class="sub">질문받아야만 말하는 제약 5개 중</div>${structBars("revealed", (v) => v.toFixed(1), 5)}</div>
    <div class="box"><h4>전문가 심사</h4><div class="sub">gpt-oss-20b · 실행가능성·규제·가치</div>${structBars("expert", undefined, 5)}</div>
    <div class="box"><h4>고객 현업 만족도</h4><div class="sub">Mi:dm 고객 패널 3명</div>${structBars("panel_final", undefined, 5)}</div>
  </div>
  ${(D.client_choice || []).length ? (() => {
    const cc = D.client_choice, cnt = {}, pos = [0, 0, 0];
    cc.forEach((x) => { cnt[x.chosen] = (cnt[x.chosen] || 0) + 1; pos[x.order.indexOf(x.chosen)]++; });
    return `<div class="grid2" style="margin-top:14px"><div class="box"><h4>고객 책임자의 블라인드 선택 (${cc.length}회)</h4><div class="sub">Qwen3.8-27B · 제시 순서 균형 · 위치별 선택 ${pos.join(" / ")} → 근소한 차이는 위치 편향과 구별되지 않음</div>
      ${bars(Object.keys(D.structures).map((k) => ({ label: D.structures[k].name, color: STRUCT_COLORS[k], v: cnt[k] || 0 })), { fmt: (v) => v + "회", max: cc.length / 3 * 2, label: 110 })}</div>
    <div class="box"><h4>고객의 말</h4>${D.clients.map((cl) => { const x = cc.find((y) => y.client === cl.id); return x ? `<div class="quote" style="font-size:13px">${esc(x.text)}<small>${esc(cl.name)} → ${D.structures[x.chosen].name}</small></div>` : ""; }).join("")}</div></div>`;
  })() : ""}

  ${(D.interviews1 || []).length ? `<h3>심층면접 — 말하지 못한 것 <span style="font-size:13px;color:var(--tx3)">(Qwen3.8-27B · 속마음 기록을 본 뒤 답함)</span></h3>
  <div class="grid2">${D.interviews1.filter((i) => i.role !== "대표" && (i.suppressed_n ?? 1) > 0).slice(0, 4).concat(D.interviews1.filter((i) => i.role === "대표").slice(0, 2)).map((i) => {
    const p = D.people.find((x) => x.id === i.pid), g = D.groups.find((x) => x.id === i.group);
    return `<div class="box"><div class="quote">${esc(i.text)}<small>${esc(p.dept)} ${esc(p.title)} ${esc(p.name)} · ${esc(g.name || "")} (${D.conditions[g.cond].label}) ${esc(i.role)}${i.suppressed_n ? ` · 삼킨 발언 ${i.suppressed_n}회` : ""}</small></div></div>`; }).join("")}</div>` : ""}
  ${(D.interviews2 || []).length ? `<div class="grid3" style="margin-top:14px">${D.interviews2.map((i) => `<div class="box"><div class="quote">${esc(i.text)}<small>${esc(i.who)}</small></div></div>`).join("")}</div>` : ""}

  ${D.report ? `<h3>연구 보고서 <span style="font-size:13px;color:var(--tx3)">(Qwen3.8-27B가 코드로 계산한 사실 목록을 읽고 작성)</span></h3><div class="box md">${md(D.report.text)}</div>` : ""}
  ${D.facts ? `<details class="box" style="margin-top:14px"><summary style="cursor:pointer;font-weight:650">보고서가 참고한 사실 목록 (Python으로 계산)</summary><div class="md" style="margin-top:10px">${md(D.facts)}</div></details>` : ""}

  <div class="caveat"><b>이것은 사고 실험입니다.</b> 에이전트는 언어모델이며 사람이 아닙니다. 발언 확률·신뢰·심리적 안전감·일정 모델은 문헌의 방향을 따르도록 만든 가정이고, 그 가정 아래에서 정보가 어떻게 흐르는지를 관찰한 것입니다.
  모든 인물·기관·고객은 가상입니다. ${D.meta.generated ? "생성 " + D.meta.generated : ""}</div>`;
}
