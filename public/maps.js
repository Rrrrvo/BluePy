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
  for (const ev of l.events || []) dropEvScene(ev);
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

// «команды здесь»: событие ведёт в служебную сцену, которая в конце возвращает на карту
const evScene = ev => { const s = scene(ev.target); return s && s.mapEvent ? s : null; };
function dropEvScene(ev) {
  const s = evScene(ev); if (!s) return;
  P.scenes = P.scenes.filter(x => x.id !== s.id);
  if (P.startScene === s.id) P.startScene = P.scenes[0]?.id || "";
}
function makeEvScene(ev, m, where) {
  const ns = createScene((m.x || 0) + 340, (m.y || 0) + 60 + 50 * (P.scenes.filter(s => s.mapEvent).length % 6), `⚡ ${where}: ${ev.name || "событие"}`);
  ns.mapEvent = m.id; ns.flowHide = true;
  ns.lines = [{ type: "say", char: "", expr: "", text: "Вы что-то нашли!" }, { type: "map", map: m.id }];
  ev.target = ns.id;
}
function evLinesEditor(s, rerender) {
  const box = h("div", { class: "lines ev-lines" });
  s.lines.forEach((l, i) => box.append(h("div", { class: "line", "data-type": l.type, "data-idx": i },
    h("div", { class: "lh" },
      h("span", { class: "t" }, l.type === "game" ? "Мини-игра · " + gameTitle(l) : TYPES[l.type] || l.type),
      h("button", { title: "Вверх", disabled: i === 0, onclick: () => { s.lines.splice(i - 1, 0, s.lines.splice(i, 1)[0]); changed(true); rerender(); } }, "↑"),
      h("button", { title: "Вниз", disabled: i === s.lines.length - 1, onclick: () => { s.lines.splice(i + 1, 0, s.lines.splice(i, 1)[0]); changed(true); rerender(); } }, "↓"),
      h("button", { title: "Удалить", onclick: () => { s.lines.splice(i, 1); changed(true); rerender(); } }, "✕")),
    ...lineBody(l, i, s))));
  if (!s.lines.length) box.append(h("div", { class: "muted", style: "padding:6px 2px" }, "Пусто — добавьте команды кнопками ниже."));
  const last = s.lines[s.lines.length - 1];
  const back = last && (last.type === "map" || last.type === "jump");
  return h("div", { class: "ev-cmds" }, box, addBar(s),
    back ? null : h("div", { class: "hint", style: "margin:4px 0 0" }, "⚠ В конце нет команды «Карта» или «Переход» — после событий игра пойдёт дальше по сценам. Добавьте «Карта», чтобы вернуться на карту."));
}

// как выбирается событие: первое подходящее сверху вниз или случайно по весам
function evPickBlock(o) {
  const w = o.evPick === "weight";
  if (!(o.events || []).length) return null;
  return h("div", { class: "ev-pick" },
    h("div", { class: "seg" },
      h("button", { class: w ? "" : "on", title: "Срабатывает первое подходящее событие сверху вниз (с учётом шанса)", onclick: () => { o.evPick = ""; changed(true); renderMaps(); } }, "↓ по порядку"),
      h("button", { class: w ? "on" : "", title: "Из подходящих событий выбирается одно случайно — чем больше вес, тем чаще", onclick: () => { o.evPick = "weight"; changed(true); renderMaps(); } }, "🎲 случайно, по весам")),
    w ? h("div", { class: "row" },
      h("span", { class: "fixed muted" }, "Вес «ничего не случилось»"),
      inp(o, "evNone", { type: "number", min: "0", class: "stat-val", placeholder: "0", title: "0 — какое-то событие случится всегда (если есть подходящие). Например 3 при весах событий 1 и 1: в 3 случаях из 5 ничего не произойдёт" })) : null,
    w ? h("div", { class: "hint", style: "margin:2px 0 0" }, "Из событий, у которых подходят условия, выбирается одно: событие с весом 3 случается в 3 раза чаще, чем с весом 1. «Ничего не случилось» — обычная сцена локации.") : null);
}
function eventEditor(ev, list, idx, onChange, ctx, weighted) {
  const cal = calendarOf();
  const evS = evScene(ev);
  const mode = evS ? "here" : "go";
  return h("div", { class: "event" },
    h("div", { class: "lh" },
      h("span", { class: "t" }, "⚡ Событие " + (idx + 1)),
      h("button", { title: "Выше (раньше проверяется)", disabled: idx === 0, onclick: () => { list.splice(idx - 1, 0, list.splice(idx, 1)[0]); onChange(); } }, "↑"),
      h("button", { title: "Ниже", disabled: idx === list.length - 1, onclick: () => { list.splice(idx + 1, 0, list.splice(idx, 1)[0]); onChange(); } }, "↓"),
      h("button", { title: "Удалить событие", onclick: () => { dropEvScene(ev); list.splice(idx, 1); onChange(); } }, "✕")),
    inp(ev, "name", { placeholder: "Название (для себя)", after: () => { const s = evScene(ev); if (s && ctx) s.title = `⚡ ${ctx.where}: ${ev.name || "событие"}`; } }),
    ctx ? h("div", { class: "seg" },
      h("button", { class: mode === "go" ? "on" : "", title: "Перейти в сцену или на другую карту", onclick: () => { if (mode === "go") return; dropEvScene(ev); ev.target = ""; onChange(); } }, "→ Перейти"),
      h("button", { class: mode === "here" ? "on" : "", title: "Выполнить команды прямо здесь: реплика, статы, предметы, бой… и вернуться на карту", onclick: () => { if (mode === "here") return; makeEvScene(ev, ctx.m, ctx.where); onChange(); } }, "⚡ Команды здесь")) : null,
    mode === "here"
      ? evLinesEditor(evS, onChange)
      : h("div", { class: "row" }, h("span", { class: "fixed muted" }, "Куда:"), sceneSelect(ev, "target", undefined, true)),
    cal.periods.length ? h("div", {}, h("div", { class: "field-label" }, "Время суток (ничего не отмечено — любое)"), checkGroup(cal.periods, ev, "periods")) : null,
    cal.weekdays.length ? h("div", {}, h("div", { class: "field-label" }, "Дни недели"), checkGroup(cal.weekdays, ev, "weekdays")) : null,
    h("div", { class: "row" },
      h("span", { class: "fixed muted" }, "День с"), inp(ev, "dayFrom", { type: "number", min: "1", placeholder: "—" }),
      h("span", { class: "fixed muted" }, "по"), inp(ev, "dayTo", { type: "number", min: "1", placeholder: "—" })),
    inp(ev, "cond", { class: "mono", placeholder: "доп. условие: e_love >= 30 and money > 10" }),
    weighted ? h("div", { class: "row" },
      h("span", { class: "fixed muted" }, "⚖ Вес"),
      inp(ev, "weight", { type: "number", min: "0", class: "stat-val", placeholder: "1", title: "Чем больше, тем чаще выпадает это событие. 0 — не выпадает" }),
      h("label", { class: "chk fixed" }, h("input", { type: "checkbox", checked: !!ev.once, onchange: e => { ev.once = e.target.checked; changed(false); } }),
        "только один раз")) :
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

// append без «null» в тексте: пустые элементы пропускаем
const appendKids = (el, ...kids) => el.append(...kids.filter(k => k != null && k !== false));
// оттенок времени суток на карте: включается в календаре, у каждой карты можно выключить
function todCalOn() { const cal = calendarOf(); return !!(cal.enabled !== false && cal.tod && cal.tod.on); }
function mapTodTint(m) {
  if (!todCalOn() || m.tod === false || mapsState.todPrev == null || mapsState.todPrev < 0) return "";
  const cal = calendarOf(), T = cal.tod, i = mapsState.todPrev, def = TOD_DEF[i] || ["#ffffff", 0];
  const c = T.colors?.[i] ?? def[0], s = (T.strength?.[i] ?? def[1]) / 100;
  const n = parseInt(String(c).slice(1), 16) || 0xffffff, mix = sh => Math.round(255 + (((n >> sh) & 255) - 255) * s);
  return `rgb(${mix(16)},${mix(8)},${mix(0)})`;
}
function mapTodBlock(m) {
  if (!todCalOn()) return h("p", { class: "hint", style: "margin:6px 0 0" }, "🌗 Оттенок времени суток выключен в календаре («Статы и время»). Включите его там — и карта тоже будет подкрашиваться.");
  const cal = calendarOf();
  return h("div", { style: "display:flex;flex-direction:column;gap:6px;margin-top:6px" },
    h("label", { class: "chk", title: "Фон карты и локации-картинки подкрашиваются, как сцена. Зоны, надписи и иконки персонажей — нет." },
      h("input", { type: "checkbox", checked: m.tod !== false, onchange: e => { m.tod = e.target.checked; changed(true); renderMaps(); } }), "🌗 Подкрашивать по времени суток"),
    m.tod !== false ? h("label", { class: "row", style: "gap:6px;margin:0;flex:0 0 auto" }, h("span", { class: "muted" }, "посмотреть:"),
      h("select", { onchange: e => { mapsState.todPrev = Number(e.target.value); renderMaps(); } },
        h("option", { value: -1, selected: !(mapsState.todPrev >= 0) }, "без оттенка"),
        ...cal.periods.map((p, i) => h("option", { value: i, selected: mapsState.todPrev === i }, p)))) : null);
}
// локация недоступна (не то время суток или не выполнено условие): спрятать или показать серой с подписью
function lockBlock(l) {
  const mode = l.lockMode === "show" ? "show" : "hide";
  return h("div", { class: "lock-box" },
    h("div", { class: "field-label" }, "Когда недоступна (по времени суток или условию)"),
    h("div", { class: "seg" }, ...[["hide", "спрятать"], ["show", "показать серой"]].map(([k, t]) =>
      h("button", { class: mode === k ? "on" : "", onclick: () => { l.lockMode = k; changed(true); renderMaps(); } }, t))),
    mode === "show" ? inp(l, "lockText", { placeholder: "подпись, напр. «Откроется вечером» или «Нужен ключ»" }) : null,
    mode === "show" ? h("div", { class: "hint", style: "margin:2px 0 0" }, "Игрок видит локацию серой с этой подписью; клик по ней показывает подпись всплывающим сообщением.") : null);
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
  const todTint = mapTodTint(m);
  if (todTint) canvas.append(h("div", { class: "map-tod", style: `background:${todTint}` }));
  if (m.showTitle !== false) canvas.append(h("div", { class: "map-title" }, m.name));
  for (const loc of m.locations) canvas.append(locEl(loc));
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
    mapToolbar(canvas),
    h("div", { class: "map-wrap" }, canvas),
    !bg ? h("p", { class: "hint" }, "Фон не задан — в игре будет тёмный экран. Загрузите картинку справа.") : null);

  // --- панель свойств ---
  const side = h("aside", { class: "v-form map-side" });
  appendKids(side, 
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
      h("button", { class: "fixed", onclick: () => { m.bg = m.bg; changed(true); renderMaps(); } }, "Обновить вид")),
    mapTodBlock(m),
    h("label", { class: "chk", title: "Жёлтый «!» у локации, где сейчас может сработать событие (без учёта шанса)" },
      h("input", { type: "checkbox", checked: !!m.markEvents, onchange: e => { m.markEvents = e.target.checked; changed(true); } }), " ❗ отмечать локации, где ждёт событие"),
    h("label", { class: "chk", title: "Над локацией, которую игрок открывал последней, — подпись «вы здесь»" },
      h("input", { type: "checkbox", checked: !!m.markHere, onchange: e => { m.markHere = e.target.checked; changed(true); renderMaps(); } }), " 📍 «вы здесь» — где игрок был последний раз"),
    m.markHere ? inp(m, "hereText", { placeholder: "подпись: вы здесь" }) : null);

  const l = curLoc();
  if (l) {
    const cal = calendarOf();
    appendKids(side, 
      h("h3", {}, "Локация", h("button", { class: "mini danger", onclick: deleteSelectedLocation }, "удалить")),
      h("label", {}, "Название", inp(l, "name", { class: "loc-name", after: () => { const s = canvas.querySelector(`.loc[data-id="${l.id}"] span`); if (s) s.textContent = l.name; } })),
      h("div", { class: "row" },
        h("div", { class: "seg" }, ...[["zone", "▭ Зона"], ["image", "🖼 Картинка"]].map(([k, t]) =>
          h("button", { class: (l.kind || "zone") === k ? "on" : "", onclick: () => { l.kind = k; changed(true); renderMaps(); } }, t))),
        h("label", { class: "chk fixed" }, h("input", { type: "checkbox", checked: l.showName !== false, onchange: e => { l.showName = e.target.checked; changed(true); renderMaps(); } }), "подпись")),
      l.kind === "image" ? locImageBlock(m, l) : locZoneBlock(l),
      l.kind === "image" ? null : h("p", { class: "hint" }, "Зона — прозрачная область поверх фона, подсвечивается при наведении. Нужна, когда здания уже нарисованы на фоне."),
      h("label", {}, "Куда ведёт (сцена или другая карта)", sceneSelect(l, "target", undefined, true)),
      mapOf(l.target) ? h("div", { class: "row" }, h("span", { class: "hint", style: "flex:1;margin:0" }, `Клик по локации откроет карту «${mapOf(l.target).name}».`),
        h("button", { class: "mini fixed", onclick: () => { mapsState.sel = l.target; mapsState.loc = null; renderMaps(); } }, "открыть её →")) : null,
      moduleOn("items") && P.shops.length ? h("label", {}, "Магазин (если сцена не выбрана)",
        h("select", { onchange: e => { l.shop = e.target.value; changed(false); } },
          h("option", { value: "" }, "— нет —"), ...P.shops.map(sh => h("option", { value: sh.id, selected: sh.id === l.shop }, sh.name)))) : null,
      npcHere(m, l),
      h("div", { class: "row" },
        h("label", {}, "Тратит времени", inp(l, "time", { type: "number", min: "0", placeholder: "0", title: "Сколько частей дня проходит при посещении" })),
        h("label", {}, "Если сцены нет", inp(l, "empty", { placeholder: "Здесь пока ничего не происходит." }))),
      cal.periods.length ? h("div", {}, h("div", { class: "field-label" }, "Доступна (ничего не отмечено — всегда)"), checkGroup(cal.periods, l, "periods")) : null,
      h("label", {}, "Условие видимости", inp(l, "cond", { class: "mono", placeholder: "например: vne_day >= 2" })),
      lockBlock(l),
      h("h3", {}, "События локации", h("button", { class: "mini", onclick: () => { (l.events ||= []).push(newEvent()); changed(true); renderMaps(); } }, "+ событие")),
      h("p", { class: "hint" }, l.evPick === "weight" ? "При клике по локации выбирается случайное подходящее событие вместо сцены по умолчанию." : "При клике по локации срабатывает первое подходящее событие (сверху вниз) вместо сцены по умолчанию."),
      evPickBlock(l),
      ...(l.events || []).map((ev, i) => eventEditor(ev, l.events, i, () => { changed(true); renderMaps(); }, { m, where: l.name || "локация" }, l.evPick === "weight")));
  } else {
    appendKids(side, h("p", { class: "hint", style: "margin-top:16px" }, "Выберите локацию на карте или нарисуйте новую мышью."));
  }
  appendKids(side, 
    h("h3", {}, "События при открытии карты", h("button", { class: "mini", onclick: () => { (m.events ||= []).push(newEvent()); changed(true); renderMaps(); } }, "+ событие")),
    h("p", { class: "hint" }, "Проверяются каждый раз, когда игрок попадает на карту: утренний будильник, звонок в 3-й день и т.п."),
    evPickBlock(m),
    ...(m.events || []).map((ev, i) => eventEditor(ev, m.events, i, () => { changed(true); renderMaps(); }, { m, where: m.name || "карта" }, m.evPick === "weight")));

  root.append(center, side);
  const wrap = center.querySelector(".map-wrap");
  wrap.scrollLeft = mapsState.sx || 0; wrap.scrollTop = mapsState.sy || 0;
  wrap.addEventListener("scroll", () => { mapsState.sx = wrap.scrollLeft; mapsState.sy = wrap.scrollTop; });
  setupZoom(wrap, canvas);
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

VIEWS.maps = { render: renderMaps };

// ===== формы, подсветка, масштаб, многоугольники =====
const MAP_HL = { color: "#ffffff", idle: 9, hover: 31 };
// подсветка зоны: цвет + сила (%) в покое и под мышью; старые проекты — из loc.idle / loc.hover
function locHl(loc) {
  const old = s => /^#[0-9a-f]{8}$/i.test(s || "") ? [s.slice(0, 7), Math.round(parseInt(s.slice(7), 16) / 2.55)] : null;
  const oi = old(loc.idle), oh = old(loc.hover);
  return {
    color: /^#[0-9a-f]{6}$/i.test(loc.hlColor || "") ? loc.hlColor : oi ? oi[0] : MAP_HL.color,
    idle: loc.hlIdle ?? (oi ? oi[1] : MAP_HL.idle), hover: loc.hlHover ?? (oh ? oh[1] : MAP_HL.hover) };
}
const isPolyLoc = loc => loc.kind !== "image" && loc.shape === "poly" && (loc.pts || []).length >= 3;
function polyBBox(loc) {
  const xs = loc.pts.map(p => p[0]), ys = loc.pts.map(p => p[1]);
  const r = v => Math.round(v * 10) / 10;
  loc.x = r(Math.min(...xs)); loc.y = r(Math.min(...ys));
  loc.w = Math.max(0.5, r(Math.max(...xs) - loc.x)); loc.h = Math.max(0.5, r(Math.max(...ys) - loc.y));
}
function locEl(loc) {
  const isImg = loc.kind === "image";
  const img = isImg && assets.images.find(i => i.name === String(loc.image || "").toLowerCase());
  const el = h("div", { class: "loc" + (isImg ? " img" : " zone") + (isPolyLoc(loc) ? " poly" : "") + (loc.id === mapsState.loc ? " sel" : ""), "data-id": loc.id,
      style: img ? `background-image:url("${assetUrl(img.rel)}")` : "" },
    loc.showName !== false ? h("span", {}, loc.name) : null,
    isImg && !img ? h("em", {}, "нет картинки") : null,
    (loc.events || []).length ? h("i", { class: "evb" }, "⚡" + loc.events.length) : null,
    h("div", { class: "rz", title: "Размер · с Shift — пропорционально" }));
  paintLoc(el, loc);
  return el;
}
// положение, размер, цвета и (для многоугольника) форма — без пересоздания элемента
function paintLoc(el, loc) {
  Object.assign(el.style, { left: loc.x + "%", top: loc.y + "%", width: loc.w + "%", height: loc.h + "%" });
  if (loc.kind !== "image") {
    const c = locHl(loc);
    el.style.setProperty("--bg", hexAlpha(c.color, Math.max(c.idle, 6)));
    el.style.setProperty("--bgh", hexAlpha(c.color, Math.max(c.hover, 12)));
  }
  el.querySelector("svg")?.remove();
  el.querySelectorAll(".pt").forEach(x => x.remove());
  if (!isPolyLoc(loc)) return;
  const rel = loc.pts.map(([x, y]) => [(x - loc.x) / loc.w * 100, (y - loc.y) / loc.h * 100]);
  const holder = document.createElement("div");
  holder.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><polygon points="${rel.map(p => p.join(",")).join(" ")}" vector-effect="non-scaling-stroke"/></svg>`;
  el.prepend(holder.firstChild);
  if (loc.id === mapsState.loc) rel.forEach(([x, y], i) => el.append(h("div", { class: "pt", "data-i": i, title: "Тяните — двигать точку · Alt+клик — удалить", style: `left:${x}%;top:${y}%` })));
}
function locZoneBlock(l) {
  const c = locHl(l);
  const upd = () => { const el = $(`#view-maps .loc[data-id="${l.id}"]`); if (el) paintLoc(el, l); changed(false); };
  const range = (key, label, val) => h("label", {}, `${label}: `, h("b", {}, val + "%"),
    h("input", { type: "range", min: "0", max: "100", value: val, oninput: e => { l[key] = Number(e.target.value); e.target.previousSibling.textContent = l[key] + "%"; upd(); } }));
  return h("div", { class: "zone-box" },
    h("div", { class: "row" },
      h("div", { class: "seg" }, ...[["rect", "▭ Прямоугольник"], ["poly", "⬠ Многоугольник"]].map(([k, t]) =>
        h("button", { class: (isPolyLoc(l) ? "poly" : "rect") === k ? "on" : "", onclick: () => {
          if (k === "poly" && !isPolyLoc(l)) { l.shape = "poly"; l.pts = [[l.x, l.y], [l.x + l.w, l.y], [l.x + l.w, l.y + l.h], [l.x, l.y + l.h]]; }
          if (k === "rect") { l.shape = ""; delete l.pts; }
          changed(true); renderMaps();
        } }, t)))),
    isPolyLoc(l) ? h("p", { class: "hint" }, `Точек: ${l.pts.length}. Тяните точки на карте; Alt+клик — удалить точку, двойной клик по краю — добавить.`) : null,
    h("div", { class: "row" }, h("label", { class: "row fixed" }, h("input", { type: "color", value: c.color, oninput: e => { l.hlColor = e.target.value; upd(); } }), h("span", {}, " цвет подсветки"))),
    h("div", { class: "grid2" }, range("hlIdle", "В покое", c.idle), range("hlHover", "Под мышью", c.hover)),
    h("div", { class: "row", style: "gap:4px;flex-wrap:wrap" }, ...[["Незаметно", 0, 25], ["Мягко", 9, 31], ["Ярко", 25, 55]].map(([t, i, hv]) =>
      h("button", { class: "mini", onclick: () => { l.hlIdle = i; l.hlHover = hv; changed(true); renderMaps(); } }, t))));
}
function mapToolbar(canvas) {
  mapsState.tool ||= "rect";
  const z = Math.round((mapsState.zoom || 1) * 100);
  const setZoom = v => { mapsState.zoom = Math.max(1, Math.min(8, v)); renderMaps(); };
  return h("div", { class: "map-toolbar" },
    h("div", { class: "seg" }, ...[["rect", "▭ Прямоугольник"], ["poly", "⬠ Многоугольник"]].map(([k, t]) =>
      h("button", { class: mapsState.tool === k ? "on" : "", title: k === "poly" ? "Клик — точка · клик по первой точке, двойной клик или Enter — готово · Backspace — убрать точку · Esc — отмена" : "Тяните по пустому месту · с Shift — квадрат",
        onclick: () => { mapsState.tool = k; polyDraft = null; renderMaps(); } }, t))),
    h("span", { class: "zoom" },
      h("button", { class: "mini", title: "Отдалить", onclick: () => setZoom((mapsState.zoom || 1) / 1.25) }, "−"),
      h("span", { class: "muted zoom-v" }, z + "%"),
      h("button", { class: "mini", title: "Приблизить", onclick: () => setZoom((mapsState.zoom || 1) * 1.25) }, "+"),
      h("button", { class: "mini", title: "Вся карта", onclick: () => { mapsState.sx = mapsState.sy = 0; setZoom(1); } }, "⤢")),
    h("span", { class: "muted map-hint" }, mapsState.tool === "poly"
      ? "Кликайте по точкам контура (можно поверх других зон) · замкнуть — клик по первой точке, двойной клик или Enter · Backspace — убрать точку · Esc — отмена · выбрать и двигать зоны — инструмент «Прямоугольник»"
      : "Тяните по пустому месту — новая локация (Shift — квадрат) · уголок — размер (Shift — пропорционально) · колесо — приближение · средняя/правая кнопка — двигать вид · Delete — удалить"));
}
// колесо — приближение к курсору; средняя или правая кнопка — двигать вид
function setupZoom(wrap, canvas) {
  canvas.style.width = (mapsState.zoom || 1) * 100 + "%";
  wrap.addEventListener("wheel", e => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    const z0 = mapsState.zoom || 1, z = Math.max(1, Math.min(8, z0 * Math.exp(-Math.max(-300, Math.min(300, e.deltaY * (e.deltaMode === 1 ? 33 : 1))) * 0.0015)));
    if (Math.abs(z - z0) < 1e-3) return;
    mapsState.zoom = z;
    canvas.style.width = z * 100 + "%";
    const r2 = canvas.getBoundingClientRect();
    wrap.scrollLeft += r2.left + fx * r2.width - e.clientX;
    wrap.scrollTop += r2.top + fy * r2.height - e.clientY;
    const zv = $("#view-maps .zoom-v"); if (zv) zv.textContent = Math.round(z * 100) + "%";
  }, { passive: false });
  wrap.addEventListener("contextmenu", e => e.preventDefault());
  wrap.addEventListener("mousedown", e => {
    if (e.button !== 1 && e.button !== 2) return;
    e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY, sl = wrap.scrollLeft, st = wrap.scrollTop;
    wrap.classList.add("panning");
    const move = ev => { wrap.scrollLeft = sl - (ev.clientX - x0); wrap.scrollTop = st - (ev.clientY - y0); };
    const up = () => { wrap.classList.remove("panning"); window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); };
    window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
  });
}
let polyDraft = null;   // рисуемый многоугольник: [[x%, y%], …]
function newLocation(m, extra) {
  const nl = { id: uid("l"), name: "Локация " + (m.locations.length + 1), target: "", time: 1, periods: [], cond: "", empty: "", events: [], ...extra };
  if (nl.shape === "poly") polyBBox(nl);
  m.locations.push(nl);
  mapsState.loc = nl.id;
  changed(true); renderMaps();
  setTimeout(() => $("#view-maps .loc-name")?.select(), 0);
}
function setupCanvas(canvas, m) {
  const pctPos = e => {
    const r = canvas.getBoundingClientRect();
    return { x: Math.max(0, Math.min(100, (e.clientX - r.left) / r.width * 100)), y: Math.max(0, Math.min(100, (e.clientY - r.top) / r.height * 100)) };
  };
  const round = v => Math.round(v * 10) / 10;
  const aspect = () => { const r = canvas.getBoundingClientRect(); return r.width / r.height; };   // % по x → % по y для квадрата
  // ---- черновик многоугольника ----
  const draftSvg = document.createElement("div");
  draftSvg.className = "poly-draft";
  canvas.append(draftSvg);
  let cursor = null;
  const drawDraft = () => {
    if (!polyDraft) { draftSvg.innerHTML = ""; return; }
    const pts = polyDraft.map(p => p.join(",")).join(" ") + (cursor ? ` ${cursor.x},${cursor.y}` : "");
    draftSvg.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points="${pts}" vector-effect="non-scaling-stroke"/></svg>` +
      polyDraft.map(([x, y], i) => `<i class="${i === 0 ? "first" : ""}" style="left:${x}%;top:${y}%"></i>`).join("");
  };
  const finishPoly = () => {
    const pts = polyDraft; polyDraft = null; drawDraft();
    if (pts && pts.length >= 3) newLocation(m, { shape: "poly", pts: pts.map(p => [round(p[0]), round(p[1])]) });
  };
  canvas._polyKey = e => {
    if (!polyDraft) return false;
    if (e.key === "Escape") { polyDraft = null; drawDraft(); return true; }
    if (e.key === "Enter") { finishPoly(); return true; }
    if (e.key === "Backspace") { polyDraft.pop(); if (!polyDraft.length) polyDraft = null; drawDraft(); return true; }
    return false;
  };
  canvas.addEventListener("mousemove", e => { if (polyDraft) { cursor = pctPos(e); drawDraft(); } });
  canvas.addEventListener("dblclick", e => {
    if (mapsState.tool === "poly" && polyDraft) { polyDraft.pop(); finishPoly(); return; }
    // двойной клик по краю выбранного многоугольника — новая точка
    const loc = curLoc();
    if (!loc || !isPolyLoc(loc) || !e.target.closest(`.loc[data-id="${loc.id}"]`)) return;
    const p = pctPos(e);
    let best = 0, bd = Infinity;
    loc.pts.forEach((a, i) => {
      const b = loc.pts[(i + 1) % loc.pts.length];
      const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(a[0] + t * dx - p.x, a[1] + t * dy - p.y);
      if (d < bd) { bd = d; best = i; }
    });
    loc.pts.splice(best + 1, 0, [round(p.x), round(p.y)]);
    polyBBox(loc); changed(true); renderMaps();
  });
  canvas.addEventListener("mousedown", e => {
    if (e.button !== 0) return;
    e.preventDefault();
    const p0 = pctPos(e);
    // ---- рисование многоугольника ----
    if (mapsState.tool === "poly" && (polyDraft || !e.target.classList.contains("pt") && !e.target.classList.contains("rz"))) {
      if (e.detail > 1) return;   // второй клик двойного — его обработает dblclick
      if (!polyDraft) polyDraft = [];
      const f = polyDraft[0], r = canvas.getBoundingClientRect();
      if (f && polyDraft.length >= 3 && Math.hypot((f[0] - p0.x) / 100 * r.width, (f[1] - p0.y) / 100 * r.height) < 10) { finishPoly(); return; }
      polyDraft.push([p0.x, p0.y]); drawDraft();
      return;
    }
    const locEl = e.target.closest(".loc");
    let mode, loc, start, ghost, ptI = -1;
    if (locEl) {
      loc = m.locations.find(l => l.id === locEl.dataset.id);
      if (e.target.classList.contains("pt")) {
        ptI = Number(e.target.dataset.i);
        if (e.altKey) { if (loc.pts.length > 3) { loc.pts.splice(ptI, 1); polyBBox(loc); changed(true); renderMaps(); } return; }
        mode = "pt";
      } else mode = e.target.classList.contains("rz") ? "resize" : "move";
      start = { ...loc, pts: loc.pts ? loc.pts.map(p => [...p]) : null };
      if (mapsState.loc !== loc.id) {
        mapsState.loc = loc.id;
        canvas.querySelectorAll(".loc").forEach(x => { x.classList.toggle("sel", x === locEl); const o = m.locations.find(l => l.id === x.dataset.id); if (o) paintLoc(x, o); });
      }
    } else {
      mode = "draw";
      ghost = h("div", { class: "loc ghost" });
      canvas.append(ghost);
    }
    let moved = false;
    const rectOf = (p, shift) => {
      let w = p.x - p0.x, hh = p.y - p0.y;
      if (shift) { const s = Math.max(Math.abs(w), Math.abs(hh) / aspect()); w = Math.sign(w || 1) * s; hh = Math.sign(hh || 1) * s * aspect(); }
      const x = Math.max(0, Math.min(p0.x, p0.x + w)), y = Math.max(0, Math.min(p0.y, p0.y + hh));
      return { x, y, w: Math.min(Math.abs(w), 100 - x), h: Math.min(Math.abs(hh), 100 - y) };
    };
    const move = ev => {
      const p = pctPos(ev); moved = true;
      if (mode === "draw") {
        const r = rectOf(p, ev.shiftKey);
        Object.assign(ghost.style, { left: r.x + "%", top: r.y + "%", width: r.w + "%", height: r.h + "%" });
        return;
      }
      if (mode === "pt") {
        loc.pts[ptI] = [round(p.x), round(p.y)];
        polyBBox(loc);
      } else if (mode === "move") {
        const dx = Math.max(-start.x, Math.min(100 - start.x - start.w, p.x - p0.x)), dy = Math.max(-start.y, Math.min(100 - start.y - start.h, p.y - p0.y));
        loc.x = round(start.x + dx); loc.y = round(start.y + dy);
        if (start.pts) loc.pts = start.pts.map(([x, y]) => [round(x + dx), round(y + dy)]);
      } else {
        let w = start.w + p.x - p0.x, hh = start.h + p.y - p0.y;
        if (ev.shiftKey) { const s = Math.max(w / start.w, hh / start.h); w = start.w * s; hh = start.h * s; }   // пропорционально, как в фотошопе
        const k = Math.min(1, (100 - start.x) / Math.max(w, 0.01), (100 - start.y) / Math.max(hh, 0.01));
        if (ev.shiftKey) { w *= k; hh *= k; }
        loc.w = round(Math.max(1, Math.min(100 - start.x, w)));
        loc.h = round(Math.max(1, Math.min(100 - start.y, hh)));
        if (start.pts) loc.pts = start.pts.map(([x, y]) => [round(start.x + (x - start.x) * loc.w / start.w), round(start.y + (y - start.y) * loc.h / start.h)]);
      }
      paintLoc(locEl, loc);
    };
    const up = ev => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      if (mode === "draw") {
        ghost.remove();
        const r = rectOf(pctPos(ev), ev.shiftKey);
        if (r.w > 1 && r.h > 1) newLocation(m, { x: round(r.x), y: round(r.y), w: round(r.w), h: round(r.h) });
        else if (mapsState.loc) { mapsState.loc = null; renderMaps(); }
      } else if (moved) { changed(false); if (mode !== "move") renderMaps(); }
      else renderMaps();
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  });
}
