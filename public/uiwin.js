"use strict";
// ================= интерфейс: окна игры, экран «Настройки», спрайты мини-игр =================

// картинка по имени Ren'Py («bg room») или по пути («images/vne_pipes/x.png») → адрес для превью
function imgUrlOf(v) {
  v = String(v || "").trim();
  if (!v) return "";
  if (/\.(png|jpe?g|webp)$/i.test(v)) return assetUrl(v);
  const a = assets.images.find(i => i.name === v.toLowerCase());
  return a ? assetUrl(a.rel) : "";
}
const colorIn = (obj, key, def, after) => h("input", { type: "color", value: obj[key] || def,
  oninput: e => { obj[key] = e.target.value; changed(false); after?.(); } });
function winEdit() {
  P.ui.win ||= {};
  const w = P.ui.win; w.titles ||= {}; w.images ||= {};
  return w;
}
function savesEdit() { P.ui.saves ||= {}; return P.ui.saves; }
function prefsEdit() {
  P.ui.prefs ||= {};
  const p = P.ui.prefs; p.hidden ||= { voice: true }; p.labels ||= {};
  return p;
}
const winVal = (k) => { const w = winEdit(), v = w[k]; return v === "" || v == null ? VNGen.WIN_DEFAULTS[k] : v; };
const WIN_TITLE_DEFS = { bag: "Сумка", journal: "Задания", notebook: "Блокнот", relations: "Отношения", craft: "Создать", gallery: "Галерея", endings: "Концовки", achievements: "Достижения", codex: "Энциклопедия", profiles: "Персонажи", chapters: "Главы", replay: "Повтор сцен", music: "Музыка" };

// ---------- окна игры ----------
function windowsSection(redraw) {
  const w = winEdit(), pf = prefsEdit(), D = VNGen.WIN_DEFAULTS;
  const num = (key, label, ph) => h("label", {}, label, inp(w, key, { type: "number", placeholder: String(ph ?? D[key]), after: redraw }));
  const col = (key, label) => h("label", {}, label, colorIn(w, key, D[key], redraw));
  const kinds = [["bag", "Сумка"], ["journal", "Задания"], ["notebook", "Блокнот"], ["relations", "Отношения"], ["shop", "Магазины"], ["prefs", "Настройки"], ["saves", "Сохранения"],
    ["history", "История"], ["confirm", "Подтверждение"], ["gallery", "Галерея"], ["endings", "Концовки"], ["achievements", "Достижения"], ["codex", "Энциклопедия"], ["profiles", "Персонажи"], ["chapters", "Главы"], ["replay", "Повтор сцен"], ["music", "Музыка"], ["info", "Окно информации"], ["battle", "Бой (панель)"]];
  return h("section", { class: "v-form" },
    h("h2", {}, "Окна игры"),
    h("p", { class: "hint" }, "Общий вид окон, которые делает BluePy: сумка и крафт, задания, блокнот, отношения, магазины, галерея, концовки, окно информации, экраны «Настройки», «Сохранить», «История» и окно подтверждения. Превью справа — выберите окно над ним."),
    h("h3", {}, "Фон и размер"),
    h("div", { class: "grid3" }, col("bg", "Цвет фона"), num("alpha", "Непрозрачность, %"), num("dim", "Затемнение игры, %")),
    h("label", {}, "Картинка фона окна (рамка) — необязательно", h("div", { class: "row" }, ...imageField(w, "image", "пусто — заливка цветом", () => "ui window"))),
    h("div", { class: "grid3" },
      num("border", "Края рамки, px", 24),
      num("width", "Ширина, % экрана"), num("height", "Высота, % экрана")),
    h("div", { class: "grid3" }, num("pad", "Отступы внутри, px")),
    h("p", { class: "hint" }, "Картинка растягивается «рамкой»: углы и края шириной «Края рамки» не искажаются, середина растягивается. Подойдёт пергамент, металлическая панель, блокнот."),
    h("h3", {}, "Цвета и текст"),
    h("div", { class: "grid3" }, col("title", "Заголовок"), col("text", "Основной текст"), col("muted", "Подписи, описания")),
    h("div", { class: "grid3" }, col("btn", "Кнопки"), col("btnHover", "Кнопка под мышью"), col("accent", "Выделенное, новое")),
    h("div", { class: "grid3" }, num("titleSize", "Размер заголовка"),
      h("label", {}, "Кнопка закрытия", inp(w, "close", { placeholder: D.close, after: redraw }))),
    h("h3", {}, "Каждое окно"),
    ...kinds.map(([k, t]) => h("div", { class: "row win-kind" },
      h("b", { class: "fixed", style: "width:90px" }, t),
      k === "shop" ? h("span", { class: "muted fixed", style: "width:150px;font-size:11px" }, "заголовок — имя магазина")
        : k === "prefs" ? inp(pf, "title", { placeholder: "Настройки", class: "fixed", style: "width:150px", after: redraw })
        : k === "saves" || k === "history" ? h("span", { class: "muted fixed", style: "width:150px;font-size:11px" }, "заголовки — ниже")
        : k === "confirm" || k === "battle" ? h("span", { class: "muted fixed", style: "width:150px;font-size:11px" }, "без заголовка")
        : k === "info" ? h("span", { class: "muted fixed", style: "width:150px;font-size:11px" }, "заголовок — в кнопке")
        : inp(w.titles, k, { placeholder: WIN_TITLE_DEFS[k], class: "fixed", style: "width:150px", after: redraw }),
      ...imageField(w.images, k, "свой фон (необязательно)", () => "ui window " + k))),
    h("div", { class: "row win-kind" }, h("b", { class: "fixed", style: "width:90px" }, "Крафт"),
      inp(w.titles, "craft", { placeholder: "Создать", class: "fixed", style: "width:150px", after: redraw }),
      h("span", { class: "muted" }, "заголовок раздела в сумке")),
    prefsSection(redraw), savesSection(redraw), historySection(redraw), confirmSection(redraw), notifySection(redraw));
}

const cfgOf = (key, extra) => { P.ui[key] ||= {}; if (extra) extra(P.ui[key]); return P.ui[key]; };
const chkRow = (obj, key, def, label, redraw, structural) => h("label", { class: "chk" },
  h("input", { type: "checkbox", checked: obj[key] ?? def, onchange: e => { obj[key] = e.target.checked; changed(!!structural); if (!structural) redraw(); } }), h("span", {}, " " + label));

function historySection(redraw) {
  const hs = cfgOf("history"), D = VNGen.HISTORY_DEFAULTS;
  return h("div", {},
    h("h3", {}, "Экран «История»"),
    chkRow(hs, "enabled", false, "Свой экран истории реплик (иначе — стандартный из шаблона Ren'Py)", redraw, true),
    hs.enabled ? h("div", { class: "v-form", style: "padding:0" },
      h("div", { class: "grid3" },
        h("label", {}, "Заголовок", inp(hs, "title", { placeholder: D.title, after: redraw })),
        h("label", {}, "Размер имени", inp(hs, "nameSize", { type: "number", placeholder: String(D.nameSize), after: redraw })),
        h("label", {}, "Размер текста", inp(hs, "size", { type: "number", placeholder: String(D.size), after: redraw }))),
      h("label", {}, "Если реплик ещё нет", inp(hs, "empty", { placeholder: D.empty, after: redraw })),
      h("label", {}, "Фон экрана", h("div", { class: "row" }, ...imageField(hs, "bg", "пусто — фон меню из шаблона", () => "ui history bg"))),
      h("p", { class: "hint" }, "Имя показывается цветом персонажа. У своих экранов «Сохранить», «Загрузить», «Настройки» и «История» вверху есть переходы между ними.")) : null);
}

function confirmSection(redraw) {
  const cf = cfgOf("confirm", o => { o.texts ||= {}; }), D = VNGen.CONFIRM_DEFAULTS;
  return h("div", {},
    h("h3", {}, "Окно подтверждения"),
    chkRow(cf, "ru", true, "Русские тексты вопросов («Перезаписать сохранение?», «Выйти из игры?»…)", redraw),
    chkRow(cf, "enabled", false, "Своё оформление окна (в стиле окон выше; иначе — из шаблона Ren'Py)", redraw, true),
    cf.enabled ? h("div", { class: "grid3" },
      h("label", {}, "Кнопка «да»", inp(cf, "yes", { placeholder: D.yes, after: redraw })),
      h("label", {}, "Кнопка «нет»", inp(cf, "no", { placeholder: D.no, after: redraw }))) : null,
    h("details", {}, h("summary", { class: "muted" }, "Свои тексты вопросов"),
      ...VNGen.CONFIRM_TEXTS.map(([k, d]) => h("label", {}, d.split("\n")[0].slice(0, 60), inp(cf.texts, k, { placeholder: d.replace(/\n/g, " "), after: redraw }))),
      h("p", { class: "hint" }, "Пустое поле — текст по умолчанию. Перенос строки — \\n.")));
}

function notifySection(redraw) {
  const nf = cfgOf("notify"), D = VNGen.NOTIFY_DEFAULTS;
  const num = (key, label) => h("label", {}, label, inp(nf, key, { type: "number", placeholder: String(D[key]), after: redraw }));
  return h("div", {},
    h("h3", {}, "Всплывающие уведомления"),
    chkRow(nf, "enabled", false, "Своё оформление уведомлений («Получено: …», «В блокноте: …», отношения)", redraw, true),
    nf.enabled ? h("div", { class: "v-form", style: "padding:0" },
      h("div", { class: "grid3" },
        h("label", {}, "Где", h("select", { onchange: e => { nf.pos = e.target.value; changed(false); redraw(); } },
          ...[["tl", "слева вверху"], ["tc", "сверху по центру"], ["tr", "справа вверху"], ["bl", "слева внизу"], ["bc", "снизу по центру"], ["br", "справа внизу"]]
            .map(([v, t]) => h("option", { value: v, selected: (nf.pos || "tl") === v }, t)))),
        num("offX", "Отступ от края ↔"), num("offY", "Отступ от края ↕")),
      h("div", { class: "grid3" },
        h("label", {}, "Фон", colorIn(nf, "bg", winVal("bg"), redraw)), num("alpha", "Непрозрачность, %"), h("label", {}, "Текст", colorIn(nf, "text", winVal("text"), redraw))),
      h("div", { class: "grid3" }, num("size", "Размер текста"), num("time", "Сколько секунд видно"), num("border", "Края рамки, px")),
      h("label", {}, "Картинка-рамка (необязательно)", h("div", { class: "row" }, ...imageField(nf, "image", "пусто — заливка цветом", () => "ui notify"))),
      h("p", { class: "hint" }, "Превью — в списке окон справа: «Уведомление».")) : null);
}

// нижнее меню: настройки во вкладке «Экран игры (HUD)»
function qmSection(redraw) {
  const qm = cfgOf("qm", o => { o.hidden ||= { hide: true, menu: true }; o.labels ||= {}; }), D = VNGen.QM_DEFAULTS;
  return h("section", { class: "v-form" },
    h("h2", {}, "Нижнее меню"),
    chkRow(qm, "enabled", false, "Своё нижнее меню (иначе — стандартное из шаблона Ren'Py)", redraw, true),
    qm.enabled ? h("div", { class: "v-form", style: "padding:0" },
      h("div", { class: "grid3" },
        h("label", {}, "Где", h("select", { onchange: e => { qm.pos = e.target.value; changed(false); redraw(); } },
          ...[["bottom", "внизу по центру"], ["bottomright", "внизу справа"], ["top", "вверху по центру"], ["right", "справа столбиком"], ["left", "слева столбиком"]]
            .map(([v, t]) => h("option", { value: v, selected: (qm.pos || "bottom") === v }, t)))),
        h("label", {}, "Размер текста", inp(qm, "size", { type: "number", placeholder: "как в шаблоне", after: redraw })),
        h("label", {}, "Между кнопками", inp(qm, "spacing", { type: "number", placeholder: String(D.spacing), after: redraw }))),
      h("div", { class: "grid3" },
        h("label", {}, "Текст", colorIn(qm, "color", D.color, redraw)), h("label", {}, "Под мышью", colorIn(qm, "hover", D.hover, redraw)),
        h("label", {}, "Полоса под кнопками", h("div", { class: "row" }, colorIn(qm, "bg", D.bg, redraw), inp(qm, "alpha", { type: "number", min: "0", max: "100", placeholder: "0 — нет", class: "stat-val", after: redraw })))),
      ...VNGen.QM_ITEMS.map(([k, d]) => h("div", { class: "row menu-btn" },
        h("input", { type: "checkbox", class: "fixed", checked: !qm.hidden[k], title: "Показывать", onchange: e => { qm.hidden[k] = !e.target.checked; changed(false); redraw(); } }),
        inp(qm.labels, k, { placeholder: d, after: redraw }),
        h("span", { class: "muted fixed", style: "width:150px;font-size:11px" }, { back: "откат назад", history: "история реплик", skip: "пропуск", auto: "авточтение", save: "сохранить", qsave: "быстрое сохранение", qload: "быстрая загрузка", prefs: "настройки", hide: "скрыть интерфейс", menu: "меню игры" }[k]))),
      h("p", { class: "hint" }, "Галочка — показывать кнопку, текст можно переименовать. Во время мини-игр нижнее меню прячется само.")) : null);
}
function qmPreviewBar() {
  const qm = P.ui.qm || {};
  if (!qm.enabled) return h("div", { class: "btn-qm" }, "Назад  История  Пропуск  Авто  Сохранить  Б.Сохр  Б.Загр  Опции");
  const its = VNGen.QM_ITEMS.filter(([k]) => !(qm.hidden || { hide: true, menu: true })[k]).map(([k, d]) => String((qm.labels || {})[k] || "").trim() || d);
  const pos = qm.pos || "bottom", vert = pos === "right" || pos === "left";
  const aH = a => Math.round(Math.max(0, Math.min(100, Number(a) || 0)) * 2.55).toString(16).padStart(2, "0");
  const place = { bottom: "left:50%;bottom:0;transform:translateX(-50%)", bottomright: "right:0;bottom:0", top: "left:50%;top:0;transform:translateX(-50%)", right: "right:0;top:50%;transform:translateY(-50%)", left: "left:0;top:50%;transform:translateY(-50%)" }[pos];
  const sz = Number(qm.size) || Math.round(22 * GH() / 720) * 0.7;
  return h("div", { style: `position:absolute;${place};display:flex;flex-direction:${vert ? "column" : "row"};gap:${gpx(Number(qm.spacing) || 24)};padding:${gpx(6)} ${gpx(20)};white-space:nowrap;pointer-events:none;` +
    `background:${Number(qm.alpha) > 0 ? (qm.bg || "#000000") + aH(qm.alpha) : "transparent"};font-size:${gpx(sz)};color:${qm.color || "#888888"}` }, ...its.map(t => h("span", {}, t)));
}

function savesSection(redraw) {
  const sv = savesEdit(), D = VNGen.SAVES_DEFAULTS;
  const chk = (key, label) => h("label", { class: "chk" }, h("input", { type: "checkbox", checked: sv[key] ?? D[key], onchange: e => { sv[key] = e.target.checked; changed(false); redraw(); } }), h("span", {}, " " + label));
  const txt = (key, label) => h("label", {}, label, inp(sv, key, { placeholder: D[key], after: redraw }));
  const n = (key, label) => h("label", {}, label, inp(sv, key, { type: "number", min: "1", placeholder: String(D[key]), after: redraw }));
  return h("div", {},
    h("h3", {}, "Экраны «Сохранить» и «Загрузить»"),
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!sv.enabled, onchange: e => { sv.enabled = e.target.checked; changed(true); } }),
      h("span", {}, " Свои экраны сохранения и загрузки (иначе — стандартные из шаблона Ren'Py)")),
    sv.enabled ? h("div", { class: "v-form", style: "padding:0" },
      h("div", { class: "grid3" }, txt("saveTitle", "Заголовок сохранения"), txt("loadTitle", "Заголовок загрузки"), txt("back", "Кнопка «назад»")),
      h("div", { class: "grid3" }, n("cols", "Слотов в ряд"), n("rows", "Рядов"), n("pages", "Страниц")),
      h("div", { class: "grid3" }, txt("empty", "Пустой слот"), txt("autoText", "Кнопка автосохранений"), txt("quickText", "Кнопка быстрых")),
      chk("auto", "страница автосохранений"), chk("quick", "страница быстрых сохранений"),
      chk("showName", "подпись под датой (что сейчас в сюжете)"), chk("del", "кнопка ✕ — удалить сохранение"),
      h("label", {}, "Фон экрана", h("div", { class: "row" }, ...imageField(sv, "bg", "пусто — фон меню из шаблона", () => "ui saves bg"))),
      h("p", { class: "hint" }, "В слоте — снимок игры, дата и время. Цвета и рамка — как у остальных окон. Экраны открываются из главного меню, из меню игры и кнопками «Сохранить»/«Загрузить» на экране.")) : null);
}

function prefsSection(redraw) {
  const pf = prefsEdit();
  return h("div", {},
    h("h3", {}, "Экран «Настройки»"),
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!pf.enabled, onchange: e => { pf.enabled = e.target.checked; changed(true); } }),
      h("span", {}, " Свой экран настроек (иначе — стандартный из шаблона Ren'Py)")),
    pf.enabled ? h("div", { class: "v-form", style: "padding:0" },
      h("div", { class: "grid3" },
        h("label", {}, "Заголовок", inp(pf, "title", { placeholder: "Настройки", after: redraw })),
        h("label", {}, "Кнопка «назад»", inp(pf, "back", { placeholder: "Назад", after: redraw }))),
      h("label", {}, "Фон экрана", h("div", { class: "row" }, ...imageField(pf, "bg", "пусто — фон меню из шаблона", () => "ui prefs bg"))),
      ...VNGen.PREFS_ITEMS.map(([k, t]) => h("div", { class: "row menu-btn" },
        h("input", { type: "checkbox", class: "fixed", checked: !pf.hidden[k], title: "Показывать",
          onchange: e => { pf.hidden[k] = !e.target.checked; changed(false); redraw(); } }),
        inp(pf.labels, k, { placeholder: t, after: redraw }),
        h("span", { class: "muted fixed", style: "width:150px;font-size:11px" }, t))),
      h("p", { class: "hint" }, "Галочка — показывать пункт, текст можно переименовать. Цвета и рамка — как у остальных окон (выше). Экран открывается из главного меню и из меню игры.")) : null);
}

// превью окна в пропорциях экрана игры
function windowsPreview() {
  const w = winEdit(), pf = prefsEdit();
  uiState.winKind ||= "bag";
  const kind = uiState.winKind;
  const SW = 380, k = SW / GW(), SH = Math.round(GH() * k);
  const px = v => Math.max(1, Math.round(v * k)) + "px";
  const c = key => winVal(key);
  const alphaHex = a => Math.round(Math.max(0, Math.min(100, Number(a) || 0)) * 2.55).toString(16).padStart(2, "0");
  const img = imgUrlOf(w.images[kind] || w.image);
  const B = Number(winVal("border")) || 0;
  const frame = h("div", { class: "winpv-frame", style: [
    `width:${Number(winVal("width")) || 80}%`, kind === "shop" ? "" : `height:${Number(winVal("height")) || 80}%`,
    `padding:${px(Number(winVal("pad")) * 0.8)} ${px(Number(winVal("pad")))}`,
    img ? `border-style:solid;border-width:${px(B)};border-image:url("${img}") ${B} fill / ${px(B)} stretch;padding:0` : `background:${c("bg")}${alphaHex(winVal("alpha"))}`,
  ].join(";") });
  const T = (t, size, color, extra = "") => h("div", { style: `font-size:${px(size)};color:${color};${extra}` }, t);
  const head = (title) => h("div", { class: "row", style: "justify-content:space-between;margin-bottom:" + px(14) },
    T(title, Number(winVal("titleSize")) || 36, c("title")), T(String(w.close || "").trim() || "Закрыть", 24, c("btn")));
  const title = WIN_TITLE_DEFS[kind] ? (String(w.titles[kind] || "").trim() || WIN_TITLE_DEFS[kind]) : kind === "shop" ? "Лавка" : (String(pf.title || "").trim() || "Настройки");
  frame.append(head(title));
  if (kind === "bag") frame.append(
    T("Ключ от подвала", 24, c("text")), T("Старый, ржавый", 17, c("muted"), "margin-bottom:" + px(10)),
    T("Фонарик  ×2", 24, c("text"), "margin-bottom:" + px(14)),
    T(String(w.titles.craft || "").trim() || "Создать", 26, c("accent")),
    h("div", { class: "row", style: "justify-content:space-between" }, T("Факел", 22, c("text")), T("Создать", 22, c("btn"))));
  if (kind === "journal") frame.append(T("• Найти ключ от подвала", 24, c("text")), T("Садовник что-то знает", 17, c("muted"), "margin-bottom:" + px(10)), T("✔ Познакомиться с Юной", 24, "#8fd18f"));
  if (kind === "notebook") frame.append(
    h("div", { class: "row", style: "gap:" + px(26) + ";margin-bottom:" + px(14) }, T("Люди", 26, c("accent")), T("Улики •", 26, c("muted")), T("Мысли", 26, c("muted"))),
    h("div", { class: "row", style: "align-items:flex-start;gap:" + px(40) },
      h("div", {}, T("Садовник", 22, c("accent")), T("• Повар", 22, c("btn"))),
      h("div", {}, T("Садовник", 32, c("text")), T("Говорит, что всю ночь спал.", 23, c("text")))));
  if (kind === "relations") frame.append(h("div", { class: "row", style: "gap:" + px(24) },
    h("div", { style: `width:${px(110)};height:${px(110)};background:#ffffff14;border-radius:6px` }),
    h("div", {}, T("Юна", 30, "#ff9fc8"),
      h("div", { class: "row", style: "gap:" + px(14) }, T("Симпатия", 22, c("btn"), `width:${px(180)}`),
        h("div", { style: `width:${px(300)};height:${px(14)};background:#ffffff20` }, h("div", { style: `width:40%;height:100%;background:#ff9fc8` })),
        T("40", 22, c("text")), T("«Подруга»", 22, "#ff9fc8")))));
  if (kind === "shop") frame.append(
    h("div", { class: "row", style: "justify-content:space-between" }, T("Яблоко", 24, c("text")), T("10", 24, c("accent")), T("Купить", 22, c("btn"))),
    h("div", { class: "row", style: "justify-content:flex-end;margin-top:" + px(14) }, T("Уйти", 24, c("btn"))));
  if (kind === "saves") {
    const sv = savesEdit(), D = VNGen.SAVES_DEFAULTS, g = (key) => sv[key] === "" || sv[key] == null ? D[key] : sv[key];
    const cols = Math.max(1, Math.min(6, Number(g("cols")) || 3)), rows = Math.max(1, Math.min(5, Number(g("rows")) || 2));
    frame.firstChild.replaceWith(h("div", { class: "row", style: "justify-content:space-between;margin-bottom:" + px(14) },
      T(String(g("saveTitle")), Number(winVal("titleSize")) || 36, c("title")), T("Страница 1", 24, c("muted")), T(String(g("back")), 24, c("btn"))));
    frame.append(h("div", { style: `display:grid;grid-template-columns:repeat(${cols},1fr);gap:${px(16)};height:calc(100% - ${px(130)})` },
      ...Array.from({ length: cols * rows }, (_, i) => h("div", { style: `background:#ffffff10;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${px(4)};min-height:0` },
        h("div", { style: `width:85%;flex:1;margin-top:${px(8)};background:${i < 2 ? "linear-gradient(135deg,#4a5a70,#8a6a7a)" : "#00000040"}` }),
        T(i < 2 ? "18.12.2026  14:3" + i : String(g("empty")), 18, c("text")), g("showName") && i < 2 ? T("Глава 1", 15, c("muted")) : null))),
      h("div", { class: "row", style: `justify-content:center;gap:${px(14)};margin-top:${px(12)}` },
        T("‹", 24, c("btn")), g("auto") ? T(String(g("autoText")), 24, c("btn")) : null, g("quick") ? T(String(g("quickText")), 24, c("btn")) : null,
        ...Array.from({ length: Math.min(9, Number(g("pages")) || 9) }, (_, i) => T(String(i + 1), 24, i ? c("btn") : c("accent"))), T("›", 24, c("btn"))));
  }
  const navRow = cur => h("div", { class: "row", style: `gap:${px(36)};margin-bottom:${px(12)}` },
    ...[["save", savesEdit().saveTitle || "Сохранить"], ["load", savesEdit().loadTitle || "Загрузить"], ["preferences", pf.title || "Настройки"], ["history", (P.ui.history || {}).title || "История"]]
      .map(([k, t]) => T(t, 24, k === cur ? c("accent") : c("btn"))));
  if (kind === "history") {
    const hs = P.ui.history || {};
    frame.firstChild.replaceWith(head(String(hs.title || "").trim() || "История"));
    frame.append(navRow("history"), ...[["Миноро", "#7fd3ff", "Ты опять опоздал."], ["", "", "Я сделал вид, что не слышу."], ["Юна", "#ff9fc8", "Пойдём, пока не стемнело."]].map(([n, col, t]) =>
      h("div", { style: "margin-bottom:" + px(18) }, n ? T(n, Number(hs.nameSize) || 26, col) : null, T(t, Number(hs.size) || 24, c("text")))));
  }
  if (kind === "achievements" || kind === "replay" || kind === "music") {
    frame.firstChild.replaceWith(h("div", { class: "row", style: "justify-content:space-between;margin-bottom:" + px(14) },
      T(String(w.titles[kind] || "").trim() || WIN_TITLE_DEFS[kind], Number(winVal("titleSize")) || 36, c("title")), T("Открыто: 2 из 5", 22, c("muted")), T(String(w.close || "").trim() || "Закрыть", 24, c("btn"))));
    if (kind === "achievements") frame.append(...[["★", "Первое свидание", "Пригласить Юну в кино", 1], ["★", "Книжный червь", "Прочитать все письма", 1], ["?", "Мастер переговоров", "Убедить охранника", 0], ["?", "???", "Скрытое достижение", 0]].map(([ic, t, d, got]) =>
      h("div", { class: "row", style: `background:${got ? "#ffffff1c" : "#ffffff0a"};padding:${px(10)} ${px(16)};margin-bottom:${px(10)};gap:${px(18)}` },
        h("div", { style: `width:${px(72)};height:${px(72)};background:#00000040;display:flex;align-items:center;justify-content:center;font-size:${px(40)};color:${got ? "#ffd27a" : c("muted")};flex:none` }, ic),
        h("div", {}, T(t, 28, got ? "#ffffff" : c("muted")), T(d, 20, got ? "#dddddd" : c("muted"))))));
    else if (kind === "replay") frame.append(h("div", { style: `display:grid;grid-template-columns:repeat(4,1fr);gap:${px(18)}` },
      ...Array.from({ length: 6 }, (_, i) => h("div", {}, h("div", { style: `aspect-ratio:16/9;background:${i < 2 ? "linear-gradient(135deg,#4a5a70,#8a6a7a)" : "#ffffff10"};display:flex;align-items:center;justify-content:center;color:${c("muted")};font-size:${px(60)}` }, i < 2 ? "" : "?"),
        T(i < 2 ? ["Первая встреча", "Свидание"][i] : "???", 20, i < 2 ? c("text") : c("muted"), "text-align:center")))));
    else frame.append(h("div", { class: "row", style: `gap:${px(30)};margin-bottom:${px(14)}` }, ...["◀ Назад", "■ Стоп", "Вперёд ▶", "Перемешать", "По кругу"].map(t => T(t, 26, c("btn")))),
      ...[["♪  Главная тема", "#ffd27a30", c("accent")], ["♪  Утро в городе", "#ffffff0a", "#dddddd"], ["???", "#ffffff06", c("muted")]].map(([t, bg, col]) =>
        h("div", { style: `background:${bg};padding:${px(10)} ${px(18)};margin-bottom:${px(6)}` }, T(t, 26, col))));
  }
  if (kind === "gallery" || kind === "endings") {
    frame.firstChild.replaceWith(h("div", { class: "row", style: "justify-content:space-between;margin-bottom:" + px(14) },
      T(String(w.titles[kind] || "").trim() || WIN_TITLE_DEFS[kind], Number(winVal("titleSize")) || 36, c("title")), T("Открыто: 2 из 6", 22, c("muted")), T(String(w.close || "").trim() || "Закрыть", 24, c("btn"))));
    if (kind === "gallery") frame.append(h("div", { style: `display:grid;grid-template-columns:repeat(4,1fr);gap:${px(18)}` },
      ...Array.from({ length: 8 }, (_, i) => h("div", {}, h("div", { style: `aspect-ratio:16/9;background:${i < 2 ? "linear-gradient(135deg,#4a5a70,#8a6a7a)" : "#ffffff10"};display:flex;align-items:center;justify-content:center;color:${c("muted")};font-size:${px(60)}` }, i < 2 ? "" : "?"),
        T(i < 2 ? "Встреча" : "???", 20, i < 2 ? c("text") : c("muted"), "text-align:center")))));
    else frame.append(...[["★ Счастливый финал", "#3a6b4ad0", "Вы спасли город."], ["???", "#ffffff10", "Подсказка: поговорите с Юной"], ["???", "#ffffff10", ""]].map(([t, bg, d], i) =>
      h("div", { style: `background:${bg};padding:${px(12)} ${px(20)};margin-bottom:${px(10)}` }, T(t, 28, i ? c("muted") : "#ffffff"), d ? T(d, 20, i ? c("muted") : "#dddddd") : null)));
  }
  if (kind === "info") {
    frame.style.height = "auto"; frame.style.width = "66%";
    frame.firstChild.replaceWith(T("Старое письмо", Number(winVal("titleSize")) || 36, c("title"), "margin-bottom:" + px(18)));
    frame.append(h("div", { class: "row", style: `gap:${px(28)};align-items:flex-start` }, h("div", { style: `width:${px(GH() * 0.3)};height:${px(GH() * 0.3)};background:#ffffff14;flex:none` }),
      T("Бумага пожелтела, чернила расплылись. Подпись — «Ю.»", 24, c("text"))),
      h("div", { style: "text-align:right;margin-top:" + px(18) }, T(String(w.close || "").trim() || "Закрыть", 24, c("btn"))));
  }
  if (kind === "confirm") {
    const cf = P.ui.confirm || {};
    frame.style.height = "auto"; frame.style.width = "auto"; frame.style.maxWidth = "60%";
    frame.innerHTML = "";
    frame.append(T(((cf.texts || {}).OVERWRITE_SAVE || "").trim() || (cf.ru === false ? "Are you sure you want to overwrite your save?" : "Перезаписать сохранение?"), 30, c("text"), "text-align:center;margin-bottom:" + px(36)),
      h("div", { class: "row", style: `justify-content:center;gap:${px(120)}` }, T(String(cf.yes || "").trim() || "Да", 30, c("btn")), T(String(cf.no || "").trim() || "Нет", 30, c("accent"))));
  }
  if (kind === "notify") {
    const nf = P.ui.notify || {};
    const NP = { tl: "left:0;top:0", tc: "left:50%;top:0;transform:translateX(-50%)", tr: "right:0;top:0", bl: "left:0;bottom:0", bc: "left:50%;bottom:0;transform:translateX(-50%)", br: "right:0;bottom:0" }[nf.pos || "tl"];
    const im = imgUrlOf(nf.image), B = Number(nf.border) || 16;
    const note = h("div", { style: `position:absolute;${NP};margin:${px(Number(nf.offY ?? 30) || 0)} ${px(Number(nf.offX ?? 30) || 0)};padding:${px(12)} ${px(26)};font-size:${px(Number(nf.size) || 26)};color:${nf.text || c("text")};white-space:nowrap;` +
      (im ? `border-style:solid;border-width:${px(B)};border-image:url("${im}") ${B} fill / ${px(B)} stretch;` : `background:${nf.bg || c("bg")}${alphaHex(nf.alpha ?? 90)}`) }, "Получено: Ключ от подвала");
    const st = h("div", { class: "winpv-stage", style: `width:${SW}px;height:${SH}px;display:block` }, note);
    return h("div", {}, kindSeg(), st, !nf.enabled ? h("p", { class: "hint" }, "Своё оформление уведомлений выключено — в игре будет стандартное из шаблона.") : null);
  }
  if (kind === "prefs") {
    const lab = (x, d) => String(pf.labels[x] || "").trim() || d;
    const on = x => !pf.hidden[x];
    const col2 = (x, d, opts) => on(x) ? h("div", {}, T(lab(x, d), 24, c("muted")), ...opts.map((o, i) => T(o, 24, i ? c("btn") : c("accent")))) : null;
    frame.append(h("div", { class: "row", style: "gap:" + px(70) + ";align-items:flex-start;margin-bottom:" + px(18) },
      col2("display", "Режим экрана", ["Оконный", "Полный экран"]), col2("skip", "Пропуск", ["Весь текст", "После выборов", "Переходы"]), col2("mute", "Выключить звук", ["Без звука"])),
      ...[["text", "Скорость текста"], ["auto", "Скорость авточтения"], ["music", "Громкость музыки"], ["sound", "Громкость звуков"], ["voice", "Громкость голоса"]].filter(([x]) => on(x)).map(([x, d]) =>
        h("div", { class: "row", style: "gap:" + px(24) + ";margin-bottom:" + px(10) }, T(lab(x, d), 22, c("text"), `width:${px(GW() * (Number(winVal("width")) || 80) / 100 * 0.3)}`),
          h("div", { style: `width:${px(GW() * (Number(winVal("width")) || 80) / 100 * 0.4)};height:${px(16)};background:#ffffff25` }, h("div", { style: `width:60%;height:100%;background:${c("accent")}` })))));
  }
  const bgUrl = kind === "prefs" ? imgUrlOf(pf.bg) : kind === "saves" ? imgUrlOf(savesEdit().bg) : "";
  const stage = h("div", { class: "winpv-stage", style: `width:${SW}px;height:${SH}px;${bgUrl ? `background:url("${bgUrl}") center/cover` : ""}` },
    kind === "prefs" || kind === "saves" ? null : h("div", { class: "winpv-dim", style: `background:#000000${alphaHex(winVal("dim"))}` }), frame);
  return h("div", {},
    kindSeg(),
    stage,
    kind === "prefs" && !pf.enabled ? h("p", { class: "hint" }, "Свой экран настроек выключен — в игре будет стандартный из шаблона.") : null,
    kind === "history" && !(P.ui.history || {}).enabled ? h("p", { class: "hint" }, "Свой экран истории выключен — в игре будет стандартный из шаблона.") : null,
    kind === "confirm" && !(P.ui.confirm || {}).enabled ? h("p", { class: "hint" }, "Своё оформление окна подтверждения выключено — в игре будет стандартное из шаблона (тексты — как выбрано).") : null,
    kind === "saves" && !savesEdit().enabled ? h("p", { class: "hint" }, "Свои экраны сохранения выключены — в игре будут стандартные из шаблона.") : null);
  function kindSeg() { return h("div", { class: "seg wrap", style: "margin-bottom:8px" }, ...[["bag", "Сумка"], ["journal", "Задания"], ["notebook", "Блокнот"], ["relations", "Отношения"], ["shop", "Магазин"], ["prefs", "Настройки"], ["saves", "Сохранения"],
      ["history", "История"], ["confirm", "Подтверждение"], ["notify", "Уведомление"], ["gallery", "Галерея"], ["endings", "Концовки"], ["achievements", "Достижения"], ["codex", "Энциклопедия"], ["profiles", "Персонажи"], ["chapters", "Главы"], ["replay", "Повтор"], ["music", "Музыка"], ["info", "Инфо"]].map(([v, t]) =>
      h("button", { class: kind === v ? "on" : "", onclick: () => { uiState.winKind = v; renderUI(); } }, t))); }
}

// ---------- спрайты мини-игры «Трубы и провода» ----------
const PIPE_BASE = { straight: 5, corner: 6, tee: 14 };
const pipeRot = x => ((x << 1) | (x >> 3)) & 15;
function pipeKind(m) {
  for (const [k, b] of Object.entries(PIPE_BASE)) { let x = b; for (let r = 0; r < 4; r++) { if (x === m) return [k, r]; x = pipeRot(x); } }
  return [null, 0];
}
function pipesEdit(theme) { P.ui.pipes ||= {}; return P.ui.pipes[theme] ||= {}; }
// схема основы куска: как должна выглядеть картинка (вход/выход сверху-снизу и т.д.)
function pipeSchema(mask, size = 34) {
  const s = size, m = s / 2, w = Math.max(3, s / 6);
  const seg = [];
  if (mask & 1) seg.push(`M${m} ${m}V0`); if (mask & 2) seg.push(`M${m} ${m}H${s}`);
  if (mask & 4) seg.push(`M${m} ${m}V${s}`); if (mask & 8) seg.push(`M${m} ${m}H0`);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${s} ${s}`); svg.setAttribute("width", s); svg.setAttribute("height", s); svg.setAttribute("class", "pipe-schema");
  svg.innerHTML = `<rect width="${s}" height="${s}" fill="#0b0c10" rx="3"/><path d="${seg.join("")}" stroke="#ffd27a" stroke-width="${w}" stroke-linecap="square" fill="none"/>`;
  return svg;
}
const SLOT_MASK = { straight: 5, straightOn: 5, corner: 6, cornerOn: 6, tee: 14, teeOn: 14 };

function pipesSection(redraw) {
  uiState.pipeTheme ||= "pipes";
  const theme = uiState.pipeTheme, sk = pipesEdit(theme);
  const slot = ([k, t]) => {
    const url = imgUrlOf(sk[k]);
    return h("div", { class: "pipe-slot" },
      h("div", { class: "pipe-slot-img" }, url ? h("img", { src: url }) : h("span", { class: "muted" }, "нет")),
      h("div", { class: "pipe-slot-body" },
        h("div", { class: "row" }, h("b", {}, t.replace(/ [┃┏┳]/, "")), SLOT_MASK[k] ? pipeSchema(SLOT_MASK[k], 22) : null),
        h("div", { class: "row" },
          h("button", { class: "mini fixed", title: "Загрузить готовую картинку куска", onclick: () => pipeUpload(theme, k) }, "📁"),
          k !== "board" ? null : h("button", { class: "mini fixed", title: "Сделать рамку из картинки целого поля", onclick: () => pipeBoardFromImage(theme) }, "✂ из картинки поля"),
          sk[k] ? h("button", { class: "mini fixed danger", title: "Убрать", onclick: () => { delete sk[k]; changed(true); } }, "✕") : null),
        k === "board" && sk.board ? h("label", { class: "row" }, h("span", { class: "fixed muted" }, "края рамки, px"),
          inp(sk, "boardBorder", { type: "number", class: "stat-val fixed", placeholder: "40", after: redraw })) : null));
  };
  return h("section", { class: "v-form" },
    h("h2", {}, "Мини-игры: трубы и провода"),
    h("div", { class: "seg" }, ...[["pipes", "💧 трубы (вода)"], ["wires", "⚡ провода (ток)"]].map(([v, t]) =>
      h("button", { class: theme === v ? "on" : "", onclick: () => { uiState.pipeTheme = v; renderUI(); } }, t))),
    h("p", { class: "hint" }, "Свои картинки кусков вместо простых линий. Каждый кусок рисуется в одном положении — как на жёлтой схеме рядом с названием, — а игра сама поворачивает его. Куски «с потоком» показываются, когда по ним идёт вода или ток. Пустые места — простые линии."),
    h("button", { class: "primary", onclick: () => pipeCutter(theme) }, "✂ Нарезать куски из картинок поля…"),
    h("p", { class: "hint" }, "Есть готовые картинки целого поля (без потока и с потоком)? Загрузите их, укажите сетку и кликните по клеткам — куски вырежутся и повернутся сами."),
    h("div", { class: "pipe-slots" }, ...VNGen.PIPE_SLOTS.map(slot)));
}

async function pipeUpload(theme, k) {
  if (!status.projectOk) return toast("Сначала укажите проект Ren'Py в настройках", true);
  const [f] = await pickFiles(false, "image/png,image/jpeg,image/webp"); if (!f) return;
  try {
    const rel = await uploadFile(f, `images/vne_pipes/${theme}_${k}${extOf(f)}`, true);
    pipesEdit(theme)[k] = rel;
    await loadAssets(); changed(true);
  } catch (e) { toast(e.message, true); }
}
const canvasBlob = cv => new Promise(res => cv.toBlob(res, "image/png"));
async function savePipeCanvas(theme, k, cv) {
  const rel = await uploadFile(await canvasBlob(cv), `images/vne_pipes/${theme}_${k}.png`, true);
  pipesEdit(theme)[k] = rel;
  return rel;
}
const fileImage = f => loadImg(URL.createObjectURL(f));

// рамка поля: берём картинку целого поля и заливаем середину цветом фона между клетками
async function pipeBoardFromImage(theme) {
  if (!status.projectOk) return toast("Сначала укажите проект Ren'Py в настройках", true);
  const [f] = await pickFiles(false, "image/png,image/jpeg,image/webp"); if (!f) return;
  const img = await fileImage(f);
  const st = { inset: 6.5 };
  const cv = h("canvas", { class: "pc-canvas" });
  const W = img.naturalWidth, Hh = img.naturalHeight;
  const render = () => {
    const b = Math.round(Math.min(W, Hh) * st.inset / 100);
    cv.width = W; cv.height = Hh;
    const g = cv.getContext("2d"); g.drawImage(img, 0, 0);
    const px = g.getImageData(b + 2, b + 2, 1, 1).data;
    g.fillStyle = `rgb(${px[0]},${px[1]},${px[2]})`; g.fillRect(b, b, W - 2 * b, Hh - 2 * b);
    return b;
  };
  render();
  const inset = h("input", { type: "number", step: "0.5", value: st.inset, class: "stat-val", oninput: e => { st.inset = Number(e.target.value) || 0; render(); } });
  modal(h("h3", {}, "Рамка поля из картинки"),
    h("p", { class: "hint" }, "Середина картинки зальётся цветом фона, останется только рамка. Подберите ширину рамки так, чтобы клетки пропали, а края остались."),
    h("div", { class: "row" }, h("span", { class: "fixed" }, "Ширина рамки, % стороны"), inset),
    h("div", { class: "pc-wrap" }, cv),
    h("div", { class: "row", style: "justify-content:flex-end" },
      h("button", { onclick: closeModal }, "Отмена"),
      h("button", { class: "primary", onclick: async () => {
        const b = render();
        const big = Math.max(W, Hh) > 1024 ? 1024 / Math.max(W, Hh) : 1;
        let out = cv;
        if (big < 1) { out = document.createElement("canvas"); out.width = Math.round(W * big); out.height = Math.round(Hh * big); out.getContext("2d").drawImage(cv, 0, 0, out.width, out.height); }
        try {
          await savePipeCanvas(theme, "board", out);
          pipesEdit(theme).boardBorder = String(Math.round(b * big));
          await loadAssets(); changed(true); closeModal(); toast("Рамка поля сохранена");
        } catch (e) { toast(e.message, true); }
      } }, "Сохранить рамку")));
}

// нарезка кусков из картинок целого поля (без потока + с потоком)
async function pipeCutter(theme) {
  if (!status.projectOk) return toast("Сначала укажите проект Ren'Py в настройках", true);
  const st = { empty: null, full: null, cols: 5, rows: 5, inset: 6.5, cell: null, slot: "straight", rot: 0 };
  const cv = h("canvas", { class: "pc-canvas" });
  const pv = h("div", { class: "pc-preview" });
  const info = h("div", { class: "muted", style: "font-size:12px" });
  const geom = () => {
    const W = st.empty.naturalWidth, Hh = st.empty.naturalHeight, b = Math.min(W, Hh) * st.inset / 100;
    return { W, Hh, b, cw: (W - 2 * b) / st.cols, ch: (Hh - 2 * b) / st.rows };
  };
  // клетка (может быть и на рамке: столбец −1 или cols — для входа и выхода)
  const cellRect = (c, r) => { const g = geom(); return { x: g.b + c * g.cw, y: g.b + r * g.ch, w: g.cw, h: g.ch }; };
  const cut = (img, rect, rot, size = 256) => {
    const c = document.createElement("canvas"); c.width = c.height = size;
    const g = c.getContext("2d");
    g.translate(size / 2, size / 2); g.rotate(rot * Math.PI / 2);
    g.drawImage(img, rect.x, rect.y, rect.w, rect.h, -size / 2, -size / 2, size, size);
    return c;
  };
  const draw = () => {
    if (!st.empty) return;
    const g0 = geom();
    cv.width = g0.W; cv.height = g0.Hh;
    const g = cv.getContext("2d"); g.drawImage(st.empty, 0, 0);
    g.strokeStyle = "#ffd27a"; g.lineWidth = Math.max(2, g0.W / 400);
    for (let c = 0; c <= st.cols; c++) { g.beginPath(); g.moveTo(g0.b + c * g0.cw, g0.b); g.lineTo(g0.b + c * g0.cw, g0.Hh - g0.b); g.stroke(); }
    for (let r = 0; r <= st.rows; r++) { g.beginPath(); g.moveTo(g0.b, g0.b + r * g0.ch); g.lineTo(g0.W - g0.b, g0.b + r * g0.ch); g.stroke(); }
    if (st.cell) {
      const R = cellRect(...st.cell);
      g.strokeStyle = "#ff5ad1"; g.lineWidth = Math.max(4, g0.W / 200); g.strokeRect(R.x, R.y, R.w, R.h);
    }
    pv.innerHTML = "";
    if (!st.cell) { pv.append(h("div", { class: "muted" }, "Кликните по клетке с нужным куском.")); return; }
    const R = cellRect(...st.cell);
    const a = cut(st.empty, R, st.rot, 120);
    pv.append(h("div", { class: "pc-pair" },
      h("div", {}, h("div", { class: "muted" }, "без потока"), a),
      st.full && hasOn(st.slot) ? h("div", {}, h("div", { class: "muted" }, "с потоком"), cut(st.full, R, st.rot, 120)) : null,
      SLOT_MASK[st.slot] ? h("div", {}, h("div", { class: "muted" }, "должно быть так"), pipeSchema(SLOT_MASK[st.slot], 120)) : null));
  };
  const hasOn = k => ["straight", "corner", "tee", "sink"].includes(k);
  cv.addEventListener("click", e => {
    if (!st.empty) return;
    const b = cv.getBoundingClientRect(), g0 = geom();
    const x = (e.clientX - b.left) * cv.width / b.width, y = (e.clientY - b.top) * cv.height / b.height;
    // вход и выход часто стоят на рамке — для них клетку можно сдвигать на полклетки
    const half = st.slot === "src" || st.slot === "sink";
    const c = half ? Math.round((x - g0.b) / g0.cw * 2 - 1) / 2 : Math.floor((x - g0.b) / g0.cw), r = Math.floor((y - g0.b) / g0.ch);
    if (r < 0 || r >= st.rows || c < -1 || c > st.cols) return;
    st.cell = [c, r];
    draw();
  });
  const pick = which => async () => {
    const [f] = await pickFiles(false, "image/png,image/jpeg,image/webp"); if (!f) return;
    st[which] = await fileImage(f);
    if (which === "full" && st.empty && (st.full.naturalWidth !== st.empty.naturalWidth || st.full.naturalHeight !== st.empty.naturalHeight))
      toast("Картинки разного размера — куски «с потоком» могут не совпасть", true);
    info.textContent = `Без потока: ${st.empty ? "✓" : "—"} · С потоком: ${st.full ? "✓" : "—"}`;
    draw();
  };
  const numIn = (key, step = "1") => h("input", { type: "number", step, value: st[key], class: "stat-val", oninput: e => { st[key] = Number(e.target.value) || 0; if (key !== "inset") st[key] = Math.max(1, Math.round(st[key])); draw(); } });
  const slotSel = h("select", { onchange: e => { st.slot = e.target.value; draw(); } },
    ...[["straight", "Прямая ┃"], ["corner", "Угол ┏"], ["tee", "Тройник ┳"], ["src", "Вход (источник)"], ["sink", "Выход"], ["tile", "Плитка (пустая клетка)"]].map(([v, t]) => h("option", { value: v }, t)));
  info.textContent = "Без потока: — · С потоком: —";
  modal(h("h3", {}, `Нарезать куски — ${theme === "wires" ? "провода" : "трубы"}`),
    h("p", { class: "hint" }, "1) Загрузите картинку поля без потока (и, если есть, такую же с потоком). 2) Подгоните сетку: число клеток и ширину рамки. 3) Выберите, что вырезать, кликните по клетке и поверните кусок кнопкой ↻, чтобы он совпал со схемой. 4) «Сохранить кусок». Вход и выход можно взять и с рамки: для них рамка выбора сдвигается на полклетки — кликните там, где нарисована батарейка, кран или лампа."),
    h("div", { class: "row" },
      h("button", { class: "fixed", onclick: pick("empty") }, "Картинка без потока…"),
      h("button", { class: "fixed", onclick: pick("full") }, "С потоком…"), info),
    h("div", { class: "row" },
      h("span", { class: "fixed" }, "Столбцов"), numIn("cols"), h("span", { class: "fixed" }, "Рядов"), numIn("rows"),
      h("span", { class: "fixed" }, "Рамка, %"), numIn("inset", "0.5")),
    h("div", { class: "pc-main" }, h("div", { class: "pc-wrap" }, cv),
      h("div", { class: "pc-side" },
        h("label", {}, "Что вырезать", slotSel),
        h("button", { onclick: () => { st.rot = (st.rot + 1) % 4; draw(); } }, "↻ Повернуть"),
        pv,
        h("button", { class: "primary", onclick: async () => {
          if (!st.empty || !st.cell) return toast("Выберите картинку и клетку", true);
          const R = cellRect(...st.cell);
          try {
            await savePipeCanvas(theme, st.slot, cut(st.empty, R, st.rot));
            if (st.full && hasOn(st.slot)) await savePipeCanvas(theme, st.slot + "On", cut(st.full, R, st.rot));
            await loadAssets(); changed(true);
            toast(`Сохранено: ${slotSel.selectedOptions[0].textContent}${st.full && hasOn(st.slot) ? " (и с потоком)" : ""}`);
          } catch (e) { toast(e.message, true); }
        } }, "Сохранить кусок"),
        h("button", { onclick: closeModal }, "Готово"))));
  $("#modalBox").classList.add("wide");
  draw();
}

// превью поля со спрайтами
function pipesPreview() {
  const theme = uiState.pipeTheme || "pipes", sk = pipesEdit(theme);
  uiState.pipeFlow ??= true;
  const cols = 5, rows = 4, ts = 64;
  const S = pipesSample(cols, rows);
  const wires = theme === "wires", on = wires ? "#ffd24a" : "#4fb3ff", off = wires ? "#6b6b6b" : "#7d8799";
  const pieces = ["straight", "corner", "tee"].some(k => sk[k]);
  const bm = Math.round(ts * 0.45);
  const board = h("div", { class: "pipepv-board", style: `width:${cols * ts + bm * 2}px;height:${rows * ts + bm * 2}px;` + (sk.board ? (() => {
    const B = Number(sk.boardBorder) || 40, d = Math.round(bm);
    return `border-style:solid;border-width:${d}px;border-image:url("${imgUrlOf(sk.board)}") ${B} fill / ${d}px stretch;`;
  })() : `background:#0b0c10;border:${bm}px solid #15161c`) });
  const grid = h("div", { class: "pipepv-grid", style: `grid-template-columns:repeat(${cols},${ts}px);grid-template-rows:repeat(${rows},${ts}px)` });
  S.m.forEach((m, i) => {
    const flow = uiState.pipeFlow && S.on.has(i);
    const [k, r] = pipeKind(m);
    const url = k && imgUrlOf((flow && sk[k + "On"]) || sk[k]);
    const cell = h("div", { class: "pipepv-cell", style: sk.tile ? `background:url("${imgUrlOf(sk.tile)}") center/100% 100%` : pieces ? "" : "background:#1b1d26;margin:2px" });
    if (url) cell.append(h("img", { src: url, style: `transform:rotate(${r * 90}deg)` }));
    else {
      const svgNS = "http://www.w3.org/2000/svg", svg = document.createElementNS(svgNS, "svg");
      svg.setAttribute("viewBox", "0 0 64 64"); svg.setAttribute("width", "100%"); svg.setAttribute("height", "100%");
      const seg = []; if (m & 1) seg.push("M32 32V0"); if (m & 2) seg.push("M32 32H64"); if (m & 4) seg.push("M32 32V64"); if (m & 8) seg.push("M32 32H0");
      svg.innerHTML = `<path d="${seg.join("")}" stroke="${flow ? on : off}" stroke-width="${wires ? 7 : 18}" stroke-linecap="square" fill="none"/>`;
      cell.append(svg);
    }
    grid.append(cell);
  });
  board.append(grid);
  const side = (k, row, left) => {
    const url = imgUrlOf(k === "sink" ? ((uiState.pipeFlow && sk.sinkOn) || sk.sink || sk.sinkOn) : sk.src);
    return h("div", { class: "pipepv-end", style: `top:${row * ts}px;left:${left ? -ts : cols * ts}px` },
      url ? h("img", { src: url }) : h("div", { style: `margin:28px 6px;height:8px;background:${k === "sink" && !uiState.pipeFlow ? off : on}` }));
  };
  board.append(side("src", S.rs, true), side("sink", S.re, false));
  return h("div", {},
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: uiState.pipeFlow, onchange: e => { uiState.pipeFlow = e.target.checked; renderUI(); } }), h("span", {}, " показать поток (собранный путь)")),
    h("div", { class: "pipepv-wrap" }, board),
    h("button", { class: "mini", onclick: () => renderUI() }, "🔀 Другое поле"));
}

// ---------- общий вид мини-игр ----------
function mgEdit() { P.ui.mg ||= {}; P.ui.mg.images ||= {}; P.ui.mg.kinds ||= {}; return P.ui.mg; }
// настройки выбранной игры: общий вид или её собственный («Свой вид»)
const mgKindOwn = k => k && k !== "all" && (mgEdit().kinds[k] || {}).own;
const mgCur = () => VNGen.mgLook(mgEdit(), uiState.mgKind);
const mgVal = k => { const v = mgCur()[k]; return v === "" || v == null ? VNGen.MG_DEFAULTS[k] : v; };
const MG_PICK = [["all", "Общий вид"], ...VNGen.MG_LOOK_KINDS];
function mgSection(redraw) {
  const G = mgEdit(), D = VNGen.MG_DEFAULTS;
  if (!MG_PICK.some(([k]) => k === uiState.mgKind)) uiState.mgKind = "all";
  const kind = uiState.mgKind;
  const pick = h("div", { class: "seg wrap", style: "margin-bottom:10px" }, ...MG_PICK.map(([k, t]) =>
    h("button", { class: (kind === k ? "on" : "") + (mgKindOwn(k) ? " mg-own" : ""), title: mgKindOwn(k) ? "У этой игры свой вид" : "", onclick: () => { uiState.mgKind = k; renderUI(); } }, t + (mgKindOwn(k) ? " ✦" : ""))));
  if (kind !== "all") {
    const K = G.kinds[kind] ||= {};
    const name = MG_PICK.find(([k]) => k === kind)[1];
    const toggle = h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!K.own, onchange: e => {
      if (e.target.checked) {
        // начинаем со всего общего вида, чтобы игра выглядела как раньше
        for (const k of Object.keys(D)) if (k !== "images" && (K[k] === undefined || K[k] === "")) K[k] = k === "backImage" ? (G.images[kind] || G.backImage || "") : (G[k] ?? "");
        K.own = true;
      } else K.own = false;
      changed(true);
    } }), ` Свой вид для игры «${name}»`);
    if (kind === "pipes" && !K.own) return h("section", { class: "v-form" }, pick, h("h2", {}, name), toggle,
      h("p", { class: "hint" }, "Без своего вида игра берёт кнопки, надписи и фон из «Общего вида». Детали труб и проводов настраиваются ниже."));
    if (!K.own) return h("section", { class: "v-form" }, pick, h("h2", {}, name), toggle,
      h("p", { class: "hint" }, `Сейчас «${name}» выглядит как «Общий вид». Включите галочку — и всё (фон, панель, надписи, кнопки) можно будет настроить отдельно для этой игры.`),
      ["find", "search", "touch"].includes(kind) ? null : h("label", {}, "Свой фон (без остального)", h("div", { class: "row" }, ...imageField(G.images, kind, "общий фон", () => "ui minigame bg " + kind))));
    return h("section", { class: "v-form" }, pick, h("h2", {}, name), toggle,
      h("div", { class: "row" }, h("button", { class: "mini", onclick: () => {
        if (!confirm(`Вернуть «${name}» к общему виду? Свои настройки игры сбросятся.`)) return;
        G.kinds[kind] = {}; changed(true);
      } }, "Сбросить к общему виду")),
      ...mgForm(K, kind, redraw));
  }
  return h("section", { class: "v-form" }, pick,
    h("h2", {}, "Мини-игры: общий вид"),
    h("p", { class: "hint" }, "Оформление всех мини-игр, у которых не включён «Свой вид». Выберите игру сверху, чтобы настроить её отдельно (такие игры отмечены ✦)."),
    ...mgForm(G, "all", redraw),
    h("h3", {}, "Свой фон у игры"),
    ...VNGen.MG_KINDS.map(([k, t]) => h("div", { class: "row win-kind" }, h("span", { class: "fixed", style: "width:150px" }, t),
      ...imageField(G.images, k, "общий фон", () => "ui minigame bg " + k))));
}
// поля вида: для общего — все, для игры — только то, что в ней есть
function mgForm(g, kind, redraw) {
  const D = VNGen.MG_DEFAULTS, all = kind === "all";
  const has = (...ks) => all || ks.includes(kind);
  const col = (key, label) => h("label", { class: "row" }, colorIn(g, key, D[key], redraw), h("span", {}, " " + label));
  const n = (key, label, extra = {}) => h("label", {}, label, inp(g, key, { type: "number", placeholder: String(D[key]), after: redraw, ...extra }));
  const img = (key, label, ph) => h("label", {}, label, h("div", { class: "row" }, ...imageField(g, key, ph, () => "ui minigame " + (all ? "" : kind + " ") + key)));
  const onScene = ["find", "search", "touch"].includes(kind);
  return [
    onScene ? h("p", { class: "hint" }, "Эта игра идёт поверх картинки из команды — фон здесь не задаётся.") : null,
    onScene ? null : h("h3", {}, "Фон"),
    onScene ? null : h("div", { class: "grid3" }, h("label", {}, "Цвет фона", colorIn(g, "back", D.back, redraw)), n("backAlpha", "Непрозрачность фона, %", { min: "0", max: "100" }), has("code", "present", "gift") ? n("dim", "Затемнение поверх картинки, %", { min: "0", max: "100" }) : h("span")),
    onScene ? null : img("backImage", all ? "Картинка фона (для всех игр без своего фона)" : "Картинка фона", "пусто — цвет"),
    has("code", "present", "roll", "gift") ? h("h3", {}, "Панель") : null,
    has("code", "present", "roll", "gift") ? h("div", { class: "grid3" }, h("label", {}, "Цвет панели", colorIn(g, "panel", D.panel, redraw)), n("panelAlpha", "Непрозрачность панели, %", { min: "0", max: "100" }), n("panelBorder", "Края рамки панели, px", { min: "0" })) : null,
    has("code", "present", "roll", "gift") ? img("panelImage", "Картинка-рамка панели", "пусто — цвет") : null,
    h("h3", {}, "Надписи"),
    h("div", { class: "grid3" }, col("title", "заголовок"), col("text", "текст"), col("muted", "подсказки")),
    h("div", { class: "grid3" }, col("accent", "выделенное"), col("ok", "успех"), col("bad", "ошибка, таймер")),
    n("titleSize", "Размер заголовка", { min: "10" }),
    h("h3", {}, "Кнопки"),
    h("div", { class: "grid3" }, col("btn", "фон кнопки"), col("btnHover", "под мышью"), col("btnText", "текст")),
    h("div", { class: "grid3" }, col("btnTextHover", "текст под мышью"), n("btnSize", "Размер текста", { min: "10" }), n("btnBorder", "Края картинки, px", { min: "0" })),
    img("btnImage", "Картинка кнопки", "пусто — цвет"), img("btnHoverImage", "Картинка кнопки под мышью", "пусто — та же"),
    h("div", { class: "grid3" }, h("label", {}, "Кнопка выхода", inp(g, "quit", { placeholder: D.quit, after: redraw })),
      h("label", {}, "Где", h("select", { onchange: e => { g.quitPos = e.target.value; changed(false); redraw(); } },
        ...[["br", "справа внизу"], ["bl", "слева внизу"], ["tr", "справа вверху"], ["tl", "слева вверху"]].map(([v, t]) => h("option", { value: v, selected: (g.quitPos || "br") === v }, t)))),
      has("search") ? h("label", {}, "Конец обыска", inp(g, "finish", { placeholder: D.finish, after: redraw })) : h("span")),
    has("code", "puzzle") ? h("h3", {}, all ? "Замок и пазл" : kind === "code" ? "Табло" : "Поле пазла") : null,
    has("code", "puzzle") ? col("display", all ? "табло замка и поле пазла" : kind === "code" ? "табло с цифрами" : "фон поля") : null,
    has("board") ? h("h3", {}, "Доска улик") : null,
    has("board") ? h("div", { class: "grid3" }, col("boardBg", "доска"), col("card", "карточки"), col("thread", "нитки и кнопки")) : null];
}

function mgPreview() {
  uiState.pvMg ||= "code";
  if (uiState.mgKind && uiState.mgKind !== "all") uiState.pvMg = uiState.mgKind;
  const shown = uiState.pvMg;
  const kind = shown === "torn" ? "puzzle" : shown, g = VNGen.mgLook(mgEdit(), shown);
  const v = k => { const x = g[k]; return x === "" || x == null ? VNGen.MG_DEFAULTS[k] : x; };
  const seg = uiState.mgKind && uiState.mgKind !== "all" ? h("div", { class: "muted", style: "margin-bottom:8px" }, "Превью: " + VNGen.MG_LOOK_KINDS.find(([k]) => k === shown)[1]) :
    h("div", { class: "seg wrap", style: "margin-bottom:8px" },
    ...VNGen.MG_LOOK_KINDS.map(([k, t]) =>
      h("button", { class: shown === k ? "on" : "", onclick: () => { uiState.pvMg = k; renderUI(); } }, t)));
  if (kind === "pipes") return h("div", {}, seg, pipesPreview());
  const SW = 380, k = SW / GW(), SH = Math.round(GH() * k), px = x => Math.max(1, Math.round(x * k)) + "px";
  const aH = a => Math.round(Math.max(0, Math.min(100, Number(a) || 0)) * 2.55).toString(16).padStart(2, "0");
  const T = (t, size, color, extra = "") => h("div", { style: `font-size:${px(size)};color:${color};${extra}` }, t);
  const onScene = ["find", "search", "touch"].includes(kind);
  const bgImg = onScene ? null : imgUrlOf((g.images || {})[shown] || g.backImage);
  const stage = h("div", { class: "winpv-stage", style: `width:${SW}px;height:${SH}px;display:block;` + (kind === "board" ? `background:${v("boardBg")}` : bgImg ? `background:url("${bgImg}") center/cover` : "") });
  if (onScene) stage.style.background = "linear-gradient(160deg,#4a5a6e,#2a3140 60%,#3a2e2a)";
  else if (kind !== "board") stage.append(h("div", { class: "winpv-dim", style: `background:${v("back")}${aH(bgImg || kind === "code" || kind === "present" || kind === "gift" ? v("dim") : v("backAlpha"))}` }));
  const abs = (el, css) => { el.style.cssText += ";position:absolute;" + css; return el; };
  stage.append(abs(T("Заголовок игры", Number(v("titleSize")) || 40, v("title"), "text-shadow:0 0 3px #000"), "top:3%;left:0;right:0;text-align:center"));
  const btnCss = (hover) => {
    const im = imgUrlOf(hover ? (g.btnHoverImage || g.btnImage) : g.btnImage), B = Number(v("btnBorder")) || 0;
    return (im ? `border-style:solid;border-width:${px(B)};border-image:url("${im}") ${B} fill / ${px(B)} stretch;` : `background:${hover ? v("btnHover") : v("btn")};`) + `color:${hover ? v("btnTextHover") : v("btnText")};font-size:${px(Number(v("btnSize")) || 28)};padding:${px(10)} ${px(22)};display:inline-block`;
  };
  const QP = { br: "right:3%;bottom:4%", bl: "left:3%;bottom:4%", tr: "right:3%;top:10%", tl: "left:3%;top:10%" }[g.quitPos || "br"];
  const panelCss = () => {
    const im = imgUrlOf(g.panelImage), B = Number(v("panelBorder")) || 0;
    return im ? `border-style:solid;border-width:${px(B)};border-image:url("${im}") ${B} fill / ${px(B)} stretch;` : `background:${v("panel")}${aH(v("panelAlpha"))};`;
  };
  if (kind === "code") {
    const keys = h("div", { style: `display:grid;grid-template-columns:repeat(3,${px(96)});gap:${px(10)};justify-content:center` },
      ..."123456789←0K".split("").map((d, i) => h("div", { style: btnCss(i === 4) + `;padding:0;height:${px(72)};display:flex;align-items:center;justify-content:center;font-size:${px(34)}` }, d === "K" ? "OK" : d)));
    stage.append(abs(h("div", { style: panelCss() + `padding:${px(28)} ${px(36)};display:flex;flex-direction:column;gap:${px(14)};align-items:center` },
      T("Код на обороте фото", 24, v("muted")),
      h("div", { style: `background:${v("display")};width:${px(340)};text-align:center;padding:${px(8)}` }, T("4 7 _ _", 48, v("accent"))),
      T("Попыток: 3", 22, v("muted")), keys), "left:50%;top:55%;transform:translate(-50%,-50%)"));
  }
  if (kind === "present") {
    const card = (t, sel) => h("div", { style: `background:${sel ? v("btnHover") : v("btn")};width:${px(180)};height:${px(200)};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${px(8)}` },
      h("div", { style: `width:${px(120)};height:${px(120)};background:#ffffff18` }), T(t, 22, v("text")));
    stage.append(abs(h("div", { style: panelCss() + `padding:${px(24)} ${px(30)};display:flex;flex-direction:column;gap:${px(16)};align-items:center` },
      h("div", { class: "row", style: `gap:${px(14)}` }, card("Ключ"), card("Письмо", true), card("Фото")),
      T("Это здесь ни при чём.", 24, v("bad"))), "left:50%;top:50%;transform:translate(-50%,-50%)"));
  }
  if (kind === "board") {
    const cards = [[0.25, 0.4, "Садовник"], [0.6, 0.35, "Нож"], [0.45, 0.72, "Письмо"]];
    cards.forEach(([x, y, t], i) => stage.append(abs(h("div", { style: `background:${i === 0 ? v("accent") : v("card")};width:${px(GW() * 0.15)};height:${px(GH() * 0.2)};display:flex;align-items:center;justify-content:center;color:#2b2b2b;font-size:${px(20)}` }, t), `left:${x * 100}%;top:${y * 100}%;transform:translate(-50%,-50%)`)));
    const svgNS = "http://www.w3.org/2000/svg", svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("style", "position:absolute;inset:0;width:100%;height:100%;pointer-events:none");
    svg.innerHTML = `<line x1="${0.25 * SW}" y1="${(0.4 - 0.084) * SH}" x2="${0.6 * SW}" y2="${(0.35 - 0.084) * SH}" stroke="${v("thread")}" stroke-width="2"/>` +
      cards.map(([x, y]) => `<rect x="${x * SW - 3}" y="${(y - 0.084) * SH - 3}" width="6" height="6" fill="${v("thread")}"/>`).join("");
    stage.append(svg);
    stage.append(abs(T("Связей: 1 / 2", 30, v("text"), "text-shadow:0 0 3px #000"), "top:3%;right:3%"));
  }
  if (kind === "puzzle") {
    const bw = GH() * 0.72 * 1.5, bh = GH() * 0.72, grid = h("div", { style: `display:grid;grid-template-columns:repeat(3,1fr);gap:${px(4)};background:${v("display")};width:${px(bw)};height:${px(bh)}` },
      ...Array.from({ length: 9 }, (_, i) => h("div", { style: `background:linear-gradient(${i * 40}deg,#4a5a70,#8a6a7a);${i === 4 ? `outline:${px(6)} solid ${v("accent")};outline-offset:-${px(6)}` : ""}` })));
    stage.append(abs(grid, "left:50%;top:55%;transform:translate(-50%,-50%)"));
    stage.append(abs(T("Время: 42", 30, v("text"), "text-shadow:0 0 3px #000"), "top:3%;left:3%"));
  }
  const panel = (kids, css = "") => stage.append(abs(h("div", { style: panelCss() + `padding:${px(28)} ${px(36)};display:flex;flex-direction:column;gap:${px(18)};align-items:center;` + css }, ...kids), "left:50%;top:55%;transform:translate(-50%,-50%)"));
  if (kind === "timing") {
    const bw = GW() * 0.55;
    panel([h("div", { style: `position:relative;width:${px(bw)};height:${px(60)};background:${v("display")}` },
        h("div", { style: `position:absolute;left:${px(bw * 0.55)};width:${px(bw * 0.15)};top:0;bottom:0;background:${v("accent")}` }),
        h("div", { style: `position:absolute;left:${px(bw * 0.3)};width:${px(8)};top:-${px(8)};bottom:-${px(8)};background:#f4f4f4` })),
      T("Промахов можно: 3", 24, v("muted")), h("div", { style: btnCss(false) }, "Стоп!")]);
  }
  if (kind === "qte") {
    panel([T("→", 150, v("accent"), "line-height:1"), h("div", { style: `width:${px(360)};height:${px(14)};background:${v("display")}` }, h("div", { style: `width:60%;height:100%;background:${v("accent")}` })),
      T("Жмите клавишу на экране", 22, v("muted"))], `padding:${px(36)} ${px(50)}`);
    stage.append(abs(T("2 / 5", 30, v("text"), "text-shadow:0 0 3px #000"), "top:3%;right:3%"));
  }
  if (kind === "memory") {
    const cw = 110, ch = 138;
    stage.append(abs(h("div", { style: `display:grid;grid-template-columns:repeat(4,${px(cw)});gap:${px(14)}` },
      ...Array.from({ length: 8 }, (_, i) => h("div", { style: `height:${px(ch)};background:${i === 2 || i === 5 ? "#24382e" : v("btn")};display:flex;align-items:center;justify-content:center;font-size:${px(i === 2 || i === 5 ? 60 : 44)};color:${v("accent")}` }, i === 2 || i === 5 ? "🍎" : "?"))),
      "left:50%;top:58%;transform:translate(-50%,-50%)"));
    stage.append(abs(T("Пар: 1 / 4", 30, v("text"), "text-shadow:0 0 3px #000"), "top:3%;right:3%"));
  }
  if (kind === "cipher") {
    const L = (g, c, sel) => h("div", { style: `display:flex;flex-direction:column;align-items:center;gap:${px(2)}` }, T(g, 36, g === "_" ? v("accent") : v("text")),
      h("div", { style: `width:${px(34)};text-align:center;background:${sel ? v("accent") : v("btn")};font-size:${px(20)};color:${sel ? v("display") : v("muted")}` }, c));
    panel([h("div", { style: `display:flex;gap:${px(4)}` }, L("Н", "Щ"), L("О", "Д"), L("_", "К", true), L("Ь", "Ж")),
      T("Выберите букву шифра и нажмите, какая это буква", 22, v("muted")),
      h("div", { style: `display:grid;grid-template-columns:repeat(11,${px(56)});gap:${px(6)}` }, ..."АБВГДЕЁЖЗИЙ".split("").map((c, i) => h("div", { style: btnCss(i === 3) + `;padding:0;height:${px(52)};display:flex;align-items:center;justify-content:center;font-size:${px(26)}` }, c)))]);
  }
  if (kind === "lock") {
    const s = GH() * 0.6;
    stage.append(abs(h("div", { style: `width:${px(s)};height:${px(s)};border-radius:50%;background:radial-gradient(circle,#14100a 9%,#c79a4c 10% 62%,#0b0c0f 63% 68%,#6b707c 69%)` }), "left:50%;top:47%;transform:translate(-50%,-50%)"),
      abs(h("div", { style: `width:${px(8)};height:${px(s * 0.48)};background:#dfe4ee;transform-origin:bottom;transform:rotate(35deg)` }), `left:50%;bottom:53%`),
      abs(h("div", { style: `width:${px(s * 0.6)};height:${px(12)};background:${v("accent")}` }), "left:50%;top:80%;transform:translateX(-50%)"), abs(T("Отмычек: 3", 30, v("text"), "text-shadow:0 0 3px #000"), "top:3%;right:3%"));
  }
  if (kind === "radio") {
    const w = GW() * 0.62;
    panel([h("div", { style: `position:relative;width:${px(w)};height:${px(GH() * 0.26)};background:#0b0c10;text-align:center` }, T("104.5", 64, v("accent")), h("div", { style: `position:absolute;left:5%;right:5%;top:62%;border-top:1px solid ${v("muted")}` }), h("div", { style: `position:absolute;left:78%;top:40%;width:${px(6)};height:45%;background:${v("bad")}` })),
      T("Гов#р?т м%як…", 30, v("text")), T("Мышь или ← → — крутить шкалу", 22, v("muted"))]);
  }
  if (kind === "mash") {
    stage.append(abs(h("div", { style: `width:${px(GH() * 0.34)};height:${px(GH() * 0.34)};border-radius:50%;background:#d8dae2;color:#22252c;display:flex;align-items:center;justify-content:center;font-size:${px(50)}` }, "Жми!"), "left:50%;top:42%;transform:translate(-50%,-50%)"),
      abs(h("div", { style: `width:${px(GW() * 0.55)};height:${px(GH() * 0.055)};background:#0b0c10` }, h("div", { style: `width:60%;height:100%;background:${v("accent")}` })), "left:50%;top:74%;transform:translateX(-50%)"));
  }
  if (kind === "rune") {
    const svg = runeSvg(VNGen.RUNES[0][2]); svg.setAttribute("style", `width:${px(GH() * 0.64)};height:${px(GH() * 0.64)};--rn:${v("accent")}`);
    stage.append(abs(h("div", {}, svg), "left:50%;top:50%;transform:translate(-50%,-50%)"), abs(T("Проведите по знаку", 26, v("text")), "left:0;right:0;top:86%;text-align:center"));
  }
  if (kind === "cook") {
    const card = (t, on) => h("div", { style: `background:${on ? "#3a6b4a" : v("btn")};width:${px(150)};height:${px(150)};display:flex;align-items:center;justify-content:center;font-size:${px(24)};color:${v("text")}` }, t);
    stage.append(abs(h("div", { style: panelCss() + `padding:${px(14)};display:grid;gap:${px(10)}` }, card("Корень", true), card("Мята"), card("Роса")), "left:2%;top:48%;transform:translateY(-50%)"),
      abs(h("div", { style: `width:${px(GH() * 0.42)};height:${px(GH() * 0.34)};background:linear-gradient(90deg,#22252e,#565c6b 35%,#191b22);border-radius:12% 12% 48% 48%;border-top:${px(40)} solid #6fd19a` }), "left:50%;top:54%;transform:translate(-50%,-50%)"),
      abs(h("div", { style: panelCss() + `padding:${px(16)}` }, T("Рецепт", 32, v("accent")), T("1. Положить: Мята", 26, v("ok")), T("2. Нарезать: Корень", 26, v("accent")), T("3. Помешать ×3", 26, v("muted"))), "right:2%;top:20%"),
      abs(h("div", { class: "row", style: `gap:${px(10)}` }, ...["Положить", "Нарезать", "Помешать"].map((t, i) => h("div", { style: btnCss(i === 1) }, t))), "left:50%;bottom:4%;transform:translateX(-50%)"));
  }
  if (kind === "roll") panel([T("Убеждение", 38, v("accent")), T("Сложность: 12", 26, v("text")), T("⬡ 15", 90, v("ok"), "line-height:1.1"), T("Харизма +3", 24, v("ok")), T("Шанс успеха: 60%", 24, v("muted")), h("div", { style: btnCss(false) }, "Бросить")], "top:46%");
  if (kind === "gift") {
    const card = (t, w, c) => h("div", { style: `background:${v("btn")};width:${px(180)};height:${px(220)};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${px(8)}` }, h("div", { style: `width:${px(110)};height:${px(110)};background:#ffffff18` }), T(t, 22, v("text")), T(w, 18, c));
    panel([h("div", { style: `display:flex;gap:${px(14)}` }, card("Букет", "обожает", "#ff9fc8"), card("Книга", "нравится", v("ok")), card("Гвоздь", "", v("muted")))]);
  }
  if (onScene) {
    const box = (x, y, w, hh, done) => stage.append(abs(h("div", { style: `border:2px ${done ? "solid" : "dashed"} ${done ? v("ok") : "#ffffff55"}` }), `left:${x}%;top:${y}%;width:${w}%;height:${hh}%`));
    box(14, 40, 14, 22, true); box(55, 52, 12, 18, false);
    if (kind === "find") {
      stage.append(abs(T("Время: 42", 30, v("text"), "text-shadow:0 0 3px #000"), "top:3%;left:3%"));
      stage.append(abs(h("div", { style: `display:flex;gap:${px(24)}` }, T("✔ Кресло", 26, v("ok")), T("Костёр", 26, v("text")), T("Люстра", 26, v("text"))), "bottom:12%;left:0;right:0;justify-content:center;display:flex"));
    } else if (kind === "touch") {
      stage.append(abs(h("div", { style: `background:#000000c8;padding:${px(14)} ${px(26)}` }, T("Имя", 26, v("accent")), T("Пока нельзя", 28, v("bad"))), "bottom:4%;left:50%;transform:translateX(-50%)"));
    } else {
      stage.append(abs(T("Осмотрено: 1 / 2", 30, v("text"), "text-shadow:0 0 3px #000"), "top:3%;right:3%"));
      stage.append(abs(h("div", { style: btnCss(true) }, String(g.finish || "").trim() || VNGen.MG_DEFAULTS.finish), "bottom:4%;left:50%;transform:translateX(-50%)"));
    }
  }
  if (kind !== "roll") stage.append(abs(h("div", { style: btnCss(false) }, kind === "gift" ? "Не дарить" : String(g.quit || "").trim() || "Уйти"), QP));
  return h("div", {}, seg, stage);
}
