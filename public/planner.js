// ================= календарь событий и карта отношений =================

// ---------- 📅 календарь: дни × время суток ----------
const calState = { from: null, days: 14, show: { chars: true, events: true, locs: true } };
function calItems() {
  const items = [];
  for (const c of P.characters) for (const e of c.schedule || []) {
    const m = mapOf(e.map), loc = m && (m.locations || []).find(l => l.id === e.loc);
    items.push({ kind: "chars", who: c.id, text: `${c.name}${loc ? " — " + loc.name : ""}`, color: c.color, periods: e.periods, weekdays: e.weekdays, cond: e.cond,
      go: () => { charsState.sel = c.id; charsState.tab = "sched"; setView("chars"); } });
  }
  for (const m of P.maps || []) {
    const evs = [...(m.events || []).map(ev => ({ ev, where: m.name, loc: null })), ...(m.locations || []).flatMap(l => (l.events || []).map(ev => ({ ev, where: l.name, loc: l, w: l.evPick === "weight" })))];
    for (const { ev, where, loc, w } of evs) {
      const tag = [w ? `вес ${ev.weight ?? 1}` : ev.chance !== "" && ev.chance != null && Number(ev.chance) < 100 ? `${ev.chance}%` : "", ev.once ? "1×" : ""].filter(Boolean).join(", ");
      items.push({ kind: "events", text: `⚡ ${ev.name || "событие"} · ${where}${tag ? ` (${tag})` : ""}`, periods: ev.periods, weekdays: ev.weekdays, dayFrom: ev.dayFrom, dayTo: ev.dayTo, cond: ev.cond,
        go: () => { mapsState.sel = m.id; mapsState.loc = loc ? loc.id : null; setView("maps"); } });
    }
    for (const l of m.locations || []) if ((l.periods || []).length)
      items.push({ kind: "locs", text: `🔓 ${l.name}`, periods: l.periods, cond: l.cond, go: () => { mapsState.sel = m.id; mapsState.loc = l.id; setView("maps"); } });
  }
  return items;
}
const condDays = c => {
  // из условия вида vne_day >= 3 / vne_day == 5 вытаскиваем ограничения по дням, остальное — «?»
  const r = { min: -Infinity, max: Infinity, other: false };
  const src = String(c || "").trim(); if (!src) return r;
  const rest = src.replace(/vne_day\s*(>=|>|<=|<|==)\s*(\d+)/g, (_, op, n) => {
    n = Number(n);
    if (op === ">=") r.min = Math.max(r.min, n); if (op === ">") r.min = Math.max(r.min, n + 1);
    if (op === "<=") r.max = Math.min(r.max, n); if (op === "<") r.max = Math.min(r.max, n - 1);
    if (op === "==") { r.min = Math.max(r.min, n); r.max = Math.min(r.max, n); }
    return "";
  }).replace(/\b(and|&&)\b|[()\s]/g, "");
  r.other = !!rest;
  return r;
};
function renderCalendar() {
  const root = $("#view-calendar"); const st = root.scrollTop; root.innerHTML = "";
  const cal = calendarOf();
  const periods = cal.periods.length ? cal.periods : ["весь день"];
  const from = Math.max(1, Number(calState.from ?? cal.startDay ?? 1) || 1), n = Math.max(1, Math.min(60, Number(calState.days) || 14));
  const wdOf = d => cal.weekdays.length ? ((d - 1 + Number(cal.startWeekday || 0)) % cal.weekdays.length) : -1;
  const items = calItems().filter(it => calState.show[it.kind]);
  const fits = (it, d, p) => {
    if ((it.periods || []).length && cal.periods.length && !it.periods.map(Number).includes(p)) return false;
    if ((it.weekdays || []).length && wdOf(d) >= 0 && !it.weekdays.map(Number).includes(wdOf(d))) return false;
    if (it.dayFrom !== "" && it.dayFrom != null && d < Number(it.dayFrom)) return false;
    if (it.dayTo !== "" && it.dayTo != null && d > Number(it.dayTo)) return false;
    const cd = condDays(it.cond); if (d < cd.min || d > cd.max) return false;
    return true;
  };
  const head = h("tr", {}, h("th", {}, "День"), ...periods.map(p => h("th", {}, p)));
  const rows = [];
  let empty = 0, clashes = 0;
  for (let d = from; d < from + n; d++) {
    const wd = wdOf(d);
    const tds = periods.map((_, p) => {
      const here = items.filter(it => fits(it, d, p));
      const byChar = {};
      for (const it of here) if (it.kind === "chars") (byChar[it.who] ||= []).push(it);
      const clash = Object.values(byChar).filter(a => a.length > 1);
      if (!here.length) empty++;
      if (clash.length) clashes++;
      return h("td", { class: (here.length ? "" : "cal-empty") + (clash.length ? " cal-clash" : "") },
        ...here.map(it => h("div", { class: "cal-it cal-" + it.kind, style: it.color ? `border-left-color:${it.color}` : "", title: (it.cond ? "Условие: " + it.cond + "\n" : "") + "Клик — открыть", onclick: it.go },
          it.text, condDays(it.cond).other ? h("span", { class: "cal-q", title: "Есть условие: " + it.cond }, " ?") : null)),
        clash.length ? h("div", { class: "cal-warn" }, "⚠ " + clash.map(a => P.characters.find(c => c.id === a[0].who)?.name).join(", ") + " — в двух местах сразу") : null);
    });
    rows.push(h("tr", {}, h("th", { class: "cal-day" }, `${d}`, wd >= 0 ? h("div", { class: "muted" }, cal.weekdays[wd]) : null), ...tds));
  }
  const chk = (k, t) => h("label", { class: "chk fixed" }, h("input", { type: "checkbox", checked: calState.show[k], onchange: e => { calState.show[k] = e.target.checked; renderCalendar(); } }), " " + t);
  root.append(h("div", { class: "world-page one cal-page" },
    h("section", { class: "v-form" },
      h("h2", {}, "📅 Календарь событий"),
      h("p", { class: "hint" }, "Что происходит в каждый день и время суток: где персонажи (по расписанию «Где бывает»), какие события карт могут сработать, какие локации открыты только в своё время. «?» — есть дополнительное условие, его проверит игра. Клик по строке — открыть, где это настраивается."),
      h("div", { class: "row", style: "flex-wrap:wrap;gap:10px" },
        h("span", { class: "fixed muted" }, "С дня"), h("input", { type: "number", min: "1", class: "stat-val fixed", value: from, onchange: e => { calState.from = e.target.value; renderCalendar(); } }),
        h("span", { class: "fixed muted" }, "дней"), h("input", { type: "number", min: "1", max: "60", class: "stat-val fixed", value: n, onchange: e => { calState.days = e.target.value; renderCalendar(); } }),
        chk("chars", "👤 персонажи"), chk("events", "⚡ события"), chk("locs", "🔓 локации по времени")),
      h("p", { class: "muted", style: "font-size:12px" }, `Пустых клеток: ${empty}` + (clashes ? ` · ⚠ наложений: ${clashes}` : "")),
      h("div", { class: "cal-wrap" }, h("table", { class: "cal-tbl" }, h("thead", {}, head), h("tbody", {}, ...rows))))));
  root.scrollTop = st;
}
VIEWS.calendar = { render: renderCalendar };

// ---------- 💞 карта отношений ----------
const relState = { sel: null, drag: null, link: null, vb: null };
// главный герой: его кружок и есть «Игрок» (отношений с самим собой не бывает)
const heroId = () => (P.characters.some(c => c.id === P.hero) ? P.hero : null);
const isHero = id => !!id && id === heroId();
function relNodes() {
  P.relMap ||= { pos: {} };
  const pos = P.relMap.pos;
  const hero = P.characters.find(c => c.id === heroId());
  const list = [{ id: "__player", name: hero ? `${hero.name} (герой)` : "Игрок", color: "#ffd27a", av: hero && (hero.avatar || hero.profile?.image) },
    ...P.characters.filter(c => c.id !== heroId() && !/^\[.*\]$/.test(c.var || "")).map(c => ({ id: c.id, name: c.name, color: c.color || "#9aa0b4" }))];
  const others = list.filter(n => n.id !== "__player");
  others.forEach((n, i) => {
    if (!pos[n.id]) { const a = others.length === 2 ? [-5 * Math.PI / 6, -Math.PI / 6][i] : (i / Math.max(1, others.length)) * Math.PI * 2 - Math.PI / 2 + Math.PI / Math.max(2, others.length); pos[n.id] = [Math.round(500 + Math.cos(a) * 300), Math.round(330 + Math.sin(a) * 240)]; }
  });
  pos.__player ||= [500, 330];
  return list.map(n => ({ ...n, x: pos[n.id][0], y: pos[n.id][1] }));
}
// связь — это стат-отношение: owner — к кому, from — от кого (пусто = от игрока)
const relLinks = () => P.stats.filter(s => s.owner).map(s => ({ s, a: s.from && !isHero(s.from) ? s.from : "__player", b: isHero(s.owner) ? "__player" : s.owner })).filter(l => l.a !== l.b);
function relLevel(s) {
  const v = Number(s.value) || 0; let name = "";
  for (const l of s.levels || []) if (v >= Number(l.from) && l.name) name = l.name;
  return name;
}
function addRelStat(fromId, toId) {
  if (isHero(fromId)) fromId = null;
  if (toId === "__player" || isHero(toId)) return toast("Отношение тянется от героя к персонажу: тяните жёлтую точку героя к нужному персонажу", true);
  if (fromId && fromId === toId) return toast("Отношение с самим собой не нужно", true);
  const to = P.characters.find(c => c.id === toId), fr = P.characters.find(c => c.id === fromId);
  if (!to) return toast("Отношение тянется к персонажу, а не к игроку", true);
  const base = (fr ? (fr.var || "c") + "_to_" : "") + (to.var || "c") + "_love";
  let v = base.replace(/[^A-Za-z0-9_]/g, "_"), i = 2; while (P.stats.some(s => s.var === v)) v = base + "_" + i++;
  const st = { id: uid("st"), var: v, name: fr ? `${fr.name} → ${to.name}` : "Симпатия: " + to.name, min: 0, max: 100, value: 0, hud: "none", color: to.color || "#ff9fc8", owner: to.id };
  if (fr) st.from = fr.id;
  st.levels = relDefaultLevels(st);
  P.stats.push(st); relState.sel = st.id;
  changed(true); renderRels();
  toast(`Добавлен стат ${v}`);
}
function renderRels() {
  const root = $("#view-rels"); root.innerHTML = "";
  const nodes = relNodes(), byId = Object.fromEntries(nodes.map(n => [n.id, n]));
  const links = relLinks().filter(l => byId[l.a] && byId[l.b]);
  const W = 1000, H = 680;
  const svgNS = "http://www.w3.org/2000/svg";
  const S = (tag, attrs, ...kids) => { const e = document.createElementNS(svgNS, tag); for (const [k, v] of Object.entries(attrs || {})) if (v != null) e.setAttribute(k, v); e.append(...kids.filter(x => x != null)); return e; };
  const vb = relState.vb ||= { x: 0, y: 0, w: W, h: H };
  const svg = S("svg", { viewBox: `${vb.x} ${vb.y} ${vb.w} ${vb.h}`, class: "rel-svg" });
  svg.append(S("defs", {}, S("marker", { id: "relArrow", viewBox: "0 0 10 10", refX: "9", refY: "5", markerWidth: "7", markerHeight: "7", orient: "auto-start-reverse" }, S("path", { d: "M0,0 L10,5 L0,10 z", fill: "#9aa0b4" }))));
  // пары с двумя связями (A→B и B→A) — разводим дугами
  const pairCount = {};
  for (const l of links) { const k = [l.a, l.b].sort().join("|"); pairCount[k] = (pairCount[k] || 0) + 1; }
  const pairIdx = {};
  for (const l of links) {
    const A = byId[l.a], B = byId[l.b], s = l.s;
    const k = [l.a, l.b].sort().join("|"), idx = (pairIdx[k] = (pairIdx[k] || 0) + 1) - 1, tot = pairCount[k];
    const dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    const bend = tot > 1 ? (idx - (tot - 1) / 2) * 70 * (l.a < l.b ? 1 : -1) : 0;
    const r = 44, sx = A.x + dx / len * r, sy = A.y + dy / len * r, ex = B.x - dx / len * (r + 4), ey = B.y - dy / len * (r + 4);
    const cx = (A.x + B.x) / 2 + nx * bend, cy = (A.y + B.y) / 2 + ny * bend;
    const max = Number(s.max) || 100, min = Number(s.min) || 0, frac = Math.max(0, Math.min(1, ((Number(s.value) || 0) - min) / ((max - min) || 1)));
    const on = relState.sel === s.id;
    const g = S("g", { class: "rel-link" + (on ? " on" : ""), style: "cursor:pointer" });
    g.append(S("path", { d: `M${sx},${sy} Q${cx},${cy} ${ex},${ey}`, stroke: s.color || "#ff9fc8", "stroke-width": String(2 + frac * 6), fill: "none", opacity: on ? "1" : "0.75", "marker-end": "url(#relArrow)" }));
    const lx = (sx + 2 * cx + ex) / 4, ly = (sy + 2 * cy + ey) / 4;
    const lvl = relLevel(s);
    g.append(S("rect", { x: lx - 95, y: ly - 19, width: 190, height: lvl ? 46 : 28, rx: 7, fill: "#14161f", stroke: on ? "#ffd27a" : "#3a3f55" }));
    g.append(S("text", { x: lx, y: ly + 1, "text-anchor": "middle", fill: "#e6e8f0", "font-size": "16" }, `${s.var}: ${s.value ?? 0}/${s.max === "" ? "∞" : s.max}`));
    if (lvl) g.append(S("text", { x: lx, y: ly + 20, "text-anchor": "middle", fill: "#9aa0b4", "font-size": "14" }, lvl));
    g.addEventListener("mousedown", e => { e.stopPropagation(); relState.sel = s.id; renderRels(); });
    svg.append(g);
  }
  const ghost = S("line", { class: "rel-ghost", stroke: "#ffd27a", "stroke-width": "2", "stroke-dasharray": "6 4", visibility: "hidden" });
  svg.append(ghost);
  const toSvg = e => { const sv = document.querySelector("#view-rels .rel-svg") || svg; const pt = sv.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; const q = pt.matrixTransform(sv.getScreenCTM().inverse()); return [q.x, q.y]; };
  for (const n of nodes) {
    const g = S("g", { class: "rel-node", style: "cursor:grab" });
    g.append(S("circle", { cx: n.x, cy: n.y, r: 46, fill: "#1d2030", stroke: n.color, "stroke-width": n.id === "__player" ? "4" : "3" }));
    const c = P.characters.find(x => x.id === n.id);
    const av = n.av || (c && (c.avatar || c.profile?.image));
    if (av) { const cp = "cp_" + n.id; svg.append(S("clipPath", { id: cp }, S("circle", { cx: n.x, cy: n.y, r: 39 }))); g.append(S("image", { href: assetUrl(av), x: n.x - 39, y: n.y - 39, width: 78, height: 78, "clip-path": `url(#${cp})`, preserveAspectRatio: "xMidYMid slice" })); }
    else g.append(S("text", { x: n.x, y: n.y + 7, "text-anchor": "middle", fill: n.color, "font-size": "30", "font-weight": "700" }, n.id === "__player" ? "🙂" : (n.name || "?").slice(0, 1)));
    g.append(S("text", { x: n.x, y: n.y + 72, "text-anchor": "middle", fill: "#e6e8f0", "font-size": "20", "font-weight": "600" }, n.name));
    // кружок-«ручка» для протягивания отношения
    const hd = S("circle", { cx: n.x + 35, cy: n.y - 35, r: 11, fill: "#ffd27a", class: "rel-handle", style: "cursor:crosshair" });
    hd.append(S("title", {}, "Тяните к другому персонажу — новое отношение"));
    g.append(hd);
    hd.addEventListener("mousedown", e => {
      e.stopPropagation(); e.preventDefault();
      ghost.setAttribute("x1", n.x); ghost.setAttribute("y1", n.y); ghost.setAttribute("x2", n.x); ghost.setAttribute("y2", n.y); ghost.setAttribute("visibility", "visible");
      const mv = ev => { const [x, y] = toSvg(ev); ghost.setAttribute("x2", x); ghost.setAttribute("y2", y); };
      const up = ev => {
        window.removeEventListener("mousemove", mv); window.removeEventListener("mouseup", up); ghost.setAttribute("visibility", "hidden");
        const [x, y] = toSvg(ev);
        const t = nodes.find(m => m.id !== n.id && Math.hypot(m.x - x, m.y - y) < 46);
        if (t) addRelStat(n.id === "__player" ? null : n.id, t.id);
      };
      window.addEventListener("mousemove", mv); window.addEventListener("mouseup", up);
    });
    g.addEventListener("mousedown", e => {
      e.preventDefault(); e.stopPropagation();
      const [x0, y0] = toSvg(e), p = P.relMap.pos[n.id], px = p[0], py = p[1];
      let moved = false;
      const mv = ev => { const [x, y] = toSvg(ev); moved = true; p[0] = Math.round(px + x - x0); p[1] = Math.round(py + y - y0); renderRels(); };
      const up = () => { window.removeEventListener("mousemove", mv); window.removeEventListener("mouseup", up); if (moved) scheduleSave(); else if (n.id !== "__player") { relState.selChar = n.id; renderRels(); } };
      window.addEventListener("mousemove", mv); window.addEventListener("mouseup", up);
    });
    svg.append(g);
  }
  svg.addEventListener("mousedown", e => {
    if (e.button !== 0 && e.button !== 1) return;
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY, ox = vb.x, oy = vb.y;
    const k = vb.w / (svg.getBoundingClientRect().width || 1);
    let moved = false;
    const mv = ev => { if (Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) > 3) moved = true; vb.x = ox - (ev.clientX - sx) * k; vb.y = oy - (ev.clientY - sy) * k; const cur = document.querySelector("#view-rels .rel-svg"); cur && cur.setAttribute("viewBox", `${vb.x} ${vb.y} ${vb.w} ${vb.h}`); };
    const up = () => { window.removeEventListener("mousemove", mv); window.removeEventListener("mouseup", up); if (!moved && (relState.sel || relState.selChar)) { relState.sel = null; relState.selChar = null; renderRels(); } };
    window.addEventListener("mousemove", mv); window.addEventListener("mouseup", up);
  });
  svg.addEventListener("wheel", e => {
    e.preventDefault();
    const [mx, my] = toSvg(e), f = e.deltaY > 0 ? 1.15 : 1 / 1.15;
    const nw = Math.max(250, Math.min(6000, vb.w * f)), r = nw / vb.w;
    vb.x = mx - (mx - vb.x) * r; vb.y = my - (my - vb.y) * r; vb.w = nw; vb.h = vb.h * r;
    svg.setAttribute("viewBox", `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
    const z = document.querySelector("#view-rels .rel-zoom"); if (z) z.textContent = Math.round(W / vb.w * 100) + "%";
  }, { passive: false });
  const zoomBy = f => { const cx = vb.x + vb.w / 2, cy = vb.y + vb.h / 2; vb.w = Math.max(250, Math.min(6000, vb.w * f)); vb.h = vb.w * H / W; vb.x = cx - vb.w / 2; vb.y = cy - vb.h / 2; renderRels(); };
  const fit = () => {
    const xs = nodes.map(n => n.x), ys = nodes.map(n => n.y);
    const x0 = Math.min(...xs) - 120, x1 = Math.max(...xs) + 120, y0 = Math.min(...ys) - 110, y1 = Math.max(...ys) + 130;
    let w = Math.max(400, x1 - x0), hh = Math.max(270, y1 - y0);
    if (w / hh > W / H) hh = w * H / W; else w = hh * W / H;
    relState.vb = { x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - hh / 2, w, h: hh }; renderRels();
  };
  // панель выбранной связи
  const s = P.stats.find(x => x.id === relState.sel);
  let side;
  if (s) {
    const fr = s.from ? P.characters.find(c => c.id === s.from)?.name : "Игрок", to = P.characters.find(c => c.id === s.owner)?.name;
    side = h("div", { class: "rel-side v-form" },
      h("h3", {}, `${fr} → ${to}`),
      h("label", {}, "Название", h("input", { value: s.name || "", oninput: e => { s.name = e.target.value; changed(false); } })),
      h("label", {}, "Переменная (для условий и команды «Стат»)", h("input", { class: "mono", value: s.var, disabled: true })),
      h("div", { class: "field-label" }, "Значение в начале игры"),
      h("div", { class: "row" },
        h("input", { type: "range", min: s.min || 0, max: s.max === "" ? 100 : s.max, value: Number(s.value) || 0, oninput: e => { s.value = Number(e.target.value); changed(false); renderRels(); } }),
        h("input", { type: "number", class: "stat-val fixed", value: s.value ?? 0, onchange: e => { s.value = Number(e.target.value) || 0; changed(false); renderRels(); } })),
      h("div", { class: "row" }, h("span", { class: "fixed muted" }, "от"), inp(s, "min", { type: "number", class: "stat-val fixed" }), h("span", { class: "fixed muted" }, "до"), inp(s, "max", { type: "number", class: "stat-val fixed" })),
      h("label", {}, "Цвет линии", h("input", { type: "color", value: /^#[0-9a-f]{6}$/i.test(s.color || "") ? s.color : "#ff9fc8", oninput: e => { s.color = e.target.value; changed(false); renderRels(); } })),
      relLevel(s) ? h("p", { class: "hint" }, "Сейчас: ", h("b", {}, relLevel(s)), ". Ступени («Знакомый», «Друг»…) — во вкладке персонажа «💞 Отношения».") : null,
      h("div", { class: "row" },
        h("button", { onclick: () => { charsState.sel = s.owner; charsState.tab = "rel"; setView("chars"); } }, "Ступени и подробно →"),
        h("button", { class: "danger", onclick: () => { if (!confirm(`Удалить стат «${s.name}» (${s.var})? Команды «Стат» и условия с ним перестанут работать.`)) return; P.stats = P.stats.filter(x => x !== s); relState.sel = null; changed(true); renderRels(); } }, "Удалить")));
  } else {
    side = h("div", { class: "rel-side v-form" },
      h("h3", {}, "Карта отношений"),
      h("p", { class: "hint" }, "Каждая стрелка — стат-отношение: «Игрок → Миноро» — симпатия Миноро к игроку, «Юна → Миноро» — отношение Юны к Миноро. Толщина — значение в начале игры."),
      h("ul", { class: "hint", style: "padding-left:18px" },
        h("li", {}, "Тяните жёлтую точку у кружка к другому персонажу — новое отношение."),
        h("li", {}, "Клик по подписи на стрелке — изменить значение, название, удалить."),
        h("li", {}, "Кружки можно двигать мышью.")),
      h("p", { class: "hint" }, "Менять отношения по ходу игры — командой «Стат» в сцене; проверять — в условиях (переменная видна на стрелке)."),
      h("button", { onclick: () => { P.relMap = { pos: {} }; changed(false); renderRels(); } }, "Расставить кружки заново"));
  }
  const tools = h("div", { class: "rel-tools" },
    h("span", { class: "muted" }, "Главный герой:"),
    h("select", { title: "Кто герой игры — его кружок и есть «Игрок». Отношения с самим собой не создаются", onchange: e => { P.hero = e.target.value || null; changed(false); renderRels(); } },
      h("option", { value: "" }, "— просто «Игрок» —"), ...P.characters.map(c => h("option", { value: c.id, selected: c.id === heroId() }, c.name))),
    h("span", { style: "flex:1" }),
    h("button", { class: "mini", title: "Отдалить (колесо мыши)", onclick: () => zoomBy(1.25) }, "−"),
    h("span", { class: "muted rel-zoom", style: "min-width:44px;text-align:center" }, Math.round(W / vb.w * 100) + "%"),
    h("button", { class: "mini", title: "Приблизить (колесо мыши)", onclick: () => zoomBy(0.8) }, "+"),
    h("button", { class: "mini", title: "Показать всех", onclick: fit }, "⤢ все"));
  const selfRel = P.stats.filter(s => s.owner && isHero(s.owner) && (!s.from || isHero(s.from)));
  root.append(h("div", { class: "rel-page" }, h("div", { class: "rel-col" }, tools,
    selfRel.length ? h("div", { class: "rel-warn" }, `⚠ Отношение героя к самому себе: ${selfRel.map(s => s.var).join(", ")} — на схеме не показано, удалить можно во вкладке героя «💞 Отношения».`) : null,
    h("div", { class: "rel-canvas" }, svg)), side));
}
VIEWS.rels = { render: renderRels };
