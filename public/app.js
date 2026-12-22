"use strict";
// ================= утилиты =================
const $ = (s, r = document) => r.querySelector(s);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "style") el.style.cssText = v;
    else if (k === "value") el.value = v;
    else if (k === "html") el.innerHTML = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(c));
  return el;
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

async function api(path, body) {
  let r;
  try {
    r = await fetch(path, body === undefined ? {} : {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
  } catch { // окно BluePy закрыто — сервера нет
    saveTrouble("offline");
    return { ok: false, status: 0, data: { error: "Нет связи с BluePy: программа закрыта. Запустите BluePy.exe ещё раз." } };
  }
  let data = {};
  try { data = await r.json(); } catch {}
  return { ok: r.ok, status: r.status, data };
}

function toast(msg, err = false) {
  const t = h("div", { class: "toast" + (err ? " err" : "") }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), err ? 6000 : 2800);
}
function log(msg) {
  const el = $("#tab-log");
  el.textContent += `[${new Date().toLocaleTimeString()}] ${msg}\n`;
  el.scrollTop = el.scrollHeight;
}

// ================= состояние =================
let P = null;           // проект
let sel = null;         // id выбранной сцены
let assets = { images: [], audio: [], video: [] };
let settings = {}, status = {};
let gen = { code: "", warnings: [], sceneLine: {} };
const view = Object.assign({ x: 40, y: 40, z: 1 }, JSON.parse(localStorage.getItem("vne_view") || "{}"));

const TYPES = {
  say: "Реплика", bg: "Фон", show: "Показать", hide: "Скрыть", music: "Музыка", sound: "Звук",
  choice: "Выбор", if: "Условие", jump: "Переход", stat: "Стат", time: "Время", map: "Карта", set: "Переменная",
  hud: "HUD", pause: "Пауза", raw: "Код Ren'Py", end: "Конец",
  roll: "Проверка навыка", gift: "Подарок", item: "Предмет", shop: "Магазин", quest: "Задание", note: "Блокнот",
  fx: "Эффект", input: "Ввод имени", ambient: "Фоновый звук", credits: "Титры",
  battle: "Бой", skill: "Способность", ach: "Достижение", phone: "Телефон", outfit: "Одежда", codex: "Энциклопедия", profile: "Профиль", chapter: "Глава", weather: "Погода", cam: "Камера", filter: "Фильтр", video: "Видео",
  game: "Мини-игра", "game:code": "Кодовый замок", "game:find": "Поиск предметов", "game:puzzle": "Пазл",
  "game:present": "Предъявить улику", "game:board": "Доска улик",
};
const scene = id => P.scenes.find(s => s.id === id);
const mapOf = id => (P.maps || []).find(m => m.id === id);
const nodeItem = id => scene(id) || mapOf(id);
let assetsVer = Date.now();
const assetUrl = rel => "/api/asset?rel=" + encodeURIComponent(rel) + "&v=" + assetsVer;
const VIEWS = {};
let currentView = localStorage.getItem("vne_tab") || "story";
const isTyping = el => el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);

// ================= сохранение =================
let saveTimer = null;
// ---- история для отмены (Ctrl+Z / Ctrl+Y) ----
// снимок проекта фиксируется через полсекунды после последнего изменения,
// поэтому ввод слова или перетаскивание узла — это один шаг отмены
const hist = { undo: [], redo: [], snap: null, timer: null };
function histInit() { hist.undo = []; hist.redo = []; hist.snap = JSON.stringify(P); clearTimeout(hist.timer); updHistBtns(); }
function histCommit() {
  clearTimeout(hist.timer); hist.timer = null;
  if (!P || hist.snap == null) return;
  const now = JSON.stringify(P);
  if (now === hist.snap) return;
  hist.undo.push(hist.snap);
  if (hist.undo.length > 100) hist.undo.shift();
  hist.redo = [];
  hist.snap = now;
  updHistBtns();
}
function histApply(dir) {
  histCommit();
  const from = dir < 0 ? hist.undo : hist.redo, to = dir < 0 ? hist.redo : hist.undo;
  if (!from.length) return toast(dir < 0 ? "Нечего отменять" : "Нечего повторять");
  to.push(hist.snap);
  P = JSON.parse(from.pop());
  normalizeProject();
  hist.snap = JSON.stringify(P);
  if (sel && !nodeItem(sel)) sel = null;
  renderAll();
  updHistBtns();
  markDirty();
  toast(dir < 0 ? "Отменено" : "Повторено");
}
function updHistBtns() {
  const u = $("#btnUndo"), r = $("#btnRedo");
  if (u) u.disabled = !hist.undo.length && !hist.timer;
  if (r) r.disabled = !hist.redo.length;
}

// projectFile + projRev: какой файл и какую его версию видела эта вкладка. Сервер не даст записать поверх чужого
let projectFile = "", projRev = "";
let editVer = 0, savedVer = 0, saveQueue = Promise.resolve(), trouble = null, retryTimer = null;
const isDirty = () => editVer !== savedVer;
function markDirty() {
  editVer++;
  if (!trouble) $("#saveState").textContent = "изменено…";
  clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 700);
}
function scheduleSave() {
  markDirty();
  clearTimeout(hist.timer); hist.timer = setTimeout(histCommit, 500); updHistBtns();
}
// все запросы, которые записывают проект, идут строго по очереди: у каждого — версия, полученная от предыдущего
function sendProject(path, extra = {}) {
  const run = async () => {
    const ver = editVer;
    const r = await api(path, { project: P, file: projectFile, rev: projRev, ...extra });
    if (typeof r.data.rev === "string") { projRev = r.data.rev; savedVer = ver; if (!isDirty()) { saveTrouble(null); $("#saveState").textContent = "сохранено"; } }
    else if (r.data.saveConflict) saveTrouble(r.data.saveConflict, r.data.file);
    return r;
  };
  return saveQueue = saveQueue.then(run, run);
}
async function saveNow(extra) {
  clearTimeout(saveTimer);
  const r = await sendProject("/api/project", extra);
  if (!r.ok && r.status && !r.data.saveConflict) { saveTrouble("error", r.data.error || "код " + r.status); log("Ошибка сохранения: " + (r.data.error || r.status)); }
  return r.ok;
}
// плашка сверху: проект сейчас не сохраняется и что с этим делать
function saveTrouble(kind, info = "") {
  if (kind === (trouble && trouble.kind) && info === (trouble ? trouble.info : "")) return;
  const wasOffline = trouble && trouble.kind === "offline";
  document.querySelector(".save-bar")?.remove();
  clearInterval(retryTimer);
  trouble = kind ? { kind, info } : null;
  if (!kind) { if (wasOffline) toast("Связь с BluePy восстановлена, всё сохранено"); return; }
  $("#saveState").textContent = "не сохранено!";
  const btn = (t, f, cls = "") => h("button", { class: cls, onclick: f }, t);
  const bar = h("div", { class: "save-bar" }, ...{
    offline: () => [h("span", {}, h("b", {}, "Нет связи с BluePy — изменения не сохраняются. "), "Похоже, закрыто окно программы. Не закрывайте эту вкладку: запустите BluePy.exe, и всё сохранится само."),
      btn("Проверить сейчас", () => saveNow())],
    error: () => [h("span", {}, h("b", {}, "Не удалось сохранить проект: "), info), btn("Попробовать ещё раз", () => saveNow(), "primary")],
    changed: () => [h("span", {}, h("b", {}, "Проект изменён в другой вкладке. "), "Чтобы ничего не затереть, эта вкладка перестала сохранять. Невыбранный вариант останется в «Истории»."),
      btn("Оставить то, что здесь", () => saveNow({ force: true }), "primary"),
      btn("Взять из другой вкладки", async () => {
        const r = await api("/api/history-add", { project: P, file: projectFile, only: true });
        if (r.ok) { savedVer = editVer; location.reload(); } else toast(r.data.error || "Не удалось", true);
      })],
    other: () => [h("span", {}, h("b", {}, "В другой вкладке открыт другой проект. "), "Поэтому «" + (P.name || "проект") + "» здесь больше не сохраняется."),
      btn("Вернуться к этому проекту", async () => {
        const r = await api("/api/settings", { renpyPath: settings.renpyPath || "", projectDir: settings.projectDir || "" });
        if (r.ok) saveNow();
      }, "primary"),
      btn("Открыть тот проект", () => { if (!isDirty() || confirm("Последние изменения в этой вкладке не сохранены и пропадут. Продолжить?")) { savedVer = editVer; location.reload(); } })],
  }[kind]());
  document.body.prepend(bar);
  if (kind === "offline") retryTimer = setInterval(async () => {
    // тихая проверка связи; при успехе досохраняем то, что накопилось
    try { if ((await fetch("/api/settings")).ok) saveNow(); } catch {}
  }, 3000);
}
window.addEventListener("beforeunload", e => { if (P && isDirty()) { saveNow(); e.preventDefault(); e.returnValue = ""; } });
document.addEventListener("visibilitychange", () => { if (document.hidden && P && isDirty() && !trouble) saveNow(); });

// перерисовка вкладки без прыжка прокрутки: запоминаем, где были прокручены блоки, и возвращаем
function keepScroll(root, fn) {
  if (!root) return fn();
  const all = () => [root, ...root.querySelectorAll("*")];
  const saved = [];
  all().forEach((e, i) => { if (e.scrollTop || e.scrollLeft) saved.push([i, e.scrollTop, e.scrollLeft, e.className]); });
  const r = fn();
  if (saved.length) {
    const now = all();
    for (const [i, t, l, cls] of saved) {
      let e = now[i];
      if (!e || e.className !== cls) e = now.find(x => x.className === cls && x.scrollHeight > x.clientHeight);
      if (e) { e.scrollTop = t; e.scrollLeft = l; }
    }
  }
  return r;
}
function wrapViewsKeepScroll() {
  for (const [k, v] of Object.entries(VIEWS)) {
    const orig = v.render;
    if (!orig || orig.__kept) continue;
    const wrapped = (...a) => keepScroll($("#view-" + k), () => orig(...a));
    wrapped.__kept = true;
    v.render = wrapped;
    if (orig.name && window[orig.name] === orig) window[orig.name] = wrapped;
  }
}
function changed(structural = false) {
  scheduleSave();
  renderGraph();
  renderCode();
  if (structural) {
    renderInspector();
    ZED?.sync();
    if (currentView !== "story") VIEWS[currentView]?.render();
  }
}

const VIEW_MODULE = { calendar: "sim", maps: "maps", sim: "sim", items: "items", quests: "quests", battle: "battle", phone: "phone", codex: "codex", chapters: "chapters", flow: "flow", extras: "extras" };
// «Мир» — то, чем живёт сюжет; «Игра» — настройки игры и её экраны. Разделы — во второй строке вкладок
const TAB_GROUPS = {
  world: ["maps", "items", "quests", "sim", "calendar", "rels", "battle", "phone"],
  game: ["game", "codex", "chapters", "flow", "extras"],
};
const groupOf = v => Object.keys(TAB_GROUPS).find(g => TAB_GROUPS[g].includes(v));
const groupViews = g => {
  const list = TAB_GROUPS[g].filter(v => !VIEW_MODULE[v] || moduleOn(VIEW_MODULE[v]));
  return list.join() === "rels" ? [] : list; // одни «Отношения» без других модулей вкладку «Мир» не держат
};
function applyModules() {
  const g = groupOf(currentView), list = g ? groupViews(g) : [];
  document.querySelectorAll("#subnav [data-view]").forEach(b => b.classList.toggle("hidden", !list.includes(b.dataset.view)));
  // один раздел — вторая строка не нужна
  $("#subnav").classList.toggle("hidden", list.length < 2);
  document.body.classList.toggle("has-sub", list.length > 1);
  document.querySelectorAll("#viewTabs [data-group]").forEach(b => {
    b.classList.toggle("hidden", !groupViews(b.dataset.group).length);
    b.classList.toggle("active", b.dataset.group === g);
  });
  $("#mapListSide").closest(".side-sec").classList.toggle("hidden", !moduleOn("maps"));
}
function setView(v) {
  if (!VIEWS[v] && v !== "story") v = "story";
  if (VIEW_MODULE[v] && !moduleOn(VIEW_MODULE[v])) v = "story";
  currentView = v;
  applyModules();
  localStorage.setItem("vne_tab", v);
  if (groupOf(v)) localStorage.setItem("vne_" + groupOf(v), v);
  document.querySelectorAll("#viewTabs [data-view], #subnav [data-view]").forEach(b => b.classList.toggle("active", b.dataset.view === v));
  $("#subnav .active")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  $("#layout").classList.toggle("hidden", v !== "story");
  for (const k of ["chars", "maps", "sim", "ui", "game", "items", "quests", "battle", "phone", "codex", "chapters", "flow", "extras", "calendar", "rels"]) $("#view-" + k).classList.toggle("hidden", v !== k);
  $("#btnRunScene").classList.toggle("hidden", v !== "story");
  if (v === "story") { renderSidebar(); renderGraph(); renderInspector(); }
  else VIEWS[v].render();
}
document.querySelectorAll("#viewTabs [data-view], #subnav [data-view]").forEach(b => b.onclick = () => setView(b.dataset.view));
document.querySelectorAll("#viewTabs [data-group]").forEach(b => b.onclick = () => {
  const list = groupViews(b.dataset.group), last = localStorage.getItem("vne_" + b.dataset.group);
  setView(list.includes(last) ? last : list[0]);
});
// выпадашка у «▶ Запустить»
$("#btnRunMore").onclick = e => { e.stopPropagation(); $(".run-group").classList.toggle("open"); };
document.addEventListener("click", () => $(".run-group").classList.remove("open"));
// разделы боковой панели сворачиваются; кнопки в заголовке не сворачивают раздел
document.querySelectorAll(".side-sec").forEach(d => {
  const st = localStorage.getItem("vne_side_" + d.dataset.k);
  if (st) d.open = st === "1";
  d.addEventListener("toggle", () => localStorage.setItem("vne_side_" + d.dataset.k, d.open ? "1" : "0"));
  d.querySelector("summary").addEventListener("click", e => { if (e.target.closest("button")) e.preventDefault(); });
});

// ================= граф =================
const graph = $("#graph"), world = $("#world"), nodesEl = $("#nodes"), edgesEl = $("#edges");
function applyView() {
  world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.z})`;
  localStorage.setItem("vne_view", JSON.stringify(view));
}
// показать все сцены и карты: после смены проекта старый сдвиг графа мог увести их за край
function centerGraph() {
  const pts = [...P.scenes, ...P.maps].filter(n => Number.isFinite(n.x) && Number.isFinite(n.y));
  const r = graph.getBoundingClientRect();
  if (!pts.length || !r.width) { view.x = 40; view.y = 40; view.z = 1; applyView(); return; }
  const x0 = Math.min(...pts.map(n => n.x)), y0 = Math.min(...pts.map(n => n.y));
  const x1 = Math.max(...pts.map(n => n.x)) + 240, y1 = Math.max(...pts.map(n => n.y)) + 120;
  view.z = Math.max(0.4, Math.min(1, (r.width - 80) / (x1 - x0), (r.height - 80) / (y1 - y0)));
  view.x = (r.width - (x1 - x0) * view.z) / 2 - x0 * view.z;
  view.y = (r.height - (y1 - y0) * view.z) / 2 - y0 * view.z;
  applyView();
}
function toWorld(cx, cy) {
  const r = graph.getBoundingClientRect();
  return { x: (cx - r.left - view.x) / view.z, y: (cy - r.top - view.y) / view.z };
}

function scenePreview(s) {
  const say = (s.lines || []).find(l => l.type === "say" && l.text);
  if (!say) return (s.lines || []).length ? `${s.lines.length} команд` : "пусто";
  const c = P.characters.find(c => c.id === say.char);
  return (c ? c.name + ": " : "") + say.text;
}

function renderGraph() {
  nodesEl.innerHTML = "";
  for (const s of P.scenes) {
    const el = h("div", { class: "node" + (s.id === sel ? " sel" : ""), "data-id": s.id, style: `left:${s.x}px;top:${s.y}px` },
      h("div", { class: "nh" },
        h("div", { class: "nt" }, s.title || "(без названия)", P.startScene === s.id ? h("span", { class: "badge" }, "СТАРТ") : null,
          s.ending?.on ? h("span", { class: "badge end " + (s.ending.kind || "neutral"), title: "Концовка: " + (s.ending.name || s.title) }, "🏁") : null),
        h("div", { class: "nl" }, "label " + VNGen.ident(s.label, "scene"))),
      h("div", { class: "nb" }, scenePreview(s)),
      h("div", { class: "port", title: "Тяните к другой сцене, чтобы добавить переход" }));
    nodesEl.append(el);
  }
  for (const m of P.maps) {
    if (m.x == null) { m.x = 600; m.y = 380; }
    nodesEl.append(h("div", { class: "node map" + (m.id === sel ? " sel" : ""), "data-id": m.id, style: `left:${m.x}px;top:${m.y}px` },
      h("div", { class: "nh" },
        h("div", { class: "nt" }, "🗺 " + (m.name || "Карта")),
        h("div", { class: "nl" }, "карта · label " + VNGen.ident("vne_map_" + (m.label || m.id)))),
      h("div", { class: "nb" }, (m.locations || []).map(l => l.name).join(" · ") || "нет локаций",
        h("div", { class: "muted", style: "font-size:10px;margin-top:3px" }, "двойной клик — открыть карту"))));
  }
  drawEdges();
}

function edgesOf(s) {
  const res = [];
  if (s.locations) { // карта
    for (const ev of s.events || []) if (ev.target) res.push({ to: ev.target, label: "⚡ " + (ev.name || "событие"), cond: true });
    for (const loc of s.locations) {
      if (loc.target) res.push({ to: loc.target, label: loc.name, cond: false });
      for (const ev of loc.events || []) if (ev.target) res.push({ to: ev.target, label: "⚡ " + (ev.name || loc.name), cond: true });
    }
    return res;
  }
  for (const l of s.lines || []) {
    if (l.type === "map" && l.map) res.push({ to: l.map, label: "", cond: false });
    if (l.type === "if") {
      const txt = ifText(l);
      if (l.then) res.push({ to: l.then, label: "да: " + txt, cond: true });
      if (l.else) res.push({ to: l.else, label: "иначе", cond: true });
    }
    if (l.type === "jump" && l.target) res.push({ to: l.target, label: l.cond ? "если " + l.cond : "", cond: !!l.cond });
    if (l.type === "phone" && l.mode !== "notify") for (const r of l.replies || []) if (r.target) res.push({ to: r.target, label: "📱 " + (r.text || ""), cond: true });
    if (l.type === "battle") {
      if (l.win) res.push({ to: l.win, label: "⚔ победа", cond: true });
      if (l.lose) res.push({ to: l.lose, label: "✘ поражение", cond: true });
      if (l.fleeTo && l.flee !== false) res.push({ to: l.fleeTo, label: "↩ побег", cond: true });
    }
    if (l.type === "roll") for (const [k, t] of [["win", "🎲 успех"], ["lose", "🎲 провал"], ["critWin", "✨ крит. успех"], ["critLose", "💀 крит. провал"]]) if (l[k]) res.push({ to: l[k], label: t, cond: true });
    if (l.type === "gift") for (const [k, v] of Object.entries(l.to || {})) if (v) res.push({ to: v, label: "🎁 " + (k === "none" ? "не подарил" : VNGen.GIFT_DEGS.find(d => d[0] === k)?.[1] || ""), cond: true });
    if (l.type === "game") {
      if (l.win) res.push({ to: l.win, label: "✔ " + (GAME_KINDS[l.kind]?.name || "игра"), cond: true });
      if (l.lose) res.push({ to: l.lose, label: "✘ проигрыш", cond: true });
      if (l.skip && l.skipAs === "to" && l.skipTo) res.push({ to: l.skipTo, label: "⏭ пропустил", cond: true });
      if (VNGen.gameGated(l.kind) && l.needTo && (l.need || l.pickItem || l.kind === "cook")) res.push({ to: l.needTo, label: "🔑 нельзя", cond: true });
      if (l.kind === "touch") for (const o of l.objs || []) if (o.goto) res.push({ to: o.goto, label: "👆 " + (o.name || ""), cond: true });
    }
    if (l.type === "choice") for (const o of l.options || []) { if (o.target) res.push({ to: o.target, label: o.roll ? "🎲 " + o.text : o.text, cond: !!(o.cond || o.roll) }); if (o.roll && o.failTo) res.push({ to: o.failTo, label: "✘ " + o.text, cond: true }); }
    if (l.type === "choice" && Number(l.timer) > 0 && (l.timeout === "" || l.timeout == null) && l.timeoutTo) res.push({ to: l.timeoutTo, label: "⏱ промолчал", cond: true });
  }
  return res;
}

function nodeBox(id) {
  const el = nodesEl.querySelector(`[data-id="${id}"]`);
  return el ? { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight } : null;
}
function curve(x1, y1, x2, y2) {
  const dx = Math.max(50, Math.abs(x2 - x1) / 2);
  return { d: `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`,
    mx: (x1 + 3 * (x1 + dx) + 3 * (x2 - dx) + x2) / 8, my: (y1 + y2) / 2 };
}
let tempEdge = null;
function drawEdges() {
  let svg = `<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
    <path d="M0,0 L10,5 L0,10 z" fill="#5b6275" stroke="none"/></marker>
    <marker id="arrS" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
    <path d="M0,0 L10,5 L0,10 z" fill="#7aa2ff" stroke="none"/></marker></defs>`;
  for (const s of [...P.scenes, ...P.maps]) {
    const a = nodeBox(s.id); if (!a) continue;
    const list = edgesOf(s);
    list.forEach((e, i) => {
      const b = nodeBox(e.to); if (!b) return;
      const y1 = a.y + a.h / 2 + (i - (list.length - 1) / 2) * 6;
      const c = curve(a.x + a.w, y1, b.x - 2, b.y + b.h / 2);
      const hot = s.id === sel || e.to === sel;
      svg += `<path d="${c.d}" class="${hot ? "sel" : ""} ${e.cond ? "cond" : ""}" marker-end="url(#${hot ? "arrS" : "arr"})"/>`;
      if (e.label) svg += `<text x="${c.mx}" y="${c.my - 4}" text-anchor="middle">${esc(e.label.length > 24 ? e.label.slice(0, 23) + "…" : e.label)}</text>`;
    });
  }
  if (tempEdge) svg += `<path class="temp" d="${curve(tempEdge.x1, tempEdge.y1, tempEdge.x2, tempEdge.y2).d}"/>`;
  edgesEl.innerHTML = svg;
}

function nextLabel() {
  const used = new Set(P.scenes.map(s => s.label));
  let i = P.scenes.length + 1;
  while (used.has("scene_" + i)) i++;
  return "scene_" + i;
}
function createScene(x, y, title = "Новая сцена") {
  const s = { id: uid("s"), label: nextLabel(), title, x: Math.round(x), y: Math.round(y), lines: [] };
  P.scenes.push(s);
  if (!P.startScene) P.startScene = s.id;
  return s;
}
function select(id) {
  sel = id;
  renderGraph(); renderInspector(); renderCode(true);
}

// --- мышь на графе ---
let drag = null;
graph.addEventListener("mousedown", e => {
  if (e.button !== 0) return;
  const port = e.target.closest(".port");
  const node = e.target.closest(".node");
  if (port && node) {
    const b = nodeBox(node.dataset.id);
    drag = { kind: "link", from: node.dataset.id };
    tempEdge = { x1: b.x + b.w, y1: b.y + b.h / 2, x2: b.x + b.w, y2: b.y + b.h / 2 };
  } else if (node) {
    const s = nodeItem(node.dataset.id);
    const w = toWorld(e.clientX, e.clientY);
    drag = { kind: "node", id: s.id, el: node, dx: w.x - s.x, dy: w.y - s.y, moved: false };
    if (sel !== s.id) select(s.id), drag.el = nodesEl.querySelector(`[data-id="${s.id}"]`);
  } else {
    drag = { kind: "pan", sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
    graph.classList.add("panning");
  }
  e.preventDefault();
});
window.addEventListener("mousemove", e => {
  if (!drag) return;
  if (drag.kind === "pan") {
    view.x = drag.vx + e.clientX - drag.sx; view.y = drag.vy + e.clientY - drag.sy; applyView();
  } else if (drag.kind === "node") {
    const w = toWorld(e.clientX, e.clientY), s = nodeItem(drag.id);
    s.x = Math.round(w.x - drag.dx); s.y = Math.round(w.y - drag.dy); drag.moved = true;
    drag.el.style.left = s.x + "px"; drag.el.style.top = s.y + "px";
    drawEdges();
  } else if (drag.kind === "link") {
    const w = toWorld(e.clientX, e.clientY);
    tempEdge.x2 = w.x; tempEdge.y2 = w.y;
    nodesEl.querySelectorAll(".node.drop").forEach(n => n.classList.remove("drop"));
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest(".node");
    if (over && over.dataset.id !== drag.from) over.classList.add("drop");
    drawEdges();
  }
});
window.addEventListener("mouseup", e => {
  if (!drag) return;
  const d = drag; drag = null;
  graph.classList.remove("panning");
  if (d.kind === "node" && d.moved) scheduleSave();
  if (d.kind === "link") {
    tempEdge = null;
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    const over = hit?.closest(".node");
    if (over && over.dataset.id !== d.from) addLink(d.from, over.dataset.id);
    else if (!over && graph.contains(hit)) {
      // отпустили на пустом месте — создаём новую сцену и ведём в неё
      const w = toWorld(e.clientX, e.clientY);
      const ns = createScene(w.x, w.y - 30);
      addLink(d.from, ns.id, true);
    } else drawEdges();
  }
});
function addLink(from, to, quiet) {
  const s = scene(from);
  if (!s) return drawEdges();
  const last = s.lines[s.lines.length - 1];
  const toMap = !!mapOf(to);
  if (last && !last.cond && (last.type === "jump" || last.type === "map")) s.lines.pop();
  s.lines.push(toMap ? { type: "map", map: to } : { type: "jump", target: to, cond: "" });
  if (!quiet) toast(`Переход: «${s.title}» → «${nodeItem(to).title || nodeItem(to).name}»`);
  changed(sel === from);
}
graph.addEventListener("dblclick", e => {
  const node = e.target.closest(".node");
  if (node) {
    if (mapOf(node.dataset.id)) { mapsState.sel = node.dataset.id; mapsState.loc = null; setView("maps"); }
    return;
  }
  const w = toWorld(e.clientX, e.clientY);
  const s = createScene(w.x - 105, w.y - 30);
  changed(); select(s.id);
  setTimeout(() => $("#inspector .scene-title")?.select(), 0);
});
graph.addEventListener("wheel", e => {
  e.preventDefault();
  const r = graph.getBoundingClientRect();
  const mx = e.clientX - r.left, my = e.clientY - r.top;
  const nz = Math.min(2, Math.max(0.3, view.z * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
  view.x = mx - (mx - view.x) * nz / view.z; view.y = my - (my - view.y) * nz / view.z; view.z = nz;
  applyView();
}, { passive: false });

// ================= инспектор сцены =================
function inp(obj, key, attrs = {}, structural = false) {
  const { after, ...rest } = attrs;
  // поля условий получают подсказки и проверку (tools.js)
  if (key === "cond") rest["data-cond"] = "1";
  return h("input", { value: obj[key] ?? "", ...rest,
    oninput: e => { obj[key] = e.target.value; after?.(e); changed(false); },
    onchange: structural ? () => renderInspector() : null });
}
function sceneSelect(obj, key, emptyText = "— без перехода —", withMaps = false) {
  const s = h("select", { onchange: e => {
    if (e.target.value === "__new") {
      const cur = nodeItem(sel) || { x: 100, y: 100 };
      const ns = createScene(cur.x + 300, cur.y + (40 * P.scenes.length) % 200);
      obj[key] = ns.id;
      changed(true);
      toast(`Создана сцена «${ns.title}»`);
    } else { obj[key] = e.target.value; changed(false); }
  } },
    h("option", { value: "" }, emptyText),
    ...(withMaps && P.maps.length ? [h("optgroup", { label: "Сцены" },
      ...P.scenes.map(s => h("option", { value: s.id, selected: s.id === obj[key] }, `${s.title || "(без названия)"} · ${s.label}`))),
      h("optgroup", { label: "Карты" }, ...P.maps.map(m => h("option", { value: m.id, selected: m.id === obj[key] }, `🗺 ${m.name || "Карта"}`)))]
    : P.scenes.map(s => h("option", { value: s.id, selected: s.id === obj[key] }, `${s.title || "(без названия)"} · ${s.label}`))),
    h("option", { value: "__new" }, "＋ новая сцена…"));
  if (obj[key] && !scene(obj[key]) && !(withMaps && mapOf(obj[key]))) s.prepend(h("option", { value: obj[key], selected: true }, "⚠ удалённая сцена"));
  return s;
}
// строка выбора цвета для фона-заливки
function bgColorRow(l, col) {
  const sw = h("span", { class: "bg-swatch fixed", style: `background:${col}` });
  const hex = h("input", { value: col, class: "bg-hex fixed", spellcheck: "false", oninput: e => {
    const v = e.target.value.trim();
    if (VNGen.bgColor(v)) { l.image = v; sw.style.background = v; if (v.length === 7) pick.value = v; changed(false); }
  } });
  const pick = h("input", { type: "color", value: col.length === 7 ? col : "#000000", oninput: e => {
    l.image = e.target.value; hex.value = e.target.value; sw.style.background = e.target.value; changed(false);
  } });
  return h("div", { class: "row bg-color" }, pick, hex, sw, h("span", { class: "muted" }, "сплошная заливка экрана"));
}
function imageThumb(name) {
  const a = assets.images.find(i => i.name === String(name || "").trim().toLowerCase());
  return h("img", { class: "thumb", src: a ? assetUrl(a.rel) : null,
    style: a ? "" : "visibility:hidden" });
}
// upload: () => предложенное имя картинки по файлу (например «bg » + имя файла) — тогда рядом кнопка 📁
function imageField(obj, key, placeholder, upload, editKind, structural = false) {
  const ref = { el: imageThumb(obj[key]) };
  const field = inp(obj, key, { list: "dlImages", placeholder, after: e => {
    const n = imageThumb(e.target.value); ref.el.replaceWith(n); ref.el = n;
  } }, structural);
  if (!upload) return [field, ref.el];
  const editBtn = editKind ? h("button", { class: "mini fixed", title: "Править картинку: обрезка, размер под экран, поворот, яркость", onclick: () => {
    const a = assets.images.find(i => i.name === String(obj[key] || "").trim().toLowerCase());
    if (!a) return toast("Сначала выберите или загрузите картинку", true);
    openImageEditor(a, null, { kind: editKind });
  } }, "✎") : null;
  return [field, ref.el, editBtn, h("button", { class: "mini fixed", title: "Загрузить картинку с компьютера в проект", onclick: async () => {
    const name = await uploadImageAsset(upload); if (!name) return;
    obj[key] = name; changed(true);
  } }, "📁")];
}
// латиница для имён картинок Ren'Py: «Комната ночью.png» → komnata_nochyu
const TRANSLIT = { а:"a",б:"b",в:"v",г:"g",д:"d",е:"e",ё:"e",ж:"zh",з:"z",и:"i",й:"y",к:"k",л:"l",м:"m",н:"n",о:"o",п:"p",р:"r",с:"s",т:"t",у:"u",ф:"f",х:"h",ц:"ts",ч:"ch",ш:"sh",щ:"sch",ъ:"",ы:"y",ь:"",э:"e",ю:"yu",я:"ya" };
function imgWord(t) {
  return String(t).toLowerCase().replace(/[а-яё]/g, c => TRANSLIT[c]).replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
}
// выбрать картинку, спросить имя, положить в game/images/<первое слово>/<имя>.<расш>; вернуть имя картинки
async function uploadImageAsset(suggest) {
  if (!status.projectOk) { toast("Сначала укажите проект Ren'Py в настройках", true); return null; }
  const [f] = await pickFiles(false, "image/png,image/jpeg,image/webp"); if (!f) return null;
  const stem = f.name.replace(/\.[^.]+$/, "");
  let name = prompt("Имя картинки в игре (латиницей, слова через пробел). По нему её выбирают в командах:", suggest(stem));
  if (name == null) return null;
  name = name.trim().toLowerCase().split(/\s+/).map(imgWord).filter(Boolean).join(" ");
  if (!name) { toast("Пустое имя картинки", true); return null; }
  const rel = `images/${name.split(" ")[0]}/${name}${extOf(f)}`;
  try { await uploadFile(f, rel, false); }
  catch (e) {
    if (!/существует/.test(e.message) || !confirm(`Картинка «${name}» уже есть в проекте. Заменить её?`)) { if (!/существует/.test(e.message)) toast(e.message, true); return null; }
    try { await uploadFile(f, rel, true); } catch (e2) { toast(e2.message, true); return null; }
  }
  await loadAssets();
  toast(`Картинка «${name}» добавлена в проект`);
  return name;
}
// поле звукового файла: список, загрузка и прослушивание
let previewAudio = null;
function audioField(obj, key, placeholder, folder = "audio") {
  return h("div", { class: "row" },
    inp(obj, key, { list: "dlAudio", placeholder }),
    h("button", { class: "mini fixed", title: "Прослушать", onclick: () => {
      if (previewAudio) { previewAudio.pause(); if (previewAudio._k === obj[key]) { previewAudio = null; return; } }
      if (!obj[key]) return toast("Сначала выберите файл", true);
      previewAudio = new Audio(assetUrl(obj[key])); previewAudio._k = obj[key];
      previewAudio.play().catch(() => toast("Не удалось проиграть файл", true));
    } }, "▶"),
    h("button", { class: "mini fixed", title: "Загрузить звук в проект", onclick: async () => {
      if (!status.projectOk) return toast("Сначала укажите проект Ren'Py в настройках", true);
      const [f] = await pickFiles(false, "audio/*"); if (!f) return;
      const rel = `${folder}/${f.name.replace(/[^\w.\-]+/g, "_").toLowerCase()}`;
      try { await uploadFile(f, rel, true); } catch (e) { return toast(e.message, true); }
      obj[key] = rel; await loadAssets(); changed(true);
    } }, "📁"));
}
// готовые варианты для «Показать» / «Скрыть»
const SHOW_POS = [["left", "слева"], ["center", "по центру"], ["right", "справа"], ["truecenter", "центр экрана"]];
const SHOW_IN = [["", "сразу"], ["dissolve", "проявиться"], ["easeinleft", "выехать слева"], ["easeinright", "выехать справа"], ["easeinbottom", "снизу"], ["zoomin", "приблизиться"]];
const BG_IN = [["", "сразу"], ["dissolve", "плавно"], ["fade", "через чёрный"], ["wipeleft", "шторкой"], ["pixellate", "пикселями"]];
const HIDE_OUT = [["", "сразу"], ["dissolve", "раствориться"], ["easeoutleft", "уехать влево"], ["easeoutright", "уехать вправо"], ["zoomout", "отдалиться"]];
function presetSeg(l, key, list, label) {
  const cur = l[key] || "";
  const known = list.some(([v]) => v === cur);
  return h("div", { class: "preset" },
    h("span", { class: "field-label" }, label),
    h("div", { class: "seg wrap" }, ...list.map(([v, t]) =>
      h("button", { class: cur === v ? "on" : "", onclick: () => { l[key] = v; changed(true); } }, t)),
      h("button", { class: !known ? "on" : "", title: "Своё значение Ren'Py", onclick: e => {
        const v = prompt("Своё значение (код Ren'Py), напр. " + (key === "at" ? "Position(xalign=0.3)" : "Dissolve(1.5)"), cur);
        if (v != null) { l[key] = v.trim(); changed(true); }
      } }, known ? "своё…" : "✎ " + cur)));
}
// выбор персонажа и эмоции вместо ручного ввода имени картинки
function charPicker(l, withEmotion) {
  const chs = P.characters.filter(c => c.image);
  const tag = String(l.image || "").trim().toLowerCase().split(/\s+/)[0];
  const ch = chs.find(c => c.image === tag);
  const emos = ch ? charImages(ch).map(i => i.emo) : [];
  const cur = String(l.image || "").trim().toLowerCase().replace(/\s+/g, " ");
  return h("div", { class: "row" },
    h("select", { title: "Персонаж", onchange: e => {
      const c = chs.find(c => c.id === e.target.value);
      if (c) { const first = charImages(c)[0]; l.image = c.image + (withEmotion && first && first.emo ? " " + first.emo : ""); }
      changed(true);
    } },
      h("option", { value: "" }, chs.length ? "персонаж…" : "нет персонажей с тегом картинок"),
      ...chs.map(c => h("option", { value: c.id, selected: ch === c }, c.name))),
    withEmotion && ch ? h("select", { title: "Эмоция", onchange: e => { l.image = ch.image + (e.target.value ? " " + e.target.value : ""); changed(true); } },
      ...(emos.length ? emos.map(x => h("option", { value: x, selected: cur === ch.image + (x ? " " + x : "") }, x || "основной"))
        : [h("option", { value: "" }, "нет спрайтов — загрузите в «Персонажи»")])) : null);
}
// эмоция в реплике: пусто — персонаж остаётся с той, что была
function exprPicker(l, ch, exprs) {
  const cur = String(l.expr || "").trim(), low = cur.toLowerCase().replace(/\s+/g, " ");
  const known = !cur || exprs.includes(low);
  return h("select", { title: "Эмоция, с которой говорит персонаж", disabled: !ch.image && !cur, onchange: e => {
    let v = e.target.value;
    if (v === "\u0001") { v = prompt("Эмоция: имя после тега картинки, напр. happy. Для многослойного спрайта — слова через пробел", cur); if (v == null) return renderInspector(); }
    l.expr = v.trim(); changed(true);
  } },
    h("option", { value: "" }, !ch.image ? "нет тега картинок" : exprs.length ? "та же эмоция" : "эмоций нет — загрузите в «Персонажи»"),
    ...exprs.map(x => h("option", { value: x, selected: x === low }, x)),
    known ? null : h("option", { value: cur, selected: true }, cur + " (нет картинки)"),
    ch.image ? h("option", { value: "\u0001" }, "своя…") : null);
}
function autoGrow(t) { t.style.height = "auto"; t.style.height = Math.max(44, t.scrollHeight + 2) + "px"; }

function lineBody(l, idx, s) {
  switch (l.type) {
    case "say": {
      const ch = P.characters.find(c => c.id === l.char);
      const exprs = ch ? charImages(ch).map(i => i.emo).filter(Boolean) : [];
      const ta = h("textarea", { class: "say", rows: 2, placeholder: "Текст реплики… (Ctrl+Enter — следующая реплика)",
        oninput: e => { l.text = e.target.value; autoGrow(e.target); changed(false); },
        onkeydown: e => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            s.lines.splice(idx + 1, 0, { type: "say", char: l.char, expr: "", text: "" });
            changed(true); focusLine(idx + 1);
          }
        } });
      ta.value = l.text || "";
      requestAnimationFrame(() => autoGrow(ta));
      const fmtBar = textFxBar(ta, v => { l.text = v; changed(false); });
      return [
        h("div", { class: "row" },
          h("select", { onchange: e => { l.char = e.target.value; changed(true); focusLine(idx); } },
            h("option", { value: "" }, "Рассказчик"),
            ...P.characters.map(c => h("option", { value: c.id, selected: c.id === l.char }, c.name || c.var))),
          ch ? exprPicker(l, ch, exprs) : h("span")),
        ch && !ch.image && String(l.expr || "").trim() ? h("div", { class: "row" },
          h("span", { class: "hint", style: "flex:1;margin:0;color:var(--warn, #e0b050)" }, `⚠ Эмоция «${l.expr}» не сработает: у персонажа нет спрайтов. В игре она будет пропущена.`),
          h("button", { class: "mini fixed", onclick: () => { l.expr = ""; changed(true); } }, "убрать")) : null,
        fmtBar,
        ta,
        l.voice != null ? h("div", { class: "row voice-row" }, h("span", { class: "fixed muted" }, "🎤"), audioField(l, "voice", "voice/line_001.ogg", "voice"),
          h("button", { class: "mini fixed", title: "Убрать озвучку", onclick: () => { delete l.voice; changed(true); } }, "✕"))
          : h("button", { class: "link-btn", onclick: () => { l.voice = ""; changed(true); } }, "+ озвучка"),
      ];
    }
    case "bg": {
      const col = VNGen.bgColor(l.image);
      const mode = !col ? "image" : col === "#000000" ? "black" : col === "#ffffff" ? "white" : "color";
      const set = v => { l.image = v; changed(true); };
      return [h("div", { class: "seg bg-mode" },
          h("button", { class: mode === "image" ? "on" : "", onclick: () => set(col ? "" : l.image) }, "🖼 Картинка"),
          h("button", { class: mode === "black" ? "on" : "", onclick: () => set("#000000") }, "⬛ Чёрный"),
          h("button", { class: mode === "white" ? "on" : "", onclick: () => set("#ffffff") }, "⬜ Белый"),
          h("button", { class: mode === "color" ? "on" : "", onclick: () => set(mode === "color" ? l.image : "#2b3a55") }, "🎨 Цвет")),
        mode === "image"
          ? h("div", { class: "row" }, ...imageField(l, "image", "картинка фона, напр. bg room",
              stem => { // «bg room» оставляем, «Комната ночью» → «bg komnata_nochyu»
                const w = stem.trim().split(/\s+/).map(imgWord).filter(Boolean);
                return w[0] === "bg" ? w.join(" ") : "bg " + w.join("_"); }, "bg"))
          : bgColorRow(l, col),
        presetSeg(l, "transition", BG_IN, "Как сменится")];
    }
    case "show":
      return [charPicker(l, true), h("div", { class: "row" }, ...imageField(l, "image", "картинка, напр. eileen happy", stem => {
          // у выбранного персонажа — «тег эмоция», иначе просто имя файла
          const tag = String(l.image || "").trim().toLowerCase().split(/\s+/)[0];
          const ch = P.characters.find(c => c.image && c.image === tag);
          return ch ? (emoFromFile(stem, ch.image) ? ch.image + " " + emoFromFile(stem, ch.image) : ch.image) : imgWord(stem);
        })),
        presetSeg(l, "at", [["", "как было"], ...SHOW_POS], "Где"),
        presetSeg(l, "transition", SHOW_IN, "Как появится")];
    case "hide":
      return [charPicker(l, false), h("div", { class: "row" }, inp(l, "image", { list: "dlImages", placeholder: "тег, напр. eileen" })),
        presetSeg(l, "transition", HIDE_OUT, "Как исчезнет")];
    case "fx": {
      const k = l.kind || "shake";
      const kinds = [["shake", "📳 Тряска"], ["flash", "⚡ Вспышка"], ["fade", "🌑 Затемнение"], ["dissolve", "〰 Плавная смена"]];
      const hint = { shake: "Экран дёрнется — удар, взрыв, испуг.", flash: "Короткая вспышка цветом — молния, фотоаппарат, озарение.",
        fade: "Экран уходит в цвет и возвращается — «прошло время».", dissolve: "Плавно применяет изменения, сделанные выше (фон, спрайты)." }[k];
      return [h("div", { class: "seg wrap" }, ...kinds.map(([v, t]) => h("button", { class: k === v ? "on" : "", onclick: () => { l.kind = v; changed(true); } }, t))),
        k === "shake" ? h("div", { class: "seg" }, ...[["v", "↕ вертикально"], ["h", "↔ горизонтально"]].map(([v, t]) =>
          h("button", { class: (l.dir || "v") === v ? "on" : "", onclick: () => { l.dir = v; changed(true); } }, t))) : null,
        k !== "shake" ? h("div", { class: "row" },
          h("span", { class: "fixed muted" }, "длительность"),
          inp(l, "dur", { type: "number", step: "0.1", min: "0", class: "stat-val", placeholder: { flash: "0.6", fade: "1", dissolve: "0.5" }[k] }),
          h("span", { class: "fixed muted" }, "с"),
          k === "flash" || k === "fade" ? h("input", { type: "color", class: "fixed", title: "Цвет", value: l.color || (k === "flash" ? "#ffffff" : "#000000"),
            oninput: e => { l.color = e.target.value; changed(false); } }) : null) : null,
        h("div", { class: "muted", style: "font-size:11px" }, hint)];
    }
    case "credits": {
      const cr = P.ui.credits || {};
      const go = () => { uiState.tab = "splash"; localStorage.setItem("vne_uitab", "splash"); setView("ui"); };
      return cr.enabled
        ? [h("div", { class: "muted" }, `Покажутся титры (${VNGen.creditLines(cr.text).filter(c => c.kind !== "gap").length} строк, ${cr.time || 20} с).`), h("button", { onclick: go }, "Изменить текст титров →")]
        : [h("div", { class: "muted" }, "Титры выключены — команда ничего не сделает."), h("button", { onclick: go }, "Включить и написать титры →")];
    }
    case "input":
      return [h("label", {}, "Вопрос игроку", inp(l, "prompt", { placeholder: "Как вас зовут?" })),
        h("div", { class: "grid-fields", style: "grid-template-columns:minmax(0,1fr) minmax(0,1fr) 64px" },
          h("label", {}, "Переменная", inp(l, "var", { class: "mono", placeholder: "player_name" })),
          h("label", {}, "Если пусто", inp(l, "def", { placeholder: "Алекс" })),
          h("label", {}, "Макс.", inp(l, "max", { type: "number", min: "1", placeholder: "20" }))),
        h("div", { class: "muted", style: "font-size:11px" }, "Имя потом вставляется в текст как ", h("code", {}, `[${l.var || "player_name"}]`),
          ". Чтобы так звали героя — впишите ", h("code", {}, `[${l.var || "player_name"}]`), " в поле «Имя» персонажа.")];
    case "ambient":
      return [h("div", { class: "seg" }, ...[["play", "▶ Включить"], ["stop", "■ Выключить"]].map(([v, t]) =>
          h("button", { class: (l.action || "play") === v ? "on" : "", onclick: () => { l.action = v; changed(true); } }, t))),
        l.action === "stop" ? null : audioField(l, "file", "audio/rain.ogg"),
        h("div", { class: "row" }, h("span", { class: "fixed muted" }, l.action === "stop" ? "затухание" : "нарастание"),
          inp(l, "fade", { type: "number", step: "0.5", min: "0", class: "stat-val", placeholder: "1" }), h("span", { class: "fixed muted" }, "с")),
        h("div", { class: "muted", style: "font-size:11px" }, "Отдельный канал: звучит по кругу вместе с музыкой. Громкость — ползунок «Звуки» в настройках игры.")];
    case "music":
      // как у «Фонового звука»: режим, файл и плавность — каждое своей строкой, чтобы не вылезало за край
      return [h("div", { class: "seg" }, ...[["play", "▶ Играть"], ["stop", "■ Остановить"]].map(([v, t]) =>
          h("button", { class: (l.action === "stop" ? "stop" : "play") === v ? "on" : "", onclick: () => { l.action = v; changed(true); } }, t))),
        l.action === "stop" ? null : audioField(l, "file", "audio/theme.ogg"),
        h("div", { class: "row" }, h("span", { class: "fixed muted" }, l.action === "stop" ? "затухание" : "нарастание"),
          inp(l, "fade", { type: "number", step: "0.5", min: "0", class: "stat-val", placeholder: l.action === "stop" ? "1" : "0" }), h("span", { class: "fixed muted" }, "с"))];
    case "sound":
      return [audioField(l, "file", "audio/click.ogg")];
    case "pause":
      return [inp(l, "seconds", { type: "number", step: "0.5", min: "0", placeholder: "секунд (пусто — до клика)" })];
    case "set":
      return [inp(l, "code", { placeholder: "напр. affection += 1   или   money = 100", style: "font-family:var(--mono)" })];
    case "raw": {
      const ta = h("textarea", { class: "raw", spellcheck: "false", placeholder: "Произвольный код Ren'Py (отступ сцены добавится сам)",
        oninput: e => { l.code = e.target.value; changed(false); } });
      ta.value = l.code || "";
      return [ta];
    }
    case "if":
      return ifEditor(l);
    case "game":
      return [...gameEditor(l), mgLineTools(l)];
    case "roll":
      return [...rollLineEditor(l), mgLineTools(l)];
    case "gift":
      return [...giftLineEditor(l), mgLineTools(l)];
    case "battle":
      return battleLineEditor(l);
    case "phone":
      return phoneLineEditor(l);
    case "skill":
      return skillLineEditor(l);
    case "outfit": {
      const ch = P.characters.find(x => x.id === l.char);
      const outs = ch?.outfits || [];
      const o = outs.find(x => x.id === l.outfit);
      return [
        h("div", { class: "row" },
          h("select", { onchange: e => { l.char = e.target.value; l.outfit = ""; changed(true); } },
            h("option", { value: "" }, "— персонаж —"), ...P.characters.map(c => h("option", { value: c.id, selected: c.id === l.char }, c.name || c.var))),
          h("select", { onchange: e => { l.outfit = e.target.value; changed(true); } },
            h("option", { value: "" }, "основная одежда"), ...outs.map(x => h("option", { value: x.id, selected: x.id === l.outfit }, "👕 " + (x.name || x.code))))),
        h("div", { class: "seg" }, ...[["dissolve", "плавно"], ["fade", "через затемнение"], ["none", "сразу"]].map(([v, t]) =>
          h("button", { class: (l.trans || "dissolve") === v ? "on" : "", onclick: () => { l.trans = v; changed(true); } }, t))),
        ch && !outs.length ? h("div", { class: "muted", style: "font-size:11px" }, h("span", {}, "У персонажа ещё нет нарядов. "),
          h("button", { class: "mini", onclick: () => { charsState.sel = ch.id; setView("chars"); } }, "Добавить в «Персонажах» →")) :
        h("div", { class: "stat-sum" }, ch ? `${ch.name}: дальше все эмоции показываются ${o ? `в наряде «${o.name || o.code}»` : "в основной одежде"}` : "Выберите персонажа")];
    }
    case "codex": {
      const C = P.codex || {}, es = (C.entries || []).filter(e => e.name);
      if (!C.on || !es.length) return [h("div", { class: "muted" }, C.on ? "В энциклопедии ещё нет записей." : "Модуль «Энциклопедия» выключен."), C.on ? h("button", { onclick: () => setView("codex") }, "Добавить записи: Игра → Энциклопедия →") : h("button", { onclick: () => setView("game") }, "Включить модуль во вкладке «Игра» →")];
      const e = es.find(x => x.id === l.entry);
      return [h("select", { style: "width:100%", onchange: e => { l.entry = e.target.value; changed(true); } },
          h("option", { value: "" }, "— запись —"), ...es.map(x => h("option", { value: x.id, selected: x.id === l.entry }, "📖 " + (x.cat ? x.cat + " · " : "") + x.name))),
        h("label", { class: "chk" }, h("input", { type: "checkbox", checked: l.notify !== false, onchange: ev => { l.notify = ev.target.checked; changed(false); } }), " показать уведомление «Новая запись»"),
        h("div", { class: "stat-sum" }, e ? `Запись «${e.name}» откроется в энциклопедии навсегда` : "Выберите запись")];
    }
    case "profile": {
      const chs = P.characters.filter(c => c.profile?.on);
      if (!chs.length) return [h("div", { class: "muted" }, "Ни у одного персонажа не включён профиль."), h("button", { onclick: () => setView("chars") }, "Включить в «Персонажах» →")];
      const ch = chs.find(c => c.id === l.char), facts = (ch?.profile?.facts || []).filter(f => f.text);
      const f = facts.find(x => x.id === l.fact);
      return [h("div", { class: "row" },
          h("select", { onchange: e => { l.char = e.target.value; l.fact = ""; changed(true); } },
            h("option", { value: "" }, "— персонаж —"), ...chs.map(c => h("option", { value: c.id, selected: c.id === l.char }, c.name || c.var))),
          h("select", { onchange: e => { l.fact = e.target.value; changed(true); } },
            h("option", { value: "" }, "только открыть профиль"), ...facts.map(x => h("option", { value: x.id, selected: x.id === l.fact }, "💡 " + x.text.slice(0, 50))))),
        h("label", { class: "chk" }, h("input", { type: "checkbox", checked: l.notify !== false, onchange: ev => { l.notify = ev.target.checked; changed(false); } }), " показать уведомление «Новое о персонаже»"),
        h("div", { class: "stat-sum" }, !ch ? "Выберите персонажа" : f ? `В профиле ${ch.name} откроется факт: «${f.text}»` : `Профиль ${ch.name} появится в списке персонажей`)];
    }
    case "chapter":
      return [h("div", { class: "row" }, inp(l, "num", { placeholder: "Глава 1", style: "max-width:120px" }), inp(l, "title", { placeholder: "Название главы" })),
        h("div", { class: "row" },
          h("label", { class: "chk fixed" }, h("input", { type: "checkbox", checked: l.card !== false, onchange: e => { l.card = e.target.checked; changed(true); } }), " показать заставку"),
          l.card !== false ? h("label", { class: "row" }, h("span", { class: "muted fixed" }, "секунд"), inp(l, "dur", { type: "number", min: "0.5", step: "0.5", placeholder: String(P.chapterLook?.dur || 2.5), style: "max-width:70px" })) : null),
        h("div", { class: "stat-sum" }, "Глава запомнится — в главном меню «Главы» с неё можно начать игру (с начала этой сцены)")];
    case "cam": return camBody(l, idx, s);
    case "filter": return filterBody(l, idx, s);
    case "video": return videoBody(l);
    case "weather": {
      const kinds = [["rain", "🌧 дождь"], ["storm", "⛈ ливень"], ["snow", "❄ снег"], ["sakura", "🌸 сакура"], ["leaves", "🍂 листья"], ["fireflies", "✨ светлячки"], ["image", "🖼 своё"], ["none", "☀ убрать"]];
      const tod = P.calendar?.enabled !== false && P.calendar?.tod?.on;
      if (tod) kinds.push(["keep", "не менять"]);
      const k = l.kind || "rain";
      return [h("div", { class: "seg wrap" }, ...kinds.map(([v, t]) => h("button", { class: k === v ? "on" : "", onclick: () => { l.kind = v; changed(true); } }, t))),
        k !== "none" && k !== "keep" ? h("div", { class: "seg" }, ...[[0.5, "слабо"], [1, "средне"], [2, "сильно"]].map(([v, t]) => h("button", { class: Number(l.power || 1) === v ? "on" : "", onclick: () => { l.power = v; changed(true); } }, t))) : null,
        k === "image" ? h("div", { class: "row" }, ...imageField(l, "image", "картинка частицы (лист, перо…)", stem => "fx " + imgWord(stem))) : null,
        tod ? h("select", { onchange: e => { l.tod = e.target.value; changed(true); } },
          ...[["keep", "🌗 оттенок времени суток — как было"], ["off", "🌗 выключить оттенок (сцена в помещении)"], ["on", "🌗 включить оттенок снова"]].map(([v, t]) => h("option", { value: v, selected: (l.tod || "keep") === v }, t))) : null,
        h("div", { class: "stat-sum" }, k === "none" ? "Погода исчезнет" : k === "keep" ? "Погода не меняется" : "Погода останется и при смене фона — до команды «Погода → убрать»")];
    }
    case "ach": {
      if (!P.achievements.length) return [h("div", { class: "muted" }, "В проекте ещё нет достижений."), h("button", { onclick: () => setView("extras") }, "Создать: Игра → Галерея и награды →")];
      const a = P.achievements.find(x => x.id === l.ach);
      return [h("select", { style: "width:100%", onchange: e => { l.ach = e.target.value; changed(true); } },
          h("option", { value: "" }, "— достижение —"), ...P.achievements.map(x => h("option", { value: x.id, selected: x.id === l.ach }, "🏆 " + (x.name || "(без названия)")))),
        h("div", { class: "stat-sum" }, a ? `Игрок получит «${a.name}» — всплывёт окошко; достижение запомнится навсегда` : "Выберите достижение")];
    }
    case "item": {
      if (!P.items.length) return [h("div", { class: "muted" }, "В проекте ещё нет предметов."), h("button", { onclick: () => setView("items") }, "Создать предмет во вкладке «Предметы»")];
      const it = P.items.find(x => x.id === l.item);
      const n = Math.max(1, Number(l.n) || 1);
      return [h("div", { class: "row" },
          h("div", { class: "seg" }, ...[["give", "+ дать"], ["take", "− забрать"]].map(([v, t]) =>
            h("button", { class: (l.op || "give") === v ? "on" : "", onclick: () => { l.op = v; changed(true); } }, t))),
          inp(l, "n", { type: "number", min: "1", class: "stat-val", placeholder: "1", after: () => changed(true) }),
          h("span", { class: "muted" }, "шт.")),
        h("select", { style: "width:100%", onchange: e => { l.item = e.target.value; changed(true); } },
          h("option", { value: "" }, "— предмет —"), ...P.items.map(x => h("option", { value: x.id, selected: x.id === l.item }, x.name))),
        h("div", { class: "stat-sum" }, it ? `${l.op === "take" ? "Забрать у игрока" : "Игрок получит"}: ${it.name}${n > 1 ? " ×" + n : ""}${l.op === "take" ? " (если столько нет — заберётся сколько есть)" : " — появится уведомление"}` : "Выберите предмет")];
    }
    case "shop":
      if (!P.shops.length) return [h("div", { class: "muted" }, "В проекте ещё нет магазинов."), h("button", { onclick: () => { itemsState.tab = "shops"; setView("items"); } }, "Создать магазин →")];
      return [h("div", { class: "row" },
          h("select", { onchange: e => { l.shop = e.target.value; changed(true); } },
            h("option", { value: "" }, "— магазин —"), ...P.shops.map(x => h("option", { value: x.id, selected: x.id === l.shop }, x.name)))),
        h("div", { class: "muted", style: "font-size:11px" }, "Откроется окно магазина; когда игрок нажмёт «Уйти», сцена продолжится.")];
    case "quest":
      if (!P.quests.length) return [h("div", { class: "muted" }, "В проекте ещё нет заданий."), h("button", { onclick: () => setView("quests") }, "Создать задание →")];
      return [h("div", { class: "row" },
          h("div", { class: "seg" }, ...[["active", "взять"], ["done", "✔ выполнить"], ["failed", "✘ провалить"]].map(([v, t]) =>
            h("button", { class: (l.state || "active") === v ? "on" : "", onclick: () => { l.state = v; changed(true); } }, t)))),
        h("select", { style: "width:100%", onchange: e => { l.quest = e.target.value; changed(true); } },
          h("option", { value: "" }, "— задание —"), ...P.quests.map(x => h("option", { value: x.id, selected: x.id === l.quest }, x.name)))];
    case "note": {
      if (!P.notes.length) return [h("div", { class: "muted" }, "В блокноте ещё нет записей."), h("button", { onclick: () => { questsState.tab = "notes"; setView("quests"); } }, "Создать запись →")];
      const nt = P.notes.find(x => x.id === l.note);
      return [h("div", { class: "row" },
          h("div", { class: "seg fixed" }, ...[["add", "✎ записать"], ["remove", "вычеркнуть"]].map(([v, t]) =>
            h("button", { class: (l.op || "add") === v ? "on" : "", onclick: () => { l.op = v; changed(true); } }, t))),
          h("select", { class: l.note && nt ? "" : "bad", onchange: e => { l.note = e.target.value; changed(true); } },
            h("option", { value: "" }, "— запись —"), ...NOTE_CATS.map(([k, t]) => {
              const xs = P.notes.filter(x => (x.cat || "clues") === k);
              return xs.length ? h("optgroup", { label: t }, ...xs.map(x => h("option", { value: x.id, selected: x.id === l.note }, x.title))) : null;
            }))),
        nt ? h("div", { class: "stat-sum" }, (l.op === "remove" ? "Запись пропадёт из блокнота: " : "Игрок увидит «В блокноте: " + nt.title + "». ") + (l.op === "remove" ? nt.title : (nt.text || "").slice(0, 120))) : null];
    }
    case "jump":
      return [h("div", { class: "row" }, sceneSelect(l, "target")),
        inp(l, "cond", { placeholder: "условие (необязательно), напр. affection >= 2", style: "font-family:var(--mono)" })];
    case "end":
      return [h("div", { class: "muted" }, "Завершает сцену (return). Если это основная ветка — игра вернётся в главное меню.")];
    case "stat": {
      if (!P.stats.length) return [
        h("div", { class: "muted" }, "В проекте ещё нет статов (деньги, энергия, симпатия…)."),
        h("button", { onclick: () => setView("sim") }, "Создать стат во вкладке «Статы и время»")];
      if (!P.stats.some(st => st.id === l.stat)) { l.stat = P.stats[0].id; scheduleSave(); }
      const st = P.stats.find(x => x.id === l.stat);
      const ownerOf = x => { const o = x.owner && P.characters.find(c => c.id === x.owner); return o && !(x.name || "").includes(o.name) ? o : null; };
      const owner = ownerOf(st);
      const op = l.op || "+";
      const summary = h("div", { class: "stat-sum" });
      const updateSum = () => {
        const v = l.value === "" || l.value == null ? "?" : l.value;
        const verb = { "+": `прибавить ${v}`, "-": `отнять ${v}`, "=": `установить ${v}` }[op];
        const lim = `пределы ${st.min === "" || st.min == null ? "−∞" : st.min}…${st.max === "" || st.max == null ? "∞" : st.max}`;
        summary.innerHTML = "";
        summary.append(h("b", { style: `color:${st.color || "inherit"}` }, st.name || st.var),
          owner ? ` (персонаж ${owner.name})` : "", `: ${verb}`, h("span", { class: "muted" }, ` · ${lim} · `), h("code", {}, `${st.var} ${op === "=" ? "=" : op + "="} ${v}`));
        const relOwner = st.owner && P.characters.find(c => c.id === st.owner);
        if (relOwner && st.notify !== false && op !== "=") summary.append(h("div", { class: "muted", style: "font-size:11px" }, `Игрок увидит уведомление «${relOwner.name}: … ${op === "-" ? "−" : "+"}${v}»${relLevelsOf(st).length ? " и новый уровень, если он сменится" : ""}.`));
      };
      updateSum();
      return [
        h("label", { class: "field-label" }, "Какой стат",
          h("select", { style: "width:100%", onchange: e => { l.stat = e.target.value; changed(true); } },
            ...P.stats.map(x => {
              const o = ownerOf(x);
              return h("option", { value: x.id, selected: x.id === l.stat }, (x.name || x.var) + (o ? ` — ${o.name}` : "") + `  (${x.var})`);
            }))),
        h("div", { class: "stat-edit" },
          h("div", { class: "seg" }, ...[["+", "+ прибавить"], ["-", "− отнять"], ["=", "= установить"]].map(([v, t]) =>
            h("button", { class: op === v ? "on" : "", onclick: () => { l.op = v; changed(true); } }, t))),
          inp(l, "value", { type: "number", class: "stat-val", placeholder: "1", title: "На сколько", after: updateSum })),
        summary];
    }
    case "time": {
      const cal = calendarOf();
      const P_ = cal.periods.length ? cal.periods : ["—"];
      const mode = l.mode || "advance";
      const plural = n => { n = Math.abs(n) % 100; const d = n % 10; return n > 10 && n < 20 ? "частей" : d === 1 ? "часть" : d >= 2 && d <= 4 ? "части" : "частей"; };
      const periodSel = () => h("select", { class: "fixed", onchange: e => { l.period = Number(e.target.value); changed(true); } },
        ...P_.map((p, i) => h("option", { value: i, selected: Number(l.period || 0) === i }, p)));
      const n = Math.max(1, Number(l.n) || 1);
      // пример: с первой части дня на n вперёд
      const ex = cal.periods.length ? (() => {
        const to = n % cal.periods.length, days = Math.floor(n / cal.periods.length);
        return `например, ${cal.periods[0]} → ${cal.periods[to]}${days ? ` через ${days} дн.` : ""}`;
      })() : "";
      const body =
        mode === "advance" ? h("div", { class: "row time-row" }, h("span", { class: "fixed" }, "вперёд на"),
          inp(l, "n", { type: "number", min: "1", class: "stat-val", placeholder: "1", after: () => changed(true) }),
          h("span", { class: "fixed" }, plural(n) + " дня"))
        : mode === "until" ? h("div", { class: "row time-row" }, h("span", { class: "fixed" }, "дождаться:"), periodSel())
        : h("div", { class: "row time-row" }, h("span", { class: "fixed" }, "наступает следующий день, время:"), periodSel());
      const sum =
        mode === "advance" ? `Время пройдёт на ${n} ${plural(n)} дня (${ex}). После «${cal.periods.at(-1) || "—"}» начинается следующий день.`
        : mode === "until" ? `Перемотать до ближайшего «${P_[l.period || 0]}». Если сейчас «${P_[l.period || 0]}» или позже — это будет уже завтра.`
        : `Перейти на следующий день, время суток — «${P_[l.period || 0]}». Удобно для «лечь спать».`;
      return [h("div", { class: "seg" },
          ...[["advance", "⏩ Сдвинуть"], ["until", "🕐 Дождаться"], ["nextday", "🌙 Новый день"]].map(([v, t]) =>
            h("button", { class: mode === v ? "on" : "", onclick: () => { l.mode = v; changed(true); } }, t))),
        body,
        h("div", { class: "stat-sum" }, sum),
        h("div", { class: "muted", style: "font-size:11px" }, "Части дня в проекте: " + (cal.periods.join(" → ") || "не заданы") + " (настраиваются во вкладке «Статы и время»)")];
    }
    case "map":
      return [h("div", { class: "row" },
        h("select", { onchange: e => { l.map = e.target.value; changed(false); } },
          h("option", { value: "" }, P.maps.length ? "— карта —" : "нет карт (вкладка «Карты»)"),
          ...P.maps.map(m => h("option", { value: m.id, selected: m.id === l.map }, m.name))),
        h("button", { class: "fixed", disabled: !l.map, onclick: () => { mapsState.sel = l.map; setView("maps"); } }, "Открыть"))];
    case "hud":
      return [h("div", { class: "row" },
        h("select", { onchange: e => { l.visible = e.target.value === "true"; changed(false); } },
          h("option", { value: "true", selected: l.visible !== false }, "Показать"),
          h("option", { value: "false", selected: l.visible === false }, "Скрыть")),
        h("select", { title: "Все панели экрана игры или одна", onchange: e => { l.panel = e.target.value; changed(false); } },
          h("option", { value: "" }, "все панели"),
          ...(Array.isArray(P.ui.panels) ? P.ui.panels : VNGen.legacyPanels(P)).map(p => h("option", { value: p.id, selected: l.panel === p.id }, "панель «" + p.name + "»"))))];
    case "choice":
      l.options = l.options || [];
      return [
        inp(l, "prompt", { placeholder: "вопрос над вариантами (необязательно)" }),
        ...l.options.map((o, oi) => h("div", { class: "opt" },
          h("div", { class: "row" }, inp(o, "text", { placeholder: `Вариант ${oi + 1}`, class: "spell" }),
            h("button", { class: "mini fixed danger", title: "Удалить вариант", onclick: () => { l.options.splice(oi, 1); changed(true); } }, "✕")),
          h("div", { class: "row" }, o.roll ? h("span", { class: "fixed muted" }, "✔ Успех →") : null, sceneSelect(o, "target")),
          h("div", { class: "row" },
            inp(o, "cond", { placeholder: "показывать если…", style: "font-family:var(--mono)" }),
            inp(o, "code", { placeholder: "при выборе: $ …", style: "font-family:var(--mono)" })),
          ...rollOption(o))),
        h("button", { onclick: () => { l.options.push({ text: "", target: "", cond: "", code: "" }); changed(true); } }, "+ вариант"),
        h("div", { class: "row" },
          h("span", { class: "fixed muted" }, "⏱ На время"),
          inp(l, "timer", { type: "number", min: "0", step: "0.5", class: "stat-val fixed", placeholder: "нет", title: "Секунд на выбор; пусто или 0 — без таймера", after: () => {} }, true),
          h("span", { class: "fixed muted" }, "сек.")),
        Number(l.timer) > 0 ? h("div", { class: "row" }, h("select", { title: "Что будет, если игрок не успел", onchange: e => { l.timeout = e.target.value; changed(true); } },
            h("option", { value: "" }, "не успел — промолчать"),
            ...l.options.map((o, oi) => h("option", { value: String(oi), selected: String(l.timeout) === String(oi) }, "не успел — как «" + (o.text || "Вариант " + (oi + 1)) + "»")))) : null,
        Number(l.timer) > 0 && (l.timeout === "" || l.timeout == null) ? h("div", { class: "row" }, h("span", { class: "fixed muted" }, "Промолчал →"), sceneSelect(l, "timeoutTo", "— продолжить сцену —")) : null,
        Number(l.timer) > 0 ? h("div", { class: "muted", style: "font-size:11px" }, "Над вариантами бежит полоса времени (вид — «Интерфейс» → «Диалог и выбор»). Если игрок не выбрал вовремя — сработает выбранное выше.") : null,
      ];
  }
  return [];
}

function focusLine(idx) {
  requestAnimationFrame(() => {
    const el = $(`#inspector .line[data-idx="${idx}"]`);
    (el?.querySelector("textarea") || el?.querySelector("input:not([type=color]), select"))?.focus();
    el?.scrollIntoView({ block: "nearest" });
  });
}
function newLine(type) {
  // мини-игры в меню идут отдельными пунктами: «game:code» → команда game с kind = code
  if (type.startsWith("game:")) return { ...newLine("game"), kind: type.slice(5) };
  const base = { say: { char: lastChar(), expr: "", text: "" }, bg: { image: "", transition: "dissolve" },
    show: { image: "", at: "", transition: "" }, hide: { image: "", transition: "" }, music: { action: "play", file: "", fade: "" },
    sound: { file: "" }, choice: { prompt: "", options: [{ text: "", target: "", cond: "", code: "" }, { text: "", target: "", cond: "", code: "" }] },
    jump: { target: "", cond: "" },
    if: { conds: [{ what: P.stats[0] ? "s:" + P.stats[0].id : "day", op: ">", val: "" }], join: "and", then: "", else: "" }, set: { code: "" }, pause: { seconds: "" }, raw: { code: "" }, end: {},
    stat: { stat: P.stats[0]?.id || "", op: "+", value: "1" }, time: { mode: "advance", n: "1", period: 0 },
    map: { map: P.maps[0]?.id || "" }, hud: { visible: true },
    roll: { ...rollNew(), win: "", lose: "", okSay: "", noSay: "", bg: "" }, gift: { char: (P.characters.find(c => c.gifts) || P.characters.find(c => P.stats.some(s => s.owner === c.id)) || P.characters[0])?.id || "", title: "", to: {} },
    item: { item: P.items[0]?.id || "", op: "give", n: "1" }, shop: { shop: P.shops[0]?.id || "" },
    quest: { quest: P.quests[0]?.id || "", state: "active" },
    note: { note: "", op: "add" },
    fx: { kind: "shake", dir: "v", dur: "", color: "" },
    input: { var: "player_name", prompt: "Как вас зовут?", def: "Алекс", max: "16" },
    ambient: { action: "play", file: "", fade: "1" }, credits: {},
    battle: { kind: "turn", foes: [], flee: true, diff: 1, bg: "", music: "", win: "", lose: "", fleeTo: "" }, skill: { op: "learn", skill: "" }, ach: { ach: P.achievements[0]?.id || "" }, outfit: { char: (P.characters.find(c => (c.outfits || []).length) || P.characters[0])?.id || "", outfit: "", trans: "dissolve" },
    codex: { entry: P.codex?.entries?.[0]?.id || "", notify: true }, profile: { char: P.characters.find(c => c.profile?.on)?.id || "", fact: "", notify: true },
    chapter: { id: uid("ch"), num: "Глава " + (P.scenes.reduce((n, s) => n + s.lines.filter(l => l.type === "chapter").length, 0) + 1), title: "", card: true, dur: "" },
    cam: { kind: "move", zoom: 1.5, x: 0.5, y: 0.4, dur: "1.5", ease: "ease", wait: false }, filter: { kind: "sepia", power: 100, scope: "all", dur: "" }, video: { kind: "cut", file: "", skip: true },
    weather: { kind: "rain", power: 1, image: "", tod: "keep" }, phone: { contact: P.phone?.contacts?.[0]?.id || "", mode: "open", msgs: [{ from: "them", text: "", image: "" }], replies: [] },
    game: { kind: "code", title: "", right: [], wrong: "", cards: [], links: [], mistakes: "", code: "1234", tries: "", hint: "", bg: "", objs: [], showList: true, image: "", cols: "3", rows: "3", mode: "torn",
      limit: "", win: "", lose: "", winStat: "", winVal: "", winItem: "", cancel: true } }[type];
  return { type, ...structuredClone(base) };
}
// панель над текстом реплики: обернуть выделенное в тег Ren'Py
function textFxBar(ta, set) {
  const wrap = (a, b = "") => {
    const s0 = ta.selectionStart, s1 = ta.selectionEnd, v = ta.value;
    if (b && s0 === s1) { toast("Сначала выделите слова в тексте реплики", true); return; }
    ta.value = v.slice(0, s0) + a + v.slice(s0, s1) + b + v.slice(s1);
    set(ta.value); autoGrow(ta); ta.focus(); ta.setSelectionRange(s0 + a.length, s1 + a.length);
  };
  const clear = () => {
    const s0 = ta.selectionStart, s1 = ta.selectionEnd, v = ta.value;
    const strip = t => t.replace(/\{\/?(b|i|u|s|color|size|wave|shake|cps|w|p|a)(=[^}]*)?\}/g, "");
    ta.value = s0 === s1 ? strip(v) : v.slice(0, s0) + strip(v.slice(s0, s1)) + v.slice(s1);
    set(ta.value); autoGrow(ta);
  };
  const col = h("input", { type: "color", value: "#ff6b6b", title: "Цвет выделенных слов", onchange: e => wrap(`{color=${e.target.value}}`, "{/color}") });
  const B = (t, title, fn, style = "") => h("button", { class: "mini", title, style, onmousedown: e => e.preventDefault(), onclick: fn }, t);
  return h("div", { class: "fmt-bar" },
    B("Ж", "Жирный", () => wrap("{b}", "{/b}"), "font-weight:700"),
    B("К", "Курсив", () => wrap("{i}", "{/i}"), "font-style:italic"),
    B("Ч", "Подчёркнутый", () => wrap("{u}", "{/u}"), "text-decoration:underline"),
    col,
    B("A+", "Крупнее", () => wrap("{size=+10}", "{/size}")),
    B("a−", "Мельче", () => wrap("{size=-8}", "{/size}")),
    B("〰", "Волна — буквы покачиваются", () => wrap("{wave}", "{/wave}")),
    B("⚡", "Дрожь — буквы трясутся (страх, злость)", () => wrap("{shake}", "{/shake}")),
    B("🐢", "Медленная печать выделенного", () => wrap("{cps=12}", "{/cps}")),
    B("⏸", "Пауза в этом месте реплики (0,6 с)", () => wrap("{w=0.6}")),
    B("✕", "Убрать оформление (в выделенном или во всей реплике)", clear));
}
// перетаскивание команд сцены мышкой за заголовок карточки
function setupLineDrag(linesEl, s) {
  linesEl.addEventListener("mousedown", e => {
    // тянуть можно за заголовок или любое пустое место карточки, но не за поля ввода и кнопки
    const card = e.target.closest(".line");
    if (!card || card.parentElement !== linesEl || e.button !== 0) return;
    if (e.target.closest("input, textarea, select, button, label, a, .seg, .stat-sum, code, [contenteditable]")) return;
    const from = Number(card.dataset.idx);
    const scroller = $("#inspector");
    const startY = e.clientY;
    let dragging = false, to = from, ind = null, lastY = e.clientY, raf = 0;
    e.preventDefault();
    const cards = () => [...linesEl.querySelectorAll(":scope > .line")];
    const place = y => {
      const list = cards();
      to = list.length;
      for (let i = 0; i < list.length; i++) {
        const r = list[i].getBoundingClientRect();
        if (y < r.top + r.height / 2) { to = i; break; }
      }
      // индикатор — полоска между карточками
      const lr = linesEl.getBoundingClientRect();
      const ref = list[to] ? list[to].getBoundingClientRect().top - 4 : list.at(-1).getBoundingClientRect().bottom + 2;
      ind.style.top = (ref - lr.top) + "px";
      ind.style.display = to === from || to === from + 1 ? "none" : "block";
    };
    // автопрокрутка, когда курсор у края панели
    const tick = () => {
      const r = scroller.getBoundingClientRect();
      const d = lastY < r.top + 50 ? -12 : lastY > r.bottom - 50 ? 12 : 0;
      if (d) { scroller.scrollTop += d; place(lastY); }
      raf = requestAnimationFrame(tick);
    };
    const move = ev => {
      lastY = ev.clientY;
      if (!dragging) {
        if (Math.abs(ev.clientY - startY) < 5) return;
        dragging = true;
        card.classList.add("dragging");
        document.body.classList.add("line-drag");
        ind = h("div", { class: "drop-ind" });
        linesEl.style.position = "relative";
        linesEl.append(ind);
        raf = requestAnimationFrame(tick);
      }
      place(ev.clientY);
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      cancelAnimationFrame(raf);
      if (!dragging) return;
      card.classList.remove("dragging");
      document.body.classList.remove("line-drag");
      ind.remove();
      const target = to > from ? to - 1 : to;
      if (target !== from) { s.lines.splice(target, 0, s.lines.splice(from, 1)[0]); changed(true); }
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  });
}

// ---- меню добавления команд: частые — на виду, остальные — в «ещё» по разделам ----
const CMD_MAIN = ["say", "bg", "show", "choice"];
const CMD_GROUPS = [
  { name: "Сцена и персонажи", items: ["hide", "outfit", "profile", "pause", "input", "credits"] },
  { name: "Режиссура", items: ["cam", "filter", "video", "weather", "fx"] },
  { name: "Главы", module: "chapters", items: ["chapter"] },
  { name: "Звук", items: ["music", "ambient", "sound"] },
  { name: "Логика и переходы", items: ["if", "roll", "jump", "set", "end"] },
  { name: "Мини-игры", items: ["game"] },
  { name: "Симулятор", module: "sim", items: ["stat", "time", "hud"] },
  { name: "Карты", module: "maps", items: ["map"] },
  { name: "Предметы и магазин", module: "items", items: ["item", "gift", "shop"] },
  { name: "Задания и блокнот", module: "quests", items: ["quest", "note"] },
  { name: "Бои", module: "battle", items: ["battle", "skill"] },
  { name: "Достижения", module: "extras", items: ["ach"] },
  { name: "Энциклопедия", module: "codex", items: ["codex"] },
  { name: "Телефон", module: "phone", items: ["phone"] },
  { name: "Для опытных", items: ["raw"] },
];
const CMD_HINT = {
  say: "реплика персонажа или текст рассказчика", bg: "сменить фон (картинка или цвет)", show: "показать персонажа",
  hide: "убрать персонажа", pause: "пауза или ожидание клика", music: "включить или выключить музыку", sound: "проиграть звук",
  choice: "варианты ответа игрока", if: "если … то одна сцена, иначе другая", jump: "перейти в другую сцену",
  set: "изменить переменную", end: "закончить ветку (выход в меню)", stat: "прибавить или отнять стат",
  time: "сдвинуть время / следующий день", hud: "показать или скрыть панели экрана игры (все или одну)", map: "отправить игрока на карту",
  credits: "бегущие титры (настраиваются в «Интерфейсе»)", fx: "тряска, вспышка, затемнение", cam: "приблизить лицо, провести по фону, покачать", filter: "воспоминание, чёрно-белый, размытый фон", video: "ролик на весь экран или живой фон", input: "игрок вводит своё имя", ambient: "дождь, улица, кафе — поверх музыки",
  roll: "бросок кубика d20, 2d6 или проценты: успех или провал, как в D&D", gift: "подарить персонажу предмет из сумки",
  game: "рецепт и зелье, рисование знака, взлом, замок, поиск предметов, обыск, фонарик, касания, кликер, радио, пазл, улики, нажатия, шифр — вид выбирается внутри",
  battle: "бой с врагами: пошаговый или на реакцию", phone: "переписка в телефоне: сообщения и ответы игрока", outfit: "переодеть персонажа: дальше все его эмоции — в этом наряде", chapter: "заставка «Глава 2. Название»; глава появится в меню «Главы»", weather: "дождь, снег, сакура, листья, светлячки поверх сцены", codex: "открыть запись энциклопедии", profile: "открыть профиль персонажа или новый факт о нём", ach: "выдать игроку достижение", skill: "герой выучивает (или забывает) способность",
  "game:present": "допрос: предъявить предмет из сумки", "game:board": "соединить нитками связанные факты",
  "game:code": "набрать код на замке или сейфе", "game:find": "найти предметы на картинке", "game:puzzle": "собрать картинку или порванное письмо",
  raw: "свой код Ren'Py", item: "дать или забрать предмет", shop: "открыть магазин", quest: "взять / выполнить задание", note: "записать факт в блокнот героя",
};
function addBar(s) {
  // в сцене «команды здесь» (событие карты) новые команды встают перед возвратом на карту
  const add = t => {
    closeCmdMenu();
    const tail = s.lines[s.lines.length - 1];
    const at = s.mapEvent && tail && (tail.type === "map" || tail.type === "jump") && !tail.cond ? s.lines.length - 1 : s.lines.length;
    s.lines.splice(at, 0, newLine(t)); changed(true); focusLine(at);
  };
  const more = h("button", { class: "more", onclick: e => {
    e.stopPropagation();
    if ($("#cmdMenu")) return closeCmdMenu();
    // поиск ищет и по названию, и по пояснению: «дождь» находит «Погоду»
    const find = h("input", { class: "cmd-find", placeholder: "🔍 найти команду: дождь, замок, музыка…", oninput: () => {
      const q = find.value.trim().toLowerCase();
      menu.querySelectorAll(".cmd-group").forEach(g => {
        let any = false;
        g.querySelectorAll("button").forEach(b => { const ok = q ? b.textContent.toLowerCase().includes(q) : !g.dataset.main; b.hidden = !ok; any = any || ok; });
        g.hidden = !any;
      });
      none.hidden = !!menu.querySelector(".cmd-group:not([hidden])");
      menu.scrollTop = 0;
    }, onkeydown: ev => {
      if (ev.key === "Enter") { ev.preventDefault(); menu.querySelector(".cmd-group:not([hidden]) button:not([hidden])")?.click(); }
    } });
    const none = h("div", { class: "muted", hidden: true, style: "padding:8px" }, "Такой команды нет. Может быть, её модуль выключен во вкладке «Игра».");
    const menu = h("div", { id: "cmdMenu", class: "cmd-menu", onmousedown: ev => ev.stopPropagation() }, find,
      ...[{ name: "Основное", main: true, items: CMD_MAIN }, ...CMD_GROUPS].filter(g => !g.module || moduleOn(g.module)).map(g => h("div", { class: "cmd-group", "data-main": g.main ? "1" : null, hidden: !!g.main },
        h("div", { class: "cmd-gname" }, g.name),
        ...g.items.map(t => h("button", { onclick: () => add(t) }, h("b", {}, TYPES[t]), h("span", {}, CMD_HINT[t]))))), none);
    document.body.append(menu);
    menu.style.height = Math.min(menu.offsetHeight, innerHeight - 16) + "px"; // при поиске окно не прыгает
    const r = more.getBoundingClientRect();
    const mh = menu.offsetHeight, mw = menu.offsetWidth;
    menu.style.left = Math.max(8, Math.min(innerWidth - mw - 8, r.right - mw)) + "px";
    const top = r.top - mh - 6 > 8 ? r.top - mh - 6 : r.bottom + 6;
    menu.style.top = Math.max(8, Math.min(innerHeight - mh - 8, top)) + "px";
    find.focus();
  } }, "+ ещё ▾");
  return h("div", { class: "addbar" },
    ...CMD_MAIN.map(t => h("button", { title: CMD_HINT[t], onclick: () => add(t) }, "+ " + TYPES[t])), more);
}
function closeCmdMenu() { $("#cmdMenu")?.remove(); }
window.addEventListener("mousedown", closeCmdMenu);
window.addEventListener("keydown", e => { if (e.key === "Escape") closeCmdMenu(); });

// ---- модули проекта: лишнее не показывается, пока не включено ----
const MODULES = [
  { id: "maps", name: "Карты и локации", desc: "Карта города, по которой ходит игрок; локации, события в локациях." },
  { id: "sim", name: "Статы, время и HUD", desc: "Симпатия, деньги, энергия; дни и части дня; плашка с датой и статами." },
  { id: "items", name: "Предметы и магазины", desc: "Сумка игрока, подарки и ключи, магазины с ценами. Условия «есть ли предмет»." },
  { id: "quests", name: "Задания и блокнот", desc: "Задания (взято / выполнено / провалено) и блокнот героя с записями; кнопки «Задания» и «Блокнот» в игре." },
  { id: "battle", name: "Бои и способности", desc: "Враги, способности героя, бои пошаговые или на реакцию; зелья из сумки и награда за победу." },
  { id: "codex", name: "Энциклопедия", desc: "Словарь мира: места, термины, события. Слова в репликах становятся ссылками; записи открываются по ходу игры." },
  { id: "chapters", name: "Главы", desc: "Команда «Глава» с заставкой «Глава 2. Название»; в главном меню — начать с любой открытой главы." },
  { id: "flow", name: "Схема прохождения", desc: "Дерево сцен для игрока: пройденное подписано, следующие шаги — «???»; пересмотр сцен из меню." },
  { id: "extras", name: "Галерея, музыка и достижения", desc: "Открываемые картинки (CG), музыкальная комната и достижения — экраны в главном меню." },
  { id: "phone", name: "Телефон и сообщения", desc: "Переписка с персонажами: сообщения с «печатает…», фото, ответы игрока с развилками; телефон на экране игры." },
];
const moduleOn = id => !!(P.modules && P.modules[id]);

function lastChar() {
  const s = scene(sel);
  const l = [...(s?.lines || [])].reverse().find(l => l.type === "say");
  return l ? l.char : (P.characters[0]?.id || "");
}

function renderInspector() {
  const box = $("#inspector");
  box.innerHTML = "";
  const s = scene(sel);
  const m = !s && mapOf(sel);
  if (m) {
    box.append(h("div", { class: "insp-head" },
      h("span", { class: "field-label" }, "Карта"),
      h("div", { style: "font-size:16px;font-weight:600" }, "🗺 " + m.name),
      h("div", { class: "muted" }, `${(m.locations || []).length} локаций · игрок попадает сюда командой «Карта» в сцене`),
      h("div", { class: "row" },
        h("button", { class: "primary", onclick: () => { mapsState.sel = m.id; setView("maps"); } }, "Открыть в конструкторе карт"),
        h("div", { class: "spacer" }),
        h("button", { class: "danger", onclick: () => deleteMap(m.id) }, "Удалить"))),
      h("div", { class: "lines" }, ...(m.locations || []).map(loc => h("div", { class: "line", "data-type": "map" },
        h("div", { class: "lh" }, h("span", { class: "t" }, loc.name)),
        h("div", {}, "→ " + (scene(loc.target)?.title || "нет сцены") + (num0(loc.time) ? ` · время +${loc.time}` : "")),
        (loc.events || []).length ? h("div", { class: "muted" }, "⚡ событий: " + loc.events.length) : null))));
    return;
  }
  if (!s) {
    box.append(h("div", { class: "empty" }, "Выберите сцену на графе", h("br"), "или дважды щёлкните по пустому месту, чтобы создать новую.", h("br"), h("br"), "Delete — удалить выбранную сцену."));
    return;
  }
  box.append(h("div", { class: "insp-head" },
    h("span", { class: "field-label" }, "Сцена"),
    inp(s, "title", { class: "scene-title", placeholder: "Название сцены" }),
    h("div", { class: "row" },
      h("code", {}, "label"),
      inp(s, "label", { placeholder: "имя_метки", style: "font-family:var(--mono)", title: "Метка в Ren'Py: латиница, цифры, _" })),
    h("div", { class: "row scene-acts" },
      h("button", { onclick: () => openScenePreview(s.id), title: "Посмотреть сцену прямо здесь, без запуска Ren'Py" }, "👁 Превью"),
      h("button", { onclick: () => runGame(s.id), title: "Запустить игру с этой сцены" }, "▶ Отсюда"),
      h("div", { class: "spacer" }),
      h("button", { class: "danger", onclick: () => deleteScene(s.id) }, "Удалить")),
    sceneProps(s)));

  const lines = h("div", { class: "lines" });
  s.lines.forEach((l, idx) => {
    lines.append(h("div", { class: "line", "data-type": l.type, "data-idx": idx },
      h("div", { class: "lh", title: "Потяните за заголовок, чтобы переставить команду" },
        h("span", { class: "grip" }, "⠿"),
        h("span", { class: "t" }, l.type === "game" ? "Мини-игра · " + gameTitle(l) : TYPES[l.type] || l.type),
        h("button", { title: "Вверх", disabled: idx === 0, onclick: () => { s.lines.splice(idx - 1, 0, s.lines.splice(idx, 1)[0]); changed(true); } }, "↑"),
        h("button", { title: "Вниз", disabled: idx === s.lines.length - 1, onclick: () => { s.lines.splice(idx + 1, 0, s.lines.splice(idx, 1)[0]); changed(true); } }, "↓"),
        h("button", { title: "Дублировать", onclick: () => { s.lines.splice(idx + 1, 0, structuredClone(l)); changed(true); } }, "⧉"),
        h("button", { title: "Удалить", onclick: () => { s.lines.splice(idx, 1); changed(true); } }, "✕")),
      ...lineBody(l, idx, s)));
  });
  if (!s.lines.length) lines.append(h("div", { class: "muted", style: "padding:8px 2px" }, "Сцена пуста. Добавьте команды кнопками ниже."));
  setupLineDrag(lines, s);
  box.append(lines);
  box.append(addBar(s));
}

// свойства сцены свёрнуты: нужны редко, а место у списка команд занимали всегда
let scenePropsOpen = false;
function sceneProps(s) {
  const on = [P.startScene === s.id && "★ начало игры", s.ending?.on && "🏁 концовка", s.replay?.on && "🎬 в повторе", P.flow?.on && s.flowHide && "🧭 нет в схеме"].filter(Boolean);
  return h("details", { class: "scene-props", open: scenePropsOpen, ontoggle: e => { scenePropsOpen = e.target.open; } },
    h("summary", {}, "Свойства сцены", on.length ? h("span", { class: "muted" }, " · " + on.join(" · ")) : null),
    P.startScene === s.id
      ? h("div", { class: "muted" }, "★ Игра начинается с этой сцены")
      : h("button", { onclick: () => { P.startScene = s.id; changed(true); } }, "★ Начинать игру с этой сцены"),
    endingBlock(s), replayBlock(s), flowBlock(s));
}
// отметка «эта сцена — концовка» (для экрана «Концовки» в главном меню)
const ENDING_KINDS = [["good", "😊 хорошая"], ["neutral", "😐 нейтральная"], ["bad", "💀 плохая"], ["secret", "🔮 секретная"]];
function endingBlock(s) {
  const e = s.ending || {};
  const toggle = h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!e.on, onchange: ev => {
    s.ending = { kind: "good", name: s.title || "", desc: "", hint: "", notify: true, ...(s.ending || {}), on: ev.target.checked };
    changed(true);
  } }), h("span", {}, "🏁 Это концовка", h("small", {}, "попадёт в список «Концовки» в главном меню")));
  if (!e.on) return toggle;
  return h("div", { class: "ending-box on" }, toggle,
    inp(e, "name", { placeholder: "Название концовки, напр. «Свидание в парке»"}),
    h("div", { class: "seg wrap" }, ...ENDING_KINDS.map(([v, t]) => h("button", { class: (e.kind || "good") === v ? "on" : "", onclick: () => { e.kind = v; changed(true); } }, t))),
    inp(e, "desc", { placeholder: "Описание — видно, когда концовка открыта" }),
    inp(e, "hint", { placeholder: "Подсказка, пока не открыта (необязательно)" }),
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: e.notify !== false, onchange: ev => { e.notify = ev.target.checked; changed(false); } }), "Уведомление «Открыта концовка» в игре"));
}

// отметка «эта сцена есть в повторе сцен»
function flowBlock(s) {
  if (!P.flow?.on) return null;
  return h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !s.flowHide, onchange: ev => { s.flowHide = !ev.target.checked; changed(false); } }),
    h("span", {}, "🧭 Показывать в схеме прохождения", h("small", {}, "уберите галочку у служебных сцен")));
}
function replayBlock(s) {
  const r = s.replay || {};
  const toggle = h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!r.on, onchange: ev => {
    s.replay = { name: s.title || "", image: "", ...(s.replay || {}), on: ev.target.checked };
    changed(true);
  } }), h("span", {}, "🎬 В повторе сцен", h("small", {}, "после первого просмотра сцену можно пересмотреть из главного меню")));
  if (!r.on) return toggle;
  return h("div", { class: "ending-box on" }, toggle,
    inp(r, "name", { placeholder: "Название в списке, напр. «Первая встреча»" }),
    h("div", { class: "row" }, ...imageField(r, "image", "картинка-превью (пусто — первый фон сцены)")),
    h("div", { class: "muted", style: "font-size:11px" }, "Повтор идёт до конца этой сцены: переход в другую сцену возвращает в меню."));
}

function deleteScene(id) {
  const s = scene(id);
  if (s.lines.length && !confirm(`Удалить сцену «${s.title}»? Переходы в неё станут пустыми.`)) return;
  P.scenes = P.scenes.filter(x => x.id !== id);
  for (const x of P.scenes) for (const l of x.lines) {
    if (l.type === "jump" && l.target === id) l.target = "";
    if (l.type === "if") { if (l.then === id) l.then = ""; if (l.else === id) l.else = ""; }
    if (l.type === "game") { if (l.win === id) l.win = ""; if (l.lose === id) l.lose = ""; if (l.needTo === id) l.needTo = ""; if (l.skipTo === id) l.skipTo = ""; for (const o of l.objs || []) if (o.goto === id) o.goto = ""; }
    if (l.type === "choice" && l.timeoutTo === id) l.timeoutTo = "";
    if (l.type === "roll") for (const k of ["win", "lose", "critWin", "critLose"]) if (l[k] === id) l[k] = "";
    if (l.type === "gift") for (const k in l.to || {}) if (l.to[k] === id) l.to[k] = "";
    if (l.type === "phone") for (const r of l.replies || []) if (r.target === id) r.target = "";
    if (l.type === "battle") { if (l.win === id) l.win = ""; if (l.lose === id) l.lose = ""; if (l.fleeTo === id) l.fleeTo = ""; }
  }
  for (const c of P.characters) for (const e of c.schedule || []) if (e.target === id) e.target = "";
  for (const s of P.scenes) for (const l of s.lines) {
    if (l.type === "choice") for (const o of l.options) { if (o.target === id) o.target = ""; if (o.failTo === id) o.failTo = ""; }
  }
  for (const m of P.maps) {
    for (const ev of m.events || []) if (ev.target === id) ev.target = "";
    for (const loc of m.locations || []) {
      if (loc.target === id) loc.target = "";
      for (const ev of loc.events || []) if (ev.target === id) ev.target = "";
    }
  }
  toast(`Сцена «${s.title}» удалена`);
  if (P.startScene === id) P.startScene = P.scenes[0]?.id || "";
  sel = null;
  changed(true);
}
function deleteMap(id) {
  const m = mapOf(id);
  if (!confirm(`Удалить карту «${m.name}» со всеми локациями и событиями?`)) return;
  P.maps = P.maps.filter(x => x.id !== id);
  // служебные сцены «команды здесь» этой карты уходят вместе с ней
  P.scenes = P.scenes.filter(x => x.mapEvent !== id);
  if (P.startScene && !scene(P.startScene)) P.startScene = P.scenes[0]?.id || "";
  for (const x of P.scenes) for (const l of x.lines) if (l.type === "map" && l.map === id) l.map = "";
  if (sel === id) sel = null;
  changed(true);
}
const num0 = v => Number(v) || 0;
// ================= команда «Условие» =================
const IF_OP_NAMES = { ">": "больше", ">=": "не меньше", "<": "меньше", "<=": "не больше", "==": "равно", "!=": "не равно" };
// уровни отношений стата в порядке возрастания порога (как в игре)
const relLevelsOf = st => st ? (st.levels || []).filter(x => String(x.name || "").trim()).slice().sort((a, b) => (Number(a.from) || 0) - (Number(b.from) || 0)) : [];
function ifSubject(w) {
  w = String(w || "");
  if (w.startsWith("s:")) { const st = P.stats.find(x => x.id === w.slice(2)); return st ? (st.name || st.var) : "⚠ удалённый стат"; }
  if (w.startsWith("v:")) return w.slice(2);
  if (w.startsWith("i:")) { const it = P.items.find(x => x.id === w.slice(2)); return it ? "предмет «" + it.name + "»" : "⚠ удалённый предмет"; }
  if (w.startsWith("q:")) { const q = P.quests.find(x => x.id === w.slice(2)); return q ? "задание «" + q.name + "»" : "⚠ удалённое задание"; }
  if (w.startsWith("n:")) { const x = P.notes.find(y => y.id === w.slice(2)); return x ? "запись «" + x.title + "»" : "⚠ удалённая запись"; }
  if (w.startsWith("r:")) { const st = P.stats.find(x => x.id === w.slice(2)); const o = st && P.characters.find(x => x.id === st.owner); return st ? `${o ? o.name : st.name} — уровень` : "⚠ удалённый стат"; }
  return { day: "день", period: "часть дня", weekday: "день недели", code: "код", chance: "шанс" }[w] || "?";
}
function ifValText(c) {
  const cal = calendarOf();
  if (c.what === "period") return cal.periods[c.val] ?? c.val;
  if (c.what === "weekday") return cal.weekdays[c.val] ?? c.val;
  if (String(c.what).startsWith("q:")) return VNGen.QUEST_STATES[c.val] || "взято";
  if (String(c.what).startsWith("n:")) return c.val === "no" ? "не записано" : "записано";
  if (String(c.what).startsWith("r:")) { const st = P.stats.find(x => x.id === String(c.what).slice(2)); const lv = relLevelsOf(st); return lv[Number(c.val) || 0]?.name || "?"; }
  return c.val === "" || c.val == null ? "?" : c.val;
}
// короткая подпись для стрелки в графе
function ifText(l) {
  const parts = (l.conds || []).map(c => c.what === "code" ? String(c.val || "?")
    : c.what === "chance" ? `шанс ${c.val || 50}%`
    : `${ifSubject(c.what)} ${c.op} ${ifValText(c)}`);
  return parts.join(l.join === "or" ? " или " : " и ") || "?";
}
// условия внутри команды: у «Условия» — свои, у мини-игр — «условие взлома» и места касаний
const condsOf = l => l.type === "if" ? l.conds || [] : l.type === "game" ? [l, ...(l.objs || [])].flatMap(x => x.need?.conds || []) : rollsOf(l).flatMap(r => (r.mods || []).flatMap(m => m.need?.conds || []));
// все проверки навыка в команде: сама команда или варианты выбора
const rollsOf = l => l.type === "roll" ? [l] : l.type === "choice" ? (l.options || []).map(o => o.roll).filter(Boolean) : [];
function ifEditor(l, opts = {}) {
  l.conds ||= [];
  const branches = opts.branches !== false;
  const cal = calendarOf();
  const summary = h("div", { class: "stat-sum" });
  const updateSum = () => {
    const { code } = VNGen.ifCond(l, P);
    const t = id => scene(id)?.title || null;
    summary.innerHTML = "";
    summary.append(
      h("div", {}, h("b", {}, branches ? "Если " : "Когда "), ifText(l).replace(/>=/g, "≥").replace(/<=/g, "≤").replace(/!=/g, "≠").replace(/==/g, "="),
        ...(branches ? [" → ", h("b", {}, t(l.then) || "продолжить сцену"), ", иначе → ", h("b", {}, t(l.else) || "продолжить сцену")] : [opts.note || " — достижение выдаётся само"])),
      h("code", {}, "if " + (code || "…")));
  };
  const rows = l.conds.map((c, ci) => {
    const valField =
      c.what === "period" ? h("select", { class: "if-val", onchange: e => { c.val = e.target.value; changed(false); updateSum(); } },
        ...cal.periods.map((p, i) => h("option", { value: i, selected: String(c.val) === String(i) }, p)))
      : c.what === "weekday" ? h("select", { class: "if-val", onchange: e => { c.val = e.target.value; changed(false); updateSum(); } },
        ...cal.weekdays.map((p, i) => h("option", { value: i, selected: String(c.val) === String(i) }, p)))
      : c.what === "code" ? inp(c, "val", { placeholder: "напр. money >= 50 and not met_boss", style: "font-family:var(--mono)", after: updateSum, "data-cond": "1" })
      : c.what === "chance" ? h("span", { class: "row fixed" }, inp(c, "val", { type: "number", min: "1", max: "100", class: "if-val stat-val", placeholder: "50", after: updateSum }), h("span", { class: "muted" }, "% — случайно"))
      : String(c.what).startsWith("q:") ? h("select", { class: "if-val", onchange: e => { c.val = e.target.value; changed(false); updateSum(); } },
        ...Object.entries(VNGen.QUEST_STATES).map(([k, t]) => h("option", { value: k, selected: (c.val || "active") === k }, t)))
      : String(c.what).startsWith("n:") ? h("select", { class: "if-val", onchange: e => { c.val = e.target.value; changed(false); updateSum(); } },
        h("option", { value: "yes", selected: c.val !== "no" }, "записано"), h("option", { value: "no", selected: c.val === "no" }, "не записано"))
      : String(c.what).startsWith("r:") ? h("select", { class: "if-val", onchange: e => { c.val = e.target.value; changed(false); updateSum(); } },
        ...relLevelsOf(P.stats.find(x => x.id === String(c.what).slice(2))).map((x, k) => h("option", { value: k, selected: String(Number(c.val) || 0) === String(k) }, `${x.name} (от ${x.from})`)))
      : inp(c, "val", { class: "if-val stat-val", placeholder: "10", after: updateSum });
    if ((c.what === "period" || c.what === "weekday") && (c.val === "" || c.val == null)) c.val = "0";
    return h("div", { class: "if-cond" }, h("div", { class: "if-row" },
      ci > 0 ? h("span", { class: "if-join" }, l.join === "or" ? "или" : "и") : h("span", { class: "if-join" }, "если"),
      h("select", { class: "if-what", onchange: e => {
        c.what = e.target.value;
        if (c.what === "period" || c.what === "weekday") { c.val = "0"; c.op = "=="; }
        if (c.what.startsWith("q:")) { c.val = "active"; c.op = "=="; }
        if (c.what.startsWith("n:")) { c.val = "yes"; c.op = "=="; }
        if (c.what.startsWith("i:")) { c.val = "1"; c.op = ">="; }
        if (c.what.startsWith("r:")) { c.val = "1"; c.op = ">="; }
        if (c.what === "chance") c.val = "50";
        changed(true);
      } },
        P.stats.length ? h("optgroup", { label: "Статы" }, ...P.stats.map(st => {
          const o = st.owner && P.characters.find(x => x.id === st.owner);
          return h("option", { value: "s:" + st.id, selected: c.what === "s:" + st.id }, (st.name || st.var) + (o && !(st.name || "").includes(o.name) ? ` — ${o.name}` : ""));
        })) : null,
        P.variables.filter(v => v.name).length ? h("optgroup", { label: "Переменные" }, ...P.variables.filter(v => v.name).map(v =>
          h("option", { value: "v:" + v.name, selected: c.what === "v:" + v.name }, v.name))) : null,
        h("optgroup", { label: "Время" },
          h("option", { value: "day", selected: c.what === "day" }, "день (номер)"),
          h("option", { value: "period", selected: c.what === "period" }, "часть дня"),
          h("option", { value: "weekday", selected: c.what === "weekday" }, "день недели")),
        P.stats.some(st => relLevelsOf(st).length && P.characters.some(x => x.id === st.owner)) ? h("optgroup", { label: "Отношения (уровень)" }, ...P.stats.filter(st => relLevelsOf(st).length && P.characters.some(x => x.id === st.owner)).map(st => {
          const o = P.characters.find(x => x.id === st.owner);
          return h("option", { value: "r:" + st.id, selected: c.what === "r:" + st.id }, `${o.name} — уровень (${relLevelsOf(st).map(x => x.name).join(" → ")})`);
        })) : null,
        moduleOn("items") && P.items.length ? h("optgroup", { label: "Предметы (сколько у игрока)" }, ...P.items.map(it =>
          h("option", { value: "i:" + it.id, selected: c.what === "i:" + it.id }, it.name))) : null,
        moduleOn("quests") && P.quests.length ? h("optgroup", { label: "Задания" }, ...P.quests.map(q =>
          h("option", { value: "q:" + q.id, selected: c.what === "q:" + q.id }, q.name))) : null,
        moduleOn("quests") && P.notes.length ? h("optgroup", { label: "Блокнот" }, ...P.notes.map(x =>
          h("option", { value: "n:" + x.id, selected: c.what === "n:" + x.id }, x.title))) : null,
        h("option", { value: "chance", selected: c.what === "chance" }, "🎲 случайный шанс"),
        h("option", { value: "code", selected: c.what === "code" }, "свой код Ren'Py…"),
        c.what && ifSubject(c.what).startsWith("⚠") ? h("option", { value: c.what, selected: true }, "⚠ удалённый стат") : null)),
      h("div", { class: "if-row if-cmp" },
      c.what === "code" || c.what === "chance" || String(c.what).startsWith("n:") ? null : h("select", { class: "if-op", onchange: e => { c.op = e.target.value; changed(false); updateSum(); } },
        ...VNGen.IF_OPS.map(op => h("option", { value: op, selected: (c.op || ">") === op }, `${op.replace(">=", "≥").replace("<=", "≤").replace("!=", "≠").replace("==", "=")}  ${IF_OP_NAMES[op]}`))),
      valField,
      h("button", { class: "mini fixed", title: "Убрать пункт", disabled: l.conds.length < 2, onclick: () => { l.conds.splice(ci, 1); changed(true); } }, "✕")));
  });
  updateSum();
  return [
    ...rows,
    h("div", { class: "row" },
      h("button", { class: "mini fixed", onclick: () => { l.conds.push({ what: l.conds.at(-1)?.what || "day", op: ">", val: "" }); changed(true); } }, "+ ещё пункт"),
      l.conds.length > 1 ? h("div", { class: "seg" },
        h("button", { class: l.join !== "or" ? "on" : "", onclick: () => { l.join = "and"; changed(true); } }, "все пункты (И)"),
        h("button", { class: l.join === "or" ? "on" : "", onclick: () => { l.join = "or"; changed(true); } }, "любой (ИЛИ)")) : null),
    branches ? h("label", { class: "field-label if-branch yes" }, "✔ Если да — перейти в", sceneSelect(l, "then", "— продолжить эту сцену —")) : null,
    branches ? h("label", { class: "field-label if-branch no" }, "✘ Иначе — перейти в", sceneSelect(l, "else", "— продолжить эту сцену —")) : null,
    summary];
}

function calendarOf() { return Object.assign({}, VNGen.DEFAULT_CALENDAR, P.calendar || {}); }

// ================= боковая панель =================
function renderSidebar() {
  const cl = $("#charList"); cl.innerHTML = "";
  for (const c of P.characters) {
    const base = charImages(c)[0];
    cl.append(h("div", { class: "asset", title: "Открыть в конструкторе персонажа", onclick: () => { charsState.sel = c.id; setView("chars"); } },
      base ? h("img", { src: assetUrl(base.rel) }) : h("span", { class: "ico" }, "👤"),
      h("span", { style: `color:${c.color || "inherit"};font-weight:600` }, c.name || c.var), h("span", { class: "muted" }, " · " + (c.var || ""))));
  }
  if (!P.characters.length) cl.append(h("p", { class: "hint" }, "Нет персонажей."));
  const ml = $("#mapListSide"); ml.innerHTML = "";
  for (const m of P.maps) ml.append(h("div", { class: "asset", onclick: () => { mapsState.sel = m.id; setView("maps"); } },
    h("span", { class: "ico" }, "🗺"), m.name, h("span", { class: "muted" }, ` · ${(m.locations || []).length} лок.`)));
  if (!P.maps.length) ml.append(h("p", { class: "hint" }, "Карта — фон с кликабельными локациями и событиями по времени."));
  const vl = $("#varList"); vl.innerHTML = "";
  for (const v of P.variables) {
    vl.append(h("div", { class: "item" }, h("div", { class: "row" },
      inp(v, "name", { placeholder: "имя", style: "font-family:var(--mono)" }),
      inp(v, "value", { placeholder: "0", style: "font-family:var(--mono)" }),
      h("button", { class: "mini fixed danger", onclick: () => { P.variables = P.variables.filter(x => x !== v); renderSidebar(); changed(false); } }, "✕"))));
  }
  renderAssets();
}
let inspTimer;
function renderInspectorSoon() { clearTimeout(inspTimer); inspTimer = setTimeout(() => {
  if (!$("#inspector").contains(document.activeElement)) renderInspector();
}, 600); }

function renderAssets() {
  const al = $("#assetList"); al.innerHTML = "";
  if (!status.projectOk) { al.append(h("p", { class: "hint" }, "Укажите проект Ren'Py в настройках, чтобы видеть его картинки и звуки.")); return; }
  if (!assets.images.length && !assets.audio.length && !assets.video.length) al.append(h("p", { class: "hint" }, "В game/images и game/audio пока пусто."));
  const copy = t => { navigator.clipboard?.writeText(t); toast("Скопировано: " + t); };
  const menuOf = (a, isImg) => e => {
    e.preventDefault(); e.stopPropagation();
    const name = isImg ? a.name : a.rel;
    assetMenu(e.clientX, e.clientY, [
      isImg && ["✎ Редактировать…", () => editAsset(a)],
      ["⧉ Клонировать…", () => cloneAsset(a, isImg)],
      ["📋 Копировать имя", () => copy(name)],
      ["🗑 Удалить…", () => deleteAsset(a, name)],
    ].filter(Boolean));
  };
  const more = (a, isImg) => h("button", { class: "asset-more", title: "Действия", onclick: menuOf(a, isImg) }, "⋯");
  for (const a of assets.images) al.append(h("div", { class: "asset", draggable: "true",
    title: a.rel + "\nЩелчок — копировать имя, двойной щелчок — редактор, правая кнопка — меню. Можно перетащить в поле",
    onclick: () => copy(a.name), ondblclick: () => editAsset(a), oncontextmenu: menuOf(a, true),
    ondragstart: e => e.dataTransfer.setData("text/plain", a.name) },
    h("img", { src: assetUrl(a.rel), loading: "lazy" }), h("span", { class: "asset-name" }, a.name), more(a, true)));
  for (const a of assets.audio) al.append(h("div", { class: "asset", draggable: "true", title: "Щелчок — копировать, правая кнопка — меню",
    onclick: () => copy(a.rel), oncontextmenu: menuOf(a, false), ondragstart: e => e.dataTransfer.setData("text/plain", a.rel) },
    h("span", { class: "ico" }, "♪"), h("span", { class: "asset-name" }, a.rel), more(a, false)));
  for (const a of assets.video) al.append(h("div", { class: "asset", title: "Щелчок — копировать имя, правая кнопка — меню", onclick: () => copy(a.rel), oncontextmenu: menuOf(a, false) },
    h("span", { class: "ico" }, "🎬"), h("span", { class: "asset-name" }, a.rel), more(a, false)));
  $("#dlImages").innerHTML = assets.images.map(a => `<option value="${esc(a.name)}">`).join("");
  $("#dlAudio").innerHTML = assets.audio.map(a => `<option value="${esc(a.rel)}">`).join("");
}
// всплывающее меню у ресурса (правая кнопка или «⋯»)
function assetMenu(x, y, items) {
  document.querySelector(".ctx-menu")?.remove();
  const m = h("div", { class: "ctx-menu" }, ...items.map(([t, fn]) => h("button", { onclick: () => { close(); fn(); } }, t)));
  function close() { m.remove(); document.removeEventListener("mousedown", away, true); document.removeEventListener("keydown", esc, true); }
  function away(e) { if (!m.contains(e.target)) close(); }
  function esc(e) { if (e.key === "Escape") close(); }
  document.body.append(m);
  m.style.left = Math.min(x, innerWidth - m.offsetWidth - 6) + "px";
  m.style.top = Math.min(y, innerHeight - m.offsetHeight - 6) + "px";
  setTimeout(() => { document.addEventListener("mousedown", away, true); document.addEventListener("keydown", esc, true); });
}
function editAsset(a) {
  const tag = a.name.split(" ")[0];
  const c = P.characters.find(ch => (ch.image || ch.var) === tag);
  openImageEditor(a, c || null, { kind: tag === "bg" ? "bg" : "sprite" });
}
// копия файла под новым именем — например, чтобы из одной картинки вырезать две локации
async function cloneAsset(a, isImg) {
  const ext = (a.rel.match(/\.[^./]+$/) || [""])[0];
  const dir = a.rel.slice(0, a.rel.lastIndexOf("/") + 1);
  const base = a.rel.slice(dir.length, a.rel.length - ext.length);
  const taken = new Set([...assets.images, ...assets.audio].map(x => x.rel.toLowerCase()));
  let n = 2; while (taken.has((dir + base + " " + n + ext).toLowerCase())) n++;
  const nm = prompt(isImg ? "Имя копии (как картинку будут звать в сюжете):" : "Имя копии файла:", (isImg ? a.name : base) + " " + n);
  if (!nm || !nm.trim()) return;
  // для картинки имя = имя файла (Ren'Py берёт имя из файла); для звука — просто имя файла
  const file = nm.trim().replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").toLowerCase();
  const to = dir + file + ext;
  const r = await api("/api/copy-asset", { from: a.rel, to });
  if (!r.ok) return toast(r.data.error || "Не удалось скопировать", true);
  await loadAssets();
  toast("Копия создана: " + file);
  if (isImg) { const c = assets.images.find(x => x.rel === to); if (c) editAsset(c); }
}
async function deleteAsset(a, name) {
  const used = JSON.stringify(P).includes(JSON.stringify(name));
  if (!confirm(`Убрать «${name}» из проекта?` + (used ? "\n\nВнимание: этот файл используется в сюжете — там он перестанет показываться." : "") +
    "\n\nФайл переедет в папку vne_trash проекта, оттуда его можно вернуть вручную.")) return;
  const r = await api("/api/trash-asset", { rel: a.rel });
  if (!r.ok) return toast(r.data.error || "Не удалось удалить", true);
  await loadAssets(); renderAssets(); toast("Перенесено в vne_trash: " + name);
}
async function loadAssets() {
  const r = await api("/api/assets");
  if (r.ok) assets = r.data;
  assetsVer = Date.now();
  renderAssets();
  if (P) { renderCode(); autoFaces(); }
}

// ================= код и предупреждения =================
function highlight(line) {
  let s = esc(line);
  if (/^\s*#/.test(line)) return `<span class="hl-com">${s}</span>`;
  s = s.replace(/(&quot;(?:[^&\\]|\\.|&(?!quot;))*&quot;)/g, '<span class="hl-str">$1</span>');
  s = s.replace(/^(\s*)(label)(\s+)(\w+)/, '$1<span class="hl-kw">$2</span>$3<span class="hl-lbl">$4</span>');
  s = s.replace(/^(\s*)(define|default|jump|scene|show|hide|with|menu|play|stop|return|pause|if|pass|at)\b/, '$1<span class="hl-kw">$2</span>');
  return s;
}
// Проверка картинок по реальным файлам проекта (генератор о них не знает)
function assetWarnings() {
  if (!status.projectOk) return [];
  const out = [];
  const names = new Set(assets.images.map(i => i.name));
  const norm = x => String(x || "").trim().toLowerCase().replace(/\s+/g, " ");
  const exists = img => {
    if (names.has(img)) return true;
    const [tag, ...attrs] = img.split(" ");
    return assets.images.some(i => { const [t, ...a] = i.name.split(" "); return t === tag && attrs.every(x => a.includes(x)); });
  };
  const varHint = img => {
    const c = P.characters.find(c => c.var === img.split(" ")[0]);
    return c && c.image && c.image !== c.var ? ` «${c.var}» — это переменная персонажа «${c.name}», а тег его картинок — «${c.image}».` : "";
  };
  for (const s of P.scenes) for (const l of s.lines) {
    const where = `Сцена «${s.title || s.label}»`;
    if (l.type === "say" && l.char && norm(l.expr)) {
      const c = P.characters.find(c => c.id === l.char), e = norm(l.expr);
      if (!c) continue;
      if (!c.image) out.push(`${where}: у «${c.name}» не задан тег картинок — эмоция «${e}» не сработает.`);
      else if (!exists(`${c.image} ${e}`)) out.push(`${where}: нет картинки «${c.image} ${e}». Загрузите эмоцию «${e}» во вкладке «Персонажи».` +
        (e === c.image ? " В поле эмоции указан сам тег — туда пишется только эмоция, например happy." : ""));
    }
    if ((l.type === "show" || (l.type === "bg" && !VNGen.bgColor(l.image))) && norm(l.image) && !exists(norm(l.image)))
      out.push(`${where}: картинки «${norm(l.image)}» нет в game/images.` + varHint(norm(l.image)));
    if (l.type === "hide" && norm(l.image) && !assets.images.some(i => i.name.split(" ")[0] === norm(l.image).split(" ")[0]))
      out.push(`${where}: «скрыть ${norm(l.image)}» — такого тега картинок нет.` + varHint(norm(l.image)));
  }
  for (const c of P.characters) if (c.image && !charImages(c).length)
    out.push(`Персонаж «${c.name}»: для тега «${c.image}» нет ни одного спрайта — загрузите во вкладке «Персонажи».`);
  for (const m of P.maps) if (m.bg && !names.has(norm(m.bg))) out.push(`Карта «${m.name}»: фона «${m.bg}» нет в game/images.`);
  return out;
}

function renderCode(scroll = false) {
  gen = VNGen.generate(P);
  gen.warnings.push(...assetWarnings());
  const lines = gen.code.split("\n");
  const s = sel && nodeItem(sel);
  let from = -1, to = -1;
  if (s && gen.sceneLine[s.id]) {
    from = gen.sceneLine[s.id] - 2;
    to = from + 1; while (to < lines.length && lines[to] !== "") to++;
  }
  // свёрнутую панель не перерисовываем: код покажется, когда её откроют
  const shown = !$("#bottom").classList.contains("collapsed");
  if (shown) $("#tab-code").innerHTML = lines.map((l, i) =>
    `<span class="code-line${i >= from && i < to ? " hit" : ""}">${highlight(l) || " "}</span>`).join("\n");
  if (shown && scroll && from >= 0) $("#tab-code").querySelectorAll(".code-line")[from]?.scrollIntoView({ block: "start" });
  const w = $("#tab-warn");
  w.innerHTML = gen.warnings.length ? gen.warnings.map(x => `<div>⚠ ${esc(x)}</div>`).join("") : '<span class="muted">Проблем не найдено.</span>';
  $("#warnCount").textContent = gen.warnings.length ? `(${gen.warnings.length})` : "";
}
document.querySelectorAll(".tabs [data-tab]").forEach(b => b.addEventListener("click", () => {
  document.querySelectorAll(".tabs [data-tab]").forEach(x => x.classList.toggle("active", x === b));
  for (const t of ["code", "warn", "log"]) $("#tab-" + t).classList.toggle("hidden", t !== b.dataset.tab);
  openBottom(true);
}));
// панель с кодом свёрнута, пока её не откроют; выбор запоминается
function openBottom(on) {
  const was = !$("#bottom").classList.contains("collapsed");
  $("#bottom").classList.toggle("collapsed", !on);
  $("#toggleBottom").textContent = on ? "▾" : "▴";
  localStorage.setItem("vne_bottom", on ? "1" : "");
  if (on && !was && P) renderCode(true);
}
$("#toggleBottom").onclick = () => openBottom($("#bottom").classList.contains("collapsed"));
if (localStorage.getItem("vne_bottom")) openBottom(true);

// ================= модальные окна =================
function modal(...content) {
  const box = $("#modalBox"); box.innerHTML = ""; box.className = "modal-box"; box.append(...content);
  $("#modal").classList.remove("hidden");
}
function closeModal() { $("#modal").classList.add("hidden"); }
$("#modal").addEventListener("mousedown", e => { if (e.target.id === "modal") closeModal(); });

function statusView(st) {
  return h("div", { class: "status" },
    h("div", { class: st.renpyOk ? "ok" : "bad" }, st.renpyOk ? "✓ Ren'Py найден" : "✗ Ren'Py не найден"),
    h("div", { class: st.projectOk ? "ok" : "bad" }, st.projectOk ? "✓ Проект Ren'Py найден" : "✗ Проект не выбран — редактор хранит данные локально"),
    st.projectOk ? h("div", { class: "row res-row" }, h("span", {}, "Экран игры: ", h("b", {}, st.screen ? `${st.screen.w}×${st.screen.h}` : "не найден")),
      h("button", { class: "mini", onclick: openResolution }, "Изменить…")) : null,
    ...(st.notes || []).map(n => h("div", { class: "muted" }, n)));
}
// ================= разрешение экрана игры =================
const RES_PRESETS = [[1280, 720, "HD"], [1920, 1080, "Full HD"], [2560, 1440, "2K"], [3840, 2160, "4K"]];
function openResolution() {
  const cur = status.screen || { w: 1280, h: 720 };
  const w = h("input", { type: "number", value: cur.w, min: "320", class: "res-num" });
  const hh = h("input", { type: "number", value: cur.h, min: "240", class: "res-num" });
  const seg = h("div", { class: "seg wrap" }, ...RES_PRESETS.map(([pw, ph, t]) => h("button", {
    class: pw === cur.w && ph === cur.h ? "on" : "", onclick: e => {
      w.value = pw; hh.value = ph; seg.querySelectorAll("button").forEach(b => b.classList.toggle("on", b === e.currentTarget));
    } }, `${pw}×${ph} · ${t}`)));
  const go = h("button", { class: "primary", onclick: async () => {
    const W = +w.value, H = +hh.value;
    if (W === cur.w && H === cur.h) return closeModal();
    go.disabled = true; go.textContent = "Ren'Py пересоздаёт интерфейс…";
    const r = await api("/api/resolution", { w: W, h: H });
    if (!r.ok) { go.disabled = false; go.textContent = "Изменить разрешение"; return toast(r.data.error || "Ошибка", true); }
    const s = await api("/api/settings"); settings = s.data.settings; status = s.data.status;
    closeModal(); await loadAssets(); renderAll();
    toast(`Разрешение игры теперь ${W}×${H}`);
    log(`Разрешение изменено на ${W}×${H}. Старые gui.rpy, screens.rpy и картинки gui — в ${r.data.backup}`);
  } }, "Изменить разрешение");
  modal(h("h2", {}, "Разрешение экрана игры"),
    h("p", {}, "Сейчас: ", h("b", {}, `${cur.w}×${cur.h}`), ". Обычно выбирают 1920×1080 — так игра чётко выглядит на большинстве мониторов."),
    seg,
    h("div", { class: "row", style: "margin-top:10px;gap:8px;align-items:center" }, h("span", { class: "muted" }, "Своё:"), w, h("span", {}, "×"), hh),
    h("div", { class: "warn-note", style: "margin-top:12px" },
      h("b", {}, "Что произойдёт. "), "Ren'Py заново создаст под новый размер файлы интерфейса — ", h("code", {}, "gui.rpy"), ", ", h("code", {}, "screens.rpy"),
      " и картинки окна диалога и кнопок в ", h("code", {}, "game/gui"), " (стандартные, в цвете вашего акцента). Если вы правили эти файлы вручную, правки пропадут — старые версии сохранятся в папке ",
      h("code", {}, "vne_backup"), " проекта."),
    h("p", { class: "hint" }, "Фоны и спрайты не масштабируются: под новый размер их лучше подготовить (для спрайтов есть «✎ Править» в «Персонажах»). Настройки из вкладки «Интерфейс» редактора сохраняются, но размеры в пикселях стоит проверить."),
    h("div", { class: "actions" }, h("button", { onclick: closeModal }, "Отмена"), go));
}

// ================= сборка игры =================
const BUILD_PKGS = [["pc", "Windows и Linux", "обычный выбор: zip с .exe"], ["mac", "macOS", "отдельный zip для Mac"], ["market", "Всё в одном", "Windows, Linux и Mac одним архивом — для itch.io, Steam"],
  ["android", "Android", "файл .apk для телефона; первая сборка — несколько минут"]];
const translitWord = t => imgWord(t).replace(/^[^a-z]+/, "");
let buildPoll = null;
function openBuild() {
  if (!status.renpyOk || !status.projectOk) { toast("Сначала укажите Ren'Py и проект в настройках", true); return openSettings(); }
  const chosen = new Set(JSON.parse(localStorage.getItem("vne_build_pkgs") || '["pc"]'));
  const body = h("div", {});
  P.game ||= {};
  if (!P.game.androidPackage) P.game.androidPackage = "com.bluepy." + (translitWord(P.game.buildName || P.game.title || P.name || "") || "mynovel").replace(/_/g, "");
  const andBox = h("div", { class: "and-box" },
    h("label", {}, "Имя пакета Android", inp(P.game, "androidPackage", { class: "mono", placeholder: "com.myname.mynovel" })),
    h("p", { class: "hint" }, "Уникальный адрес игры в Android, латиницей через точки. Задаётся один раз: если поменять, телефон посчитает это другой игрой."));
  const syncAnd = () => andBox.classList.toggle("hidden", !chosen.has("android"));
  const form = h("div", {},
    h("p", {}, "Ren'Py соберёт готовую игру — архив, который можно отправить игрокам. Им ничего не нужно устанавливать: распаковали и запустили ", h("code", {}, ".exe"), "."),
    h("div", { class: "build-pkgs" }, ...BUILD_PKGS.map(([id, t, d]) => h("label", { class: "chk", "data-pkg": id },
      h("input", { type: "checkbox", checked: chosen.has(id), onchange: e => { e.target.checked ? chosen.add(id) : chosen.delete(id); syncAnd(); } }),
      h("span", {}, h("b", {}, t), h("span", { class: "muted" }, " — " + d))))),
    andBox,
    h("p", { class: "hint" }, "Готовые архивы появятся в папке ", h("code", {}, (settings.projectDir || "").replace(/[\\/]+$/, "") + "-dists"),
      ". Название, версия, имя файла и иконка — во вкладке «Игра» → «Об игре». Веб-версию и iOS собирают в лаунчере Ren'Py."));
  const startBtn = h("button", { class: "primary", onclick: async () => {
    if (!chosen.size) return toast("Отметьте хотя бы один вариант", true);
    localStorage.setItem("vne_build_pkgs", JSON.stringify([...chosen]));
    await saveNow();
    startBtn.disabled = true;
    const r = await sendProject("/api/build", { packages: [...chosen] });
    if (r.status === 409 && r.data.conflicts) return conflictDialog(r.data.conflicts, null, openBuild);
    if (!r.ok) { startBtn.disabled = false; return toast(r.data.error || "Не удалось начать сборку", true); }
    log("Сборка игры: " + [...chosen].join(", "));
    showProgress();
  } }, "Собрать");
  const actions = h("div", { class: "actions" }, h("button", { onclick: closeModal }, "Закрыть"), startBtn);
  modal(h("h2", {}, "📦 Собрать игру"), body, actions);
  api("/api/build-status").then(r => {
    if (r.data.running) return showProgress();
    body.append(form);
    if (r.data.androidMissing) {
      chosen.delete("android");
      const lab = form.querySelector('[data-pkg="android"]');
      lab.querySelector("input").checked = false; lab.querySelector("input").disabled = true; lab.classList.add("off");
      lab.after(h("p", { class: "hint" }, r.data.androidMissing));
    }
    syncAnd();
  });

  function showProgress() {
    body.innerHTML = ""; startBtn.remove();
    const bar = h("div", { class: "build-bar" }, h("div"));
    const step = h("div", { class: "muted" }, "Запускаю Ren'Py…");
    const res = h("div", {});
    const intro = h("p", {}, "Идёт сборка. Окно можно закрыть — сборка продолжится, а результат появится здесь, если открыть «Собрать игру» снова.");
    body.append(intro, bar, step, res);
    clearInterval(buildPoll);
    const tick = async () => {
      const r = await api("/api/build-status"); const b = r.data;
      if (!document.body.contains(bar)) { if (!b.running) { clearInterval(buildPoll); if (b.error) toast("Сборка не удалась", true); else if (b.files?.length) toast("Игра собрана ✓"); } return; }
      bar.firstChild.style.width = (b.total ? Math.round(b.done / b.total * 100) : 3) + "%";
      step.textContent = (b.stage ? b.stage + ": " : "") + (b.total ? `${b.step} — ${b.done} из ${b.total}` : b.step);
      if (b.running) return;
      clearInterval(buildPoll); intro.remove();
      if (b.error) {
        bar.classList.add("bad"); step.textContent = "Сборка не удалась";
        res.append(h("pre", {}, b.error)); log("Сборка: ошибка\n" + b.error);
      } else {
        bar.firstChild.style.width = "100%"; step.textContent = "Готово ✓";
        res.append(h("p", {}, "Архивы в папке ", h("code", {}, b.dest), ":"),
          h("ul", {}, ...b.files.map(f => h("li", {}, h("code", {}, f.name), ` — ${(f.size / 1048576).toFixed(1)} МБ`))),
          h("p", { class: "hint" }, "Отправьте архив игроку: он распаковывает его и запускает .exe с названием игры." +
            (b.files.some(f => /\.apk$/i.test(f.name)) ? " Файл .apk копируют на телефон и открывают (Android попросит разрешить установку из этого источника)." : "")),
          ...((b.notes || []).includes("keys") ? [h("div", { class: "warn-note" }, h("b", {}, "Сохраните копию ключей! "),
            "Для Android созданы файлы ", h("code", {}, "android.keystore"), " и ", h("code", {}, "bundle.keystore"),
            " в папке проекта — ими подписана игра. Без них нельзя выпустить обновление той же игры, а в чужих руках ими можно подписать подделку. Не выкладывайте их вместе с игрой.")] : []));
        actions.prepend(h("button", { class: "primary", onclick: () => api("/api/open-folder", { which: "dists" }) }, "📂 Открыть папку"));
        log("Сборка готова: " + b.files.map(f => f.name).join(", "));
      }
    };
    buildPoll = setInterval(tick, 700); tick();
  }
}
$("#btnBuild") && ($("#btnBuild").onclick = () => { $(".run-group").classList.remove("open"); openBuild(); });
$("#btnLauncher") && ($("#btnLauncher").onclick = async () => {
  $(".run-group").classList.remove("open");
  const r = await api("/api/launcher", {});
  if (!r.ok) return toast(r.data.error || "Не удалось открыть лаунчер", true);
  toast("Открываю лаунчер Ren'Py… Ваш проект в нём — в списке слева");
});
function openSettings() {
  const rp = h("input", { value: settings.renpyPath || "", placeholder: "E:\\RenPy\\renpy.exe", spellcheck: "false" });
  const pd = h("input", { value: settings.projectDir || "", placeholder: "E:\\RenPy\\MyNovel", spellcheck: "false" });
  const st = h("div", {}, statusView(status));
  const newName = h("input", { placeholder: "Название папки, например MyNovel", spellcheck: "false" });
  const newParent = h("input", { placeholder: "Папка, где создать (по умолчанию — рядом с renpy.exe)", spellcheck: "false" });
  const carry = h("input", { type: "checkbox" });
  const newRes = h("select", {}, ...RES_PRESETS.map(([w, hh, t]) => h("option", { value: `${w}x${hh}`, selected: w === 1920 }, `${w}×${hh} · ${t}`)));
  // поле пути + «Обзор…»: системное окно выбора Windows
  const browse = (input, kind, title, after) => h("div", { class: "row path-row" }, input,
    h("button", { class: "fixed", title: "Выбрать в окне Windows", onclick: async e => {
      const btn = e.currentTarget; btn.disabled = true; btn.textContent = "…";
      try {
        const start = input.value.trim() || (kind === "folder" && rp.value ? rp.value.replace(/[\\/][^\\/]*$/, "") : "");
        const r = await api("/api/pick", { kind, title, start });
        if (!r.ok || r.data.error) return toast(r.data.error || "Окно выбора не открылось", true);
        if (r.data.path) { input.value = r.data.path; after && after(r.data); }
      } finally { btn.disabled = false; btn.textContent = "Обзор…"; }
    } }, "Обзор…"));

  let carryNow = false;
  async function save() {
    if (isDirty() && !await saveNow() && !confirm("Текущий проект сейчас не сохраняется. Всё равно продолжить?")) return;
    const prevFile = projectFile;
    const r = await api("/api/settings", { renpyPath: rp.value, projectDir: pd.value });
    settings = r.data.settings; status = r.data.status;
    st.innerHTML = ""; st.append(statusView(status));
    const pr = await api("/api/project");
    if (!pr.ok) return toast(pr.data.error || "Проект не открылся", true);
    if (pr.data.file !== prevFile) {
      projectFile = pr.data.file; projRev = pr.data.rev; savedVer = editVer; saveTrouble(null);
      if (pr.data.exists) { P = pr.data.project; normalizeProject(); histInit(); sel = null; log("Загружен проект: " + pr.data.file); }
      else if (carryNow) { await saveNow(); log("Текущие сцены перенесены в " + pr.data.file); }
      else { P = pr.data.project; normalizeProject(); histInit(); sel = null; await saveNow(); log("Новый чистый проект: " + pr.data.file); }
    }
    await loadAssets();
    renderAll();
    if (pr.data.file !== prevFile) requestAnimationFrame(centerGraph);
    toast("Настройки сохранены");
    if (pr.data.file !== prevFile && pr.data.damaged) damagedDialog(pr.data);
  }
  async function createProject() {
    if (!newName.value.trim()) return toast("Введите название проекта", true);
    if (rp.value !== settings.renpyPath) await api("/api/settings", { renpyPath: rp.value, projectDir: settings.projectDir || "" });
    const r = await api("/api/create-project", { name: newName.value, parentDir: newParent.value, carry: carry.checked, w: +newRes.value.split("x")[0], h: +newRes.value.split("x")[1] });
    if (!r.ok) return toast(r.data.error || "Не удалось создать проект", true);
    pd.value = r.data.projectDir;
    log("Создан проект Ren'Py: " + r.data.projectDir);
    carryNow = carry.checked;
    try { await save(); } finally { carryNow = false; }
    if (projectFile.replace(/[\\/][^\\/]*$/, "") !== r.data.projectDir) return;
    closeModal();
    toast(carry.checked ? "Проект создан, текущие сцены перенесены в него" : "Создан новый чистый проект");
  }

  modal(
    h("h2", {}, "Настройки"),
    h("label", {}, "Путь к Ren'Py (renpy.exe в папке Ren'Py SDK)"), browse(rp, "file", "Выберите renpy.exe в папке Ren'Py SDK"),
    h("label", {}, "Папка проекта Ren'Py (та, в которой лежит папка game)"),
    browse(pd, "folder", "Выберите папку проекта Ren'Py (в ней лежит папка game)",
      d => { if (!d.hasGame) toast("В этой папке нет папки game — это не проект Ren'Py. Выберите корень проекта или создайте новый ниже.", true); }),
    h("p", { class: "hint" }, "Редактор пишет сцены в game/vne_script.rpy, а свои данные хранит в vne_project.json в корне проекта. Остальные файлы проекта не трогает."),
    h("details", { class: "newproj", open: !settings.projectDir },
      h("summary", {}, "Нет проекта? Создать новый из шаблона Ren'Py"),
      h("label", {}, "Название"), newName,
      h("label", {}, "Где создать"), browse(newParent, "folder", "Где создать новый проект"),
      h("label", {}, "Разрешение экрана"), newRes,
      h("label", { class: "chk" }, carry, "Перенести в новый проект текущие сцены, персонажей и карты"),
      h("p", { class: "hint" }, "Проект создаёт сам Ren'Py, как «Создать проект» в лаунчере. Без галочки проект будет чистым — одна пустая сцена. Картинки из старого проекта не копируются."),
      h("button", { onclick: createProject }, "Создать проект")),
    st,
    spellBlock(),
    versionBlock(),
    h("div", { class: "actions" },
      h("button", { onclick: closeModal }, "Закрыть"),
      h("button", { class: "primary", onclick: save }, "Сохранить")));
}
// версия редактора и обновление вручную (на случай, если плашка не появилась)
function versionBlock() {
  const info = h("span", { class: "muted" }, "");
  const acts = h("span", { class: "row", style: "gap:6px;flex-wrap:wrap" });
  const box = h("div", { class: "ver-box" }, h("div", {}, h("b", {}, "BluePy "), h("b", { id: "verCur" }, "…"), " ", info), acts);
  api("/api/update-check").then(r => { if (r.ok) $("#verCur") && ($("#verCur").textContent = r.data.current); });
  const check = async btn => {
    btn.disabled = true; btn.textContent = "Проверяю…";
    const r = await api("/api/update-check?force=1");
    btn.disabled = false; btn.textContent = "🔄 Проверить обновления";
    const u = r.data || {};
    acts.querySelectorAll(".dyn").forEach(x => x.remove());
    if (!r.ok || u.error) { info.textContent = "— " + (u.error || "не удалось проверить"); return; }
    if (u.update) {
      info.textContent = `— доступна ${u.latest}`;
      acts.append(u.canApply ? h("button", { class: "primary dyn", onclick: e => applyUpdate(e.target, u) }, `⬇ Обновить до ${u.latest}`)
        : h("a", { class: "dyn", href: u.page, target: "_blank" }, "Открыть страницу релиза"));
    } else {
      info.textContent = u.latest ? `— это последняя версия (на GitHub ${u.latest})` : "— " + (u.note || "обновлений нет");
      if (u.url && u.canApply) acts.append(h("button", { class: "dyn", title: "Скачать последнюю версию с GitHub заново и перезапустить — если что-то сломалось", onclick: e => applyUpdate(e.target, u, true) }, `⟳ Переустановить ${u.latest}`));
    }
  };
  acts.append(h("button", { onclick: e => check(e.currentTarget) }, "🔄 Проверить обновления"));
  return box;
}
$("#btnSettings").onclick = openSettings;

// ================= запуск и проверка =================
async function runGame(sceneId, test) {
  await saveNow();
  const r = await sendProject("/api/run", { sceneId, test });
  if (r.status === 409 && r.data.conflicts) return conflictDialog(r.data.conflicts, sceneId);
  if (!r.ok) { toast(r.data.error || "Не удалось запустить", true); log("Запуск: " + (r.data.error || r.status)); if (/путь|Ren'Py|проект/i.test(r.data.error || "")) openSettings(); return; }
  toast(test?.play ? "Запускаю только эту мини-игру…" : test ? "Тестовый запуск: свои значения" + (test.debug !== false ? ", отладка — F9" : "") + "…" : sceneId ? `Ren'Py запускается со сцены «${scene(sceneId)?.title}»…` : "Ren'Py запускается…");
  log("Запуск Ren'Py: " + r.data.args.join(" "));
  for (const w of r.data.warnings || []) log("⚠ " + w);
  // ошибки, на которых игра точно упадёт (неизвестное имя в условии), — показываем сразу, а не только в журнале
  const crit = (r.data.warnings || []).filter(w => w.includes("игра упадёт"));
  if (crit.length) setTimeout(() => toast("⚠ " + crit[0] + (crit.length > 1 ? ` (и ещё ${crit.length - 1} — см. «Предупреждения»)` : ""), true), 1200);
  for (const delay of [5000, 15000]) setTimeout(checkErrors, delay);
}
let shownError = "";
async function checkErrors() {
  const r = await api("/api/errors");
  const e = (r.data.errors || [])[0];
  if (!e || e.text === shownError) return;
  shownError = e.text;
  log(`Ren'Py сообщил об ошибке (${e.file})`);
  showRenpyError(e);
}
function conflictDialog(files, sceneId, then) {
  modal(h("h2", {}, "В проекте уже есть label start"),
    h("p", {}, "Эти файлы тоже объявляют метку start, а Ren'Py не допускает дубликатов. Обычно это script.rpy из шаблона нового проекта:"),
    h("pre", {}, files.join("\n")),
    h("p", { class: "hint" }, "Редактор может переименовать их в .rpy.bak: содержимое сохранится, но Ren'Py перестанет их загружать."),
    h("div", { class: "actions" },
      h("button", { onclick: closeModal }, "Отмена"),
      h("button", { class: "primary", onclick: async () => {
        const r = await api("/api/fix-conflicts", { files });
        log("Переименованы: " + (r.data.renamed || []).join(", "));
        closeModal(); then ? then() : runGame(sceneId);
      } }, then ? "Переименовать в .bak и продолжить" : "Переименовать в .bak и запустить")));
}
async function lint() {
  modal(h("h2", {}, "Проверка проекта…"), h("p", { class: "muted" }, "Ren'Py lint может работать несколько секунд."));
  await saveNow();
  const r = await api("/api/lint", { project: P, file: projectFile });
  if (!r.ok) { closeModal(); toast(r.data.error || "Ошибка", true); return; }
  log("Lint:\n" + r.data.text);
  modal(h("h2", {}, "Результат проверки (Ren'Py lint)"), h("pre", {}, r.data.text),
    h("div", { class: "actions" }, h("button", { class: "primary", onclick: closeModal }, "Закрыть")));
}
$("#btnRun").onclick = () => runGame(null);
$("#btnRunScene").onclick = () => sel ? runGame(sel) : toast("Сначала выберите сцену на графе", true);
$("#btnLint").onclick = lint;
$("#btnTestRun").onclick = () => { $(".run-group").classList.remove("open"); openTestRun(); };
$("#btnSearch").onclick = () => { $(".run-group").classList.remove("open"); openSearch(); };
$("#btnScript").onclick = () => { $(".run-group").classList.remove("open"); openScriptStats(); };

$("#addChar").onclick = () => { setView("chars"); newCharacter(); };
$("#addMapSide").onclick = () => { setView("maps"); newMap(); };
$("#addVar").onclick = () => { P.variables.push({ name: "var" + (P.variables.length + 1), value: "0" }); renderSidebar(); changed(false); };
$("#refreshAssets").onclick = async () => { await loadAssets(); renderInspector(); toast("Ресурсы обновлены"); };
$("#projName").oninput = e => { P.name = e.target.value; document.title = P.name + " — BluePy"; scheduleSave(); };

$("#btnUndo").onclick = () => histApply(-1);
$("#btnRedo").onclick = () => histApply(1);
window.addEventListener("keydown", e => {
  const mod = e.ctrlKey || e.metaKey;
  // e.code — чтобы работало и в русской раскладке
  if (mod && e.code === "KeyS") { e.preventDefault(); saveNow().then(ok => ok && toast("Сохранено")); }
  // в поле ввода Ctrl+Z отменяет набор текста (как обычно), вне поля — действия в редакторе
  if (mod && !isTyping(document.activeElement) && $("#modal").classList.contains("hidden")) {
    if (e.code === "KeyZ" && !e.shiftKey) { e.preventDefault(); histApply(-1); }
    else if (e.code === "KeyY" || (e.code === "KeyZ" && e.shiftKey)) { e.preventDefault(); histApply(1); }
  }
  if (e.key === "Escape") closeModal();
  if (currentView === "maps" && !isTyping(document.activeElement) && $("#view-maps .map-canvas")?._polyKey?.(e)) { e.preventDefault(); return; }
  if (e.key === "Delete" && !isTyping(document.activeElement) && $("#modal").classList.contains("hidden")) {
    if (currentView === "story" && sel) { e.preventDefault(); scene(sel) ? deleteScene(sel) : deleteMap(sel); }
    else if (currentView === "maps") { e.preventDefault(); deleteSelectedLocation(); }
  }
  if (e.key === "F5" && e.ctrlKey) { e.preventDefault(); openTestRun(); }
  if (e.key === "F5" && !e.ctrlKey) { e.preventDefault(); runGame(e.shiftKey && sel ? sel : null); }
});

// ================= старт =================
function renderAll() {
  $("#projName").value = P.name || "";
  document.title = (P.name || "Проект") + " — BluePy";
  applyView(); renderCode();
  setView(currentView);
}
function normalizeProject() {
  P.characters ||= []; P.variables ||= []; P.scenes ||= [];
  P.stats ||= []; P.maps ||= [];
  P.items ||= []; P.shops ||= []; P.recipes ||= []; P.quests ||= []; P.notes ||= []; P.gallery ||= []; P.achievements ||= []; P.music ||= [];
  // старые проекты: включаем модули, которые уже используются
  P.modules ||= {
    maps: P.maps.length > 0 || P.scenes.some(s => s.lines.some(l => l.type === "map")),
    sim: P.stats.length > 0 || !!(P.calendar && P.calendar.enabled) || P.scenes.some(s => s.lines.some(l => ["stat", "time", "hud"].includes(l.type))),
  };
  P.calendar = Object.assign({}, VNGen.DEFAULT_CALENDAR, P.calendar || {});
  P.modules.items ??= P.items.length > 0;
  P.modules.quests ??= P.quests.length > 0 || P.notes.length > 0;
  P.modules.phone ??= !!(P.phone && (P.phone.contacts || []).length);
  P.modules.battle ??= !!(P.battle && ((P.battle.enemies || []).length || (P.battle.skills || []).length));
  // энциклопедия и схема включаются модулем; флаги данных идут за ним
  P.codex ||= { entries: [] }; P.flow ||= {};
  P.modules.codex ??= !!P.codex.on;
  P.modules.flow ??= !!P.flow.on;
  P.codex.on = !!P.modules.codex; P.flow.on = !!P.modules.flow;
  P.modules.chapters ??= P.scenes.some(s => s.lines.some(l => l.type === "chapter"));
  P.modules.extras ??= (P.gallery || []).length > 0 || (P.achievements || []).length > 0 || (P.music || []).length > 0;
  P.ui ||= {};
  P.ui.fonts ||= {};
  P.ui.menu = Object.assign({ enabled: false, bg: "", frame: true, layout: "left", title: P.name || "", titlePos: "top", titleSize: 60,
    titleColor: "#ffffff", titleFont: "", btnSize: "", btnColor: "", btnHover: "", spacing: "", music: "",
    buttons: [
      { id: "start", text: "Начать", show: true }, { id: "continue", text: "Продолжить", show: true },
      { id: "load", text: "Загрузить", show: true }, { id: "prefs", text: "Настройки", show: true },
      { id: "about", text: "Об игре", show: false }, { id: "help", text: "Помощь", show: false },
      { id: "quit", text: "Выход", show: true }] }, P.ui.menu || {});
  P.codex ||= { on: false, entries: [] }; P.codex.entries ||= [];
  const chIds = new Set();
  for (const s of P.scenes) for (const l of s.lines) if (l.type === "chapter") { if (!l.id || chIds.has(l.id)) l.id = uid("ch"); chIds.add(l.id); }
  for (const [id, text] of [["chapters", "Главы"], ["gallery", "Галерея"], ["endings", "Концовки"], ["achievements", "Достижения"], ["codex", "Энциклопедия"], ["profiles", "Персонажи"], ["replay", "Повтор сцен"], ["music", "Музыка"], ["flow", "Схема прохождения"], ["credits", "Титры"]])
    if (!P.ui.menu.buttons.some(b => b.id === id)) P.ui.menu.buttons.splice(P.ui.menu.buttons.length - 1, 0, { id, text, show: id !== "credits" });
}
window.addEventListener("DOMContentLoaded", async function init() {
  const s = await api("/api/settings");
  settings = s.data.settings; status = s.data.status;
  const pr = await api("/api/project");
  if (!s.ok || !pr.ok) return modal(h("h2", {}, "Проект не открылся"), h("p", {}, pr.data.error || s.data.error || "Неизвестная ошибка"),
    h("p", { class: "hint" }, "Файл проекта не тронут. Возможно, его держит другая программа (синхронизация, антивирус) — попробуйте ещё раз."),
    h("div", { class: "actions" }, h("button", { class: "primary", onclick: () => location.reload() }, "Попробовать ещё раз")));
  P = pr.data.project; projectFile = pr.data.file; projRev = pr.data.rev;
  normalizeProject();
  wrapViewsKeepScroll();
  {
    const orig = renderInspector;
    let lastSel = null;
    window.renderInspector = (...a) => { const same = lastSel === sel; lastSel = sel; return same ? keepScroll($("#inspector"), () => orig(...a)) : orig(...a); };
  }
  histInit();
  await loadAssets();
  sel = P.startScene || P.scenes[0]?.id || null;
  renderAll();
  renderCode(true);
  $("#saveState").textContent = pr.data.exists ? "сохранено" : "демо-проект";
  log("Проект: " + pr.data.file);
  if (pr.data.damaged) damagedDialog(pr.data);
  else if (!settings.renpyPath) openSettings();
  checkUpdates();
});

// ---- обновления: при запуске смотрим GitHub Releases ----
async function checkUpdates() {
  const r = await api("/api/update-check");
  if (!r.ok) return;
  const u = r.data;
  const logo = document.querySelector(".app-logo");
  if (logo) logo.title = `BluePy ${u.current} — визуальный редактор Ren'Py`;
  if (!u.update || sessionStorage.getItem("vne_skip_update") === u.latest) return;
  document.querySelector(".update-bar")?.remove();
  const bar = h("div", { class: "update-bar" },
    h("span", {}, `Доступна новая версия BluePy ${u.latest} (у вас ${u.current}).`),
    u.notes ? h("button", { onclick: () => modal(h("h2", {}, `Что нового в ${u.latest}`), h("pre", { class: "update-notes" }, u.notes),
      h("div", { class: "actions" }, h("button", { onclick: closeModal }, "Закрыть"))) }, "Что нового") : null,
    u.canApply ? h("button", { class: "primary", onclick: e => applyUpdate(e.target, u) }, "Обновить") :
      h("a", { href: u.page, target: "_blank" }, "Открыть страницу"),
    h("button", { title: "Напомнить при следующем запуске", onclick: () => { sessionStorage.setItem("vne_skip_update", u.latest); bar.remove(); } }, "Позже"));
  document.body.prepend(bar);
}
async function applyUpdate(btn, u, force = false) {
  if (!confirm(`Скачать BluePy ${u.latest} (${Math.round((u.size || 0) / 1048576)} МБ) и перезапустить редактор?\n\nПроект сохранится. Старая версия останется рядом как BluePy.old.exe.`)) return;
  if (isDirty() && !await saveNow()) return toast("Сначала нужно сохранить проект", true);
  btn.disabled = true; btn.textContent = "Скачиваю…";
  const r = await api("/api/update-apply", { force });
  if (!r.ok) { btn.disabled = false; btn.textContent = "Обновить"; return toast(r.data.error || "Не удалось обновить", true); }
  btn.textContent = "Перезапуск…";
  // ждём, пока новая версия поднимется на том же адресе, и перезагружаем страницу
  await new Promise(res => setTimeout(res, 2500));
  for (let i = 0; i < 60; i++) {
    try { const x = await fetch("/api/update-check"); if (x.ok && (await x.json()).current === u.latest) return location.reload(); } catch {}
    await new Promise(res => setTimeout(res, 1000));
  }
  toast("Редактор не перезапустился сам — запустите BluePy.exe заново.", true);
}
