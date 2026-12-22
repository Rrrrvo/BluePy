// ---- разметка областей на картинке: поиск предметов, обыск, касания ----
// Область: рамка x, y, w, h в процентах экрана; poly — контур произвольной формы, точки в процентах рамки.
const ZONE_WORD = { find: ["предмет", "предметы", "напр. ключ"], search: ["место", "места", "напр. ящик стола"], touch: ["место", "места", "напр. голова"] };
const zoneClamp = v => Math.max(0, Math.min(100, v));
const zoneR = v => Math.round(v * 100) / 100;
const zonePts = o => o.poly?.length >= 3 ? o.poly.map(([x, y]) => [o.x + x * o.w / 100, o.y + y * o.h / 100])
  : [[o.x, o.y], [o.x + o.w, o.y], [o.x + o.w, o.y + o.h], [o.x, o.y + o.h]];
// контур в процентах экрана → рамка вокруг него и точки внутри рамки
function zoneSetPts(o, pts) {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  o.x = zoneR(Math.min(...xs)); o.y = zoneR(Math.min(...ys));
  o.w = zoneR(Math.max(0.3, Math.max(...xs) - o.x)); o.h = zoneR(Math.max(0.3, Math.max(...ys) - o.y));
  o.poly = pts.map(([x, y]) => [zoneR(zoneClamp((x - o.x) / o.w * 100)), zoneR(zoneClamp((y - o.y) / o.h * 100))]);
}
// линия «от руки» → немного точек (Дуглас — Пекер)
function zoneSimplify(pts, eps) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts.at(-1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let k = 0, max = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], d = L < 1e-6 ? Math.hypot(p[0] - a[0], p[1] - a[1]) : Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / L;
    if (d > max) { max = d; k = i; }
  }
  return max <= eps ? [a, b] : [...zoneSimplify(pts.slice(0, k + 1), eps).slice(0, -1), ...zoneSimplify(pts.slice(k), eps)];
}
const zoneNew = (kind, n) => ({ id: uid("o"), name: `${ZONE_WORD[kind][0]} ${n}`, say: "", item: "", x: 0, y: 0, w: 0, h: 0, img: "" });
const zoneSvg = (pts, cls) => {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
  s.setAttribute("viewBox", "0 0 100 100"); s.setAttribute("preserveAspectRatio", "none"); s.setAttribute("class", cls);
  p.setAttribute("points", pts.map(q => q.join(",")).join(" ")); s.append(p); return s;
};
const zoneOpen = new Set(); // раскрытые строки

// строка области: общая для правой панели и большого окна
function zoneRow(l, o, i, kind, selId, pick) {
  const search = kind === "search", touch = kind === "touch", itemsOn = search && moduleOn("items") && P.items.length;
  const fields = [];
  if (search) fields.push(inp(o, "say", { placeholder: "что видит герой, напр. «Пусто, только старые счета»" }));
  if (itemsOn) fields.push(h("select", { onchange: e => { o.item = e.target.value; changed(true); } },
    h("option", { value: "" }, "— ничего не забрать —"), ...P.items.map(x => h("option", { value: x.id, selected: x.id === o.item }, "найти: " + x.name))));
  if (!touch) fields.push(h("div", { class: "row" }, ...imageField(o, "img", search ? "своя картинка в рамке (необяз.)" : "своя картинка — если её нет на фоне", stem => imgWord(stem))));
  if (search) fields.push(h("label", { class: "chk", title: "Когда игрок нашёл все главные места, обыск сразу заканчивается победой — остальное осматривать уже не нужно" },
    h("input", { type: "checkbox", checked: !!o.key, onchange: e => { o.key = e.target.checked; changed(true); } }), " 🔑 главное — нашёл, и обыск окончен"));
  if (touch) fields.push(...touchFields(o));
  const body = fields.length ? h("div", { class: "z-fields" }, ...fields) : null;
  const open = !touch || zoneOpen.has(o.id);
  return h("div", { class: "z-row" + (o.id === selId ? " sel" : ""), "data-id": o.id, onmousedown: () => pick?.(o.id) },
    h("div", { class: "z-head" }, h("b", {}, String(i + 1)),
      inp(o, "name", { placeholder: { find: "что найти", search: "что это", touch: "место" }[kind] + ", " + ZONE_WORD[kind][2] }),
      touch && !open && o.need ? h("span", { title: "Открывается по условию" }, "🔒") : null,
      touch ? h("button", { class: "mini fixed", title: open ? "Свернуть" : "Настроить", onclick: () => { open ? zoneOpen.delete(o.id) : zoneOpen.add(o.id); changed(true); } }, open ? "▴" : "▾") : null,
      h("button", { class: "mini fixed danger", title: "Удалить", onclick: () => { l.objs.splice(l.objs.indexOf(o), 1); changed(true); } }, "✕")),
    open ? body : null);
}
function touchFields(o) {
  const statRow = (id, val, title) => P.stats.length ? h("label", { class: "field-label" }, title, h("div", { class: "row" },
    h("select", { onchange: e => { o[id] = e.target.value; changed(true); } }, h("option", { value: "" }, "— ничего —"), ...P.stats.map(s => h("option", { value: s.id, selected: s.id === o[id] }, s.name || s.var))),
    o[id] ? inp(o, val, { type: "number", class: "stat-val", placeholder: val === "val" ? "+5" : "-5" }) : null)) : null;
  return [
    h("label", { class: "field-label" }, "Реакция", inp(o, "say", { placeholder: "напр. «Она улыбнулась»" })),
    statRow("stat", "val", "Что меняется"),
    h("label", { class: "field-label" }, "Картинка реакции (необяз., на весь экран)", h("div", { class: "row" }, ...imageField(o, "img", "напр. cg smile", stem => imgWord(stem), "bg"))),
    h("label", { class: "field-label" }, "Звук (необяз.)", audioField(o, "snd", "audio/laugh.ogg")),
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!o.need, onchange: e => {
      if (e.target.checked) o.need = { conds: [{ what: P.stats[0] ? "s:" + P.stats[0].id : "day", op: ">=", val: "" }], join: "and" }; else delete o.need;
      changed(true);
    } }), " 🔒 можно не сразу — только по условию"),
    ...(o.need ? [h("div", { class: "z-need" }, ...ifEditor(o.need, { branches: false, note: " — касание разрешено" }),
      h("label", { class: "field-label" }, "Ответ, пока нельзя", inp(o, "deny", { placeholder: "Пока нельзя" })),
      statRow("dstat", "dval", "Что меняется при отказе"))] : []),
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!o.key, onchange: e => { o.key = e.target.checked; changed(true); } }), " 🔑 цель — коснулся всех целей, и игра пройдена"),
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!o.many, onchange: e => { o.many = e.target.checked; changed(false); } }), " менять стат при каждом касании, а не только в первый раз"),
    h("label", { class: "field-label" }, "Сразу перейти в сцену", sceneSelect(o, "goto", "— остаться в игре —")),
  ];
}

// маленькая картинка в правой панели: посмотреть, выбрать, быстро обвести рамкой
function zoneBlock(l, kind) {
  l.objs ||= [];
  const scr = status.screen || { w: 1280, h: 720 }, url = gameImgUrl(l.bg), W = ZONE_WORD[kind];
  if (!url) return [h("div", { class: "muted", style: "font-size:11px" }, `Выберите картинку — она появится здесь, и на ней можно будет отметить ${W[1]}.`)];
  const stage = h("div", { class: "mg-stage", style: `aspect-ratio:${scr.w} / ${scr.h};background-image:url("${url}")`, title: "Обведите мышкой: нажмите и тяните. Рамку можно перетащить. Точнее и другой формы — в большом окне." });
  const list = h("div", { class: "z-list" });
  let selId = null;
  const mark = () => { stage.querySelectorAll(".mg-box").forEach(b => b.classList.toggle("sel", b.dataset.id === selId)); list.querySelectorAll(".z-row").forEach(b => b.classList.toggle("sel", b.dataset.id === selId)); };
  const draw = () => {
    stage.querySelectorAll(".mg-box").forEach(b => b.remove());
    l.objs.forEach((o, i) => {
      const im = kind !== "touch" && gameImgUrl(o.img), poly = o.poly?.length >= 3;
      stage.append(h("div", { class: "mg-box" + (poly ? " poly" : "") + (o.id === selId ? " sel" : ""), "data-id": o.id,
        style: `left:${o.x}%;top:${o.y}%;width:${o.w}%;height:${o.h}%;${im ? `background-image:url("${im}")` : ""}` }, poly ? zoneSvg(o.poly, "z-poly") : null, h("span", {}, String(i + 1))));
    });
  };
  stage.addEventListener("mousedown", e => {
    if (e.button !== 0) return;
    e.preventDefault();
    const r = stage.getBoundingClientRect(), at = ev => [zoneClamp((ev.clientX - r.left) / r.width * 100), zoneClamp((ev.clientY - r.top) / r.height * 100)];
    const [sx, sy] = at(e), hit = e.target.closest(".mg-box");
    let o = hit ? l.objs.find(x => x.id === hit.dataset.id) : zoneNew(kind, l.objs.length + 1), moved = false;
    const ox = o.x, oy = o.y;
    if (hit) { selId = o.id; mark(); }
    const move = ev => {
      const [x, y] = at(ev); moved = true;
      if (hit) { o.x = zoneR(Math.max(0, Math.min(100 - o.w, ox + x - sx))); o.y = zoneR(Math.max(0, Math.min(100 - o.h, oy + y - sy))); }
      else {
        o.x = zoneR(Math.min(sx, x)); o.y = zoneR(Math.min(sy, y)); o.w = zoneR(Math.abs(x - sx)); o.h = zoneR(Math.abs(y - sy));
        if (!l.objs.includes(o) && o.w > 0.5) { l.objs.push(o); selId = o.id; }
      }
      draw();
    };
    const up = () => {
      window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up);
      if (!hit && l.objs.includes(o) && (o.w < 1.5 || o.h < 1.5)) l.objs.splice(l.objs.indexOf(o), 1);
      if (moved) changed(true);
    };
    window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
  });
  stage.addEventListener("dblclick", () => openZones(l, kind, selId));
  draw();
  l.objs.forEach((o, i) => list.append(zoneRow(l, o, i, kind, selId, id => { selId = id; mark(); })));
  if (!l.objs.length) list.append(h("div", { class: "muted", style: "font-size:11px" }, `Пока ничего не отмечено — обведите ${W[1]} на картинке.`));
  return [stage, h("button", { class: "primary", onclick: () => openZones(l, kind, selId) }, "⛶ Разметить в большом окне"), list];
}

// ---- большое окно разметки ----
let ZED = null; // открытое окно: { sync }
const ZONE_TOOLS = [["sel", "↖ Выбрать", "Двигать области и точки контура (V)"], ["rect", "▭ Рамка", "Нажмите и тяните (R)"],
  ["pen", "✎ По точкам", "Щёлкайте по краю предмета; закрыть контур — щелчок по первой точке, двойной щелчок или Enter (P)"], ["free", "〰 От руки", "Обведите предмет, не отпуская кнопку мыши (F)"]];
function openZones(l, kind, selId = null) {
  const url = gameImgUrl(l.bg); if (!url) return toast("Сначала выберите картинку", true);
  ZED?.close();
  const scr = status.screen || { w: 1280, h: 720 }, W = ZONE_WORD[kind], sceneId = sel;
  let tool = l.objs.length ? "sel" : "rect", zoom = 1, pen = null, hover = null, drag = null;
  const undo = [], snap = () => { undo.push(JSON.stringify(l.objs)); if (undo.length > 60) undo.shift(); };
  const cur = () => l.objs.find(o => o.id === selId);
  const stage = h("div", { class: "z-stage", style: `background-image:url("${url}")` });
  const wrap = h("div", { class: "z-wrap" }, h("div", { class: "z-pad" }, stage));
  const list = h("div", { class: "z-list" }), tools = h("div", { class: "seg wrap" }), hint = h("div", { class: "muted z-hint" }), zoomLbl = h("button", { class: "mini", title: "По размеру окна", onclick: () => setZoom(1) }), act = h("div", { class: "row z-act" });
  const root = h("div", { class: "z-ed", tabindex: "-1" },
    h("div", { class: "z-bar" }, h("b", {}, { find: "Что искать на картинке", search: "Места для обыска", touch: "Места для касаний" }[kind]), tools,
      h("div", { class: "row fixed" }, h("button", { class: "mini", title: "Мельче", onclick: () => setZoom(zoom / 1.25) }, "−"), zoomLbl, h("button", { class: "mini", title: "Крупнее", onclick: () => setZoom(zoom * 1.25) }, "+")),
      h("button", { class: "mini fixed", title: "Ctrl+Z", onclick: () => back() }, "↶ Отменить"),
      h("span", { style: "flex:1" }), h("button", { class: "primary fixed", onclick: () => close() }, "Готово")),
    h("div", { class: "z-main" }, wrap, h("div", { class: "z-side" }, hint, act, list)));
  document.body.append(root);

  const back = () => { if (pen) { pen.pop(); if (!pen.length) pen = null; return draw(); } if (!undo.length) return toast("Отменять нечего"); l.objs.splice(0, Infinity, ...JSON.parse(undo.pop())); changed(true); };
  const close = () => { window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); window.removeEventListener("keydown", keys, true); window.removeEventListener("resize", fit); ro.disconnect(); root.remove(); ZED = null; };
  // размер картинки: вписана в окно, дальше — увеличение
  const fit = () => {
    const bw = wrap.clientWidth - 40, bh = wrap.clientHeight - 40, k = Math.min(bw / scr.w, bh / scr.h) * zoom;
    stage.style.width = Math.max(50, scr.w * k) + "px"; stage.style.height = Math.max(30, scr.h * k) + "px";
    zoomLbl.textContent = Math.round(zoom * 100) + "%";
  };
  const setZoom = (z, ev) => {
    z = Math.max(1, Math.min(8, z)); if (z === zoom) return;
    const r = stage.getBoundingClientRect(), wr = wrap.getBoundingClientRect(), cx = ev ? ev.clientX : wr.left + wr.width / 2, cy = ev ? ev.clientY : wr.top + wr.height / 2;
    const fx = (cx - r.left) / r.width, fy = (cy - r.top) / r.height;
    zoom = z; fit();
    const n = stage.getBoundingClientRect();
    wrap.scrollLeft += n.left + fx * n.width - cx; wrap.scrollTop += n.top + fy * n.height - cy;
  };
  const setTool = t => { tool = t; pen = null; drawTools(); draw(); };
  const drawTools = () => {
    tools.innerHTML = ""; for (const [k, t, tip] of ZONE_TOOLS) tools.append(h("button", { class: tool === k ? "on" : "", title: tip, onclick: () => setTool(k) }, t));
    stage.dataset.tool = tool;
    hint.textContent = { sel: "Тяните область, чтобы сдвинуть. Точки по краям меняют форму; двойной щелчок по точке убирает её. Колесо мыши — масштаб.", rect: `Нажмите и тяните — получится рамка.`,
      pen: "Щёлкайте по краю. Закрыть контур: щелчок по первой точке, двойной щелчок или Enter. Esc — отменить.", free: "Обведите, не отпуская кнопку мыши, — контур замкнётся сам." }[tool];
  };
  const drawAct = () => {
    act.innerHTML = ""; const o = cur(); if (!o) return;
    const poly = o.poly?.length >= 3;
    act.append(h("b", {}, `${l.objs.indexOf(o) + 1}. ${o.name || W[0]}`),
      h("button", { class: "mini fixed", title: poly ? "Область станет прямоугольной" : "Появятся точки, которые можно двигать", onclick: () => { snap(); if (poly) delete o.poly; else o.poly = [[0, 0], [50, 0], [100, 0], [100, 50], [100, 100], [50, 100], [0, 100], [0, 50]]; changed(true); } }, poly ? "▭ Сделать рамкой" : "✎ Сделать контуром"),
      h("button", { class: "mini fixed danger", title: "Delete", onclick: () => del() }, "Удалить"));
  };
  const del = () => { const o = cur(); if (!o) return; snap(); l.objs.splice(l.objs.indexOf(o), 1); selId = null; changed(true); };
  const dot = (x, y, cls, data) => h("i", { class: "z-dot " + cls, style: `left:${x}%;top:${y}%`, ...data });
  const draw = () => {
    stage.innerHTML = "";
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 100 100"); svg.setAttribute("preserveAspectRatio", "none"); svg.setAttribute("class", "z-svg");
    const shape = (tag, pts, cls, id) => { const p = document.createElementNS("http://www.w3.org/2000/svg", tag); p.setAttribute("points", pts.map(q => q.join(",")).join(" ")); p.setAttribute("class", cls); if (id) p.dataset.id = id; svg.append(p); };
    l.objs.forEach(o => {
      const im = kind !== "touch" && gameImgUrl(o.img);
      if (im) stage.append(h("div", { class: "z-img", style: `left:${o.x}%;top:${o.y}%;width:${o.w}%;height:${o.h}%;background-image:url("${im}")` }));
      shape("polygon", zonePts(o), "z-zone" + (o.id === selId ? " sel" : ""), o.id);
    });
    if (pen) { shape("polyline", hover ? [...pen, hover] : pen, "z-pen"); }
    if (drag?.mode === "free") shape("polyline", drag.pts, "z-pen");
    stage.append(svg);
    l.objs.forEach((o, i) => stage.append(h("span", { class: "z-num" + (o.id === selId ? " sel" : ""), style: `left:${o.x}%;top:${o.y}%` }, `${i + 1}${o.name ? " " + o.name : ""}`)));
    const o = tool === "sel" && cur();
    if (o && o.poly?.length >= 3) {
      const pts = zonePts(o);
      pts.forEach((p, k) => { const q = pts[(k + 1) % pts.length]; stage.append(dot((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, "mid", { "data-mid": k, title: "Потяните — появится новая точка" })); });
      pts.forEach((p, k) => stage.append(dot(p[0], p[1], "pt", { "data-pt": k, title: "Тяните; двойной щелчок — убрать точку" })));
    } else if (o) for (const [hx, hy] of [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]]) stage.append(dot(o.x + o.w * hx, o.y + o.h * hy, "pt", { "data-h": hx + "," + hy }));
    if (pen) pen.forEach((p, k) => stage.append(dot(p[0], p[1], k ? "pt" : "pt first", k ? {} : { title: "Замкнуть контур" })));
  };
  const drawList = () => {
    list.innerHTML = "";
    if (!l.objs.length) list.append(h("div", { class: "muted" }, `Пока пусто. Обведите на картинке ${W[1]}.`));
    l.objs.forEach((o, i) => list.append(zoneRow(l, o, i, kind, selId, id => { if (id !== selId) { selId = id; draw(); drawAct(); mark(); } })));
  };
  const mark = scroll => list.querySelectorAll(".z-row").forEach(r => { const on = r.dataset.id === selId; r.classList.toggle("sel", on); if (on && scroll) r.scrollIntoView({ block: "nearest" }); });
  const pick = id => { selId = id; draw(); drawAct(); mark(true); };
  const at = ev => { const r = stage.getBoundingClientRect(); return [zoneClamp((ev.clientX - r.left) / r.width * 100), zoneClamp((ev.clientY - r.top) / r.height * 100)]; };
  const near = (a, b, px = 9) => { const r = stage.getBoundingClientRect(); return Math.hypot((a[0] - b[0]) * r.width, (a[1] - b[1]) * r.height) / 100 < px; };
  const add = pts => { // новая область по контуру
    snap(); const o = zoneNew(kind, l.objs.length + 1); zoneSetPts(o, pts); l.objs.push(o); if (kind === "touch") zoneOpen.add(o.id); selId = o.id; tool = "sel"; drawTools(); changed(true); mark(true);
  };
  const endPen = () => { const p = pen; pen = hover = null; if (p && p.length >= 3) add(p); else { draw(); if (p) toast("Нужно хотя бы три точки"); } };
  stage.addEventListener("mousedown", e => {
    if (e.button !== 0) return;
    e.preventDefault(); document.activeElement?.blur?.(); root.focus();
    const p = at(e), t = e.target, o = cur();
    if (tool === "pen") {
      if (pen && pen.length >= 3 && near(p, pen[0], 12)) return endPen();
      if (pen && near(p, pen.at(-1), 3)) return; // второй щелчок двойного
      (pen ||= []).push(p); hover = p; return draw();
    }
    if (tool === "free") drag = { mode: "free", pts: [p] };
    else if (tool === "rect") drag = { mode: "rect", s: p, o: null };
    else if (t.dataset.pt != null) { drag = { mode: "pt", k: Number(t.dataset.pt), pts: zonePts(o) }; }
    else if (t.dataset.mid != null) { const k = Number(t.dataset.mid) + 1, pts = zonePts(o); snap(); pts.splice(k, 0, p); zoneSetPts(o, pts); drag = { mode: "pt", k, pts, snapped: true, moved: true }; draw(); }
    else if (t.dataset.h) drag = { mode: "size", h: t.dataset.h.split(",").map(Number), b: [o.x, o.y, o.x + o.w, o.y + o.h] };
    else if (t.dataset.id) { if (t.dataset.id !== selId) pick(t.dataset.id); const z = cur(); drag = { mode: "move", s: p, x: z.x, y: z.y }; }
    else { selId = null; draw(); drawAct(); mark(); }
  });
  const move = e => {
    if (!root.isConnected) return;
    if (tool === "pen" && pen && !drag) { hover = at(e); return draw(); }
    if (!drag) return;
    const p = at(e), o = cur();
    if (["pt", "move", "size"].includes(drag.mode) && !drag.snapped) { snap(); drag.snapped = true; }
    drag.moved = true;
    if (drag.mode === "free") { if (!near(p, drag.pts.at(-1), 3)) drag.pts.push(p); }
    else if (drag.mode === "rect") {
      if (!drag.o) { snap(); drag.o = zoneNew(kind, l.objs.length + 1); l.objs.push(drag.o); selId = drag.o.id; }
      Object.assign(drag.o, { x: zoneR(Math.min(p[0], drag.s[0])), y: zoneR(Math.min(p[1], drag.s[1])), w: zoneR(Math.abs(p[0] - drag.s[0])), h: zoneR(Math.abs(p[1] - drag.s[1])) });
    } else if (drag.mode === "pt") { drag.pts[drag.k] = p; zoneSetPts(o, drag.pts); }
    else if (drag.mode === "move") { o.x = zoneR(Math.max(0, Math.min(100 - o.w, drag.x + p[0] - drag.s[0]))); o.y = zoneR(Math.max(0, Math.min(100 - o.h, drag.y + p[1] - drag.s[1]))); }
    else if (drag.mode === "size") {
      let [x1, y1, x2, y2] = drag.b; const [hx, hy] = drag.h;
      if (hx === 0) x1 = Math.min(p[0], x2 - 0.5); if (hx === 1) x2 = Math.max(p[0], x1 + 0.5); if (hy === 0) y1 = Math.min(p[1], y2 - 0.5); if (hy === 1) y2 = Math.max(p[1], y1 + 0.5);
      Object.assign(o, { x: zoneR(x1), y: zoneR(y1), w: zoneR(x2 - x1), h: zoneR(y2 - y1) });
    }
    draw();
  };
  const up = () => {
    if (!drag) return;
    const d = drag; drag = null;
    if (d.mode === "free") { const r = stage.getBoundingClientRect(), pts = zoneSimplify(d.pts, 250 / r.width); const w = Math.max(...pts.map(q => q[0])) - Math.min(...pts.map(q => q[0])); if (pts.length >= 3 && w > 0.5) return add(pts); return draw(); }
    if (d.mode === "rect") {
      if (!d.o) return;
      if (d.o.w < 0.6 || d.o.h < 0.6) { l.objs.splice(l.objs.indexOf(d.o), 1); undo.pop(); selId = null; return draw(); }
      if (kind === "touch") zoneOpen.add(d.o.id);
      tool = "sel"; drawTools(); changed(true); return mark(true);
    }
    if (d.moved) changed(true);
  };
  stage.addEventListener("dblclick", e => {
    if (tool === "pen") return endPen();
    const o = cur(), k = e.target.dataset?.pt;
    if (k != null && o) { const pts = zonePts(o); if (pts.length <= 3) return toast("У контура должно остаться хотя бы три точки"); snap(); pts.splice(Number(k), 1); zoneSetPts(o, pts); changed(true); }
  });
  wrap.addEventListener("wheel", e => { e.preventDefault(); setZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e); }, { passive: false });
  window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
  const keys = e => {
    if (!root.isConnected) return;
    if (!$("#modal").classList.contains("hidden")) return; // поверх открыто другое окно
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && root.contains(e.target);
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.key === "Escape") { stop(); if (typing) return e.target.blur(); if (pen) { pen = null; return draw(); } return close(); }
    if (typing) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === "KeyZ") { stop(); return back(); }
    if ((e.ctrlKey || e.metaKey) && (e.code === "KeyY" || e.code === "KeyZ")) return stop(); // общая отмена не должна трогать сцену под окном
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Enter" && pen) { stop(); return endPen(); }
    if (e.key === "Delete" || e.key === "Backspace") { stop(); return pen ? back() : del(); }
    const t = { KeyV: "sel", KeyR: "rect", KeyP: "pen", KeyF: "free" }[e.code]; if (t) { stop(); return setTool(t); }
    const o = cur(), d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (o && d) { stop(); snap(); const k = e.shiftKey ? 1 : 0.1; o.x = zoneR(Math.max(0, Math.min(100 - o.w, o.x + d[0] * k))); o.y = zoneR(Math.max(0, Math.min(100 - o.h, o.y + d[1] * k))); draw(); changed(false); }
  };
  window.addEventListener("keydown", keys, true);
  window.addEventListener("resize", fit);
  const ro = new ResizeObserver(fit); ro.observe(wrap);
  // данные поменялись снаружи (загрузили картинку, откатили проект): перечитываем или закрываемся
  ZED = { close, sync: () => {
    if (!scene(sceneId)?.lines.includes(l)) return ZED.close();
    if (!cur()) selId = null;
    draw(); drawList(); drawAct();
  } };
  drawTools(); drawList(); drawAct(); fit(); draw(); if (selId) mark(true); root.focus();
}

// ================= взлом, поиск волны, кликер, касания: настройки =================
// готовая трудность: просто подставляет числа, дальше их можно менять
const hardSeg = (l, sets) => {
  const same = (v, i) => Object.entries(v).every(([k, x]) => String(l[k] ?? "") === "" ? i === 1 || x === false : String(l[k]) === String(x)); // пустые поля — это «средне»
  return h("label", { class: "field-label" }, "Сложность (подставит числа ниже)", h("div", { class: "seg wrap" }, ...["легко", "средне", "сложно"].map((t, i) =>
    h("button", { class: same(sets[i], i) ? "on" : "", onclick: () => { Object.assign(l, sets[i]); changed(true); } }, t))));
};
const numF = (l, key, label, ph, attrs = {}) => h("label", { title: attrs.title || null }, label, inp(l, key, { type: "number", min: "0", placeholder: ph, ...attrs }));
const chkF = (l, key, text, def = false) => h("label", { class: "chk" }, h("input", { type: "checkbox", checked: def ? l[key] !== false : !!l[key], onchange: e => { l[key] = e.target.checked; changed(true); } }), " " + text);
const kindSeg = (l, list, icons) => { const cur = list.some(x => x[0] === l.type2) ? l.type2 : list[0][0]; return h("div", { class: "seg wrap" }, ...list.map(([v, t]) => h("button", { class: cur === v ? "on" : "", onclick: () => { l.type2 = v; changed(true); } }, icons[v] + " " + t))); };
// условие входа: не выполнено — игра даже не начнётся
function needBlock(l, title, ph) {
  return [
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!l.need, onchange: e => {
      if (e.target.checked) l.need = { conds: [{ what: moduleOn("items") && P.items[0] ? "i:" + P.items[0].id : P.stats[0] ? "s:" + P.stats[0].id : "day", op: ">=", val: moduleOn("items") && P.items[0] ? "1" : "" }], join: "and" }; else delete l.need;
      changed(true);
    } }), h("span", {}, " " + title, h("small", {}, " без галочки попробовать может любой"))),
    l.need ? h("div", { class: "z-need" }, ...ifEditor(l.need, { branches: false, note: " — игра начинается" })) : null,
    l.need || (l.kind === "lock" && l.pickItem && l.type2 !== "term") || (l.kind === "cook" && l.ings?.some(q => q.item && l.steps?.some(s => s.ing === q.id))) ? h("div", { class: "z-need" },
      h("label", { class: "field-label" }, "Если не выполнено — сказать", inp(l, "needText", { placeholder: ph })),
      h("label", { class: "field-label" }, "…и перейти в", sceneSelect(l, "needTo", "— продолжить эту сцену —"))) : null];
}
const soundF = l => chkF(l, "sound", "звуки (щелчки, помехи) — готовые, добавятся сами", true);

function lockFields(l) {
  const t = VNGen.HACK_KINDS.some(k => k[0] === l.type2) ? l.type2 : "round", out = [kindSeg(l, VNGen.HACK_KINDS, { round: "◎", pins: "┃", term: "🖥" })];
  const grid = (...f) => h("div", { class: "grid-fields", style: "grid-template-columns:1fr 1fr 1fr" }, ...f);
  const limit = () => numF(l, "limit", "Время, с", "без лимита"), picks = () => l.pickItem && moduleOn("items") ? h("label", {}, "Отмычек", h("div", { class: "muted", style: "padding:6px 0" }, "сколько в сумке")) : numF(l, "picks", "Отмычек", "3", { title: "0 — сколько угодно" });
  if (t === "round") {
    const tol = Math.max(2, Math.min(60, Number(l.tol) || 14)), A = a => { const r = (a - 90) * Math.PI / 180; return `${100 + 88 * Math.cos(r)} ${100 + 88 * Math.sin(r)}`; };
    const pic = h("div", { class: "mg-arc", title: "Зелёное — где замок поддаётся. В игре место каждый раз новое." });
    pic.innerHTML = `<svg viewBox="0 0 200 104"><path d="M ${A(-90)} A 88 88 0 0 1 ${A(90)} Z" fill="#2a2d38"/><path d="M 100 100 L ${A(35 - tol / 2)} A 88 88 0 0 1 ${A(35 + tol / 2)} Z" fill="#6fd19a"/><circle cx="100" cy="100" r="14" fill="#b08a45"/><path d="M 100 100 L ${A(-20).split(" ").map(Number).map((v, i) => i ? v * 0.9 + 10 : v * 0.9 + 10).join(" ")}" stroke="#dfe4ee" stroke-width="3"/></svg>`;
    out.push(pic, hardSeg(l, [{ tol: 24, picks: 5, hard: 1.2 }, { tol: 14, picks: 3, hard: 0.8 }, { tol: 6, picks: 2, hard: 0.5 }]),
      grid(numF(l, "tol", "Зона, °", "14", { min: "2", max: "60", title: "Из 180°. Чем меньше, тем точнее надо попасть", onchange: () => changed(true) }), numF(l, "hard", "Прочность, с", "0.8", { min: "0.1", step: "0.1", title: "Сколько секунд отмычка держится, если поворачивать не там" }), picks(), limit()));
  } else if (t === "pins") {
    out.push(hardSeg(l, [{ pins: 3, window: 550, picks: 5, drop: false }, { pins: 4, window: 350, picks: 3, drop: false }, { pins: 6, window: 200, picks: 2, drop: true }]),
      grid(numF(l, "pins", "Штифтов", "4", { min: "1", max: "8" }), numF(l, "window", "Наверху, мс", "350", { min: "80", max: "2000", step: "10", title: "Сколько штифт висит наверху — за это время его надо закрепить" }), picks(), limit()),
      chkF(l, "drop", "сломал отмычку — падает и один уже закреплённый штифт"));
  } else {
    const w = VNGen.hackWords(l), own = !!(String(l.pw || "").trim() || String(l.words || "").trim());
    out.push(hardSeg(l, [{ wcount: 6, tries: 5, helps: 2 }, { wcount: 10, tries: 4, helps: 0 }, { wcount: 16, tries: 3, helps: 0 }]),
      grid(numF(l, "wcount", "Слов на экране", "10", { min: "3", max: "16", onchange: () => changed(true) }), own ? h("label", {}, "Букв в слове", h("div", { class: "muted", style: "padding:6px 0" }, `${w.len} (по словам)`)) : numF(l, "wlen", "Букв в слове", "6", { min: "4", max: "8", onchange: () => changed(true) }),
        numF(l, "tries", "Попыток", "4", { title: "0 — сколько угодно" }), numF(l, "helps", "Подсказок", "0", { title: "Кнопка «Убрать неверное слово»" }), limit()),
      own ? null : h("label", { class: "field-label" }, "Язык слов", h("div", { class: "seg" }, ...VNGen.HACK_LANGS.map(([v, n]) => h("button", { class: (l.lang || "ru") === v ? "on" : "", onclick: () => { l.lang = v; changed(true); } }, n)))),
      h("label", { class: "field-label" }, "Свой пароль (пусто — случайное слово)", inp(l, "pw", { placeholder: "напр. ФЕНИКС", onchange: () => changed(true) })),
      h("label", { class: "field-label" }, "Свои слова (через пробел или с новой строки)", h("textarea", { rows: 2, placeholder: "пусто — готовые слова", oninput: e => { l.words = e.target.value; changed(false); }, onchange: () => changed(true) }, l.words || "")),
      h("div", { class: w.total < 2 ? "mg-warn" : "muted", style: "font-size:11px" }, w.total < 2 ? `Для слова из ${w.len} букв нет других слов такой же длины — впишите их в «Свои слова».` :
        `На экране будет ${w.total} слов по ${w.len} букв: ${[w.pw, ...w.mine, ...w.dict].filter(Boolean).slice(0, 4).join(", ")}…` + (w.skipped.length ? ` Не подошли по длине: ${w.skipped.slice(0, 5).join(", ")}.` : "")));
  }
  if (t !== "term" && moduleOn("items") && P.items.length) out.push(h("label", { class: "field-label" }, "Отмычки брать из сумки (ломаются и тратятся; нет ни одной — взлом не начнётся)",
    h("select", { onchange: e => { l.pickItem = e.target.value; changed(true); } }, h("option", { value: "" }, "— нет, просто число попыток —"), ...P.items.map(x => h("option", { value: x.id, selected: x.id === l.pickItem }, x.name)))));
  out.push(...needBlock(l, "🔑 Условие взлома", "напр. Тут нужна отмычка."), soundF(l));
  if (t === "round") out.push(h("details", { class: "z-more" }, h("summary", {}, "Свои картинки замка"), h("div", { class: "muted", style: "font-size:11px" }, "Квадратные, скважина ровно в центре. Отмычка нарисована вертикально, остриём в центр."),
    ...[["imgPlate", "Корпус"], ["imgCore", "Поворотная часть"], ["imgPick", "Отмычка"]].map(([k, n]) => h("label", { class: "field-label" }, n, h("div", { class: "row" }, ...imageField(l, k, "пусто — нарисованная", stem => imgWord(stem)))))));
  out.push(mgBgField(l), mgNote({ round: "Игрок ставит отмычку под углом и поворачивает замок. Чем ближе к нужному месту, тем дальше он поворачивается; не там — отмычка дрожит и ломается.",
    pins: "Игрок подбрасывает штифт и закрепляет его, пока он наверху. Нажал рано или поздно — отмычка ломается.", term: "Игрок выбирает слово, терминал отвечает, сколько букв стоит на своих местах. По этим ответам и находят пароль." }[t]));
  return out;
}
function radioFields(l) {
  const sig = l.type2 === "signal", grid = (...f) => h("div", { class: "grid-fields", style: "grid-template-columns:1fr 1fr 1fr" }, ...f);
  l.stations ||= [];
  return [
    kindSeg(l, VNGen.RADIO_KINDS, { dial: "📻", signal: "〰" }),
    h("label", { class: "field-label" }, "Что услышит или прочитает игрок, поймав волну", h("textarea", { rows: 2, class: "spell", placeholder: "напр. Говорит маяк. Встречаемся в полночь у старой пристани.", oninput: e => { l.text = e.target.value; changed(false); } }, l.text || "")),
    h("label", { class: "field-label" }, "Голос или музыка на волне (необяз.) — проступает сквозь помехи", audioField(l, "voice", "voice/radio.ogg", "voice")),
    sig ? hardSeg(l, [{ tolp: 10, phase: false, jitter: 0 }, { tolp: 6, phase: false, jitter: 15 }, { tolp: 4, phase: true, jitter: 30 }]) : hardSeg(l, [{ tolf: 0.6, hold: 1 }, { tolf: 0.3, hold: 1 }, { tolf: 0.1, hold: 2 }]),
    sig ? grid(numF(l, "tolp", "Точность, %", "6", { min: "1", max: "30", title: "На сколько волна может отличаться. Меньше — труднее" }), numF(l, "jitter", "Дрожь, %", "0", { max: "100", title: "Помехи на образце" }), numF(l, "hold", "Удержать, с", "1", { step: "0.5" }), numF(l, "limit", "Время, с", "без лимита"))
      : grid(numF(l, "freq", "Частота", "случайная", { min: "88", max: "108", step: "0.1", title: "От 88 до 108. Пусто — каждый раз новая" }), numF(l, "tolf", "Точность, ±", "0.3", { min: "0.1", max: "3", step: "0.1", title: "Ширина волны на шкале. Меньше — труднее" }), numF(l, "hold", "Удержать, с", "1", { step: "0.5" }), numF(l, "limit", "Время, с", "без лимита")),
    sig ? chkF(l, "phase", "третья ручка — сдвиг волны (сложнее)") : null,
    sig ? null : h("div", { class: "field-label" }, "Другие станции на шкале (необяз.) — их слышно, но победы они не дают"),
    ...(sig ? [] : l.stations.map((q, i) => h("div", { class: "z-row" }, h("div", { class: "row" }, inp(q, "freq", { type: "number", min: "88", max: "108", step: "0.1", class: "stat-val", placeholder: "91.5" }), inp(q, "text", { placeholder: "напр. ♪ музыка по заявкам ♪" }),
      h("button", { class: "mini fixed danger", title: "Удалить станцию", onclick: () => { l.stations.splice(i, 1); changed(true); } }, "✕")), audioField(q, "voice", "звук станции (необяз.)")))),
    sig ? null : h("button", { class: "mini", onclick: () => { l.stations.push({ freq: "", text: "", voice: "" }); changed(true); } }, "+ станция"),
    ...needBlock(l, "🔑 Условие: есть приёмник, батарейки…", "напр. Приёмник молчит — нужны батарейки."), soundF(l), mgBgField(l),
    mgNote(sig ? "На экране две волны: серая — образец, жёлтая — игрока. Он крутит высоту и частоту, пока волны не совпадут, и текст проступает из шума." : "Игрок крутит шкалу; чем ближе волна, тем слабее шум и тем больше букв видно. Поймал и удержал — текст виден целиком, появляется кнопка «Дальше».")];
}
function mashFields(l) {
  const n = Math.max(1, Number(l.n) || 25), dec = Math.max(0, String(l.decay ?? "") === "" ? 12 : Number(l.decay)), lim = String(l.limit ?? "") === "" ? 10 : Number(l.limit), st = Math.max(0, Number(l.start) || 0);
  const need = lim > 0 ? Math.ceil(n * (1 - st / 100 + dec / 100 * lim) / lim * 10) / 10 : null, min = Math.round(n * dec / 100 * 10) / 10;
  const re = { onchange: () => changed(true) };
  return [
    hardSeg(l, [{ n: 15, decay: 8, limit: 12 }, { n: 25, decay: 12, limit: 10 }, { n: 40, decay: 15, limit: 10 }]),
    h("div", { class: "grid-fields", style: "grid-template-columns:1fr 1fr" },
      numF(l, "n", "Кликов до полной шкалы", "25", { min: "1", max: "300", ...re }), numF(l, "decay", "Шкала убывает, % в секунду", "12", { max: "200", ...re }),
      numF(l, "limit", "Время, с", "10", { title: "0 — без лимита", ...re }), numF(l, "start", "Шкала в начале, %", "0", { max: "90", title: "Больше нуля — «перетягивание»: шкала упала до нуля, и это проигрыш", ...re })),
    h("div", { class: (need || min) > 9 ? "mg-warn" : "muted", style: "font-size:11px" }, need ? `Нужно примерно ${need} клика в секунду.` : `Нужно больше ${min} кликов в секунду.`, " Обычный игрок делает 5–6, быстрый — 8–9.",
      st > 0 ? " Шкала в начале не пустая: если она упадёт до нуля — проигрыш (драка, перетягивание каната)." : ""),
    h("label", { class: "field-label" }, "По чему кликают (картинка, необяз.)", h("div", { class: "row" }, ...imageField(l, "img", "пусто — большая кнопка", stem => imgWord(stem), "sprite", true))),
    l.img ? null : h("label", { class: "field-label" }, "Надпись на кнопке", inp(l, "word", { placeholder: "Жми!" })),
    soundF(l), mgBgField(l), mgNote("Мышь, палец, пробел или Enter. Выбить дверь, вырваться, не уснуть, поднять тяжесть.")];
}
function stalkFields(l) {
  const sneak = l.type2 === "sneak", re = { onchange: () => changed(true) }, V = (k, d) => String(l[k] ?? "") === "" || isNaN(Number(l[k])) ? d : Number(l[k]);
  const every = V("every", 3), look = V("look", 1.5), secs = V("secs", 12), turns = Math.max(1, Math.round(secs / Math.max(0.5, every)));
  return [kindSeg(l, [["follow", "Идти следом"], ["sneak", "Подкрасться"]], { follow: "🚶", sneak: "🤫" }),
    h("div", { class: "muted", style: "font-size:11px" }, sneak ? "Цель стоит на месте и время от времени оборачивается. Дошёл до неё — победа." : "Цель идёт вперёд и иногда оборачивается. Довёл её до конца пути — победа."),
    hardSeg(l, [{ secs: 10, every: 4, warn: 900, look: 1.2, mistakes: 3, feint: false }, { secs: 12, every: 3, warn: 600, look: 1.5, mistakes: 2, feint: false }, { secs: 18, every: 2.2, warn: 380, look: 1.8, mistakes: 1, feint: true }]),
    h("div", { class: "grid-fields", style: "grid-template-columns:1fr 1fr" },
      numF(l, "secs", "Длина пути, с", "12", { min: "3", max: "120", title: "Сколько секунд идти, если не останавливаться", ...re }), numF(l, "every", "Поворот раз в, с", "3", { min: "0.5", max: "30", step: "0.1", title: "Примерно: каждый раз чуть по-разному", ...re }),
      numF(l, "warn", "Предупреждение, мс", "600", { min: "100", max: "5000", step: "10", title: "Сколько висит «?» перед тем, как цель обернётся: за это время надо замереть" }), numF(l, "look", "Смотрит, с", "1.5", { min: "0.3", max: "10", step: "0.1", ...re }),
      numF(l, "mistakes", "Можно попасться раз", "2", { title: "0 — первый же раз проигрыш" }), numF(l, "limit", "Время, с", "без лимита")),
    h("div", { class: V("warn", 600) < 300 ? "mg-warn" : "muted", style: "font-size:11px" }, `Игра займёт примерно ${Math.round(secs + turns * (look + V("warn", 600) / 1000))} с, поворотов цели — около ${turns}.`, V("warn", 600) < 300 ? " Предупреждение очень короткое: обычному человеку нужно около 300 мс, чтобы среагировать." : ""),
    sneak ? null : chkF(l, "lag", "можно отстать: цель ушла далеко — проигрыш", true),
    chkF(l, "feint", "иногда только делает вид, что оборачивается"),
    h("label", { class: "field-label" }, "Картинка цели (необяз.)", h("div", { class: "row" }, ...imageField(l, "imgFace", "пусто — человек в шляпе", stem => imgWord(stem), "sprite", true))),
    l.imgFace ? h("label", { class: "field-label" }, "Она же со спины (необяз.)", h("div", { class: "row" }, ...imageField(l, "imgBack", "пусто — тёмный силуэт", stem => imgWord(stem), "sprite", true))) : null,
    l.imgFace ? chkF(l, "half", "спрайт по пояс — прижать к низу экрана") : null,
    soundF(l), mgBgField(l), mgNote("Мышь, палец, пробел, Enter или W: держать — идти, отпустить — замереть.")];
}
function touchGameFields(l) {
  return [
    h("label", { class: "field-label" }, "Картинка, которой касаются", h("div", { class: "row" }, ...imageField(l, "bg", "напр. cg cat", stem => "bg " + imgWord(stem), "bg", true))),
    ...zoneBlock(l, "touch"),
    h("label", { class: "field-label" }, "Как показать места игроку", h("div", { class: "seg wrap" }, ...[["hover", "подсветка под мышью"], ["dots", "точки"], ["none", "никак — ищет сам"]].map(([v, t]) => h("button", { class: (l.show || "hover") === v ? "on" : "", onclick: () => { l.show = v; changed(true); } }, t)))),
    h("div", { class: "muted", style: "font-size:11px" }, l.show === "dots" ? "Жёлтая точка — можно, серая — ещё нельзя, зелёная — уже касались." : l.show === "none" ? "Подсказок нет, игрок пробует наугад." : "На телефоне мыши нет — там лучше «точки»."),
    h("div", { class: "grid-fields", style: "grid-template-columns:1fr 1fr" },
      h("label", {}, "Кто отвечает", h("select", { onchange: e => { l.who = e.target.value; changed(false); } }, h("option", { value: "" }, "— без имени —"), ...P.characters.map(c => h("option", { value: c.id, selected: c.id === l.who }, c.name)))),
      numF(l, "mistakes", "Отказов можно", "сколько угодно", { title: "Сколько раз можно тронуть там, где ещё нельзя. Больше — проигрыш" })),
    chkF(l, "live", "в игре остаётся текущая сцена, а эта картинка — только для разметки"),
    mgNote(l.objs.some(o => o.key) ? "Победа — когда игрок коснулся всех целей 🔑." : "Целей 🔑 нет: игрок касается сколько хочет и сам жмёт «Закончить» — это победа.")];
}
