// ================= «Экран игры»: панели поверх игры (несколько HUD-окон) =================
// Панель — окошко на экране: дата, статы, портрет, текст, кнопки. Их может быть сколько угодно.

// разрешение игры (из gui.rpy проекта), по умолчанию 1280×720
function GW() { return (status.screen && status.screen.w) || 1280; }
function GH() { return (status.screen && status.screen.h) || 720; }
const gs = v => Math.round(v * GW() / 1280); // размер «как в 1280×720» → в пикселях этой игры

const PITEM_TYPES = {
  date: ["📅", "Дата и время"], stat: ["📊", "Стат"], text: ["✎", "Текст / значение"], image: ["🖼", "Картинка / портрет"],
  button: ["🔘", "Кнопка"], space: ["↕", "Отступ"],
};
const scr = { sel: localStorage.getItem("vne_panel") || "", itemOpen: null };

function panelsEdit() {
  if (!Array.isArray(P.ui.panels)) P.ui.panels = VNGen.legacyPanels(P).filter(p => p.items.length);
  for (const p of P.ui.panels) { p.id ||= uid("p"); p.items ||= []; for (const it of p.items) it.id ||= uid("i"); }
  return P.ui.panels;
}
function newPanelItem(type) {
  const d = { ...VNGen.PANEL_ITEM_DEFAULTS[type], type, id: uid("i") };
  for (const k of ["size", "nameW", "barW", "barH", "w", "h", "iconSize"]) if (typeof d[k] === "number") d[k] = gs(d[k]);
  if (type === "stat") { const s = P.stats[0]; d.stat = s ? s.id : ""; d.view = s && s.max !== "" && s.max != null ? "bar" : "number"; }
  if (type === "button") { d.action = moduleOn("items") && P.items.length ? "bag" : moduleOn("quests") && P.quests.length ? "journal" : "save"; d.text = VNGen.BUTTON_ACTIONS[d.action].replace(/^Открыть /, "").replace(/^./, c => c.toUpperCase()); }
  return d;
}
const PANEL_TEMPLATES = {
  empty: ["Пустая", () => ({ name: "Панель", items: [] })],
  portrait: ["Портрет + статы", () => ({ name: "Портрет", pos: "tl", layout: "portrait",
    items: [{ ...newPanelItem("image"), w: gs(110), h: gs(110) }, ...P.stats.slice(0, 2).map(s => ({ ...newPanelItem("stat"), stat: s.id, view: s.max !== "" && s.max != null ? "bar" : "number" }))] })],
  date: ["Дата и время", () => ({ name: "Дата", pos: "tc", items: [newPanelItem("date")] })],
  stats: ["Статы", () => ({ name: "Статы", pos: "tr", items: P.stats.map(s => ({ ...newPanelItem("stat"), stat: s.id, view: s.max !== "" && s.max != null ? "bar" : "number" })) })],
  buttons: ["Кнопки", () => ({ name: "Кнопки", pos: "bl", offY: gs(48), layout: "h", look: "none", padX: 0, padY: 0, spacing: gs(10),
    items: [moduleOn("items") && P.items.length ? { ...newPanelItem("button"), action: "bag", text: "Сумка" } : null,
      moduleOn("quests") && P.quests.length ? { ...newPanelItem("button"), action: "journal", text: "Задания" } : null,
      { ...newPanelItem("button"), action: "save", text: "Сохранить" }].filter(Boolean) })],
};
function addPanel(tpl) {
  const list = panelsEdit();
  const base = { ...VNGen.PANEL_DEFAULTS, id: uid("p"), offX: gs(12), offY: gs(12), padX: gs(16), padY: gs(10), spacing: gs(6), ...PANEL_TEMPLATES[tpl][1]() };
  let n = base.name, i = 2;
  while (list.some(p => p.name === n)) n = `${base.name} ${i++}`;
  base.name = n;
  list.push(base);
  scr.sel = base.id; localStorage.setItem("vne_panel", base.id);
  changed(true);
}

// загрузка картинки в images/ui и запись её имени в obj[key]
function uploadImg(obj, key, base, after) {
  return h("button", { class: "mini fixed", title: "Загрузить картинку с диска", onclick: async () => {
    if (!status.projectOk) return toast("Сначала укажите проект Ren'Py в настройках", true);
    const [f] = await pickFiles(false, "image/*"); if (!f) return;
    const name = VNGen.ident(base, "img").toLowerCase();
    try { await uploadFile(f, `images/ui/${name}${extOf(f)}`, true); } catch (e) { return toast(e.message, true); }
    obj[key] = name; await loadAssets(); changed(true); after && after();
  } }, "📁");
}

function screenSection(redraw) {
  const list = panelsEdit();
  let p = list.find(x => x.id === scr.sel) || list[0];
  if (p) scr.sel = p.id;
  const upd = structural => { changed(false); structural ? renderUI() : redraw(); };
  const pick = id => { scr.sel = id; localStorage.setItem("vne_panel", id); renderUI(); };

  const chips = h("div", { class: "panel-chips" },
    ...list.map(x => h("div", { class: "panel-chip" + (x === p ? " on" : "") + (x.show === false ? " off" : ""), onclick: () => pick(x.id) },
      h("button", { class: "eye", title: x.show === false ? "Скрыта в начале игры — нажмите, чтобы показывать" : "Видна в начале игры — нажмите, чтобы скрыть",
        onclick: e => { e.stopPropagation(); x.show = x.show === false; upd(true); } }, x.show === false ? "◌" : "●"),
      h("span", {}, x.name || "Панель"), h("span", { class: "muted" }, String(x.items.length)))),
    h("div", { class: "add-menu" },
      h("button", { class: "fixed" }, "+ Панель ▾"),
      h("div", { class: "add-pop" }, ...Object.entries(PANEL_TEMPLATES).map(([k, [t]]) => h("button", { onclick: () => addPanel(k) }, t)))));

  const head = [
    h("h2", {}, "Экран игры"),
    h("p", { class: "hint" }, "Панели поверх игры: дата, статы, портрет, текст, кнопки. Делайте сколько нужно — например, портрет со статами слева сверху и кнопки внизу. В превью панель можно перетащить мышкой."),
    chips,
  ];
  if (!p) return h("section", { class: "v-form" }, ...head, h("p", { class: "hint" }, "Панелей пока нет — на экране игры ничего не будет. Добавьте панель кнопкой выше."));

  const a = cfgFields(p, redraw);
  const POS = [["tl", "↖"], ["tc", "↑"], ["tr", "↗"], ["ml", "←"], [null, ""], ["mr", "→"], ["bl", "↙"], ["bc", "↓"], ["br", "↘"]];
  const idx = list.indexOf(p);
  const move = d => { list.splice(idx + d, 0, list.splice(idx, 1)[0]); upd(true); };

  const items = p.items.map((it, i) => itemCard(p, it, i, upd, redraw));
  return h("section", { class: "v-form" }, ...head,
    h("div", { class: "cfg-block" },
      h("div", { class: "row" },
        inp(p, "name", { placeholder: "Название панели", after: () => { redraw(); chips.querySelector(".on span:nth-child(2)").textContent = p.name; } }),
        h("button", { class: "mini fixed", title: "Выше (рисуется под другими)", disabled: idx === 0, onclick: () => move(-1) }, "↑"),
        h("button", { class: "mini fixed", title: "Ниже (рисуется поверх других)", disabled: idx === list.length - 1, onclick: () => move(1) }, "↓"),
        h("button", { class: "mini fixed", title: "Копия панели", onclick: () => {
          const c = JSON.parse(JSON.stringify(p)); c.id = uid("p"); c.name += " (копия)"; c.items.forEach(x => x.id = uid("i"));
          list.splice(idx + 1, 0, c); scr.sel = c.id; upd(true);
        } }, "⧉"),
        h("button", { class: "mini fixed danger", title: "Удалить панель", onclick: () => {
          if (p.items.length && !confirm(`Удалить панель «${p.name}»?`)) return;
          list.splice(idx, 1); upd(true);
        } }, "✕")),
      h("div", { class: "hud-top" },
        h("div", {}, h("div", { class: "field-label" }, "Угол экрана"),
          h("div", { class: "pos-grid" }, ...POS.map(([k, t]) => k
            ? h("button", { class: p.pos === k ? "on" : "", onclick: () => { p.pos = k; p.offX = k[1] === "c" ? 0 : gs(12); p.offY = k[0] === "m" ? 0 : gs(12); upd(true); } }, t)
            : h("span", {})))),
        h("div", { class: "hud-opts" },
          h("div", { class: "grid2" }, a.num("offX", "Сдвиг ↔", 12), a.num("offY", "Сдвиг ↕", 12)),
          h("div", { class: "row" }, h("span", { class: "fixed muted" }, "Элементы"),
            a.seg("layout", [["v", "столбиком"], ["h", "в строку"], ["portrait", "картинка + столбик"]])))),
      p.layout === "portrait" && p.items[0]?.type !== "image" ? h("p", { class: "warn-note" }, "Для «картинка + столбик» первым элементом поставьте картинку.") : null,
      h("div", { class: "row" }, h("span", { class: "fixed muted" }, "Фон"), a.seg("look", [["none", "нет"], ["color", "цвет"], ["image", "картинка"]])),
      p.look === "color" ? a.bgAlpha("bg", "alpha", "Цвет") : null,
      p.look === "image" ? h("div", { class: "row" }, ...imageField(p, "image", "картинка-рамка (растягивается по краям)"), uploadImg(p, "image", "panel_" + p.id, redraw)) : null,
      h("div", { class: "grid3" }, a.num("padX", "Поля ↔", 16), a.num("padY", "Поля ↕", 10), a.num("spacing", "Между элементами", 6)),
      h("details", { class: "more" }, h("summary", {}, "Когда показывать"),
        a.on("show", "Видна с начала игры"),
        h("label", {}, "Условие (необязательно)", inp(p, "cond", { class: "mono", placeholder: "напр. vne_day >= 2 or met_alice" })),
        h("p", { class: "hint" }, "Спрятать на время: команда «HUD» в сцене (все панели или одну), или кнопка с действием «Показать/скрыть панель»."))),
    h("h3", {}, "Что в панели"),
    ...items,
    !items.length ? h("p", { class: "hint" }, "Панель пустая — добавьте элементы.") : null,
    h("div", { class: "row wrap add-items" }, ...Object.entries(PITEM_TYPES).map(([k, [ic, t]]) =>
      h("button", { class: "fixed", onclick: () => { const it = newPanelItem(k); p.items.push(it); scr.itemOpen = it.id; upd(true); } }, `+ ${ic} ${t}`))));
}

function itemCard(p, it, i, upd, redraw) {
  const a = cfgFields(it, redraw);
  const [ic, tname] = PITEM_TYPES[it.type] || ["?", it.type];
  const open = scr.itemOpen === it.id;
  const move = d => { p.items.splice(i + d, 0, p.items.splice(i, 1)[0]); upd(true); };
  let title = tname, body = [], warn = null;
  const statOf = id => P.stats.find(s => s.id === id);
  switch (it.type) {
    case "date": {
      const cal = calendarOf();
      if (!cal.enabled) warn = "Календарь выключен (вкладка «Статы и время») — будет только номер дня.";
      body = [h("div", { class: "grid3" }, a.num("size", "Размер", gs(22)), a.color("color", "Цвет"), h("span"))];
      break;
    }
    case "stat": {
      const s = statOf(it.stat);
      title = s ? h("span", { style: `color:${s.color || "inherit"}` }, s.name || s.var) : "Стат не выбран";
      const hasMax = s && s.max !== "" && s.max != null;
      if (it.view === "bar" && s && !hasMax) warn = "У стата нет максимума — полосу не нарисовать, будет число.";
      body = [
        h("div", { class: "row" },
          h("select", { onchange: e => { it.stat = e.target.value; upd(true); } },
            h("option", { value: "" }, "— стат —"), ...P.stats.map(x => h("option", { value: x.id, selected: x.id === it.stat }, x.name || x.var))),
          a.seg("view", [["bar", "полоса"], ["number", "число"]])),
        h("div", { class: "row wrap" }, a.on("name", "подпись"), hasMax ? a.on("max", "как 7/10") : null),
        h("div", { class: "row" }, h("span", { class: "fixed muted" }, "Иконка"), ...imageField(it, "icon", "необязательно"), uploadImg(it, "icon", "icon_" + (s?.var || it.id), redraw)),
        h("div", { class: "grid4" }, a.num("size", "Текст", gs(18)), a.num("nameW", "Подпись", gs(120)),
          it.view === "bar" ? a.num("barW", "Полоса", gs(140)) : h("span"), it.view === "bar" ? a.num("barH", "Толщина", gs(12)) : h("span")),
      ];
      if (!P.stats.length) warn = "Статов пока нет — создайте их во вкладке «Статы и время».";
      break;
    }
    case "text":
      title = it.text ? `«${String(it.text).slice(0, 30)}»` : "Текст";
      body = [h("div", { class: "row text-ins" }, inp(it, "text", { placeholder: "напр. Деньги: [money] $", after: redraw }),
          h("select", { class: "fixed", title: "Вставить в текст значение переменной или стата", onchange: e => {
              if (!e.target.value) return;
              it.text = (it.text || "") + (it.text && !/\s$/.test(it.text) ? " " : "") + e.target.value; upd(true);
            } },
            h("option", { value: "" }, "+ значение…"),
            P.stats.length ? h("optgroup", { label: "Статы" }, ...P.stats.map(s => h("option", { value: `${s.name || s.var}: [${VNGen.ident(s.var || s.id, "stat")}]` }, s.name || s.var))) : null,
            P.variables.some(v => v.name) ? h("optgroup", { label: "Переменные" }, ...P.variables.filter(v => v.name).map(v => h("option", { value: `[${VNGen.ident(v.name)}]` }, v.name))) : null,
            h("optgroup", { label: "Время" }, h("option", { value: "День [vne_day]" }, "номер дня")))),
        h("div", { class: "grid3" }, a.num("size", "Размер", gs(18)), a.color("color", "Цвет"), h("span")),
        h("p", { class: "hint" }, "В квадратных скобках — переменные и статы: ", h("code", {}, "[money]"), ", ", h("code", {}, "[vne_day]"), ".")];
      break;
    case "image":
      title = it.image ? `Картинка ${it.image}` : "Картинка";
      body = [h("div", { class: "row" }, ...imageField(it, "image", "картинка или портрет"), uploadImg(it, "image", "hud_" + it.id, redraw)),
        h("div", { class: "grid3" }, a.num("w", "Ширина", gs(120)), a.num("h", "Высота", gs(120)), h("span")),
        h("p", { class: "hint" }, "Картинка вписывается в размер без растягивания. Меняющийся портрет: ", h("code", {}, "portrait_[mood]"),
          " — подставится значение переменной mood.")];
      if (!it.image) warn = "Картинка не выбрана.";
      break;
    case "button": {
      title = (it.text || it.icon || "Кнопка") + " → " + (VNGen.BUTTON_ACTIONS[it.action] || "?").toLowerCase();
      if (it.action === "bag" && !(moduleOn("items") && P.items.length)) warn = "Нет предметов или модуль выключен — кнопки не будет.";
      if (it.action === "journal" && !(moduleOn("quests") && P.quests.length)) warn = "Нет заданий или модуль выключен — кнопки не будет.";
      if (it.action === "notebook" && !(moduleOn("quests") && P.notes.length)) warn = "В блокноте нет записей или модуль выключен — кнопки не будет.";
      if (it.action === "relations" && !P.stats.some(s => s.owner && P.characters.some(c => c.id === s.owner))) warn = "Ни у одного персонажа нет отношений — кнопки не будет.";
      if (it.action === "phone" && !(moduleOn("phone") && ((P.phone?.contacts || []).length || (P.phone?.home && (P.phone?.apps || []).length)))) warn = "Нет контактов или модуль «Телефон» выключен — кнопки не будет.";
      if (it.action === "flow" && !P.flow?.on) warn = "Схема прохождения выключена (модуль во вкладке «Игра») — кнопки не будет.";
      if (it.action === "codex" && !(P.codex?.on && P.codex.entries?.some(e => e.name))) warn = "Энциклопедия выключена (модуль во вкладке «Игра») или пуста — кнопки не будет.";
      if (it.action === "profiles" && !P.characters.some(c => c.profile?.on)) warn = "Ни у одного персонажа не включён профиль — кнопки не будет.";
      if (!warn) warn = openActWarn(it.action);
      const others = panelsEdit().filter(x => x !== p);
      body = [
        inp(it, "text", { placeholder: "Текст кнопки", after: redraw }),
        h("div", { class: "btn-acts" }, h("div", { class: "field-label" }, "Что делает (по порядку)"),
          ...[it, ...(it.more || [])].map((x, k) => actionBlock(it, x, k, upd, redraw, others))),
        h("button", { class: "fixed", onclick: () => { (it.more ||= []).push({ action: "var", op: "+" }); upd(true); } }, "+ ещё действие"),
        h("details", { class: "more", open: !!it.cond }, h("summary", {}, "Когда доступна"),
          h("label", {}, "Условие (необязательно)", inp(it, "cond", { class: "mono", placeholder: "напр. money >= 10   или   vne_period == 2", after: redraw })),
          h("div", { class: "row" }, h("span", { class: "fixed muted" }, "Если нет"), a.seg("condMode", [["", "серая, не нажимается"], ["hide", "спрятать"]])),
          h("p", { class: "hint" }, "Имена переменных и статов — как в списке «Переменные» и в статах. Части дня считаются с 0: утро — 0, день — 1 и т. д.")),
        h("div", { class: "row" }, h("span", { class: "fixed muted" }, "Иконка"), ...imageField(it, "icon", "необязательно"), uploadImg(it, "icon", "btn_" + it.action, redraw)),
        it.icon ? a.on("hideText", "только иконка, без текста") : null,
        h("div", { class: "grid4" }, a.num("size", "Текст", gs(20)), it.icon ? a.num("iconSize", "Иконка", gs(48)) : h("span"),
          a.color("color", "Цвет"), a.color("hoverColor", "При наведении")),
        h("div", { class: "row" }, h("span", { class: "fixed muted" }, "Наведение"),
          a.seg("hover", [["light", "подсветка"], ["bg", "фон"], ["none", "ничего"]]),
          it.hover === "bg" ? h("input", { type: "color", value: it.hoverBg || "#2a4f6a", oninput: e => { it.hoverBg = e.target.value; upd(false); } }) : null),
        a.on("box", "Фон у кнопки"),
        it.box ? a.bgAlpha("bg", "alpha", "Цвет") : null,
      ];
      warn = warn || [it, ...(it.more || [])].map(actionWarn).find(Boolean) || "";
      if ((it.more || []).length) title += ` (+${it.more.length})`;
      break;
    }
    case "space":
      body = [h("div", { class: "grid3" }, a.num("size", "Размер", 10), h("span"), h("span"))];
      break;
  }
  return h("div", { class: "pitem" + (open ? " open" : "") },
    h("div", { class: "pitem-h", onclick: () => { scr.itemOpen = open ? null : it.id; renderUI(); } },
      h("span", { class: "ic" }, ic), h("b", {}, title), warn ? h("span", { class: "warn-dot", title: warn }, "⚠") : null, h("div", { class: "spacer" }),
      h("button", { class: "mini fixed", disabled: i === 0, onclick: e => { e.stopPropagation(); move(-1); } }, "↑"),
      h("button", { class: "mini fixed", disabled: i === p.items.length - 1, onclick: e => { e.stopPropagation(); move(1); } }, "↓"),
      h("button", { class: "mini fixed danger", onclick: e => { e.stopPropagation(); p.items.splice(i, 1); upd(true); } }, "✕")),
    open ? h("div", { class: "pitem-b" }, warn ? h("p", { class: "warn-note" }, warn) : null, ...body) : null);
}

// ---------- превью «экрана игры» ----------
// interactive: клик выбирает панель, перетаскивание двигает
function screenStage(interactive) {
  const panels = Array.isArray(P.ui.panels) ? VNGen.panelsOf(P) : VNGen.legacyPanels(P);
  const stage = h("div", { class: "mm-prev hud-prev-stage cq-stage scr-stage" });
  const gp = v => `${(Number(v) || 0) * 100 / GW()}cqw`;
  const cal = calendarOf();
  const vals = {};
  for (const s of P.stats) vals[s.var] = s.value ?? 0;
  for (const v of P.variables) vals[v.name] = v.value;
  vals.vne_day = cal.startDay || 1;
  const fill = t => String(t || "").replace(/\[(\w+)\]/g, (m, n) => n in vals ? vals[n] : m);
  const img = name => { const n = fill(name).toLowerCase(); return name ? assets.images.find(i => i.name === n) : null; };
  if (!panels.some(p => p.items.length)) stage.append(h("div", { class: "mm-note" }, "Панелей нет — на экране игры ничего не будет"));
  stage.append(qmPreviewBar());
  for (const p of panels) {
    const [ax, ay] = VNGen.PANEL_POS[p.pos] || [1, 0];
    const offX = Number(p.offX) || 0, offY = Number(p.offY) || 0;
    let st = "";
    st += ax === 0 ? `left:${gp(offX)};` : ax === 1 ? `right:${gp(offX)};` : `left:calc(50% + ${gp(offX)});`;
    st += ay === 0 ? `top:${gp(offY)};` : ay === 1 ? `bottom:${gp(offY)};` : `top:calc(50% + ${gp(offY)});`;
    st += `transform:translate(${ax === 0.5 ? "-50%" : "0"},${ay === 0.5 ? "-50%" : "0"});`;
    const bgImg = p.look === "image" && uiImgUrl(p.image);
    if (p.look === "color" && Number(p.alpha) > 0) st += `background:${hexAlpha(p.bg, p.alpha)};`;
    if (bgImg) st += `background:url("${bgImg}") center/100% 100%;`;
    st += `padding:${gp(p.padY)} ${gp(p.padX)};gap:${gp(p.spacing)};`;
    const box = h("div", { class: "pmock" + (p.id === scr.sel && interactive ? " sel" : "") + (p.show === false ? " hidden-start" : ""), style: st,
      title: p.name + (p.show === false ? " (скрыта в начале)" : "") });
    const el = it => {
      switch (it.type) {
        case "date": {
          const parts = [`День ${cal.startDay || 1}`];
          if (cal.enabled && cal.weekdays.length) parts.push(cal.weekdays[(Number(cal.startWeekday) || 0) % cal.weekdays.length]);
          if (cal.enabled && cal.periods.length) parts.push(cal.periods[Math.min(Number(cal.startPeriod) || 0, cal.periods.length - 1)]);
          return h("div", { style: `font-size:${gp(it.size)};color:${it.color || "#fff"}` }, parts.join(", "));
        }
        case "text": return it.text ? h("div", { style: `font-size:${gp(it.size)};color:${it.color || "#fff"}` }, fill(it.text)) : null;
        case "space": return h("div", { style: `width:${gp(it.size)};height:${gp(it.size)}` });
        case "image": {
          const a = img(it.image);
          return a ? h("img", { src: assetUrl(a.rel), style: `width:${gp(it.w)};height:${gp(it.h)};object-fit:contain` })
            : h("div", { class: "pm-noimg", style: `width:${gp(it.w)};height:${gp(it.h)}` }, "🖼");
        }
        case "stat": {
          const s = P.stats.find(x => x.id === it.stat); if (!s) return null;
          const lo = Number(s.min) || 0, hi = Number(s.max), val = Number(s.value) || 0, hasMax = s.max !== "" && s.max != null;
          const icon = it.icon && uiImgUrl(it.icon);
          return h("div", { class: "hud-mrow", style: `font-size:${gp(it.size)}` },
            icon ? h("img", { src: icon, style: `height:${gp(Number(it.size) + 6)}` }) : null,
            it.name !== false ? h("span", { style: `color:${s.color};min-width:${gp(it.nameW)}` }, s.name || s.var) : null,
            it.view === "bar" && hasMax ? h("div", { class: "hud-bar", style: `width:${gp(it.barW)};height:${gp(Math.max(2, Number(it.barH) || 12))}` },
              h("i", { style: `width:${Math.max(0, Math.min(100, (val - lo) / ((hi - lo) || 1) * 100))}%;background:${s.color}` })) : null,
            h("b", {}, String(val) + (it.max && hasMax ? "/" + s.max : "")));
        }
        case "button": {
          if (it.action === "bag" && !(moduleOn("items") && P.items.length)) return null;
          if (it.action === "journal" && !(moduleOn("quests") && P.quests.length)) return null;
          if (it.action === "notebook" && !(moduleOn("quests") && P.notes.length)) return null;
          if (it.action === "relations" && !P.stats.some(s => s.owner && P.characters.some(c => c.id === s.owner))) return null;
          if (it.action === "phone" && !(moduleOn("phone") && ((P.phone?.contacts || []).length || (P.phone?.home && (P.phone?.apps || []).length)))) return null;
          if (it.action === "flow" && !P.flow?.on) return null;
          if (it.action === "codex" && !(P.codex?.on && P.codex.entries?.some(e => e.name))) return null;
          if (it.action === "profiles" && !P.characters.some(c => c.profile?.on)) return null;
          const icon = it.icon && uiImgUrl(it.icon);
          const showText = !(it.hideText && icon) && it.text;
          const bg = it.box ? hexAlpha(it.bg, it.alpha) : "transparent";
          return h("div", { class: "btn-mock hov-" + (it.hover || "light"), style: `background:${bg};padding:${it.box || it.hover === "bg" ? `${gp(6)} ${gp(14)}` : 0};color:${it.color || "#fff"};font-size:${gp(it.size)};gap:${gp(8)};--hov:${it.hover === "bg" ? (it.hoverBg || "#2a4f6a") + "ee" : bg};--hovc:${it.hoverColor || "#fff"}` },
            icon ? h("img", { src: icon, style: `width:${gp(it.iconSize)};height:${gp(it.iconSize)}` }) : null,
            showText ? h("span", {}, it.text) : null);
        }
      }
      return null;
    };
    const its = p.items || [];
    if (p.layout === "portrait" && its[0] && its[0].type === "image") {
      box.style.flexDirection = "row"; box.style.alignItems = "center";
      box.append(el(its[0]) || "", h("div", { style: `display:flex;flex-direction:column;gap:${gp(p.spacing)}` }, ...its.slice(1).map(el).filter(Boolean)));
    } else {
      box.style.flexDirection = p.layout === "h" ? "row" : "column";
      box.style.alignItems = p.layout === "h" ? "center" : ax === 1 ? "flex-end" : ax === 0.5 ? "center" : "flex-start";
      box.append(...its.map(el).filter(Boolean));
    }
    if (!box.children.length) { if (!interactive) continue; box.append(h("span", { class: "muted", style: "font-size:11px" }, p.name + " (пусто)")); }
    if (interactive) dragPanel(box, p, stage);
    stage.append(box);
  }
  return stage;
}
// перетаскивание панели в превью: угол выбирается по тому, куда ближе
function dragPanel(box, pv, stage) {
  box.onpointerdown = e => {
    if (e.button !== 0) return;
    e.preventDefault();
    const p = (P.ui.panels || []).find(x => x.id === pv.id); if (!p) return;
    if (scr.sel !== p.id) { scr.sel = p.id; localStorage.setItem("vne_panel", p.id); }
    stage.querySelectorAll(".pmock.sel").forEach(x => x.classList.remove("sel")); box.classList.add("sel");
    const sr = stage.getBoundingClientRect(), br = box.getBoundingClientRect();
    const sx = e.clientX, sy = e.clientY;
    let moved = false;
    box.setPointerCapture(e.pointerId);
    box.onpointermove = ev => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      moved = true;
      box.style.translate = `${dx}px ${dy}px`;
    };
    box.onpointerup = ev => {
      box.onpointermove = box.onpointerup = null;
      if (!moved) { renderUI(); return; }
      const k = GW() / sr.width;
      const l = (br.left - sr.left + ev.clientX - sx) * k, t = (br.top - sr.top + ev.clientY - sy) * k;
      const w = br.width * k, hh = br.height * k;
      const cx = (l + w / 2) / GW(), cy = (t + hh / 2) / GH();
      const ax = cx < 1 / 3 ? 0 : cx > 2 / 3 ? 1 : 0.5, ay = cy < 1 / 3 ? 0 : cy > 2 / 3 ? 1 : 0.5;
      p.pos = (ay === 0 ? "t" : ay === 1 ? "b" : "m") + (ax === 0 ? "l" : ax === 1 ? "r" : "c");
      if (p.pos === "mc") p.pos = "tc";
      const [nx, ny] = VNGen.PANEL_POS[p.pos];
      p.offX = Math.round(nx === 0 ? l : nx === 1 ? GW() - l - w : l + w / 2 - GW() / 2);
      p.offY = Math.round(ny === 0 ? t : ny === 1 ? GH() - t - hh : t + hh / 2 - GH() / 2);
      changed(false); renderUI();
    };
  };
}
function hudStage() { return screenStage(false); }

// заметка для вкладок «Предметы» / «Задания»: есть ли кнопка на экране
function panelButtonNote(action, label) {
  const has = (Array.isArray(P.ui.panels) ? P.ui.panels : VNGen.legacyPanels(P)).some(p => (p.items || []).some(it => it.type === "button" && it.action === action));
  const go = () => { uiState.tab = "screen"; localStorage.setItem("vne_uitab", "screen"); setView("ui"); };
  return h("div", { class: "row" },
    h("span", { class: "muted" }, has ? `Кнопка «${label}» есть на экране игры.` : `Кнопки «${label}» на экране игры нет — игрок не сможет открыть ${action === "bag" ? "сумку" : action === "notebook" ? "блокнот" : action === "relations" ? "окно отношений" : action === "phone" ? "телефон" : "журнал"}.`),
    has ? h("button", { class: "link-btn fixed", onclick: go }, "Вид и положение →")
      : h("button", { class: "fixed", onclick: () => {
        const list = panelsEdit();
        let p = list.find(x => x.items.some(it => it.type === "button"));
        if (!p) { addPanel("empty"); p = list[list.length - 1]; Object.assign(p, { name: "Кнопки", pos: "bl", offY: gs(48), layout: "h", look: "none", padX: 0, padY: 0 }); }
        p.items.push({ ...newPanelItem("button"), action, text: label });
        scr.sel = p.id; changed(true); go();
      } }, "+ Добавить кнопку"));
}


// ---- действия кнопок: сгруппированный список ----
const MENU_ACTS = ["save", "load", "prefs", "history", "menu"];
const MENU_ACT_NAMES = { save: "Сохранить", load: "Загрузить", prefs: "Настройки", history: "История реплик", menu: "Меню игры (пауза)" };
const ACTION_GROUPS = [
  ["Открыть", [["bag", "Сумку"], ["journal", "Задания"], ["notebook", "Блокнот"], ["relations", "Отношения"], ["phone", "Телефон"], ["flow", "Схему прохождения"], ["codex", "Энциклопедию"], ["profiles", "Профили персонажей"], ["gallery", "Галерею"], ["achievements", "Достижения"], ["music", "Музыку"], ["chapters", "Главы"], ["map", "Карту"], ["panel", "Показать/скрыть панель"], ["gamemenu", "Пункт меню игры…"]]],
  ["Сюжет и игра", [["var", "Изменить переменную или стат"], ["scene", "Перейти в сцену"], ["time", "Сдвинуть время"], ["skip", "Пропуск"], ["auto", "Авточтение"]]],
  ["Звук и сообщения", [["sound", "Проиграть звук"], ["notify", "Показать уведомление"], ["window", "Окно с информацией"]]],
  ["Другое", [["code", "Своё действие (код)"]]],
];
function buttonActionSelect(it, upd) {
  const cur = MENU_ACTS.includes(it.action) ? "gamemenu" : it.action;
  return h("select", { onchange: e => {
      const v = e.target.value;
      it.action = v === "gamemenu" ? "save" : v;
      if (v === "var" && !it.op) it.op = "+";
      upd(true);
    } },
    ...ACTION_GROUPS.map(([g, list]) => h("optgroup", { label: g },
      ...list.map(([k, t]) => h("option", { value: k, selected: cur === k }, t)))));
}
function varActionFields(it, upd, a) {
  const st = String(it.target || "").startsWith("s:") && P.stats.find(x => "s:" + x.id === it.target);
  const vars = P.variables.filter(v => v.name);
  return h("div", { class: "v-form" },
    h("div", { class: "row" }, h("span", { class: "fixed muted" }, "Что"),
      h("select", { onchange: e => { it.target = e.target.value; if (it.target.startsWith("s:") && it.op === "toggle") it.op = "+"; upd(true); } },
        h("option", { value: "" }, P.stats.length || vars.length ? "— переменная или стат —" : "нет ни статов, ни переменных"),
        P.stats.length ? h("optgroup", { label: "Статы" }, ...P.stats.map(s => h("option", { value: "s:" + s.id, selected: it.target === "s:" + s.id }, s.name || s.var))) : null,
        vars.length ? h("optgroup", { label: "Переменные" }, ...vars.map(v => h("option", { value: "v:" + v.name, selected: it.target === "v:" + v.name }, v.name))) : null)),
    h("div", { class: "row" }, a.seg("op", [["+", "прибавить"], ["-", "отнять"], ["=", "сделать равным"], ...(st ? [] : [["toggle", "вкл/выкл"]])]),
      it.op === "toggle" ? null : inp(it, "value", { placeholder: it.op === "=" ? (st ? "напр. 0" : 'напр. 100, True или "текст"') : "1", style: "width:120px" })),
    h("p", { class: "hint" }, it.op === "toggle" ? "Переключает переменную True ↔ False — удобно для «фонарик вкл/выкл»."
      : st ? `Стат не выйдет за свои пределы${st.max !== "" && st.max != null ? ` (${st.min || 0}…${st.max})` : ""}.`
      : "Значение пишется как в Ren'Py: число, True/False или текст в кавычках."));
}

// «Открыть …» для галереи, достижений, музыки, глав: есть ли что открывать
function openActWarn(a) {
  if (a === "gallery" && !(P.gallery || []).some(g => String(g.image || "").trim())) return "В галерее нет картинок (Игра → Галерея и награды) — кнопки не будет.";
  if (a === "achievements" && !(P.achievements || []).some(x => String(x.name || "").trim())) return "Достижений нет (Игра → Галерея и награды) — кнопки не будет.";
  if (a === "music" && !(P.music || []).some(t => String(t.file || "").trim())) return "В музыкальной комнате нет треков (Игра → Галерея и награды) — кнопки не будет.";
  if (a === "chapters" && !P.scenes.some(s => s.lines.some(l => l.type === "chapter"))) return "В сюжете нет команды «Глава» — кнопки не будет.";
  return "";
}
function actionWarn(x) {
  if (x.action === "panel" && !x.panel) return "Выберите панель, которую кнопка показывает и прячет.";
  if (x.action === "var" && !x.target) return "Выберите переменную или стат, который меняет кнопка.";
  if (x.action === "scene" && !P.scenes.some(s => s.id === x.scene)) return "Выберите сцену, в которую переходит кнопка.";
  if (x.action === "map" && !P.maps.some(m => m.id === x.map)) return P.maps.length ? "Выберите, какую карту открывает кнопка." : "В проекте ещё нет карт — создайте карту на вкладке «Сюжет».";
  if (x.action === "sound" && !String(x.sound || "").trim()) return "Выберите звук.";
  if (x.action === "window" && !String(x.title || "").trim() && !String(x.body || "").trim()) return "Напишите заголовок или текст окна.";
  return "";
}
// одно действие кнопки: выбор действия + его поля; k > 0 — дополнительные действия (можно удалить и переставить)
function actionBlock(it, x, k, upd, redraw, others) {
  const a = cfgFields(x, redraw);
  const more = it.more || [];
  const ctrl = k > 0 ? [
    h("button", { class: "mini fixed", title: "Выше", onclick: () => { if (k > 1) { more.splice(k - 2, 0, more.splice(k - 1, 1)[0]); upd(true); } } }, "↑"),
    h("button", { class: "mini fixed danger", title: "Убрать действие", onclick: () => { more.splice(k - 1, 1); upd(true); } }, "✕")] : [];
  const sel = (key, ph, list) => h("select", { onchange: e => { x[key] = e.target.value; upd(false); } },
    h("option", { value: "" }, ph), ...list.map(([v, t]) => h("option", { value: v, selected: x[key] === v }, t)));
  const row = (label, ...c) => h("div", { class: "row" }, h("span", { class: "fixed muted" }, label), ...c);
  const fields = [];
  switch (MENU_ACTS.includes(x.action) ? "gamemenu" : x.action) {
    case "gamemenu": fields.push(row("Какой пункт", h("select", { onchange: e => { x.action = e.target.value; upd(true); } },
      ...MENU_ACTS.map(m => h("option", { value: m, selected: x.action === m }, MENU_ACT_NAMES[m]))))); break;
    case "var": fields.push(varActionFields(x, upd, a)); break;
    case "scene": fields.push(row("Куда", sel("scene", "— сцена —", P.scenes.map(s => [s.id, s.title || s.label])))); break;
    case "time": fields.push(h("div", { class: "row" }, a.seg("timeMode", [["", "сдвинуть на"], ["nextday", "до следующего дня"]]),
      x.timeMode === "nextday" ? null : inp(x, "n", { type: "number", min: 1, placeholder: "1", style: "width:70px" }),
      x.timeMode === "nextday" ? null : h("span", { class: "muted" }, "част(и) дня"))); break;
    case "panel": fields.push(row("Какую", sel("panel", "— панель —", others.map(o => [o.id, o.name])))); break;
    case "map": fields.push(row("Какую", sel("map", "— карта —", P.maps.map(m => [m.id, m.name]))),
      h("p", { class: "hint" }, "Игрок сразу переходит на карту — текущая сцена прерывается. Переходы (карта, сцена, пункты меню) всегда выполняются последними.")); break;
    case "sound": fields.push(row("Звук", inp(x, "sound", { list: "dlAudio", placeholder: "audio/click.ogg" }))); break;
    case "notify": fields.push(inp(x, "message", { placeholder: "напр. +5 монет   или   Монет: [money]" })); break;
    case "window": fields.push(inp(x, "title", { placeholder: "Заголовок окна" }),
      (() => { const ta = h("textarea", { rows: 3, placeholder: "Текст. Можно вставлять значения: Деньги: [money]", oninput: e => { x.body = e.target.value; changed(false); } }); ta.value = x.body || ""; return ta; })(),
      h("div", { class: "row" }, h("span", { class: "fixed muted" }, "Картинка"), ...imageField(x, "image", "необязательно"))); break;
    case "code": fields.push(inp(x, "code", { class: "mono", placeholder: 'напр. Jump("scene_5") или Show("my_screen")' })); break;
  }
  return h("div", { class: "btn-act" },
    h("div", { class: "row" }, h("span", { class: "fixed muted btn-act-n" }, (k + 1) + "."), buttonActionSelect(x, upd), ...ctrl),
    ...fields);
}
