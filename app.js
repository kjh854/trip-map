const CFG = window.TRIP_CONFIG || {};
const TRIP = String(CFG.tripId || "main").replace(/[^a-zA-Z0-9_-]/g, "") || "main";
const CATS = {
  명소: { c: "#2563eb", p: "#d6e8ff" },
  식당: { c: "#ea580c", p: "#ffdcc2" },
  카페: { c: "#92400e", p: "#f2e2cd" },
  숙소: { c: "#0891b2", p: "#d0f0f5" },
  쇼핑: { c: "#7c3aed", p: "#e8dcff" },
  교통: { c: "#475569", p: "#e4e8ef" },
  메모: { c: "#db2777", p: "#ffd5e6" }
};
const MAXDAY = Math.min(15, Math.max(1, +CFG.days || 9));
const START = CFG.startDate ? new Date(CFG.startDate + "T00:00:00") : null;
const WEEK = ["일", "월", "화", "수", "목", "금", "토"];
const dayDate = d => { if (!START || !(d > 0)) return ""; const t = new Date(START); t.setDate(t.getDate() + d - 1); return `${t.getMonth() + 1}/${t.getDate()}(${WEEK[t.getDay()]})`; };
const dayShort = d => (d > 0 ? `${d}일차` : "미정");
const dayName = d => (d > 0 ? `${d}일차${dayDate(d) ? " " + dayDate(d) : ""}` : "미정");
const cat = k => CATS[k] || CATS.메모;

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nid = () => "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

let pins = {};
let plans = {};
const PLANS = Array.isArray(CFG.plans) && CFG.plans.length ? CFG.plans : ["A", "B", "C", "D"];
let curPlan = PLANS[0];
try { const v = localStorage.getItem("tripmap:plan"); if (PLANS.includes(v)) curPlan = v; } catch (e) {}
const planName = k => (plans[k] && plans[k].name) || `계획 ${k}`;
let dayOn = null; // null = 모든 일차 보기, Set = 켜 둔 일차만 보기 (0은 미정)
try { const v = JSON.parse(localStorage.getItem("tripmap:days") || "null"); if (Array.isArray(v) && v.length) dayOn = new Set(v); } catch (e) {}
const saveDays = () => { try { localStorage.setItem("tripmap:days", JSON.stringify(dayOn ? [...dayOn] : null)); } catch (e) {} };
const DAYC = ["#64748b", "#2563eb", "#dc2626", "#059669", "#7c3aed", "#d97706", "#0891b2", "#be185d", "#4d7c0f", "#b45309", "#0f766e", "#9333ea", "#c2410c", "#1d4ed8", "#15803d", "#a21caf"];
const dayKey = p => (p.day > 0 ? p.day : 0);
let sel = null;
let draft = null;
let memoMode = false;
let confirmDel = false;

/* ---------- name ---------- */
const nameEl = $("name");
try { nameEl.value = localStorage.getItem("tripmap:name") || ""; } catch (e) {}
nameEl.addEventListener("change", () => { try { localStorage.setItem("tripmap:name", nameEl.value.trim()); } catch (e) {} });
const me = () => nameEl.value.trim() || "익명";

/* ---------- map ---------- */
const s = CFG.start || { lat: 41.3874, lng: 2.1686, zoom: 13 };
const map = L.map("map", { zoomControl: false }).setView([s.lat, s.lng], s.zoom);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
}).addTo(map);
L.control.zoom({ position: "bottomright" }).addTo(map);
const pinLayer = L.layerGroup().addTo(map);
let routeLine = null;
let tempMarker = null;
const setFar = () => $("map").classList.toggle("far", map.getZoom() < 14);
map.on("zoomend", setFar);
setFar();

function fitHeader() { document.documentElement.style.setProperty("--hh", $("hdr").offsetHeight + "px"); map.invalidateSize(); }
new ResizeObserver(fitHeader).observe($("hdr"));

/* ---------- backend ---------- */
const status = (t, cls) => { const el = $("status"); el.textContent = t; el.className = cls || ""; };
let backend = null;

function localBackend() {
  const key = "tripmap:" + TRIP;
  const load = () => { try { return JSON.parse(localStorage.getItem(key) || "{}"); } catch (e) { return {}; } };
  const save = () => { try { localStorage.setItem(key, JSON.stringify(pins)); } catch (e) {} };
  pins = load();
  try { plans = JSON.parse(localStorage.getItem(key + ":plans") || "{}"); } catch (e) { plans = {}; }
  status("이 기기에만 저장 중", "local");
  return {
    async put(id, d) { pins[id] = d; save(); render(); },
    async del(id) { delete pins[id]; save(); render(); },
    async putPlan(k, d) { plans[k] = d; try { localStorage.setItem(key + ":plans", JSON.stringify(plans)); } catch (e) {} render(); }
  };
}

async function firebaseBackend(fb) {
  const V = "10.14.1";
  const { initializeApp } = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`);
  const { getDatabase, ref, onValue, set, remove } = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-database.js`);
  const app = initializeApp(fb);
  const db = getDatabase(app);
  const base = `trips/${TRIP}/pins`;
  onValue(ref(db, base), snap => { pins = snap.val() || {}; render(); }, err => { status("공유 저장소 오류", "local"); console.error(err); });
  onValue(ref(db, `trips/${TRIP}/plans`), snap => { plans = snap.val() || {}; render(); }, () => {});
  onValue(ref(db, ".info/connected"), snap => { snap.val() ? status("실시간 공유 중", "live") : status("연결 끊김 · 다시 연결 중", ""); });
  const fail = e => { console.error(e); alertLine("저장하지 못했어요. 인터넷 연결이나 Firebase 규칙을 확인해 주세요."); };
  return {
    async put(id, d) { pins[id] = d; render(); try { await set(ref(db, `${base}/${id}`), d); } catch (e) { fail(e); } },
    async del(id) { delete pins[id]; render(); try { await remove(ref(db, `${base}/${id}`)); } catch (e) { fail(e); } },
    async putPlan(k, d) { plans[k] = d; render(); try { await set(ref(db, `trips/${TRIP}/plans/${k}`), d); } catch (e) { fail(e); } }
  };
}

function alertLine(t) { const el = $("ph"); const old = el.textContent; el.textContent = t; setTimeout(() => { el.textContent = old; render(); }, 4000); }

/* ---------- render ---------- */
const all = () => Object.entries(pins).map(([id, v]) => ({ ...v, id })).filter(p => isFinite(p.lat) && isFinite(p.lng));
const byOrder = (a, b) => (a.order || 0) - (b.order || 0);
const inPlan = p => !p.plan || p.plan === curPlan;
const scoped = () => all().filter(inPlan);
const numOf = p => {
  if (!(p.day > 0)) return "";
  return scoped().filter(x => x.day === p.day).sort(byOrder).findIndex(x => x.id === p.id) + 1;
};
const visible = p => !dayOn || dayOn.has(dayKey(p));

function render() {
  const list = scoped();
  renderPlans();
  pinLayer.clearLayers();
  for (const p of list.filter(visible)) {
    const c = cat(p.cat);
    const html = `<div class="pm${p.id === sel ? " sel" : ""}" style="--c:${c.c};--p:${c.p};--d:${p.day > 0 ? DAYC[p.day] : "transparent"}"><b>${numOf(p)}</b><span>${esc(p.title || "메모")}</span></div>`;
    const m = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: "pmw", html, iconSize: [0, 0], iconAnchor: [0, 0] }), keyboard: true, title: p.title || "메모" });
    m.on("click", () => openSheet(p.id));
    m.addTo(pinLayer);
  }
  if (routeLine) { map.removeLayer(routeLine); routeLine = null; }
  const parts = [];
  for (let d = 1; d <= MAXDAY; d++) {
    if (dayOn && !dayOn.has(d)) continue;
    const dp = list.filter(p => p.day === d).sort(byOrder);
    if (dp.length < 2) continue;
    const key = routeKey(dp), ri = routes[key], col = DAYC[d];
    if (ri && ri.coords) {
      parts.push(L.polyline(ri.coords, { color: col, weight: 5, opacity: .85 }));
      ri.legs.forEach((l, i) => { if (l && l.transit) parts.push(L.polyline([[dp[i].lat, dp[i].lng], [dp[i + 1].lat, dp[i + 1].lng]], { color: col, weight: 3, opacity: .7, dashArray: "2 8" })); });
    } else {
      parts.push(L.polyline(dp.map(p => [p.lat, p.lng]), { color: col, weight: 4, opacity: .55, dashArray: "8 8" }));
      if (!ri) loadRoute(dp, key);
    }
  }
  if (parts.length) routeLine = L.featureGroup(parts).addTo(map);
  renderDays(list);
  renderList(list);
  if (sel && !pins[sel] && !draft) closeSheet();
}

function renderDays(list) {
  const maxUsed = Math.max(0, ...list.map(p => p.day || 0));
  const n = CFG.days ? MAXDAY : Math.min(MAXDAY, Math.max(3, maxUsed + 1));
  const opts = [[0, "미정"], ...Array.from({ length: n }, (_, i) => [i + 1, `${i + 1}일차`])];
  $("days").innerHTML = `<button data-v="all" aria-pressed="${!dayOn}">전체</button>` + opts.map(([v, t]) =>
    `<button data-v="${v}" aria-pressed="${!!dayOn && dayOn.has(v)}"><i style="background:${DAYC[v % DAYC.length]}"></i>${t}${dayDate(v) ? `<small>${dayDate(v)}</small>` : ""}</button>`).join("");
  const sel = (id, v) => `<select id="${id}" aria-label="바꿀 일차">${Array.from({ length: n }, (_, i) => `<option value="${i + 1}"${i + 1 === v ? " selected" : ""}>${esc(dayName(i + 1))}</option>`).join("")}</select>`;
  const prevA = $("swA") ? +$("swA").value : 2, prevB = $("swB") ? +$("swB").value : 3;
  $("swap").innerHTML = `<span>일차 바꾸기</span>${sel("swA", Math.min(prevA, n))}<b>↔</b>${sel("swB", Math.min(prevB, n))}<button id="swBtn">바꾸기</button>
    <small>일차 버튼을 눌러 보고 싶은 날만 켜고 끌 수 있어요. 일차 바꾸기는 ${PLANS.length > 1 ? `'${esc(planName(curPlan))}'의 메모만 옮기고, 공통 메모는 그대로 둬요.` : "두 날의 일정을 통째로 맞바꾸고, 숙소·에어로버스처럼 고정된 메모는 그대로 둬요."}</small>`;
}

function card(p, i) {
  const c = cat(p.cat);
  const canOrder = p.day > 0;
  return `<div class="card" data-id="${esc(p.id)}" tabindex="0" style="--p:${c.p};--c:${c.c};--r:${(i % 2 ? 1 : -1) * .6}deg">
    <div class="t"><i>${numOf(p) || "•"}</i>${esc(p.title || "메모")}</div>
    <div class="k">${esc([p.cat || "메모", !p.plan && PLANS.length > 1 ? "공통" : "", p.by ? `by ${p.by}` : ""].filter(Boolean).join(" · "))}</div>
    ${p.memo ? `<p>${esc(p.memo)}</p>` : ""}
    ${canOrder ? `<div class="ord"><button data-mv="-1" aria-label="앞으로">▲</button><button data-mv="1" aria-label="뒤로">▼</button></div>` : ""}
  </div>`;
}

function renderList(list) {
  const vis = list.filter(visible);
  $("ph").textContent = list.length ? `붙여 둔 메모 ${list.length}개` : "붙여 둔 메모";
  if (!vis.length) { $("list").innerHTML = `<p class="empty">${list.length ? "이 일차에는 아직 메모가 없어요." : "장소를 검색하거나 '지도에 메모 붙이기'로 첫 메모를 붙여 보세요."}</p>`; return; }
  const groups = new Map();
  for (const p of vis) { const d = p.day > 0 ? p.day : 0; if (!groups.has(d)) groups.set(d, []); groups.get(d).push(p); }
  const keys = [...groups.keys()].sort((a, b) => (a || 99) - (b || 99));
  $("list").innerHTML = keys.map(d => {
    const ps = groups.get(d).sort(byOrder);
    const ri = d > 0 && ps.length > 1 ? routes[routeKey(ps)] : null;
    const legs = ri && ri.legs && ri.legs.length ? ri.legs : null;
    const info = !ri ? "" : ri.coords ? `총 도보 ${fmtKm(ri.dist)} · 약 ${fmtMin(ri.dur)}${ri.hasTransit ? " (대중교통 구간 제외)" : ""}` : ri.failed ? "도보 경로를 불러오지 못했어요" : "도보 경로 계산 중…";
    const tools = d > 0 && (ps.length > 2 || undo[d]) ? `<div class="tools">${ps.length > 2 ? `<button data-opt="${d}">동선 최적화</button>` : ""}${undo[d] ? `<button data-undo="${d}" class="ghost">되돌리기</button>` : ""}</div>` : "";
    return `<div class="dg"><h3><i style="background:${DAYC[d]}"></i>${dayName(d)} · ${ps.length}곳${info ? `<span>${info}</span>` : ""}</h3>${tools}${ps.map((p, i) => card(p, i) + (legs && legs[i] ? (legs[i].transit ? `<div class="leg">↓ 대중교통 이동 (직선 ${fmtKm(legs[i].d)})</div>` : `<div class="leg">↓ 도보 약 ${fmtMin(legs[i].t)} · ${fmtKm(legs[i].d)}</div>`) : "")).join("")}</div>`;
  }).join("");
}

/* ---------- sheet ---------- */
function openSheet(id, fresh) {
  confirmDel = false;
  if (fresh) { draft = fresh; sel = null; } else { draft = null; sel = id; }
  const p = fresh || { ...pins[id], id };
  if (!p) return;
  const c = cat(p.cat);
  const sh = $("sheet");
  sh.style.setProperty("--p", c.p);
  const dayOpts = Array.from({ length: MAXDAY + 1 }, (_, d) => `<option value="${d}"${(p.day || 0) === d ? " selected" : ""}>${dayName(d)}</option>`).join("");
  const catOpts = Object.keys(CATS).map(k => `<option${(p.cat || "메모") === k ? " selected" : ""}>${k}</option>`).join("");
  const when = p.updated ? new Date(p.updated).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
  sh.innerHTML = `
    <button id="sx" aria-label="닫기">×</button>
    <h2 id="sh">${fresh ? "새 메모" : esc(p.title || "메모")}</h2>
    <div class="meta">${esc(fresh ? "저장하면 같이 보는 사람 모두에게 보여요" : [p.by ? `by ${p.by}` : "", when ? `${when} 수정` : ""].filter(Boolean).join(" · "))}</div>
    <label for="fT">제목</label><input id="fT" maxlength="60" value="${esc(p.title || "")}" placeholder="장소 이름">
    <div class="two">
      <div><label for="fC">분류</label><select id="fC">${catOpts}</select></div>
      <div><label for="fD">일차</label><select id="fD">${dayOpts}</select></div>
    </div>
    ${PLANS.length < 2 ? `<input type="hidden" id="fP" value="${esc(fresh ? curPlan : (p.plan || ""))}">` : `<label for="fP">계획</label><select id="fP">${[["", "공통 (모든 계획에 표시)"], ...PLANS.map(k => [k, planName(k)])].map(([v, t]) => `<option value="${v}"${(fresh ? curPlan : (p.plan || "")) === v ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`}
    <label for="fM">메모</label><textarea id="fM" maxlength="1000" placeholder="가는 이유, 메뉴, 예약 여부, 영업시간 등">${esc(p.memo || "")}</textarea>
    <div class="acts">
      <button class="save" id="fS">저장</button>
      ${fresh ? "" : `<button id="fN">주변 가볼만한 곳</button><button id="fX">삭제</button>`}
      <a href="${p.title ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.title)}` : `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`}" target="_blank" rel="noopener">구글 지도에서 보기</a>
    </div>`;
  sh.style.display = "block";
  $("sx").onclick = closeSheet;
  $("fC").onchange = e => sh.style.setProperty("--p", cat(e.target.value).p);
  $("fS").onclick = saveSheet;
  if (!fresh) $("fX").onclick = () => {
    if (!confirmDel) { confirmDel = true; $("fX").textContent = "정말 삭제할까요?"; $("fX").className = "danger"; return; }
    const id0 = sel; closeSheet(); backend.del(id0);
  };
  if (!fresh) $("fN").onclick = () => { closeSheet(); showSuggestions(p.lat, p.lng, p.title || "이 메모", p.day || 0); };
  if (fresh && !p.title) setTimeout(() => $("fT").focus(), 60);
  render();
}

function closeSheet() {
  $("sheet").style.display = "none";
  sel = null; draft = null;
  if (tempMarker) { map.removeLayer(tempMarker); tempMarker = null; }
  render();
}

async function saveSheet() {
  const base = draft || { ...pins[sel], id: sel };
  const id = draft ? nid() : sel;
  const day = +$("fD").value || 0;
  const d = {
    lat: +(+base.lat).toFixed(6),
    lng: +(+base.lng).toFixed(6),
    title: $("fT").value.trim().slice(0, 60),
    cat: CATS[$("fC").value] ? $("fC").value : "메모",
    day,
    memo: $("fM").value.trim().slice(0, 1000),
    plan: PLANS.includes($("fP").value) ? $("fP").value : "",
    order: draft || (base.day || 0) !== day ? Date.now() : (base.order || Date.now()),
    by: draft ? me() : (base.by || me()),
    updated: Date.now()
  };
  if (!draft && nameEl.value.trim()) d.editedBy = me();
  if (draft && draft.suggId) { sugg.list = sugg.list.filter(x => x.id !== draft.suggId); }
  closeSheet();
  await backend.put(id, d);
  renderSugg();
}

/* ---------- interactions ---------- */
$("memoBtn").onclick = () => setMemo(!memoMode);
function setMemo(on) { memoMode = on; $("memoBtn").setAttribute("aria-pressed", on); $("hint").style.display = on ? "block" : "none"; }
map.on("click", e => {
  if (memoMode) { setMemo(false); openSheet(null, { lat: e.latlng.lat, lng: e.latlng.lng, cat: "메모", day: 0 }); }
  else if (sel || draft) closeSheet();
});

$("days").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  const v = b.dataset.v;
  if (v === "all") dayOn = null;
  else {
    const d = +v;
    if (!dayOn) dayOn = new Set([d]);          // 전체 보기 상태에서 누르면 그 날만 보기
    else if (dayOn.has(d)) dayOn.delete(d);    // 켜진 날을 누르면 끄기
    else dayOn.add(d);                          // 꺼진 날을 누르면 같이 보기
    if (!dayOn.size) dayOn = null;
  }
  saveDays();
  render();
  const pts = scoped().filter(visible).map(p => [p.lat, p.lng]);
  if (pts.length) map.fitBounds(pts, { padding: [50, 50], maxZoom: 16 });
});
$("swap").addEventListener("click", async e => {
  if (!e.target.closest("#swBtn")) return;
  const a = +$("swA").value, b = +$("swB").value;
  if (a === b) { alertLine("서로 다른 일차를 골라 주세요."); return; }
  const mine = all().filter(p => p.plan === curPlan && (p.day === a || p.day === b));
  if (!mine.length) { alertLine(`${a}일차와 ${b}일차에 옮길 메모가 없어요.`); return; }
  for (const p of mine) { const { id, ...rest } = p; await backend.put(id, { ...rest, day: p.day === a ? b : a, updated: Date.now() }); }
  if (dayOn && dayOn.has(a) !== dayOn.has(b)) { if (dayOn.has(a)) { dayOn.delete(a); dayOn.add(b); } else { dayOn.delete(b); dayOn.add(a); } saveDays(); }
  delete undo[a]; delete undo[b];
  render();
  alertLine(`${a}일차와 ${b}일차를 바꿨어요. 다시 누르면 원래대로 돌아가요.`);
});

$("list").addEventListener("click", async e => {
  const ob = e.target.closest("[data-opt]"); if (ob) { optimizeDay(+ob.dataset.opt); return; }
  const ub = e.target.closest("[data-undo]"); if (ub) { undoOrder(+ub.dataset.undo); return; }
  const c = e.target.closest(".card"); if (!c) return;
  const mv = e.target.closest("[data-mv]");
  const p = { ...pins[c.dataset.id], id: c.dataset.id };
  if (mv) {
    e.stopPropagation();
    const same = scoped().filter(x => x.day === p.day).sort(byOrder);
    const i = same.findIndex(x => x.id === p.id), j = i + +mv.dataset.mv;
    if (j < 0 || j >= same.length) return;
    const a = same[i], b = same[j];
    const oa = a.order || 0, ob = b.order || 0;
    const { id: ia, ...ra } = a, { id: ib, ...rb } = b;
    await backend.put(ia, { ...ra, order: ob === oa ? oa + (+mv.dataset.mv) : ob });
    await backend.put(ib, { ...rb, order: oa });
    return;
  }
  map.flyTo([p.lat, p.lng], Math.max(map.getZoom(), 16), { duration: .6 });
  openSheet(p.id);
  if (window.innerWidth < 900) $("mapwrap").scrollIntoView({ behavior: "smooth" });
});
$("list").addEventListener("keydown", e => { if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click(); });

/* ---------- plans A~D ---------- */
let editingPlan = false;
function renderPlans() {
  $("plans").hidden = PLANS.length < 2;
  $("plans").innerHTML = PLANS.map(k => {
    const n = all().filter(p => p.plan === k).length;
    return `<button data-p="${k}" aria-pressed="${k === curPlan}">${esc(planName(k))}${n ? ` · ${n}` : ""}</button>`;
  }).join("");
  const pl = plans[curPlan] || {};
  $("planInfo").innerHTML = editingPlan
    ? `<label for="pN">계획 이름</label><input id="pN" maxlength="40" value="${esc(planName(curPlan))}"><label for="pT">설명</label><textarea id="pT" maxlength="400">${esc(pl.note || "")}</textarea><div class="pacts"><button id="pS">저장</button><button id="pC">취소</button></div>`
    : `<div class="pt"><b>${esc(planName(curPlan))}</b><button id="pE">이름·설명 바꾸기</button></div>${pl.note ? `<p>${esc(pl.note)}</p>` : (PLANS.length > 1 ? `<p class="note">'공통' 메모는 모든 계획에 함께 보여요. 새로 붙이는 메모는 지금 고른 계획에 들어가요.</p>` : "")}`;
}
$("plans").addEventListener("click", e => {
  const b = e.target.closest("[data-p]"); if (!b) return;
  curPlan = b.dataset.p; editingPlan = false;
  try { localStorage.setItem("tripmap:plan", curPlan); } catch (err) {}
  closeSheet();
  const pts = scoped().map(p => [p.lat, p.lng]);
  if (pts.length) map.fitBounds(pts, { padding: [40, 40], maxZoom: 15 });
});
$("planInfo").addEventListener("click", async e => {
  if (e.target.closest("#pE")) { editingPlan = true; renderPlans(); return; }
  if (e.target.closest("#pC")) { editingPlan = false; renderPlans(); return; }
  if (e.target.closest("#pS")) {
    const d = { name: $("pN").value.trim().slice(0, 40) || `계획 ${curPlan}`, note: $("pT").value.trim().slice(0, 400) };
    editingPlan = false; await backend.putPlan(curPlan, d);
  }
});

/* ---------- walking routes ---------- */
const routes = {}; // 도보 경로 캐시 (장소 좌표 순서별)
const routeKey = ps => ps.map(p => (+p.lng).toFixed(5) + "," + (+p.lat).toFixed(5)).join(";");
const fmtKm = m => (m >= 1000 ? (m / 1000).toFixed(1) + "km" : Math.round(m / 10) * 10 + "m");
const fmtMin = s => { const m = Math.max(1, Math.round(s / 60)); return m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m}분`; };
async function loadRoute(ps, key) {
  routes[key] = { legs: [] };
  // 5km 넘게 떨어진 구간(근교 기차 등)은 걷는 경로로 계산하지 않고 '대중교통 이동'으로 나눠요
  const FAR = 5000;
  const segs = [[ps[0]]];
  const legs = [];
  for (let i = 1; i < ps.length; i++) {
    const d = L.latLng(ps[i - 1].lat, ps[i - 1].lng).distanceTo([ps[i].lat, ps[i].lng]);
    if (d > FAR) { legs[i - 1] = { transit: true, d }; segs.push([ps[i]]); }
    else segs[segs.length - 1].push(ps[i]);
  }
  try {
    const coords = []; let dist = 0, dur = 0, li = 0;
    for (const seg of segs) {
      if (seg.length > 1) {
        const r = await fetch(`https://routing.openstreetmap.de/routed-foot/route/v1/foot/${routeKey(seg)}?overview=full&geometries=geojson`).then(r => r.json());
        const rt = r.routes && r.routes[0];
        if (!rt) throw new Error("no route");
        rt.legs.forEach(l => { while (legs[li]) li++; legs[li++] = { d: l.distance, t: l.duration }; });
        coords.push(rt.geometry.coordinates.map(c => [c[1], c[0]]));
        dist += rt.distance; dur += rt.duration;
      }
      while (legs[li]) li++;
    }
    routes[key] = { legs, dist, dur, coords, hasTransit: segs.length > 1 };
  } catch (err) { routes[key] = { legs: [], failed: true }; }
  render();
}

/* ---------- route optimization ---------- */
const undo = {}; // 일차별 동선 최적화 되돌리기
async function optimizeDay(day) {
  const ps = scoped().filter(p => p.day === day).sort(byOrder);
  if (ps.length < 3) return;
  const D = (a, b) => L.latLng(a.lat, a.lng).distanceTo([b.lat, b.lng]);
  // 숙소가 있으면 거기서 출발, 없으면 지금 1번에서 출발
  const startIdx = Math.max(0, ps.findIndex(p => p.cat === "숙소"));
  let rest = ps.filter((_, i) => i !== startIdx), path = [ps[startIdx]];
  while (rest.length) { const last = path[path.length - 1]; rest.sort((a, b) => D(last, a) - D(last, b)); path.push(rest.shift()); }
  const len = pp => pp.slice(1).reduce((s, p, i) => s + D(pp[i], p), 0);
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 1; i < path.length - 1; i++) for (let j = i + 1; j < path.length; j++) {
      const np = [...path.slice(0, i), ...path.slice(i, j + 1).reverse(), ...path.slice(j + 1)];
      if (len(np) < len(path) - 1) { path = np; improved = true; }
    }
  }
  if (path.every((p, i) => p.id === ps[i].id)) { alertLine("이미 가장 짧은 순서예요."); return; }
  undo[day] = ps.map(p => [p.id, p.order || 0]);
  const base = Date.now();
  for (let i = 0; i < path.length; i++) { const { id, ...rest2 } = path[i]; await backend.put(id, { ...rest2, order: base + i }); }
  render();
}
async function undoOrder(day) {
  const u = undo[day]; if (!u) return;
  delete undo[day];
  for (const [id, order] of u) if (pins[id]) await backend.put(id, { ...pins[id], order });
  render();
}

/* ---------- nearby suggestions (Wikidata) ---------- */
let sugg = { list: [], label: "", day: 0, loading: false };
const suggLayer = L.layerGroup().addTo(map);
const BAD = "wd:Q928830 wd:Q55488 wd:Q123705 wd:Q79007 wd:Q937876 wd:Q7278 wd:Q43229 wd:Q5 wd:Q515 wd:Q1549591 wd:Q2074737 wd:Q22698 wd:Q174782 wd:Q3914 wd:Q1137809 wd:Q3918 wd:Q875538";
async function fetchNearby(lat, lng, km) {
  const q = `SELECT ?item ?itemLabel ?itemDescription ?coord ?sl WHERE {
 SERVICE wikibase:around { ?item wdt:P625 ?coord. bd:serviceParam wikibase:center "Point(${lng} ${lat})"^^geo:wktLiteral. bd:serviceParam wikibase:radius "${km}". }
 ?item wikibase:sitelinks ?sl. FILTER(?sl >= 6)
 ?item wdt:P18 [].
 FILTER NOT EXISTS { ?item wdt:P585 [] } FILTER NOT EXISTS { ?item wdt:P580 [] }
 FILTER NOT EXISTS { ?item wdt:P1082 [] } FILTER NOT EXISTS { ?item wdt:P159 [] }
 FILTER NOT EXISTS { ?item wdt:P31 ?bad. VALUES ?bad { ${BAD} } }
 SERVICE wikibase:label { bd:serviceParam wikibase:language "ko,en". }
} ORDER BY DESC(?sl) LIMIT 40`;
  const r = await fetch("https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(q), { headers: { Accept: "application/sparql-results+json" } }).then(r => r.json());
  const seen = new Set(), out = [];
  const mine = all();
  for (const b of (r.results && r.results.bindings) || []) {
    const id = b.item.value.split("/").pop();
    const m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(b.coord.value);
    const name = b.itemLabel ? b.itemLabel.value : "";
    if (!m || seen.has(id) || /^Q\d+$/.test(name)) continue;
    const pt = { id, name, desc: b.itemDescription ? b.itemDescription.value : "", lat: +m[2], lng: +m[1], sl: +b.sl.value };
    if (mine.some(p => L.latLng(p.lat, p.lng).distanceTo([pt.lat, pt.lng]) < 80)) continue;
    if (out.some(o => o.name === pt.name || L.latLng(o.lat, o.lng).distanceTo([pt.lat, pt.lng]) < 30)) continue;
    seen.add(id); pt.m = L.latLng(lat, lng).distanceTo([pt.lat, pt.lng]); out.push(pt);
  }
  return out.slice(0, 12);
}
async function showSuggestions(lat, lng, label, day) {
  sugg = { list: [], label, day, loading: true, lat, lng };
  renderSugg();
  if (window.innerWidth < 900) $("panel").scrollIntoView({ behavior: "smooth" });
  try {
    let list = await fetchNearby(lat, lng, 1.2);
    if (list.length < 4) list = await fetchNearby(lat, lng, 2.5);
    sugg.list = list;
  } catch (err) { sugg.error = true; }
  sugg.loading = false;
  renderSugg();
  if (sugg.list.length) map.fitBounds([[lat, lng], ...sugg.list.map(x => [x.lat, x.lng])], { padding: [40, 40], maxZoom: 16 });
}
function renderSugg() {
  suggLayer.clearLayers();
  const el = $("sugg");
  if (!sugg.label) { el.innerHTML = ""; return; }
  for (const x of sugg.list) {
    const m = L.marker([x.lat, x.lng], { icon: L.divIcon({ className: "pmw", html: `<div class="sg"><b>☆</b><span>${esc(x.name)}</span></div>`, iconSize: [0, 0], iconAnchor: [0, 0] }), title: x.name });
    m.on("click", () => addSugg(x.id));
    m.addTo(suggLayer);
  }
  const body = sugg.loading ? `<p class="note">근처 명소를 찾는 중…</p>`
    : sugg.error ? `<p class="note">추천을 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.</p>`
    : !sugg.list.length ? `<p class="note">근처에서 추천할 만한 명소를 찾지 못했어요.</p>`
    : sugg.list.map(x => `<div class="sc" data-s="${esc(x.id)}"><div><b>${esc(x.name)}</b><small>${esc(x.desc)}${x.desc ? " · " : ""}걸어서 약 ${Math.max(1, Math.round(x.m * 1.3 / 75))}분</small></div><button data-add="${esc(x.id)}">+ 추가</button></div>`).join("");
  el.innerHTML = `<div class="sh"><h3>☆ ${esc(sugg.label)} 주변 가볼만한 곳</h3><button id="sClose" aria-label="추천 닫기">닫기</button></div><p class="note">위키백과에 많이 소개된 순서예요. '+ 추가'를 누르면 메모로 붙어요.</p>${body}`;
}
function addSugg(id) {
  const x = sugg.list.find(v => v.id === id); if (!x) return;
  map.flyTo([x.lat, x.lng], Math.max(map.getZoom(), 16), { duration: .5 });
  openSheet(null, { lat: x.lat, lng: x.lng, title: x.name.slice(0, 60), memo: x.desc, cat: "명소", day: sugg.day, suggId: x.id });
}
$("sugg").addEventListener("click", e => {
  if (e.target.closest("#sClose")) { sugg = { list: [], label: "" }; renderSugg(); return; }
  const a = e.target.closest("[data-add]"); if (a) { addSugg(a.dataset.add); return; }
  const c = e.target.closest(".sc"); if (c) { const x = sugg.list.find(v => v.id === c.dataset.s); if (x) map.flyTo([x.lat, x.lng], 17, { duration: .5 }); }
});
$("nearBtn").onclick = () => { const c = map.getCenter(); showSuggestions(c.lat, c.lng, "지도 가운데", dayOn && dayOn.size === 1 ? [...dayOn][0] : 0); };

/* ---------- search (Nominatim) ---------- */
const results = $("results");
let found = [];

// 한국어 일반 단어 → 영어 검색어 (Nominatim은 한국어 일반 단어를 잘 못 알아들어요)
const WORDS = [
  // 한국어 표기가 여러 가지인 유명한 곳 (필요하면 여기에 더 추가)
  ["람블라스", "La Rambla"], ["람블라", "La Rambla"], ["산츠역", "Barcelona Sants"], ["엘프라트", "El Prat airport"], ["엘 프라트", "El Prat airport"],
  ["고딕 지구", "Barri Gòtic"], ["고딕지구", "Barri Gòtic"], ["벙커", "Bunkers del Carmel"], ["매직 분수", "Font Màgica de Montjuïc"], ["분수쇼", "Font Màgica de Montjuïc"],
  ["캄프 누", "Camp Nou"], ["캄프누", "Camp Nou"], ["캄 노우", "Camp Nou"],
  ["국제공항", "airport"], ["공항", "airport"],
  ["지하철역", "metro station"], ["기차역", "railway station"], ["버스터미널", "bus station"], ["버스정류장", "bus stop"], ["정류장", "bus stop"], ["역", "station"],
  ["항구", "port"], ["선착장", "ferry terminal"], ["해수욕장", "beach"], ["해변", "beach"], ["바닷가", "beach"],
  ["대성당", "cathedral"], ["성당", "cathedral"], ["교회", "church"], ["수도원", "monastery"], ["궁전", "palace"], ["궁", "palace"], ["성", "castle"],
  ["박물관", "museum"], ["미술관", "art museum"], ["갤러리", "gallery"], ["동물원", "zoo"], ["수족관", "aquarium"], ["전망대", "viewpoint"],
  ["공원", "park"], ["광장", "square"], ["시장", "market"], ["경기장", "stadium"], ["극장", "theatre"], ["대학교", "university"], ["도서관", "library"],
  ["호텔", "hotel"], ["호스텔", "hostel"], ["숙소", "hotel"], ["맛집", "restaurant"], ["식당", "restaurant"], ["레스토랑", "restaurant"], ["타파스", "tapas"],
  ["카페", "cafe"], ["빵집", "bakery"], ["술집", "bar"], ["바", "bar"], ["마트", "supermarket"], ["슈퍼", "supermarket"], ["편의점", "convenience store"],
  ["쇼핑몰", "shopping mall"], ["백화점", "department store"], ["약국", "pharmacy"], ["병원", "hospital"], ["화장실", "toilets"], ["환전소", "bureau de change"], ["환전", "bureau de change"],
  ["사우나", "sauna"], ["스키장", "ski resort"], ["오로라", "aurora"], ["산타마을", "Santa Claus Village"], ["산타 마을", "Santa Claus Village"]
];
const CITY_KO = { 바르셀로나: "Barcelona", 마드리드: "Madrid", 파리: "Paris", 런던: "London", 로마: "Rome", 헬싱키: "Helsinki", 로바니에미: "Rovaniemi", 스톡홀름: "Stockholm", 탈린: "Tallinn", 리스본: "Lisbon", 세비야: "Seville", 그라나다: "Granada", 발렌시아: "Valencia", 몬세라트: "Montserrat" };

function translate(q) {
  let t = q;
  for (const [ko, en] of Object.entries(CITY_KO)) t = t.split(ko).join(" " + en + " ");
  for (const [ko, en] of WORDS) {
    if (ko.length > 1) { t = t.split(ko).join(" " + en + " "); continue; }
    // 한 글자 단어(역, 성, 궁, 바)는 이름 속 글자를 바꾸지 않도록 따로 떨어진 낱말일 때만 바꿔요 (역은 '산츠역'처럼 끝에 붙어도 돼요)
    t = t.split(" ").map(w => w === ko ? en : (ko === "역" && w.length > 1 && w.endsWith("역") && hasHangul(w.slice(0, -1)) ? w.slice(0, -1) + " station" : w)).join(" ");
  }
  return t.replace(/\s+/g, " ").trim();
}
const hasHangul = s => /[\uac00-\ud7a3]/.test(s);

let cityCache = { key: "", name: "" };
async function cityHere() {
  const c = map.getCenter();
  const key = c.lat.toFixed(1) + "," + c.lng.toFixed(1);
  if (cityCache.key === key) return cityCache.name;
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=en&lat=${c.lat}&lon=${c.lng}`).then(r => r.json());
    const a = r.address || {};
    cityCache = { key, name: a.city || a.town || a.village || a.municipality || a.county || a.state || "" };
  } catch (e) { cityCache = { key, name: "" }; }
  return cityCache.name;
}

const pause = ms => new Promise(r => setTimeout(r, ms));
async function nomi(q, opts = {}) {
  const b = opts.box || map.getBounds();
  const u = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=${opts.limit || 6}&accept-language=ko,en&q=${encodeURIComponent(q)}`
    + `&viewbox=${b.getWest()},${b.getNorth()},${b.getEast()},${b.getSouth()}&bounded=${opts.bounded ? 1 : 0}`;
  try { const r = await fetch(u, { headers: { Accept: "application/json" } }); return r.ok ? await r.json() : []; }
  catch (e) { return []; }
}

// 한국어 이름으로 등록된 명소 찾기: 위키데이터(이름·별칭)와 한국어 위키백과(본문 검색)
const CITY_WORDS = Object.keys(CITY_KO);
function keyTokens(q) {
  const t = q.split(/\s+/).filter(w => w.length >= 2);
  const k = t.filter(w => !CITY_WORDS.includes(w));
  return (k.length ? k : t).map(w => w.replace(/\s/g, ""));
}
async function wikidataSearch(q) {
  try {
    const s = await fetch(`https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&origin=*&language=ko&uselang=ko&type=item&limit=8&search=${encodeURIComponent(q)}`).then(r => r.json());
    const ids = (s.search || []).map(x => x.id);
    if (!ids.length) return [];
    const e = await fetch(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&origin=*&props=claims|labels|descriptions&languages=ko|en&ids=${ids.join("|")}`).then(r => r.json());
    return ids.map(id => {
      const en = e.entities[id]; const c = en && en.claims && en.claims.P625 && en.claims.P625[0].mainsnak.datavalue;
      if (!c) return null;
      const name = (en.labels.ko || en.labels.en || {}).value || id;
      const desc = (en.descriptions.ko || en.descriptions.en || {}).value || "";
      return { name, display_name: [desc, "위키데이터"].filter(Boolean).join(" · "), lat: c.value.latitude, lon: c.value.longitude, type: "", category: "tourism", osm_type: "wd", osm_id: id };
    }).filter(Boolean);
  } catch (err) { return []; }
}
async function wikipediaSearch(q) {
  try {
    const r = await fetch(`https://ko.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=8&prop=coordinates|description&coprimary=primary`).then(r => r.json());
    const toks = keyTokens(q);
    return Object.values((r.query || {}).pages || {}).sort((a, b) => a.index - b.index)
      .filter(p => p.coordinates && toks.some(t => p.title.replace(/\s/g, "").includes(t)))
      .map(p => ({ name: p.title, display_name: [p.description, "위키백과"].filter(Boolean).join(" · "), lat: p.coordinates[0].lat, lon: p.coordinates[0].lon, type: "", category: "tourism", osm_type: "wp", osm_id: p.pageid }));
  } catch (err) { return []; }
}

async function smartSearch(q) {
  const seen = new Set(), out = [];
  const close = f => out.some(o => L.latLng(+o.lat, +o.lon).distanceTo([+f.lat, +f.lon]) < 150);
  const add = (list, dedupeNear) => {
    for (const f of list) {
      const k = f.osm_type + f.osm_id;
      if (seen.has(k) || (dedupeNear && close(f))) continue;
      seen.add(k); out.push(f);
    }
  };
  const ko = hasHangul(q);
  // 1) 입력한 그대로 + (한글이면) 위키데이터·위키백과를 동시에
  const [n1, wd, wp] = await Promise.all([nomi(q), ko ? wikidataSearch(q) : [], ko ? wikipediaSearch(q) : []]);
  add(n1); add(wd, true); add(wp, true);
  const en = ko ? translate(q) : q;
  const changed = en.toLowerCase() !== q.toLowerCase();
  if (out.length < 3 || changed) {
    // 2) 영어로 바꾼 말을 지금 보는 지역 근처(넓게)에서
    await pause(1000);
    add(await nomi(en, { box: map.getBounds().pad(1.5), bounded: true, limit: 8 }), true);
    // 3) 도시 이름을 붙여서 (공항처럼 지도 밖에 있는 곳)
    if (out.length < 3) {
      const city = /barcelona|madrid|paris|london|rome|helsinki|rovaniemi|stockholm|tallinn|lisbon|seville|granada|valencia/i.test(en) ? "" : await cityHere();
      await pause(1000);
      add(await nomi(city ? `${en} ${city}` : en), true);
    }
  }
  // 지금 보고 있는 지도 중심에서 가까운 순으로 정렬하고, 근처 결과가 있으면 아주 먼 곳은 빼요
  const c = map.getCenter();
  for (const f of out) f._km = c.distanceTo([+f.lat, +f.lon]) / 1000;
  out.sort((x, y) => x._km - y._km);
  const near = out.some(f => f._km < 150);
  return (near ? out.filter(f => f._km < 400) : out).slice(0, 8);
}

$("sf").addEventListener("submit", async e => {
  e.preventDefault();
  const q = $("q").value.trim(); if (!q) return;
  results.style.display = "block"; results.innerHTML = `<button disabled>검색 중…</button>`;
  found = await smartSearch(q);
  results.innerHTML = found.length
    ? found.map((f, i) => `<button data-i="${i}">${esc(String(f.name || f.display_name).slice(0, 80))}<small>${esc(String(f.display_name).slice(0, 110))}${f._km >= 1 ? ` · 약 ${Math.round(f._km)}km` : ""}</small></button>`).join("")
    : `<button disabled>찾지 못했어요. 현지 이름이나 영어로 검색해 보세요. (예: Camp Nou, El Prat)</button>`;
});
results.addEventListener("click", e => {
  const b = e.target.closest("button[data-i]"); if (!b) return;
  const f = found[+b.dataset.i]; results.style.display = "none";
  const lat = +f.lat, lng = +f.lon;
  map.flyTo([lat, lng], 17, { duration: .7 });
  if (tempMarker) map.removeLayer(tempMarker);
  tempMarker = L.circleMarker([lat, lng], { radius: 10, color: "#e11d48", weight: 3, fillOpacity: .25 }).addTo(map);
  const guess = /restaurant|bar|fast_food|pub/.test(f.type) ? "식당" : /cafe/.test(f.type) ? "카페" : /hotel|hostel|guest_house|apartment/.test(f.type) ? "숙소" : /station|stop|aerodrome|terminal/.test(f.type) ? "교통" : /shop|mall|marketplace/.test(f.category + f.type) ? "쇼핑" : /tourism|historic|leisure|amenity/.test(f.category) ? "명소" : "메모";
  openSheet(null, { lat, lng, title: String(f.name || f.display_name.split(",")[0]).slice(0, 60), cat: guess, day: 0 });
  $("q").value = "";
});
document.addEventListener("click", e => { if (!e.target.closest(".searchrow")) results.style.display = "none"; });

/* ---------- cities ---------- */
const cities = CFG.cities || [];
$("cities").innerHTML = cities.map((c, i) => `<button data-c="${i}">${esc(c.name)}</button>`).join("") + `<button data-c="fit">내 메모 전체 보기</button>`;
$("cities").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.c === "fit") { const pts = scoped().map(p => [p.lat, p.lng]); if (pts.length) map.fitBounds(pts, { padding: [50, 50], maxZoom: 16 }); return; }
  const c = cities[+b.dataset.c]; map.flyTo([c.lat, c.lng], c.zoom || 13, { duration: .8 });
});

/* ---------- start ---------- */
(async () => {
  if (CFG.firebase && CFG.firebase.databaseURL) {
    try { backend = await firebaseBackend(CFG.firebase); }
    catch (e) { console.error(e); backend = localBackend(); status("공유 연결 실패 · 이 기기에만 저장", "local"); }
  } else backend = localBackend();
  render();
})();
