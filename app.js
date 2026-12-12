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
const MAXDAY = 9;
const dayName = d => (d > 0 ? `${d}일차` : "미정");
const cat = k => CATS[k] || CATS.메모;

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nid = () => "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

let pins = {};
let dayFilter = "all";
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
  status("이 기기에만 저장 중", "local");
  return {
    async put(id, d) { pins[id] = d; save(); render(); },
    async del(id) { delete pins[id]; save(); render(); }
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
  onValue(ref(db, ".info/connected"), snap => { snap.val() ? status("실시간 공유 중", "live") : status("연결 끊김 · 다시 연결 중", ""); });
  const fail = e => { console.error(e); alertLine("저장하지 못했어요. 인터넷 연결이나 Firebase 규칙을 확인해 주세요."); };
  return {
    async put(id, d) { pins[id] = d; render(); try { await set(ref(db, `${base}/${id}`), d); } catch (e) { fail(e); } },
    async del(id) { delete pins[id]; render(); try { await remove(ref(db, `${base}/${id}`)); } catch (e) { fail(e); } }
  };
}

function alertLine(t) { const el = $("ph"); const old = el.textContent; el.textContent = t; setTimeout(() => { el.textContent = old; render(); }, 4000); }

/* ---------- render ---------- */
const all = () => Object.entries(pins).map(([id, v]) => ({ ...v, id })).filter(p => isFinite(p.lat) && isFinite(p.lng));
const byOrder = (a, b) => (a.order || 0) - (b.order || 0);
const numOf = p => {
  if (!(p.day > 0)) return "";
  return all().filter(x => x.day === p.day).sort(byOrder).findIndex(x => x.id === p.id) + 1;
};
const visible = p => dayFilter === "all" || (dayFilter === 0 ? !(p.day > 0) : p.day === dayFilter);

function render() {
  const list = all();
  pinLayer.clearLayers();
  for (const p of list.filter(visible)) {
    const c = cat(p.cat);
    const html = `<div class="pm${p.id === sel ? " sel" : ""}" style="--c:${c.c};--p:${c.p}"><b>${numOf(p)}</b><span>${esc(p.title || "메모")}</span></div>`;
    const m = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: "pmw", html, iconSize: [0, 0], iconAnchor: [0, 0] }), keyboard: true, title: p.title || "메모" });
    m.on("click", () => openSheet(p.id));
    m.addTo(pinLayer);
  }
  if (routeLine) { map.removeLayer(routeLine); routeLine = null; }
  if (typeof dayFilter === "number" && dayFilter > 0) {
    const pts = list.filter(p => p.day === dayFilter).sort(byOrder).map(p => [p.lat, p.lng]);
    if (pts.length > 1) routeLine = L.polyline(pts, { color: "#0f2a5c", weight: 4, opacity: .75, dashArray: "8 8" }).addTo(map);
  }
  renderDays(list);
  renderList(list);
  if (sel && !pins[sel] && !draft) closeSheet();
}

function renderDays(list) {
  const maxUsed = Math.max(0, ...list.map(p => p.day || 0));
  const n = Math.min(MAXDAY, Math.max(3, maxUsed + 1));
  const opts = [["all", "전체"], [0, "미정"], ...Array.from({ length: n }, (_, i) => [i + 1, `${i + 1}일차`])];
  $("days").innerHTML = opts.map(([v, t]) => `<button data-v="${v}" aria-pressed="${dayFilter === v}">${t}</button>`).join("");
}

function card(p, i) {
  const c = cat(p.cat);
  const canOrder = p.day > 0;
  return `<div class="card" data-id="${esc(p.id)}" tabindex="0" style="--p:${c.p};--c:${c.c};--r:${(i % 2 ? 1 : -1) * .6}deg">
    <div class="t"><i>${numOf(p) || "•"}</i>${esc(p.title || "메모")}</div>
    <div class="k">${esc([p.cat || "메모", p.by ? `by ${p.by}` : ""].filter(Boolean).join(" · "))}</div>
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
  $("list").innerHTML = keys.map(d => `<div class="dg"><h3>${dayName(d)} · ${groups.get(d).length}곳</h3>${groups.get(d).sort(byOrder).map(card).join("")}</div>`).join("");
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
    <label for="fM">메모</label><textarea id="fM" maxlength="1000" placeholder="가는 이유, 메뉴, 예약 여부, 영업시간 등">${esc(p.memo || "")}</textarea>
    <div class="acts">
      <button class="save" id="fS">저장</button>
      ${fresh ? "" : `<button id="fX">삭제</button>`}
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
    order: draft || (base.day || 0) !== day ? Date.now() : (base.order || Date.now()),
    by: draft ? me() : (base.by || me()),
    updated: Date.now()
  };
  if (!draft && nameEl.value.trim()) d.editedBy = me();
  closeSheet();
  await backend.put(id, d);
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
  const v = b.dataset.v; dayFilter = v === "all" ? "all" : +v;
  render();
  const pts = all().filter(visible).map(p => [p.lat, p.lng]);
  if (pts.length) map.fitBounds(pts, { padding: [50, 50], maxZoom: 16 });
});

$("list").addEventListener("click", async e => {
  const c = e.target.closest(".card"); if (!c) return;
  const mv = e.target.closest("[data-mv]");
  const p = { ...pins[c.dataset.id], id: c.dataset.id };
  if (mv) {
    e.stopPropagation();
    const same = all().filter(x => x.day === p.day).sort(byOrder);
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

/* ---------- search (Nominatim) ---------- */
const results = $("results");
let found = [];
$("sf").addEventListener("submit", async e => {
  e.preventDefault();
  const q = $("q").value.trim(); if (!q) return;
  results.style.display = "block"; results.innerHTML = `<button disabled>검색 중…</button>`;
  const b = map.getBounds();
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=ko,en&q=${encodeURIComponent(q)}&viewbox=${b.getWest()},${b.getNorth()},${b.getEast()},${b.getSouth()}`;
  try {
    const r = await fetch(url, { headers: { Accept: "application/json" } });
    found = r.ok ? await r.json() : [];
  } catch (err) { found = []; }
  results.innerHTML = found.length
    ? found.map((f, i) => `<button data-i="${i}">${esc(String(f.name || f.display_name).slice(0, 80))}<small>${esc(String(f.display_name).slice(0, 120))}</small></button>`).join("")
    : `<button disabled>찾지 못했어요. 영어나 현지 이름으로도 검색해 보세요.</button>`;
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
  if (b.dataset.c === "fit") { const pts = all().map(p => [p.lat, p.lng]); if (pts.length) map.fitBounds(pts, { padding: [50, 50], maxZoom: 16 }); return; }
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
