"use strict";
// ================= конструктор карт =================
// Карта = фон + прямоугольные локации (в % от экрана). Клик по локации в игре:
// сдвигает время → проверяет события локации → иначе ведёт в сцену локации.

const mapsState = { sel: null, loc: null };

function newMap() {
  const n = P.maps.length + 1;
  const m = { id: uid("m"), name: "Карта " + n, label: "map_" + n, bg: "", showTitle: true,
    x: 640, y: 80 + 140 * (n - 1), locations: [], events: [] };
  P.maps.push(m);
  mapsState.sel = m.id; mapsState.loc = null;
  changed(true); renderMaps();
}
function curMap() { return mapOf(mapsState.sel); }
function curLoc() { return curMap()?.locations.find(l => l.id === mapsState.loc); }

function deleteSelectedLocation() {
  const m = curMap(), l = curLoc();
  if (!m || !l) return;
  if (((l.events || []).length || l.target) && !confirm(`Удалить локацию «${l.name}»?`)) return;
  m.locations = m.locations.filter(x => x !== l);
  mapsState.loc = null;
  changed(true); renderMaps();
}

// чекбоксы для массива индексов (периоды, дни недели)
function checkGroup(names, obj, key, hint) {
  obj[key] ||= [];
  return h("div", { class: "checks", title: hint || "" },
    ...names.map((n, i) => h("label", { class: "chk" },
      h("input", { type: "checkbox", checked: obj[key].includes(i), onchange: e => {
        obj[key] = e.target.checked ? [...new Set([...obj[key], i])].sort((a, b) => a - b) : obj[key].filter(x => x !== i);
        changed(false);
      } }), n)));
}

function eventEditor(ev, list, idx, onChange) {
  const cal = calendarOf();
  return h("div", { class: "event" },
    h("div", { class: "lh" },
      h("span", { class: "t" }, "⚡ Событие " + (idx + 1)),
      h("button", { title: "Выше (раньше проверяется)", disabled: idx === 0, onclick: () => { list.splice(idx - 1, 0, list.splice(idx, 1)[0]); onChange(); } }, "↑"),
      h("button", { title: "Ниже", disabled: idx === list.length - 1, onclick: () => { list.splice(idx + 1, 0, list.splice(idx, 1)[0]); onChange(); } }, "↓"),
      h("button", { title: "Удалить событие", onclick: () => { list.splice(idx, 1); onChange(); } }, "✕")),
    inp(ev, "name", { placeholder: "Название (для себя)" }),
    h("div", { class: "row" }, h("span", { class: "fixed muted" }, "Сцена:"), sceneSelect(ev, "target")),
    cal.periods.length ? h("div", {}, h("div", { class: "field-label" }, "Время суток (ничего не отмечено — любое)"), checkGroup(cal.periods, ev, "periods")) : null,
    cal.weekdays.length ? h("div", {}, h("div", { class: "field-label" }, "Дни недели"), checkGroup(cal.weekdays, ev, "weekdays")) : null,
    h("div", { class: "row" },
      h("span", { class: "fixed muted" }, "День с"), inp(ev, "dayFrom", { type: "number", min: "1", placeholder: "—" }),
      h("span", { class: "fixed muted" }, "по"), inp(ev, "dayTo", { type: "number", min: "1", placeholder: "—" })),
    inp(ev, "cond", { class: "mono", placeholder: "доп. условие: e_love >= 30 and money > 10" }),
    h("div", { class: "row" },
      h("span", { class: "fixed muted" }, "🎲 Шанс"),
      inp(ev, "chance", { type: "number", min: "1", max: "100", class: "stat-val", placeholder: "100", title: "Вероятность в процентах. Пусто или 100 — срабатывает всегда" }),
      h("span", { class: "fixed muted" }, "%"),
      h("label", { class: "chk fixed" }, h("input", { type: "checkbox", checked: !!ev.once, onchange: e => { ev.once = e.target.checked; changed(false); } }),
        "только один раз")));
}
// кто бывает в этой локации (по расписаниям персонажей)
function npcHere(m, loc) {
  const who = [];
  for (const c of P.characters) for (const e of c.schedule || []) if (e.map === m.id && e.loc === loc.id) who.push({ c, e });
  if (!who.length) return null;
  const cal = calendarOf();
  return h("div", { class: "npc-here" }, h("div", { class: "field-label" }, "Здесь бывают"),
    ...who.map(({ c, e }) => h("div", { class: "row" },
      h("b", { style: `color:${c.color || "inherit"}` }, c.name),
      h("span", { class: "muted" }, (e.periods || []).map(i => cal.periods[i]).join(", ") || "всегда"),
      h("button", { class: "mini fixed", onclick: () => { charsState.sel = c.id; setView("chars"); } }, "изменить →"))));
}
function newEvent() {
  return { id: uid("ev"), name: "", target: "", periods: [], weekdays: [], dayFrom: "", dayTo: "", cond: "", once: true };
}

function renderMaps() {
  const root = $("#view-maps");
  root.innerHTML = "";
  if (!mapOf(mapsState.sel)) mapsState.sel = P.maps[0]?.id || null;
  const m = curMap();
  if (m && !curLoc()) mapsState.loc = null;

  root.append(h("aside", { class: "v-list" },
    h("h3", {}, "Карты", h("button", { class: "mini", onclick: newMap }, "+ новая")),
    ...P.maps.map(x => {
      const bg = assets.images.find(i => i.name === x.bg);
      return h("div", { class: "v-item" + (x.id === mapsState.sel ? " sel" : ""), onclick: () => { mapsState.sel = x.id; mapsState.loc = null; renderMaps(); } },
        bg ? h("img", { src: assetUrl(bg.rel) }) : h("div", { class: "ph" }, "🗺"),
        h("div", {}, h("div", { style: "font-weight:600" }, x.name), h("div", { class: "muted" }, `${x.locations.length} локаций`)));
    }),
    !P.maps.length ? h("p", { class: "hint" }, "Карта — экран с фоном и кликабельными локациями. В сюжете на неё ведёт команда «Карта».") : null));

  if (!m) { root.append(h("div", { class: "empty", style: "grid-column: span 2" }, "Нет карт. Нажмите «+ новая».")); return; }

  // --- холст ---
  const bg = assets.images.find(i => i.name === m.bg);
  const canvas = h("div", { class: "map-canvas", style: bg ? `background-image:url("${assetUrl(bg.rel)}")` : "" });
  if (m.showTitle !== false) canvas.append(h("div", { class: "map-title" }, m.name));
  for (const loc of m.locations) {
    const isImg = loc.kind === "image";
    const img = isImg && assets.images.find(i => i.name === String(loc.image || "").toLowerCase());
    canvas.append(h("div", { class: "loc" + (isImg ? " img" : "") + (loc.id === mapsState.loc ? " sel" : ""), "data-id": loc.id,
      style: `left:${loc.x}%;top:${loc.y}%;width:${loc.w}%;height:${loc.h}%` + (img ? `;background-image:url("${assetUrl(img.rel)}")` : "") },
      loc.showName !== false ? h("span", {}, loc.name) : null,
      isImg && !img ? h("em", {}, "нет картинки") : null,
      (loc.events || []).length ? h("i", { class: "evb" }, "⚡" + loc.events.length) : null,
      h("div", { class: "rz" })));
  }
  setupCanvas(canvas, m);
  // перетаскивание картинок с компьютера прямо на карту — каждая станет локацией-картинкой
  canvas.addEventListener("dragover", e => { e.preventDefault(); canvas.classList.add("over"); });
  canvas.addEventListener("dragleave", () => canvas.classList.remove("over"));
  canvas.addEventListener("drop", async e => {
    e.preventDefault(); canvas.classList.remove("over");
    const files = [...e.dataTransfer.files].filter(f => f.type.startsWith("image/"));
    if (!files.length) return;
    if (!status.projectOk) return toast("Сначала укажите проект Ren'Py в настройках", true);
    const r = canvas.getBoundingClientRect();
    let x = (e.clientX - r.left) / r.width * 100, y = (e.clientY - r.top) / r.height * 100;
    let last;
    for (const f of files) {
      const loc = { id: uid("l"), kind: "image", name: f.name.replace(/\.[^.]+$/, ""), image: "", hoverImage: "", showName: true,
        x: Math.round(x), y: Math.round(y), w: 15, h: 20, target: "", time: 1, periods: [], cond: "", empty: "", events: [] };
      m.locations.push(loc);
      await uploadLocImage(m, loc, f, false);
      loc.x = Math.max(0, Math.min(100 - loc.w, loc.x - loc.w / 2)); loc.y = Math.max(0, Math.min(100 - loc.h, loc.y - loc.h / 2));
      x += 4; y += 4; last = loc;
    }
    mapsState.loc = last.id;
    await loadAssets(); changed(true); renderMaps();
    toast(`Добавлено локаций-картинок: ${files.length}`);
  });
  const center = h("section", { class: "map-center" },
    h("div", { class: "map-toolbar muted" }, "Тяните мышью по пустому месту — новая локация · тяните локацию — двигать · уголок — размер · Delete — удалить"),
    h("div", { class: "map-wrap" }, canvas),
    !bg ? h("p", { class: "hint" }, "Фон не задан — в игре будет тёмный экран. Загрузите картинку справа.") : null);

  // --- панель свойств ---
  const side = h("aside", { class: "v-form map-side" });
  side.append(
    h("div", { class: "row" }, h("h2", { style: "margin:0;flex:1" }, "Карта"),
      h("button", { class: "danger", onclick: () => { deleteMap(m.id); renderMaps(); } }, "Удалить карту")),
    h("label", {}, "Название", inp(m, "name", { after: () => { canvas.querySelector(".map-title") && (canvas.querySelector(".map-title").textContent = m.name); } })),
    h("label", {}, "Метка (латиница)", inp(m, "label", { class: "mono" })),
    h("label", {}, "Фон",
      h("div", { class: "row" },
        inp(m, "bg", { list: "dlImages", placeholder: "картинка фона" }),
        h("button", { class: "fixed", onclick: async () => {
          if (!status.projectOk) return toast("Сначала укажите проект Ren'Py в настройках", true);
          const [f] = await pickFiles(false); if (!f) return;
          const name = "map_" + VNGen.ident(m.label || m.id).toLowerCase();
          try { await uploadFile(f, `images/maps/${name}${extOf(f)}`, true); } catch (e) { return toast(e.message, true); }
          m.bg = name; await loadAssets(); changed(true); renderMaps();
        } }, "Загрузить…"))),
    h("div", { class: "row" },
      h("label", { class: "chk" }, h("input", { type: "checkbox", checked: m.showTitle !== false, onchange: e => { m.showTitle = e.target.checked; changed(true); } }), "Показывать название"),
      h("button", { class: "fixed", onclick: () => { m.bg = m.bg; changed(true); renderMaps(); } }, "Обновить вид")));

  const l = curLoc();
  if (l) {
    const cal = calendarOf();
    side.append(
      h("h3", {}, "Локация", h("button", { class: "mini danger", onclick: deleteSelectedLocation }, "удалить")),
      h("label", {}, "Название", inp(l, "name", { class: "loc-name", after: () => { const s = canvas.querySelector(`.loc[data-id="${l.id}"] span`); if (s) s.textContent = l.name; } })),
      h("div", { class: "row" },
        h("div", { class: "seg" }, ...[["zone", "▭ Зона"], ["image", "🖼 Картинка"]].map(([k, t]) =>
          h("button", { class: (l.kind || "zone") === k ? "on" : "", onclick: () => { l.kind = k; changed(true); renderMaps(); } }, t))),
        h("label", { class: "chk fixed" }, h("input", { type: "checkbox", checked: l.showName !== false, onchange: e => { l.showName = e.target.checked; changed(true); renderMaps(); } }), "подпись")),
      l.kind === "image" ? locImageBlock(m, l) : h("p", { class: "hint" }, "Зона — прозрачная область поверх фона, подсвечивается при наведении. Нужна, когда здания уже нарисованы на фоне."),
      h("label", {}, "Сцена по умолчанию", sceneSelect(l, "target")),
      moduleOn("items") && P.shops.length ? h("label", {}, "Магазин (если сцена не выбрана)",
        h("select", { onchange: e => { l.shop = e.target.value; changed(false); } },
          h("option", { value: "" }, "— нет —"), ...P.shops.map(sh => h("option", { value: sh.id, selected: sh.id === l.shop }, sh.name)))) : null,
      npcHere(m, l),
      h("div", { class: "row" },
        h("label", {}, "Тратит времени", inp(l, "time", { type: "number", min: "0", placeholder: "0", title: "Сколько частей дня проходит при посещении" })),
        h("label", {}, "Если сцены нет", inp(l, "empty", { placeholder: "Здесь пока ничего не происходит." }))),
      cal.periods.length ? h("div", {}, h("div", { class: "field-label" }, "Доступна (ничего не отмечено — всегда)"), checkGroup(cal.periods, l, "periods")) : null,
      h("label", {}, "Условие видимости", inp(l, "cond", { class: "mono", placeholder: "например: vne_day >= 2" })),
      h("h3", {}, "События локации", h("button", { class: "mini", onclick: () => { (l.events ||= []).push(newEvent()); changed(true); renderMaps(); } }, "+ событие")),
      h("p", { class: "hint" }, "При клике по локации срабатывает первое подходящее событие (сверху вниз) вместо сцены по умолчанию."),
      ...(l.events || []).map((ev, i) => eventEditor(ev, l.events, i, () => { changed(true); renderMaps(); })));
  } else {
    side.append(h("p", { class: "hint", style: "margin-top:16px" }, "Выберите локацию на карте или нарисуйте новую мышью."));
  }
  side.append(
    h("h3", {}, "События при открытии карты", h("button", { class: "mini", onclick: () => { (m.events ||= []).push(newEvent()); changed(true); renderMaps(); } }, "+ событие")),
    h("p", { class: "hint" }, "Проверяются каждый раз, когда игрок попадает на карту: утренний будильник, звонок в 3-й день и т.п."),
    ...(m.events || []).map((ev, i) => eventEditor(ev, m.events, i, () => { changed(true); renderMaps(); })));

  root.append(center, side);
}

// ---- локации-картинки ----
function imageSizeOf(src) {
  return new Promise(res => { const im = new Image(); im.onload = () => res({ w: im.naturalWidth, h: im.naturalHeight }); im.onerror = () => res(null); im.src = src; });
}
// размер локации по картинке — в процентах экрана игры (разрешение берётся из gui.rpy проекта)
function fitToImage(loc, sz) {
  if (!sz) return;
  let w = sz.w / GW() * 100, h = sz.h / GH() * 100;
  const k = Math.min(1, 90 / w, 90 / h);
  loc.w = Math.max(2, Math.round(w * k * 10) / 10); loc.h = Math.max(2, Math.round(h * k * 10) / 10);
  loc.x = Math.min(loc.x, 100 - loc.w); loc.y = Math.min(loc.y, 100 - loc.h);
}
async function uploadLocImage(m, loc, file, hover) {
  const name = ("loc_" + VNGen.ident(m.label || m.id) + "_" + loc.id.slice(-6) + (hover ? "_hover" : "")).toLowerCase();
  try { await uploadFile(file, `images/maps/${name}${extOf(file)}`, true); }
  catch (e) { toast(e.message, true); return; }
  if (hover) loc.hoverImage = name;
  else { loc.image = name; fitToImage(loc, await imageSizeOf(URL.createObjectURL(file))); }
}
function locImageBlock(m, l) {
  const pick = hover => async () => {
    if (!status.projectOk) return toast("Сначала укажите проект Ren'Py в настройках", true);
    const [f] = await pickFiles(false); if (!f) return;
    await uploadLocImage(m, l, f, hover);
    await loadAssets(); changed(true); renderMaps();
  };
  return h("div", { class: "locimg" },
    h("label", {}, "Картинка локации", h("div", { class: "row" },
      inp(l, "image", { list: "dlImages", placeholder: "имя картинки", after: () => renderMapsSoon() }),
      h("button", { class: "fixed", onclick: pick(false) }, "Загрузить…"))),
    h("label", {}, "При наведении (необязательно)", h("div", { class: "row" },
      inp(l, "hoverImage", { list: "dlImages", placeholder: "пусто — картинка станет светлее" }),
      h("button", { class: "fixed", onclick: pick(true) }, "Загрузить…"))),
    h("div", { class: "row" },
      h("button", { onclick: async () => {
        const a = assets.images.find(i => i.name === String(l.image || "").toLowerCase());
        if (!a) return toast("Сначала выберите картинку", true);
        fitToImage(l, await imageSizeOf(assetUrl(a.rel))); changed(true); renderMaps();
      } }, "Размер как у картинки")),
    h("p", { class: "hint" }, "Кликается только непрозрачная часть картинки (PNG с прозрачностью). Картинки можно просто перетащить с компьютера на карту — каждая станет локацией."));
}
let mapsSoonT;
// перерисовать карту, когда пользователь закончит ввод (уйдёт из поля)
function renderMapsSoon() {
  clearTimeout(mapsSoonT);
  const el = document.activeElement;
  if (el && el.tagName === "INPUT" && $("#view-maps").contains(el)) {
    if (!el.dataset.rerender) { el.dataset.rerender = "1"; el.addEventListener("blur", () => renderMaps(), { once: true }); }
  } else mapsSoonT = setTimeout(renderMaps, 300);
}

function setupCanvas(canvas, m) {
  const pctPos = e => {
    const r = canvas.getBoundingClientRect();
    return { x: Math.max(0, Math.min(100, (e.clientX - r.left) / r.width * 100)), y: Math.max(0, Math.min(100, (e.clientY - r.top) / r.height * 100)) };
  };
  const round = v => Math.round(v * 10) / 10;
  canvas.addEventListener("mousedown", e => {
    if (e.button !== 0) return;
    e.preventDefault();
    const p0 = pctPos(e);
    const locEl = e.target.closest(".loc");
    let mode, loc, start, ghost;
    if (locEl) {
      loc = m.locations.find(l => l.id === locEl.dataset.id);
      mode = e.target.classList.contains("rz") ? "resize" : "move";
      start = { ...loc };
      if (mapsState.loc !== loc.id) {
        mapsState.loc = loc.id;
        canvas.querySelectorAll(".loc").forEach(x => x.classList.toggle("sel", x === locEl));
      }
    } else {
      mode = "draw";
      ghost = h("div", { class: "loc ghost" });
      canvas.append(ghost);
    }
    let moved = false;
    const move = ev => {
      const p = pctPos(ev); moved = true;
      if (mode === "draw") {
        Object.assign(ghost.style, { left: Math.min(p0.x, p.x) + "%", top: Math.min(p0.y, p.y) + "%",
          width: Math.abs(p.x - p0.x) + "%", height: Math.abs(p.y - p0.y) + "%" });
      } else if (mode === "move") {
        loc.x = round(Math.max(0, Math.min(100 - loc.w, start.x + p.x - p0.x)));
        loc.y = round(Math.max(0, Math.min(100 - loc.h, start.y + p.y - p0.y)));
        Object.assign(locEl.style, { left: loc.x + "%", top: loc.y + "%" });
      } else {
        loc.w = round(Math.max(3, Math.min(100 - loc.x, start.w + p.x - p0.x)));
        loc.h = round(Math.max(3, Math.min(100 - loc.y, start.h + p.y - p0.y)));
        Object.assign(locEl.style, { width: loc.w + "%", height: loc.h + "%" });
      }
    };
    const up = ev => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      if (mode === "draw") {
        ghost.remove();
        const p = pctPos(ev);
        const w = Math.abs(p.x - p0.x), hh = Math.abs(p.y - p0.y);
        if (w > 2 && hh > 2) {
          const nl = { id: uid("l"), name: "Локация " + (m.locations.length + 1), x: round(Math.min(p0.x, p.x)), y: round(Math.min(p0.y, p.y)),
            w: round(w), h: round(hh), target: "", time: 1, periods: [], cond: "", empty: "", events: [] };
          m.locations.push(nl);
          mapsState.loc = nl.id;
          changed(true); renderMaps();
          setTimeout(() => $("#view-maps .loc-name")?.select(), 0);
        } else if (mapsState.loc) { mapsState.loc = null; renderMaps(); }
      } else if (moved) { changed(false); }
      else renderMaps();
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  });
}

VIEWS.maps = { render: renderMaps };
