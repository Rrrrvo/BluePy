"use strict";
// ================= интерфейс: главное меню и шрифты =================

const FONT_SLOTS = [
  { key: "text", name: "Реплики и варианты выбора", def: 22, sample: "Давным-давно в далёкой галактике…" },
  { key: "name", name: "Имена персонажей", def: 30, sample: "Ежик" },
  { key: "ui", name: "Интерфейс: меню и кнопки", def: 22, sample: "Начать · Загрузить · Настройки" },
];
const MENU_BTN_NAMES = { codex: "Энциклопедия (Игра → Энциклопедия)", profiles: "Профили персонажей (вкладка «Персонажи»)", chapters: "Главы (Игра → Главы)", flow: "Схема прохождения (Игра → Схема)", gallery: "Галерея (Игра → Галерея и награды)", endings: "Концовки (вкладка «Игра»)", achievements: "Достижения (Игра → Галерея и награды)", replay: "Повтор сцен (вкладка «Игра»)", music: "Музыка (Игра → Галерея и награды)", credits: "Титры (вкладка «Заставка и титры»)", start: "Начать игру", continue: "Продолжить (последнее сохранение)", load: "Загрузить", prefs: "Настройки", about: "Об игре", help: "Помощь", quit: "Выход" };

// @font-face для всех шрифтов проекта, чтобы превью показывало их вживую
// размер шрифта шаблона Ren'Py по умолчанию: шаблон считает от 720 строк, для 1080 — в 1,5 раза больше
const fontDef = d => Math.round(d * GH() / 720);
function fontFamily(rel) { return rel ? "vnef_" + rel.replace(/[^A-Za-z0-9]/g, "_") : ""; }
function updateFontFaces() {
  $("#fontFaces").textContent = (assets.fonts || []).map(f =>
    `@font-face { font-family: "${fontFamily(f.rel)}"; src: url("${assetUrl(f.rel)}"); }`).join("\n");
}
const cssFont = rel => rel ? `"${fontFamily(rel)}", sans-serif` : "";

async function uploadFonts() {
  if (!status.projectOk) return toast("Сначала укажите проект Ren'Py в настройках", true);
  const files = await pickFiles(true, ".ttf,.otf,.ttc");
  let last = null;
  for (const f of files) {
    const base = f.name.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "font";
    try { last = await uploadFile(f, `fonts/${base}${extOf(f)}`, true); } catch (e) { toast(e.message, true); }
  }
  await loadAssets();
  if (last) toast("Шрифт загружен: " + last);
  renderUI();
  return last;
}

function fontSelect(obj, key, after) {
  return h("select", { onchange: e => { obj[key] = e.target.value; changed(false); after?.(); } },
    h("option", { value: "" }, "Стандартный (DejaVuSans)"),
    ...(assets.fonts || []).map(f => h("option", { value: f.rel, selected: obj[key] === f.rel, style: `font-family:${cssFont(f.rel)}` }, f.rel.replace(/^fonts\//, ""))));
}

function renderUI() {
  updateFontFaces();
  const root = $("#view-ui"), was = root.querySelector(".ui-forms");
  const keep = was && was.dataset.tab === uiState.tab ? was.scrollTop : 0; // правка не должна отматывать форму вверх
  root.innerHTML = "";
  const menu = P.ui.menu, fonts = P.ui.fonts;
  const tab = UI_TABS.some(t => t[0] === uiState.tab) ? uiState.tab : "menu";
  const preview = h("div", { class: "ui-preview" });
  const redraw = () => {
    preview.innerHTML = "";
    if (tab === "screen") preview.append(screenStage(true));
    else if (tab === "say") preview.append(sayStage("say"), sayStage("choice"));
    else if (tab === "splash") preview.append(splashStage(), creditsStage());
    else if (tab === "fonts") preview.append(dialoguePreview(), menuPreview());
    else if (tab === "windows") preview.append(windowsPreview());
    else if (tab === "minigames") preview.append(mgPreview());
    else preview.append(menuPreview());
  };

  // ---------- главное меню ----------
  const btnRows = menu.buttons.map((b, i) => h("div", { class: "row menu-btn" },
    h("input", { type: "checkbox", class: "fixed", checked: b.show !== false, title: "Показывать", onchange: e => { b.show = e.target.checked; changed(false); redraw(); } }),
    inp(b, "text", { placeholder: MENU_BTN_NAMES[b.id], after: redraw }),
    h("span", { class: "muted fixed", style: "width:150px;font-size:11px" }, MENU_BTN_NAMES[b.id]),
    h("button", { class: "mini fixed", disabled: i === 0, onclick: () => { menu.buttons.splice(i - 1, 0, menu.buttons.splice(i, 1)[0]); changed(true); } }, "↑"),
    h("button", { class: "mini fixed", disabled: i === menu.buttons.length - 1, onclick: () => { menu.buttons.splice(i + 1, 0, menu.buttons.splice(i, 1)[0]); changed(true); } }, "↓")));

  const uploadTo = (field, folder, base, accept) => async () => {
    if (!status.projectOk) return toast("Сначала укажите проект Ren'Py в настройках", true);
    const [f] = await pickFiles(false, accept); if (!f) return;
    const rel = `${folder}/${base}${extOf(f)}`;
    try { await uploadFile(f, rel, true); } catch (e) { return toast(e.message, true); }
    menu[field] = folder === "images/menu" ? base : rel;
    await loadAssets(); changed(true);
  };

  const menuSec = h("section", { class: "v-form" },
    h("h2", {}, "Главное меню"),
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!menu.enabled, onchange: e => { menu.enabled = e.target.checked; changed(true); } }),
      "Использовать своё главное меню (иначе — стандартное из шаблона Ren'Py)"),
    menu.enabled ? h("div", { class: "ui-grid" },
      h("label", {}, "Фон меню", h("div", { class: "row" },
        inp(menu, "bg", { list: "dlImages", placeholder: "пусто — фон из шаблона", after: redraw }),
        h("button", { class: "fixed", onclick: uploadTo("bg", "images/menu", "menu_bg", "image/*") }, "Загрузить…"))),
      h("label", {}, "Музыка меню", h("div", { class: "row" },
        inp(menu, "music", { list: "dlAudio", placeholder: "audio/menu.ogg" }),
        h("button", { class: "fixed", onclick: uploadTo("music", "audio", "menu_theme", "audio/*") }, "Загрузить…"))),
      h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!menu.frame, onchange: e => { menu.frame = e.target.checked; changed(false); redraw(); } }),
        "Затемнённая панель под кнопками"),

      h("h3", {}, "Название игры"),
      h("label", {}, "Текст", inp(menu, "title", { placeholder: "Название", after: redraw })),
      h("div", { class: "grid3" },
        h("label", {}, "Где", h("select", { onchange: e => { menu.titlePos = e.target.value; changed(false); redraw(); } },
          ...[["top", "сверху по центру"], ["center", "по центру"], ["left", "слева сверху"], ["right", "справа снизу"], ["hidden", "не показывать"]]
            .map(([v, t]) => h("option", { value: v, selected: menu.titlePos === v }, t)))),
        h("label", {}, "Размер", inp(menu, "titleSize", { type: "number", min: "10", after: redraw })),
        h("label", {}, "Цвет", h("input", { type: "color", value: menu.titleColor || "#ffffff", oninput: e => { menu.titleColor = e.target.value; changed(false); redraw(); } }))),
      h("label", {}, "Шрифт названия", fontSelect(menu, "titleFont", redraw)),

      h("h3", {}, "Кнопки"),
      h("div", { class: "row" },
        h("span", { class: "fixed muted" }, "Расположение"),
        h("div", { class: "seg" }, ...[["left", "слева"], ["center", "по центру"], ["right", "справа"], ["bottom", "внизу в ряд"]].map(([v, t]) =>
          h("button", { class: (menu.layout || "left") === v ? "on" : "", onclick: () => { menu.layout = v; changed(true); } }, t)))),
      h("div", { class: "grid3" },
        h("label", {}, "Размер текста", inp(menu, "btnSize", { type: "number", placeholder: String(fontDef(22)), after: redraw })),
        h("label", {}, "Цвет", h("input", { type: "color", value: menu.btnColor || "#888888", oninput: e => { menu.btnColor = e.target.value; changed(false); redraw(); } })),
        h("label", {}, "При наведении", h("input", { type: "color", value: menu.btnHover || "#66c1e0", oninput: e => { menu.btnHover = e.target.value; changed(false); redraw(); } }))),
      ...btnRows,
      h("p", { class: "hint" }, "Галочка — показывать кнопку. Текст можно переименовать, порядок — стрелками. «Продолжить» появляется, только если есть сохранения.")
    ) : null);

  // ---------- шрифты ----------
  const fontsSec = h("section", { class: "v-form" },
    h("h2", {}, "Шрифты", h("button", { class: "mini", style: "margin-left:10px", onclick: uploadFonts }, "+ загрузить .ttf / .otf")),
    !(assets.fonts || []).length ? h("p", { class: "hint" }, "В проекте пока нет своих шрифтов. Загрузите файлы .ttf или .otf — они сохранятся в game/fonts. Для русского текста шрифт должен поддерживать кириллицу.") : null,
    ...FONT_SLOTS.map(sl => {
      const f = fonts[sl.key] ||= { file: "", size: "" };
      return h("div", { class: "font-slot" },
        h("div", { class: "row" },
          h("b", { style: "flex:1" }, sl.name),
          h("span", { class: "fixed muted" }, "размер"),
          inp(f, "size", { type: "number", min: "8", placeholder: String(fontDef(sl.def)), style: "flex:0 0 70px", after: redraw })),
        fontSelect(f, "file", () => { redraw(); renderUI(); }),
        h("div", { class: "font-sample", style: `font-family:${cssFont(f.file) || "inherit"};font-size:${Math.min(36, Math.round((Number(f.size) || fontDef(sl.def)) * 720 / GH()))}px` }, sl.sample));
    }),
    h("p", { class: "hint" }, `Размеры — в пикселях игры ${GW()}×${GH()}. Пустое поле — стандартный размер шаблона.`));

  const tabs = h("div", { class: "subtabs" }, ...UI_TABS.map(([k, t]) =>
    h("button", { class: k === tab ? "on" : "", onclick: () => { uiState.tab = k; localStorage.setItem("vne_uitab", k); renderUI(); } }, t)));
  const form = tab === "say" ? saySection(redraw) : tab === "splash" ? splashSection(redraw) : tab === "fonts" ? fontsSec
    : tab === "screen" ? h("div", {}, screenSection(redraw), qmSection(redraw))
    : tab === "windows" ? windowsSection(redraw) : tab === "minigames" ? h("div", {}, mgSection(redraw), uiState.mgKind === "pipes" ? pipesSection(redraw) : null) : menuSec;
  const mg = tab === "minigames" ? mgPreviewKind() : "";
  root.append(h("div", { class: "ui-forms", "data-tab": tab }, tabs, form),
    h("section", { class: "v-form ui-right" }, h("h2", {}, "Превью"), preview,
      h("p", { class: "hint" }, mg ? (mgUses(mg).some(x => x.l.type !== "choice") ? "Превью приблизительное. Кнопка запустит эту игру из вашего сюжета — сразу, без сцен вокруг." : "Превью приблизительное. Кнопка запустит пример этой игры — в сюжете её пока нет.") : "Превью приблизительное. Точный вид — кнопка «▶ Запустить»: игра откроется с главного меню."),
      mg ? h("button", { class: "primary", onclick: () => mgTryKind(mg) }, `▶ Попробовать «${mgKindName(mg)}» в игре`) : h("button", { class: "primary", onclick: () => runGame(null) }, "▶ Посмотреть в игре")));
  redraw();
  if (keep) root.querySelector(".ui-forms").scrollTop = keep;
}

// ---------- подвкладки ----------
const UI_TABS = [["menu", "Главное меню"], ["screen", "Экран игры (HUD)"], ["say", "Диалог и выбор"], ["windows", "Окна и настройки"], ["minigames", "Мини-игры"], ["splash", "Заставка и титры"], ["fonts", "Шрифты"]];
const uiState = { tab: { hud: "screen", buttons: "screen" }[localStorage.getItem("vne_uitab")] || localStorage.getItem("vne_uitab") || "menu" };

function menuPreview() {
  const menu = P.ui.menu, fonts = P.ui.fonts;
  const box = h("div", { class: "mm-prev cq-stage" });
  const bg = menu.enabled && menu.bg ? assets.images.find(i => i.name === String(menu.bg).toLowerCase()) : null;
  box.style.backgroundImage = bg ? `url("${assetUrl(bg.rel)}")` : status.projectOk ? `url("${assetUrl("gui/main_menu.png")}")` : "";
  if (!menu.enabled) { box.append(h("div", { class: "mm-note" }, "Стандартное меню шаблона")); return box; }
  if (menu.frame) box.append(h("div", { class: "mm-frame" }));
  const layout = menu.layout || "left";
  const btns = h("div", { class: "mm-btns " + layout, style: `gap:${gpx((Number(menu.spacing) || (layout === "bottom" ? 40 : 6)) * GH() / 720)}` });
  for (const b of menu.buttons.filter(b => b.show !== false)) {
    const el = h("span", { class: "mm-btn", style: `font-size:${gpx(Number(menu.btnSize) || Number(fonts.ui?.size) || fontDef(22))};color:${menu.btnColor || "#888"};font-family:${cssFont(fonts.ui?.file) || "inherit"}` }, b.text || b.id);
    el.onmouseenter = () => el.style.color = menu.btnHover || "#66c1e0";
    el.onmouseleave = () => el.style.color = menu.btnColor || "#888";
    btns.append(el);
  }
  box.append(btns);
  if (menu.title && menu.titlePos !== "hidden")
    box.append(h("div", { class: "mm-title " + (menu.titlePos || "top"), style: `font-size:${gpx(Number(menu.titleSize) || 60)};color:${menu.titleColor || "#fff"};font-family:${cssFont(menu.titleFont) || "inherit"}` }, menu.title));
  return box;
}

function dialoguePreview() {
  const f = P.ui.fonts;
  const c = P.characters[0];
  return h("div", { class: "dlg-prev cq-stage" },
    h("div", { class: "dlg-box" },
      h("div", { style: `font-family:${cssFont(f.name?.file) || "inherit"};font-size:${gpx(Number(f.name?.size) || fontDef(30))};color:${c?.color || "#fff"}` }, c?.name || "Имя"),
      h("div", { style: `font-family:${cssFont(f.text?.file) || "inherit"};font-size:${gpx(Number(f.text?.size) || fontDef(22))}` }, "Так будет выглядеть реплика персонажа в игре.")));
}

VIEWS.ui = { render: renderUI };

// ---------- общие поля для форм ----------
function cfgEdit(key, defs) { P.ui[key] = Object.assign({}, defs, P.ui[key] || {}); return P.ui[key]; }
function cfgFields(obj, redraw) {
  const upd = structural => { changed(false); structural ? renderUI() : redraw(); };
  return {
    upd,
    num: (key, label, ph, attrs = {}) => h("label", {}, label, inp(obj, key, { type: "number", placeholder: String(ph ?? ""), after: redraw, ...attrs })),
    color: (key, label) => h("label", {}, label, h("input", { type: "color", value: obj[key] || "#ffffff", oninput: e => { obj[key] = e.target.value; upd(false); } })),
    bgAlpha: (colorKey, alphaKey, label) => h("div", { class: "row" }, h("span", { class: "fixed muted" }, label),
      h("input", { type: "color", value: obj[colorKey] || "#000000", oninput: e => { obj[colorKey] = e.target.value; upd(false); } }),
      h("span", { class: "fixed muted" }, "прозрачность"),
      h("input", { type: "range", min: "0", max: "100", value: obj[alphaKey], oninput: e => { obj[alphaKey] = Number(e.target.value); upd(false); } })),
    seg: (key, list) => h("div", { class: "seg" }, ...list.map(([v, t]) =>
      h("button", { class: (obj[key] ?? "") === v ? "on" : "", onclick: () => { obj[key] = v; upd(true); } }, t))),
    on: (key, text, after) => h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!obj[key],
      onchange: e => { obj[key] = e.target.checked; after && after(); upd(true); } }), text),
    image: (key, ph, folder) => h("div", { class: "row" }, ...imageField(obj, key, ph),
      h("button", { class: "mini fixed", title: "Загрузить картинку", onclick: async () => {
        if (!status.projectOk) return toast("Сначала укажите проект Ren'Py в настройках", true);
        const [f] = await pickFiles(false); if (!f) return;
        const name = `${folder}_${key}`.toLowerCase();
        try { await uploadFile(f, `images/ui/${name}${extOf(f)}`, true); } catch (e) { return toast(e.message, true); }
        obj[key] = name; await loadAssets(); upd(true);
      } }, "📁")),
  };
}
const hexAlpha = (c, a) => (c || "#000000") + Math.round((Number(a) || 0) * 2.55).toString(16).padStart(2, "0");
const gpx = v => `${(Number(v) || 0) * 100 / GW()}cqw`; // пиксели игры → ширина превью
// стандартные размеры рассчитаны на 1280×720: в игре другого разрешения подгоняем их при включении
function fitDefaults(obj, defs) {
  const k = GW() / 1280; if (k === 1) return;
  const SKIP = ["alpha", "hoverAlpha", "nameAlpha", "width", "dur", "speed", "time"];
  for (const [key, v] of Object.entries(defs)) if (typeof v === "number" && !SKIP.includes(key) && Number(obj[key]) === v) obj[key] = Math.round(v * k);
}
const uiImgUrl = name => { const a = name && assets.images.find(i => i.name === String(name).toLowerCase()); return a ? assetUrl(a.rel) : null; };

// ---------- окно диалога и кнопки выбора ----------
function saySection(redraw) {
  const say = cfgEdit("say", VNGen.SAY_DEFAULTS), ch = cfgEdit("choice", VNGen.CHOICE_DEFAULTS);
  const a = cfgFields(say, redraw), b = cfgFields(ch, redraw);
  return h("section", { class: "v-form" },
    h("h2", {}, "Окно диалога"),
    a.on("enabled", "Своё оформление окна диалога (иначе — стандартное из шаблона Ren'Py)", () => say.enabled && fitDefaults(say, VNGen.SAY_DEFAULTS)),
    say.enabled ? h("div", { class: "cfg-block" },
      h("div", { class: "row" }, h("span", { class: "fixed muted" }, "Фон окна"), a.seg("look", [["color", "цвет"], ["image", "картинка"], ["template", "из шаблона"]])),
      say.look === "color" ? a.bgAlpha("bg", "alpha", "Цвет") : say.look === "image" ? a.image("image", "картинка окна (растянется)", "say") : null,
      h("div", { class: "grid3" }, a.num("height", "Высота окна", 185), a.num("width", "Ширина, % экрана", 100, { min: "20", max: "100" }), a.num("bottom", "Отступ снизу", 0)),
      h("h3", {}, "Текст реплики"),
      h("div", { class: "grid3" }, a.num("textSize", "Размер", 22), a.color("textColor", "Цвет"), h("span")),
      h("div", { class: "grid3" }, a.num("textX", "Слева (x)", 268), a.num("textY", "Сверху (y)", 50), a.num("textW", "Ширина строки", 744)),
      h("h3", {}, "Имя говорящего"),
      h("div", { class: "grid3" }, a.num("nameSize", "Размер", 30), a.num("nameX", "Слева (x)", 240), a.num("nameY", "Сверху (y)", 0)),
      h("div", { class: "row" },
        h("label", { class: "chk fixed" }, h("input", { type: "checkbox", checked: !!say.nameBg, onchange: e => { say.nameBg = e.target.checked ? "#2a4f6a" : ""; a.upd(true); } }), "плашка под именем"),
        say.nameBg ? a.bgAlpha("nameBg", "nameAlpha", "") : null),
      h("p", { class: "hint" }, `Координаты — внутри окна, в пикселях игры ${GW()}×${GH()}. Отрицательный y у имени поднимет его над окном. Цвет имени задаётся у каждого персонажа.`),
      h("div", {}, h("button", { onclick: () => { P.ui.say = { ...VNGen.SAY_DEFAULTS, enabled: true }; a.upd(true); } }, "Сбросить к шаблону"))) : null,

    faceSection(redraw),

    h("h2", {}, "Кнопки выбора"),
    b.on("enabled", "Своё оформление кнопок выбора (команда «Выбор»)", () => ch.enabled && fitDefaults(ch, VNGen.CHOICE_DEFAULTS)),
    ch.enabled ? h("div", { class: "cfg-block" },
      h("div", { class: "row" }, h("span", { class: "fixed muted" }, "Вид"), b.seg("look", [["color", "цвет"], ["image", "картинки"]])),
      ch.look === "image"
        ? h("div", {}, h("div", { class: "field-label" }, "Обычная"), b.image("image", "картинка кнопки", "choice"),
          h("div", { class: "field-label" }, "При наведении"), b.image("hoverImage", "пусто — та же", "choice"))
        : h("div", {}, b.bgAlpha("bg", "alpha", "Фон"), b.bgAlpha("hover", "hoverAlpha", "При наведении")),
      h("div", { class: "grid3" }, b.num("textSize", "Размер текста", 22), b.color("color", "Текст"), b.color("hoverColor", "Текст при наведении")),
      h("div", { class: "grid3" }, b.num("width", "Ширина кнопки", 790), b.num("padY", "Поле сверху/снизу", 8), b.num("spacing", "Между кнопками", 15)),
      h("div", { class: "row" }, h("span", { class: "fixed muted" }, "Где"), b.seg("align", [["left", "слева"], ["center", "по центру"], ["right", "справа"]]),
        h("span", { class: "fixed muted" }, "высота центра"), inp(ch, "y", { type: "number", class: "stat-val", placeholder: "270", after: redraw }))) : null,
    ctimerSection(redraw));
}
function ctimerSection(redraw) {
  const ct = cfgEdit("ctimer", VNGen.CTIMER_DEFAULTS), c = cfgFields(ct, redraw);
  return h("div", {},
    h("h2", {}, "Выбор на время"),
    h("p", { class: "hint" }, "У команды «Выбор» можно задать секунды на ответ (строка «⏱ На время»). Над вариантами побежит полоса; не успел — промолчал или сработал выбранный вариант."),
    h("div", { class: "grid3" }, c.color("color", "Цвет полосы"), c.bgAlpha("bg", "alpha", "Подложка"), h("span")),
    h("div", { class: "grid3" }, c.num("width", "Ширина, % экрана", 40, { min: "5", max: "100" }), c.num("height", "Толщина", 10), c.num("y", "Сверху, % экрана", 22, { min: "0", max: "95" })));
}
function sayStage(kind) {
  const say = VNGen.uiConf(P, "say", VNGen.SAY_DEFAULTS), ch = VNGen.uiConf(P, "choice", VNGen.CHOICE_DEFAULTS);
  const f = P.ui.fonts || {};
  const stage = h("div", { class: "mm-prev cq-stage" });
  const bgUrl = uiImgUrl(P.scenes.flatMap(s => s.lines).find(l => l.type === "bg" && uiImgUrl(l.image))?.image);
  stage.style.background = bgUrl ? `url("${bgUrl}") center/cover` : "linear-gradient(135deg,#3d5a80,#98c1d9 60%,#e0c48f)";
  if (kind === "say") {
    const c = P.characters.find(x => faceSrc(x, "")) || P.characters[0];
    const w = say.enabled ? Math.max(20, Math.min(100, Number(say.width) || 100)) : 100;
    let bg = "#000000a8";
    if (say.enabled && say.look === "color") bg = hexAlpha(say.bg, say.alpha);
    else if (say.enabled && say.look === "image") { const u = uiImgUrl(say.image); bg = u ? `url("${u}") center/100% 100%` : "#0008"; }
    // стандартное окно шаблона: те же пропорции в игре любого разрешения
    const S = say.enabled ? say : { ...VNGen.SAY_DEFAULTS }; if (!say.enabled) { fitDefaults(S, VNGen.SAY_DEFAULTS); faceRoom(S); }
    const box = h("div", { class: "say-mock", style: `height:${gpx(S.height || 185)};width:${w}%;left:${(100 - w) / 2}%;bottom:${gpx(say.enabled ? say.bottom : 0)};background:${bg}` },
      h("div", { class: "say-name", style: `left:${gpx(S.nameX)};top:${gpx(S.nameY)};font-size:${gpx(S.nameSize || 30)};color:${c?.color || "#fff"};font-family:${cssFont(f.name?.file) || "inherit"};` +
        (say.enabled && say.nameBg ? `background:${hexAlpha(say.nameBg, say.nameAlpha)};padding:${gpx(4)} ${gpx(14)};` : "") }, c?.name || "Имя"),
      h("div", { class: "say-text", style: `left:${gpx(S.textX)};top:${gpx(S.textY)};width:${gpx(S.textW)};font-size:${gpx(S.textSize || 22)};color:${say.enabled ? say.textColor : "#fff"};font-family:${cssFont(f.text?.file) || "inherit"}` },
        "Так будет выглядеть реплика персонажа в игре. Длинный текст переносится по ширине строки."));
    stage.append(box);
    const F = VNGen.uiConf(P, "face", VNGen.FACE_DEFAULTS), face = faceBox(c, "", gpx);
    if (face) { stage.append(face); if (F.when === "hidden") stage.append(h("small", { class: "face-note" }, "портрет — когда спрайта нет на экране")); }
  } else {
    const C = ch.enabled ? ch : VNGen.CHOICE_DEFAULTS;
    const imgOn = ch.enabled && ch.look === "image";
    const bgOf = hover => imgOn ? (uiImgUrl(hover ? (ch.hoverImage || ch.image) : ch.image) ? `url("${uiImgUrl(hover ? (ch.hoverImage || ch.image) : ch.image)}") center/100% 100%` : "#0008")
      : ch.enabled ? hexAlpha(hover ? ch.hover : ch.bg, hover ? ch.hoverAlpha : ch.alpha) : (hover ? "#2a4f6aee" : "#000000a0");
    const x = { left: "10%", right: "90%" }[ch.enabled && ch.align] || "50%";
    const vb = h("div", { class: "choice-mock", style: `left:${x};top:${gpx(C.y || 270)};gap:${gpx(C.spacing)}` },
      ...["Пригласить на свидание", "Промолчать", "Уйти"].map((t, i) => h("div", { style: `width:${gpx(C.width || 790)};padding:${gpx(C.padY)} 0;font-size:${gpx(C.textSize || 22)};` +
        `background:${bgOf(i === 0)};color:${i === 0 ? (ch.enabled ? ch.hoverColor : "#fff") : (ch.enabled ? ch.color : "#ccc")};font-family:${cssFont(f.text?.file) || "inherit"}` },
        t, i === 0 ? h("small", { style: "opacity:.6" }, "  ← наведена") : null)));
    stage.append(vb);
    if (P.scenes.some(s => s.lines.some(l => l.type === "choice" && Number(l.timer) > 0))) {
      const CT = VNGen.uiConf(P, "ctimer", VNGen.CTIMER_DEFAULTS);
      const w = Math.max(5, Math.min(100, Number(CT.width) || 40));
      stage.append(h("div", { style: `position:absolute;left:${(100 - w) / 2}%;width:${w}%;top:${Math.max(0, Math.min(95, Number(CT.y) || 22))}%;height:${gpx(Number(CT.height) || 10)};background:${hexAlpha(CT.bg || "#000000", CT.alpha === "" ? 50 : CT.alpha)}` },
        h("div", { style: `height:100%;width:60%;background:${CT.color || "#ffd27a"}` })));
    }
  }
  return stage;
}

// ---------- заставка и титры ----------
function splashSection(redraw) {
  const sp = cfgEdit("splash", VNGen.SPLASH_DEFAULTS), cr = cfgEdit("credits", VNGen.CREDITS_DEFAULTS);
  sp.slides ||= [];
  const a = cfgFields(sp, redraw), b = cfgFields(cr, redraw);
  const slideRows = sp.slides.map((x, i) => {
    const f = cfgFields(x, redraw);
    return h("div", { class: "event" },
      h("div", { class: "row" },
        h("b", { class: "fixed" }, `${i + 1}.`),
        f.seg("kind", [["image", "🖼 картинка"], ["text", "Aa текст"]]),
        h("span", { class: "fixed muted" }, "сек"), inp(x, "time", { type: "number", step: "0.5", min: "0.5", class: "stat-val", placeholder: "2.5" }),
        h("button", { class: "mini fixed", disabled: i === 0, onclick: () => { sp.slides.splice(i - 1, 0, sp.slides.splice(i, 1)[0]); a.upd(true); } }, "↑"),
        h("button", { class: "mini fixed danger", onclick: () => { sp.slides.splice(i, 1); a.upd(true); } }, "✕")),
      x.kind === "text"
        ? h("div", {}, h("textarea", { rows: 2, placeholder: "Студия «Ёжик»\nпредставляет", oninput: e => { x.text = e.target.value; changed(false); redraw(); } }, x.text || ""),
          h("div", { class: "grid3" }, f.num("size", "Размер", 48), f.color("color", "Цвет"), h("span")))
        : f.image("image", "логотип или картинка", "splash" + (i + 1)));
  });
  return h("section", { class: "v-form" },
    h("h2", {}, "Заставка при запуске"),
    a.on("enabled", "Показывать заставку перед главным меню (логотип, «Студия … представляет»)"),
    sp.enabled ? h("div", { class: "cfg-block" },
      ...slideRows,
      h("div", { class: "row" },
        h("button", { class: "fixed", onclick: () => { sp.slides.push({ kind: "image", image: "", time: 2.5 }); a.upd(true); } }, "+ картинка"),
        h("button", { class: "fixed", onclick: () => { sp.slides.push({ kind: "text", text: "", size: 48, color: "#ffffff", time: 2.5 }); a.upd(true); } }, "+ текст")),
      h("div", { class: "grid3" }, a.color("bg", "Фон"), a.num("fade", "Проявление, сек", 0.7, { step: "0.1", min: "0" }), h("span")),
      h("label", {}, "Музыка заставки", audioField(sp, "music", "audio/intro.ogg")),
      a.on("skippable", "Можно пропустить кликом")) : null,

    h("h2", {}, "Титры"),
    b.on("enabled", "Включить титры (бегущий текст)"),
    cr.enabled ? h("div", { class: "cfg-block" },
      h("label", {}, "Текст титров",
        h("textarea", { rows: 8, class: "mono", placeholder: "# Сценарий\nИмя Автора\n\n# Музыка\n…\n\nСпасибо за игру!",
          oninput: e => { cr.text = e.target.value; changed(false); redraw(); } }, cr.text || "")),
      h("p", { class: "hint" }, "Строка с # в начале — заголовок. Пустая строка — отступ."),
      h("div", { class: "grid3" }, b.num("time", "Длительность, сек", 20, { min: "3" }), b.num("size", "Размер текста", 30), h("span")),
      h("div", { class: "grid3" }, b.color("color", "Текст"), b.color("headColor", "Заголовки"), b.color("bg", "Фон")),
      h("label", {}, "Музыка титров", audioField(cr, "music", "audio/credits.ogg")),
      h("div", { class: "help" }, h("b", {}, "Как показать титры"), h("ul", {},
        h("li", {}, "Командой «Титры» в сцене (в «+ ещё» → «Сцена и персонажи»), например перед «Конец»."),
        h("li", {}, "Кнопкой «Титры» в главном меню — включите её в «Главное меню» → «Кнопки»."),
        h("li", {}, "Игрок может пропустить титры кнопкой «Пропустить».")))) : null);
}
function splashStage() {
  const sp = VNGen.uiConf(P, "splash", VNGen.SPLASH_DEFAULTS);
  const stage = h("div", { class: "mm-prev cq-stage", style: `background:${sp.bg || "#000"}` });
  const slides = (sp.slides || []);
  if (!sp.enabled || !slides.length) { stage.append(h("div", { class: "mm-note" }, sp.enabled ? "Добавьте картинку или текст" : "Заставка выключена")); return stage; }
  const holder = h("div", { class: "splash-mock" });
  stage.append(holder, h("div", { class: "mm-note", style: "top:auto;bottom:4px" }, "заставка — клик, чтобы проиграть"));
  const show = x => {
    holder.innerHTML = "";
    if (!x) return;
    holder.append(x.kind === "text"
      ? h("div", { style: `font-size:${gpx(x.size || 48)};color:${x.color || "#fff"};white-space:pre-line;text-align:center;font-family:${cssFont(P.ui.fonts?.text?.file) || "inherit"}` }, x.text || "")
      : uiImgUrl(x.image) ? h("img", { src: uiImgUrl(x.image) }) : h("div", { class: "muted" }, "нет картинки"));
    holder.style.animation = "none"; void holder.offsetWidth;
    holder.style.animation = `pvInFade ${Number(sp.fade) || 0.01}s ease`;
  };
  show(slides[0]);
  let timer = null;
  stage.onclick = () => {
    clearTimeout(timer);
    let i = 0;
    const step = () => { show(slides[i]); const t = (Number(slides[i].time) || 2.5) * 1000; i++; timer = setTimeout(() => i < slides.length ? step() : show(slides[0]), t); };
    step();
  };
  return stage;
}
function creditsStage() {
  const cr = VNGen.uiConf(P, "credits", VNGen.CREDITS_DEFAULTS);
  const stage = h("div", { class: "mm-prev cq-stage", style: `background:${cr.bg || "#000"}` });
  if (!cr.enabled) { stage.append(h("div", { class: "mm-note" }, "Титры выключены")); return stage; }
  if (!VNGen.creditLines(cr.text).some(c => c.kind !== "gap")) { stage.append(h("div", { class: "mm-note" }, "Текст титров пустой — впишите его слева (серый текст в поле — только пример)")); return stage; }
  const t = Math.max(3, Number(cr.time) || 20);
  stage.append(h("div", { class: "credits-mock", style: `animation-duration:${t}s;font-family:${cssFont(P.ui.fonts?.text?.file) || "inherit"}` },
    ...VNGen.creditLines(cr.text).map(c => c.kind === "gap" ? h("div", { style: `height:${gpx(40)}` })
      : h("div", { style: `font-size:${gpx(c.kind === "head" ? Math.round((Number(cr.size) || 30) * 1.3) : Number(cr.size) || 30)};color:${c.kind === "head" ? cr.headColor : cr.color}` }, c.text))),
    h("div", { class: "mm-note", style: "top:auto;bottom:4px;left:auto;right:6px" }, "титры"));
  return stage;
}
