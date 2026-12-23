// Генератор Ren'Py-скрипта из проекта редактора.
// Используется и сервером, и браузером (window.VNGen).

const OUT_FILE = "vne_script.rpy";

const DEFAULT_CALENDAR = {
  enabled: true,
  periods: ["Утро", "День", "Вечер", "Ночь"],
  weekdays: ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"],
  startWeekday: 0, startDay: 1, startPeriod: 0, showDate: true,
};

function ident(s, fallback = "x") {
  let r = String(s || "").trim().replace(/[^A-Za-z0-9_]/g, "_");
  if (!r) r = fallback;
  if (/^[0-9]/.test(r)) r = "_" + r;
  return r;
}

// строка Ren'Py-скрипта (в реплике [..] и {..} остаются интерполяцией и тегами)
function str(s) {
  return '"' + String(s ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, "\\n") + '"';
}
// строка для подписи в интерфейсе: [ и { экранируем
const label = s => str(String(s ?? "").replace(/\[/g, "[[").replace(/\{/g, "{{"));
// строка Python
const py = s => JSON.stringify(String(s ?? ""));
const num = (v, d = 0) => (v === "" || v == null || isNaN(Number(v))) ? d : Number(v);

// ключи предметов/заданий/магазинов в игре
const itemKey = it => ident(it.var || it.id, "item");
const questKey = q => ident(q.var || q.id, "quest");
const noteKey = n => ident(n.var || n.id, "note");
const VNE_NOTE_CAT_LIST = [["people", "Люди"], ["clues", "Улики"], ["places", "Места"], ["thoughts", "Мысли"]];
const shopScreen = sh => "vne_shop_" + ident(sh.label || sh.id, "shop");
const QUEST_STATES = { none: "не взято", active: "взято", done: "выполнено", failed: "провалено" };

// --- условия, которые пишет автор: привычные &&, ||, ! и русские названия статов → Python ---
let CONDX = null; // { names: [[название, переменная]], bad: Map(имя → условие) } — заполняется в generate()
function fixCond(src) {
  const s = String(src ?? "").trim();
  if (!s) return s;
  // строки в кавычках не трогаем
  const parts = s.split(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/);
  for (let i = 0; i < parts.length; i += 2) {
    let t = parts[i]
      .replace(/===/g, "==").replace(/!==/g, "!=")
      .replace(/\s*&&\s*/g, " and ").replace(/\s*\|\|\s*/g, " or ")
      .replace(/\s*!(?!=)\s*/g, " not ")
      .replace(/\btrue\b/g, "True").replace(/\bfalse\b/g, "False").replace(/\bnull\b/g, "None");
    for (const [name, v] of CONDX?.names || []) {
      const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${esc}(?![\\p{L}\\p{N}_])`, "gu"), v);
    }
    // что осталось кириллицей — Ren'Py не знает: запомним для предупреждения
    for (const m of t.match(/[\p{L}_][\p{L}\p{N}_]*/gu) || []) if (/[^\x00-\x7f]/.test(m) && CONDX && !CONDX.bad.has(m)) CONDX.bad.set(m, s);
    parts[i] = t;
  }
  return parts.join("").trim();
}
// проверка условия для подсказок в редакторе: что получится и какие имена неизвестны
function checkCond(src, project) {
  const stats = (project && project.stats) || [];
  const prev = CONDX;
  CONDX = { names: stats.filter(x => String(x.name || "").trim()).map(x => [String(x.name).trim(), ident(x.var || x.id, "stat")]).sort((a, b) => b[0].length - a[0].length), bad: new Map() };
  const fixed = fixCond(src);
  const bad = [...CONDX.bad.keys()];
  CONDX = prev;
  return { fixed, bad };
}
function eventCond(ev, noChance = false) {
  const parts = [];
  const ch = Number(ev.chance);
  if (!noChance && ev.chance !== "" && ev.chance != null && !isNaN(ch) && ch < 100) parts.push(`renpy.random.randint(1, 100) <= ${Math.max(0, ch)}`);
  if (ev.periods && ev.periods.length) parts.push(`vne_period in (${ev.periods.join(", ")},)`);
  if (ev.weekdays && ev.weekdays.length) parts.push(`vne_weekday() in (${ev.weekdays.join(", ")},)`);
  if (ev.dayFrom !== "" && ev.dayFrom != null) parts.push(`vne_day >= ${num(ev.dayFrom)}`);
  if (ev.dayTo !== "" && ev.dayTo != null) parts.push(`vne_day <= ${num(ev.dayTo)}`);
  if (ev.cond && ev.cond.trim()) parts.push(`(${fixCond(ev.cond)})`);
  return parts.join(" and ") || "True";
}

// --- HUD: какие элементы и в каком порядке ---
const HUD_DEFAULTS = { pos: "tr", layout: "v", bg: "#000000", alpha: 63, size: 18, dateSize: 22, dateColor: "#ffffff",
  nameW: 120, barW: 140, barH: 12, pad: 12, showNames: true, order: [], texts: [] };
// кнопки «Сумка» / «Задания» на экране игры
const BTN_DEFAULTS = { pos: "bl", layout: "h", look: "text", size: 20, color: "#ffffff", hoverColor: "#ffffff",
  bg: "#000000", alpha: 63, hover: "#2a4f6a", padX: 14, padY: 6, spacing: 10, offX: 12, offY: "",
  iconSize: 40, bagText: "Сумка", journalText: "Задания", bagIcon: "", journalIcon: "" };
const BTN_POS = { tl: [0, 0], tc: [0.5, 0], tr: [1, 0], ml: [0, 0.5], mr: [1, 0.5], bl: [0, 1], bc: [0.5, 1], br: [1, 1] };
function btnConf(project) { return Object.assign({}, BTN_DEFAULTS, (project.ui && project.ui.buttons) || {}); }
// окно диалога, кнопки выбора, заставка, титры (вкладка «Интерфейс»)
const SAY_DEFAULTS = { enabled: false, look: "color", bg: "#000000", alpha: 75, image: "", height: 185, width: 100, bottom: 0,
  textX: 268, textY: 50, textW: 744, textSize: 22, textColor: "#ffffff", nameX: 240, nameY: 0, nameSize: 30, nameBg: "", nameAlpha: 80 };
// портрет говорящего у окна диалога: size — сторона квадрата, x/y — отступы от края и низа экрана
const FACE_DEFAULTS = { enabled: false, side: "left", when: "always", size: 230, x: 5, y: 0, flip: false,
  look: "none", bg: "#1d2030", alpha: 80, border: 3, borderColor: "#ffd27a" };
// какой кусок спрайта — лицо: x и y — доли ширины и высоты картинки, s — сторона квадрата в долях ширины
const FACE_CROP = { x: 0.2, y: 0, s: 0.6 };
const faceCrop = c => {
  const f = (c && c.face) || {}, n = (k, a, b) => { const v = Number(f[k]); return f[k] === "" || f[k] == null || !isFinite(v) ? FACE_CROP[k] : Math.max(a, Math.min(b, v)); };
  return { x: n("x", 0, 1), y: n("y", 0, 1), s: n("s", 0.05, 1) };
};
const CHOICE_DEFAULTS = { enabled: false, look: "color", width: 790, textSize: 22, color: "#cccccc", hoverColor: "#ffffff",
  bg: "#000000", alpha: 60, hover: "#2a4f6a", hoverAlpha: 90, image: "", hoverImage: "", y: 270, spacing: 15, align: "center", padY: 8 };
// телефон: вид окна переписки
const PHONE_DEFAULTS = {
  posX: 50, posY: 50, height: 88, ratio: 50, dim: 50,
  body: "#0e1016", bodyImage: "", bodyBorder: 14, screen: "#1a1f2c", wallpaper: "", font: "",
  headBg: "#000000", headAlpha: 40, headText: "#ffffff", headSize: 28, avatarSize: 52, icon: "#c8ccd8", iconHover: "#ffffff",
  inBg: "#2e3648", inText: "#ffffff", outBg: "#2f6fd0", outText: "#ffffff", inImage: "", outImage: "", bubbleBorder: 12,
  textSize: 24, padX: 16, padY: 10, bubbleWidth: 78, spacing: 10, photoWidth: 60,
  typing: "• • •", speed: 100,
  replyBg: "#2f6fd0", replyAlpha: 33, replyHover: "#2f6fd0", replyText: "#ffffff", replyHoverText: "#ffffff", replyImage: "", replyHoverImage: "", replySize: 24, closeText: "Закрыть",
  title: "Сообщения", titleSize: 30, nameSize: 26, prevColor: "#9aa0b4", prevSize: 20, unread: "#2f6fd0", empty: "Сообщений пока нет", you: "Вы: ",
  notify: "Новое сообщение — {name}", sound: "",
  homeTitle: "Телефон", appLayout: "grid", appCols: 4, appSize: 64, appText: "#ffffff", appTextSize: 16, appImage: "", badge: "#e0405a" };
// значки приложений телефона по умолчанию (шрифт DejaVuSans)
const PHONE_APP_GLYPH = { messages: "✉", bag: "◈", journal: "✔", notebook: "✎", relations: "♥", flow: "⇶", codex: "¶", profiles: "☺", map: "⚑", gallery: "▣",
  achievements: "★", music: "♪", chapters: "§", save: "⇩", load: "⇧", prefs: "⚙", history: "☰", menu: "≡", var: "±", scene: "➜", time: "◷", sound: "♫",
  notify: "✦", window: "ℹ", code: "⌘", skip: "»", auto: "▶", panel: "▤" };
// выбор на время: полоса над вариантами
const CTIMER_DEFAULTS = { color: "#ffd27a", bg: "#000000", alpha: 50, width: 40, height: 10, y: 22 };
const SPLASH_DEFAULTS = { enabled: false, bg: "#000000", fade: 0.7, skippable: true, music: "", slides: [] };
const CREDITS_DEFAULTS = { enabled: false, text: "", bg: "#000000", color: "#ffffff", headColor: "#ffd27a", size: 30, time: 20, music: "" };
// строки титров: «# Заголовок», пустая строка — отступ
function creditLines(text) {
  return String(text || "").split(/\r?\n/).map(l => l.trim())
    .map(l => !l ? { kind: "gap" } : l.startsWith("#") ? { kind: "head", text: l.replace(/^#+\s*/, "") } : { kind: "line", text: l });
}
const uiConf = (project, key, defs) => Object.assign({}, defs, (project.ui && project.ui[key]) || {});
const hexA = (c, a, d = "#000000") => (/^#[0-9a-f]{6}$/i.test(c || "") ? c : d) + Math.round(Math.max(0, Math.min(100, Number(a) || 0)) * 2.55).toString(16).padStart(2, "0");
// ---- окна игры: сумка, задания, блокнот, отношения, магазины ----
const WIN_DEFAULTS = { bg: "#1d2030", alpha: 96, image: "", border: 24, dim: 63, width: 80, height: 80, pad: 30,
  title: "#ffd27a", titleSize: 36, text: "#ffffff", muted: "#9aa0b4", btn: "#c8ccd8", btnHover: "#ffffff", accent: "#ffd27a",
  close: "Закрыть", titles: {}, images: {} };
const WIN_KINDS = [["bag", "Сумка"], ["journal", "Задания"], ["notebook", "Блокнот"], ["relations", "Отношения"], ["shop", "Магазин"]];
// экран «Настройки» игры: свои пункты вместо стандартного из шаблона
const PREFS_ITEMS = [["display", "Режим экрана"], ["skip", "Пропуск"], ["text", "Скорость текста"], ["auto", "Скорость авточтения"],
  ["music", "Громкость музыки"], ["sound", "Громкость звуков"], ["voice", "Громкость голоса"], ["mute", "Выключить звук"]];
const PREFS_DEFAULTS = { enabled: false, bg: "", title: "Настройки", back: "Назад", hidden: { voice: true }, labels: {} };
// спрайты мини-игры «Трубы и провода»: основа куска — прямая ┃ (верх-низ), угол ┏ (право-низ), тройник ┳ (лево-право-низ)
const PIPE_SLOTS = [["board", "Рамка поля"], ["tile", "Плитка под куском"], ["straight", "Прямая ┃"], ["straightOn", "Прямая ┃ — с потоком"],
  ["corner", "Угол ┏"], ["cornerOn", "Угол ┏ — с потоком"], ["tee", "Тройник ┳"], ["teeOn", "Тройник ┳ — с потоком"],
  ["src", "Вход (источник)"], ["sink", "Выход"], ["sinkOn", "Выход — с потоком"]];
const PIPE_DEFAULTS = { pipes: {}, wires: {} };
// общий вид мини-игр
const MG_DEFAULTS = { back: "#15161c", backAlpha: 96, backImage: "", dim: 67, images: {},
  panel: "#1e2026", panelAlpha: 95, panelImage: "", panelBorder: 24,
  title: "#ffffff", titleSize: 40, text: "#ffffff", muted: "#8a8fa0", accent: "#ffd27a", ok: "#7affb0", bad: "#ff7a7a",
  btn: "#2a2d38", btnHover: "#3d4256", btnImage: "", btnHoverImage: "", btnBorder: 12, btnText: "#ffffff", btnTextHover: "#ffd27a", btnSize: 28,
  btnOff: "#1d1f26", btnOffText: "#666a78",
  quit: "Уйти", finish: "Закончить обыск", quitPos: "br", font: "", textScale: 100, appear: "",
  display: "#0b0c10", boardBg: "#6b4c33", card: "#f3ead2", thread: "#d33a2c" };
// детали конкретной игры: [ключ, подпись, цвет по умолчанию, образец в коде экрана]; действуют и без «своего вида»
const plate = [["plate", "плашка под текстом", "#000000", /"#000000(b0|c8)"/g], ["spot", "подсветка мест", "#ffffff", /"#ffffff(22|10)"/g]];
const MG_PARTS = {
  code: [["display", "табло с цифрами", "#0b0c10"]],
  find: plate, search: plate, touch: plate,
  present: [["sel", "выбранная улика", "#3a6b4a"]],
  board: [["boardBg", "доска", "#6b4c33"], ["card", "карточки", "#f3ead2", /"#f3ead2"|"#fff8e4"/g], ["cardText", "текст на карточках", "#2b2b2b"], ["thread", "нитки и кнопки", "#d33a2c", /"#d33a2c"|"#b52a1f"/g]],
  puzzle: [["display", "поле под кусочками", "#0b0c10"]], torn: [["display", "поле под кусками", "#0b0c10"]],
  timing: [["display", "полоса", "#0b0c10"], ["needle", "бегунок", "#f4f4f4"]],
  qte: [["display", "полоса времени", "#0b0c10"]],
  memory: [["memOpen", "открытая карточка", "#3a3f4f"], ["memDone", "найденная пара", "#24382e"]],
  cipher: [["display", "буква под курсором", "#0b0c10"]],
  lock: [["display", "полоска прочности", "#0b0c10"], ["metal", "корпус (штифты)", "#59606e"], ["hole", "отверстия (штифты)", "#0e1014"]],
  radio: [["display", "экран приёмника", "#0b0c10"]],
  mash: [["display", "шкала", "#0b0c10"], ["mashText", "надпись на кнопке", "#22252c"]],
  rune: [["runeLine", "линия знака", "#5d6b96"], ["runeEdge", "обводка линии", "#1b2136"], ["runeTrail", "след мышки", "#ffffff", /(?<=dots\()"#ffffff"/g]],
  cook: [["sel", "выбранный продукт", "#3a6b4a"], ["water", "жидкость в начале", "#6fa8c9"], ["display", "шкалы", "#0b0c10"], ["zone", "нужная зона нагрева", "#2f7a55"]],
  roll: [["die", "кубик d20", "#2b3350", /#2b3350/g], ["dieMid", "грань d20", "#3a4670", /#3a4670/g], ["dieText", "число на d20", "#ffffff", /(?<=else )"#ffffff"(?=\)$)/g], ["die6", "кубик 2d6", "#f1ede2", /#f1ede2/g], ["die6Text", "число на 2d6", "#22252c"]],
  gift: [["love", "надпись «обожает»", "#ff9fc8"]],
  stalk: [["plate", "плашка под текстом", "#000000", /"#000000(b0|c8)"/g], ["display", "полоса пути", "#0b0c10"]],
};
// свои картинки вместо нарисованных: [ключ, подпись, чему заменять, подсказка о размере]
const svgOf = name => new RegExp("(" + name + ")vne_svg\\(.*\\)(,?)$");
const MG_ARTS = {
  present: [["tile", "Карточка улики", "tile", "рамка, края не искажаются"]],
  memory: [["cardBack", "Рубашка карточек", "back", "как карточка, примерно 4:5"]],
  lock: [["lockPlate", "Круговой: корпус", svgOf("'plate': "), "квадрат"], ["lockCore", "Круговой: крутящийся диск", svgOf("'core': "), "квадрат, центр посередине"], ["lockPick", "Круговой: отмычка", svgOf("'pick': "), "квадрат, остриё в центре"],
    ["lockPin", "Штифты: штифт", svgOf("'pin': "), "100×220"], ["lockSpring", "Штифты: пружина", svgOf("'spring': "), "80×200"], ["lockRake", "Штифты: отмычка", svgOf("'rake': "), "1200×80, остриё справа"]],
  mash: [["mashImage", "Кнопка", svgOf("VNE_MS_BTN = "), "квадрат, надпись ляжет сверху"]],
  cook: [["cookPot", "Посуда целиком", "pot", "600×560, вместо котла и стакана"], ["cookBoard", "Разделочная доска", svgOf("VNE_CK_BOARD = "), "900×420"], ["cookKnife", "Нож", svgOf("VNE_CK_KNIFE = "), "2:7, лезвием вниз"],
    ["cookMortar", "Ступка", svgOf("VNE_CK_MORTAR = "), "10:7"], ["cookPestle", "Пестик", svgOf("VNE_CK_PESTLE = "), "1:4,5, вертикально"], ["cookSpoon", "Ложка", svgOf("VNE_CK_SPOON = "), "1:7, вертикально"], ["cookJug", "Мерный стакан", svgOf("VNE_CK_JUG = "), "4:7, прозрачный"], ["cookFire", "Огонь", svgOf("VNE_CK_FIRE = "), "2:1, низ ровный"], ["cookLogs", "Дрова", svgOf("VNE_CK_LOGS = "), "4:1"],
    ["tile", "Карточка продукта", "tile", "рамка, края не искажаются"]],
  roll: [["die20", "Кубик d20", /()vne_svg\('die20'.*$()/, "квадрат, число ляжет сверху"], ["die6Image", "Кубик 2d6", /()vne_svg\('die6'.*$()/, "квадрат, число ляжет сверху"]],
  gift: [["tile", "Карточка предмета", "tile", "рамка, края не искажаются"]],
  stalk: [["stalkBack", "Цель спиной", svgOf("'back': "), "в полный рост, прозрачный фон"], ["stalkFace", "Цель смотрит на вас", svgOf("'face': "), "в полный рост, прозрачный фон"]],
};
// рисованный набор: файлы лежат в public/mgart, сервер кладёт использованные в game/gui/bluepy; ключ — как в MG_ARTS
const MG_ART_DIR = "gui/bluepy/";
const MG_DRAWN = { lockPlate: "plate", lockCore: "core", lockPick: "pick", lockPin: "pin", lockSpring: "spring", lockRake: "rake", mashImage: "button", cardBack: "back", tile: "tile",
  cookPot: "cauldron", cookBoard: "board", cookKnife: "knife", cookMortar: "mortar_front", cookPestle: "pestle", cookSpoon: "spoon", cookJug: "jug", cookFire: "fire", cookLogs: "logs", die20: "d20", die6Image: "d6", stalkBack: "man_back", stalkFace: "man_face" };
const mgArtFile = n => `${MG_ART_DIR}${n}.webp`;
const MG_PART_KEYS = k => [...(MG_PARTS[k] || []), ...(MG_ARTS[k] || [])].map(x => x[0]);
// что в игре есть: панель, затемнение сцены, сплошной фон
const MG_HAS = {
  panel: ["code", "present", "timing", "qte", "cipher", "lock", "radio", "cook", "roll", "gift"],
  dim: ["code", "present", "timing", "qte", "memory", "cipher", "lock", "radio", "mash", "rune", "cook", "roll", "gift"],
  back: ["puzzle", "torn", "pipes"],
  scene: ["find", "search", "touch", "stalk"],
};
// готовые темы: только цвета, картинки и надписи остаются свои
const MG_THEMES = [
  ["std", "Тёмная", {}],
  ["paper", "Пергамент", { back: "#2a1f14", panel: "#e9d9b4", panelAlpha: "97", title: "#f6e7c1", text: "#3b2a18", sceneText: "#f6e7c1", muted: "#7a6244", accent: "#a5581c", ok: "#4c7a2c", bad: "#c03a26", btn: "#c9ac76", btnHover: "#b8935a", btnText: "#3b2a18", btnTextHover: "#7a2f10", btnOff: "#d9c79c", btnOffText: "#9a8763", display: "#d6c294" },
    { find: { plate: "#e9d9b4" }, search: { plate: "#e9d9b4" }, touch: { plate: "#e9d9b4" }, timing: { needle: "#3b2a18" }, board: { boardBg: "#5a3d22", card: "#f1e3c0", thread: "#a5281c" }, memory: { memOpen: "#dcc692", memDone: "#b9c48a" }, rune: { runeLine: "#a08a62", runeEdge: "#2a1f14", runeTrail: "#f6e7c1" }, present: { sel: "#b9c48a" }, cook: { sel: "#b9c48a", zone: "#8aa35a" }, roll: { die: "#7a4a22", dieMid: "#a5703a", die6: "#f6ecd2" } }],
  ["magic", "Магия", { back: "#120a24", panel: "#1f1438", panelAlpha: "94", title: "#ffe39a", text: "#efe8ff", muted: "#a294c8", accent: "#ffcf5c", ok: "#7ff0c8", bad: "#ff6f91", btn: "#3a2766", btnHover: "#543a8f", btnText: "#efe8ff", btnTextHover: "#ffe39a", btnOff: "#241a40", btnOffText: "#6f6394", display: "#0b0618" },
    { rune: { runeLine: "#7b5fd0", runeEdge: "#1a0f38" }, memory: { memOpen: "#4a3380", memDone: "#1f4a4a" }, present: { sel: "#5a3fa0" }, cook: { sel: "#5a3fa0", water: "#6a7fd0" }, roll: { die: "#3a2766", dieMid: "#543a8f" }, board: { boardBg: "#2b1d4d", card: "#e6dcff", thread: "#ffcf5c" } }],
  ["neon", "Неон", { back: "#05060f", panel: "#0b1024", panelAlpha: "92", title: "#5df2ff", text: "#e6fbff", muted: "#6f86b5", accent: "#ff3fd0", ok: "#3dffa2", bad: "#ff4d5e", btn: "#141c3d", btnHover: "#27336b", btnText: "#5df2ff", btnTextHover: "#ff8be6", btnOff: "#0c1126", btnOffText: "#435079", display: "#02030a" },
    { rune: { runeLine: "#2b7fff", runeEdge: "#070d2a", runeTrail: "#5df2ff" }, memory: { memOpen: "#27336b", memDone: "#0f4a3a" }, present: { sel: "#5a1f70" }, cook: { sel: "#5a1f70", water: "#2b7fff" }, roll: { die: "#101a44", dieMid: "#27336b" }, board: { boardBg: "#0b1024", card: "#cdeeff", thread: "#ff3fd0" } }],
  ["noir", "Нуар", { back: "#0a0a0a", panel: "#1b1b1b", panelAlpha: "96", title: "#f2f2f2", text: "#e4e4e4", muted: "#8c8c8c", accent: "#ffffff", ok: "#c9c9c9", bad: "#d33a2c", btn: "#2c2c2c", btnHover: "#474747", btnText: "#e4e4e4", btnTextHover: "#ffffff", btnOff: "#191919", btnOffText: "#5a5a5a", display: "#000000" },
    { rune: { runeLine: "#6a6a6a", runeEdge: "#000000" }, memory: { memOpen: "#4a4a4a", memDone: "#2e2e2e" }, present: { sel: "#5a5a5a" }, cook: { sel: "#5a5a5a" }, roll: { die: "#262626", dieMid: "#444444" }, board: { boardBg: "#3a3a3a", card: "#efefef", thread: "#d33a2c" } }],
  ["forest", "Лес", { back: "#0e1a12", panel: "#1c2b20", panelAlpha: "95", title: "#e3f2c9", text: "#eef6e4", muted: "#8fa88c", accent: "#d8c25a", ok: "#8fe07a", bad: "#e8785a", btn: "#2f4a35", btnHover: "#46694c", btnText: "#eef6e4", btnTextHover: "#f2e08a", btnOff: "#1a271d", btnOffText: "#5f7560", display: "#0a120c" },
    { rune: { runeLine: "#5f8f63", runeEdge: "#0e1a12" }, memory: { memOpen: "#46694c", memDone: "#6a5a20" }, present: { sel: "#5c7a2e" }, cook: { sel: "#5c7a2e" }, roll: { die: "#2f4a35", dieMid: "#46694c" }, board: { boardBg: "#4a3a22", card: "#eef0d4", thread: "#c2542e" } }],
  ["light", "Светлая", { back: "#1b2233", panel: "#ffffff", panelAlpha: "97", dim: "55", title: "#ffffff", text: "#23283a", sceneText: "#ffffff", muted: "#7b849c", accent: "#3d6df0", ok: "#1f9d5b", bad: "#d9413a", btn: "#e3e8f4", btnHover: "#cdd7f0", btnText: "#23283a", btnTextHover: "#2450c8", btnOff: "#eef1f7", btnOffText: "#a9b0c2", display: "#d3daea" },
    { find: { plate: "#ffffff" }, search: { plate: "#ffffff" }, touch: { plate: "#ffffff" }, timing: { needle: "#23283a" }, memory: { memOpen: "#f5f7fc", memDone: "#cfeedd" }, present: { sel: "#b9d2ff" }, cook: { sel: "#b9d2ff", zone: "#7fd0a3" }, rune: { runeLine: "#8fa3d8", runeEdge: "#ffffff" }, roll: { die: "#3d6df0", dieMid: "#6a90ff" }, board: { boardBg: "#8a6f4a", card: "#ffffff", thread: "#d9413a" } }],
];
for (const t of MG_THEMES) if (t[3] && t[3].find) t[3].stalk = { ...t[3].find };
const MG_KINDS = [["code", "Кодовый замок"], ["present", "Предъявить улику"], ["board", "Доска улик"], ["puzzle", "Пазл"], ["torn", "Порванный пазл"], ["pipes", "Трубы и провода"], ["timing", "Шкала-тайминг"], ["qte", "Быстрые нажатия"], ["memory", "Мемори"], ["cipher", "Шифр"], ["lock", "Взлом"], ["radio", "Поиск волны"], ["mash", "Кликер"], ["rune", "Рисование знака"], ["cook", "Рецепт"], ["roll", "Проверка навыка"], ["gift", "Подарок"]];
// все игры с собственным видом (у поиска и обыска фон — картинка сцены)
const MG_LOOK_KINDS = [["code", "Кодовый замок"], ["find", "Поиск предметов"], ["search", "Обыск"], ["present", "Предъявить улику"], ["board", "Доска улик"], ["puzzle", "Пазл"], ["torn", "Порванный пазл"], ["pipes", "Трубы и провода"], ["timing", "Шкала-тайминг"], ["qte", "Быстрые нажатия"], ["memory", "Мемори"], ["cipher", "Шифр"], ["lock", "Взлом"], ["radio", "Поиск волны"], ["mash", "Кликер"], ["touch", "Касания"], ["stalk", "Слежка"], ["rune", "Рисование знака"], ["cook", "Рецепт"], ["roll", "Проверка навыка"], ["gift", "Подарок"]];
// вид конкретной игры: общий вид + её собственные настройки, если включено «Свой вид»
function mgLook(MG, kind) {
  const K = MG.kinds || {}, own = kind === "stalk" && (K.find || {}).plate ? { plate: K.find.plate, ...K.stalk } : K[kind]; // тема могла быть выбрана до появления «Слежки»
  if (!own) return MG;
  const r = Object.assign({}, MG), det = MG_PART_KEYS(kind);
  for (const [k, v] of Object.entries(own)) if (k !== "own" && v !== "" && v != null && (own.own || k === "art" || det.includes(k))) r[k] = v;
  if (own.own) r.images = Object.assign({}, MG.images || {}, own.backImage ? { [kind]: own.backImage } : {});
  return r;
}
// строка → игра, которой она принадлежит (классы и функции движка идут между экранами)
const MG_PREFIX = [["lock", /^(VNELock|VNEPins|VNE_LK|vne_(lk|pn|tr|hack)_)/], ["radio", /^(VNERadio|VNESignal|VNE_RD|vne_(rd|sg)_)/], ["mash", /^(VNEMash|VNE_MS|vne_ms_)/], ["touch", /^vne_tc_/], ["stalk", /^(VNEStalk|VNE_SL|vne_sl_)/], ["rune", /^(VNERune|vne_rn_)/], ["cook", /^(VNECook|VNE_CK|vne_ck_)/],
  ["", /^(VNE_ROLLS|VNE_GIFTS|VNE_GIFT_NO|VNE_ITEMS)/], ["roll", /^(VNERoll|vne_rl_)/], ["gift", /^(VNE_GIFT|vne_gift)/], ["timing", /^vne_tm_/], ["qte", /^(VNE_QTE|vne_qte)/], ["memory", /^(VNE_MEM|vne_mem)/], ["cipher", /^(VNE_ABC|vne_cf)/],
  ["puzzle", /^vne_pz/], ["torn", /^vne_tp/], ["pipes", /^(VNE_PP|vne_pp)/], ["board", /^vne_bd/], ["search", /^vne_search/], ["base", /./]];
// надписи внутри игр: русские строки из экранов и движка, их можно переписать
const MG_STR = /"((?:[^"\\]|\\.)*[А-Яа-яЁё](?:[^"\\]|\\.)*)"/g;
const mgHoles = s => (s.replace(/%%/g, "").match(/%[-+0-9.]*[a-z]/g) || []).join();
function mgPhrase(MG, kind, s) {
  const T = MG.texts || {}, x = String(((T[kind] || {})[s] || (T.all || {})[s]) ?? "").trim();
  if (!x) return s;
  let y = (/^\s*/.exec(s)[0] + x + /\s*$/.exec(s)[0]).replace(/\\/g, "").replace(/"/g, "”").replace(/\r?\n/g, " ").replace(/\[/g, "[[");
  if (mgHoles(s)) { y = y.replace(/%%/g, "%").replace(/%(?![-+0-9.]*[ds])/g, "%%"); if (mgHoles(y) !== mgHoles(s)) return null; }
  return y;
}
let mgPhrasesCache = null;
function mgPhrases() {
  if (mgPhrasesCache) return mgPhrasesCache;
  const bg = "bg a", objs = [{ name: "a", x: 1, y: 1, w: 9, h: 9, say: "x" }], mk = o => ({ type: "game", cancel: true, bg, image: bg, objs, code: "12", right: ["i"], cards: [{ id: "a", text: "a" }, { id: "b", text: "b" }], links: [["a", "b"]], text: "привет", ...o });
  const lines = [...["code", "find", "search", "present", "board", "puzzle", "pipes", "timing", "qte", "memory", "cipher", "mash", "rune", "touch"].map(kind => mk({ kind, skip: true })), ...["follow", "sneak"].map(type2 => mk({ kind: "stalk", type2 })), ...["wheel", "pins", "term"].map(type2 => mk({ kind: "lock", type2, words: "слово\nслива\nсапог" })), ...["radio", "signal"].map(type2 => mk({ kind: "radio", type2 })),
    mk({ kind: "torn", mode: "torn" }), mk({ kind: "cook", ings: [{ id: "q", name: "м" }], steps: [{ act: "add", ing: "q" }, { act: "chop", ing: "q" }, { act: "grind", ing: "q" }, { act: "pour", ing: "q" }, { act: "stir" }, { act: "heat" }] }), { type: "roll", id: "r", name: "x" }, { type: "gift", char: "c", to: {} }];
  const by = {};
  generate({ scenes: [{ id: "s", label: "s", lines }], characters: [{ id: "c", name: "C", var: "c" }], items: [{ id: "i", name: "I", var: "it", start: 1 }], modules: { items: true }, startScene: "s", _phrases: by });
  // повторяющиеся в разных играх — в «общие»
  const cnt = {}; for (const set of Object.values(by)) for (const s of set) cnt[s] = (cnt[s] || 0) + 1;
  const r = { all: Object.keys(cnt).filter(s => cnt[s] > 1 || by.base?.has(s)) };
  for (const [k, set] of Object.entries(by)) if (k && k !== "base") r[k] = [...set].filter(s => !r.all.includes(s));
  return mgPhrasesCache = r;
}
// области мини-игр произвольной формы: контур — точки в процентах рамки, в игру идут доли
const zonePoly = o => Array.isArray(o.poly) && o.poly.length >= 3 ? `[${o.poly.map(p => `(${p.map(v => (Math.max(0, Math.min(100, num(v))) / 100).toFixed(4)).join(", ")})`).join(", ")}]` : "";
// игры с необязательным условием входа («условие взлома»)
// пропуск мини-игры. errs — проиграть по ошибкам нельзя, поэтому неудача — каждая ошибка; time — проиграть нельзя вообще,
// кнопка появляется по времени; again — после проигрыша есть смысл предлагать «Ещё раз» (у касаний и обыска эффекты уже сработали)
function gameSkip(ln) {
  const no = v => !(Math.floor(num(v)) > 0), k = ln.kind || "code", dflt = (v, d) => String(v ?? "").trim() === "" ? d : v;
  const errs = { code: () => no(ln.tries), present: () => no(ln.tries), board: () => no(ln.mistakes), timing: () => no(dflt(ln.tries, 3)), memory: () => no(ln.mistakes),
    lock: () => ln.type2 === "term" ? no(dflt(ln.tries, 4)) : no(dflt(ln.picks, 3)) && !ln.pickItem, rune: () => no(dflt(ln.tries, 3)),
    cook: () => String(ln.mistakes ?? "").trim() === "", touch: () => String(ln.mistakes ?? "").trim() === "" }[k];
  const e = !!(errs && errs());
  const time = !errs && (k === "cipher" || k === "search" || (["puzzle", "pipes", "find", "radio"].includes(k) && no(ln.limit)) || (k === "mash" && no(dflt(ln.limit, 10)) && no(ln.start)));
  return { errs: e, time, again: !time && k !== "touch" && !(e && no(ln.limit)), def: e && k === "memory" ? 15 : e && k === "board" ? 5 : 3, sec: 60 };
}
const gameGated = k => ["lock", "radio", "rune", "cook"].includes(k);
// рисование знака: готовые контуры, точки 0…100 в квадрате
const RUNES = (() => {
  const arc = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n).map(v => Math.round(v * 10) / 10)), T = Math.PI * 2;
  const poly = (n, step, r, a0) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + T * step * i / n; return [Math.round((50 + r * Math.cos(a)) * 10) / 10, Math.round((52 + r * Math.sin(a)) * 10) / 10]; });
  return [
    ["loop", "Петля", arc(72, t => [8 + 84 * t + 27 * Math.sin(T * t), 86 - 74 * Math.sin(Math.PI * t) ** 2])],
    ["omega", "Омега", arc(60, t => { const a = Math.PI * 0.75 + t * T * 0.98; return t < 0.12 ? [6 + t / 0.12 * 24, 78 - t / 0.12 * 8] : t > 0.88 ? [70 + (t - 0.88) / 0.12 * 24, 70 + (t - 0.88) / 0.12 * 8] : (u => [50 - 20 * Math.cos(Math.PI * u) - 34 * Math.sin(T * u), 70 - 56 * Math.sin(Math.PI * u)])((t - 0.12) / 0.76); })],
    ["spiral", "Спираль", arc(80, t => { const a = t * T * 2.25 - Math.PI / 2, r = 5 + 40 * t; return [50 + r * Math.cos(a), 50 + r * Math.sin(a)]; })],
    ["bolt", "Молния", [[62, 4], [26, 50], [56, 50], [36, 96]]],
    ["wave", "Волна", arc(60, t => [5 + 90 * t, 50 - 30 * Math.sin(t * T * 1.5)])],
    ["star", "Звезда", poly(5, 2, 46, -Math.PI / 2)],
    ["triangle", "Треугольник", poly(3, 1, 46, -Math.PI / 2)],
    ["circle", "Круг", poly(48, 1, 42, -Math.PI / 2)],
    ["infinity", "Бесконечность", arc(72, t => { const a = t * T + Math.PI / 2, k = 1 + Math.sin(a) ** 2; return [50 + 44 * Math.cos(a) / k, 50 + 62 * Math.sin(a) * Math.cos(a) / k]; })],
    ["heart", "Сердце", arc(60, t => { const a = t * T; return [50 + 2.7 * 16 * Math.sin(a) ** 3, 46 - 2.7 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))]; })],
    ["hourglass", "Часы", [[14, 8], [86, 8], [14, 92], [86, 92], [14, 8]]],
    ["crown", "Корона", [[8, 84], [8, 22], [30, 54], [50, 14], [70, 54], [92, 22], [92, 84], [8, 84]]],
  ];
})();
const runePts = l => l.shape === "own" ? (l.pts || []).filter(p => Array.isArray(p) && p.length === 2) : (RUNES.find(r => r[0] === l.shape) || RUNES[0])[2];
// рецепт: действия; ing — действию нужен продукт; число — сколько и по умолчанию
const COOK_ACTS = [["add", "Положить", true], ["chop", "Нарезать", true, "Кусочков", 5], ["grind", "Растолочь", true, "Ударов", 8], ["pour", "Налить", true], ["stir", "Помешать", false, "Кругов", 3], ["heat", "Нагреть", false, "Секунд", 4]];
const cookIngs = (l, items) => (l.ings || []).map(q => { const it = q.item && (items || []).find(x => x.id === q.item); return { id: q.id, name: String(q.name || (it && it.name) || "").trim() || "продукт", img: q.img || (it && it.icon) || "", it }; });
function cookText(s, ings) {
  if (String(s.text || "").trim()) return String(s.text).trim();
  const a = COOK_ACTS.find(x => x[0] === s.act) || COOK_ACTS[0], q = ings.find(x => x.id === s.ing), n = Math.max(1, Math.floor(num(s.n, a[4])));
  if (a[0] === "stir") return `Помешать${{ cw: " по часовой", ccw: " против часовой" }[s.dir] || ""} ×${n}`;
  if (a[0] === "heat") return `Нагреть: ${n} с`;
  return `${a[1]}: ${q ? q.name : "?"}`;
}
// проверка навыка: кубики и как стат превращается в прибавку
const ROLL_DICE = [["d20", "d20 (как в D&D)"], ["2d6", "2d6"], ["pct", "проценты"]];
const ROLL_HOW = [["raw", "как есть"], ["dnd", "(стат − 10) / 2, как в D&D"], ["ten", "стат / 10"]];
const GIFT_DEGS = [["love", "обожает", 10, "Это же моё любимое! Спасибо!"], ["like", "нравится", 5, "Как мило, спасибо."], ["ok", "всё равно", 1, "О… спасибо."], ["bad", "не нравится", -5, "Э-э… и что мне с этим делать?"], ["no", "не возьмёт", 0, "Извини, я не могу это взять."]];
// взлом компьютера: слова-пароли по языкам, если автор не задал свои
const HACK_WORDS = {
  ru: "код вход сеть файл диск шифр порт база цель луна зима снег огонь замок ключи волна город башня ветер искра берег тропа камень сигнал сектор сервер доступ пароль охрана работа память победа корень проект система станция граница паутина карамель комната телефон свобода история формула секунда кабинет архив отчет агент схема токен метро экран проверка терминал лабиринт источник горизонт механизм документ оператор контроль материал компания движение хранение программа",
  uk: "код вхід мережа файл диск шифр порт база ціль зима сніг луна вогонь замок ключі хвиля місто вежа вітер іскра берег камінь сигнал сектор сервер доступ пароль охорона робота пам’ять корінь проєкт система станція кордон кімната телефон свобода історія формула секунда кабінет архів агент схема токен метро екран перевірка термінал лабіринт джерело горизонт механізм документ оператор контроль матеріал компанія програма правда туман книга лист ранок вечір острів колодязь будинок дорога стежка",
  en: "code door file disk port base moon snow gate lock wave wind fire book star node login admin vault tower river stone guard token agent light night storm frost cloud access secret server signal sector system remote silver garden bridge planet shadow winter network machine freedom station archive history formula cabinet captain kitchen morning weather password terminal security horizon document operator material magnetic midnight building mountain software keyboard",
};
const HACK_LANGS = [["ru", "русский"], ["uk", "українська"], ["en", "English"]];
// слова для терминала: свои (одной длины с паролем) + добор из готовых
function hackWords(l) {
  const clean = x => String(x || "").toUpperCase().replace(/[^\p{L}\p{N}]/gu, "");
  const own = [...new Set(String(l.words || "").split(/[\s,;]+/).map(clean).filter(Boolean))];
  const pw = clean(l.pw);
  const lang = pw || own.length ? (/[ІЇЄҐ]/.test(pw + own.join("")) ? "uk" : /[А-ЯЁ]/.test(pw + own.join("")) ? "ru" : "en") : HACK_WORDS[l.lang] ? l.lang : "ru";
  const count = Math.max(3, Math.min(16, Math.floor(num(l.wcount, 10))));
  // без своего пароля длину задаёт автор; если есть свои слова — берём самую частую длину среди них
  const freq = {}; own.forEach(w => { freq[w.length] = (freq[w.length] || 0) + 1; });
  const len = pw ? pw.length : own.length ? Number(Object.entries(freq).sort((a, b) => b[1] - a[1])[0][0]) : Math.max(4, Math.min(8, Math.floor(num(l.wlen, 6))));
  const mine = own.filter(w => w.length === len && w !== pw);
  const dict = [...new Set(HACK_WORDS[lang].split(" ").map(clean))].filter(w => w.length === len && w !== pw && !mine.includes(w));
  return { pw, len, count, lang, mine, dict, skipped: own.filter(w => w.length !== len), total: Math.min(count, mine.length + dict.length + (pw ? 1 : 0)) };
}
// трудность взлома и поиска волны: числа, которые подставляет готовый набор
// цель в «Слежке»: человек в шляпе спиной и лицом (300×760)
const STALK_ART = {
  back: '<defs><linearGradient id="a" gradientUnits="userSpaceOnUse" x1="50" y1="0" x2="250" y2="0"><stop offset="0" stop-color="#1c202b"/><stop offset="0.5" stop-color="#3a4152"/><stop offset="1" stop-color="#1c202b"/></linearGradient></defs><path d="M 96 748 L 112 470 L 188 470 L 204 748 Z" fill="#12141b"/><path d="M 78 196 Q 150 150 222 196 L 246 520 Q 150 556 54 520 Z" fill="url(#a)"/><path d="M 80 200 Q 40 330 58 450 L 84 450 L 96 260 Z M 220 200 Q 260 330 242 450 L 216 450 L 204 260 Z" fill="#1a1d27"/><path d="M 150 200 L 150 536" stroke="#1a1d27" stroke-width="4"/><path d="M 108 190 Q 150 168 192 190 L 196 152 Q 150 136 104 152 Z" fill="#1a1d27"/><circle cx="150" cy="106" r="48" fill="#241f22"/><path d="M 70 92 Q 150 118 230 92 Q 214 74 196 72 Q 192 24 150 22 Q 108 24 104 72 Q 86 74 70 92 Z" fill="#171a22"/>',
  face: '<defs><linearGradient id="a" gradientUnits="userSpaceOnUse" x1="50" y1="0" x2="250" y2="0"><stop offset="0" stop-color="#1c202b"/><stop offset="0.5" stop-color="#3a4152"/><stop offset="1" stop-color="#1c202b"/></linearGradient></defs><path d="M 96 748 L 112 470 L 188 470 L 204 748 Z" fill="#12141b"/><path d="M 78 196 Q 150 150 222 196 L 246 520 Q 150 556 54 520 Z" fill="url(#a)"/><path d="M 80 200 Q 40 330 58 450 L 84 450 L 96 260 Z M 220 200 Q 260 330 242 450 L 216 450 L 204 260 Z" fill="#1a1d27"/><path d="M 122 176 L 150 330 L 178 176 Z" fill="#c9cdd8"/><path d="M 150 190 L 140 208 L 150 316 L 160 208 Z" fill="#7a2b2b"/><path d="M 108 190 L 150 330 L 118 300 Z M 192 190 L 150 330 L 182 300 Z" fill="#141722"/><circle cx="150" cy="112" r="46" fill="#d8b094"/><path d="M 126 112 L 142 116 M 174 112 L 158 116" stroke="#1a1416" stroke-width="7" stroke-linecap="round"/><path d="M 136 138 L 164 138" stroke="#7d4b3d" stroke-width="5" stroke-linecap="round"/><path d="M 70 92 Q 150 118 230 92 Q 214 74 196 72 Q 192 24 150 22 Q 108 24 104 72 Q 86 74 70 92 Z" fill="#171a22"/>',
};
const HACK_KINDS = [["round", "Круговой"], ["pins", "Штифты"], ["term", "Компьютер"]];
const RADIO_KINDS = [["dial", "Радио"], ["signal", "Сигнал"]];
// окно подтверждения: тексты Ren'Py (gui.*) по-русски и свой вид
// бой: вид и подписи, герой по умолчанию
const BATTLE_LOOK_DEFAULTS = { back: "#101218", backImage: "", dim: 30, hp: "#e05a5a", heroHp: "#5ccf6a", mp: "#4f9be0", barBg: "#000000",
  zone: "#3fbf6a", crit: "#ffd27a", mark: "#ffffff", btnSize: 30, enemySize: 42,
  labels: { attack: "Атака", skills: "Способности", items: "Предметы", guard: "Защита", flee: "Сбежать", back: "Назад",
    win: "Победа!", lose: "Поражение", fled: "Вы сбежали", next: "Дальше", hp: "Здоровье", mp: "Энергия",
    startLog: "Бой начался!", miss: "Промах", missLog: "промах", crit: "крит", down: "повержен", guardLog: "в защите",
    guarded: "В защите", noMp: "Не хватает энергии", allLog: "удар по всем", shieldLog: "урон вдвое меньше",
    stunned: "оглушён", stunSkip: "оглушён и пропускает ход", fleeFail: "Сбежать не удалось!", block: "Блок!", blockLog: "увернулся",
    aimHint: "Жмите, когда метка в зелёной зоне", strike: "Удар! (пробел)", dodgeHint: "Защищайтесь:", ready: "Приготовьтесь…",
    enemyTurn: "Ход противника…", learned: "Новая способность: " } };
const BATTLE_HERO_DEFAULTS = { name: "", image: "", hp: { stat: "", val: 100 }, mp: { stat: "", val: 30 }, atk: { stat: "", val: 12 }, def: { stat: "", val: 3 } };
const BATTLE_SKILL_KINDS = [["dmg", "Удар по цели"], ["all", "Удар по всем"], ["drain", "Вампиризм (урон + лечение)"], ["stun", "Оглушение (цель пропускает ход)"], ["heal", "Лечение"], ["shield", "Щит (урон вдвое меньше 2 хода)"]];
const BATTLE_ITEM_KINDS = [["heal", "лечит"], ["mp", "восстанавливает энергию"], ["dmg", "урон по цели"], ["all", "урон по всем"]];

const CONFIRM_TEXTS = [
  ["OVERWRITE_SAVE", "Перезаписать сохранение?"], ["DELETE_SAVE", "Удалить это сохранение?"],
  ["LOADING", "Несохранённый прогресс пропадёт.\nЗагрузить сохранение?"], ["QUIT", "Выйти из игры?"],
  ["MAIN_MENU", "Вернуться в главное меню?\nНесохранённый прогресс пропадёт."], ["ARE_YOU_SURE", "Вы уверены?"],
  ["CONTINUE", "Продолжить с того места, где вы остановились?"], ["END_REPLAY", "Завершить повтор сцены?"],
  ["SLOW_SKIP", "Начать пропуск?"], ["FAST_SKIP_SEEN", "Пропустить до следующего выбора?"],
  ["FAST_SKIP_UNSEEN", "Пропустить непрочитанный текст до следующего выбора?"],
  ["UNKNOWN_TOKEN", "Это сохранение сделано на другом устройстве. Специально испорченные сохранения могут навредить компьютеру. Вы доверяете автору сохранения и всем, кто мог изменить файл?"],
  ["TRUST_TOKEN", "Доверять устройству, на котором сделано сохранение? Отвечайте «Да», только если вы его единственный пользователь."]];
const CONFIRM_DEFAULTS = { ru: true, enabled: false, yes: "Да", no: "Нет", texts: {} };
// всплывающие уведомления («Получено: …»)
const NOTIFY_DEFAULTS = { enabled: false, pos: "tl", bg: "", alpha: 90, image: "", border: 16, text: "", size: 26, time: 3, offX: 30, offY: 30 };
// экран «История»
const HISTORY_DEFAULTS = { enabled: false, title: "История", empty: "История пока пуста.", nameSize: 26, size: 24, bg: "" };
// нижнее меню (quick menu)
const QM_ITEMS = [["back", "Назад", "Rollback()"], ["history", "История", 'ShowMenu("history")'], ["skip", "Пропуск", "Skip() alternate Skip(fast=True, confirm=True)"],
  ["auto", "Авто", 'Preference("auto-forward", "toggle")'], ["save", "Сохранить", 'ShowMenu("save")'], ["qsave", "Б.Сохр", "QuickSave()"],
  ["qload", "Б.Загр", "QuickLoad()"], ["prefs", "Опции", 'ShowMenu("preferences")'], ["hide", "Скрыть", "HideInterface()"], ["menu", "Меню", "ShowMenu()"]];
const QM_DEFAULTS = { enabled: false, pos: "bottom", size: "", color: "#888888", hover: "#ffffff", bg: "#000000", alpha: 0, spacing: 24, hidden: { hide: true, menu: true }, labels: {} };
// экраны «Сохранить» и «Загрузить»
const SAVES_DEFAULTS = { enabled: false, bg: "", saveTitle: "Сохранить", loadTitle: "Загрузить", back: "Назад", cols: 3, rows: 2, pages: 9,
  auto: true, quick: true, autoText: "Авто", quickText: "Быстрые", empty: "Пустой слот", showName: true, del: true };
const winConf = project => {
  const w = uiConf(project, "win", WIN_DEFAULTS);
  return { ...w, titles: { ...(w.titles || {}) }, images: { ...(w.images || {}) } };
};
// ---- панели на экране игры (несколько HUD-окон) ----
const PANEL_DEFAULTS = { name: "Панель", show: true, pos: "tr", offX: 12, offY: 12, layout: "v", look: "color", bg: "#000000", alpha: 63,
  image: "", padX: 16, padY: 10, spacing: 6, cond: "", items: [] };
const PANEL_ITEM_DEFAULTS = {
  date: { size: 22, color: "#ffffff" },
  stat: { stat: "", view: "bar", max: false, icon: "", name: true, nameW: 120, barW: 140, barH: 12, size: 18 },
  text: { text: "", size: 18, color: "#ffffff" },
  image: { image: "", w: 120, h: 120 },
  button: { text: "Кнопка", icon: "", iconSize: 48, action: "bag", panel: "", code: "", size: 20, color: "#ffffff", hoverColor: "#ffffff",
    box: false, bg: "#000000", alpha: 63, hover: "light", hoverBg: "#2a4f6a" },
  space: { size: 10 },
};
const PANEL_POS = { tl: [0, 0], tc: [0.5, 0], tr: [1, 0], ml: [0, 0.5], mr: [1, 0.5], bl: [0, 1], bc: [0.5, 1], br: [1, 1] };
const BUTTON_ACTIONS = { bag: "Открыть сумку", journal: "Открыть задания", notebook: "Открыть блокнот", relations: "Открыть отношения", phone: "Открыть телефон", flow: "Схема прохождения", map: "Открыть карту", panel: "Показать/скрыть панель", save: "Сохранить", load: "Загрузить",
  prefs: "Настройки", history: "История реплик", menu: "Меню игры", skip: "Пропуск", auto: "Авточтение",
  var: "Изменить переменную или стат", scene: "Перейти в сцену", time: "Сдвинуть время",
  sound: "Проиграть звук", notify: "Показать уведомление", window: "Окно с информацией", code: "Своё действие (код)" };
// старые проекты: одна плашка HUD + кнопки «Сумка»/«Задания» → две панели
function legacyPanels(project) {
  const hc = hudConf(project), cal = Object.assign({}, DEFAULT_CALENDAR, project.calendar || {});
  const items = [];
  for (const key of hudItems(project)) {
    if (key === "date") items.push({ type: "date", size: num(hc.dateSize, 22), color: hc.dateColor || "#ffffff" });
    else if (key.startsWith("t:")) { const t = (hc.texts || []).find(x => "t:" + x.id === key); if (t) items.push({ type: "text", text: t.text, color: t.color || "#ffffff", size: num(hc.size, 18) }); }
    else {
      const st = (project.stats || []).find(x => "s:" + x.id === key);
      if (st) items.push({ type: "stat", stat: st.id, view: st.hud === "bar" ? "bar" : "number", max: !!st.hudMax, icon: st.icon || "", name: hc.showNames !== false,
        nameW: num(hc.nameW, 120), barW: num(hc.barW, 140), barH: num(hc.barH, 12), size: num(hc.size, 18) });
    }
  }
  const cOff = (pos, i, v) => (PANEL_POS[pos] || [1, 0])[i] === 0.5 ? 0 : v;
  const out = [{ id: "main", name: "Дата и статы", show: true, pos: hc.pos, offX: cOff(hc.pos, 0, num(hc.pad, 12)), offY: cOff(hc.pos, 1, num(hc.pad, 12)), layout: hc.layout === "h" ? "h" : "v",
    look: num(hc.alpha, 63) > 0 ? "color" : "none", bg: hc.bg || "#000000", alpha: num(hc.alpha, 63), padX: 16, padY: 10, spacing: hc.layout === "h" ? 28 : 4, items }];
  const bc = btnConf(project), btns = [];
  const btn = (action, text, icon) => ({ type: "button", action, text, icon: bc.look === "text" ? "" : icon || "", iconSize: num(bc.iconSize, 40),
    size: num(bc.size, 20), color: bc.color, hoverColor: bc.hoverColor, box: num(bc.alpha, 63) > 0, bg: bc.bg, alpha: num(bc.alpha, 63),
    hover: "light", hoverBg: bc.hover, hideText: bc.look === "icon" && !!icon });
  if (project.ui?.bagButton !== false) btns.push(btn("bag", bc.bagText || "Сумка", bc.bagIcon));
  if (project.ui?.journalButton !== false) btns.push(btn("journal", bc.journalText || "Задания", bc.journalIcon));
  const [, ay] = BTN_POS[bc.pos] || [0, 1];
  out.push({ id: "buttons", name: "Кнопки", show: true, pos: bc.pos, offX: cOff(bc.pos, 0, num(bc.offX, 12)), offY: cOff(bc.pos, 1, bc.offY === "" || bc.offY == null ? (ay === 1 ? 48 : 12) : num(bc.offY, 12)),
    layout: bc.layout === "v" ? "v" : "h", look: "none", bg: "#000000", alpha: 0, padX: 0, padY: 0, spacing: num(bc.spacing, 10), items: btns });
  return out;
}
function panelsOf(project) {
  const list = project.ui && Array.isArray(project.ui.panels) ? project.ui.panels : legacyPanels(project);
  return list.map(p => ({ ...PANEL_DEFAULTS, ...p, items: (p.items || []).map(it => ({ ...(PANEL_ITEM_DEFAULTS[it.type] || {}), ...it })) }));
}
function hudConf(project) { return Object.assign({}, HUD_DEFAULTS, (project.ui && project.ui.hud) || {}); }
function hudItems(project) {
  const cal = Object.assign({}, DEFAULT_CALENDAR, project.calendar || {});
  const hud = hudConf(project);
  const incl = [];
  if (cal.enabled && cal.showDate) incl.push("date");
  for (const s of project.stats || []) if (s.hud && s.hud !== "none") incl.push("s:" + s.id);
  for (const t of hud.texts || []) if (t.text) incl.push("t:" + t.id);
  const order = (hud.order || []).filter(k => incl.includes(k));
  for (const k of incl) if (!order.includes(k)) order.push(k);
  return order;
}

// фон-заливка: "#rrggbb", "black", "white" → цвет, иначе null (обычная картинка)
// --- фильтры сцены: одна и та же матрица цвета работает в игре (matrixcolor) и в превью (feColorMatrix) ---
// строки r, g, b; столбцы r, g, b, сдвиг
const FILTERS = [["sepia", "📜 Воспоминание"], ["bw", "◐ Чёрно-белый"], ["dream", "☁ Сон"], ["blur", "🌫 Размытие"], ["alarm", "🚨 Тревога"], ["cold", "❄ Холод"], ["night", "🌙 Ночь"], ["nega", "◩ Негатив"], ["color", "🎨 Свой цвет"], ["none", "✕ Убрать"]];
function sceneFilter(l) {
  const kind = l.kind || "sepia";
  if (kind === "none" || !FILTERS.some(f => f[0] === kind)) return null;
  const mul = (a, b) => a.map(r => [0, 1, 2, 3].map(j => r[0] * b[0][j] + r[1] * b[1][j] + r[2] * b[2][j] + (j === 3 ? r[3] : 0)));
  const sat = s => { const L = [0.2126, 0.7152, 0.0722]; return [0, 1, 2].map(i => [...L.map((v, j) => v * (1 - s) + (i === j ? s : 0)), 0]); };
  const tint = (r, g, b, o = 0) => [[r, 0, 0, o], [0, g, 0, o], [0, 0, b, o]];
  const hex = /^#([0-9a-f]{6})$/i.exec(l.color || "#ff9ecb") || [0, "ff9ecb"], n = parseInt(hex[1], 16);
  const M = { sepia: () => mul(tint(1.08, 0.94, 0.72), sat(0.12)), bw: () => mul(tint(1.08, 1.08, 1.08, -0.04), sat(0)), dream: () => mul(tint(0.97, 0.95, 1, 0.09), sat(0.8)),
    alarm: () => mul(tint(1.1, 0.6, 0.56), sat(0.6)), cold: () => mul(tint(0.76, 0.93, 1.12), sat(0.7)), night: () => mul(tint(0.42, 0.5, 0.78), sat(0.65)),
    nega: () => tint(-1, -1, -1, 1), color: () => tint(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255), blur: () => null }[kind]();
  const k = Math.max(5, Math.min(100, num(l.power, 100))) / 100;
  const m = M && M.map((r, i) => r.map((v, j) => { const e = i === j ? 1 : 0; return Math.round((e + (v - e) * k) * 10000) / 10000; }));
  // размытие — в точках экрана 1280×720
  const blur = kind === "blur" ? Math.round(12 * k * 10) / 10 : kind === "dream" ? Math.round(2.5 * k * 10) / 10 : 0;
  return { m, blur };
}
// куда смотрит камера: приближение и точка в центре кадра (доли экрана)
function camOf(l) {
  const n = (v, d, a, b) => { const x = v === "" || v == null ? NaN : Number(v); return isFinite(x) ? Math.max(a, Math.min(b, x)) : d; };
  const z = n(l.zoom, 1.5, 1, 5), half = 0.5 / z;
  return { z, x: Math.max(half, Math.min(1 - half, n(l.x, 0.5, 0, 1))), y: Math.max(half, Math.min(1 - half, n(l.y, 0.5, 0, 1))), dur: n(l.dur, 1.5, 0, 120) };
}
const VIDEO_BAD = /\.(mp4|m4v|mov)$/i; // H.264 и AAC Ren'Py не проигрывает

function bgColor(v) {
  const t = String(v || "").trim().toLowerCase();
  if (t === "black") return "#000000";
  if (t === "white") return "#ffffff";
  return /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(t) ? t : null;
}

// --- отношения: стат, привязанный к персонажу (owner) ---
const relLevels = s => (s.levels || []).filter(x => String(x.name || "").trim()).map(x => ({ from: num(x.from), name: String(x.name).trim() })).sort((a, b) => a.from - b.from);
const relShort = (s, c) => {
  const n = String(s.name || s.var || ""), cn = String(c?.name || "");
  const t = cn ? n.split(cn).join("").replace(/^[\s:—–-]+|[\s:—–-]+$/g, "") : n;
  return t || "Отношения";
};
// --- команда «Условие»: пункты {what, op, val} → выражение Python ---
const IF_OPS = [">", ">=", "<", "<=", "==", "!="];
function ifCond(ln, project) {
  const parts = [], problems = [];
  const stats = project.stats || [];
  for (const c of ln.conds || []) {
    const op = IF_OPS.includes(c.op) ? c.op : ">=";
    const w = String(c.what || "");
    const v = c.val;
    if (w === "code") { if (String(v || "").trim()) parts.push(`(${fixCond(v)})`); else problems.push("пустое условие-код"); continue; }
    if (w === "chance") { parts.push(`renpy.random.randint(1, 100) <= ${num(v, 50)}`); continue; }
    if (w.startsWith("q:")) {
      const q = (project.quests || []).find(x => x.id === w.slice(2));
      if (!q) { problems.push("задание удалено"); continue; }
      parts.push(`vne_qstate(${py(questKey(q))}) ${op === "!=" ? "!=" : "=="} ${py(QUEST_STATES[v] ? v : "active")}`);
      continue;
    }
    if (w.startsWith("n:")) {
      const x = (project.notes || []).find(y => y.id === w.slice(2));
      if (!x) { problems.push("запись блокнота удалена"); continue; }
      const yes = (v !== "no") !== (op === "!=");
      parts.push(`${py(noteKey(x))} ${yes ? "in" : "not in"} vne_notes`);
      continue;
    }
    if (w.startsWith("r:")) {
      const st = stats.find(x => x.id === w.slice(2));
      if (!st || !relLevels(st).length) { problems.push("уровень отношений удалён"); continue; }
      parts.push(`vne_rel_lvl(${py(ident(st.var || st.id, "stat"))}) ${op} ${Math.max(0, Math.floor(num(v)))}`);
      continue;
    }
    if (w.startsWith("i:")) {
      const it = (project.items || []).find(x => x.id === w.slice(2));
      if (!it) { problems.push("предмет удалён"); continue; }
      parts.push(`vne_count(${py(itemKey(it))}) ${op} ${num(v, 1)}`);
      continue;
    }
    let left = null;
    if (w.startsWith("s:")) {
      const st = stats.find(x => x.id === w.slice(2));
      if (st) left = ident(st.var || st.id, "stat"); else problems.push("стат удалён");
    } else if (w.startsWith("v:")) left = ident(w.slice(2));
    else if (w === "day") left = "vne_day";
    else if (w === "period") left = "vne_period";
    else if (w === "weekday") left = "vne_weekday()";
    else problems.push("не выбрано, что сравнивать");
    if (!left) continue;
    let right;
    const t = String(v ?? "").trim();
    if (t === "") { problems.push("не указано значение"); right = "0"; }
    else if (!isNaN(Number(t))) right = String(Number(t));
    else if (/^(True|False|None)$/.test(t)) right = t;
    else right = py(t);
    parts.push(`${left} ${op} ${right}`);
  }
  const join = ln.join === "or" ? " or " : " and ";
  return { code: parts.join(join) || "", problems };
}

function generate(project) {
  const out = [];
  const warnings = [];
  if (project._test?.play) {
    // «▶ Проверить эту игру»: временная сцена только для этого запуска
    project = { ...project, scenes: [...(project.scenes || []), { id: "__try", label: "vne_try", title: "Проба", lines: [...project._test.play, { type: "choice", options: [{ text: "Ещё раз", target: "__try" }, { text: "Закончить", target: "__end" }] }] }, { id: "__end", label: "vne_try_end", title: "Проба", lines: [{ type: "end" }] }],
      _test: { ...project._test, scene: "__try", debug: false } };
  }
  const sceneLine = {};
  const W = "config.screen_width", H = "config.screen_height";
  const scenes = project.scenes || [];
  const chars = project.characters || [];
  const maps = project.maps || [];
  const stats = project.stats || [];
  const cal = Object.assign({}, DEFAULT_CALENDAR, project.calendar || {});
  if (!cal.enabled) { cal.periods = []; cal.weekdays = []; }

  // --- метки ---
  const labelOf = {};
  const used = new Set(["start"]);
  const claim = (id, l) => {
    if (used.has(l)) {
      warnings.push(`Метка "${l}" повторяется — переименована.`);
      let i = 2; while (used.has(l + "_" + i)) i++; l = l + "_" + i;
    }
    used.add(l); labelOf[id] = l;
  };
  for (const s of scenes) claim(s.id, ident(s.label, "scene_" + s.id));
  for (const m of maps) claim(m.id, "vne_map_" + ident(m.label || m.id, "map"));

  const charVar = {};
  for (const c of chars) charVar[c.id] = ident(c.var || c.id, "c");
  const statVar = {};
  for (const s of stats) statVar[s.id] = ident(s.var || s.id, "stat");
  CONDX = { names: stats.filter(s => String(s.name || "").trim()).map(s => [String(s.name).trim(), statVar[s.id]]).sort((a, b) => b[0].length - a[0].length), bad: new Map() };
  const relStats = stats.filter(s => s.owner && chars.some(c => c.id === s.owner));
  // оформление окон игры
  const WC = winConf(project);
  const wc = (c, d) => /^#[0-9a-f]{6}$/i.test(c || "") ? c : d;
  const winBg = k => { const img = WC.images[k] || WC.image; const b = Math.max(0, Math.floor(num(WC.border, 24)));
    return img ? `Frame(${str(img)}, ${b}, ${b})` : `Solid(${str(hexA(wc(WC.bg, "#1d2030"), WC.alpha === "" ? 96 : WC.alpha))})`; };
  const winDim = () => `Solid(${str(hexA("#000000", WC.dim === "" ? 63 : WC.dim))})`;
  const winTitle = (k, d) => String(WC.titles[k] || "").trim() || d;
  const winW = Math.max(30, Math.min(100, num(WC.width, 80))) / 100, winH = Math.max(30, Math.min(100, num(WC.height, 80))) / 100;
  const winPad = Math.max(0, num(WC.pad, 30));
  // заменить стандартные цвета окна на выбранные (строки экрана уже сгенерированы)
  const themeLines = from => {
    for (let i = from; i < out.length; i++) out[i] = out[i]
      .replace(/size 3[46] color "#(ffd27a|ffffff)"/g, `size ${num(WC.titleSize, 36)} color "${wc(WC.title, "#ffd27a")}"`)
      .replace(/text_hover_color "#ffffff"/g, `text_hover_color "${wc(WC.btnHover, "#ffffff")}"`)
      .replace(/"#ffd27a"/g, `"${wc(WC.accent, "#ffd27a")}"`)
      .replace(/"#ffd27a99"/g, `"${wc(WC.accent, "#ffd27a")}99"`)
      .replace(/"#c8ccd8"/g, `"${wc(WC.btn, "#c8ccd8")}"`)
      .replace(/"#(8a8fa0|b8bfd0|aaaaaa|9aa0b4)"/g, `"${wc(WC.muted, "#9aa0b4")}"`)
      .replace(/color "#ffffff"/g, `color "${wc(WC.text, "#ffffff")}"`)
      .replace(/"Закрыть"/g, str(String(WC.close || "").trim() || "Закрыть"));
  };
  const hasRel = relStats.length > 0;

  const target = (id, where) => {
    if (!id) { warnings.push(`${where}: не указана цель перехода.`); return null; }
    if (!labelOf[id]) { warnings.push(`${where}: цель перехода удалена.`); return null; }
    return labelOf[id];
  };
  const emit = (indent, text) => out.push("    ".repeat(indent) + text);
  // откуда взялась строка кода: для перехода от ошибки Ren'Py к месту в редакторе
  const origin = [];
  const deadLines = [], openEnds = []; // для «Проверки перед выпуском»
  const mark = o => origin.push([out.length + 1, o]);

  out.push("# Сгенерировано визуальным редактором. Не правьте вручную — изменения перезапишутся.");
  out.push("# Свой код держите в отдельных .rpy-файлах или в блоках «Код» внутри редактора.");
  out.push("");

  // --- шрифты (переопределяем gui.* сразу после gui.rpy, до стилей screens.rpy) ---
  const ui = project.ui || {};
  const fonts = ui.fonts || {};
  const fdefs = [];
  const fslot = (slot, fontVars, sizeVars) => {
    const f = fonts[slot] || {};
    if (f.file) fontVars.forEach((v, i) => fdefs.push([v, i === 0 ? str(f.file) : fontVars[0]]));
    if (f.size !== "" && f.size != null && !isNaN(Number(f.size))) sizeVars.forEach((v, i) => fdefs.push([v, i === 0 ? String(Number(f.size)) : sizeVars[0]]));
  };
  fslot("text", ["gui.text_font", "gui.choice_button_text_font"], ["gui.text_size", "gui.choice_button_text_size"]);
  fslot("name", ["gui.name_text_font"], ["gui.name_text_size"]);
  fslot("ui", ["gui.interface_text_font", "gui.button_text_font"], ["gui.interface_text_size", "gui.button_text_size"]);
  const ignore = fdefs.map(d => d[0]);
  if (fdefs.length) {
    out.push("init offset = -2");
    for (const [k, v] of fdefs) out.push(`define ${k} = ${v}`);
    out.push("init offset = 0");
    out.push("");
  }
  const menu = ui.menu || {};
  // концовки (сцены с отметкой) и галерея (картинки открываются, когда игрок их увидел)
  const endings = (project.scenes || []).filter(s => s.ending && s.ending.on);
  const gallery = (project.gallery || []).filter(g => String(g.image || "").trim());
  // достижения, повтор сцен, музыкальная комната
  const achs = (project.achievements || []).filter(a => String(a.name || "").trim());
  const achKey = a => ident(a.code || a.id, "ach");
  const replays = (project.scenes || []).filter(s => s.replay && s.replay.on);
  // схема прохождения: узлы — сцены (и карты), связи — переходы между ними
  const FLOW = Object.assign({ on: false, mode: "next", replay: true, maps: true, title: "Схема прохождения" }, project.flow || {});
  const flowOn = !!FLOW.on && (project.scenes || []).length > 0;
  const replayOn = replays.length > 0 || (flowOn && FLOW.replay !== false);
  const allLines = (project.scenes || []).flatMap(sc => sc.lines || []);
  // слова-ссылки энциклопедии в тексте реплики: первое упоминание каждой записи становится {a=vne_cx:ключ}
  const cxLinkify = text => {
    text = String(text ?? "");
    if (!(project.codex && project.codex.on)) return [text, []];
    const words = [];
    for (const e of (project.codex.entries || [])) {
      if (!String(e.name || "").trim() || e.auto === false) continue;
      for (const w of [e.name, ...String(e.alias || "").split(",")].map(x => String(x || "").trim()).filter(x => x.length > 1)) words.push([w, ident(e.id, "cx")]);
    }
    if (!words.length) return [text, []];
    words.sort((a, b) => b[0].length - a[0].length);
    const esc = w => w.replace(/[.*+?^${}()|[\]\\]/g, c => "\\" + c);
    const used = new Set();
    let inA = 0, res = "";
    for (const part of text.split(/(\{\{|\[\[|\{[^{}]*\}|\[[^\[\]]*\])/)) {
      if (!part) continue;
      if (/^[{[]/.test(part)) { if (/^\{(a[=}]|shake\}|wave\})/.test(part)) inA++; else if (/^\{\/(a|shake|wave)\}$/.test(part)) inA = Math.max(0, inA - 1); res += part; continue; }
      if (inA) { res += part; continue; }
      let rest = part;
      for (;;) {
        let best = null;
        for (const [w, k] of words) {
          if (used.has(k)) continue;
          const m = new RegExp(`(?<![\\p{L}\\p{N}_])${esc(w)}(?![\\p{L}\\p{N}_])`, "iu").exec(rest);
          if (m && (!best || m.index < best.m.index)) best = { m, k };
        }
        if (!best) break;
        used.add(best.k);
        res += rest.slice(0, best.m.index) + `{a=vne_cx:${best.k}}${best.m[0]}{/a}`;
        rest = rest.slice(best.m.index + best.m[0].length);
      }
      res += rest;
    }
    return [res, [...used]];
  };
  // энциклопедия: записи открываются командой, по слову в тексте или сразу
  const CX = Object.assign({ on: false, title: "Энциклопедия", link: "#ffd27a", notify: "Новая запись: {name}", seenNotify: true }, project.codex || {});
  const cxEntries = (CX.entries || []).filter(e => String(e.name || "").trim());
  const cxOn = !!CX.on && cxEntries.length > 0;
  const cxKey = e => ident(e.id, "cx");
  // профили персонажей
  const PFL = Object.assign({ title: "Персонажи", notify: "Новое о персонаже: {name}" }, project.profiles || {});
  const pfChars = (project.characters || []).filter(c => c.profile && c.profile.on);
  const pfOn = pfChars.length > 0;
  const pfKey = c => ident(c.id, "pf");
  const pfFactKey = f => ident(f.id, "pff");
  // главы
  const CHS = Object.assign({ title: "Главы", bg: "#000000", numColor: "#ffd27a", titleColor: "#ffffff", dur: 2.5 }, project.chapterLook || {});
  const chapters = [];
  for (const sc of project.scenes || []) for (const l of sc.lines || []) if (l.type === "chapter" && String(l.title || l.num || "").trim()) chapters.push({ key: ident(l.id || "ch" + chapters.length, "ch"), num: String(l.num || ""), title: String(l.title || ""), sid: sc.id });
  // погода, оттенок времени суток, эффекты текста
  const wxUsed = allLines.some(l => l.type === "weather");
  // камера, фильтры, видео
  const camUsed = allLines.some(l => l.type === "cam" && l.kind !== "sway"), swayUsed = allLines.some(l => l.type === "cam" && l.kind === "sway");
  const fltUsed = allLines.some(l => l.type === "filter"), fltBg = allLines.some(l => l.type === "filter" && l.scope === "bg" && l.kind !== "none");
  const flts = []; // разные наборы настроек фильтра
  const fltIdx = l => { const f = sceneFilter(l); if (!f) return -1; const k = JSON.stringify(f); let i = flts.findIndex(x => x.k === k); if (i < 0) i = flts.push({ k, ...f }) - 1; return i; };
  for (const l of allLines) if (l.type === "filter") fltIdx(l);
  const bgVids = [...new Set(allLines.filter(l => l.type === "video" && l.kind === "bg" && String(l.file || "").trim()).map(l => String(l.file).trim()))];
  const cutUsed = allLines.some(l => l.type === "video" && l.kind !== "bg" && String(l.file || "").trim());
  const TOD_DEF = [["#ffd9b0", 20], ["#ffffff", 0], ["#ff9a5c", 30], ["#4a5aa8", 50]];
  const todOn = !!(project.calendar && project.calendar.enabled !== false && project.calendar.tod && project.calendar.tod.on);
  const kfxUsed = allLines.some(l => l.type === "say" && /\{(shake|wave)\}/.test(l.text || ""));
  const tracks = (project.music || []).filter(t => String(t.file || "").trim());
  const credits = uiConf(project, "credits", CREDITS_DEFAULTS);
  if (menu.enabled && menu.music) { out.push(`define config.main_menu_music = ${str(menu.music)}`); ignore.push("config.main_menu_music"); out.push(""); }
  // экраны настроек / сохранений / загрузки — на фоне своего меню (затемнённом), растянутом на весь экран
  if (menu.enabled && menu.bg) {
    const bgT = `Transform(${str(menu.bg)}, xysize=(config.screen_width, config.screen_height), matrixcolor=BrightnessMatrix(-0.35))`;
    out.push(`define gui.main_menu_background = ${bgT}`, `define gui.game_menu_background = ${bgT}`, "");
    ignore.push("gui.main_menu_background", "gui.game_menu_background");
  }
  const game = project.game || {};
  // «50% сегодня» в реплике Ren'Py принимает за старую подстановку %(имя)s и падает
  if (/%/.test(JSON.stringify(project, (k, v) => k === "code" || k === "cond" ? undefined : v).replace(/%%/g, ""))) { out.push("define config.old_substitutions = False"); ignore.push("config.old_substitutions"); }
  if (game.title) { out.push(`define config.name = ${str(game.title)}`); ignore.push("config.name"); }
  if (game.version) { out.push(`define config.version = ${str(game.version)}`); ignore.push("config.version"); }
  if (game.icon) { out.push(`define config.window_icon = ${str(game.icon)}`); ignore.push("config.window_icon"); }
  const buildName = String(game.buildName || "").trim().replace(/[^A-Za-z0-9_-]+/g, "_");
  if (buildName) { out.push(`define build.name = ${str(buildName)}`); ignore.push("build.name"); }
  if (game.title || game.version || game.icon || buildName) out.push("");
  // файлы редактора (сюжет целиком, история, корзина) не должны попасть в сборку к игрокам
  out.push("init python:");
  for (const f of ["vne_project.json*", "vne_backup/", "vne_backup/**", "vne_trash/", "vne_trash/**"]) emit(1, `build.classify(${py(f)}, None)`);
  out.push("");
  if (ignore.length) {
    out.push("init -999 python:");
    emit(1, `config.lint_ignore_redefine += [${ignore.map(py).join(", ")}]`);
    out.push("");
  }

  // --- одежда: наряд = свой набор картинок «tag_наряд эмоция»; базовые картинки показывают текущий наряд ---
  const ofTag = c => String(c.image || "").trim().toLowerCase();
  const outfitChars = chars.filter(c => /^[a-z0-9_]+$/.test(ofTag(c)) && (c.outfits || []).some(o => /^[a-z0-9_]+$/.test(String(o.code || ""))));
  const outfitUsed = (project.scenes || []).some(s => (s.lines || []).some(l => l.type === "outfit"));
  if (outfitChars.length || outfitUsed) {
    out.push("default vne_outfit = {}");
    out.push("");
    out.push("init python:");
    emit(1, "def vne_of_pick(st, at, tag, rest, base):");
    emit(2, "o = store.vne_outfit.get(tag)");
    emit(2, "if o:");
    emit(3, "n = tag + \"_\" + o + ((\" \" + rest) if rest else \"\")");
    emit(3, "d = renpy.get_registered_image(n)");
    emit(3, "if d is not None:");
    emit(4, "return d, None");
    // нет такого кадра «глаза закрыты» / «рот открыт» в наряде — показываем саму эмоцию наряда
    emit(3, "for k in (\"_blink\", \"_talk\"):");
    emit(4, "if rest == k[1:] or rest.endswith(k):");
    emit(5, "r = rest[:-len(k)] if rest != k[1:] else \"\"");
    emit(5, "d = renpy.get_registered_image(tag + \"_\" + o + ((\" \" + r) if r else \"\"))");
    emit(5, "if d is not None:");
    emit(6, "return d, None");
    emit(2, "return base, None");
    emit(1, "def vne_set_outfit(tag, o):");
    emit(2, "if o:");
    emit(3, "store.vne_outfit[tag] = o");
    emit(2, "else:");
    emit(3, "store.vne_outfit.pop(tag, None)");
    emit(1, `VNE_OUTFIT_TAGS = [${outfitChars.map(c => py(ofTag(c))).join(", ")}]`);
    out.push("");
  }
  if (outfitChars.length) {
    // до «живых спрайтов» (тот же init 1, раньше по файлу) — живые подхватят картинки уже с нарядом
    out.push("init 1 python:");
    emit(1, "for vne_on in list(renpy.list_images()):");
    emit(2, "vne_op = vne_on.split()");
    emit(2, "if vne_op[0] in VNE_OUTFIT_TAGS:");
    emit(3, "renpy.image(vne_on, DynamicDisplayable(vne_of_pick, tag=vne_op[0], rest=\" \".join(vne_op[1:]), base=renpy.get_registered_image(vne_on)))");
    out.push("");
  }

  // --- камера, фильтры сцены, видео ---
  if (camUsed || swayUsed || fltUsed) {
    if (camUsed) {
      out.push("default vne_cam_on = False");
      for (const [n, w] of [["ease", "ease"], ["lin", "linear"]]) { out.push(`transform vne_cam_${n}(z, x, y, d):`); emit(1, "subpixel True"); emit(1, `${w} d zoom z xpos x ypos y`); }
    }
    if (swayUsed) {
      out.push("default vne_sway = 0.0", "transform vne_sway_t(p, w):");
      emit(1, "subpixel True xalign 0.5 yalign 0.5 zoom 1.0 + 0.03 * p");
      emit(1, "parallel:");
      emit(2, "ease 2.6 xoffset absolute(w * 0.010 * p)"); emit(2, "ease 3.1 xoffset absolute(w * -0.010 * p)"); emit(2, "repeat");
      emit(1, "parallel:");
      emit(2, "ease 1.9 yoffset absolute(w * 0.005 * p)"); emit(2, "ease 2.2 yoffset absolute(w * -0.005 * p)"); emit(2, "repeat");
    }
    if (fltUsed) out.push("default vne_flt = None");
    if (fltBg) out.push("default vne_bg_tag = None");
    out.push("init -1 python:");
    if (camUsed) {
      emit(1, "def vne_cam(z, cx, cy, d, lin=False, wait=False):");
      emit(2, "w, h = float(config.screen_width), float(config.screen_height)");
      emit(2, "x = min(0.0, max(w - w * z, w / 2 - cx * w * z))");
      emit(2, "y = min(0.0, max(h - h * z, h / 2 - cy * h * z))");
      emit(2, "store.vne_cam_on = True");
      emit(2, "t = vne_cam_lin if lin else vne_cam_ease");
      emit(2, "d = 0 if renpy.is_skipping() else d");
      emit(2, "renpy.show_layer_at([t(z, absolute(x), absolute(y), d)], layer=\"master\", reset=False, camera=True)");
      emit(2, "if wait and d:");
      emit(3, "renpy.pause(d)");
      emit(1, "def vne_cam_off():");
      emit(2, "if store.vne_cam_on:");
      emit(3, "store.vne_cam_on = False");
      emit(3, "renpy.show_layer_at([], layer=\"master\", reset=False, camera=True)");
    }
    if (fltUsed) {
      emit(1, `VNE_FLT = [${flts.map(f => `(${f.m ? `Matrix([${[...f.m, [0, 0, 0, 1]].flat().join(", ")}])` : "None"}, ${f.blur})`).join(", ")}]`);
      emit(1, "def vne_flt_t(i, face=False):");
      emit(2, "m, b = VNE_FLT[i]");
      emit(2, "kw = {}");
      emit(2, "if m is not None:");
      emit(3, "kw['matrixcolor'] = m");
      emit(2, "if b and not face:");
      emit(3, "kw['blur'] = b * config.screen_height / 720.0");
      emit(2, "return Transform(**kw)");
      emit(1, "def vne_flt_face(d):");
      emit(2, "f = store.vne_flt");
      emit(2, "return vne_flt_t(f[0], True)(d) if f and f[1] == 'all' and f[0] < len(VNE_FLT) else d");
    }
    if (fltBg) {
      emit(1, "def vne_bgf(d):");
      emit(2, "f = store.vne_flt");
      // свойства задаются явно: иначе новый показ фона унаследует старое размытие
      emit(2, "m, b = VNE_FLT[f[0]] if f and f[1] == 'bg' and f[0] < len(VNE_FLT) else (None, 0)");
      emit(2, "return Transform(d, matrixcolor=m, blur=(b * config.screen_height / 720.0 if b else None))");
    }
    if (swayUsed || fltUsed) {
      emit(1, "def vne_layer_upd():");
      emit(2, "L = []");
      if (fltUsed) { emit(2, "f = store.vne_flt"); emit(2, "if f and f[1] == 'all' and f[0] < len(VNE_FLT):"); emit(3, "L.append(vne_flt_t(f[0]))"); }
      if (swayUsed) { emit(2, "if store.vne_sway:"); emit(3, "L.append(vne_sway_t(store.vne_sway, config.screen_width))"); }
      emit(2, "renpy.show_layer_at(L, layer=\"master\")");
      if (fltBg) {
        emit(2, "t = store.vne_bg_tag");
        emit(2, "if t and renpy.showing(t):");
        emit(3, "renpy.show((t,) + tuple(renpy.get_attributes(t) or ()), at_list=[vne_bgf])");
      }
    }
    out.push("");
  }
  if (bgVids.length) {
    out.push("init python:");
    emit(1, "if not renpy.music.channel_defined(\"vne_bgv\"):");
    emit(2, "renpy.music.register_channel(\"vne_bgv\", \"sfx\", loop=True, stop_on_mute=False, movie=True)");
    bgVids.forEach((f, i) => out.push(`image vnebgv_${i + 1} = Fixed(Solid("#000000"), Movie(channel="vne_bgv", play=${py(f)}, size=(${W}, ${H})), xysize=(${W}, ${H}))`));
    out.push("");
  }
  if (cutUsed) {
    out.push("init -1 python:");
    emit(1, "def vne_movie(fn, skip=True, stop=True):");
    emit(2, "if not renpy.loadable(fn):");
    emit(3, "return");
    // даже «непропускаемый» ролик при повторном просмотре можно закрыть
    emit(2, "skip = skip or renpy.seen_audio(fn)");
    emit(2, "amb = stop and renpy.music.channel_defined(\"ambient\")");
    emit(2, "if amb:");
    emit(3, "renpy.audio.audio.set_force_stop(\"ambient\", True)");
    emit(2, "if skip:");
    emit(3, "renpy.movie_cutscene(fn, stop_music=stop)");
    emit(2, "else:");
    emit(3, "renpy.mode(\"movie\")");
    emit(3, "if stop:");
    emit(4, "renpy.audio.audio.set_force_stop(\"music\", True)");
    emit(3, "renpy.movie_start_fullscreen(fn)");
    emit(3, "renpy.ui.soundstopbehavior(\"movie\")");
    emit(3, "renpy.ui.interact(suppress_overlay=True, roll_forward=True if renpy.game.log.forward else None)");
    emit(3, "renpy.movie_stop()");
    emit(3, "if stop:");
    emit(4, "renpy.audio.audio.set_force_stop(\"music\", False)");
    emit(2, "if amb:");
    emit(3, "renpy.audio.audio.set_force_stop(\"ambient\", False)");
    out.push("");
  }

  // --- портрет говорящего: лицо, вырезанное из спрайта с текущей эмоцией, или своя картинка «face тег эмоция» ---
  const FC = uiConf(project, "face", FACE_DEFAULTS);
  const faceChars = FC.enabled ? chars.filter(c => !(c.face && c.face.off) && /^[a-z0-9_]+$/.test(ofTag(c))) : [];
  if (faceChars.length) {
    const S = Math.max(20, Math.round(num(FC.size, 230)));
    const liveOf = c => c.live && c.live.on ? c.live : null;
    out.push("init -1 python:");
    emit(1, "VNE_FACE_D = {}");
    // тег: (x, y, сторона, моргает, говорит)
    emit(1, `VNE_FACE = {${faceChars.map(c => { const k = faceCrop(c), l = liveOf(c); return `${py(ofTag(c))}: (${k.x.toFixed(4)}, ${k.y.toFixed(4)}, ${k.s.toFixed(4)}, ${l && l.blink !== false ? "True" : "False"}, ${l && l.talk !== false ? "True" : "False"})`; }).join(", ")}}`);
    emit(1, "class VneFace(renpy.Displayable):");
    emit(2, "def __init__(self, base, blink, talk, tag, own):");
    emit(3, "super(VneFace, self).__init__()");
    emit(3, "self.base, self.blink, self.talk, self.tag, self.own = base, blink, talk, tag, own");
    emit(3, "self.cache = {}");
    emit(2, "def render(self, width, height, st, at):");
    emit(3, "d, key = self.base, 0");
    emit(3, "if self.talk is not None and getattr(store, 'vne_talking', None) == self.tag:");
    emit(4, "if int(st / 0.14) % 2:");
    emit(5, "d, key = self.talk, 1");
    emit(3, "elif self.blink is not None and st % 4.3 > 4.15:");
    emit(4, "d, key = self.blink, 2");
    emit(3, `if self.own:`);
    emit(4, "w = h = 0");
    emit(3, "else:");
    emit(4, "w, h = renpy.render(d, config.screen_width, config.screen_height, st, at).get_size()");
    emit(4, "w, h = max(1, int(w)), max(1, int(h))");
    emit(3, "t = self.cache.get((key, w, h))");
    emit(3, "if t is None:");
    emit(4, "if self.own:");
    emit(5, `t = Transform(d, fit="contain", xysize=(${S}, ${S})${FC.flip ? ", xzoom=-1.0" : ""})`);
    emit(4, "else:");
    emit(5, "x, y, s = VNE_FACE[self.tag][:3]");
    emit(5, "n = max(1, min(w, h, int(w * s)))");
    emit(5, `t = Transform(d, crop=(min(int(w * x), w - n), min(int(h * y), h - n), n, n), xysize=(${S}, ${S})${FC.flip ? ", xzoom=-1.0" : ""})`);
    emit(4, "self.cache[(key, w, h)] = t");
    emit(3, `rv = renpy.Render(${S}, ${S})`);
    emit(3, `cr = renpy.render(t, ${S}, ${S}, st, at)`);
    emit(3, `rv.blit(cr, (int((${S} - cr.width) / 2), int(${S} - cr.height)))`);
    emit(3, "if self.blink is not None or self.talk is not None:");
    emit(4, "renpy.redraw(self, 0.07)");
    emit(3, "return rv");
    emit(2, "def visit(self):");
    emit(3, "return [i for i in (self.base, self.blink, self.talk) if i is not None]");
    // какой портрет показать сейчас; None — никакой
    emit(1, "def vne_face_now():");
    emit(2, "scr = renpy.get_screen(\"say\")");
    emit(2, "a = store._side_image_attributes");
    emit(2, "if scr is None or not a or a[0] not in VNE_FACE or not scr.scope.get(\"who\"):");
    emit(3, "return None");
    if (FC.when === "hidden") { emit(2, "if renpy.showing(a[0]):"); emit(3, "return None"); }
    emit(2, "for i in range(len(a), 0, -1):");
    emit(3, "n = \" \".join(a[:i])");
    emit(3, "if n in VNE_FACE_D:");
    emit(4, "return n");
    emit(2, "for n in sorted(VNE_FACE_D):");
    emit(3, "if n.split()[0] == a[0]:");
    emit(4, "return n");
    emit(2, "return None");
    out.push("");
    // после нарядов, но до «живых спрайтов» (тот же init 1, порядок по файлу): портрет не дышит и не темнеет
    out.push("init 1 python:");
    emit(1, "for vne_fn in list(renpy.list_images()):");
    emit(2, "vne_fp = vne_fn.split()");
    emit(2, "vne_ft = vne_fp[0]");
    emit(2, "if vne_ft not in VNE_FACE or vne_fp[-1] in (\"blink\", \"talk\") or vne_fp[-1].endswith(\"_blink\") or vne_fp[-1].endswith(\"_talk\"):");
    emit(3, "continue");
    emit(2, "vne_fo = renpy.get_registered_image(\"face \" + vne_fn) or renpy.get_registered_image(\"face \" + vne_ft)");
    emit(2, "if vne_fo is not None:");
    emit(3, "VNE_FACE_D[vne_fn] = VneFace(vne_fo, None, None, vne_ft, True)");
    emit(2, "else:");
    emit(3, "vne_fv = (vne_fn + \"_\") if len(vne_fp) > 1 else (vne_fn + \" \")");
    emit(3, "VNE_FACE_D[vne_fn] = VneFace(renpy.get_registered_image(vne_fn), renpy.get_registered_image(vne_fv + \"blink\") if VNE_FACE[vne_ft][3] else None, renpy.get_registered_image(vne_fv + \"talk\") if VNE_FACE[vne_ft][4] else None, vne_ft, False)");
    // у персонажа может не быть спрайтов вовсе — только портреты
    emit(1, "for vne_fn in list(renpy.list_images()):");
    emit(2, "vne_fp = vne_fn.split()");
    emit(2, "if vne_fp[0] == \"face\" and len(vne_fp) > 1 and vne_fp[1] in VNE_FACE and \" \".join(vne_fp[1:]) not in VNE_FACE_D:");
    emit(3, "VNE_FACE_D[\" \".join(vne_fp[1:])] = VneFace(renpy.get_registered_image(vne_fn), None, None, vne_fp[1], True)");
    emit(1, "config.overlay_screens.append(\"vne_face\")");
    const bw = FC.look === "box" ? Math.max(0, Math.round(num(FC.border, 3))) : 0, full = S + bw * 2;
    out.push("");
    if (!uiConf(project, "say", SAY_DEFAULTS).enabled) {
      // стандартное окно: текст отодвигается от портрета (на телефоне шаблон ставит его почти у края)
      const edge = full + Math.round(num(FC.x, 5));
      out.push("init -1 python:");
      emit(1, "def vne_say_fit(what):");
      emit(2, "x, n, w = [getattr(gui, k, None) for k in (\"dialogue_xpos\", \"name_xpos\", \"dialogue_width\")]");
      emit(2, "if not all(isinstance(v, int) for v in (x, n, w)):");
      emit(3, "return {'x': x, 'n': n, 'w': w}[what]");
      if (FC.side === "right") emit(2, `w = max(200, min(w, ${W} - ${edge} - x - ${W} // 128))`);
      else {
        emit(2, `d = max(0, ${edge} + ${W} // 320 - min(x, n))`);
        emit(2, "x, n = x + d, n + d");
        emit(2, `w = max(200, min(w, ${W} - ${W} // 32 - x))`);
      }
      emit(2, "return {'x': x, 'n': n, 'w': w}[what]");
      out.push("style say_dialogue:");
      emit(1, FC.side === "right" ? "xsize vne_say_fit('w')" : "xpos vne_say_fit('x') xsize vne_say_fit('w')");
      if (FC.side !== "right") { out.push("style namebox:"); emit(1, "xpos vne_say_fit('n')"); }
      out.push("");
    }
    out.push("screen vne_face():");
    emit(1, "zorder 1");
    emit(1, "$ vne_fs = vne_face_now()");
    emit(1, "if vne_fs:");
    emit(2, "fixed:");
    emit(3, `xysize (${full}, ${full}) pos (${FC.side === "right" ? `${W} - ${full + Math.round(num(FC.x, 5))}` : Math.round(num(FC.x, 5))}, ${H} - ${full + Math.round(num(FC.y, 0))})`);
    if (FC.look === "box") emit(3, `add Solid("${hexA(FC.bg, FC.alpha)}", xysize=(${S}, ${S})) pos (${bw}, ${bw})`);
    emit(3, `add ${fltUsed ? "vne_flt_face(VNE_FACE_D[vne_fs])" : "VNE_FACE_D[vne_fs]"} pos (${bw}, ${bw})`);
    if (bw) {
      const col = `"${hexA(FC.borderColor, 100, "#ffd27a")}"`;
      emit(3, `add Solid(${col}, xysize=(${full}, ${bw}))`);
      emit(3, `add Solid(${col}, xysize=(${full}, ${bw})) ypos ${full - bw}`);
      emit(3, `add Solid(${col}, xysize=(${bw}, ${full}))`);
      emit(3, `add Solid(${col}, xysize=(${bw}, ${full})) xpos ${full - bw}`);
    }
    out.push("");
  }

  // --- живые спрайты: дыхание, моргание, рот, подсветка говорящего, реакция на смену эмоции ---
  const liveChars = chars.filter(c => c.live && c.live.on && /^[a-z0-9_]+$/.test(String(c.image || "").trim().toLowerCase()));
  if (liveChars.length) {
    const L = c => c.live || {};
    const b = v => v === false ? "False" : "True";
    out.push("init -1 python:");
    emit(1, "import math");
    emit(1, "vne_speaker = None");
    emit(1, "vne_talking = None");
    emit(1, "vne_live_last = {}");
    emit(1, `VNE_LIVE = {${liveChars.map(c => `${py(String(c.image).trim().toLowerCase())}: (${b(L(c).breathe)}, ${b(L(c).blink)}, ${b(L(c).talk)}, ${b(L(c).dim)}, ${b(L(c).hop)})`).join(", ")}}`);
    emit(1, "def vne_live_all(event, interact=True, **kw):");
    emit(2, "if event == \"begin\":");
    emit(3, "store.vne_speaker = None");
    emit(3, "store.vne_talking = None");
    emit(1, "config.all_character_callbacks.append(vne_live_all)");
    emit(1, "def vne_live_cb(tag):");
    emit(2, "def cb(event, interact=True, **kw):");
    emit(3, "if event == \"begin\":");
    emit(4, "store.vne_speaker = tag");
    emit(3, "elif event == \"show\":");
    emit(4, "store.vne_talking = tag");
    emit(3, "elif event in (\"slow_done\", \"end\"):");
    emit(4, "store.vne_talking = None");
    emit(2, "return cb");
    emit(1, "class VneLive(object):");
    emit(2, "def __init__(self, name, tag, base, blink, talk, opts):");
    emit(3, "self.name, self.tag, self.base, self.blink, self.talk, self.opts = name, tag, base, blink, talk, opts");
    emit(3, "self.last = 0.0");
    emit(3, "self.next = 2.0");
    emit(3, "self.lvl = 0.0");
    emit(3, "self.hop = False");
    emit(2, "def __call__(self, st, at):");
    emit(3, "breathe, blink, talk, dim, hop = self.opts");
    emit(3, "if st < self.last:");
    emit(4, "self.next = st + renpy.random.uniform(1.5, 4.0)");
    emit(4, "prev = vne_live_last.get(self.tag)");
    emit(4, "self.hop = hop and prev is not None and prev != self.name");
    emit(3, "dt = max(0.0, min(0.1, st - self.last))");
    emit(3, "self.last = st");
    emit(3, "vne_live_last[self.tag] = self.name");
    emit(3, "d = self.base");
    emit(3, "if talk and self.talk is not None and store.vne_talking == self.tag:");
    emit(4, "if int(st / 0.14) % 2:");
    emit(5, "d = self.talk");
    emit(3, "elif blink and self.blink is not None:");
    emit(4, "if st >= self.next:");
    emit(5, "d = self.blink");
    emit(5, "if st >= self.next + 0.14:");
    emit(6, "self.next = st + renpy.random.uniform(2.5, 5.5)");
    emit(3, "kw = {}");
    emit(3, "if breathe:");
    emit(4, "kw[\"yzoom\"] = 1.0 + 0.007 * math.sin(st * 2 * math.pi / 3.6)");
    emit(3, "if self.hop and st < 0.3:");
    emit(4, "kw[\"yoffset\"] = -int(16 * math.sin(math.pi * st / 0.3))");
    emit(3, "if dim:");
    emit(4, "sp = store.vne_speaker");
    emit(4, "want = 1.0 if (sp is not None and sp != self.tag and renpy.showing(sp)) else 0.0");
    emit(4, "self.lvl += (want - self.lvl) * min(1.0, dt * 8)");
    emit(4, "if self.lvl > 0.01:");
    emit(5, "kw[\"matrixcolor\"] = BrightnessMatrix(-0.22 * self.lvl) * SaturationMatrix(1.0 - 0.35 * self.lvl)");
    emit(3, "return Transform(d, **kw), 1.0 / 30");
    out.push("");
    out.push("init 1 python:");
    emit(1, "for vne_ln in list(renpy.list_images()):");
    emit(2, "vne_lp = vne_ln.split()");
    emit(2, "if vne_lp[0] not in VNE_LIVE or vne_lp[-1] in (\"blink\", \"talk\") or vne_lp[-1].endswith(\"_blink\") or vne_lp[-1].endswith(\"_talk\"):");
    emit(3, "continue");
    emit(2, "vne_lv = (lambda s: \" \".join(vne_lp + [s]) if len(vne_lp) == 1 else \" \".join(vne_lp[:-1] + [vne_lp[-1] + \"_\" + s]))");
    emit(2, "vne_lb = renpy.get_registered_image(vne_lv(\"blink\"))");
    emit(2, "vne_lt = renpy.get_registered_image(vne_lv(\"talk\"))");
    emit(2, "renpy.image(vne_ln, DynamicDisplayable(VneLive(vne_ln, vne_lp[0], renpy.get_registered_image(vne_ln), vne_lb, vne_lt, VNE_LIVE[vne_lp[0]])))");
    out.push("");
  }

  // --- энциклопедия, профили, главы, погода, оттенок времени, эффекты текста: функции ---
  if (cxOn || pfOn || chapters.length || wxUsed || todOn || kfxUsed) {
    if (cxOn) out.push("default persistent.vne_cx = set()");
    if (pfOn) out.push("default persistent.vne_pf = set()", "default persistent.vne_pff = set()");
    if (chapters.length) out.push("default persistent.vne_ch = set()", "default vne_ch_cur = None");
    if (todOn) out.push("default vne_tod_on = True");
    out.push("");
    out.push("init -1 python:");
    emit(1, "import math");
    if (cxOn) {
      emit(1, `VNE_CX = [${cxEntries.map(e => `(${py(cxKey(e))}, ${py(e.name.trim())}, ${py(String(e.cat || "").trim())}, ${py(e.text || "")}, ${String(e.image || "").trim() ? py(String(e.image).trim()) : "None"}, ${e.start ? "True" : "False"})`).join(", ")}]`);
      emit(1, "VNE_CX_D = dict((e[0], e) for e in VNE_CX)");
      const cats = [];
      for (const e of cxEntries) { const c = String(e.cat || "").trim(); if (!cats.includes(c)) cats.push(c); }
      cats.sort((a, b) => (a === "" ? -1 : b === "" ? 1 : 0));
      emit(1, `VNE_CX_CATS = [${cats.map(py).join(", ")}]`);
      emit(1, `VNE_CX_NOTE = ${py(CX.notify || "")}`);
      emit(1, "def vne_cx_has(k):");
      emit(2, "return k in persistent.vne_cx or (k in VNE_CX_D and VNE_CX_D[k][5])");
      emit(1, "def vne_cx_open(k, notify=True):");
      emit(2, "if k not in VNE_CX_D or vne_cx_has(k):");
      emit(3, "return");
      emit(2, "persistent.vne_cx.add(k)");
      emit(2, "if notify and VNE_CX_NOTE:");
      emit(3, "renpy.notify(VNE_CX_NOTE.replace(\"{name}\", VNE_CX_D[k][1]))");
      emit(1, "def vne_cx_link(k):");
      emit(2, "vne_cx_open(k, False)");
      emit(2, "renpy.run(ShowMenu(\"vne_codex\", sel=k))");
      emit(1, "config.hyperlink_handlers[\"vne_cx\"] = vne_cx_link");
    }
    if (pfOn) {
      const pimg = c => String(c.profile.image || "").trim() || (/^[a-z0-9_]+$/.test(String(c.image || "").trim().toLowerCase()) ? String(c.image).trim().toLowerCase() : "");
      emit(1, `VNE_PF = [${pfChars.map(c => `(${py(pfKey(c))}, ${py(c.name || c.var || "?")}, ${py(c.color || "#ffffff")}, ${py(c.profile.bio || "")}, ${pimg(c) ? py(pimg(c)) : "None"}, [${(c.profile.facts || []).filter(f => String(f.text || "").trim()).map(f => `(${py(pfFactKey(f))}, ${py(f.text)}, ${f.start ? "True" : "False"})`).join(", ")}], ${c.profile.open === "start" ? "True" : "False"})`).join(", ")}]`);
      emit(1, "VNE_PF_D = dict((p[0], p) for p in VNE_PF)");
      emit(1, `VNE_PF_NOTE = ${py(PFL.notify || "")}`);
      emit(1, "def vne_pf_has(k):");
      emit(2, "return k in persistent.vne_pf or (k in VNE_PF_D and VNE_PF_D[k][6])");
      emit(1, "def vne_pf_known(f):");
      emit(2, "return f[2] or f[0] in persistent.vne_pff");
      emit(1, "def vne_pf_open(k, f=None, notify=True):");
      emit(2, "if k not in VNE_PF_D:");
      emit(3, "return");
      emit(2, "new = False");
      emit(2, "if not vne_pf_has(k):");
      emit(3, "persistent.vne_pf.add(k)");
      emit(3, "new = True");
      emit(2, "if f and f not in persistent.vne_pff:");
      emit(3, "persistent.vne_pff.add(f)");
      emit(3, "new = True");
      emit(2, "if new and notify and VNE_PF_NOTE:");
      emit(3, "renpy.notify(VNE_PF_NOTE.replace(\"{name}\", VNE_PF_D[k][1]))");
      emit(1, "def vne_pf_cb(k):");
      emit(2, "def cb(event, interact=True, **kw):");
      emit(3, "if event == \"begin\":");
      emit(4, "vne_pf_open(k, None, False)");
      emit(2, "return cb");
    }
    if (chapters.length) {
      emit(1, `VNE_CH = [${chapters.map(c => `(${py(c.key)}, ${py(c.num)}, ${py(c.title)}, ${py(labelOf[c.sid] || "start")})`).join(", ")}]`);
      emit(1, "def vne_chapter(k):");
      emit(2, "persistent.vne_ch.add(k)");
      emit(2, "store.vne_ch_cur = k");
    }
    if (wxUsed) {
      emit(1, "VNE_WX_CACHE = {}");
      emit(1, "def vne_wx_d(kind, n=1.0, img=None):");
      emit(2, "key = (kind, n, img)");
      emit(2, "if key in VNE_WX_CACHE:");
      emit(3, "return VNE_WX_CACHE[key]");
      emit(2, "c = lambda x: max(1, int(x * n))");
      emit(2, "T = lambda ch, size, col: Text(ch, font=\"DejaVuSans.ttf\", size=size, color=col)");
      emit(2, "L = []");
      emit(2, "if kind in (\"rain\", \"storm\"):");
      emit(3, "m = 2.2 if kind == \"storm\" else 1.0");
      emit(3, "if kind == \"storm\":");
      emit(4, "L.append(Solid(\"#0a122040\"))");
      emit(3, "L.append(SnowBlossom(Solid(\"#c8dcff40\", xysize=(1, 18)), count=c(70 * m), border=40, xspeed=(-60, -40), yspeed=(800, 1000), start=0, fast=True))");
      emit(3, "L.append(SnowBlossom(Solid(\"#d8e6ff80\", xysize=(2, 32)), count=c(55 * m), border=40, xspeed=(-90, -70), yspeed=(1200, 1500), start=0, fast=True))");
      emit(2, "elif kind == \"snow\":");
      emit(3, "L.append(SnowBlossom(T(\"●\", 8, \"#ffffff90\"), count=c(70), border=20, xspeed=(-20, 20), yspeed=(30, 60), start=0, fast=True))");
      emit(3, "L.append(SnowBlossom(T(\"●\", 14, \"#ffffffdd\"), count=c(45), border=20, xspeed=(-40, 40), yspeed=(60, 120), start=0, fast=True))");
      emit(2, "elif kind == \"sakura\":");
      emit(3, "L.append(SnowBlossom(At(T(\"✿\", 16, \"#ffc8dccc\"), vne_wx_spin), count=c(25), border=30, xspeed=(20, 60), yspeed=(40, 80), start=0, fast=True))");
      emit(3, "L.append(SnowBlossom(At(T(\"✿\", 26, \"#ffb7d0\"), vne_wx_spin), count=c(22), border=30, xspeed=(40, 100), yspeed=(70, 120), start=0, fast=True))");
      emit(2, "elif kind == \"leaves\":");
      emit(3, "L.append(SnowBlossom(At(T(\"❦\", 20, \"#b5651d\"), vne_wx_spin), count=c(16), border=30, xspeed=(30, 80), yspeed=(50, 100), start=0, fast=True))");
      emit(3, "L.append(SnowBlossom(At(T(\"❦\", 30, \"#d9822b\"), vne_wx_spin), count=c(14), border=30, xspeed=(50, 120), yspeed=(80, 140), start=0, fast=True))");
      emit(2, "elif kind == \"fireflies\":");
      emit(3, "L.append(SnowBlossom(At(T(\"●\", 9, \"#ffe9a0\"), vne_wx_glow), count=c(35), border=20, xspeed=(-25, 25), yspeed=(-45, -15), start=0, fast=True))");
      emit(2, "elif kind == \"image\" and img:");
      emit(3, "L.append(SnowBlossom(img, count=c(30), border=80, xspeed=(-30, 30), yspeed=(80, 160), start=0, fast=True))");
      emit(2, "d = Fixed(*L)");
      emit(2, "VNE_WX_CACHE[key] = d");
      emit(2, "return d");
    }
    if (todOn) {
      const T = project.calendar.tod || {};
      const mix = (hex, pct) => {
        const m = /^#([0-9a-f]{6})$/i.exec(hex || ""); if (!m) return "#ffffff";
        const k = Math.max(0, Math.min(100, Number(pct) || 0)) / 100, n = parseInt(m[1], 16);
        return "#" + [16, 8, 0].map(sh => Math.round(255 + (((n >> sh) & 255) - 255) * k).toString(16).padStart(2, "0")).join("");
      };
      const tints = cal.periods.map((_, i) => mix((T.colors || [])[i] ?? (TOD_DEF[i] || ["#ffffff"])[0], (T.strength || [])[i] ?? (TOD_DEF[i] || [0, 0])[1]));
      emit(1, `VNE_TOD = [${tints.map(py).join(", ")}]`);
      emit(1, "vne_tod_rgb = [None]");
      emit(1, "vne_tod_t = [None]");
      emit(1, "def vne_tod_fn(trans, st, at):");
      emit(2, "p = getattr(store, \"vne_period\", 0)");
      emit(2, "on = getattr(store, \"vne_tod_on\", True)");
      emit(2, "tgt = Color(VNE_TOD[p] if on and 0 <= p < len(VNE_TOD) else \"#ffffff\").rgb");
      emit(2, "cur = vne_tod_rgb[0]");
      emit(2, "last = vne_tod_t[0]");
      emit(2, "vne_tod_t[0] = st");
      emit(2, "if cur is None or last is None or st < last:");
      emit(3, "cur = tgt");
      emit(2, "else:");
      emit(3, "k = min(1.0, (st - last) * 2.0)");
      emit(3, "cur = tuple(a + (b - a) * k for a, b in zip(cur, tgt))");
      emit(2, "vne_tod_rgb[0] = cur");
      emit(2, "trans.matrixcolor = TintMatrix(Color(rgb=cur))");
      emit(2, "return 1.0 / 30 if max(abs(a - b) for a, b in zip(cur, tgt)) > 0.002 else 0.25");
      emit(1, "config.layer_transforms[\"master\"] = [Transform(function=vne_tod_fn)]");
      // карты — это экраны (слой screens), их подкрашиваем отдельно, без плавного перехода
      emit(1, "def vne_tod_now():");
      emit(2, "p = getattr(store, \"vne_period\", 0)");
      emit(2, "return VNE_TOD[p] if 0 <= p < len(VNE_TOD) else \"#ffffff\"");
    }
    if (kfxUsed) {
      emit(1, "class VneKChar(renpy.Displayable):");
      emit(2, "def __init__(self, ch, mode, i, **kw):");
      emit(3, "super(VneKChar, self).__init__(**kw)");
      emit(3, "self.d = Text(ch, style=\"vne_k\")");
      emit(3, "self.mode, self.i = mode, i");
      emit(2, "def render(self, w, h, st, at):");
      emit(3, "cr = renpy.render(self.d, w, h, st, at)");
      emit(3, "cw, chh = cr.get_size()");
      emit(3, "r = renpy.Render(cw, chh)");
      emit(3, "if self.mode == \"shake\":");
      emit(4, "dx, dy = renpy.random.randint(-2, 2), renpy.random.randint(-2, 2)");
      emit(3, "else:");
      emit(4, "dx, dy = 0, int(round(5 * math.sin(st * 5.0 - self.i * 0.55)))");
      emit(3, "r.blit(cr, (dx, dy))");
      emit(3, "renpy.redraw(self, 1.0 / 30)");
      emit(3, "return r");
      emit(2, "def visit(self):");
      emit(3, "return [self.d]");
      emit(1, "def vne_k_tag(mode):");
      emit(2, "def tag(tag, argument, contents):");
      emit(3, "rv = []");
      emit(3, "i = 0");
      emit(3, "for kind, text in contents:");
      emit(4, "if kind == renpy.TEXT_TEXT:");
      emit(5, "for ch in text:");
      emit(6, "rv.append((renpy.TEXT_DISPLAYABLE, VneKChar(ch, mode, i)))");
      emit(6, "i += 1");
      emit(4, "else:");
      emit(5, "rv.append((kind, text))");
      emit(3, "return rv");
      emit(2, "return tag");
      emit(1, "config.custom_text_tags[\"shake\"] = vne_k_tag(\"shake\")");
      emit(1, "config.custom_text_tags[\"wave\"] = vne_k_tag(\"wave\")");
    }
    out.push("");
    if (kfxUsed) {
      out.push("style vne_k is say_dialogue:");
      emit(1, "xpos 0 ypos 0 xanchor 0 yanchor 0 xminimum 0 xmaximum None yminimum 0 ymaximum None text_align 0.0");
      out.push("");
    }
    if (cxOn) {
      out.push("init 1 python:");
      emit(1, `style.hyperlink_text.color = ${py(/^#[0-9a-f]{6}$/i.test(CX.link || "") ? CX.link : "#ffd27a")}`);
      emit(1, "style.hyperlink_text.hover_color = \"#ffffff\"");
      emit(1, "style.hyperlink_text.underline = True");
      out.push("");
    }
    if (wxUsed) {
      out.push("transform vne_wx_spin:");
      emit(1, "rotate 0");
      emit(1, "linear 5.0 rotate 360");
      emit(1, "repeat");
      out.push("");
      out.push("transform vne_wx_glow:");
      emit(1, "alpha 0.25");
      emit(1, "ease 1.3 alpha 1.0");
      emit(1, "ease 1.3 alpha 0.25");
      emit(1, "repeat");
      out.push("");
      out.push("screen vne_weather(kind, n=1.0, img=None):");
      emit(1, "zorder -2");
      emit(1, "add vne_wx_d(kind, n, img)");
      out.push("");
    }
    if (chapters.length) {
      const hx = (v, d) => /^#[0-9a-f]{6}$/i.test(v || "") ? v : d;
      out.push("screen vne_ch_card(num, title):");
      emit(1, "zorder 150");
      emit(1, `add Solid(${py(hx(CHS.bg, "#000000"))})`);
      emit(1, "vbox:");
      emit(2, "align (0.5, 0.45) spacing 18");
      emit(2, "if num:");
      emit(3, `text num size ${Math.round(num(CHS.numSize, 40))} color ${py(hx(CHS.numColor, "#ffd27a"))} xalign 0.5`);
      emit(2, `text title size ${Math.round(num(CHS.titleSize, 76))} color ${py(hx(CHS.titleColor, "#ffffff"))} xalign 0.5 text_align 0.5`);
      out.push("");
    }
  }

  // --- скорость печати и звук печати («бипы») ---
  const G = project.game || {};
  const blipHz = v => { const n = Math.round(num(v)); return n >= 60 && n <= 4000 ? n : 0; };
  const charBlip = c => { const v = c.voice || {}; if (v.blip === "off") return 0; return v.blip === "custom" ? blipHz(v.hz) : v.blip ? blipHz(v.blip) : blipHz(G.blip); };
  const narrBlip = G.narratorBlip === "same" ? blipHz(G.blip) : blipHz(G.narratorBlip);
  const blips = [...new Set([...chars.map(charBlip), narrBlip].filter(Boolean))];
  const cpsSet = G.cps !== "" && G.cps != null && !isNaN(Number(G.cps));
  if (cpsSet || blips.length) {
    out.push("init -1 python:");
    if (cpsSet) {
      // скорость по умолчанию; если автор поменял её в редакторе — применяем и к уже сохранённым настройкам игрока
      const cps = Math.max(0, Math.round(num(G.cps)));
      emit(1, `config.default_text_cps = ${cps}`);
      emit(1, `if persistent._vne_cps != ${cps}:`);
      emit(2, `persistent._vne_cps = ${cps}`);
      emit(2, `_preferences.text_cps = ${cps}`);
    }
    if (blips.length) {
      emit(1, 'renpy.music.register_channel("vne_blip", "sfx", loop=True, tight=True)');
      emit(1, "def vne_blip_cb(f):");
      emit(2, "def cb(event, interact=True, **kwargs):");
      emit(3, "if not interact:");
      emit(4, "return");
      emit(3, 'if event == "show":');
      emit(4, `renpy.music.set_volume(${(Math.max(0, Math.min(100, num(G.blipVol, 60))) / 100).toFixed(2)}, channel="vne_blip")`);
      emit(4, 'renpy.music.play(f, channel="vne_blip", loop=True)');
      emit(3, 'elif event in ("slow_done", "end"):');
      emit(4, 'renpy.music.stop(channel="vne_blip")');
      emit(2, "return cb");
    }
    out.push("");
  }
  const blipFile = hz => `audio/vne_blip_${hz}.wav`;
  const speedMul = c => { const m = num((c.voice || {}).speed, 1); return m > 0 && m !== 1 ? m : 0; };
  if (narrBlip) out.push(`define narrator = Character(None, callback=vne_blip_cb(${py(blipFile(narrBlip))}))`);

  // --- персонажи ---
  for (const c of chars) {
    const args = [str(c.name || c.id)];
    if (c.color) args.push(`color=${str(c.color)}`);
    if (c.image) args.push(`image=${str(c.image)}`);
    if (speedMul(c)) args.push(`what_slow_cps_multiplier=${speedMul(c)}`);
    const cbs = [];
    if (charBlip(c)) cbs.push(`vne_blip_cb(${py(blipFile(charBlip(c)))})`);
    if (c.image && liveChars.length) cbs.push(`vne_live_cb(${str(String(c.image).trim().toLowerCase())})`);
    if (pfOn && c.profile && c.profile.on && (c.profile.open || "talk") === "talk") cbs.push(`vne_pf_cb(${py(pfKey(c))})`);
    if (cbs.length) args.push(`callback=${cbs.length === 1 ? cbs[0] : "[" + cbs.join(", ") + "]"}`);
    out.push(`define ${charVar[c.id]} = Character(${args.join(", ")})`);
  }
  if (chars.length) out.push("");

  // --- переменные и статы ---
  for (const v of project.variables || []) {
    if (!v.name) continue;
    out.push(`default ${ident(v.name)} = ${v.value === "" || v.value == null ? "None" : v.value}`);
  }
  for (const s of stats) out.push(`default ${statVar[s.id]} = ${num(s.value)}`);
  out.push(`default vne_day = ${num(cal.startDay, 1)}`);
  out.push(`default vne_period = ${Math.min(num(cal.startPeriod), Math.max(0, cal.periods.length - 1))}`);
  out.push("default vne_seen = set()");
  if (maps.some(m => m.markHere)) out.push("default vne_here = {}");
  out.push("default vne_hud_visible = True");
  out.push("default vne_in_mg = False");
  const items = project.items || [], quests = project.quests || [], shops = project.shops || [], notes = project.notes || [];
  const mods = project.modules || {};
  const startInv = items.filter(it => num(it.start) > 0).map(it => `${py(itemKey(it))}: ${num(it.start)}`);
  out.push(`default vne_inv = {${startInv.join(", ")}}`);
  out.push("default vne_quests = {}");
  out.push("default vne_notes = []");
  out.push("default vne_rel_seen = set()");
  out.push("default vne_notes_new = set()");
  // переменные из команды «Ввод имени»
  const inputVars = new Map();
  for (const sc of scenes) for (const ln of sc.lines || [])
    if (ln.type === "input" && ident(ln.var || "")) inputVars.set(ident(ln.var), ln.def ?? "");
  const declared = new Set((project.variables || []).map(v => ident(v.name || "")));
  for (const [v, d] of inputVars) if (!declared.has(v)) out.push(`default ${v} = ${py(d)}`);
  out.push("");
  // отдельный канал для фоновых звуков (дождь, улица) — играет вместе с музыкой
  if (scenes.some(sc => (sc.lines || []).some(ln => ln.type === "ambient"))) {
    out.push("init python:");
    emit(1, 'renpy.music.register_channel("ambient", "sfx", loop=True, tight=True)');
    out.push("");
  }

  // --- события (собираем из карт) ---
  const events = [];
  for (const m of maps) {
    for (const ev of m.events || []) events.push({ ev, where: "map:" + m.id, place: `Карта «${m.name}»`, w: m.evPick === "weight" });
    for (const loc of m.locations || [])
      for (const ev of loc.events || []) events.push({ ev, where: loc.id, place: `Локация «${loc.name}»`, w: loc.evPick === "weight" });
  }
  // места, где событие выбирается случайно по весам: where -> вес «ничего не случилось»
  const evWeighted = [];
  for (const m of maps) {
    if (m.evPick === "weight" && (m.events || []).length) evWeighted.push(["map:" + m.id, Math.max(0, num(m.evNone))]);
    for (const loc of m.locations || []) if (loc.evPick === "weight" && (loc.events || []).length) evWeighted.push([loc.id, Math.max(0, num(loc.evNone))]);
  }

  // --- рантайм симуляции ---
  const panels = panelsOf(project);
  const panelKey = p => "vne_panel_" + ident(String(p.id || p.name), "p");
  const hud = panels.length > 0;
  out.push("init python:");
  emit(1, `VNE_PERIODS = [${cal.periods.map(py).join(", ")}]`);
  emit(1, `VNE_WEEKDAYS = [${cal.weekdays.map(py).join(", ")}]`);
  emit(1, `VNE_START_WD = ${num(cal.startWeekday)}`);
  emit(1, `VNE_STATS = {${stats.map(s => `${py(statVar[s.id])}: (${s.min === "" || s.min == null ? "None" : num(s.min)}, ${s.max === "" || s.max == null ? "None" : num(s.max)})`).join(", ")}}`);
  emit(1, "");
  emit(1, "def vne_advance(n=1):");
  emit(2, "if not VNE_PERIODS:");
  emit(3, "store.vne_day += n");
  emit(3, "return");
  emit(2, "store.vne_period += n");
  emit(2, "while store.vne_period >= len(VNE_PERIODS):");
  emit(3, "store.vne_period -= len(VNE_PERIODS)");
  emit(3, "store.vne_day += 1");
  emit(1, "");
  // «до вечера»: ближайшая такая часть дня (если она уже прошла или идёт сейчас — завтра)
  emit(1, "def vne_goto_period(period):");
  emit(2, "n = len(VNE_PERIODS)");
  emit(2, "if not n:");
  emit(3, "return");
  emit(2, "d = (period - store.vne_period) % n");
  emit(2, "vne_advance(d or n)");
  emit(1, "");
  emit(1, "def vne_next_day(period=0):");
  emit(2, "store.vne_day += 1");
  emit(2, "store.vne_period = period");
  emit(1, "");
  emit(1, "def vne_weekday():");
  emit(2, "return (store.vne_day - 1 + VNE_START_WD) % max(1, len(VNE_WEEKDAYS))");
  emit(1, "");
  emit(1, "def vne_date_text():");
  emit(2, `parts = ["День %d" % store.vne_day]`);
  emit(2, "if VNE_WEEKDAYS:");
  emit(3, "parts.append(VNE_WEEKDAYS[vne_weekday()])");
  emit(2, "if VNE_PERIODS:");
  emit(3, "parts.append(VNE_PERIODS[store.vne_period])");
  emit(2, `return ", ".join(parts)`);
  emit(1, "");
  // уведомление с подстановкой переменных: «Получено [money] монет»
  emit(1, "def vne_notify(msg):");
  emit(2, "renpy.notify(renpy.substitute(msg))");
  emit(1, "");
  emit(1, "def vne_clamp():");
  emit(2, "for name, (lo, hi) in VNE_STATS.items():");
  emit(3, "v = getattr(store, name, None)");
  emit(3, "if isinstance(v, (int, float)):");
  emit(4, "if lo is not None and v < lo:");
  emit(5, "setattr(store, name, lo)");
  emit(4, "elif hi is not None and v > hi:");
  emit(5, "setattr(store, name, hi)");
  emit(1, "");
  emit(1, "config.python_callbacks.append(vne_clamp)");
  // отношения с персонажами
  emit(1, `VNE_REL = {${relStats.map(s => { const c = chars.find(x => x.id === s.owner), sh = relShort(s, c);
    return `${py(statVar[s.id])}: (${py((c.name || c.var) + ": " + sh)}, ${py(s.color || c.color || "#ff9fc8")}, [${relLevels(s).map(x => `(${x.from}, ${py(x.name)})`).join(", ")}], ${s.relHidden ? "True" : "False"}, ${s.notify === false ? "False" : "True"}, ${py(sh)})`; }).join(", ")}}`);
  emit(1, `VNE_REL_CHARS = [${chars.filter(c => relStats.some(s => s.owner === c.id)).map(c =>
    `(${py(c.name || c.var)}, ${py(c.color || "#ffffff")}, ${c.avatar ? py(c.avatar) : c.image ? py("npc:" + c.image) : "None"}, [${relStats.filter(s => s.owner === c.id).map(s => py(statVar[s.id])).join(", ")}])`).join(", ")}]`);
  emit(1, "def vne_rel_lvl(v):");
  emit(2, "val, i = getattr(store, v, 0), 0");
  emit(2, "for k, (f, n) in enumerate(VNE_REL[v][2]):");
  emit(3, "if val >= f:");
  emit(4, "i = k");
  emit(2, "return i");
  emit(1, "def vne_rel_lvl_name(v):");
  emit(2, `return VNE_REL[v][2][vne_rel_lvl(v)][1] if VNE_REL[v][2] else ""`);
  emit(1, "def vne_rel_shown(v):");
  emit(2, "return not VNE_REL[v][3] or v in store.vne_rel_seen");
  emit(1, "def vne_rel_bar(v):");
  emit(2, "lo, hi = VNE_STATS.get(v, (None, None))");
  emit(2, "if lo is None or hi is None or hi <= lo:");
  emit(3, "return None");
  emit(2, "return (getattr(store, v, 0) - lo, hi - lo)");
  emit(1, "def vne_rel(v, op, n):");
  emit(2, "old, oldl = getattr(store, v, 0), vne_rel_lvl(v)");
  emit(2, `new = old + n if op == "+" else old - n if op == "-" else n`);
  emit(2, "lo, hi = VNE_STATS.get(v, (None, None))");
  emit(2, "if lo is not None and new < lo:");
  emit(3, "new = lo");
  emit(2, "if hi is not None and new > hi:");
  emit(3, "new = hi");
  emit(2, "setattr(store, v, new)");
  emit(2, "store.vne_rel_seen.add(v)");
  emit(2, "r = VNE_REL[v]");
  emit(2, "if r[4] and new != old:");
  emit(3, "d = new - old");
  emit(3, `msg = r[0] + (" +" if d > 0 else " −") + str(abs(d))`);
  emit(3, "if r[2] and vne_rel_lvl(v) != oldl:");
  emit(4, `msg += " — теперь «" + vne_rel_lvl_name(v) + "»"`);
  emit(3, "renpy.notify(renpy.substitute(msg))");
  emit(1, "");
  emit(1, "");
  emit(1, "VNE_EVENTS = [");
  events.forEach(({ ev, where, place, w }, i) => {
    const t = ev.target && labelOf[ev.target];
    if (!t) { warnings.push(`${place}: событие «${ev.name || i + 1}» без сцены — пропущено.`); return; }
    const wt = w ? `, ${Math.max(0, ev.weight === "" || ev.weight == null ? 1 : num(ev.weight))}` : "";
    emit(2, `(${py(ev.id || "ev" + i)}, ${py(where)}, lambda: ${eventCond(ev, w)}, ${ev.once ? "True" : "False"}, ${py(t)}${wt}),`);
  });
  emit(1, "]");
  if (evWeighted.length) emit(1, `VNE_EV_WEIGHTED = {${evWeighted.map(([k, n]) => `${py(k)}: ${n}`).join(", ")}}`);
  emit(1, "");
  // «!» на карте: есть ли в локации событие, которое сейчас может сработать (шанс не учитываем)
  if (maps.some(m => m.markEvents)) {
    emit(1, "VNE_EV_PEEK = [");
    events.forEach(({ ev, where }, i) => {
      if (!(ev.target && labelOf[ev.target])) return;
      emit(2, `(${py(ev.id || "ev" + i)}, ${py(where)}, lambda: ${eventCond(ev, true)}, ${ev.once ? "True" : "False"}),`);
    });
    emit(1, "]");
    emit(1, "def vne_ev_peek(where):");
    emit(2, "for eid, ewhere, test, once in VNE_EV_PEEK:");
    emit(3, "if ewhere != where or (once and eid in store.vne_seen):");
    emit(4, "continue");
    emit(3, "try:");
    emit(4, "if test(): return True");
    emit(3, "except Exception:");
    emit(4, "pass");
    emit(2, "return False");
    emit(1, "");
  }
  emit(1, "def vne_pick_event(where):");
  if (evWeighted.length) {
    // случайный выбор по весам среди подходящих событий (и «ничего не случилось»)
    emit(2, "if where in VNE_EV_WEIGHTED:");
    emit(3, "pool = []");
    emit(3, "for e in VNE_EVENTS:");
    emit(4, "if e[1] != where or (e[3] and e[0] in store.vne_seen):");
    emit(5, "continue");
    emit(4, "try:");
    emit(5, "ok = e[2]()");
    emit(4, "except Exception:");
    emit(5, "ok = False");
    emit(4, "if ok and len(e) > 5 and e[5] > 0:");
    emit(5, "pool.append(e)");
    emit(3, "total = sum(e[5] for e in pool) + VNE_EV_WEIGHTED[where]");
    emit(3, "if not pool or total <= 0:");
    emit(4, "return None");
    emit(3, "r = renpy.random.random() * total");
    emit(3, "for e in pool:");
    emit(4, "r -= e[5]");
    emit(4, "if r < 0:");
    emit(5, "if e[3]:");
    emit(6, "store.vne_seen.add(e[0])");
    emit(5, "return e[4]");
    emit(3, "return None");
  }
  emit(2, evWeighted.length ? "for eid, ewhere, test, once, lbl, *_w in VNE_EVENTS:" : "for eid, ewhere, test, once, lbl in VNE_EVENTS:");
  emit(3, "if ewhere != where or (once and eid in store.vne_seen):");
  emit(4, "continue");
  emit(3, "try:");
  emit(4, "ok = test()");
  emit(3, "except Exception:");
  emit(4, "ok = False");
  emit(3, "if ok:");
  emit(4, "if once:");
  emit(5, "store.vne_seen.add(eid)");
  emit(4, "return lbl");
  emit(2, "return None");
  if (hud) { emit(1, ""); for (const p of panels) emit(1, `config.overlay_screens.append(${py(panelKey(p))})`); }
  // предметы и задания
  emit(1, "");
  emit(1, `VNE_ITEMS = {${items.map(it => `${py(itemKey(it))}: (${py(it.name || itemKey(it))}, ${it.icon ? py(it.icon) : "None"}, ${py(it.desc || "")})`).join(", ")}}`);
  emit(1, `VNE_NOTES = {${notes.map(x => `${py(noteKey(x))}: (${py(x.title || noteKey(x))}, ${py(x.text || "")}, ${x.image ? py(x.image) : "None"}, ${py(VNE_NOTE_CAT_LIST.some(c => c[0] === x.cat) ? x.cat : "clues")})`).join(", ")}}`);
  emit(1, `VNE_NOTE_CATS = [${VNE_NOTE_CAT_LIST.map(([k, t]) => `(${py(k)}, ${py(t)})`).join(", ")}]`);
  emit(1, `VNE_QUESTS = {${quests.map(q => `${py(questKey(q))}: (${py(q.name || questKey(q))}, ${py(q.desc || "")})`).join(", ")}}`);
  emit(1, "def vne_count(i):");
  emit(2, "return store.vne_inv.get(i, 0)");
  emit(1, "def vne_has(i, n=1):");
  emit(2, "return vne_count(i) >= n");
  emit(1, "def vne_give(i, n=1, notify=True):");
  emit(2, "store.vne_inv[i] = vne_count(i) + n");
  emit(2, "if notify and i in VNE_ITEMS:");
  emit(3, `renpy.notify("Получено: " + VNE_ITEMS[i][0] + ("" if n == 1 else " ×%d" % n))`);
  emit(1, "def vne_take(i, n=1):");
  emit(2, "c = vne_count(i)");
  emit(2, "if c <= n:");
  emit(3, "store.vne_inv.pop(i, None)");
  emit(2, "else:");
  emit(3, "store.vne_inv[i] = c - n");
  emit(2, "return c >= n");
  // крафт: VNE_RECIPES = [(что получить, сколько, [(ингредиент, сколько), …])]
  const recipes = (project.recipes || []).map(r => {
    const res = items.find(x => x.id === r.result);
    const needs = (r.needs || []).map(x => [items.find(y => y.id === x.item), Math.max(1, Math.floor(num(x.n, 1)))]).filter(x => x[0] && x[0] !== res);
    return res && needs.length ? `(${py(itemKey(res))}, ${Math.max(1, Math.floor(num(r.n, 1)))}, [${needs.map(([it, n]) => `(${py(itemKey(it))}, ${n})`).join(", ")}])` : null;
  }).filter(Boolean);
  if (mods.items && (project.recipes || []).length > recipes.length) warnings.push("Крафт: рецепты без готового предмета или ингредиентов пропущены.");
  emit(1, `VNE_RECIPES = [${mods.items ? recipes.join(", ") : ""}]`);
  emit(1, "def vne_can_craft(r):");
  emit(2, "return all(vne_count(i) >= n for i, n in r[2])");
  emit(1, "def vne_craft(r):");
  emit(2, "if not vne_can_craft(r):");
  emit(3, "return");
  emit(2, "for i, n in r[2]:");
  emit(3, "vne_take(i, n)");
  emit(2, "vne_give(r[0], r[1], False)");
  emit(2, `renpy.notify("Создано: " + VNE_ITEMS[r[0]][0] + ("" if r[1] == 1 else " ×%d" % r[1]))`);
  emit(1, "def vne_craft_known(r):");
  emit(2, "return any(vne_count(i) > 0 for i, n in r[2])");
  emit(1, "def vne_buy(i, price, cur):");
  emit(2, "if getattr(store, cur) < price:");
  emit(3, `renpy.notify("Не хватает денег")`);
  emit(3, "return");
  emit(2, "setattr(store, cur, getattr(store, cur) - price)");
  emit(2, "vne_give(i, 1, False)");
  emit(2, `renpy.notify("Куплено: " + VNE_ITEMS[i][0])`);
  // картинка персонажа для карты: сам тег, иначе первая его эмоция
  emit(1, "def vne_npc_img(tag):");
  emit(2, "if renpy.has_image(tag, exact=True):");
  emit(3, "return tag");
  emit(2, "attrs = renpy.get_available_image_attributes(tag)");
  emit(2, "if attrs:");
  emit(3, `return tag + " " + " ".join(attrs[0])`);
  emit(2, 'return Solid("#ffffff40", xysize=(80, 120))');
  emit(1, "def vne_qstate(q):");
  emit(2, `return store.vne_quests.get(q, "none")`);
  emit(1, "def vne_quest(q, state):");
  emit(2, "store.vne_quests[q] = state");
  emit(2, "name = VNE_QUESTS.get(q, (q, ''))[0]");
  emit(2, `renpy.notify({"active": "Новое задание: ", "done": "Задание выполнено: ", "failed": "Задание провалено: "}.get(state, "") + name)`);
  // блокнот: записать / вычеркнуть, новые записи помечены, пока игрок их не открыл
  emit(1, "def vne_note(k, add=True):");
  emit(2, "if add and k not in store.vne_notes:");
  emit(3, "store.vne_notes.append(k)");
  emit(3, "store.vne_notes_new.add(k)");
  emit(3, `renpy.notify("В блокноте: " + VNE_NOTES.get(k, (k,))[0])`);
  emit(2, "elif not add and k in store.vne_notes:");
  emit(3, "store.vne_notes.remove(k)");
  emit(3, "store.vne_notes_new.discard(k)");
  emit(1, "def vne_note_read(k):");
  emit(2, "if k in store.vne_notes_new:");
  emit(3, "store.vne_notes_new.discard(k)");
  emit(3, "renpy.restart_interaction()");
  const hasBag = !!(mods.items && items.length), hasJournal = !!(mods.quests && quests.length), hasNotes = !!(mods.quests && notes.length);
  out.push("");

  // --- кнопки «Сумка» и «Задания», экраны сумки и журнала ---
  const winFrom = out.length;
  const panel = (name, title, body, kind) => {
    out.push(`screen ${name}():`);
    emit(1, "modal True");
    emit(1, "zorder 150");
    emit(1, `key "game_menu" action Hide(${py(name)})`);
    emit(1, `add ${winDim()}`);
    emit(1, "frame:");
    emit(2, "align (0.5, 0.5)");
    emit(2, `xysize (int(${W} * ${winW}), int(${H} * ${winH}))`);
    emit(2, `padding (${winPad}, ${Math.round(winPad * 0.8)})`);
    emit(2, `background ${winBg(kind)}`);
    emit(2, "vbox:");
    emit(3, "spacing 12");
    emit(3, "hbox:");
    emit(4, "xfill True");
    emit(4, `text ${str(winTitle(kind, title))} size 34 color "#ffffff"`);
    emit(4, `textbutton "Закрыть" action Hide(${py(name)}) xalign 1.0 yalign 0.5 text_size 24 text_idle_color "#c8ccd8" text_hover_color "#ffffff"`);
    body(3);
    out.push("");
  };
  if (mods.items && items.length) panel("vne_inventory", "Сумка", ind => {
    emit(ind, "if not vne_inv:");
    emit(ind + 1, 'text "Пусто." color "#aaaaaa"');
    emit(ind, "viewport:");
    emit(ind + 1, `ymaximum (int(${H} * ${winH}) - ${Math.round(winPad * 1.6) + 70}) mousewheel True draggable True`);
    emit(ind + 1, "vbox:");
    emit(ind + 2, "spacing 10");
    emit(ind + 2, "for _i, _n in sorted(vne_inv.items()):");
    emit(ind + 3, "if _i in VNE_ITEMS:");
    emit(ind + 4, "hbox:");
    emit(ind + 5, "spacing 14");
    emit(ind + 5, "if VNE_ITEMS[_i][1]:");
    emit(ind + 6, 'add Transform(VNE_ITEMS[_i][1], xysize=(64, 64), fit="contain")');
    emit(ind + 5, "vbox:");
    emit(ind + 6, 'text (VNE_ITEMS[_i][0] + ("" if _n == 1 else "  ×%d" % _n)) size 24 color "#ffffff"');
    emit(ind + 6, "if VNE_ITEMS[_i][2]:");
    emit(ind + 7, 'text VNE_ITEMS[_i][2] size 17 color "#b8bfd0"');
    // крафт: рецепты, для которых у игрока есть хоть один ингредиент
    emit(ind + 2, "$ _known = [r for r in VNE_RECIPES if vne_craft_known(r)]");
    emit(ind + 2, "if _known:");
    emit(ind + 3, "null height 6");
    emit(ind + 3, `text ${str(winTitle("craft", "Создать"))} size 26 color "#ffd27a"`);
    emit(ind + 3, "for _r in _known:");
    emit(ind + 4, "hbox:");
    emit(ind + 5, "spacing 14");
    emit(ind + 5, "if VNE_ITEMS[_r[0]][1]:");
    emit(ind + 6, 'add Transform(VNE_ITEMS[_r[0]][1], xysize=(48, 48), fit="contain") yalign 0.5');
    emit(ind + 5, "vbox:");
    emit(ind + 6, "xsize 420 yalign 0.5");
    emit(ind + 6, 'text (VNE_ITEMS[_r[0]][0] + ("" if _r[1] == 1 else "  ×%d" % _r[1])) size 22 color "#ffffff"');
    emit(ind + 6, 'text ", ".join(("{color=#7affb0}" if vne_count(_i) >= _n else "{color=#ff8a8a}") + VNE_ITEMS[_i][0] + ("" if _n == 1 else " ×%d" % _n) + " (%d)" % vne_count(_i) + "{/color}" for _i, _n in _r[2]) size 17');
    emit(ind + 5, 'textbutton "Создать" action Function(vne_craft, _r) sensitive vne_can_craft(_r) yalign 0.5 text_idle_color "#c8ccd8" text_hover_color "#ffffff" text_insensitive_color "#ffffff40"');
  }, "bag");
  if (mods.quests && quests.length) panel("vne_journal", "Задания", ind => {
    emit(ind, "viewport:");
    emit(ind + 1, `ymaximum (int(${H} * ${winH}) - ${Math.round(winPad * 1.6) + 70}) mousewheel True draggable True`);
    emit(ind + 1, "vbox:");
    emit(ind + 2, "spacing 10");
    emit(ind + 2, 'if not [q for q in vne_quests if vne_quests[q] != "none"]:');
    emit(ind + 3, 'text "Пока нет заданий." color "#aaaaaa"');
    emit(ind + 2, 'for _st, _mark, _col in (("active", "•", "#ffffff"), ("done", "✔", "#8fd18f"), ("failed", "✘", "#d18f8f")):');
    emit(ind + 3, "for _q in VNE_QUESTS:");
    emit(ind + 4, "if vne_quests.get(_q) == _st:");
    emit(ind + 5, "vbox:");
    emit(ind + 6, 'text (_mark + " " + VNE_QUESTS[_q][0]) size 24 color (_col if _st != "active" else "#ffffff")');
    emit(ind + 6, 'if VNE_QUESTS[_q][1] and _st == "active":');
    emit(ind + 7, 'text VNE_QUESTS[_q][1] size 17 color "#b8bfd0"');
  }, "journal");

  // --- отношения с персонажами ---
  if (hasRel) {
    out.push("screen vne_relations():");
    for (const l of [
      "modal True", "zorder 150",
      "python:",
      "    _list = [c for c in VNE_REL_CHARS if any(vne_rel_shown(v) for v in c[3])]",
      `    _fw, _fh = int(${W} * ${winW}), int(${H} * ${winH})`,
      "    _pw = int(_fh * 0.2)",
      "    _bw = int(_fw * 0.3)",
      'key "game_menu" action Hide("vne_relations")',
      `add ${winDim()}`,
      "frame:",
      `    align (0.5, 0.5) xysize (_fw, _fh) padding (${winPad}, ${Math.round(winPad * 0.8)})`,
      `    background ${winBg("relations")}`,
      "    vbox:",
      "        spacing 16",
      "        hbox:",
      "            xfill True",
      `            text ${str(winTitle("relations", "Отношения"))} size 36 color "#ffd27a"`,
      '            textbutton "Закрыть" action Hide("vne_relations") xalign 1.0 text_size 24 text_idle_color "#c8ccd8" text_hover_color "#ffffff"',
      "        if not _list:",
      '            text "Пока ни с кем не знакомы." size 24 color "#8a8fa0"',
      "        else:",
      "            viewport:",
      "                xsize (_fw - 68) ysize (_fh - 120) mousewheel True draggable True",
      "                vbox:",
      "                    spacing 22",
      "                    for _n, _c, _img, _vs in _list:",
      "                        hbox:",
      "                            spacing 26",
      "                            if _img:",
      '                                add Transform((vne_npc_img(_img[4:]) if _img.startswith("npc:") else _img), xysize=(_pw, _pw), fit="contain") yalign 0.5',
      "                            vbox:",
      "                                spacing 8 yalign 0.5",
      "                                text _n size 30 color _c",
      "                                for v in _vs:",
      "                                    if vne_rel_shown(v):",
      "                                        hbox:",
      "                                            spacing 14",
      '                                            text VNE_REL[v][5] size 22 color "#c8ccd8" min_width 180 yalign 0.5',
      "                                            if vne_rel_bar(v):",
      '                                                bar value StaticValue(*vne_rel_bar(v)) xsize _bw ysize 14 yalign 0.5 left_bar Solid(VNE_REL[v][1]) right_bar Solid("#ffffff20")',
      '                                            text str(getattr(store, v, 0)) size 22 color "#ffffff" yalign 0.5',
      "                                            if VNE_REL[v][2]:",
      '                                                text ("«" + vne_rel_lvl_name(v) + "»") size 22 color VNE_REL[v][1] yalign 0.5',
    ]) emit(1, l);
    out.push("");
  }

  // --- блокнот героя ---
  if (hasNotes) {
    out.push("screen vne_notebook():");
    for (const l of [
      "modal True", "zorder 150",
      "default cat = None", "default sel = None",
      "python:",
      "    _have = [k for k in vne_notes if k in VNE_NOTES]",
      "    _cats = [c for c in VNE_NOTE_CATS if any(VNE_NOTES[k][3] == c[0] for k in _have)]",
      "    _cur = cat if cat in [c[0] for c in _cats] else (_cats[0][0] if _cats else None)",
      "    _list = [k for k in reversed(_have) if VNE_NOTES[k][3] == _cur]",
      "    _sel = sel if sel in _list else (_list[0] if _list else None)",
      `    _fw, _fh = int(${W} * ${winW}), int(${H} * ${winH})`,
      "    _lw = int(_fw * 0.3)",
      "    _rw, _bh = _fw - _lw - 110, _fh - 190",
      'key "game_menu" action Hide("vne_notebook")',
      `add ${winDim()}`,
      "frame:",
      `    align (0.5, 0.5) xysize (_fw, _fh) padding (${winPad}, ${Math.round(winPad * 0.8)})`,
      `    background ${winBg("notebook")}`,
      "    vbox:",
      "        spacing 16",
      "        hbox:",
      "            xfill True",
      `            text ${str(winTitle("notebook", "Блокнот"))} size 36 color "#ffd27a"`,
      '            textbutton "Закрыть" action Hide("vne_notebook") xalign 1.0 text_size 24 text_idle_color "#c8ccd8" text_hover_color "#ffffff"',
      "        if not _have:",
      '            text "Пока ничего не записано." size 24 color "#8a8fa0"',
      "        else:",
      "            hbox:",
      "                spacing 26",
      "                for c, t in _cats:",
      '                    textbutton (t + (" •" if any(VNE_NOTES[k][3] == c for k in vne_notes_new) else "")) action SetScreenVariable("cat", c) selected (c == _cur) text_size 26 text_idle_color "#8a8fa0" text_hover_color "#ffffff" text_selected_color "#ffd27a"',
      "            hbox:",
      "                spacing 40",
      "                viewport:",
      '                    xsize _lw ysize _bh mousewheel True draggable True',
      "                    vbox:",
      "                        spacing 8",
      "                        for k in _list:",
      '                            textbutton (("• " if k in vne_notes_new else "") + VNE_NOTES[k][0]) action [SetScreenVariable("sel", k), Function(vne_note_read, k)] selected (k == _sel) text_size 22 text_idle_color "#c8ccd8" text_hover_color "#ffffff" text_selected_color "#ffd27a" xfill True',
      "                if _sel:",
      "                    viewport:",
      "                        xsize _rw ysize _bh mousewheel True draggable True",
      "                        vbox:",
      "                            spacing 14",
      "                            if VNE_NOTES[_sel][2]:",
      '                                add Transform(VNE_NOTES[_sel][2], xysize=(_rw, int(_bh * 0.45)), fit="contain") xalign 0.0',
      '                            text VNE_NOTES[_sel][0] size 32 color "#ffffff"',
      '                            text VNE_NOTES[_sel][1] size 23 color "#d8dbe6"',
      "if _sel and _sel in vne_notes_new:",
      "    timer 0.6 action Function(vne_note_read, _sel)",
    ]) emit(1, l);
    out.push("");
  }

  // --- магазины ---
  for (const sh of mods.items ? shops : []) {
    const where = `Магазин «${sh.name}»`;
    const cur = sh.currency && statVar[sh.currency];
    if (!cur) warnings.push(`${where}: не выбрана валюта (стат с деньгами).`);
    out.push(`screen ${shopScreen(sh)}():`);
    emit(1, "modal True");
    emit(1, "zorder 150");
    if (sh.bg) emit(1, `add Transform(${str(sh.bg)}, xysize=(${W}, ${H}))`);
    emit(1, `add ${winDim()}`);
    emit(1, "frame:");
    emit(2, `align (0.5, 0.5) xsize int(${W} * ${winW}) padding (${winPad}, ${Math.round(winPad * 0.8)})`);
    emit(2, `background ${winBg("shop")}`);
    emit(2, "vbox:");
    emit(3, "spacing 12");
    emit(3, "hbox:");
    emit(4, "xfill True");
    emit(4, `text ${label(sh.name || "Магазин")} size 34 color "#ffffff"`);
    if (cur) {
      const cs = stats.find(s => s.id === sh.currency);
      emit(4, `text ${str((cs.name || cur) + ": [" + cur + "]")} size 24 color "#ffd27a" xalign 1.0 yalign 0.5`);
    }
    emit(3, "viewport:");
    emit(4, `ymaximum (int(${H} * ${winH}) - ${Math.round(winPad * 1.6) + 120}) mousewheel True draggable True`);
    emit(4, "vbox:");
    emit(5, "spacing 10");
    const rows = (sh.items || []).filter(r => items.some(it => it.id === r.item));
    if (!rows.length) { warnings.push(`${where}: нет товаров.`); emit(5, 'text "Товаров нет." color "#aaaaaa"'); }
    for (const r of rows) {
      const it = items.find(x => x.id === r.item);
      const price = r.price !== "" && r.price != null ? num(r.price) : num(it.price);
      emit(5, "hbox:");
      emit(6, "spacing 16 xfill True");
      if (it.icon) emit(6, `add Transform(${str(it.icon)}, xysize=(64, 64), fit="contain")`);
      emit(6, "vbox:");
      emit(7, `xsize int(${W} * ${winW} * 0.55)`);
      emit(7, `text ${label(it.name || itemKey(it))} size 24 color "#ffffff"`);
      if (it.desc) emit(7, `text ${label(it.desc)} size 17 color "#b8bfd0"`);
      emit(6, `text "${price}" size 24 color "#ffd27a" yalign 0.5 min_width 80 text_align 1.0`);
      if (cur) emit(6, `textbutton "Купить" action Function(vne_buy, ${py(itemKey(it))}, ${price}, ${py(cur)}) sensitive ${cur} >= ${price} yalign 0.5 text_idle_color "#c8ccd8" text_hover_color "#ffffff" text_insensitive_color "#ffffff40"`);
    }
    emit(3, 'textbutton "Уйти" action Return() xalign 1.0 text_size 24 text_idle_color "#c8ccd8" text_hover_color "#ffffff"');
    out.push("");
  }
  // --- экран настроек ---
  const PF = uiConf(project, "prefs", PREFS_DEFAULTS);
  if (PF.enabled) {
    const on = k => !(PF.hidden || {})[k];
    const lab = (k, d) => str(String((PF.labels || {})[k] || "").trim() || d);
    const tb = (t, act) => `textbutton ${str(t)} action ${act} text_size 24 text_idle_color "#c8ccd8" text_hover_color "#ffffff" text_selected_color "#ffd27a"`;
    const bar = v => `bar value Preference(${py(v)}) xsize int(${W} * ${winW} * 0.4) ysize 16 left_bar Solid("#ffd27a") right_bar Solid("#ffffff25") thumb None`;
    out.push("screen preferences():");
    emit(1, "tag menu");
    emit(1, PF.bg ? `add Transform(${str(PF.bg)}, xysize=(${W}, ${H}))` : "add gui.game_menu_background");
    emit(1, 'key "game_menu" action Return()');
    emit(1, "frame:");
    emit(2, `align (0.5, 0.5) xsize int(${W} * ${winW}) padding (${winPad}, ${Math.round(winPad * 0.8)})`);
    emit(2, `background ${winBg("prefs")}`);
    emit(2, "vbox:");
    emit(3, "spacing 22");
    emit(3, "hbox:");
    emit(4, "xfill True");
    emit(4, `text ${str(String(PF.title || "").trim() || "Настройки")} size 36 color "#ffd27a"`);
    emit(4, `textbutton ${str(String(PF.back || "").trim() || "Назад")} action Return() xalign 1.0 yalign 0.5 text_size 24 text_idle_color "#c8ccd8" text_hover_color "#ffffff"`);
    emit(3, 'use vne_menu_nav("preferences")');
    // переключатели
    emit(3, "hbox:");
    emit(4, "spacing 70");
    if (on("display")) {
      emit(4, "if renpy.variant(\"pc\") or renpy.variant(\"web\"):");
      emit(5, "vbox:");
      emit(6, "spacing 6");
      emit(6, `text ${lab("display", "Режим экрана")} size 24 color "#9aa0b4"`);
      emit(6, tb("Оконный", 'Preference("display", "window")'));
      emit(6, tb("Полный экран", 'Preference("display", "fullscreen")'));
    }
    if (on("skip")) {
      emit(4, "vbox:");
      emit(5, "spacing 6");
      emit(5, `text ${lab("skip", "Пропуск")} size 24 color "#9aa0b4"`);
      emit(5, tb("Весь текст", 'Preference("skip", "toggle")'));
      emit(5, tb("После выборов", 'Preference("after choices", "toggle")'));
      emit(5, tb("Переходы", 'InvertSelected(Preference("transitions", "toggle"))'));
    }
    if (on("mute")) {
      emit(4, "vbox:");
      emit(5, "spacing 6");
      emit(5, `text ${lab("mute", "Выключить звук")} size 24 color "#9aa0b4"`);
      emit(5, tb("Без звука", 'Preference("all mute", "toggle")'));
    }
    // ползунки
    const sliders = [["text", "Скорость текста", "text speed", ""], ["auto", "Скорость авточтения", "auto-forward time", ""],
      ["music", "Громкость музыки", "music volume", "config.has_music"], ["sound", "Громкость звуков", "sound volume", "config.has_sound"],
      ["voice", "Громкость голоса", "voice volume", "config.has_voice"]].filter(x => on(x[0]));
    if (sliders.length) {
      emit(3, "vbox:");
      emit(4, "spacing 12");
      for (const [k, d, pref, cond] of sliders) {
        let ind = 4;
        if (cond) { emit(4, `if ${cond}:`); ind = 5; }
        emit(ind, "hbox:");
        emit(ind + 1, "spacing 24");
        emit(ind + 1, `text ${lab(k, d)} size 22 color "#ffffff" min_width int(${W} * ${winW} * 0.3) yalign 0.5`);
        emit(ind + 1, bar(pref) + " yalign 0.5");
      }
    }
    out.push("");
  }
  // --- экраны сохранения и загрузки ---
  const SV = uiConf(project, "saves", SAVES_DEFAULTS);
  if (SV.enabled) {
    const cols = Math.max(1, Math.min(6, Math.floor(num(SV.cols, 3)))), rows = Math.max(1, Math.min(5, Math.floor(num(SV.rows, 2))));
    const pages = Math.max(1, Math.min(30, Math.floor(num(SV.pages, 9))));
    const t = (v, d) => str(String(v || "").trim() || d);
    const nav = `text_size 24 text_idle_color "#c8ccd8" text_hover_color "#ffffff" text_selected_color "#ffd27a"`;
    for (const [scr, title] of [["save", t(SV.saveTitle, "Сохранить")], ["load", t(SV.loadTitle, "Загрузить")]]) {
      out.push(`screen ${scr}():`);
      emit(1, "tag menu");
      emit(1, `use vne_file_slots(${title}, ${py(scr)})`);
      out.push("");
    }
    out.push("screen vne_file_slots(title, cur):");
    for (const l of [
      "python:",
      `    _fw, _fh = int(${W} * ${winW}), int(${H} * ${winH})`,
      `    _sw = (_fw - ${winPad * 2} - ${(cols - 1) * 16}) // ${cols}`,
      `    _sh = (_fh - ${Math.round(winPad * 1.6)} - 150 - ${(rows - 1) * 16}) // ${rows}`,
      `    _th = max(40, _sh - ${SV.showName === false ? 46 : 70})`,
      "    _pg = FileCurrentPage()",
      `    _pgname = ${t(SV.autoText, "Авто")} if _pg == "auto" else ${t(SV.quickText, "Быстрые")} if _pg == "quick" else "Страница " + str(_pg)`,
      SV.bg ? `add Transform(${str(SV.bg)}, xysize=(${W}, ${H}))` : "add gui.game_menu_background",
      'key "game_menu" action Return()',
      "frame:",
      `    align (0.5, 0.5) xysize (_fw, _fh) padding (${winPad}, ${Math.round(winPad * 0.8)})`,
      `    background ${winBg("saves")}`,
      "    vbox:",
      "        spacing 14",
      "        hbox:",
      "            xfill True",
      '            text title size 36 color "#ffd27a"',
      '            text _pgname size 24 color "#9aa0b4" xalign 0.5 yalign 0.5',
      `            textbutton ${t(SV.back, "Назад")} action Return() xalign 1.0 yalign 0.5 text_size 24 text_idle_color "#c8ccd8" text_hover_color "#ffffff"`,
      "        use vne_menu_nav(cur)",
      `        grid ${cols} ${rows}:`,
      "            spacing 16",
      `            for _i in range(${cols * rows}):`,
      "                $ _slot = _i + 1",
      "                button:",
      "                    xysize (_sw, _sh)",
      '                    background Solid("#ffffff10")',
      '                    hover_background Solid("#ffffff26")',
      '                    insensitive_background Solid("#ffffff08")',
      "                    action FileAction(_slot)",
      '                    key "save_delete" action FileDelete(_slot)',
      "                    vbox:",
      "                        spacing 4 xalign 0.5 yalign 0.5",
      '                        add Transform(FileScreenshot(_slot, empty=Solid("#00000040")), xysize=(_sw - 16, _th), fit="contain") xalign 0.5',
      `                        text FileTime(_slot, format="%d.%m.%Y  %H:%M", empty=${t(SV.empty, "Пустой слот")}) size 18 color "#ffffff" xalign 0.5`,
      ...(SV.showName === false ? [] : ['                        text FileSaveName(_slot) size 15 color "#9aa0b4" xalign 0.5']),
      ...(SV.del === false ? [] : [
        "                    if FileLoadable(_slot):",
        '                        textbutton "✕" action FileDelete(_slot) xalign 1.0 yalign 0.0 text_size 20 text_idle_color "#9aa0b4" text_hover_color "#ff8a8a"']),
      "        hbox:",
      "            xalign 0.5 spacing 14",
      `            textbutton "‹" action FilePagePrevious(max=${pages}) ${nav}`,
      ...(SV.auto === false ? [] : [`            textbutton ${t(SV.autoText, "Авто")} action FilePage("auto") ${nav}`]),
      ...(SV.quick === false ? [] : [`            textbutton ${t(SV.quickText, "Быстрые")} action FilePage("quick") ${nav}`]),
      `            for _p in range(1, ${pages + 1}):`,
      `                textbutton str(_p) action FilePage(_p) ${nav}`,
      `            textbutton "›" action FilePageNext(max=${pages}) ${nav}`,
    ]) emit(1, l);
    out.push("");
  }
  // --- «История» ---
  const HS = uiConf(project, "history", HISTORY_DEFAULTS);
  const tt = (v, d) => str(String(v || "").trim() || d);
  if (HS.enabled) {
    out.push("screen history():");
    for (const l of [
      "tag menu",
      "predict False",
      HS.bg ? `add Transform(${str(HS.bg)}, xysize=(${W}, ${H}))` : "add gui.game_menu_background",
      'key "game_menu" action Return()',
      "frame:",
      `    align (0.5, 0.5) xysize (int(${W} * ${winW}), int(${H} * ${winH})) padding (${winPad}, ${Math.round(winPad * 0.8)})`,
      `    background ${winBg("history")}`,
      "    vbox:",
      "        spacing 14",
      "        hbox:",
      "            xfill True",
      `            text ${tt(HS.title, "История")} size 36 color "#ffd27a"`,
      '            textbutton "Закрыть" action Return() xalign 1.0 yalign 0.5 text_size 24 text_idle_color "#c8ccd8" text_hover_color "#ffffff"',
      '        use vne_menu_nav("history")',
      "        viewport:",
      "            mousewheel True draggable True scrollbars \"vertical\" yinitial 1.0 vscrollbar_unscrollable \"hide\" vscrollbar_xsize 8 vscrollbar_base_bar Solid(\"#ffffff14\") vscrollbar_thumb Solid(\"#ffd27a99\")",
      "            vbox:",
      "                spacing 20 xfill True",
      "                for h in _history_list:",
      "                    vbox:",
      "                        spacing 4",
      "                        if h.who:",
      `                            text h.who substitute False size ${Math.max(10, Math.floor(num(HS.nameSize, 26)))} color ((h.who_args or {}).get("color") or "#ffd27a")`,
      `                        text h.what substitute False size ${Math.max(10, Math.floor(num(HS.size, 24)))} color "#ffffff"`,
      "                if not _history_list:",
      `                    text ${tt(HS.empty, "История пока пуста.")} size 24 color "#9aa0b4"`,
    ]) emit(1, l);
    out.push("");
  }
  // --- переходы между экранами меню (у своих экранов сохранения, настроек и истории) ---
  if (SV.enabled || PF.enabled || HS.enabled) {
    const navBtn = (scr, title, cond) => `${cond ? `if ${cond}:\n            ` : ""}textbutton ${title} action ShowMenu(${py(scr)}) selected (cur == ${py(scr)}) text_size 24 text_idle_color "#c8ccd8" text_hover_color "#ffffff" text_selected_color "#ffd27a"`;
    out.push("screen vne_menu_nav(cur):");
    emit(1, "hbox:");
    emit(2, "spacing 36");
    emit(2, navBtn("save", tt(SV.saveTitle, "Сохранить"), "not main_menu"));
    emit(2, navBtn("load", tt(SV.loadTitle, "Загрузить")));
    emit(2, navBtn("preferences", tt(PF.title, "Настройки")));
    emit(2, navBtn("history", tt(HS.title, "История"), "not main_menu"));
    out.push("");
  }
  // --- окно подтверждения ---
  const CF = uiConf(project, "confirm", CONFIRM_DEFAULTS);
  if (CF.ru !== false || Object.values(CF.texts || {}).some(v => String(v || "").trim())) {
    // окно подтверждения берёт текст из layout.*, часть экранов шаблона — из gui.*; _() — чтобы текст можно было перевести
    out.push("init 1 python:");
    for (const [k, d] of CONFIRM_TEXTS) {
      const v = String((CF.texts || {})[k] || "").trim();
      if (v || CF.ru !== false) emit(1, `${["UNKNOWN_TOKEN", "TRUST_TOKEN"].includes(k) ? "" : `layout.${k} = `}gui.${k} = _(${str(v || d)})`);
    }
    out.push("");
  }
  if (CF.enabled) {
    out.push("screen confirm(message, yes_action, no_action):");
    for (const l of [
      "modal True",
      "zorder 200",
      `add ${winDim()}`,
      "frame:",
      `    align (0.5, 0.5) xmaximum int(${W} * 0.6) padding (${Math.round(winPad * 1.4)}, ${winPad})`,
      `    background ${winBg("confirm")}`,
      "    vbox:",
      "        spacing 36 xalign 0.5",
      '        text _(message) size 30 color "#ffffff" text_align 0.5 xalign 0.5',
      "        hbox:",
      "            xalign 0.5 spacing 120",
      `            textbutton ${tt(CF.yes, "Да")} action yes_action text_size 30 text_idle_color "#c8ccd8" text_hover_color "#ffd27a"`,
      `            textbutton ${tt(CF.no, "Нет")} action no_action text_size 30 text_idle_color "#c8ccd8" text_hover_color "#ffd27a"`,
      'key "game_menu" action no_action',
    ]) emit(1, l);
    out.push("");
  }
  // --- уведомления ---
  const NF = uiConf(project, "notify", NOTIFY_DEFAULTS);
  if (NF.enabled) {
    const NP = { tl: [0, 0], tc: [0.5, 0], tr: [1, 0], bl: [0, 1], bc: [0.5, 1], br: [1, 1] }[NF.pos] || [0, 0];
    const ox = Math.floor(num(NF.offX, 30)), oy = Math.floor(num(NF.offY, 30)), nb = Math.max(0, Math.floor(num(NF.border, 16)));
    const nbg = NF.image ? `Frame(${str(NF.image)}, ${nb}, ${nb})` : `Solid(${str(hexA(wc(NF.bg, wc(WC.bg, "#1d2030")), NF.alpha === "" ? 90 : NF.alpha))})`;
    out.push("transform vne_notify_tr:");
    emit(1, "on show:");
    emit(2, "alpha 0.0");
    emit(2, "easein 0.25 alpha 1.0");
    emit(1, "on hide:");
    emit(2, "linear 0.5 alpha 0.0");
    out.push("");
    out.push("screen notify(message):");
    emit(1, "zorder 100");
    emit(1, "frame at vne_notify_tr:");
    emit(2, `xalign ${NP[0]} yalign ${NP[1]} xoffset ${NP[0] === 1 ? -ox : NP[0] === 0 ? ox : 0} yoffset ${NP[1] === 1 ? -oy : oy}`);
    emit(2, `background ${nbg}`);
    emit(2, "padding (26, 12)");
    emit(2, `text "[message!tq]" size ${Math.max(10, Math.floor(num(NF.size, 26)))} color "${wc(NF.text, wc(WC.text, "#ffffff"))}"`);
    emit(1, `timer ${Math.max(0.5, num(NF.time, 3))} action Hide("notify")`);
    out.push("");
  }
  themeLines(winFrom);
  // --- нижнее меню ---
  const QM = uiConf(project, "qm", QM_DEFAULTS);
  if (QM.enabled) {
    const its = QM_ITEMS.filter(([k]) => !(QM.hidden || {})[k]);
    const QP = { bottom: "xalign 0.5 yalign 1.0", top: "xalign 0.5 yalign 0.0", bottomright: "xalign 1.0 yalign 1.0", right: "xalign 1.0 yalign 0.5", left: "xalign 0.0 yalign 0.5" }[QM.pos] || "xalign 0.5 yalign 1.0";
    const vert = QM.pos === "right" || QM.pos === "left";
    const qc = (k, d) => /^#[0-9a-f]{6}$/i.test(QM[k] || "") ? QM[k] : d;
    const tp = `${String(QM.size).trim() ? `text_size ${Math.max(8, Math.floor(num(QM.size)))} ` : ""}text_idle_color "${qc("color", "#888888")}" text_hover_color "${qc("hover", "#ffffff")}" text_selected_color "${wc(WC.accent, "#ffd27a")}" text_insensitive_color "${qc("color", "#888888")}66"`;
    out.push("screen quick_menu():");
    emit(1, "zorder 100");
    emit(1, "if quick_menu:");
    emit(2, "frame:");
    emit(3, QP);
    emit(3, num(QM.alpha) > 0 ? `background Solid(${str(hexA(qc("bg", "#000000"), QM.alpha))})` : "background None");
    emit(3, "padding (20, 6)");
    emit(3, vert ? "vbox:" : "hbox:");
    emit(4, 'style_prefix "quick"');
    emit(4, `spacing ${Math.max(0, Math.floor(num(QM.spacing, 24)))}`);
    for (const [k, d, act] of its) emit(4, `textbutton ${tt((QM.labels || {})[k], d)} action ${act} ${tp}`);
    out.push("");
  }


  // --- выбор на время: обычный экран выбора + полоса времени; по истечении — скрытый вариант «__vne_to» ---
  if (scenes.some(s => (s.lines || []).some(l => l.type === "choice" && num(l.timer) > 0))) {
    const CT = uiConf(project, "ctimer", CTIMER_DEFAULTS);
    const cc = (k) => /^#[0-9a-f]{6}$/i.test(CT[k] || "") ? CT[k] : CTIMER_DEFAULTS[k];
    out.push("screen vne_tchoice(items, t=5.0):");
    emit(1, '$ vne_vis = [i for i in items if i.caption != "__vne_to"]');
    emit(1, '$ vne_to = [i for i in items if i.caption == "__vne_to"]');
    emit(1, "use choice(vne_vis)");
    emit(1, "if vne_to:");
    emit(2, "timer t action vne_to[0].action");
    emit(1, "bar:");
    emit(2, "value AnimatedValue(0, t, t, t)");
    emit(2, `xalign 0.5 ypos int(${H} * ${(Math.max(0, Math.min(95, num(CT.y, 22))) / 100).toFixed(3)}) xsize int(${W} * ${(Math.max(5, Math.min(100, num(CT.width, 40))) / 100).toFixed(3)}) ysize ${Math.max(2, Math.floor(num(CT.height, 10)))}`);
    emit(2, `left_bar Solid("${cc("color")}") right_bar Solid("${hexA(cc("bg"), CT.alpha === "" ? 50 : CT.alpha)}") thumb None`);
    out.push("");
  }

  // --- мини-игры: экраны подключаются, только если в сюжете есть команда «Мини-игра» ---
  const rolls = allLines.flatMap(l => l.type === "roll" ? [l] : l.type === "choice" ? (l.options || []).map(o => o.roll).filter(Boolean) : []);
  const rollUsed = rolls.length > 0, giftUsed = allLines.some(l => l.type === "gift" && chars.some(c => c.id === l.char));
  // бросок: итог в vne_won, точнее — в vne_rl_res (2 и -1 — критические)
  const rollCall = r => ["$ vne_mg_begin()", `call screen vne_mg_roll(${rolls.indexOf(r)}, snd=${r.sound === false ? "False" : "True"}, bg=${r.bg ? py(r.bg) : "None"})`, "$ vne_mg_end()", "$ vne_rl_res = _return", "$ vne_won = _return > 0"];
  const mgOn = allLines.some(l => l.type === "game") || rollUsed || giftUsed;
  let mgSkipSfx = () => "";
  if (mgOn) {
    out.push("default vne_won = False");
    out.push("");
    const MG = uiConf(project, "mg", MG_DEFAULTS), mc = (k) => /^#[0-9a-f]{6}$/i.test(MG[k] || "") ? MG[k] : MG_DEFAULTS[k];
    const mgFrom = out.length;
    const ownKinds = MG_LOOK_KINDS.map(([k]) => k).filter(k => ((MG.kinds || {})[k] || {}).own);
    const skipSfx = l => { const k = l.kind === "puzzle" && l.mode === "torn" ? "torn" : l.kind || "code"; return ownKinds.includes(k) ? "_" + k : ""; };
    mgSkipSfx = skipSfx;
  const mgFonts = [], mgFont = f => { if (!mgFonts.includes(f)) mgFonts.push(f); return "vne_mg_f" + mgFonts.indexOf(f); };
    const mgStyles = (sfx, M) => {
      const c = k => /^#[0-9a-f]{6}$/i.test(M[k] || "") ? M[k] : MG_DEFAULTS[k];
      const bB = Math.max(0, Math.floor(num(M.btnBorder, 12)));
      const bImg = (img, col) => img ? `Frame(${str(img)}, ${bB}, ${bB})` : `Solid("${col}")`;
      out.push(`style vne_mg_btn${sfx} is button:`);
      emit(1, `background ${bImg(M.btnImage, c("btn"))}`); emit(1, `hover_background ${bImg(M.btnHoverImage || M.btnImage, c("btnHover"))}`);
      emit(1, `insensitive_background ${M.btnImage ? `Transform(Frame(${str(M.btnImage)}, ${bB}, ${bB}), alpha=0.5)` : `Solid("${c("btnOff")}")`}`);
      emit(1, "padding (22, 10)");
      out.push(`style vne_mg_btn${sfx}_text is button_text:`);
      emit(1, `idle_color "${c("btnText")}"`); emit(1, `hover_color "${c("btnTextHover")}"`); emit(1, `insensitive_color "${c("btnOffText")}"`); if (M.font) emit(1, `font ${mgFont(M.font)}`); emit(1, `size ${Math.max(10, Math.floor(num(M.btnSize, 28)))}`); emit(1, "xalign 0.5"); emit(1, "yalign 0.5");
      out.push(`style vne_mg_key${sfx} is vne_mg_btn${sfx}:`);
      emit(1, "xysize (96, 72)");
      out.push(`style vne_mg_key${sfx}_text is vne_mg_btn${sfx}_text:`);
      emit(1, "size 34");
    };
    mgStyles("", MG);
    for (const k of ownKinds) mgStyles("_" + k, mgLook(MG, k));
    const mgStyleEnd = out.length;
    out.push("");
    out.push("init python:");
    for (const l of [
      "def vne_mg_begin():",
      "    renpy.store.vne_in_mg = True",
      "    renpy.store._vne_qm = getattr(renpy.store, 'quick_menu', True)",
      "    renpy.store.quick_menu = False",
      ...(MG.appear ? [`    renpy.transition(${MG.appear === "black" ? "Fade(0.25, 0.0, 0.35)" : "Dissolve(0.35)"})`] : []),
      "def vne_mg_end():",
      ...(MG.appear ? [`    renpy.transition(${MG.appear === "black" ? "Fade(0.25, 0.0, 0.35)" : "Dissolve(0.35)"})`] : []),
      "    renpy.store.vne_in_mg = False",
      "    renpy.store.quick_menu = getattr(renpy.store, '_vne_qm', True)",
      "def vne_pz_state(cols, rows, mode):",
      "    n = cols * rows",
      "    st = {'order': list(range(n)), 'sel': -1, 'mode': mode, 'cols': cols}",
      "    if mode == 'slide':",
      "        o, e = st['order'], n - 1",
      "        while o == list(range(n)):",
      "            for _i in range(n * 30):",
      "                c, r = e % cols, e // cols",
      "                opts = []",
      "                if c > 0: opts.append(e - 1)",
      "                if c < cols - 1: opts.append(e + 1)",
      "                if r > 0: opts.append(e - cols)",
      "                if r < rows - 1: opts.append(e + cols)",
      "                p = renpy.random.choice(opts)",
      "                o[e], o[p] = o[p], o[e]",
      "                e = p",
      "    else:",
      "        while st['order'] == list(range(n)):",
      "            renpy.random.shuffle(st['order'])",
      "    return st",
      "def vne_pz_click(st, i):",
      "    o, m, cols = st['order'], st['mode'], st['cols']",
      "    if m == 'slide':",
      "        e = o.index(len(o) - 1)",
      "        if (abs(e - i) == 1 and e // cols == i // cols) or abs(e - i) == cols:",
      "            o[e], o[i] = o[i], o[e]",
      "    else:",
      "        s = st['sel']",
      "        if s < 0: st['sel'] = i",
      "        elif s == i: st['sel'] = -1",
      "        else:",
      "            o[s], o[i] = o[i], o[s]",
      "            st['sel'] = -1",
      "    renpy.restart_interaction()",
      "# порванный пазл: куски — отдельные картинки, игрок перетаскивает их на место",
      "def vne_tp_geom(pieces, aspect):",
      `    sw, sh = ${W}, ${H}`,
      "    bh = int(sh * 0.62)",
      "    bw = int(bh * aspect)",
      "    if bw > int(sw * 0.62):",
      "        bw = int(sw * 0.62)",
      "        bh = int(bw / aspect)",
      "    ox, oy = (sw - bw) // 2, int(sh * 0.54) - bh // 2",
      "    tg = [(ox + int(p[1] * bw), oy + int(p[2] * bh)) for p in pieces]",
      "    sz = [(max(1, int(p[3] * bw)), max(1, int(p[4] * bh))) for p in pieces]",
      "    return bw, bh, ox, oy, tg, sz",
      "def vne_tp_state(pieces, aspect):",
      `    sw, sh = ${W}, ${H}`,
      "    bw, bh, ox, oy, tg, sz = vne_tp_geom(pieces, aspect)",
      "    pos, rects = {}, []",
      "    order = list(range(len(sz)))",
      "    renpy.random.shuffle(order)",
      "    for i in order:",
      "        w, h = sz[i]",
      "        # разбросать так, чтобы куски меньше лежали друг на друге и не попадали сразу на своё место",
      "        best = None",
      "        for _try in range(60):",
      "            x = renpy.random.randint(10, max(10, sw - w - 10))",
      "            y = renpy.random.randint(int(sh * 0.1), max(int(sh * 0.1), sh - h - 10))",
      "            over = sum(max(0, min(x + w, rx + rw) - max(x, rx)) * max(0, min(y + h, ry + rh) - max(y, ry)) for rx, ry, rw, rh in rects)",
      "            if abs(x - tg[i][0]) + abs(y - tg[i][1]) < (w + h) // 2:",
      "                over += w * h",
      "            if best is None or over < best[0]:",
      "                best = (over, x, y)",
      "            if over == 0:",
      "                break",
      "        pos[i] = (best[1], best[2])",
      "        rects.append((best[1], best[2], w, h))",
      "    return {'pos': pos, 'done': [], 'tol': max(24, int(sw * 0.022))}",
      "def vne_tp_drop(st, tg, drags, drop):",
      "    d = drags[0]",
      "    i = int(d.drag_name)",
      "    tx, ty = tg[i]",
      "    if abs(d.x - tx) <= st['tol'] and abs(d.y - ty) <= st['tol']:",
      "        st['done'].append(i)",
      "        st['pos'][i] = (tx, ty)",
      "    else:",
      "        st['pos'][i] = (d.x, d.y)",
      "    renpy.restart_interaction()",
      "    return None",
      "# трубы и провода: маска выходов куска N=1 E=2 S=4 W=8, поворот по часовой",
      "def vne_pp_mask(st, i):",
      "    m = st['base'][i]",
      "    for _k in range(st['rot'][i]):",
      "        m = ((m << 1) | (m >> 3)) & 15",
      "    return m",
      "def vne_pp_flow(st):",
      "    cols, rows = st['cols'], st['rows']",
      "    s = st['rs'] * cols",
      "    if not vne_pp_mask(st, s) & 8:",
      "        return set()",
      "    seen, todo = {s}, [s]",
      "    while todo:",
      "        i = todo.pop()",
      "        m = vne_pp_mask(st, i)",
      "        r, c = divmod(i, cols)",
      "        for bit, dr, dc, back in ((1, -1, 0, 4), (2, 0, 1, 8), (4, 1, 0, 1), (8, 0, -1, 2)):",
      "            rr, cc = r + dr, c + dc",
      "            if m & bit and 0 <= rr < rows and 0 <= cc < cols:",
      "                j = rr * cols + cc",
      "                if j not in seen and vne_pp_mask(st, j) & back:",
      "                    seen.add(j)",
      "                    todo.append(j)",
      "    return seen",
      "def vne_pp_done(st, flow=None):",
      "    flow = vne_pp_flow(st) if flow is None else flow",
      "    return st['end'] in flow and bool(vne_pp_mask(st, st['end']) & 2)",
      "def vne_pp_new(cols, rows):",
      "    R = renpy.random",
      "    def nb(p):",
      "        r, c = p",
      "        out = [(y, x) for y, x in ((r - 1, c), (r, c + 1), (r + 1, c), (r, c - 1)) if 0 <= y < rows and 0 <= x < cols]",
      "        R.shuffle(out)",
      "        return out",
      "    # случайный путь от левого края к правому (поиск в глубину) — поле всегда решаемо",
      "    start = (R.randint(0, rows - 1), 0)",
      "    seen, stack = {start}, [[start, nb(start)]]",
      "    while stack and stack[-1][0][1] != cols - 1:",
      "        top = stack[-1]",
      "        if not top[1]:",
      "            stack.pop()",
      "            continue",
      "        n = top[1].pop()",
      "        if n not in seen:",
      "            seen.add(n)",
      "            stack.append([n, nb(n)])",
      "    path = [x[0] for x in stack]",
      "    def d(a, b):",
      "        return 1 if b[0] < a[0] else 2 if b[1] > a[1] else 4 if b[0] > a[0] else 8",
      "    base = [0] * (cols * rows)",
      "    for k, p in enumerate(path):",
      "        base[p[0] * cols + p[1]] = (d(p, path[k - 1]) if k else 8) | (d(p, path[k + 1]) if k < len(path) - 1 else 2)",
      "    onpath = set(p[0] * cols + p[1] for p in path)",
      "    for i in range(cols * rows):",
      "        if i not in onpath:",
      "            base[i] = R.choice((5, 3, 3, 7, 5))",
      "    st = {'cols': cols, 'rows': rows, 'base': base, 'rot': [0] * (cols * rows), 'rs': start[0], 'end': path[-1][0] * cols + cols - 1, 're': path[-1][0]}",
      "    while vne_pp_done(st):",
      "        st['rot'] = [R.randint(0, 3) for _i in range(cols * rows)]",
      "    return st",
      "VNE_PP_BASE = (('straight', 5), ('corner', 6), ('tee', 14))",
      "def vne_pp_kind(m):",
      "    for k, b in VNE_PP_BASE:",
      "        x = b",
      "        for r in range(4):",
      "            if x == m:",
      "                return k, r",
      "            x = ((x << 1) | (x >> 3)) & 15",
      "    return None, 0",
      "def vne_pp_piece(sk, m, on, s):",
      "    k, r = vne_pp_kind(m)",
      "    img = k and (sk.get(k + 'On') if on else None) or (k and sk.get(k))",
      "    if not img:",
      "        return None",
      "    return Transform(img, xysize=(s, s), rotate=r * 90, rotate_pad=False)",
      "def vne_pp_click(st, i):",
      "    st['rot'][i] = (st['rot'][i] + 1) % 4",
      "    renpy.restart_interaction()",
      "def vne_search_take(k):",
      "    if k: vne_give(k, 1)",
      "def vne_bd_click(st, i, links):",
      "    s = st['sel']",
      "    if s < 0: st['sel'] = i",
      "    elif s == i: st['sel'] = -1",
      "    else:",
      "        p = (min(s, i), max(s, i))",
      "        if p in links:",
      "            if p not in st['done']: st['done'].append(p)",
      "        else:",
      "            st['bad'] = p",
      "            st['errs'] += 1",
      "        st['sel'] = -1",
      "    renpy.restart_interaction()",
      "def vne_bd_clear(st):",
      "    st['bad'] = None",
      "    renpy.restart_interaction()",
      "def vne_thread(x1, y1, x2, y2, color, w=5):",
      "    import math",
      "    ln = max(1, int(math.hypot(x2 - x1, y2 - y1)))",
      "    ang = math.degrees(math.atan2(y2 - y1, x2 - x1))",
      "    return Transform(Solid(color, xysize=(ln, w)), rotate=ang, rotate_pad=False, anchor=(0.5, 0.5), pos=(int((x1 + x2) / 2), int((y1 + y2) / 2)))",
      "def vne_pz_done(st):",
      "    return st['order'] == list(range(len(st['order'])))",
      "def vne_pz_piece(img, bw, bh, cols, rows, k):",
      "    pw, ph = bw // cols, bh // rows",
      "    return Crop(((k % cols) * pw, (k // cols) * ph, pw, ph), Transform(img, xysize=(bw, bh)))",
    ]) emit(1, l);
    out.push("");
    // общая шапка: заголовок, таймер, счётчик
    out.push('screen vne_mg_top(title="", t=None, extra="", tc="@TC@", ts=@TS@, tx="@TX@", tb="@TB@"):');
    emit(1, "if title:");
    emit(2, 'text title size ts color tc xalign 0.5 ypos 0.03 outlines [(2, "#000000aa", 0, 0)]');
    emit(1, "if t is not None:");
    emit(2, 'text ("Время: %d" % t) size 30 color (tb if t <= 10 else tx) xalign 0.03 ypos 0.03 outlines [(2, "#000000aa", 0, 0)]');
    emit(1, "if extra:");
    emit(2, 'text extra size 30 color tx xalign 0.97 ypos 0.03 outlines [(2, "#000000aa", 0, 0)]');
    out.push("");
    // кодовый замок
    out.push('screen vne_mg_code(code, hint="", tries=0, title="", cancel=True, bg=None):');
    for (const l of [
      "modal True", "zorder 150",
      'default entered = ""', "default left = tries", 'default msg = ""', "default opened = False",
      '$ ok = If(entered == code, [SetScreenVariable("opened", True), SetScreenVariable("msg", "")], If(tries and left <= 1, Return(False), [SetScreenVariable("entered", ""), SetScreenVariable("left", left - 1), SetScreenVariable("msg", "Неверный код")]))',
      "if bg:", `    add Transform(bg, xysize=(${W}, ${H}))`,
      'add Solid("#000000aa")',
      "use vne_mg_top(title)",
      "frame:",
      "    xalign 0.5 yalign 0.55 padding (36, 28)",
      '    background Solid("#1e2026f2")',
      "    vbox:",
      "        spacing 14",
      "        if hint:",
      '            text hint size 24 color "#c8ccd8" xalign 0.5 text_align 0.5 xmaximum 440',
      "        frame:",
      "            xalign 0.5 xsize 340 padding (16, 8)",
      '            background Solid("#0b0c10")',
      '            text " ".join(list(entered) + ["_"] * (len(code) - len(entered))) size 48 color ("#7affb0" if opened else "#ffd27a") xalign 0.5',
      '        text ("Открыто!" if opened else msg if msg else ("Попыток: %d" % left) if tries else " ") size 22 color ("#7affb0" if opened else "#ff7a7a" if msg else "#8a8fa0") xalign 0.5',
      "        grid 3 4:",
      "            spacing 10 xalign 0.5",
      '            for d in "123456789":',
      '                textbutton d style "vne_mg_key" action [SetScreenVariable("entered", (entered + d)[:len(code)]), SetScreenVariable("msg", "")] sensitive not opened',
      '            textbutton "←" style "vne_mg_key" action SetScreenVariable("entered", entered[:-1]) sensitive not opened',
      '            textbutton "0" style "vne_mg_key" action [SetScreenVariable("entered", (entered + "0")[:len(code)]), SetScreenVariable("msg", "")] sensitive not opened',
      '            textbutton "OK" style "vne_mg_key" action ok sensitive (entered != "" and not opened)',
      "if not opened:",
      '    for d in "0123456789":',
      '        key ("K_" + d) action [SetScreenVariable("entered", (entered + d)[:len(code)]), SetScreenVariable("msg", "")]',
      '        key ("K_KP" + d) action [SetScreenVariable("entered", (entered + d)[:len(code)]), SetScreenVariable("msg", "")]',
      '    key "K_BACKSPACE" action SetScreenVariable("entered", entered[:-1])',
      '    key "K_RETURN" action ok',
      '    key "K_KP_ENTER" action ok',
      "if opened:", "    timer 0.9 action Return(True)",
      "if cancel and not opened:", '    textbutton "Уйти" style "vne_mg_btn" action Return(False) xalign 0.97 yalign 0.96',
    ]) emit(1, l);
    out.push("");
    // области произвольной формы: точки контура в долях рамки
    const mgCmds = scenes.flatMap(s => (s.lines || []).filter(l => l.type === "game"));
    const polyFind = mgCmds.some(l => l.kind === "find" && (l.objs || []).some(zonePoly)), polySearch = mgCmds.some(l => l.kind === "search" && (l.objs || []).some(zonePoly));
    if (polyFind || polySearch || mgCmds.some(l => l.kind === "touch")) {
      out.push(...String.raw`
init python:
    class VNEPolyMask(object):
        # попадает ли точка внутрь контура
        def __init__(self, pts, w, h):
            self.pts = [(x * w, y * h) for x, y in pts]
        def __eq__(self, o):
            return isinstance(o, VNEPolyMask) and self.pts == o.pts
        def __call__(self, x, y):
            r, p = False, self.pts
            for i in range(len(p)):
                (ax, ay), (bx, by) = p[i], p[i - 1]
                if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax: r = not r
            return r
    class VNEPolyShape(renpy.Displayable):
        def __init__(self, pts, color, **kw):
            super(VNEPolyShape, self).__init__(**kw)
            self.pts, self.color = pts, color
        def render(self, w, h, st, at):
            rv = renpy.Render(int(w), int(h))
            rv.canvas().polygon(Color(self.color), [(x * w, y * h) for x, y in self.pts])
            return rv
    def VNEPoly(pts, color):
        # непрозрачность — отдельно от цвета
        return Transform(VNEPolyShape(pts, color[:7]), alpha=int(color[7:9] or "ff", 16) / 255.0)`.split("\n").slice(1));
      out.push("");
    }
    const lit = mgCmds.some(l => (l.kind === "find" || l.kind === "search") && l.light);
    const litLines = lit ? ["if light:", "    add Transform(VNELight(lst, sh * light[0]), alpha=light[1])"] : [];
    // поиск предметов: objs = [(имя, x, y, w, h, картинка или None)] в долях экрана
    out.push(`screen vne_mg_find(bg, objs, limit=0, title="", cancel=True, showlist=True${lit ? ", light=None" : ""}):`);
    for (const l of [
      "modal True", "zorder 150",
      ...(lit ? ["default lst = {'pos': None, 'down': None, 'lit': False}"] : []),
      "default found = []", "default t = limit",
      `$ sw, sh = ${W}, ${H}`,
      "$ done = len(found) >= len(objs)",
      "add Transform(bg, xysize=(sw, sh))",
      "for i, o in enumerate(objs):",
      "    $ ox, oy, ow, oh = int(o[1] * sw), int(o[2] * sh), max(10, int(o[3] * sw)), max(10, int(o[4] * sh))",
      "    if i in found:",
      "        if not o[5]:",
      ...(polyFind ? ["            if len(o) > 6:", '                add VNEPoly(o[6], "#7affb050") pos (ox, oy) xysize (ow, oh)', "            else:", '                add Solid("#7affb050", xysize=(ow, oh)) pos (ox, oy)'] : [
      '            add Solid("#7affb050", xysize=(ow, oh)) pos (ox, oy)']),
      "    else:",
      "        button:",
      "            pos (ox, oy) xysize (ow, oh)",
      "            background None",
      ...(polyFind ? ["            focus_mask (VNEPolyMask(o[6], ow, oh) if len(o) > 6 else None)", "            padding (0, 0)", '            hover_foreground (VNEPoly(o[6], "#ffffff10") if len(o) > 6 else Solid("#ffffff10"))'] : [
      '            hover_foreground Solid("#ffffff10")']),
      '            action SetScreenVariable("found", found + [i])',
      "            if o[5]:",
      '                add Transform(o[5], fit="contain", xysize=(ow, oh)) align (0.5, 0.5)',
      "            else:",
      "                null",
      ...litLines,
      'use vne_mg_top(title, t if limit and not done else None, "" if showlist else "Найдено: %d / %d" % (len(found), len(objs)))',
      "if showlist:",
      "    frame:",
      "        xalign 0.5 yalign 0.985 padding (22, 10)",
      '        background Solid("#000000b0")',
      "        hbox:",
      "            spacing 28 box_wrap True xmaximum int(sw * 0.9)",
      "            for i, o in enumerate(objs):",
      '                text (("{s}" + o[0] + "{/s}") if i in found else o[0]) size 26 color ("#7affb0" if i in found else "#ffffff")',
      "if limit and not done:",
      '    timer 1.0 repeat True action If(t > 1, SetScreenVariable("t", t - 1), Return(False))',
      "if done:", "    timer 0.8 action Return(True)",
      "if cancel and not done:", '    textbutton "Уйти" style "vne_mg_btn" action Return(False) xalign 0.97 yalign (0.88 if showlist else 0.96)',
    ]) emit(1, l);
    out.push("");
    // обыск: objs = [(имя, x, y, w, h, картинка, текст, предмет[, главное])]
    // главное место: как только все главные найдены — обыск окончен (победа), остальное больше не осматривается
    out.push(`screen vne_mg_search(bg, objs, title="", cancel=True, glow=True${lit ? ", light=None" : ""}):`);
    for (const l of [
      "modal True", "zorder 150",
      ...(lit ? ["default lst = {'pos': None, 'down': None, 'lit': False}"] : []),
      "default found = []", 'default msg = ""',
      `$ sw, sh = ${W}, ${H}`,
      "$ keys = [i for i, o in enumerate(objs) if len(o) > 8 and o[8]]",
      "$ done = all(i in found for i in keys) if keys else len(found) >= len(objs)",
      "$ over = bool(keys) and done",
      "add Transform(bg, xysize=(sw, sh))",
      "for i, o in enumerate(objs):",
      "    $ ox, oy, ow, oh = int(o[1] * sw), int(o[2] * sh), max(10, int(o[3] * sw)), max(10, int(o[4] * sh))",
      "    button:",
      "        pos (ox, oy) xysize (ow, oh)",
      "        background None",
      ...(polySearch ? ["        focus_mask (VNEPolyMask(o[9], ow, oh) if len(o) > 9 else None)", "        padding (0, 0)", '        hover_foreground ((VNEPoly(o[9], "#ffffff22") if len(o) > 9 else Solid("#ffffff22")) if glow and i not in found and not over else None)'] : [
      '        hover_foreground (Solid("#ffffff22") if glow and i not in found and not over else None)']),
      '        action If(over, NullAction(), [SetScreenVariable("msg", o[6] or o[0]), If(i in found, NullAction(), [SetScreenVariable("found", found + [i]), Function(vne_search_take, o[7])])])',
      "        if o[5] and not (i in found and o[7]):",
      '            add Transform(o[5], fit="contain", xysize=(ow, oh)) align (0.5, 0.5)',
      "        else:",
      "            null",
      ...litLines,
      'use vne_mg_top(title, None, "Осмотрено: %d / %d" % (len(found), len(objs)))',
      "if over:",
      "    button:",
      "        xysize (sw, sh) background None",
      "        action Return(True)",
      "if msg:",
      "    frame:",
      "        xalign 0.42 yalign 0.96 padding (26, 14) xmaximum int(sw * 0.62)",
      '        background Solid("#000000c8")',
      '        text msg size 28 color "#ffffff"',
      "if done or cancel:",
      '    textbutton "Закончить обыск" style "vne_mg_btn" action Return(done) xalign 0.98 yalign 0.96',
    ]) emit(1, l);
    out.push("");
    // предъявить улику: выбрать предмет из сумки
    out.push('screen vne_mg_present(right, title="", tries=0, wrong="", cancel=True):');
    for (const l of [
      "modal True", "zorder 150",
      "default left = tries", 'default msg = ""', "default ok = False",
      "$ have = [k for k in VNE_ITEMS if vne_inv.get(k, 0) > 0]",
      'add Solid("#000000c0")',
      "use vne_mg_top(title)",
      "frame:",
      `    xalign 0.5 yalign 0.5 padding (30, 24) xmaximum int(${W} * 0.84)`,
      '    background Solid("#1e2026f2")',
      "    vbox:",
      "        spacing 16",
      "        if not have:",
      '            text "В сумке пусто — предъявить нечего." size 26 color "#c8ccd8" xalign 0.5',
      "        hbox:",
      `            box_wrap True spacing 14 xalign 0.5 xmaximum int(${W} * 0.8)`,
      "            for k in have:",
      "                $ nm, ic, ds = VNE_ITEMS[k]",
      "                button:",
      "                    xysize (180, 200) padding (8, 10)",
      '                    background (Solid("#3a6b4a") if ok and k in right else Solid("#2a2d38"))',
      '                    hover_background Solid("#3d4256")',
      '                    action If(k in right, [SetScreenVariable("ok", True), SetScreenVariable("msg", "")], If(tries and left <= 1, Return(False), [SetScreenVariable("left", left - 1), SetScreenVariable("msg", wrong or "Это здесь ни при чём.")]))',
      "                    sensitive not ok",
      "                    has vbox",
      "                    spacing 8 xalign 0.5 yalign 0.5",
      "                    if ic:",
      '                        add Transform(ic, xysize=(120, 120), fit="contain") xalign 0.5',
      "                    else:",
      "                        null height 120",
      '                    text nm size 22 color "#ffffff" xalign 0.5 text_align 0.5 xmaximum 164',
      '        text ("Верно!" if ok else msg if msg else ("Попыток: %d" % left) if tries else "Выберите улику") size 24 color ("#7affb0" if ok else "#ff7a7a" if msg else "#8a8fa0") xalign 0.5',
      "if ok:", "    timer 0.9 action Return(True)",
      "if (cancel or not have) and not ok:", '    textbutton "Уйти" style "vne_mg_btn" action Return(False) xalign 0.97 yalign 0.96',
    ]) emit(1, l);
    out.push("");
    // доска улик: cards = [(текст, картинка, x, y)] — центры в долях экрана, links = [(a, b)] при a < b
    out.push('screen vne_mg_board(cards, links, title="", mistakes=0, cancel=True, bg=None):');
    for (const l of [
      "modal True", "zorder 150",
      "default st = {'sel': -1, 'done': [], 'bad': None, 'errs': 0}",
      "python:",
      `    sw, sh = ${W}, ${H}`,
      "    cw, ch = int(sw * 0.15), int(sh * 0.2)",
      "    pins = [(int(c[2] * sw), int(c[3] * sh) - int(ch * 0.42)) for c in cards]",
      "    fin = len(st['done']) >= len(links)",
      "    lost = mistakes and st['errs'] >= mistakes",
      "if bg:", "    add Transform(bg, xysize=(sw, sh))",
      "else:", '    add Solid("#6b4c33")',
      "for i, c in enumerate(cards):",
      "    button:",
      "        anchor (0.5, 0.5) pos (int(c[2] * sw), int(c[3] * sh)) xysize (cw, ch) padding (10, 14)",
      '        background (Solid("#ffd27a") if st["sel"] == i else Solid("#f3ead2"))',
      '        hover_background (Solid("#ffd27a") if st["sel"] == i else Solid("#fff8e4"))',
      "        action Function(vne_bd_click, st, i, links)",
      "        sensitive not (fin or lost)",
      "        has vbox",
      "        xalign 0.5 yalign 0.5 spacing 4",
      "        if c[1]:",
      '            add Transform(c[1], xysize=(cw - 24, int(ch * 0.5)), fit="contain") xalign 0.5',
      '        text c[0] size 20 color "#2b2b2b" xalign 0.5 text_align 0.5 xmaximum cw - 20',
      "for a, b in st['done']:",
      '    add vne_thread(pins[a][0], pins[a][1], pins[b][0], pins[b][1], "#d33a2c")',
      "if st['bad']:",
      '    add vne_thread(pins[st["bad"][0]][0], pins[st["bad"][0]][1], pins[st["bad"][1]][0], pins[st["bad"][1]][1], "#ff9a9a99")',
      "    timer 0.6 action Function(vne_bd_clear, st)",
      "for x, y in pins:",
      '    add Solid("#b52a1f", xysize=(14, 14)) anchor (0.5, 0.5) pos (x, y)',
      'use vne_mg_top(title, None, "Связей: %d / %d" % (len(st["done"]), len(links)) + ("   Ошибок: %d / %d" % (st["errs"], mistakes) if mistakes else ""))',
      "if fin:", "    timer 1.2 action Return(True)",
      "elif lost:", "    timer 0.8 action Return(False)",
      "if cancel and not (fin or lost):", '    textbutton "Уйти" style "vne_mg_btn" action Return(False) xalign 0.97 yalign 0.96',
    ]) emit(1, l);
    out.push("");
    // порванный пазл: pieces = [(файл куска, x, y, w, h)] — рамка куска в долях картинки
    out.push('screen vne_mg_torn(pieces, aspect=1.5, limit=0, title="", cancel=True, hint=True):');
    for (const l of [
      "modal True", "zorder 150",
      "default st = vne_tp_state(pieces, aspect)", "default t = limit",
      "python:",
      "    bw, bh, ox, oy, tg, sz = vne_tp_geom(pieces, aspect)",
      "    done = len(st['done']) >= len(pieces)",
      'add Solid("#15161cf4")',
      'add Solid("#0b0c10", xysize=(bw, bh)) pos (ox, oy)',
      "if hint:",
      "    for i, p in enumerate(pieces):",
      "        add Transform(p[0], xysize=sz[i], alpha=0.13) pos tg[i]",
      "for i in st['done']:",
      "    add Transform(pieces[i][0], xysize=sz[i]) pos tg[i]",
      "if not done:",
      "    for i, p in enumerate(pieces):",
      "        if i not in st['done']:",
      "            drag:",
      "                drag_name str(i)",
      "                pos st['pos'][i]",
      "                focus_mask True",
      "                drag_raise True",
      "                dragged renpy.curry(vne_tp_drop)(st, tg)",
      "                add Transform(p[0], xysize=sz[i])",
      'use vne_mg_top(title, t if limit and not done else None, "Собрано: %d / %d" % (len(st["done"]), len(pieces)))',
      "if limit and not done:",
      '    timer 1.0 repeat True action If(t > 1, SetScreenVariable("t", t - 1), Return(False))',
      "if done:", "    timer 1.2 action Return(True)",
      "if cancel and not done:", '    textbutton "Уйти" style "vne_mg_btn" action Return(False) xalign 0.97 yalign 0.96',
    ]) emit(1, l);
    out.push("");
    // трубы и провода: свои спрайты из «Интерфейс → Мини-игры»
    const PS = uiConf(project, "pipes", PIPE_DEFAULTS);
    const skin = t => { const o = PS[t] || {}; return `{${PIPE_SLOTS.map(([k]) => k).filter(k => String(o[k] || "").trim()).map(k => `${py(k)}: ${str(o[k])}`).join(", ")}}`; };
    out.push(`define VNE_PP_SKIN = {"pipes": ${skin("pipes")}, "wires": ${skin("wires")}}`);
    out.push(`define VNE_PP_BORDER = {"pipes": ${Math.max(0, Math.floor(num((PS.pipes || {}).boardBorder, 40)))}, "wires": ${Math.max(0, Math.floor(num((PS.wires || {}).boardBorder, 40)))}}`);
    out.push("");
    out.push('screen vne_mg_pipes(cols=5, rows=4, theme="pipes", limit=0, title="", cancel=True):');
    for (const l of [
      "modal True", "zorder 150",
      "default st = vne_pp_new(cols, rows)", "default t = limit",
      "python:",
      `    ts = min(int(${H} * 0.64) // rows, int(${W} * 0.66) // cols)`,
      "    sk = VNE_PP_SKIN.get(theme, {})",
      "    pieces = any(k in sk for k in ('straight', 'corner', 'tee'))",
      "    s = ts if pieces else ts - 4",
      "    gw, gh = ts * cols, ts * rows",
      `    ox, oy = (${W} - gw) // 2, int(${H} * 0.55) - gh // 2`,
      "    flow = vne_pp_flow(st)",
      "    done = vne_pp_done(st, flow)",
      "    wires = theme == 'wires'",
      "    pw = max(4, int(s * (0.12 if wires else 0.3)))",
      '    c_on = "#ffd24a" if wires else "#4fb3ff"',
      '    c_off = "#6b6b6b" if wires else "#7d8799"',
      "    a, h2 = (s - pw) // 2, s // 2",
      "    bm = int(ts * 0.45)",
      'add Solid("#15161cf4")',
      "if 'board' in sk:",
      "    add Frame(Transform(sk['board'], zoom=bm / float(max(1, VNE_PP_BORDER.get(theme, 40)))), bm, bm) pos (ox - bm, oy - bm) xysize (gw + bm * 2, gh + bm * 2)",
      "else:",
      '    add Solid("#0b0c10", xysize=(gw + 8, gh + 8)) pos (ox - 6, oy - 6)',
      "for i in range(cols * rows):",
      "    $ m = vne_pp_mask(st, i)",
      "    $ col = c_on if i in flow else c_off",
      "    $ pc = vne_pp_piece(sk, m, i in flow, s)",
      "    button:",
      "        pos (ox + (i % cols) * ts, oy + (i // cols) * ts) xysize (s, s)",
      "        if 'tile' in sk:",
      "            background Transform(sk['tile'], xysize=(s, s))",
      "            hover_background Transform(sk['tile'], xysize=(s, s), matrixcolor=BrightnessMatrix(0.12))",
      "        elif pieces:",
      "            background None",
      '            hover_background Solid("#ffffff18")',
      "        else:",
      '            background Solid("#1b1d26")',
      '            hover_background Solid("#2a2e3c")',
      "        action Function(vne_pp_click, st, i)",
      "        sensitive not done",
      "        fixed:",
      "            xysize (s, s)",
      "            if pc:",
      "                add pc",
      "            else:",
      "                add Solid(col, xysize=(pw, pw)) pos (a, a)",
      "                if m & 1:",
      "                    add Solid(col, xysize=(pw, h2 + pw // 2)) pos (a, 0)",
      "                if m & 2:",
      "                    add Solid(col, xysize=(s - a, pw)) pos (a, a)",
      "                if m & 4:",
      "                    add Solid(col, xysize=(pw, s - a)) pos (a, a)",
      "                if m & 8:",
      "                    add Solid(col, xysize=(a + pw, pw)) pos (0, a)",
      "# вход слева и выход справа",
      "if 'src' in sk:",
      "    add Transform(sk['src'], xysize=(ts, ts), fit='contain') pos (ox - ts, oy + st['rs'] * ts)",
      "else:",
      "    add Solid(c_on, xysize=(int(ts * 0.6), pw)) pos (ox - int(ts * 0.6), oy + st['rs'] * ts + a)",
      "    add Solid(c_on, xysize=(pw * 2, pw * 2)) pos (ox - int(ts * 0.6) - pw, oy + st['rs'] * ts + a - pw // 2)",
      "if 'sink' in sk or 'sinkOn' in sk:",
      "    add Transform((sk.get('sinkOn') or sk.get('sink')) if done else (sk.get('sink') or sk.get('sinkOn')), xysize=(ts, ts), fit='contain') pos (ox + gw, oy + st['re'] * ts)",
      "else:",
      "    add Solid(c_on if done else c_off, xysize=(int(ts * 0.6), pw)) pos (ox + gw - 4, oy + st['re'] * ts + a)",
      "    add Solid(c_on if done else c_off, xysize=(pw * 2, pw * 2)) pos (ox + gw - 4 + int(ts * 0.6), oy + st['re'] * ts + a - pw // 2)",
      'use vne_mg_top(title, t if limit and not done else None)',
      "if limit and not done:",
      '    timer 1.0 repeat True action If(t > 1, SetScreenVariable("t", t - 1), Return(False))',
      "if done:", "    timer 1.2 action Return(True)",
      "if cancel and not done:", '    textbutton "Уйти" style "vne_mg_btn" action Return(False) xalign 0.97 yalign 0.96',
    ]) emit(1, l);
    out.push("");
    // пазл
    out.push('screen vne_mg_puzzle(img, cols=3, rows=3, mode="swap", aspect=1.5, limit=0, title="", cancel=True):');
    for (const l of [
      "modal True", "zorder 150",
      "default st = vne_pz_state(cols, rows, mode)", "default t = limit",
      "python:",
      `    bh = int(${H} * 0.72)`,
      "    bw = int(bh * aspect)",
      `    if bw > int(${W} * 0.86):`,
      `        bw = int(${W} * 0.86)`,
      "        bh = int(bw / aspect)",
      "    pw, ph = bw // cols, bh // rows",
      "    bw, bh = pw * cols, ph * rows",
      "    done = vne_pz_done(st)",
      'add Solid("#15161cf4")',
      "use vne_mg_top(title, t if limit and not done else None)",
      "fixed:",
      "    xysize (bw, bh) xalign 0.5 yalign 0.55",
      "    if done:",
      "        add Transform(img, xysize=(bw, bh))",
      "    else:",
      '        add Solid("#0b0c10")',
      "        for i in range(cols * rows):",
      "            $ k = st['order'][i]",
      "            button:",
      "                pos ((i % cols) * pw, (i // cols) * ph) xysize (pw, ph)",
      "                background None",
      '                hover_foreground Solid("#ffffff22")',
      "                action Function(vne_pz_click, st, i)",
      "                if mode == 'slide' and k == cols * rows - 1:",
      "                    null",
      "                else:",
      "                    add vne_pz_piece(img, bw, bh, cols, rows, k)",
      "        for c in range(1, cols):",
      '            add Solid("#15161c", xysize=(4, bh)) xpos (c * pw - 2)',
      "        for r in range(1, rows):",
      '            add Solid("#15161c", xysize=(bw, 4)) ypos (r * ph - 2)',
      "        # выбранный кусочек — жёлтая рамка",
      "        if st['sel'] >= 0:",
      "            $ sx, sy = (st['sel'] % cols) * pw, (st['sel'] // cols) * ph",
      '            add Solid("#ffd27a", xysize=(pw, 6)) pos (sx, sy)',
      '            add Solid("#ffd27a", xysize=(pw, 6)) pos (sx, sy + ph - 6)',
      '            add Solid("#ffd27a", xysize=(6, ph)) pos (sx, sy)',
      '            add Solid("#ffd27a", xysize=(6, ph)) pos (sx + pw - 6, sy)',
      "if limit and not done:",
      '    timer 1.0 repeat True action If(t > 1, SetScreenVariable("t", t - 1), Return(False))',
      "if done:", "    timer 1.2 action Return(True)",
      "if cancel and not done:", '    textbutton "Уйти" style "vne_mg_btn" action Return(False) xalign 0.97 yalign 0.96',
    ]) emit(1, l);
    out.push("");
    // ---- шкала-тайминг, быстрые нажатия, мемори, шифр: логика ----
    out.push("init python:");
    for (const l of [
      // часы мини-игр: идут только пока экран игры обновляется — меню паузы, сохранение и загрузка их не двигают
      "def vne_mg_now(st):",
      "    import time",
      "    now = time.time()",
      "    st['clk'] = st.get('clk', 0.0) + max(0.0, min(0.1, now - st.get('wall', now)))",
      "    st['wall'] = now",
      "    return st['clk']",
      "def vne_tm_new(zone, speed, hits, tries):",
      "    import random",
      "    return {'p': 0.0, 't0': 0.0, 'dur': max(0.3, speed), 'zw': zone, 'z0': random.uniform(0.08, 0.92 - zone), 'hits': 0, 'need': max(1, hits), 'miss': 0, 'tries': tries, 'flash': None, 'hold': 0.0, 'done': False, 'lost': False}",
      "def vne_tm_tick(st):",
      "    now = vne_mg_now(st)",
      "    if st['done'] or st['lost'] or now < st['hold']: return",
      "    st['flash'] = None",
      "    if st.get('nz') is not None:",
      "        st['z0'] = st['nz']",
      "        st['nz'] = None",
      "    ph = ((now - st['t0']) / st['dur']) % 2.0",
      "    st['p'] = ph if ph < 1.0 else 2.0 - ph",
      "def vne_tm_press(st):",
      "    import random",
      "    now = vne_mg_now(st)",
      "    if st['done'] or st['lost'] or now < st['hold']: return",
      "    if st['z0'] - 0.01 <= st['p'] <= st['z0'] + st['zw'] + 0.01:",
      "        st['hits'] += 1",
      "        st['flash'] = 'ok'",
      "        if st['hits'] >= st['need']: st['done'] = True",
      "        else: st['nz'] = random.uniform(0.05, 0.95 - st['zw'])",
      "    else:",
      "        st['miss'] += 1",
      "        st['flash'] = 'bad'",
      "        if st['tries'] and st['miss'] > st['tries']: st['lost'] = True",
      "    st['hold'] = now + 0.45",
      "    st['t0'] += 0.45",
      "    renpy.restart_interaction()",
      "VNE_QTE_SETS = {'arrows': [('K_UP', '↑'), ('K_DOWN', '↓'), ('K_LEFT', '←'), ('K_RIGHT', '→')], 'letters': [('K_w', 'W'), ('K_a', 'A'), ('K_s', 'S'), ('K_d', 'D'), ('K_q', 'Q'), ('K_e', 'E')], 'click': [('', '●')]}",
      "def vne_qte_new(n, t, mistakes, mode):",
      "    import random",
      "    keys = VNE_QTE_SETS.get(mode, VNE_QTE_SETS['arrows'])",
      "    seq = []",
      "    for i in range(max(1, n)):",
      "        k = random.randrange(len(keys))",
      "        if len(keys) > 1 and seq and k == seq[-1]: k = (k + random.randrange(1, len(keys))) % len(keys)",
      "        seq.append(k)",
      "    pts = [(random.uniform(0.12, 0.88), random.uniform(0.22, 0.82)) for i in seq]",
      "    return {'mode': mode, 'seq': seq, 'pts': pts, 'i': 0, 't': max(0.3, t), 'dead': max(0.3, t) + 1.0, 'left': 1.0, 'errs': 0, 'max': mistakes, 'flash': None, 'hold': 0.0, 'done': False, 'lost': False}",
      "def vne_qte_next(st, ok):",
      "    now = vne_mg_now(st)",
      "    if st['done'] or st['lost'] or now < st['hold']: return",
      "    st['flash'] = 'ok' if ok else 'bad'",
      "    if not ok:",
      "        st['errs'] += 1",
      "        if st['errs'] > st['max']: st['lost'] = True",
      "    st['i'] += 1",
      "    if not st['lost'] and st['i'] >= len(st['seq']): st['done'] = True",
      "    st['hold'] = now + 0.35",
      "    st['dead'] = now + 0.35 + st['t']",
      "    st['left'] = 1.0",
      "    renpy.restart_interaction()",
      "def vne_qte_tick(st):",
      "    now = vne_mg_now(st)",
      "    if st['done'] or st['lost'] or now < st['hold']: return",
      "    st['flash'] = None",
      "    st['left'] = max(0.0, min(1.0, (st['dead'] - now) / st['t']))",
      "    if now >= st['dead']: vne_qte_next(st, False)",
      "def vne_qte_key(st, k):",
      "    if st['i'] < len(st['seq']): vne_qte_next(st, st['seq'][st['i']] == k)",
      "VNE_MEM_SYM = [(e, '#ffffff') for e in ['🍎', '⭐', '🔑', '🎵', '🌸', '💎', '🔥', '🍀', '🌙', '🎲', '👑', '🐱']]",
      "def vne_mem_new(n, mistakes):",
      "    import random",
      "    order = list(range(n)) * 2",
      "    random.shuffle(order)",
      "    return {'order': order, 'open': [], 'sel': [], 'errs': 0, 'max': mistakes, 'busy': False, 'lost': False}",
      "def vne_mem_grid(n, w, h):",
      "    best = None",
      "    for cols in range(2, 9):",
      "        rows = (n + cols - 1) // cols",
      "        ch = min((h * 0.72 - 14 * (rows - 1)) / rows, (w * 0.88 - 14 * (cols - 1)) / cols / 0.8)",
      "        if best is None or ch > best[3]: best = (cols, rows, int(ch * 0.8), int(ch))",
      "    return best",
      "def vne_mem_click(st, i):",
      "    if st['busy'] or st['lost'] or i in st['sel'] or st['order'][i] in st['open']: return",
      "    st['sel'].append(i)",
      "    if len(st['sel']) == 2:",
      "        a, b = st['sel']",
      "        if st['order'][a] == st['order'][b]:",
      "            st['open'].append(st['order'][a])",
      "            st['sel'] = []",
      "        else:",
      "            st['busy'] = True",
      "            st['errs'] += 1",
      "            if st['max'] and st['errs'] > st['max']: st['lost'] = True",
      "    renpy.restart_interaction()",
      "def vne_mem_hide(st):",
      "    st['sel'] = []",
      "    st['busy'] = False",
      "    renpy.restart_interaction()",
      "VNE_ABC = ['АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ', 'АБВГҐДЕЄЖЗИІЇЙКЛМНОПРСТУФХЦЧШЩЬЮЯ', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ']",
      "def vne_cf_new(text, hints, helps):",
      "    import random",
      "    t = text.upper()",
      "    if any(c in 'ҐЄІЇ' for c in t): abc = VNE_ABC[1]",
      "    elif any(c in VNE_ABC[0] for c in t): abc = VNE_ABC[0]",
      "    else: abc = VNE_ABC[2]",
      "    used = [c for c in abc if c in t]",
      "    perm = list(abc)",
      "    while True:",
      "        random.shuffle(perm)",
      "        if all(a != b for a, b in zip(abc, perm)): break",
      "    enc = dict(zip(abc, perm))",
      "    g = {}",
      "    for p in random.sample(used, max(0, min(hints, len(used) - 1))): g[enc[p]] = p",
      "    words = [[(enc[c] if c in abc else c, c in abc) for c in w] for w in t.split()]",
      "    st = {'abc': abc, 'enc': enc, 'used': used, 'words': words, 'g': g, 'fixed': list(g.keys()), 'sel': None, 'help': helps, 'done': False}",
      "    vne_cf_pick(st)",
      "    return st",
      "def vne_cf_order(st):",
      "    r = []",
      "    for w in st['words']:",
      "        for c, ok in w:",
      "            if ok and c not in r: r.append(c)",
      "    return r",
      "def vne_cf_pick(st):",
      "    for c in vne_cf_order(st):",
      "        if c not in st['g']:",
      "            st['sel'] = c",
      "            return",
      "    st['sel'] = None",
      "def vne_cf_check(st):",
      "    st['done'] = all(st['g'].get(st['enc'][p]) == p for p in st['used'])",
      "def vne_cf_sel(st, c):",
      "    if st['done'] or c in st['fixed']: return",
      "    st['sel'] = c",
      "    renpy.restart_interaction()",
      "def vne_cf_put(st, p):",
      "    c = st['sel']",
      "    if st['done'] or c is None or c in st['fixed']: return",
      "    for k in list(st['g'].keys()):",
      "        if st['g'][k] == p and k not in st['fixed']: del st['g'][k]",
      "    st['g'][c] = p",
      "    vne_cf_check(st)",
      "    if not st['done']: vne_cf_pick(st)",
      "    renpy.restart_interaction()",
      "def vne_cf_erase(st):",
      "    c = st['sel']",
      "    if c is not None and c not in st['fixed'] and c in st['g']: del st['g'][c]",
      "    renpy.restart_interaction()",
      "def vne_cf_help(st):",
      "    if st['done'] or st['help'] <= 0: return",
      "    dec = dict((v, k) for k, v in st['enc'].items())",
      "    todo = [c for c in vne_cf_order(st) if st['g'].get(c) != dec[c]]",
      "    if not todo: return",
      "    c = st['sel'] if st['sel'] in todo else todo[0]",
      "    for k in list(st['g'].keys()):",
      "        if st['g'][k] == dec[c]: del st['g'][k]",
      "    st['g'][c] = dec[c]",
      "    st['fixed'].append(c)",
      "    st['help'] -= 1",
      "    vne_cf_check(st)",
      "    if not st['done']: vne_cf_pick(st)",
      "    renpy.restart_interaction()",
      "def vne_cf_wrong(st, c):",
      "    dec = dict((v, k) for k, v in st['enc'].items())",
      "    return c in st['g'] and st['g'][c] != dec[c]",
    ]) emit(1, l);
    out.push("");
    const BW = `int(${W} * 0.55)`;
    // шкала-тайминг
    out.push('screen vne_mg_timing(zone=0.15, speed=1.5, hits=1, tries=3, title="", cancel=True, bg=None):');
    for (const l of [
      "modal True", "zorder 150",
      "default st = vne_tm_new(zone, speed, hits, tries)",
      "if bg:", `    add Transform(bg, xysize=(${W}, ${H}))`,
      'add Solid("#000000aa")',
      'use vne_mg_top(title, None, ("Попаданий: %d / %d" % (st["hits"], st["need"])) if st["need"] > 1 else "")',
      "frame:",
      "    xalign 0.5 yalign 0.55 padding (40, 32)",
      '    background Solid("#1e2026f2")',
      "    vbox:",
      "        spacing 22",
      "        fixed:",
      `            xysize (${BW}, 60)`,
      `            add Solid("#0b0c10", xysize=(${BW}, 60))`,
      `            add Solid(("#7affb0" if st["flash"] == "ok" else "#ffd27a"), xysize=(max(6, int(st["zw"] * ${BW})), 60)) xpos int(st["z0"] * ${BW})`,
      `            add Solid(("#ff7a7a" if st["flash"] == "bad" else "#f4f4f4"), xysize=(8, 76)) xpos int(st["p"] * ${BW}) - 4 ypos -8`,
      '        text ("Есть!" if st["flash"] == "ok" else "Мимо!" if st["flash"] == "bad" else ("Промахов можно: %d" % max(0, st["tries"] - st["miss"])) if st["tries"] else "Пробел или клик — остановить") size 24 color ("#7affb0" if st["flash"] == "ok" else "#ff7a7a" if st["flash"] == "bad" else "#c8ccd8") xalign 0.5',
      '        textbutton "Стоп!" style "vne_mg_btn" xalign 0.5 action Function(vne_tm_press, st) sensitive not (st["done"] or st["lost"])',
      'if not (st["done"] or st["lost"]):',
      "    timer 0.02 repeat True action Function(vne_tm_tick, st)",
      '    key "K_SPACE" action Function(vne_tm_press, st)',
      '    key "K_RETURN" action Function(vne_tm_press, st)',
      'if st["done"]:', "    timer 1.0 action Return(True)",
      'if st["lost"]:', "    timer 1.0 action Return(False)",
      'if cancel and not st["done"]:', '    textbutton "Уйти" style "vne_mg_btn" action Return(False) xalign 0.97 yalign 0.96',
    ]) emit(1, l);
    out.push("");
    // быстрые нажатия
    out.push('screen vne_mg_qte(n=5, t=1.5, mistakes=0, mode="arrows", title="", cancel=True, bg=None):');
    for (const l of [
      "modal True", "zorder 150",
      "default st = vne_qte_new(n, t, mistakes, mode)",
      '$ ks = VNE_QTE_SETS.get(st["mode"], VNE_QTE_SETS["arrows"])',
      '$ cur = st["seq"][st["i"]] if st["i"] < len(st["seq"]) else None',
      "if bg:", `    add Transform(bg, xysize=(${W}, ${H}))`,
      'add Solid("#000000aa")',
      'use vne_mg_top(title, None, "%d / %d" % (min(st["i"], len(st["seq"])), len(st["seq"])) + (("   Ошибок: %d / %d" % (st["errs"], st["max"])) if st["max"] else ""))',
      'if st["mode"] == "click":',
      '    if cur is not None and not st["flash"]:',
      "        vbox:",
      '            pos (st["pts"][st["i"]][0], st["pts"][st["i"]][1]) anchor (0.5, 0.5) spacing 8',
      '            textbutton "●" xysize (130, 130) padding (0, 0) background None text_size 120 text_font "DejaVuSans.ttf" text_xalign 0.5 text_yalign 0.5 text_color "#ffd27a" text_hover_color "#ffffff" text_outlines [(4, "#000000aa", 0, 0)] action Function(vne_qte_next, st, True)',
      "            fixed:",
      "                xysize (130, 10)",
      '                add Solid("#0b0c10", xysize=(130, 10))',
      '                add Solid("#ffd27a", xysize=(max(1, int(130 * st["left"])), 10))',
      'else:',
      "    frame:",
      "        xalign 0.5 yalign 0.5 padding (50, 36)",
      '        background Solid("#1e2026f2")',
      "        vbox:",
      "            spacing 20",
      '            text (ks[cur][1] if cur is not None else ("✔" if st["done"] else "✘")) size 150 font "DejaVuSans.ttf" xalign 0.5 color ("#7affb0" if st["flash"] == "ok" or st["done"] else "#ff7a7a" if st["flash"] == "bad" or st["lost"] else "#ffd27a")',
      "            fixed:",
      "                xysize (360, 14)",
      '                add Solid("#0b0c10", xysize=(360, 14))',
      '                add Solid(("#ff7a7a" if st["left"] < 0.3 else "#ffd27a"), xysize=(max(1, int(360 * st["left"])), 14))',
      '            text ("Жмите клавишу на экране" if not (st["done"] or st["lost"]) else "Получилось!" if st["done"] else "Не успели") size 22 color "#c8ccd8" xalign 0.5',
      '    if not (st["done"] or st["lost"]):',
      "        for j, kk in enumerate(ks):",
      "            key kk[0] action Function(vne_qte_key, st, j)",
      'if not (st["done"] or st["lost"]):',
      "    timer 0.03 repeat True action Function(vne_qte_tick, st)",
      'if st["done"]:', "    timer 1.0 action Return(True)",
      'if st["lost"]:', "    timer 1.0 action Return(False)",
      'if cancel and not st["done"]:', '    textbutton "Уйти" style "vne_mg_btn" action Return(False) xalign 0.97 yalign 0.96',
    ]) emit(1, l);
    out.push("");
    // мемори: faces = [(картинка или None, символ, цвет)]
    out.push('screen vne_mg_memory(faces, mistakes=0, limit=0, back=None, title="", cancel=True, bg=None):');
    for (const l of [
      "modal True", "zorder 150",
      "default st = vne_mem_new(len(faces), mistakes)",
      `default g = vne_mem_grid(len(faces) * 2, ${W}, ${H})`,
      "default t = limit",
      '$ done = len(st["open"]) == len(faces)',
      "if bg:", `    add Transform(bg, xysize=(${W}, ${H}))`,
      'add Solid("#000000aa")',
      'use vne_mg_top(title, t if limit and not done else None, ("Ошибок: %d / %d" % (st["errs"], mistakes)) if mistakes else ("Пар: %d / %d" % (len(st["open"]), len(faces))))',
      "grid g[0] g[1]:",
      "    xalign 0.5 yalign 0.58 spacing 14",
      "    for i in range(g[0] * g[1]):",
      '        if i < len(st["order"]):',
      '            $ f = faces[st["order"][i]]',
      '            $ up = i in st["sel"] or st["order"][i] in st["open"]',
      "            button:",
      "                xysize (g[2], g[3]) padding (0, 0)",
      '                background Solid("#2a2d38" if not up else "#3a3f4f" if st["order"][i] not in st["open"] else "#24382e")',
      '                hover_background Solid("#3d4256" if not up else "#3a3f4f" if st["order"][i] not in st["open"] else "#24382e")',
      "                action Function(vne_mem_click, st, i)",
      "                if up:",
      "                    if f[0]:",
      '                        add Transform(f[0], fit="contain", xysize=(g[2] - 14, g[3] - 14)) align (0.5, 0.5)',
      "                    else:",
      '                        text f[1] size int(min(g[2], g[3]) * 0.6) color f[2] align (0.5, 0.5)',
      "                elif back:",
      "                    add Transform(back, xysize=(g[2], g[3]))",
      "                else:",
      '                    text "?" size int(g[3] * 0.4) color "#ffd27a" align (0.5, 0.5)',
      "        else:",
      "            null",
      'if st["busy"]:', '    timer 0.8 action Function(vne_mem_hide, st)',
      'elif st["lost"]:', "    timer 0.4 action Return(False)",
      "if limit and not done:",
      '    timer 1.0 repeat True action If(t > 1, SetScreenVariable("t", t - 1), Return(False))',
      "if done:", "    timer 1.0 action Return(True)",
      "if cancel and not done:", '    textbutton "Уйти" style "vne_mg_btn" action Return(False) xalign 0.97 yalign 0.96',
    ]) emit(1, l);
    out.push("");
    // шифр: замена букв
    out.push('screen vne_mg_cipher(text, hints=3, helps=2, wrong=False, title="", cancel=True, bg=None):');
    for (const l of [
      "modal True", "zorder 150",
      "default st = vne_cf_new(text, hints, helps)",
      "if bg:", `    add Transform(bg, xysize=(${W}, ${H}))`,
      'add Solid("#000000aa")',
      "use vne_mg_top(title)",
      "frame:",
      `    xalign 0.5 yalign 0.55 padding (36, 28) xmaximum int(${W} * 0.92)`,
      '    background Solid("#1e2026f2")',
      "    vbox:",
      "        spacing 22",
      "        hbox:",
      `            box_wrap True spacing 30 xalign 0.5 xmaximum int(${W} * 0.86)`,
      '            for w in st["words"]:',
      "                hbox:",
      "                    spacing 4",
      "                    for c, ok in w:",
      "                        if ok:",
      "                            vbox:",
      "                                spacing 2",
      '                                text (st["g"].get(c, "_")) size 36 xalign 0.5 substitute False color ("#7affb0" if st["done"] else "#ff7a7a" if wrong and vne_cf_wrong(st, c) else "#ffffff" if c in st["fixed"] else "#ffd27a")',
      "                                button:",
      "                                    xsize 34 padding (0, 2) xalign 0.5",
      '                                    background Solid("#ffd27a" if c == st["sel"] else "#2a2d38")',
      '                                    hover_background Solid("#3d4256")',
      "                                    action Function(vne_cf_sel, st, c)",
      '                                    text c size 20 xalign 0.5 substitute False color ("#0b0c10" if c == st["sel"] else "#c8ccd8")',
      "                        else:",
      '                            text c size 36 substitute False color "#c8ccd8" yalign 0.0',
      '        text ("Расшифровано!" if st["done"] else "Нижние буквы — шифр. Выберите букву шифра и нажмите, какая это буква на самом деле.") size 22 xalign 0.5 text_align 0.5 color ("#7affb0" if st["done"] else "#c8ccd8")',
      '        if not st["done"]:',
      "            vpgrid:",
      `                cols (11 if len(st["abc"]) > 26 else 13) spacing 6 xalign 0.5`,
      '                for p in st["abc"]:',
      '                    textbutton p style "vne_mg_btn" xysize (56, 52) padding (0, 0) text_size 26 action Function(vne_cf_put, st, p) sensitive (st["sel"] is not None)',
      "            hbox:",
      "                spacing 16 xalign 0.5",
      '                textbutton "Стереть" style "vne_mg_btn" action Function(vne_cf_erase, st) sensitive (st["sel"] in st["g"] and st["sel"] not in st["fixed"])',
      '                if st["help"] > 0:',
      '                    textbutton ("Подсказка (%d)" % st["help"]) style "vne_mg_btn" action Function(vne_cf_help, st)',
      'if st["done"]:', "    timer 1.6 action Return(True)",
      'if cancel and not st["done"]:', '    textbutton "Уйти" style "vne_mg_btn" action Return(False) xalign 0.97 yalign 0.96',
    ]) emit(1, l);
    out.push("");
    // ---- взлом, поиск волны, кликер, касания: подключаются, только если такие игры есть в сюжете ----
    const mgAll = scenes.flatMap(s => (s.lines || []).filter(l => l.type === "game"));
    const lockUsed = mgAll.some(l => l.kind === "lock"), radioUsed = mgAll.some(l => l.kind === "radio");
    const mashUsed = mgAll.some(l => l.kind === "mash"), touchUsed = mgAll.some(l => l.kind === "touch"), stalkUsed = mgAll.some(l => l.kind === "stalk");
    const TOUCH = 'renpy.variant("touch")';
    const lightUsed = mgAll.some(l => (l.kind === "find" || l.kind === "search") && l.light), runeUsed = mgAll.some(l => l.kind === "rune"), cookUsed = mgAll.some(l => l.kind === "cook");
    const giftChars = chars.filter(c => allLines.some(l => l.type === "gift" && l.char === c.id));
    const rollRow = r => {
      const T = t => py(String(t || "").replace(/\[/g, "[[").replace(/\{/g, "{{")), die = ROLL_DICE.some(d => d[0] === r.die) ? r.die : "d20", mods = [];
      const st = r.stat && statVar[r.stat];
      if (st) mods.push(`(${T((stats.find(s => s.id === r.stat) || {}).name || st)}, "stat", ${py(st)}, ${py(ROLL_HOW.some(h => h[0] === r.how) ? r.how : "raw")})`);
      for (const m of r.mods || []) {
        const q = ifCond({ ...m.need, conds: ((m.need || {}).conds || []).filter(x => x.what !== "chance") }, project);
        for (const p of q.problems) warnings.push(`Проверка навыка «${r.name || ""}»: в прибавке — ${p}.`);
        if (q.code && num(m.n)) mods.push(`(${T(m.name || "бонус")}, "if", ${py(q.code)}, ${Math.round(num(m.n))})`);
      }
      const dc = String(r.dc ?? "").trim() === "" ? (die === "pct" ? 50 : die === "2d6" ? 8 : 12) : Math.round(num(r.dc));
      return `(${T(r.name || "Проверка")}, ${py(die)}, ${dc}, [${mods.join(", ")}], ${py(["adv", "dis"].includes(r.adv) ? r.adv : "none")}, ${r.crit === false ? "False" : "True"})`;
    };
    if (lockUsed || radioUsed || mashUsed || touchUsed || stalkUsed || lightUsed || runeUsed || cookUsed || rollUsed) {
      out.push(...String.raw`
init python:
    import math as vne_math
    renpy.music.register_channel("vne_mg_sfx", "sfx", loop=False)
    renpy.music.register_channel("vne_mg_noise", "sfx", loop=True)
    renpy.music.register_channel("vne_mg_voice", "voice", loop=True)
    def vne_mg_snd(st, name):
        f = "audio/vne_mg_%s.wav" % name
        if st.get('snd') and renpy.loadable(f): renpy.music.play(f, channel="vne_mg_sfx", loop=False)
    def vne_mg_quiet():
        # меню паузы, главное меню и конец игры: шум и голос приёмника замолкают
        if getattr(renpy.store, '_menu', False) or not getattr(renpy.store, 'vne_in_mg', False):
            for c in ("vne_mg_noise", "vne_mg_voice"):
                if renpy.music.get_playing(c): renpy.music.stop(channel=c, fadeout=0.1)
    config.interact_callbacks.append(vne_mg_quiet)
    def vne_mg_step(st):
        now = vne_mg_now(st)
        dt = now - st.get('last', now)
        st['last'] = now
        if st['limit'] and not (st['done'] or st['lost']):
            left = max(0, int(vne_math.ceil(st['limit'] - now)))
            if left != st['left']:
                st['left'] = left
                if not left: st['lost'] = True
                renpy.restart_interaction()
        return now, dt
    VNE_TXT = {}
    def vne_mg_txt(s, size, color, font=None):
        k = (s, size, color, font)
        if k not in VNE_TXT:
            if len(VNE_TXT) > 200: VNE_TXT.clear()
            VNE_TXT[k] = Text(s, size=size, color=color, substitute=False, **({'font': font} if font else {}))
        return VNE_TXT[k]
    def vne_svg(name, w, h, body):
        return renpy.display.im.Data(('<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d">%s</svg>' % (w, h, w, h, body)).encode("utf-8"), "vne_%s.svg" % name)
    class VNEMgView(renpy.Displayable):
        # общий вид: тикает сам и перерисовывается каждый кадр, не перезапуская экран
        def __init__(self, st, cols, **kw):
            super(VNEMgView, self).__init__(**kw)
            self.st, self.cols = st, cols
        def __eq__(self, o):
            return type(self) is type(o) and self.st is o.st and self.cols == o.cols
        __hash__ = renpy.Displayable.__hash__
        def box(self, rv, color, x, y, w, h):
            if w > 0 and h > 0: rv.blit(renpy.render(Solid(color, xysize=(int(w), int(h))), int(w), int(h), 0, 0), (int(x), int(y)))
        def pic(self, rv, d, cx, cy, w, h, rot=None):
            t = Transform(d, xysize=(int(w), int(h))) if rot is None else Transform(d, xysize=(int(w), int(h)), rotate=rot, subpixel=True)
            r = renpy.render(t, int(w) * 2, int(h) * 2, 0, 0)
            rv.blit(r, (int(cx - r.width / 2), int(cy - r.height / 2)))
        font, tsc = None, 1.0
        def txt(self, rv, s, cx, y, size, color):
            r = renpy.render(vne_mg_txt(s, int(size * self.tsc), color, self.font), config.screen_width, 200, 0, 0)
            rv.blit(r, (int(cx - r.width / 2), int(y)))
        RU = {'a': 0x444, 'd': 0x432, 'w': 0x446, 'q': 0x439, 'e': 0x443}
        def key(self, ev, *names):
            # буквы узнаём и в русской раскладке
            import pygame
            return ev.type in (pygame.KEYDOWN, pygame.KEYUP) and any(ev.key in (getattr(pygame, "K_" + n), self.RU.get(n)) for n in names)
        def over(self):
            return self.st['done'] or self.st['lost']
        def event(self, ev, x, y, at):
            import pygame
            self.tick(self.st)
            renpy.timeout(0.02)
            if self.over(): return None
            r = self.act(ev, x, y, pygame)
            if r: raise renpy.IgnoreEvent()
            return None`.split("\n").slice(1));
      out.push("");
    }
    if (lockUsed) {
      out.push(...String.raw`
init python:
    VNE_LK = {
        'plate': vne_svg('plate', 600, 600, '<defs><linearGradient id="a" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="600" y2="600"><stop offset="0" stop-color="#8b909c"/><stop offset="0.5" stop-color="#4d525e"/><stop offset="1" stop-color="#2b2e37"/></linearGradient><linearGradient id="b" gradientUnits="userSpaceOnUse" x1="600" y1="600" x2="0" y2="0"><stop offset="0" stop-color="#7d828e"/><stop offset="1" stop-color="#24272f"/></linearGradient></defs><circle cx="300" cy="300" r="290" fill="#14161b"/><circle cx="300" cy="300" r="282" fill="url(#a)"/><circle cx="300" cy="300" r="226" fill="url(#b)"/><circle cx="300" cy="300" r="204" fill="#0b0c0f"/>' + "".join('<circle cx="%d" cy="%d" r="15" fill="#22252c"/><circle cx="%d" cy="%d" r="12" fill="#9ba0ac"/><path d="M %d %d L %d %d" stroke="#3a3e48" stroke-width="4"/>' % (x, y, x - 1, y - 1, x - 8, y - 6, x + 6, y + 5) for x, y in ((120, 120), (480, 120), (120, 480), (480, 480)))),
        'core': vne_svg('core', 600, 600, '<defs><linearGradient id="c" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="600" y2="600"><stop offset="0" stop-color="#e8c987"/><stop offset="0.5" stop-color="#b08a45"/><stop offset="1" stop-color="#6e5325"/></linearGradient></defs><circle cx="300" cy="300" r="198" fill="#4a3718"/><circle cx="300" cy="300" r="192" fill="url(#c)"/><circle cx="300" cy="300" r="150" fill="none" stroke="#7a5d2b" stroke-width="5"/><circle cx="300" cy="300" r="143" fill="none" stroke="#f0d79d" stroke-width="2"/><path d="M 300 262 A 38 38 0 0 1 324 330 L 336 404 L 264 404 L 276 330 A 38 38 0 0 1 300 262 Z" fill="#14100a" stroke="#6e5325" stroke-width="5"/><path d="M 300 380 L 300 520 Q 300 548 328 548 L 400 548" fill="none" stroke="#30343d" stroke-width="22"/><path d="M 300 380 L 300 520 Q 300 548 328 548 L 400 548" fill="none" stroke="#9aa1b0" stroke-width="13"/>'),
        'pick': vne_svg('pick', 600, 600, '<path d="M 300 306 L 300 150" stroke="#1c1f26" stroke-width="15"/><path d="M 312 312 Q 300 316 300 296 L 300 140" fill="none" stroke="#dfe4ee" stroke-width="8"/><path d="M 286 6 L 314 6 Q 322 6 321 16 L 312 146 L 288 146 L 279 16 Q 278 6 286 6 Z" fill="#7c2f2a" stroke="#1c1f26" stroke-width="4"/><path d="M 292 22 L 296 132" stroke="#c4675f" stroke-width="5"/>'),
        'pin': vne_svg('pin', 100, 220, '<defs><linearGradient id="d" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100" y2="0"><stop offset="0" stop-color="#7a5d2b"/><stop offset="0.35" stop-color="#f0d79d"/><stop offset="1" stop-color="#6e5325"/></linearGradient></defs><path d="M 6 4 L 94 4 L 94 160 L 62 214 L 38 214 L 6 160 Z" fill="url(#d)" stroke="#3a2b10" stroke-width="5"/><path d="M 8 40 L 92 40 M 8 150 L 92 150" stroke="#5c4519" stroke-width="5"/>'),
        'spring': vne_svg('spring', 80, 200, '<path d="M 6 4 L 74 24 L 6 44 L 74 64 L 6 84 L 74 104 L 6 124 L 74 144 L 6 164 L 74 184 L 40 196" fill="none" stroke="#aab0bd" stroke-width="9"/>'),
        'rake': vne_svg('rake', 1200, 80, '<path d="M 0 44 L 1140 44 Q 1172 44 1172 14" fill="none" stroke="#1c1f26" stroke-width="24"/><path d="M 0 44 L 1140 44 Q 1172 44 1172 12" fill="none" stroke="#c9cfda" stroke-width="14"/>'),
    }
    def vne_lk_base(picks, item, limit, snd):
        n = vne_count(item) if item else (picks or None)
        return {'picks': n, 'item': item, 'limit': limit, 'left': limit, 'snd': snd, 'until': 0.0, 'flash': None, 'done': False, 'lost': False}
    def vne_lk_break(st, now):
        vne_mg_snd(st, 'snap')
        st['until'] = now + 0.8
        st['flash'] = 'bad'
        if st['item']: vne_take(st['item'], 1)
        st['fails'] = st.get('fails', 0) + 1
        if st['picks'] is not None:
            st['picks'] -= 1
            if st['picks'] <= 0: st['lost'] = True
        renpy.restart_interaction()
    def vne_lk_win(st):
        st['done'] = True
        st['flash'] = 'ok'
        vne_mg_snd(st, 'open')
        renpy.restart_interaction()
    def vne_lk_unflash(st, now):
        if st['flash'] == 'bad' and now >= st['until'] and not st['lost']:
            st['flash'] = None
            renpy.restart_interaction()
    # круговой замок: угол отмычки и поворот
    def vne_lk_new(tol, picks, hard, item, limit, snd):
        import random
        st = vne_lk_base(picks, item, limit, snd)
        t = random.uniform(12 + tol / 2.0, 84 - tol / 2.0) if tol < 60 else 40.0
        st.update({'ang': 0.0, 'target': t * random.choice((-1, 1)), 'tol': float(tol), 'hard': max(0.1, hard), 'turn': 0.0, 'strain': 0.0, 'grip': False, 'drag': False, 'kx': 0, 'shake': False})
        return st
    def vne_lk_tick(st):
        now, dt = vne_mg_step(st)
        vne_lk_unflash(st, now)
        if st['lost'] or now < st['until']:
            st['turn'], st['shake'] = max(0.0, st['turn'] - dt * 3), False
            return
        if st['done']: return
        if st['kx'] and not st['grip']: st['ang'] = max(-90.0, min(90.0, st['ang'] + st['kx'] * 60 * dt))
        off = max(0.0, abs(st['ang'] - st['target']) - st['tol'] / 2.0)
        top = 1.0 if off <= 0 else max(0.05, 0.9 - off / 45.0)
        st['shake'] = False
        if st['grip']:
            if st['turn'] < top: st['turn'] = min(top, st['turn'] + dt * 1.2)
            else: st['turn'] = max(top, st['turn'] - dt * 3)
            if top >= 1.0 and st['turn'] >= 1.0: vne_lk_win(st)
            elif st['turn'] >= top - 0.001 and top < 1.0:
                st['shake'] = True
                st['strain'] += dt / st['hard']
                if st['strain'] >= 1.0:
                    st['strain'], st['grip'] = 0.0, False
                    vne_lk_break(st, now)
        else: st['turn'] = max(0.0, st['turn'] - dt * 3)
    class VNELockView(VNEMgView):
        tick = staticmethod(vne_lk_tick)
        def __init__(self, st, cols, imgs=(None, None, None), touch=False, **kw):
            super(VNELockView, self).__init__(st, cols, **kw)
            self.imgs, self.touch = imgs, touch
        def geo(self):
            w, h = config.screen_width, config.screen_height
            return w, h, int(min(h * 0.6, w * 0.6)), w / 2.0, h * 0.47
        def btn(self):
            w, h, s, cx, cy = self.geo()
            return (cx - w * 0.14, h * 0.86, w * 0.28, h * 0.1)
        def act(self, ev, x, y, pg):
            st = self.st
            w, h, s, cx, cy = self.geo()
            def aim():
                if not st['grip']:
                    dx, dy = x - cx, cy - y
                    if abs(dx) + abs(dy) > 8: st['ang'] = max(-90.0, min(90.0, vne_math.degrees(vne_math.atan2(dx, max(0.0, dy)))))
            if self.key(ev, 'LEFT', 'a', 'RIGHT', 'd'):
                d = -1 if self.key(ev, 'LEFT', 'a') else 1
                if ev.type == pg.KEYDOWN: st['kx'] = d
                elif st['kx'] == d: st['kx'] = 0
                return True
            if self.key(ev, 'SPACE', 'UP', 'w', 'RETURN'):
                st['grip'] = ev.type == pg.KEYDOWN and st['until'] <= st.get('clk', 0)
                return True
            if ev.type == pg.MOUSEMOTION and (not self.touch or st['drag']): aim()
            if ev.type == pg.MOUSEBUTTONDOWN and ev.button == 1:
                if self.touch:
                    bx, by, bw, bh = self.btn()
                    if by - 10 <= y <= by + bh + 10 and bx <= x <= bx + bw: st['grip'] = True
                    elif y < by:
                        st['drag'] = True
                        aim()
                else:
                    aim()
                    st['grip'] = True
                return True
            if ev.type == pg.MOUSEBUTTONUP and ev.button == 1:
                st['grip'] = st['drag'] = False
                return True
        def render(self, w, h, at, sat):
            import random
            st = self.st
            W, H, s, cx, cy = self.geo()
            rv = renpy.Render(W, H)
            sh = random.uniform(-2.5, 2.5) if st['shake'] else 0.0
            self.pic(rv, self.imgs[0] or VNE_LK['plate'], cx, cy, s, s)
            self.pic(rv, self.imgs[1] or VNE_LK['core'], cx, cy, s, s, st['turn'] * 90.0 + sh * 0.4)
            if not (st['flash'] == 'bad'): self.pic(rv, self.imgs[2] or VNE_LK['pick'], cx, cy, s, s, st['ang'] + sh)
            bw = s * 0.6
            self.box(rv, "#0b0c10", cx - bw / 2, cy + s * 0.54, bw, 10)
            left = 0.0 if st['flash'] == 'bad' else 1.0 - st['strain']
            self.box(rv, self.cols[2] if left < 0.35 else self.cols[0], cx - bw / 2, cy + s * 0.54, bw * left, 10)
            if self.touch and not self.over():
                bx, by, bw, bh = self.btn()
                self.box(rv, "#3d4256" if st['grip'] else "#2a2d38", bx, by, bw, bh)
                self.txt(rv, "Держите — повернуть", bx + bw / 2, by + bh * 0.28, int(bh * 0.36), "#ffffff")
            renpy.redraw(self, 0)
            return rv
    # штифты: подбросить и закрепить наверху
    def vne_pn_new(n, window, picks, drop, item, limit, snd):
        st = vne_lk_base(picks, item, limit, snd)
        st.update({'pins': [[0.0, False] for i in range(n)], 'sel': 0, 'fly': None, 'win': max(0.05, window), 'drop': drop, 'kick': 0.0})
        return st
    def vne_pn_tick(st):
        now, dt = vne_mg_step(st)
        vne_lk_unflash(st, now)
        st['kick'] = max(0.0, st['kick'] - dt * 6)
        f = st['fly']
        for i, p in enumerate(st['pins']):
            if p[1]: p[0] = 1.0
            elif not f or f[0] != i: p[0] = max(0.0, p[0] - dt * 4)
        if f:
            i, t0, up = f
            t = now - t0
            if t < up: y = 1.0 - (1.0 - t / up) ** 2
            elif t < up + st['win']: y = 1.0
            else: y = 1.0 - ((t - up - st['win']) / (up * 0.8)) ** 2
            st['pins'][i][0] = max(0.0, y)
            if t > up and y <= 0: st['fly'] = None
    def vne_pn_next(st, d):
        n = len(st['pins'])
        i = st['sel']
        for k in range(n):
            i = (i + d) % n
            if not st['pins'][i][1]: break
        st['sel'] = i
    def vne_pn_hit(st, i=None):
        import random
        now = st.get('clk', 0.0)
        if st['done'] or st['lost'] or now < st['until']: return
        if st['fly']:
            j, t0, up = st['fly']
            st['fly'] = None
            if up - 0.03 <= now - t0 <= up + st['win'] + 0.03:
                st['pins'][j][1] = True
                vne_mg_snd(st, 'click')
                if all(p[1] for p in st['pins']): vne_lk_win(st)
                else: vne_pn_next(st, 1)
            else:
                ok = [k for k, p in enumerate(st['pins']) if p[1]]
                if st['drop'] and ok: st['pins'][random.choice(ok)][1] = False
                vne_lk_break(st, now)
            return
        if i is not None: st['sel'] = i
        if st['pins'][st['sel']][1]: return
        st['fly'] = (st['sel'], now, random.uniform(0.16, 0.5))
        st['kick'] = 1.0
        vne_mg_snd(st, 'pin')
    class VNEPinsView(VNEMgView):
        tick = staticmethod(vne_pn_tick)
        def geo(self):
            w, h, n = config.screen_width, config.screen_height, len(self.st['pins'])
            cw = min(h * 0.1, w * 0.72 / (n * 1.45))
            return w, h, n, cw, cw * 1.45, w / 2.0 - n * cw * 1.45 / 2, h * 0.2, h * 0.46
        def at_pin(self, x):
            w, h, n, cw, step, x0, y0, bh = self.geo()
            i = int((x - x0) // step)
            return i if 0 <= i < n else None
        def act(self, ev, x, y, pg):
            st = self.st
            if ev.type == pg.KEYDOWN and self.key(ev, 'LEFT', 'a', 'RIGHT', 'd'):
                if not st['fly']: vne_pn_next(st, -1 if self.key(ev, 'LEFT', 'a') else 1)
                return True
            if ev.type == pg.KEYDOWN and self.key(ev, 'SPACE', 'UP', 'w', 'RETURN'):
                vne_pn_hit(st)
                return True
            i = self.at_pin(x)
            if ev.type == pg.MOUSEMOTION and not st['fly'] and i is not None and not st['pins'][i][1]: st['sel'] = i
            if ev.type == pg.MOUSEBUTTONDOWN and ev.button == 1:
                if st['fly'] or i is not None: vne_pn_hit(st, i)
                return True
        def render(self, w, h, at, sat):
            st, (acc, ok, bad) = self.st, self.cols
            W, H, n, cw, step, x0, y0, bh = self.geo()
            rv = renpy.Render(W, H)
            m = cw * 0.35
            self.box(rv, "#14161b", x0 - m - 4, y0 - m - 4, n * step + m * 2 + 8, bh + m + 8)
            self.box(rv, "#59606e", x0 - m, y0 - m, n * step + m * 2, bh + m)
            self.box(rv, "#7b8290", x0 - m, y0 - m, n * step + m * 2, 4)
            ph = bh * 0.42
            travel = bh - ph - bh * 0.16
            for i, p in enumerate(st['pins']):
                cx = x0 + (i + 0.5) * step
                self.box(rv, "#0e1014", cx - cw * 0.56, y0, cw * 1.12, bh)
                top = y0 + bh - ph - travel * p[0]
                if i == st['sel'] and not p[1] and not self.over(): self.box(rv, "#ffffff18", cx - cw * 0.56, y0, cw * 1.12, bh)
                self.pic(rv, VNE_LK['spring'], cx, (y0 + top) / 2, cw * 0.6, max(6, top - y0))
                self.pic(rv, VNE_LK['pin'], cx, top + ph / 2, cw, ph)
                hot = st['fly'] and st['fly'][0] == i and p[0] >= 0.999
                if p[1] or hot: self.box(rv, ok if p[1] else acc, cx - cw * 0.56, top - 8, cw * 1.12, 8)
            self.box(rv, "#59606e", x0 - m, y0 + bh, n * step + m * 2, cw * 0.18)
            for i in range(n): self.box(rv, "#0e1014", x0 + (i + 0.5) * step - cw * 0.3, y0 + bh, cw * 0.6, cw * 0.18)
            if st['flash'] != 'bad':
                rw, rh = H * 1.2, H * 0.08
                tip = x0 + (st['sel'] + 0.5) * step
                ry = y0 + bh + cw * 0.18 + rh / 2 - cw * 0.35 * st['kick'] + 4
                self.pic(rv, VNE_LK['rake'], tip - rw * (1172.0 / 1200 - 0.5), ry, rw, rh)
            renpy.redraw(self, 0)
            return rv
    # компьютер: подбор пароля по совпавшим буквам
    def vne_tr_new(words, pw, tries, helps, limit, snd):
        import random
        ws = list(words)
        random.shuffle(ws)
        if pw not in ws: ws.append(pw)
        random.shuffle(ws)
        junk = "!@#$%^&*()-+=/|<>;:,.?"
        rows, a = [], random.randrange(0x1000, 0xE000, 16)
        for i, w in enumerate(ws):
            k = random.randint(1, 5)
            j = [random.choice(junk) for q in range(6)]
            rows.append([w, "0x%04X" % (a + i * 12), "".join(j[:k]), "".join(j[k:]), True])
        return {'rows': rows, 'pw': pw, 'tries': tries or None, 'helps': helps, 'log': [], 'limit': limit, 'left': limit, 'snd': snd, 'flash': None, 'done': False, 'lost': False}
    def vne_hack_words(pw, mine, extra, count):
        # пароль первым; без своего пароля им становится случайное из своих слов (или из готовых)
        import random
        a, b = list(mine), list(extra)
        random.shuffle(a)
        random.shuffle(b)
        if not pw:
            # пароль — из половины слов, у которых больше общих букв с остальными: тогда подсказки полезны
            src, every = a or b, a + b
            best = sorted(src, key=lambda w: -sum(vne_tr_same(w, q) for q in every))
            pw = random.choice(best[:max(1, len(best) // 2)])
            src.remove(pw)
        b.sort(key=lambda w: -min(2, vne_tr_same(w, pw)))
        return ([pw] + a + b)[:count]
    def vne_tr_tick(st):
        vne_mg_step(st)
    def vne_tr_same(a, b):
        return sum(1 for x, y in zip(a, b) if x == y)
    def vne_tr_pick(st, i):
        if st['done'] or st['lost'] or not st['rows'][i][4]: return
        w = st['rows'][i][0]
        if w == st['pw']:
            st['done'] = True
            st['log'] = (st['log'] + [(w, None)])[-7:]
            vne_mg_snd(st, 'ok')
        else:
            st['rows'][i][4] = False
            st['fails'] = st.get('fails', 0) + 1
            st['log'] = (st['log'] + [(w, vne_tr_same(w, st['pw']))])[-7:]
            vne_mg_snd(st, 'deny')
            if st['tries'] is not None:
                st['tries'] -= 1
                if st['tries'] <= 0: st['lost'] = True
        renpy.restart_interaction()
    def vne_tr_help(st):
        import random
        r = [r for r in st['rows'] if r[4] and r[0] != st['pw']]
        if st['helps'] > 0 and r:
            random.choice(r)[4] = False
            st['helps'] -= 1
            vne_mg_snd(st, 'key')
        renpy.restart_interaction()`.split("\n").slice(1));
      out.push("");
      const top = info => `use vne_mg_top(title, st["left"] if limit and not (st["done"] or st["lost"]) else None, ${info})`;
      const PICKS = '("Отмычек: %d" % st["picks"]) if st["picks"] is not None else ""';
      const tail = ['if st["done"]:', "    timer 1.2 action Return(True)", 'if st["lost"]:', "    timer 1.2 action Return(False)",
        'if cancel and not (st["done"] or st["lost"]):', '    textbutton "Уйти" style "vne_mg_btn" action Return(False) xalign 0.97 yalign 0.96'];
      const msg = (hint, y) => [`text ("Открыто!" if st["done"] else "Отмычки кончились" if st["lost"] and st["picks"] is not None and st["picks"] <= 0 else "Время вышло" if st["lost"] else "Отмычка сломалась!" if st["flash"] == "bad" else ${hint}) size 24 color ("#7affb0" if st["done"] else "#ff7a7a" if st["lost"] or st["flash"] == "bad" else "#c8ccd8") xalign 0.5 yalign ${y} text_align 0.5 outlines [(2, "#000000aa", 0, 0)]`];
      out.push('screen vne_mg_lock(tol=14, picks=3, hard=0.8, item=None, limit=0, snd=True, imgs=(None, None, None), title="", cancel=True, bg=None):');
      for (const l of ["modal True", "zorder 150",
        "default st = vne_lk_new(tol, picks, hard, item, limit, snd)",
        "if bg:", `    add Transform(bg, xysize=(${W}, ${H}))`, 'add Solid("#000000aa")',
        `add VNELockView(st, ("#ffd27a", "#7affb0", "#ff7a7a"), imgs, ${TOUCH})`,
        top(PICKS),
        ...msg(`"Ведите пальцем — угол отмычки" if ${TOUCH} else "Мышь или ← → — угол отмычки, зажать кнопку мыши или пробел — повернуть замок"`, `(0.1 if ${TOUCH} else 0.9)`), ...tail]) emit(1, l);
      out.push("");
      out.push('screen vne_mg_pins(n=4, window=0.35, picks=3, drop=False, item=None, limit=0, snd=True, title="", cancel=True, bg=None):');
      for (const l of ["modal True", "zorder 150",
        "default st = vne_pn_new(n, window, picks, drop, item, limit, snd)",
        "if bg:", `    add Transform(bg, xysize=(${W}, ${H}))`, 'add Solid("#000000aa")',
        'add VNEPinsView(st, ("#ffd27a", "#7affb0", "#ff7a7a"))',
        top(PICKS),
        ...msg('"Подбросьте штифт и нажмите ещё раз, пока он наверху"', "0.86"), ...tail]) emit(1, l);
      out.push("");
      out.push('screen vne_mg_term(words, pw, tries=4, helps=0, limit=0, snd=True, title="", cancel=True, bg=None):');
      for (const l of ["modal True", "zorder 150",
        "default st = vne_tr_new(words, pw, tries, helps, limit, snd)",
        '$ rows = st["rows"]', "$ half = (len(rows) + 1) // 2",
        "if bg:", `    add Transform(bg, xysize=(${W}, ${H}))`, 'add Solid("#000000aa")',
        top('""'),
        "frame:", "    xalign 0.5 yalign 0.5 padding (36, 28)", '    background Solid("#1e2026f2")',
        "    vbox:", "        spacing 18",
        '        text (("Осталось попыток: " + "■ " * st["tries"]) if st["tries"] is not None else "Введите пароль") size 26 font "DejaVuSans.ttf" color ("#ff7a7a" if st["tries"] == 1 else "#7affb0")',
        "        hbox:", "            spacing 34",
        "            for part in (range(0, half), range(half, len(rows))):",
        "                vbox:", "                    spacing 4",
        "                    for i in part:",
        "                        hbox:", "                            spacing 6",
        '                            text rows[i][1] size 20 font "DejaVuSans.ttf" color "#8a8fa0" yalign 0.5 min_width 90',
        '                            text rows[i][2] size 22 font "DejaVuSans.ttf" color "#8a8fa0" yalign 0.5 substitute False',
        '                            textbutton (rows[i][0] if rows[i][4] else "." * len(rows[i][0])) style "vne_mg_btn" padding (10, 4) text_size 26 action Function(vne_tr_pick, st, i) sensitive (rows[i][4] and not (st["done"] or st["lost"]))',
        '                            text rows[i][3] size 22 font "DejaVuSans.ttf" color "#8a8fa0" yalign 0.5 substitute False',
        `            vbox:`, `                xsize int(${W} * 0.2) spacing 6`,
        '                for w, k in st["log"]:',
        '                    text ("> " + w) size 22 color "#ffffff" substitute False',
        '                    text ("Доступ открыт" if k is None else "Совпало букв: %d из %d" % (k, len(w))) size 20 color ("#7affb0" if k is None else "#ffd27a")',
        '                if not st["log"]:',
        '                    text "Выберите слово. Терминал скажет, сколько букв стоит на своих местах." size 20 color "#c8ccd8"',
        '                if st["lost"]:',
        '                    text ("Терминал заблокирован" if st["tries"] == 0 else "Время вышло") size 22 color "#ff7a7a"',
        '        if st["helps"] > 0 and not (st["done"] or st["lost"]):',
        '            textbutton ("Убрать неверное слово (%d)" % st["helps"]) style "vne_mg_btn" xalign 0.5 action Function(vne_tr_help, st)',
        "if limit:", '    timer 0.05 repeat True action Function(vne_tr_tick, st)',
        ...tail]) emit(1, l);
      out.push("");
    }
    if (radioUsed) {
      out.push(...String.raw`
init python:
    VNE_RD_NOISE = "░▒▓#%&*~+=/\\|?:;<>"
    def vne_rd_scramble(text, clar, tick):
        # буквы проступают по одной: у каждой свой порог, остальное — шум
        import random
        r = random.Random(tick)
        if clar <= 0.02: return "".join(r.choice(VNE_RD_NOISE) for i in range(28))
        o = []
        for i, c in enumerate(text):
            th = ((i * 7919 + 13) % 101) / 101.0
            o.append(c if c.isspace() or th < clar * 1.02 else r.choice(VNE_RD_NOISE))
        return "".join(o)
    def vne_rd_base(text, voice, hold, limit, snd):
        return {'text': text, 'voice': voice, 'need': max(0.0, hold), 'held': 0.0, 'clar': 0.0, 'say': 0, 'limit': limit, 'left': limit, 'snd': snd, 'drag': None, 'kx': 0, 'ky': 0, 'kz': 0, 'done': False, 'lost': False}
    def vne_rd_audio(st, voice):
        # шум слабеет, а голос крепнет, чем ближе волна
        try:
            nf = "audio/vne_mg_noise.wav"
            if st['done'] or st['lost']:
                if renpy.music.get_playing("vne_mg_noise"): renpy.music.stop(channel="vne_mg_noise", fadeout=0.6)
                return
            if st['snd'] and renpy.loadable(nf):
                if not renpy.music.get_playing("vne_mg_noise"): renpy.music.play(nf, channel="vne_mg_noise", loop=True)
                renpy.music.set_volume(0.08 + 0.42 * (1.0 - st['clar']), delay=0.05, channel="vne_mg_noise")
            if voice and renpy.loadable(voice):
                if renpy.music.get_playing("vne_mg_voice") != voice: renpy.music.play(voice, channel="vne_mg_voice", loop=True)
                renpy.music.set_volume(max(0.0, st['clar']) ** 1.5, delay=0.05, channel="vne_mg_voice")
            elif renpy.music.get_playing("vne_mg_voice"): renpy.music.stop(channel="vne_mg_voice", fadeout=0.1)
        except Exception:
            pass
    def vne_rd_hold(st, ok, dt):
        if st['done'] or st['lost']: return
        if ok: st['held'] += dt
        else: st['held'] = max(0.0, st['held'] - dt * 2)
        if ok and st['held'] >= st['need']:
            st['done'], st['clar'] = True, 1.0
            vne_mg_snd(st, 'ok')
            if st['voice'] and renpy.loadable(st['voice']):
                renpy.music.set_volume(1.0, channel="vne_mg_voice")
                renpy.music.play(st['voice'], channel="vne_mg_voice", loop=False)
            renpy.restart_interaction()
    def vne_rd_text(sat, at, g=None, width=800, cols=None):
        n = int(g.get('clk', 0.0) / 0.12)
        s = g['now_text'] if g['done'] or g['clar'] >= 0.999 else vne_rd_scramble(g['now_text'], g['clar'], n)
        return Text(s, size=30, font="DejaVuSans.ttf", color=cols[1] if g['done'] else cols[0], substitute=False, xalign=0.5, text_align=0.5, xmaximum=width), (None if g['done'] else 0.06)
    # радио: шкала с частотами
    def vne_rd_new(stations, tol, hold, limit, snd):
        import random
        st = vne_rd_base(stations[0][1], stations[0][2], hold, limit, snd)
        f0 = stations[0][0]
        if f0 is None:
            while True:
                f0 = round(random.uniform(88.6, 107.4), 1)
                if all(q[0] is None or abs(q[0] - f0) > 1.5 for q in stations[1:]): break
        lst = [(f0, stations[0][1], stations[0][2])] + [tuple(q) for q in stations[1:] if q[0] is not None]
        st.update({'list': lst, 'tol': max(0.05, tol), 'f': 88.0 if f0 > 98 else 108.0, 'now_text': stations[0][1]})
        return st
    def vne_rd_tick(st):
        now, dt = vne_mg_step(st)
        if st['done'] or st['lost']:
            vne_rd_audio(st, None)
            return
        if st['kx']: st['f'] = max(88.0, min(108.0, st['f'] + st['kx'] * 2.2 * dt))
        best, bi = 0.0, 0
        for i, q in enumerate(st['list']):
            d = abs(st['f'] - q[0])
            c = 1.0 if d <= st['tol'] else max(0.0, 1.0 - (d - st['tol']) / (0.5 + st['tol'] * 2))
            if c > best: best, bi = c, i
        st['clar'], st['now_text'] = best, st['list'][bi][1]
        vne_rd_audio(st, st['list'][bi][2] if best > 0 else None)
        vne_rd_hold(st, bi == 0 and best >= 1.0, dt)
    def vne_rd_shift(st, d):
        if not (st['done'] or st['lost']): st['f'] = max(88.0, min(108.0, round(st['f'] + d, 1)))
    class VNERadioView(VNEMgView):
        tick = staticmethod(vne_rd_tick)
        def size(self):
            return int(config.screen_width * 0.62), int(config.screen_height * 0.3)
        def act(self, ev, x, y, pg):
            st, (w, h) = self.st, self.size()
            if self.key(ev, 'LEFT', 'a', 'RIGHT', 'd'):
                d = -1 if self.key(ev, 'LEFT', 'a') else 1
                if ev.type == pg.KEYDOWN: st['kx'] = d
                elif st['kx'] == d: st['kx'] = 0
                return True
            m = w * 0.05
            def tune(): st['f'] = max(88.0, min(108.0, 88.0 + (x - m) / (w - m * 2) * 20.0))
            if ev.type == pg.MOUSEBUTTONDOWN and ev.button in (4, 5):
                vne_rd_shift(st, 0.1 if ev.button == 4 else -0.1)
                return True
            if ev.type == pg.MOUSEBUTTONDOWN and ev.button == 1 and 0 <= x <= w and 0 <= y <= h:
                st['drag'] = True
                tune()
                return True
            if ev.type == pg.MOUSEMOTION and st['drag']: tune()
            if ev.type == pg.MOUSEBUTTONUP and ev.button == 1: st['drag'] = None
        def render(self, w, h, at, sat):
            st, (acc, ok, bad) = self.st, self.cols
            w, h = self.size()
            rv = renpy.Render(w, h)
            m, k = w * 0.05, h / 324.0
            X = lambda f: m + (f - 88.0) / 20.0 * (w - m * 2)
            self.box(rv, "#0b0c10", 0, 0, w, h)
            self.txt(rv, "%.1f" % st['f'], w * 0.5, h * 0.04, int(64 * k), ok if st['done'] else acc)
            for i in range(0, 41):
                f = 88.0 + i * 0.5
                big = i % 4 == 0
                self.box(rv, "#c8ccd8" if big else "#8a8fa080", X(f) - 1, h * 0.62 - (h * 0.14 if big else h * 0.07), 2, h * 0.14 if big else h * 0.07)
                if big: self.txt(rv, "%d" % f, X(f), h * 0.65, int(22 * k), "#c8ccd8")
            self.box(rv, bad, X(st['f']) - 2, h * 0.36, 5, h * 0.42)
            n = 14
            bw = (w - m * 2) / n
            for i in range(n):
                on = st['clar'] * n > i
                self.box(rv, (ok if st['clar'] >= 1.0 else acc) if on else "#2a2d38", m + i * bw, h * 0.88, bw - 4, h * 0.05)
            renpy.redraw(self, 0)
            return rv
    # сигнал: подогнать волну под образец
    def vne_sg_new(text, voice, tol, phase, jitter, hold, limit, snd):
        import random
        st = vne_rd_base(text, voice, hold, limit, snd)
        goal = [random.uniform(0.2, 0.95), random.uniform(0.15, 0.95), random.uniform(0.1, 0.9)]
        mine = [(g + random.uniform(0.35, 0.6)) % 1.0 for g in goal]
        if not phase: goal[2] = mine[2] = 0.0
        st.update({'goal': goal, 'v': mine, 'tol': tol, 'phase': phase, 'jit': jitter, 'now_text': text})
        return st
    def vne_sg_tick(st):
        now, dt = vne_mg_step(st)
        if st['done'] or st['lost']:
            vne_rd_audio(st, None)
            return
        for i, k in enumerate(('ky', 'kx', 'kz')):
            if st[k]: st['v'][i] = max(0.0, min(1.0, st['v'][i] + st[k] * 0.22 * dt))
        d = [abs(a - b) for a, b in zip(st['v'], st['goal'])]
        d[2] = min(d[2], 1.0 - d[2]) if st['phase'] else 0.0
        off = max(0.0, max(d) - st['tol'])
        st['clar'] = max(0.0, 1.0 - off / 0.35)
        vne_rd_audio(st, st['voice'] if st['clar'] > 0 else None)
        vne_rd_hold(st, off <= 0, dt)
    class VNESignalView(VNEMgView):
        tick = staticmethod(vne_sg_tick)
        NAMES = ("Высота ↑ ↓", "Частота ← →", "Сдвиг Q E")
        def size(self):
            return int(config.screen_width * 0.62), int(config.screen_height * (0.52 if self.st['phase'] else 0.46))
        def rows(self):
            w, h = self.size()
            H = config.screen_height
            return [(w * 0.24, H * (0.34 + 0.06 * i), w * 0.72, H * 0.03) for i in range(3 if self.st['phase'] else 2)]
        def act(self, ev, x, y, pg):
            st = self.st
            for names, k in ((('DOWN', 'UP'), 'ky'), (('LEFT', 'RIGHT'), 'kx'), (('q', 'e'), 'kz')):
                if self.key(ev, *names) and (k != 'kz' or st['phase']):
                    d = -1 if self.key(ev, names[0]) else 1
                    if ev.type == pg.KEYDOWN: st[k] = d
                    elif st[k] == d: st[k] = 0
                    return True
            def put(i):
                bx, by, bw, bh = self.rows()[i]
                st['v'][i] = max(0.0, min(1.0, (x - bx) / bw))
            if ev.type == pg.MOUSEBUTTONDOWN and ev.button == 1:
                for i, (bx, by, bw, bh) in enumerate(self.rows()):
                    if by - bh * 0.5 <= y <= by + bh * 1.5 and bx - 20 <= x <= bx + bw + 20:
                        st['drag'] = i
                        put(i)
                        return True
            if ev.type == pg.MOUSEMOTION and st['drag'] is not None: put(st['drag'])
            if ev.type == pg.MOUSEBUTTONUP and ev.button == 1: st['drag'] = None
        def wave(self, cv, v, color, w, h, jit, t):
            import random
            amp, fr = h * (0.08 + 0.36 * v[0]), 1.0 + 4.0 * v[1]
            pts = []
            for i in range(0, 161):
                u = i / 160.0
                y = vne_math.sin(2 * vne_math.pi * (fr * u + v[2])) * amp
                if jit: y += random.uniform(-1, 1) * jit * h * 0.12
                pts.append((u * w, h / 2.0 + y))
            for o in (-1.0, 0.0, 1.0): cv.aalines(color, False, [(a, b + o) for a, b in pts])
        def render(self, w, h, at, sat):
            st, (acc, ok, bad) = self.st, self.cols
            w, h = self.size()
            H = config.screen_height
            rv = renpy.Render(w, h)
            sh = int(H * 0.31)
            self.box(rv, "#0b0c10", 0, 0, w, sh)
            for i in range(1, 10): self.box(rv, "#ffffff12", w * i / 10, 0, 1, sh)
            for i in range(1, 6): self.box(rv, "#ffffff12", 0, sh * i / 6, w, 1)
            r = renpy.Render(w, sh)
            cv = r.canvas()
            t = st.get('clk', 0.0)
            self.wave(cv, st['goal'], Color(ok if st['done'] else "#c8ccd8"), w, sh, 0 if st['done'] else st['jit'], t)
            self.wave(cv, st['goal'] if st['done'] else st['v'], Color(ok if st['done'] or st['clar'] >= 1.0 else acc), w, sh, 0, t)
            rv.blit(r, (0, 0))
            for i, (bx, by, bw, bh) in enumerate(self.rows()):
                self.txt(rv, self.NAMES[i], w * 0.11, by - bh * 0.1, int(H * 0.022), "#c8ccd8")
                self.box(rv, "#0b0c10", bx, by + bh * 0.3, bw, bh * 0.4)
                self.box(rv, acc, bx, by + bh * 0.3, bw * st['v'][i], bh * 0.4)
                self.box(rv, "#ffffff", bx + bw * st['v'][i] - bh * 0.25, by, bh * 0.5, bh)
            renpy.redraw(self, 0)
            return rv`.split("\n").slice(1));
      out.push("");
      const rdBody = (view, hint, extra = []) => ["modal True", "zorder 150"].concat([
        "if bg:", `    add Transform(bg, xysize=(${W}, ${H}))`, 'add Solid("#000000aa")',
        'use vne_mg_top(title, st["left"] if limit and not (st["done"] or st["lost"]) else None)',
        "frame:", "    xalign 0.5 yalign 0.5 padding (36, 28)", '    background Solid("#1e2026f2")',
        "    vbox:", "        spacing 18",
        `        add ${view}(st, ("#ffd27a", "#7affb0", "#ff7a7a"))`,
        ...extra,
        "        fixed:", `            xysize (int(${W} * 0.62), int(${H} * 0.13))`,
        `            add DynamicDisplayable(vne_rd_text, g=st, width=int(${W} * 0.6), cols=("#ffffff", "#7affb0")) align (0.5, 0.5)`,
        `        text ("Время вышло" if st["lost"] else "Сигнал пойман" if st["done"] else ${hint}) size 22 color ("#ff7a7a" if st["lost"] else "#7affb0" if st["done"] else "#c8ccd8") xalign 0.5`,
        'if st["done"]:', '    textbutton "Дальше" style "vne_mg_btn" action Return(True) xalign 0.5 yalign 0.96',
        '    key "K_RETURN" action Return(True)', '    key "K_SPACE" action Return(True)',
        'if st["lost"]:', "    timer 1.4 action Return(False)",
        'if cancel and not (st["done"] or st["lost"]):', '    textbutton "Уйти" style "vne_mg_btn" action Return(False) xalign 0.97 yalign 0.96']);
      out.push('screen vne_mg_radio(stations, tol=0.3, hold=1.5, limit=0, snd=True, title="", cancel=True, bg=None):');
      emit(1, "default st = vne_rd_new(stations, tol, hold, limit, snd)");
      for (const l of rdBody("VNERadioView", `"Ведите пальцем по шкале" if ${TOUCH} else "Мышь, колесо или ← → — крутить шкалу"`, [
        "        hbox:", "            spacing 16 xalign 0.5",
        ...[["−1", -1], ["−0.1", -0.1], ["+0.1", 0.1], ["+1", 1]].map(([t, d]) => `            textbutton "${t}" style "vne_mg_btn" action Function(vne_rd_shift, st, ${d}) sensitive not (st["done"] or st["lost"])`)])) emit(1, l);
      out.push("");
      out.push('screen vne_mg_signal(text="", voice=None, tol=0.06, phase=False, jitter=0.0, hold=1.0, limit=0, snd=True, title="", cancel=True, bg=None):');
      emit(1, "default st = vne_sg_new(text, voice, tol, phase, jitter, hold, limit, snd)");
      for (const l of rdBody("VNESignalView", '"Подгоните свою волну под серую"')) emit(1, l);
      out.push("");
    }
    if (mashUsed) {
      out.push(...String.raw`
init python:
    def vne_ms_new(n, decay, start, limit, snd):
        return {'p': start, 'gain': 1.0 / max(1, n), 'decay': decay, 'tug': start > 0, 'n': 0, 'pulse': 0.0, 'limit': limit, 'left': limit, 'snd': snd, 'done': False, 'lost': False}
    def vne_ms_tick(st):
        now, dt = vne_mg_step(st)
        st['pulse'] = max(0.0, st['pulse'] - dt * 7)
        if st['done'] or st['lost'] or not st['n']: return
        st['p'] = max(0.0, st['p'] - st['decay'] * dt)
        if st['tug'] and st['p'] <= 0:
            st['lost'] = True
            renpy.restart_interaction()
    def vne_ms_hit(st):
        if st['done'] or st['lost']: return
        st['n'] += 1
        st['p'], st['pulse'] = min(1.0, st['p'] + st['gain']), 1.0
        vne_mg_snd(st, 'key')
        if st['p'] >= 0.999:
            st['done'] = True
            vne_mg_snd(st, 'ok')
            renpy.restart_interaction()
    VNE_MS_BTN = vne_svg('mash', 400, 400, '<defs><linearGradient id="a" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="400"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#b9bcc6"/></linearGradient></defs><circle cx="200" cy="206" r="190" fill="#0c0d11"/><circle cx="200" cy="200" r="186" fill="url(#a)"/><circle cx="200" cy="200" r="158" fill="#d8dae2"/>')
    class VNEMashView(VNEMgView):
        tick = staticmethod(vne_ms_tick)
        def __init__(self, st, cols, img=None, word="", **kw):
            super(VNEMashView, self).__init__(st, cols, **kw)
            self.img, self.word = img, word
        def act(self, ev, x, y, pg):
            if (ev.type == pg.MOUSEBUTTONDOWN and ev.button == 1) or (ev.type == pg.KEYDOWN and self.key(ev, 'SPACE', 'RETURN') and not getattr(ev, 'repeat', False)):
                vne_ms_hit(self.st)
                return True
        def render(self, w, h, at, sat):
            import random
            st, (acc, ok, bad) = self.st, self.cols
            W, H = config.screen_width, config.screen_height
            rv = renpy.Render(W, H)
            cx, cy, k = W / 2.0, H * 0.42, 1.0 - 0.1 * st['pulse']
            if self.img:
                r = renpy.render(Transform(self.img, fit="contain", xysize=(int(W * 0.5 * k), int(H * 0.5 * k))), W, H, 0, 0)
                j = random.uniform(-6, 6) * st['pulse']
                rv.blit(r, (int(cx - r.width / 2 + j), int(cy - r.height / 2)))
            else:
                s = H * 0.36 * k
                self.pic(rv, VNE_MS_BTN, cx, cy, s, s)
                self.txt(rv, self.word, cx, cy - H * 0.032 * k, int(H * 0.05 * k), "#22252c")
            bw, bh, by = W * 0.55, H * 0.055, H * 0.74
            self.box(rv, "#0b0c10", cx - bw / 2 - 4, by - 4, bw + 8, bh + 8)
            self.box(rv, ok if st['done'] else bad if st['tug'] and st['p'] < 0.2 else acc, cx - bw / 2, by, bw * st['p'], bh)
            renpy.redraw(self, 0)
            return rv`.split("\n").slice(1));
      out.push("");
      out.push('screen vne_mg_mash(n=25, decay=0.12, start=0.0, limit=10, img=None, word="Жми!", snd=True, title="", cancel=True, bg=None):');
      for (const l of ["modal True", "zorder 150",
        "default st = vne_ms_new(n, decay, start, limit, snd)",
        "if bg:", `    add Transform(bg, xysize=(${W}, ${H}))`, 'add Solid("#000000aa")',
        'add VNEMashView(st, ("#ffd27a", "#7affb0", "#ff7a7a"), img, word)',
        'use vne_mg_top(title, st["left"] if limit and not (st["done"] or st["lost"]) else None)',
        `text ("Получилось!" if st["done"] else "Не вышло" if st["lost"] else "Быстро нажимайте на экран" if ${TOUCH} else "Быстро кликайте мышкой или жмите пробел") size 24 color ("#7affb0" if st["done"] else "#ff7a7a" if st["lost"] else "#c8ccd8") xalign 0.5 yalign 0.85 outlines [(2, "#000000aa", 0, 0)]`,
        'if st["done"]:', "    timer 1.0 action Return(True)", 'if st["lost"]:', "    timer 1.2 action Return(False)",
        'if cancel and not (st["done"] or st["lost"]):', '    textbutton "Уйти" style "vne_mg_btn" action Return(False) xalign 0.97 yalign 0.96']) emit(1, l);
      out.push("");
    }
    if (stalkUsed) {
      out.push(...String.raw`
init python:
    VNE_SL = {
        'back': vne_svg('sl_back', 300, 760, '${STALK_ART.back}'),
        'face': vne_svg('sl_face', 300, 760, '${STALK_ART.face}'),
    }
    VNE_SL_NEAR, VNE_SL_FAR = 0.05, 0.34
    def vne_sl_new(mode, secs, every, warn, look, mistakes, feint, lag, limit, snd):
        # p — где игрок, q — где цель (доли пути); цель проходит путь за secs секунд
        return {'mode': mode, 'v': 1.0 / max(2.0, secs), 'every': every, 'warn': warn, 'look': look, 'max': mistakes, 'feint': feint, 'lag': lag and mode == 'follow', 'limit': limit, 'left': limit, 'snd': snd,
            'p': 0.0, 'q': 0.17, 'go': False, 'on': False, 'c': 0.0, 'at': 0.0, 'until': every * 0.7, 'ph': 'walk', 'face': 0.0, 'bob': 0.0, 'step': 0.0, 'errs': 0, 'far': False, 'why': '', 'done': False, 'lost': False}
    def vne_sl_go(st, on):
        st['go'] = on
        if on and not st['on']:
            st['on'] = True
            renpy.restart_interaction()
    def vne_sl_turn(st):
        import random
        p = st['ph']
        if p == 'walk': n, t = 'warn', st['warn']
        elif p == 'warn' and not (st['feint'] and random.random() < 0.35): n, t = 'look', st['look'] * random.uniform(0.7, 1.4)
        else: n, t = 'walk', st['every'] * random.uniform(0.5, 1.4)
        if n == 'warn': vne_mg_snd(st, 'pin')
        st['ph'], st['at'], st['until'] = n, st['c'], st['c'] + t
    def vne_sl_tick(st):
        import time
        # игра стояла (меню паузы): отпускание кнопки могло пройти мимо
        if time.time() - st.get('wall', time.time()) > 0.4: st['go'] = False
        now, dt = vne_mg_step(st)
        turn = 1.0 if st['ph'] in ('look', 'seen') or st['why'] == 'seen' else 0.0
        st['face'] += max(-dt * 6, min(dt * 6, turn - st['face']))
        if st['done'] or st['lost'] or not st['on']: return
        st['c'] += dt
        if st['c'] >= st['until']: vne_sl_turn(st)
        go = st['go'] and st['ph'] != 'seen'
        if go and st['ph'] == 'look' and st['c'] > st['at'] + 0.25:
            st['errs'] += 1
            vne_mg_snd(st, 'deny')
            st['ph'], st['at'], st['until'] = 'seen', st['c'], st['c'] + 1.2
            if st['errs'] > st['max']: st['lost'], st['why'] = True, 'seen'
            renpy.restart_interaction()
            return
        if st['mode'] == 'follow' and st['ph'] == 'walk': st['q'] += st['v'] * dt
        if go:
            st['p'] += st['v'] * dt * (1.3 if st['mode'] == 'follow' else 1.0)
            if st['mode'] == 'follow': st['p'] = min(st['p'], st['q'] - VNE_SL_NEAR)
            st['bob'] += dt
            st['step'] += dt
            if st['step'] >= 0.45:
                st['step'] = 0.0
                if st['ph'] != 'warn': vne_mg_snd(st, 'step')
        gap = st['q'] - st['p']
        far = st['lag'] and gap > VNE_SL_FAR * 0.7
        if st['lag'] and gap > VNE_SL_FAR: st['lost'], st['why'] = True, 'lag'
        elif (st['q'] if st['mode'] == 'follow' else st['p']) >= 1.0:
            st['done'] = True
            vne_mg_snd(st, 'ok')
        if far != st['far'] or st['done'] or st['lost']:
            st['far'] = far
            renpy.restart_interaction()
    class VNEStalkView(VNEMgView):
        tick = staticmethod(vne_sl_tick)
        def __init__(self, st, cols, imgs=(None, None), half=False, bg=None, **kw):
            super(VNEStalkView, self).__init__(st, cols, **kw)
            f, b = imgs
            self.half, self.bg = half, bg
            self.front = f or VNE_SL['face']
            # картинки спиной нет — та же картинка тёмным силуэтом
            self.back = b or (Transform(f, matrixcolor=TintMatrix("#12141c")) if f else VNE_SL['back'])
        def act(self, ev, x, y, pg):
            if (ev.type in (pg.MOUSEBUTTONDOWN, pg.MOUSEBUTTONUP) and ev.button == 1) or self.key(ev, 'SPACE', 'RETURN', 'UP', 'w'):
                vne_sl_go(self.st, ev.type in (pg.MOUSEBUTTONDOWN, pg.KEYDOWN))
                return True
        def render(self, w, h, at, sat):
            st, (acc, ok, bad, wh) = self.st, self.cols
            W, H = config.screen_width, config.screen_height
            rv = renpy.Render(W, H)
            k = 1.0 - (st['q'] - st['p'] - VNE_SL_NEAR) / (VNE_SL_FAR - VNE_SL_NEAR) if st['mode'] == 'follow' else st['p']
            k, sway = max(0.0, min(1.0, k)), abs(vne_math.sin(st['bob'] * 7.0)) * H * 0.006
            if self.bg:
                z = 1.04 + 0.16 * (st['q'] if st['mode'] == 'follow' else st['p'])
                self.pic(rv, self.bg, W / 2.0, H / 2.0 + sway, W * z, H * z)
            fh = H * (0.5 + 0.3 * k if self.half else 0.27 + 0.38 * k)
            feet = H + 2 if self.half else H * (0.70 + 0.16 * k) + sway
            c = vne_math.cos(st['face'] * vne_math.pi)
            r = renpy.render(Transform(Transform(self.back if c > 0 else self.front, fit="contain", xysize=(int(W * 0.8), int(fh))), xzoom=max(0.06, abs(c)), subpixel=True), W, H, 0, 0)
            hop = abs(vne_math.sin(st['c'] * 6.0)) * H * 0.006 if st['mode'] == 'follow' and st['on'] and st['ph'] == 'walk' and not self.over() else 0
            top = feet - r.height - hop
            rv.blit(r, (int(W / 2.0 - r.width / 2), int(top)))
            if st['ph'] == 'look' and not self.over(): self.box(rv, bad + "1c", 0, 0, W, H)
            if st['ph'] == 'seen' or st['why'] == 'seen': self.box(rv, bad + "40", 0, 0, W, H)
            m = "" if st['done'] else "!" if st['ph'] in ('look', 'seen') else "?" if st['ph'] == 'warn' else ""
            if m:
                y, n = max(H * 0.1, top - H * 0.09), int(H * 0.08)
                self.txt(rv, m, W / 2.0 + 3, y + 3, n, "#000000")
                self.txt(rv, m, W / 2.0, y, n, acc if m == "?" else bad)
            bw, bh, by = W * 0.5, H * 0.022, H * 0.845
            bx = (W - bw) / 2
            self.box(rv, "#0b0c10", bx - 4, by - 4, bw + 8, bh + 8)
            if st['lag']: self.box(rv, bad + "60", bx, by, bw * max(0.0, min(1.0, st['q'] - VNE_SL_FAR)), bh)
            self.box(rv, ok if st['done'] else bad if st['lost'] or st['far'] else acc, bx, by, bw * min(1.0, st['p']), bh)
            if st['mode'] == 'follow': self.box(rv, wh, bx + bw * min(1.0, st['q']) - 4, by - 8, 8, bh + 16)
            renpy.redraw(self, 0)
            return rv`.split("\n").slice(1));
      out.push("");
      out.push('screen vne_mg_stalk(mode="follow", secs=12, every=3.0, warn=0.6, look=1.5, mistakes=2, feint=False, lag=True, limit=0, imgs=(None, None), half=False, snd=True, title="", cancel=True, bg=None):');
      for (const l of ["modal True", "zorder 150",
        "default st = vne_sl_new(mode, secs, every, warn, look, mistakes, feint, lag, limit, snd)",
        'add VNEStalkView(st, ("#ffd27a", "#7affb0", "#ff7a7a", "#ffffff"), imgs, half, bg)',
        'use vne_mg_top(title, st["left"] if limit and not (st["done"] or st["lost"]) else None, ("Попались: %d / %d" % (st["errs"], mistakes)) if mistakes else "")',
        "frame:", "    xalign 0.5 yalign 0.95 padding (22, 10)", '    background Solid("#000000b0")',
        '    if st["done"]:', '        text "Получилось!" size 26 color "#7affb0"',
        '    elif st["lost"]:', '        text ("Цель ушла" if st["why"] == "lag" else "Вас заметили" if st["why"] == "seen" else "Время вышло") size 26 color "#ff7a7a"',
        '    elif not st["on"]:', `        text ("Держите палец на экране — идёте, уберите — замрёте" if ${TOUCH} else "Держите кнопку мыши или пробел — идёте, отпустите — замрёте") size 24 color "#ffffff"`,
        '    elif st["far"]:', '        text "Цель уходит — догоняйте!" size 24 color "#ff7a7a"',
        "    else:", '        text ("Не попадайтесь на глаза и не отставайте" if st["lag"] else "Не попадайтесь на глаза") size 24 color "#ffffff"',
        'if st["done"]:', "    timer 1.2 action Return(True)", 'if st["lost"]:', "    timer 1.4 action Return(False)",
        'if cancel and not (st["done"] or st["lost"]):', '    textbutton "Уйти" style "vne_mg_btn" action Return(False) xalign 0.97 yalign 0.96']) emit(1, l);
      out.push("");
    }
    if (touchUsed) {
      // место: (0 имя, 1 x, 2 y, 3 w, 4 h, 5 контур, 6 реакция, 7 условие, 8 отказ, 9 что меняется, 10 что меняется при отказе, 11 картинка реакции, 12 звук, 13 главное, 14 каждый раз, 15 номер перехода)
      out.push(...String.raw`
init python:
    def vne_tc_open(z):
        if not z[7]: return True
        try: return bool(renpy.python.py_eval(z[7]))
        except Exception: return False
    def vne_tc_hit(st, i, zones, mistakes):
        if st['over'] is not None: return
        z = zones[i]
        ok = vne_tc_open(z)
        first = i not in (st['got'] if ok else st['no'])
        if ok and i not in st['got']: st['got'].append(i)
        if not ok and i not in st['no']: st['no'].append(i)
        if first or z[14]:
            for var, n, rel in (z[9] if ok else z[10]):
                if rel: vne_rel(var, "+", n)
                else: setattr(renpy.store, var, getattr(renpy.store, var, 0) + n)
            if z[9] or z[10]: vne_clamp()
        st['msg'], st['bad_msg'] = (z[6] or z[0]) if ok else (z[8] or "Пока нельзя"), not ok
        if ok:
            if z[11]: st['img'] = z[11]
            if z[12] and renpy.loadable(z[12]): renpy.sound.play(z[12])
            keys = [k for k, q in enumerate(zones) if q[13]]
            if z[15] is not None: st['over'] = "go%d" % z[15]
            elif keys and all(k in st['got'] for k in keys): st['over'] = True
        else:
            st['bad'] += 1
            if mistakes is not None and st['bad'] > mistakes: st['over'] = False
        renpy.restart_interaction()`.split("\n").slice(1));
      out.push("");
      out.push('screen vne_mg_touch(bg, zones, show="hover", mistakes=None, who=None, title="", cancel=True):');
      for (const l of ["modal True", "zorder 150",
        "default st = {'got': [], 'no': [], 'bad': 0, 'msg': '', 'bad_msg': False, 'img': None, 'over': None}",
        `$ sw, sh = ${W}, ${H}`,
        "$ keyed = any(z[13] for z in zones)",
        'if st["img"] or bg:', '    add Transform(st["img"] or bg, xysize=(sw, sh))',
        'if st["over"] is None:',
        "    for i, z in enumerate(zones):",
        "        $ ox, oy, ow, oh = int(z[1] * sw), int(z[2] * sh), max(10, int(z[3] * sw)), max(10, int(z[4] * sh))",
        "        button:",
        "            pos (ox, oy) xysize (ow, oh) padding (0, 0)",
        "            background None",
        "            focus_mask (VNEPolyMask(z[5], ow, oh) if z[5] else None)",
        '            hover_foreground ((VNEPoly(z[5], "#ffffff22") if z[5] else Solid("#ffffff22")) if show != "none" else None)',
        "            action Function(vne_tc_hit, st, i, zones, mistakes)",
        '            if show == "dots":',
        '                text "●" font "DejaVuSans.ttf" size 40 align (0.5, 0.5) color ("#8a8fa0" if not vne_tc_open(z) else "#7affb0" if i in st["got"] else "#ffd27a") outlines [(3, "#000000aa", 0, 0)]',
        "            else:", "                null",
        'use vne_mg_top(title, None, ("Нельзя: %d / %d" % (st["bad"], mistakes)) if mistakes else "")',
        'if st["msg"]:',
        "    frame:",
        "        xalign 0.42 yalign 0.96 padding (26, 14) xmaximum int(sw * 0.62)",
        '        background Solid("#000000c8")',
        "        vbox:", "            spacing 4",
        "            if who:", "                text who[0] size 26 color who[1]",
        '            text st["msg"] size 28 color ("#ff7a7a" if st["bad_msg"] else "#ffffff")',
        'if st["over"] is not None:',
        "    button:", "        xysize (sw, sh) background None", '        action Return(st["over"])',
        '    key "K_RETURN" action Return(st["over"])', '    key "K_SPACE" action Return(st["over"])',
        "elif not keyed:", '    textbutton "Закончить" style "vne_mg_btn" action Return(True) xalign 0.98 yalign 0.96',
        "elif cancel or any(z[13] and z[7] for z in zones):", '    textbutton "Уйти" style "vne_mg_btn" action Return(False) xalign 0.97 yalign 0.96']) emit(1, l);
      out.push("");
    }
    // ---- фонарик, рисование знака, рецепт, проверка навыка, подарки ----
    if (lightUsed) {
      out.push(...String.raw`
init python:
    VNE_LIGHT = vne_svg('light', 512, 512, '<defs><radialGradient id="a" gradientUnits="userSpaceOnUse" cx="256" cy="256" r="256"><stop offset="0" stop-color="#000000" stop-opacity="0"/><stop offset="0.6" stop-color="#000000" stop-opacity="0.12"/><stop offset="0.85" stop-color="#000000" stop-opacity="0.7"/><stop offset="1" stop-color="#000000" stop-opacity="1"/></radialGradient></defs><rect x="0" y="0" width="512" height="512" fill="url(#a)"/>')
    class VNELight(renpy.Displayable):
        # темнота с пятном света вокруг указателя; на телефоне первое касание светит, второе — нажимает
        def __init__(self, st, r, **kw):
            super(VNELight, self).__init__(**kw)
            self.st, self.r = st, max(20, int(r))
        def __eq__(self, o):
            return type(self) is type(o) and self.st is o.st and self.r == o.r
        __hash__ = renpy.Displayable.__hash__
        def event(self, ev, x, y, at):
            import pygame
            st = self.st
            left = getattr(ev, 'button', 1) == 1
            if ev.type == pygame.MOUSEBUTTONDOWN and left:
                p = st['pos']
                st['down'], st['lit'] = (x, y), p is not None and vne_math.hypot(x - p[0], y - p[1]) < self.r * 0.8
            if ev.type in (pygame.MOUSEMOTION, pygame.MOUSEBUTTONDOWN, pygame.MOUSEBUTTONUP):
                st['pos'] = (x, y)
                renpy.redraw(self, 0)
            if ev.type == pygame.MOUSEBUTTONUP and left and st['down'] and renpy.variant("touch"):
                d, st['down'] = st['down'], None
                if not st['lit'] or vne_math.hypot(x - d[0], y - d[1]) > self.r * 0.3: raise renpy.IgnoreEvent()
        def render(self, w, h, at, sat):
            rv = renpy.Render(w, h)
            if self.st['pos'] is None and not renpy.variant("touch"): self.st['pos'] = renpy.get_mouse_pos()
            px, py = self.st['pos'] or (w / 2, h / 2)
            r = self.r
            x0, y0 = int(px) - r, int(py) - r
            x1, y1 = x0 + 2 * r, y0 + 2 * r
            def box(a, b, c, d):
                a, b, c, d = max(0, a), max(0, b), min(int(w), c), min(int(h), d)
                if c > a and d > b: rv.blit(renpy.render(Solid("#000000", xysize=(c - a, d - b)), c - a, d - b, 0, 0), (a, b))
            box(0, 0, w, y0)
            box(0, y1, w, h)
            box(0, y0, x0, y1)
            box(x1, y0, w, y1)
            rv.blit(renpy.render(Transform(VNE_LIGHT, xysize=(2 * r, 2 * r)), 2 * r, 2 * r, 0, 0), (x0, y0))
            return rv`.split("\n").slice(1));
      out.push("");
    }
    if (runeUsed || cookUsed || rollUsed) {
      out.push(...String.raw`
init python:
    def vne_dot(color):
        # круглая точка и мягкое сияние нужного цвета
        c = color[:7]
        return vne_svg('dot' + c[1:], 64, 64, '<circle cx="32" cy="32" r="31" fill="%s"/>' % c)
    def vne_glow(color):
        c = color[:7]
        return vne_svg('glow' + c[1:], 128, 128, '<defs><radialGradient id="a" gradientUnits="userSpaceOnUse" cx="64" cy="64" r="64"><stop offset="0" stop-color="%s" stop-opacity="1"/><stop offset="0.25" stop-color="%s" stop-opacity="0.55"/><stop offset="1" stop-color="%s" stop-opacity="0"/></radialGradient></defs><rect x="0" y="0" width="128" height="128" fill="url(#a)"/>' % (c, c, c))`.split("\n").slice(1));
      out.push("");
    }
    if (runeUsed) {
      out.push(...String.raw`
default vne_score = 0
init python:
    def vne_rn_path(pts, n):
        # контур из n + 1 точек через равные промежутки
        ln = [0.0]
        for a, b in zip(pts, pts[1:]): ln.append(ln[-1] + vne_math.hypot(b[0] - a[0], b[1] - a[1]))
        r, k = [], 0
        for i in range(n + 1):
            d = ln[-1] * i / n
            while k < len(pts) - 2 and ln[k + 1] < d: k += 1
            s = ln[k + 1] - ln[k]
            t = (d - ln[k]) / s if s > 0 else 0.0
            r.append((pts[k][0] + (pts[k + 1][0] - pts[k][0]) * t, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t))
        return r
    def vne_rn_new(pts, tol, need, tries, limit, memory, snd):
        return {'p': vne_rn_path(pts, 240), 'tol': tol, 'need': need, 'tries': tries or None, 'memory': memory, 'show': memory, 'i': -1, 'hit': set(), 'on': 0, 'off': 0, 'q': None, 'draw': False, 'trail': [], 'sp': [], 'score': None, 'until': 0.0, 'msg': '', 'clk': 0.0, 'limit': limit, 'left': limit, 'snd': snd, 'done': False, 'lost': False}
    def vne_rn_reset(st):
        st['i'], st['hit'], st['on'], st['off'], st['q'], st['draw'], st['trail'], st['score'] = -1, set(), 0, 0, None, False, [], None
    def vne_rn_spark(st, x, y, n, power):
        import random
        for i in range(n):
            a, v = random.uniform(0, 6.283), random.uniform(0.2, 1.0) * power
            st['sp'].append([x, y, vne_math.cos(a) * v, vne_math.sin(a) * v - power * 0.3, random.uniform(0.35, 0.9)])
        del st['sp'][:-160]
    def vne_rn_begin(st, x, y):
        a = st['p'][0]
        if vne_math.hypot(x - a[0], y - a[1]) > max(st['tol'] * 2.2, 0.09):
            st['msg'] = "Начните с горящей точки"
            renpy.restart_interaction()
            return
        vne_rn_reset(st)
        st['draw'], st['i'], st['q'], st['msg'], st['trail'] = True, 0, a, "", [a]
        st['hit'].add(0)
        renpy.restart_interaction()
    def vne_rn_move(st, x, y):
        p, n, tol = st['p'], len(st['p']) - 1, st['tol']
        ox, oy = st['q']
        d = vne_math.hypot(x - ox, y - oy)
        m = max(1, int(vne_math.ceil(d / (tol * 0.4)))) if d > 0.002 else 0
        if not m: return
        for j in range(1, m + 1):
            qx, qy = ox + (x - ox) * j / m, oy + (y - oy) * j / m
            best, bd = None, tol
            # контур ведут по порядку: смотрим только немного вперёд
            for k in range(st['i'], min(n, st['i'] + 18) + 1):
                e = vne_math.hypot(p[k][0] - qx, p[k][1] - qy)
                if e <= tol: st['hit'].add(k)
                if e <= bd: best, bd = k, e
            if best is None: st['off'] += 1
            else:
                st['on'] += 1
                st['i'] = max(st['i'], best)
            if st['i'] >= n - 1:
                x, y = qx, qy
                break
        st['q'] = (x, y)
        st['trail'].append((x, y))
        vne_rn_spark(st, x, y, 2, 0.12)
        if st['i'] >= n - 1: vne_rn_finish(st)
    def vne_rn_finish(st):
        n = len(st['p'])
        st['draw'] = False
        if st['i'] < n * 0.12:
            # едва начал и отпустил — попытка не тратится
            vne_rn_reset(st)
            return
        hits = len([k for k in st['hit'] if k <= st['i']])
        st['score'] = int(round(100.0 * hits / n * st['on'] / max(1, st['on'] + st['off'])))
        renpy.store.vne_score = st['score']
        if st['score'] >= st['need']:
            st['done'] = True
            vne_mg_snd(st, 'ok')
            for k in range(0, n, 6): vne_rn_spark(st, st['p'][k][0], st['p'][k][1], 3, 0.35)
        else:
            vne_mg_snd(st, 'deny')
            st['fails'] = st.get('fails', 0) + 1
            if st['tries'] is not None:
                st['tries'] -= 1
                if st['tries'] <= 0: st['lost'] = True
            st['until'] = st['clk'] + 1.5
        renpy.restart_interaction()
    def vne_rn_tick(st):
        now, dt = vne_mg_step(st)
        st['clk'] = now
        if st['score'] is not None and not st['done'] and not st['lost'] and now >= st['until']:
            vne_rn_reset(st)
            st['show'] = now + st['memory']
            renpy.restart_interaction()
        if dt > 0:
            for s in st['sp']:
                s[0] += s[2] * dt
                s[1] += s[3] * dt
                s[3] += 0.5 * dt
                s[4] -= dt
            st['sp'][:] = [s for s in st['sp'] if s[4] > 0]
    class VNERuneView(VNEMgView):
        tick = staticmethod(vne_rn_tick)
        def geo(self):
            s = config.screen_height * 0.64
            return config.screen_width / 2.0 - s / 2, config.screen_height * 0.5 - s / 2, s
        def act(self, ev, x, y, pg):
            st, (gx, gy, s) = self.st, self.geo()
            if st['score'] is not None: return
            q = (x - gx) / s, (y - gy) / s
            if ev.type == pg.MOUSEBUTTONDOWN and ev.button == 1 and -0.1 < q[0] < 1.1 and -0.1 < q[1] < 1.1:
                vne_rn_begin(st, *q)
                return True
            if st['draw'] and ev.type == pg.MOUSEMOTION:
                vne_rn_move(st, *q)
                return True
            if st['draw'] and ev.type == pg.MOUSEBUTTONUP and ev.button == 1:
                vne_rn_move(st, *q)
                if st['draw']: vne_rn_finish(st)
                return True
        def render(self, w, h, at, sat):
            st, (acc, ok, bad) = self.st, self.cols
            W, H = config.screen_width, config.screen_height
            rv = renpy.Render(W, H)
            gx, gy, s = self.geo()
            P, now = st['p'], st['clk']
            def dots(color, size, pts, kind=vne_dot):
                size = max(4, int(size))
                r = renpy.render(Transform(kind(color), xysize=(size, size)), size, size, 0, 0)
                for x, y in pts: rv.blit(r, (int(gx + x * s - size / 2), int(gy + y * s - size / 2)))
            hidden = st['memory'] and now >= st['show'] and st['score'] is None
            if not hidden:
                dots("#1b2136", H * 0.034, P)
                dots("#5d6b96", H * 0.02, P)
            if st['i'] >= 0:
                part = P[:st['i'] + 1]
                col = ok if st['done'] else bad if st['score'] is not None else acc
                dots(col, H * 0.05, part[::7], vne_glow)
                dots(col, H * 0.018, [q for k, q in enumerate(part) if k in st['hit']])
            elif not hidden and st['score'] is None:
                # бегущий огонёк показывает, куда вести
                k = int((now * 0.3 % 1.0) * (len(P) - 1))
                dots(acc, H * 0.07, [P[max(0, k - j * 4)] for j in range(4)], vne_glow)
            if st['trail']:
                dots("#ffffff", H * 0.007, st['trail'][-400:])
                if st['draw']: dots(acc, H * 0.11, [st['trail'][-1]], vne_glow)
            if st['i'] < 0 and st['score'] is None:
                dots(acc, H * (0.1 + 0.02 * vne_math.sin(now * 5)), [P[0]], vne_glow)
                dots("#ffffff", H * 0.02, [P[0]])
            if st['sp']: dots(ok if st['done'] else acc, H * 0.02, [(a[0], a[1]) for a in st['sp']], vne_glow)
            if st['score'] is not None: self.txt(rv, "%d%%" % st['score'], W / 2.0, H * 0.43, int(H * 0.1), ok if st['done'] else bad)
            renpy.redraw(self, 0)
            return rv`.split("\n").slice(1));
      out.push("");
      out.push('screen vne_mg_rune(pts, tol=0.05, need=70, tries=3, limit=0, memory=0, snd=True, title="", cancel=True, bg=None):');
      for (const l of ["modal True", "zorder 150",
        "default st = vne_rn_new(pts, tol, need, tries, limit, memory, snd)",
        "if bg:", `    add Transform(bg, xysize=(${W}, ${H}))`, 'add Solid("#000000aa")',
        'add VNERuneView(st, ("#ffd27a", "#7affb0", "#ff7a7a"))',
        'use vne_mg_top(title, st["left"] if limit and not (st["done"] or st["lost"]) else None, ("Попыток: %d" % st["tries"]) if st["tries"] is not None else "")',
        'text (("Получилось!" if st["done"] else "Нужно хотя бы %d%%" % need) if st["score"] is not None else "Время вышло" if st["lost"] else st["msg"] or ("Запомните знак и повторите его, не отпуская кнопку" if memory else "Проведите по знаку, не отрывая палец" if ' + TOUCH + ' else "Зажмите кнопку мыши и проведите по знаку")) size 26 color ("#7affb0" if st["done"] else "#ff7a7a" if st["score"] is not None or st["lost"] else "#ffffff") xalign 0.5 yalign 0.9 outlines [(2, "#000000aa", 0, 0)]',
        'if st["done"]:', "    timer 1.6 action Return(True)", 'if st["lost"]:', "    timer 1.6 action Return(False)",
        'if cancel and not (st["done"] or st["lost"]):', '    textbutton "Уйти" style "vne_mg_btn" action Return(False) xalign 0.97 yalign 0.96']) emit(1, l);
      out.push("");
    }
    if (cookUsed) {
      if (!runeUsed) { out.push("default vne_score = 0"); out.push(""); }
      // рисованная посуда: своё место отверстия и два слоя — жидкость между ними
      const CA = mgLook(MG, "cook"), drawnCk = k => CA.art === "drawn" && !String(CA[k] || "").trim(), dPot = drawnCk("cookPot");
      out.push(...String.raw`
init python:
    # шаг: (действие, номер продукта или None, сколько, куда мешать, подпись); продукт: (имя, картинка, предмет сумки, сколько его нужно)
    VNE_CK = {'add': "Положить", 'chop': "Нарезать", 'grind': "Растолочь", 'pour': "Налить", 'stir': "Помешать", 'heat': "Нагреть"}
    VNE_CK_WHAT = {'add': "что положить", 'chop': "что нарезать", 'grind': "что растолочь", 'pour': "что налить"}
    VNE_CK_HUES = ("#5fa863", "#c9785a", "#5b8fd0", "#c7a54a", "#a46bc4", "#4fb0a5", "#cf6f94", "#8b93a5")
    VNE_CK_ICO = {
        'add': vne_svg('ck_add', 64, 64, '<path d="M 32 6 L 32 34 M 20 24 L 32 37 L 44 24" fill="none" stroke="#ffffff" stroke-width="6"/><path d="M 8 38 L 12 58 L 52 58 L 56 38" fill="none" stroke="#ffffff" stroke-width="6"/>'),
        'chop': vne_svg('ck_chop', 64, 64, '<path d="M 6 14 L 42 14 L 42 36 L 18 36 Q 6 30 6 14 Z" fill="#ffffff"/><path d="M 44 18 L 60 18 L 60 28 L 44 28 Z" fill="#c98f55"/><path d="M 6 52 L 58 52" stroke="#ffffff" stroke-width="6"/>'),
        'grind': vne_svg('ck_grind', 64, 64, '<path d="M 8 30 L 56 30 Q 54 56 32 56 Q 10 56 8 30 Z" fill="#ffffff"/><path d="M 34 28 L 50 6" stroke="#c98f55" stroke-width="9"/>'),
        'pour': vne_svg('ck_pour', 64, 64, '<path d="M 14 10 L 46 10 L 42 40 L 18 40 Z" fill="none" stroke="#ffffff" stroke-width="6"/><path d="M 32 46 L 38 55 Q 38 62 32 62 Q 26 62 26 55 Z" fill="#7cc4ff"/>'),
        'stir': vne_svg('ck_stir', 64, 64, '<path d="M 50 20 A 22 22 0 1 0 54 38" fill="none" stroke="#ffffff" stroke-width="6"/><path d="M 40 22 L 58 24 L 56 6 Z" fill="#ffffff"/>'),
        'heat': vne_svg('ck_heat', 64, 64, '<path d="M 32 4 Q 54 26 50 42 Q 46 60 32 60 Q 18 60 14 42 Q 12 32 22 22 Q 24 32 30 32 Q 36 22 32 4 Z" fill="#ff9d4d"/><path d="M 32 34 Q 42 46 32 56 Q 22 46 32 34 Z" fill="#ffe08a"/>'),
    }
    # посуда: задняя стенка, передняя стенка; отверстие — эллипс (cx, cy, rx, ry) на поле 600 x 560
    VNE_CK_POT = {
        'cauldron': ((300, 150, 225, 58), vne_svg('ck_c1', 600, 560, '<ellipse cx="300" cy="150" rx="252" ry="72" fill="#4a4f5c"/><ellipse cx="300" cy="150" rx="228" ry="60" fill="#15171d"/>'),
            vne_svg('ck_c2', 600, 560, '<defs><linearGradient id="a" gradientUnits="userSpaceOnUse" x1="40" y1="0" x2="560" y2="0"><stop offset="0" stop-color="#22252e"/><stop offset="0.35" stop-color="#565c6b"/><stop offset="1" stop-color="#191b22"/></linearGradient></defs><path d="M 150 470 L 120 548 L 156 548 L 190 490 Z" fill="#22252e"/><path d="M 450 470 L 480 548 L 444 548 L 410 490 Z" fill="#191b22"/><path d="M 72 150 A 228 60 0 0 0 528 150 L 552 150 Q 590 330 500 430 Q 420 510 300 510 Q 180 510 100 430 Q 10 330 48 150 Z" fill="url(#a)"/><path d="M 72 150 A 228 60 0 0 0 528 150 L 552 150 A 252 72 0 0 1 48 150 Z" fill="#6a7080"/>')),
        'pot': ((300, 170, 215, 50), vne_svg('ck_p1', 600, 560, '<ellipse cx="300" cy="170" rx="232" ry="60" fill="#aeb6c4"/><ellipse cx="300" cy="170" rx="217" ry="51" fill="#2b2f39"/>'),
            vne_svg('ck_p2', 600, 560, '<defs><linearGradient id="a" gradientUnits="userSpaceOnUse" x1="68" y1="0" x2="532" y2="0"><stop offset="0" stop-color="#7d8696"/><stop offset="0.3" stop-color="#e4e9f1"/><stop offset="0.6" stop-color="#a4acbb"/><stop offset="1" stop-color="#6b7383"/></linearGradient></defs><path d="M 66 250 L 14 250 Q 4 250 4 262 L 4 290 Q 4 302 14 302 L 66 302 L 66 284 L 24 284 L 24 268 L 66 268 Z" fill="#3a3f4b"/><path d="M 534 250 L 586 250 Q 596 250 596 262 L 596 290 Q 596 302 586 302 L 534 302 L 534 284 L 576 284 L 576 268 L 534 268 Z" fill="#3a3f4b"/><path d="M 83 170 A 217 51 0 0 0 517 170 L 532 170 L 526 470 Q 520 505 480 505 L 120 505 Q 80 505 74 470 L 68 170 Z" fill="url(#a)"/>')),
        'glass': ((300, 130, 150, 34), vne_svg('ck_g1', 600, 560, '<ellipse cx="300" cy="130" rx="158" ry="38" fill="#c9dcf0" fill-opacity="0.35"/>'),
            vne_svg('ck_g2', 600, 560, '<path d="M 142 130 L 180 500 Q 184 524 210 524 L 390 524 Q 416 524 420 500 L 458 130" fill="#cfe2f5" fill-opacity="0.12" stroke="#dcebfa" stroke-width="8"/><path d="M 142 130 A 158 38 0 0 0 458 130" fill="none" stroke="#dcebfa" stroke-width="5"/><path d="M 186 190 L 208 470" stroke="#ffffff" stroke-opacity="0.45" stroke-width="12"/>')),
    }
${dPot ? `    VNE_CK_POT = {
        'cauldron': ((300, 153, 180, 65), "gui/bluepy/cauldron.webp", "gui/bluepy/cauldron_front.webp"),
        'pot': ((299, 202, 216, 57), "gui/bluepy/pot.webp", "gui/bluepy/pot_front.webp"),
        'glass': ((300, 107, 167, 16), "gui/bluepy/glass.webp", "gui/bluepy/glass_front.webp"),
    }
` : ""}    VNE_CK_SPOON = vne_svg('ck_spoon', 60, 420, '<path d="M 24 0 L 36 0 L 38 330 L 22 330 Z" fill="#b98a55"/><ellipse cx="30" cy="370" rx="24" ry="46" fill="#a97a47"/>')
    VNE_CK_BOARD = vne_svg('ck_board', 900, 420, '<rect x="0" y="0" width="900" height="420" rx="36" fill="#7a5230"/><rect x="12" y="12" width="876" height="396" rx="28" fill="#c0905a"/><path d="M 20 110 L 880 100 M 20 210 L 880 222 M 20 320 L 880 312" stroke="#a87a48" stroke-width="4"/>')
    VNE_CK_KNIFE = vne_svg('ck_knife', 160, 560, '<path d="M 60 0 L 100 0 L 100 190 L 60 190 Z" fill="#5a3b22"/><path d="M 56 190 L 126 190 L 126 520 Q 60 500 56 420 Z" fill="#dfe5ee"/><path d="M 108 196 L 126 196 L 126 520 L 108 514 Z" fill="#a9b2c0"/>')
    VNE_CK_MORTAR = vne_svg('ck_mortar', 600, 420, '<path d="M 50 70 A 250 52 0 0 0 550 70 Q 548 330 380 360 L 400 400 L 200 400 L 220 360 Q 52 330 50 70 Z" fill="#8c93a1"/><path d="M 50 70 A 250 52 0 0 0 550 70 L 546 104 A 246 52 0 0 1 54 104 Z" fill="#aab1bf"/>')
    VNE_CK_HOLE = vne_svg('ck_hole', 600, 420, '<ellipse cx="300" cy="70" rx="250" ry="52" fill="#3c4049"/>')
    VNE_CK_PESTLE = vne_svg('ck_pestle', 100, 460, '<path d="M 36 0 L 64 0 L 68 330 L 32 330 Z" fill="#b8bfcc"/><ellipse cx="50" cy="380" rx="40" ry="72" fill="#d2d8e2"/>')
    VNE_CK_JUG = vne_svg('ck_jug', 300, 520, '<path d="M 30 10 L 270 10 L 250 480 Q 248 510 220 510 L 80 510 Q 52 510 50 480 Z" fill="#cfe2f5" fill-opacity="0.15" stroke="#dcebfa" stroke-width="8"/>')
    VNE_CK_FIRE = vne_svg('ck_fire', 300, 160, '<path d="M 10 160 Q 0 100 40 60 Q 50 100 74 96 Q 80 40 130 6 Q 130 60 164 78 Q 190 60 190 30 Q 240 80 226 112 Q 254 104 260 80 Q 300 120 290 160 Z" fill="#ff8a3d"/><path d="M 60 160 Q 60 120 92 110 Q 110 130 120 120 Q 126 90 150 74 Q 160 110 184 122 Q 200 124 206 116 Q 240 136 236 160 Z" fill="#ffd66b"/>')
    VNE_CK_LOGS = vne_svg('ck_logs', 560, 130, '<path d="M 40 118 L 520 118" stroke="#ff7a2d" stroke-width="16"/><path d="M 34 96 L 330 66" stroke="#2a1a10" stroke-width="58" stroke-linecap="round"/><path d="M 34 96 L 330 66" stroke="#5e3b22" stroke-width="48" stroke-linecap="round"/><path d="M 526 96 L 250 70" stroke="#2a1a10" stroke-width="58" stroke-linecap="round"/><path d="M 526 96 L 250 70" stroke="#6e4728" stroke-width="48" stroke-linecap="round"/><circle cx="34" cy="96" r="18" fill="#c0905a"/><circle cx="526" cy="96" r="18" fill="#c0905a"/><path d="M 120 84 L 220 74 M 330 76 L 430 86" stroke="#ff9d4d" stroke-width="5" stroke-linecap="round"/>')
    VNE_CK_RING = vne_svg('ck_ring', 140, 44, '<ellipse cx="70" cy="22" rx="64" ry="18" fill="none" stroke="#ffffff" stroke-opacity="0.35" stroke-width="4"/><ellipse cx="70" cy="22" rx="38" ry="10" fill="#000000" fill-opacity="0.16"/>')
    def vne_ck_liquid(c, theme):
        cx, cy, rx, ry = VNE_CK_POT[theme][0]
        if theme == 'glass':
${dPot ? `            return vne_svg('ck_l%s_%s' % (theme, c[1:]), 600, 560, '<path d="M 137 195 L 141 449 A 159 30 0 0 0 459 449 L 463 195 Z" fill="%s" fill-opacity="0.8"/><ellipse cx="300" cy="195" rx="163" ry="21" fill="%s"/><ellipse cx="300" cy="194" rx="150" ry="16" fill="#ffffff" fill-opacity="0.18"/>' % (c, c))
` : String.raw`            return vne_svg('ck_l%s_%s' % (theme, c[1:]), 600, 560, '<path d="M 160 218 L 188 494 Q 190 512 212 512 L 388 512 Q 410 512 412 494 L 440 218 Z" fill="%s" fill-opacity="0.85"/><ellipse cx="300" cy="218" rx="140" ry="30" fill="%s"/><ellipse cx="300" cy="216" rx="126" ry="24" fill="#ffffff" fill-opacity="0.18"/>' % (c, c))
`}        return vne_svg('ck_l%s_%s' % (theme, c[1:]), 600, 560, '<ellipse cx="%d" cy="%d" rx="%d" ry="%d" fill="%s"/><ellipse cx="%d" cy="%d" rx="%d" ry="%d" fill="#ffffff" fill-opacity="0.14"/>' % (cx, cy + 14, rx - 10, ry - 12, c, cx - 40, cy + 8, rx - 90, ry - 30))
    def vne_ck_new(steps, ings, mistakes, minq, limit, snd):
        return {'i': 0, 'sel': None, 'bad': 0, 'max': mistakes, 'minq': minq, 'mg': None, 'q': [], 'msg': "", 'err': False, 'score': None, 'drop': [], 'clk': 0.0, 'steps': steps, 'ings': ings, 'limit': limit, 'left': limit, 'snd': snd, 'done': False, 'lost': False}
    def vne_ck_say(st, msg, err=False):
        st['msg'], st['err'] = msg, err
        renpy.restart_interaction()
    def vne_ck_have(st, k):
        # продукт из сумки: хватает ли его ещё
        it = st['ings'][k][2]
        return not it or vne_has(it)
    def vne_ck_pick(st, k):
        if st['mg'] or st['done'] or st['lost']: return
        st['sel'] = None if st['sel'] == k else k
        vne_mg_snd(st, 'key')
        vne_ck_say(st, "")
    def vne_ck_do(st, act):
        import random
        if st['mg'] or st['done'] or st['lost']: return
        need = act in VNE_CK_WHAT
        if need and st['sel'] is None: return vne_ck_say(st, "Сначала выберите, " + VNE_CK_WHAT[act], True)
        s = st['steps'][st['i']]
        if s[0] != act or (need and s[1] != st['sel']):
            st['bad'] += 1
            vne_mg_snd(st, 'deny')
            if st['max'] is not None and st['bad'] > st['max']:
                st['lost'] = True
                return vne_ck_say(st, "Всё испорчено…", True)
            return vne_ck_say(st, "Нет, по рецепту сейчас не это", True)
        m = {'a': act, 'ing': s[1] if need else None, 'n': s[2], 'dir': s[3], 'p': 0.0, 'q': 100.0, 'hold': False, 'v': 0.0, 'x': 0.0, 'cut': [], 'last': None, 'at': st['clk'], 'warn': 0.0, 'y': 0.5}
        if act == 'pour': m['goal'] = random.uniform(0.45, 0.85)
        st['mg'] = m
        t = renpy.variant("touch")
        vne_ck_say(st, {'add': "", 'chop': "Режьте, когда нож над светлой чертой: " + ("коснитесь экрана" if t else "щелчок или пробел"),
            'grind': "Водите %s вверх и вниз" % ("пальцем" if t else "мышкой"), 'pour': "Держите — льётся. Отпустите у зелёной черты",
            'stir': "Водите %s по кругу%s" % ("пальцем" if t else "мышкой", {'cw': " — по часовой стрелке", 'ccw': " — против часовой стрелки"}.get(s[3], "")),
            'heat': "Держите — огонь сильнее. Не выпускайте стрелку из зелёной зоны"}[act])
    def vne_ck_next(st):
        # шаг выполнен: продукт потрачен, качество записано
        m, s = st['mg'], st['steps'][st['i']]
        st['q'].append(max(0.0, min(100.0, m['q'])))
        if m['ing'] is not None and st['ings'][m['ing']][2]: vne_take(st['ings'][m['ing']][2], 1)
        st['mg'], st['sel'] = None, None
        st['i'] += 1
        if st['i'] < len(st['steps']):
            vne_mg_snd(st, 'click')
            return vne_ck_say(st, "Отлично!" if m['q'] >= 90 else "Готово" if m['q'] >= 60 else "Сойдёт…")
        st['score'] = int(round(sum(st['q']) / len(st['q'])))
        renpy.store.vne_score = st['score']
        if st['score'] >= st['minq']:
            st['done'] = True
            vne_mg_snd(st, 'ok')
            vne_ck_say(st, "Готово! Качество: %d%%" % st['score'])
        else:
            st['lost'] = True
            vne_mg_snd(st, 'deny')
            vne_ck_say(st, "Качество %d%%, а нужно %d%%" % (st['score'], st['minq']), True)
    def vne_ck_tick(st):
        now, dt = vne_mg_step(st)
        st['clk'] = now
        m = st['mg']
        if not m or st['done'] or st['lost']: return
        m['warn'] = max(0.0, m['warn'] - dt)
        a = m['a']
        if a == 'add':
            m['p'] = min(1.0, m['p'] + dt / 0.7)
        elif a == 'chop':
            # нож ходит туда-сюда над продуктом
            k = (now - m['at']) * 0.45 % 2.0
            m['x'] = k if k <= 1 else 2 - k
        elif a == 'pour':
            if m['hold']:
                m['v'] += dt * 0.38
                if m['v'] >= 1.0:
                    m['hold'], m['q'], m['p'] = False, 30.0, 1.0
        elif a == 'heat':
            m['v'] = max(0.0, min(1.0, m['v'] + (0.5 if m['hold'] else -0.38) * dt))
            if 0.55 <= m['v'] <= 0.8: m['p'] = min(1.0, m['p'] + dt / max(0.5, m['n']))
            elif m['v'] > 0.8:
                m['q'] -= 18 * dt
                m['warn'] = 0.2
        elif a == 'stir' and m['hold'] in (1, -1): vne_ck_turn(m, m['hold'] * dt * 5.0)
        if m['p'] >= 1.0: vne_ck_next(st)
    def vne_ck_turn(m, d):
        # d — на сколько повернули, радианы; по часовой — плюс
        if m['dir'] == 'cw' and d < 0 or m['dir'] == 'ccw' and d > 0:
            m['q'] -= abs(d) * 3
            m['warn'] = 0.3
        else: m['p'] = min(1.0, m['p'] + abs(d) / (6.2832 * max(1, m['n'])))
        m['x'] += d
    def vne_ck_press(st):
        m = st['mg']
        if m['a'] == 'chop':
            n = max(1, int(m['n']))
            free = [k for k in range(n) if k not in m['cut']]
            if not free: return
            k = min(free, key=lambda k: abs(m['x'] - (k + 1.0) / (n + 1)))
            if abs(m['x'] - (k + 1.0) / (n + 1)) <= min(0.055, 0.45 / (n + 1)):
                m['cut'].append(k)
                m['v'] = st['clk'] + 0.12
                vne_mg_snd(st, 'pin')
                m['p'] = len(m['cut']) / float(n)
            else:
                m['q'] -= 40.0 / n
                m['warn'] = 0.35
                vne_mg_snd(st, 'deny')
        elif m['a'] in ('pour', 'heat'): m['hold'] = True
    def vne_ck_release(st):
        m = st['mg']
        if m['a'] == 'pour' and m['hold']:
            d = m['v'] - m['goal']
            if d >= -0.045:
                m['q'], m['p'] = 100.0 if d <= 0.045 else max(30.0, 100.0 - (d - 0.045) * 350), 1.0
        m['hold'] = False
    class VNECookView(VNEMgView):
        tick = staticmethod(vne_ck_tick)
        def __init__(self, st, cols, theme, color, **kw):
            super(VNECookView, self).__init__(st, cols, **kw)
            self.theme, self.color = theme, color
        def geo(self):
            # поле посуды: левый верхний угол и масштаб
            k = config.screen_height * 0.56 / 560.0
            return config.screen_width * 0.5 - 300 * k, config.screen_height * 0.27, k
        def act(self, ev, x, y, pg):
            st, m = self.st, self.st['mg']
            if not m: return
            a = m['a']
            down = ev.type == pg.MOUSEBUTTONDOWN and ev.button == 1
            up = ev.type == pg.MOUSEBUTTONUP and ev.button == 1
            if a in ('chop', 'pour', 'heat'):
                if down or (ev.type == pg.KEYDOWN and self.key(ev, 'SPACE', 'RETURN')):
                    if ev.type != pg.KEYDOWN or not getattr(ev, 'repeat', False): vne_ck_press(st)
                    return True
                if up or (ev.type == pg.KEYUP and self.key(ev, 'SPACE', 'RETURN')):
                    vne_ck_release(st)
                    return True
            if a == 'stir':
                if ev.type in (pg.KEYDOWN, pg.KEYUP) and self.key(ev, 'LEFT', 'RIGHT', 'a', 'd'):
                    m['hold'] = False if ev.type == pg.KEYUP else 1 if self.key(ev, 'RIGHT', 'd') else -1
                    return True
                if ev.type == pg.MOUSEMOTION or down:
                    gx, gy, k = self.geo()
                    cx, cy, rx, ry = VNE_CK_POT[self.theme][0]
                    dx, dy = x - gx - cx * k, (y - gy - cy * k) * rx / ry * 0.5
                    if vne_math.hypot(dx, dy) > rx * k * 0.12:
                        an = vne_math.atan2(dy, dx)
                        if m['last'] is not None and not down:
                            d = (an - m['last'] + vne_math.pi) % (2 * vne_math.pi) - vne_math.pi
                            if abs(d) < 1.6: vne_ck_turn(m, d)
                        m['last'] = m['ang'] = an
                    return True
            if a == 'grind':
                if ev.type == pg.KEYDOWN and self.key(ev, 'UP', 'DOWN', 'w', 's') and not getattr(ev, 'repeat', False):
                    want = self.key(ev, 'UP', 'w')
                    if m['last'] != want: m['p'], m['last'], m['y'] = min(1.0, m['p'] + 0.5 / max(1, m['n'])), want, 0.0 if want else 1.0
                    return True
                if ev.type == pg.MOUSEMOTION or down:
                    if m['last'] not in (None, True, False) and not down:
                        H = config.screen_height
                        m['p'] = min(1.0, m['p'] + min(0.2, abs(y - m['last']) / (H * 0.5)) / max(1, m['n']))
                        m['y'] = max(0.0, min(1.0, m['y'] + (y - m['last']) / (H * 0.25)))
                    m['last'] = float(y)
                    return True
        def mix(self, t):
            # цвет варева: от воды к готовому
            a, b = Color("#6fa8c9").rgb, Color(self.color).rgb
            return "#%02x%02x%02x" % tuple(int(255 * (p + (q - p) * t)) for p, q in zip(a, b))
        def ing(self, rv, k, cx, cy, s):
            n, im = self.st['ings'][k][:2]
            if im:
                r = renpy.render(Transform(im, fit="contain", xysize=(int(s), int(s))), int(s), int(s), 0, 0)
                rv.blit(r, (int(cx - r.width / 2), int(cy - r.height / 2)))
            else:
                self.pic(rv, vne_dot(VNE_CK_HUES[k % 8]), cx, cy, s * 0.8, s * 0.8)
                self.txt(rv, n[:1].upper(), cx, cy - s * 0.26, int(s * 0.42), "#ffffff")
        def spoon(self, rv, ex, ey, tx, ty, deep, w, alpha):
            # (ex, ey) — где ложка входит в воду, (tx, ty) — конец ручки; погружённая часть бледная
            n = vne_math.hypot(tx - ex, ty - ey)
            ux, uy = (tx - ex) / n, (ty - ey) / n
            mx, my, size = ex + ux * (n - deep) / 2, ey + uy * (n - deep) / 2, int(n + deep)
            for under in (True, False):
                r = renpy.render(Transform(VNE_CK_SPOON, xysize=(int(w), size), rotate=vne_math.degrees(vne_math.atan2(ux, -uy)), subpixel=True, alpha=alpha if under else 1.0), size * 2, size * 2, 0, 0)
                rw, rh = int(r.width), int(r.height)
                x, y = int(mx - r.width / 2), int(my - r.height / 2)
                cut = max(1, min(rh - 1, int(ey) - y))
                if under: rv.blit(r.subsurface((0, cut, rw, rh - cut)), (x, y + cut))
                else: rv.blit(r.subsurface((0, 0, rw, cut)), (x, y))
                if under: self.pic(rv, VNE_CK_RING, ex, ey, w * 1.9, w * 0.6)
        def bar(self, rv, v, y, color, zone=None):
            W, H = config.screen_width, config.screen_height
            bw, bh, x = W * 0.3, H * 0.026, W * 0.35
            self.box(rv, "#0b0c10", x - 3, y - 3, bw + 6, bh + 6)
            if zone: self.box(rv, "#2f7a55", x + bw * zone[0], y, bw * (zone[1] - zone[0]), bh)
            if zone: self.box(rv, color, x + bw * v - 4, y - 5, 8, bh + 10)
            else: self.box(rv, color, x, y, bw * v, bh)
        def render(self, w, h, at, sat):
            import random
            st, (acc, ok, bad) = self.st, self.cols
            W, H = config.screen_width, config.screen_height
            rv = renpy.Render(W, H)
            m, now = st['mg'], st['clk']
            a = m and m['a']
            if a in ('chop', 'grind', 'pour'):
                cx, cy = W * 0.5, H * 0.52
                sx = random.uniform(-5, 5) if m['warn'] > 0 else 0
                if a == 'chop':
                    bw = H * 0.72
                    self.pic(rv, VNE_CK_BOARD, cx + sx, cy + H * 0.05, bw, bw * 0.467)
                    s, x0 = bw * 0.36, cx - bw * 0.36
                    for j in range(2): self.ing(rv, m['ing'], cx - bw * 0.18 + j * bw * 0.36 + sx, cy + H * 0.05, s)
                    n = max(1, int(m['n']))
                    for k in range(n):
                        kx = x0 + bw * 0.72 * (k + 1.0) / (n + 1)
                        self.box(rv, "#3a2a1c" if k in m['cut'] else "#ffffff", kx - 2 + sx, cy - H * 0.06, 6 if k in m['cut'] else 3, H * 0.22)
                    ky = cy - H * 0.11 + (H * 0.09 if now < m['v'] else 0)
                    self.pic(rv, VNE_CK_KNIFE, x0 + bw * 0.72 * m['x'] - H * 0.005, ky, H * 0.09, H * 0.315)
                elif a == 'grind':
                    s = H * 0.42
${drawnCk("cookMortar") ? `                    self.pic(rv, "gui/bluepy/mortar.webp", cx, cy + s * 0.25, s, s * 0.7)\n` : String(CA.cookMortar || "").trim() ? "" : "                    self.pic(rv, VNE_CK_HOLE, cx, cy + s * 0.25, s, s * 0.7)\n"}                    self.ing(rv, m['ing'], cx, cy + s * 0.05, s * 0.3 * (1 - 0.5 * m['p']))
                    self.pic(rv, VNE_CK_PESTLE, cx, cy - s * 0.28 + s * 0.27 * m['y'], s * 0.15, s * 0.64)
                    self.pic(rv, VNE_CK_MORTAR, cx, cy + s * 0.25, s, s * 0.7)
                else:
                    jw, jh = H * 0.24, H * 0.42
                    x0, y1 = cx - jw * 0.36, cy + jh * 0.46
                    lv = jh * 0.9
                    self.box(rv, self.color, x0, y1 - lv * m['v'], jw * 0.72, lv * m['v'])
                    if m['hold']: self.box(rv, self.color, cx - H * 0.008, cy - jh * 0.75, H * 0.016, y1 - lv * m['v'] - cy + jh * 0.75)
                    self.box(rv, ok, cx - jw * 0.62, y1 - lv * (m['goal'] + 0.045), jw * 1.24, lv * 0.09 * 0.18)
                    self.box(rv, ok, cx - jw * 0.62, y1 - lv * (m['goal'] - 0.045), jw * 1.24, lv * 0.09 * 0.18)
                    self.pic(rv, VNE_CK_JUG, cx, cy, jw, jh)
                    self.ing(rv, m['ing'], cx, cy - jh * 0.68, H * 0.09)
            else:
                gx, gy, k = self.geo()
                (cx, cy, rx, ry), back, front = VNE_CK_POT[self.theme]
                lift = random.uniform(-1.5, 1.5) if a == 'heat' and m['v'] > 0.5 else 0
                def lay(d): self.pic(rv, d, gx + 300 * k, gy + 280 * k + lift, 600 * k, 560 * k)
                if a == 'heat':
                    f = 0.35 + m['v'] * 0.8 + 0.06 * vne_math.sin(now * 17)
                    fh = 230 * k * f
                    self.pic(rv, VNE_CK_FIRE, gx + 300 * k, gy + 572 * k - fh / 2, 420 * k, fh)
                lay(back)
                t = min(1.0, (st['i'] + (m['p'] if m else 0)) / float(len(st['steps'])))
                lq = 88 if self.theme == 'glass' else 14
                lay(vne_ck_liquid(self.mix(round(t * 12) / 12.0), self.theme))
                if a == 'heat' and m['v'] > 0.35 or st['done']:
                    for j in range(7):
                        ph = (now * (0.7 + j * 0.13) + j * 0.37) % 1.0
                        bs = H * 0.02 * (0.4 + ph)
                        self.pic(rv, vne_dot("#ffffff"), gx + (cx + rx * 0.7 * vne_math.cos(j * 2.4)) * k, gy + (cy + lq - 8 * ph + ry * 0.4 * vne_math.sin(j * 2.4)) * k, bs * 0.5, bs * 0.5)
                if a == 'stir':
                    an = m.get('ang', m['x']) if not m['hold'] else m['x']
                    bx, by = gx + (cx + rx * 0.55 * vne_math.cos(an)) * k, gy + (cy + lq + ry * 0.45 * vne_math.sin(an)) * k
                    # ручка сходится к руке над посудой; в стакане ложка видна сквозь воду
                    near = 0.8 if self.theme == 'glass' else 0.4
                    self.spoon(rv, bx, by, gx + (cx + rx * 0.55 * near * vne_math.cos(an) + rx * 0.12) * k, gy - 6 * k, (165 if self.theme == 'glass' else 42) * k, 52 * k, 0.55 if self.theme == 'glass' else 0.22)
                if a == 'add':
                    p = m['p']
                    if p < 0.8: self.ing(rv, m['ing'], gx + cx * k, gy + (cy + lq) * k - H * 0.28 * (1 - (p / 0.8) ** 2), H * 0.13)
                    else:
                        for j in range(6):
                            q = (p - 0.8) / 0.2
                            self.pic(rv, vne_dot(self.mix(t)), gx + (cx + (j - 2.5) * 46 * (0.6 + q)) * k, gy + (cy + lq - 90 * vne_math.sin(q * 3.14)) * k, H * 0.014, H * 0.014)
                lay(front)
                if a == 'heat':
                    # языки пламени перед посудой и дрова
                    fh = 120 * k * (f + 0.05 * vne_math.sin(now * 11 + 1))
                    self.pic(rv, Transform(VNE_CK_FIRE, xzoom=-1.0), gx + 300 * k, gy + 572 * k - fh / 2, 300 * k, fh)
                    self.pic(rv, VNE_CK_LOGS, gx + 300 * k, gy + 550 * k, 450 * k, 92 * k)
                if st['done']:
                    for j in range(3): self.pic(rv, vne_glow(ok), gx + cx * k, gy + (cy + lq) * k, H * 0.5, H * 0.24)
            if m and a != 'add':
                y = H * 0.215
                if a == 'heat':
                    self.bar(rv, m['v'], y, bad if m['v'] > 0.8 else "#ffffff", (0.55, 0.8))
                    self.bar(rv, m['p'], y + H * 0.045, ok)
                elif a != 'pour': self.bar(rv, m['p'], y, bad if m['warn'] > 0 else acc)
            renpy.redraw(self, 0)
            return rv`.split("\n").slice(1));
      out.push("");
      out.push('screen vne_mg_cook(steps, ings, tools, theme="cauldron", color="#6fd19a", guide="list", note="", mistakes=None, minq=0, limit=0, snd=True, title="", cancel=True, bg=None):');
      for (const l of ["modal True", "zorder 150",
        "default st = vne_ck_new(steps, ings, mistakes, minq, limit, snd)", 'default book = guide == "list"',
        `$ sw, sh = ${W}, ${H}`, '$ over = st["done"] or st["lost"]',
        "if bg:", "    add Transform(bg, xysize=(sw, sh))", 'add Solid("#000000aa")',
        'add VNECookView(st, ("#ffd27a", "#7affb0", "#ff7a7a"), theme, color)',
        'use vne_mg_top(title, st["left"] if limit and not over else None, ("Ошибок: %d / %d" % (st["bad"], mistakes)) if mistakes else "")',
        "frame:", "    xpos int(sw * 0.015) yalign 0.48 padding (14, 14)", '    background Solid("#1e2026f2")',
        "    vpgrid:", "        cols 2 spacing 10 draggable True mousewheel True", "        xsize int(sw * 0.088) * 2 + 10 ysize min(int(sh * 0.7), (len(ings) + 1) // 2 * (int(sh * 0.17) + 10) - 10)",
        "        for k, q in enumerate(ings):",
        '            $ have = not q[2] or vne_has(q[2])',
        "            button:", "                xysize (int(sw * 0.088), int(sh * 0.17)) padding (6, 6)",
        '                background (Solid("#3a6b4a") if st["sel"] == k else Solid("#2a2d38"))', '                hover_background (Solid("#3a6b4a") if st["sel"] == k else Solid("#3d4256"))',
        '                sensitive have and not st["mg"] and not over',
        "                action Function(vne_ck_pick, st, k)",
        "                has vbox", "                spacing 4 align (0.5, 0.5)",
        "                if q[1]:", '                    add Transform(q[1], xysize=(int(sh * 0.1), int(sh * 0.1)), fit="contain") xalign 0.5',
        "                else:", "                    fixed:", "                        xysize (int(sh * 0.08), int(sh * 0.08)) xalign 0.5", "                        add Transform(vne_dot(VNE_CK_HUES[k % 8]), xysize=(int(sh * 0.08), int(sh * 0.08)))", '                        text q[0][:1].upper() size int(sh * 0.042) color "#ffffff" align (0.5, 0.5)',
        '                text (q[0] + (" ×%d" % vne_count(q[2]) if q[2] else "")) size int(sh * 0.022) color ("#ffffff" if have else "#8a8fa0") xalign 0.5 text_align 0.5 layout "subtitle"',
        "hbox:", "    xalign 0.5 yalign 0.965 spacing 10",
        "    for a in tools:",
        "        button:", '            style "vne_mg_btn" padding (12, 8) xminimum int(sw * 0.082)', '            sensitive not st["mg"] and not over',
        "            action Function(vne_ck_do, st, a)",
        "            has vbox", "            spacing 2 xalign 0.5",
        "            add Transform(VNE_CK_ICO[a], xysize=(int(sh * 0.045), int(sh * 0.045))) xalign 0.5",
        '            text VNE_CK[a] style "vne_mg_btn_text" size int(sh * 0.023) xalign 0.5',
        'if st["msg"]:', '    text st["msg"] size int(sh * 0.028) color ("#ff7a7a" if st["err"] else "#7affb0" if st["done"] else "#ffffff") xalign 0.5 ypos 0.13 outlines [(2, "#000000aa", 0, 0)]',
        'if guide == "book" and not over:', '    textbutton ("Закрыть рецепт" if book else "Рецепт") style "vne_mg_btn" action ToggleScreenVariable("book") xalign 0.985 ypos 0.1',
        "if book:", "    frame:", "        xalign 0.985 ypos 0.19 padding (18, 16) xsize int(sw * 0.235)", '        background Solid("#1e2026f2")',
        "        vbox:", "            spacing 8",
        '            text "Рецепт" size int(sh * 0.032) color "#ffd27a"',
        "            if note:", '                text note size int(sh * 0.024) color "#c8ccd8"',
        "            for k, s in enumerate(steps):",
        // отметки о сделанном видны только в открытом списке; в книге рецепт просто записан
        '                text ("%d. %s" % (k + 1, s[4])) size int(sh * 0.026) color ("#ffffff" if guide != "list" else "#7affb0" if k < st["i"] else "#ffd27a" if k == st["i"] else "#8a8fa0")',
        'if st["done"]:', "    timer 2.2 action Return(True)", 'if st["lost"]:', "    timer 2.0 action Return(False)",
        'if cancel and not over:', '    textbutton "Уйти" style "vne_mg_btn" action Return(False) xalign 0.97 yalign 0.96']) emit(1, l);
      out.push("");
    }
    if (rollUsed) {
      out.push("default vne_roll = 0");
      out.push("default vne_rl_failed = set()");
      out.push("");
      // проверка: (название, кубик, сложность, [(подпись, вид, стат или условие, как считать или сколько)], преимущество, крит, номер)
      out.push("init python:");
      emit(1, `VNE_ROLLS = [${rolls.map(rollRow).join(", ")}]`);
      out.push(...String.raw`
    def vne_rl_mods(i):
        r = []
        for name, kind, a, n in VNE_ROLLS[i][3]:
            if kind == 'stat':
                v = getattr(renpy.store, a, 0)
                r.append((name, int((v - 10) // 2 if n == 'dnd' else v // 10 if n == 'ten' else v)))
            else:
                try: ok = bool(renpy.python.py_eval(a))
                except Exception: ok = False
                if ok: r.append((name, n))
        return r
    def vne_rl_ok(i, v, plus):
        # выпало v с прибавками plus: 2 — критический успех, 1 — успех, 0 — провал, -1 — критический провал
        q, die, dc, m, adv, crit = VNE_ROLLS[i][:6]
        if die == 'pct':
            if crit and v <= 5: return 2
            if crit and v > 95: return -1
            return 1 if v <= dc + plus else 0
        top, low = (12, 2) if die == '2d6' else (20, 1)
        if crit and v == top: return 2
        if crit and v == low: return -1
        return 1 if v + plus >= dc else 0
    def vne_rl_chance(i):
        die, adv = VNE_ROLLS[i][1], VNE_ROLLS[i][4]
        plus = sum(n for a, n in vne_rl_mods(i))
        f = list(range(1, 101)) if die == 'pct' else [a + b for a in range(1, 7) for b in range(1, 7)] if die == '2d6' else list(range(1, 21))
        p = len([v for v in f if vne_rl_ok(i, v, plus) > 0]) / float(len(f))
        if adv == 'adv': p = 1 - (1 - p) ** 2
        if adv == 'dis': p = p ** 2
        return int(round(p * 100))
    def vne_rl_lbl(i):
        return "%s — %d%%" % (VNE_ROLLS[i][0], vne_rl_chance(i))
    def vne_rl_throw(die):
        R = renpy.random.randint
        return (R(1, 100),) if die == 'pct' else (R(1, 6), R(1, 6)) if die == '2d6' else (R(1, 20),)
    def vne_rl_new(i, snd):
        m = vne_rl_mods(i)
        return {'r': i, 'm': m, 'plus': sum(n for a, n in m), 'p': vne_rl_chance(i), 'roll': None, 'v': [], 'use': 0, 'res': None, 't0': None, 'clk': 0.0, 'limit': 0, 'left': 0, 'snd': snd, 'done': False, 'lost': False}
    def vne_rl_go(st):
        if st['roll'] is not None: return
        q, die, dc, m, adv = VNE_ROLLS[st['r']][:5]
        v = [vne_rl_throw(die) for k in range(1 if adv == 'none' else 2)]
        s = [sum(a) for a in v]
        good = min if (die == 'pct') == (adv == 'adv') else max
        st['v'], st['use'], st['t0'] = v, s.index(good(s)) if len(s) > 1 else 0, st['clk']
        st['roll'] = s[st['use']]
        vne_mg_snd(st, 'pin')
        renpy.restart_interaction()
    def vne_rl_tick(st):
        now, dt = vne_mg_step(st)
        st['clk'] = now
        if st['t0'] is not None and st['res'] is None and now - st['t0'] > 1.1:
            st['res'] = vne_rl_ok(st['r'], st['roll'], st['plus'])
            renpy.store.vne_roll = st['roll']
            vne_mg_snd(st, 'ok' if st['res'] > 0 else 'deny')
            renpy.restart_interaction()
    def vne_rl_skip(st):
        if st['t0'] is not None and st['res'] is None: st['t0'] = -99.0
${["die20", "die6Image"].some(k => { const A = mgLook(MG, "roll"); return A.art === "drawn" && !String(A[k] || "").trim(); }) ? `    VNE_RL_ART = {}
    def vne_rl_art(n, c):
        # рисованный кубик: цвет исхода светится по контуру, лишний кубик — серый
        if (n, c) not in VNE_RL_ART:
            f = "gui/bluepy/" + n
            VNE_RL_ART[(n, c)] = Fixed(Transform(f + "_rim.webp", matrixcolor=TintMatrix(c)),
                Transform(f + ".webp", matrixcolor=SaturationMatrix(0.1) * BrightnessMatrix(-0.05)) if c == "#5a6070" else Image(f + ".webp"), xysize=(400, 400))
        return VNE_RL_ART[(n, c)]
` : ""}    def vne_rl_die(die, c):
        c = c[:7]
        if die == '2d6': return vne_svg('die6' + c[1:], 200, 200, '<rect x="14" y="14" width="172" height="172" rx="30" fill="#f1ede2"/><rect x="14" y="14" width="172" height="172" rx="30" fill="none" stroke="%s" stroke-width="8"/>' % c)
        return vne_svg('die20' + c[1:], 200, 200, '<path d="M 100 6 L 182 53 L 182 147 L 100 194 L 18 147 L 18 53 Z" fill="#2b3350" stroke="%s" stroke-width="7"/><path d="M 100 44 L 150 132 L 50 132 Z" fill="#3a4670" stroke="%s" stroke-width="4"/><path d="M 100 6 L 100 44 M 182 53 L 100 44 L 18 53 M 182 53 L 150 132 L 182 147 M 18 53 L 50 132 L 18 147 M 50 132 L 100 194 L 150 132" fill="none" stroke="%s" stroke-width="4"/>' % (c, c, c))
    class VNERollView(VNEMgView):
        tick = staticmethod(vne_rl_tick)
        def size(self):
            return int(config.screen_width * 0.5), int(config.screen_height * 0.3)
        def act(self, ev, x, y, pg):
            return False
        def render(self, w, h, at, sat):
            import random
            st, (acc, ok, bad) = self.st, self.cols
            w, h = self.size()
            rv = renpy.Render(w, h)
            die = VNE_ROLLS[st['r']][1]
            # ряды кубиков: при преимуществе или помехе их два, лишний бледнее
            groups = st['v'] or [(None,) * (2 if die == '2d6' else 1)] * (1 if VNE_ROLLS[st['r']][4] == 'none' else 2)
            spin = st['t0'] is not None and st['res'] is None
            size = h * 0.82 if len(groups) * len(groups[0]) < 3 else h * 0.6
            n, x = sum(len(g) for g in groups), 0
            step = size * 1.12
            x = w / 2.0 - step * (n - 1) / 2.0 - (size * 0.2 if len(groups) > 1 else 0)
            for gi, g in enumerate(groups):
                dull = st['res'] is not None and gi != st['use']
                for a in g:
                    col = "#5a6070" if dull else acc if st['res'] is None else ok if st['res'] > 0 else bad
                    rot = (st['clk'] - st['t0']) * 620 % 360 if spin else None
                    j = random.uniform(-6, 6) if spin else 0
                    self.pic(rv, vne_rl_die(die, col), x + j, h / 2.0 - j, size, size, rot)
                    s = "?" if a is None else str(random.randint(1, 100 if die == 'pct' else 6 if die == '2d6' else 20) if spin else a)
                    self.txt(rv, s, x, h / 2.0 - size * (0.19 if die == '2d6' else 0.135), int(size * (0.32 if die == '2d6' else 0.24 if len(s) < 3 else 0.19)), "#22252c" if die == '2d6' else "#ffffff")
                    x += step
                x += size * 0.4
            renpy.redraw(self, 0)
            return rv`.split("\n").slice(1));
      out.push("");
      out.push('screen vne_mg_roll(i, snd=True, bg=None):');
      for (const l of ["modal True", "zorder 150",
        "default st = vne_rl_new(i, snd)", "$ q = VNE_ROLLS[i]",
        "if bg:", `    add Transform(bg, xysize=(${W}, ${H}))`, 'add Solid("#000000aa")',
        "button:", `    xysize (${W}, ${H}) background None`, '    action (Return(st["res"]) if st["res"] is not None else Function(vne_rl_skip, st))',
        "frame:", `    align (0.5, 0.46) padding (36, 26) xminimum int(${W} * 0.5)`, '    background Solid("#1e2026f2")',
        "    vbox:", "        spacing 14 xfill False",
        '        text q[0] size 38 color "#ffd27a" xalign 0.5',
        '        text (("Нужно выбросить не больше %d" % (q[2] + st["plus"])) if q[1] == "pct" else "Сложность: %d" % q[2]) size 26 color "#ffffff" xalign 0.5',
        '        add VNERollView(st, ("#ffd27a", "#7affb0", "#ff7a7a")) xalign 0.5',
        '        if q[4] != "none":', '            text ("Преимущество: засчитан лучший бросок" if q[4] == "adv" else "Помеха: засчитан худший бросок") size 22 color "#c8ccd8" xalign 0.5',
        '        if st["m"]:', "            hbox:", `                spacing 24 xalign 0.5 box_wrap True xmaximum int(${W} * 0.6)`,
        '                for nm, n in st["m"]:', '                    text ("%s %s%d" % (nm, "+" if n >= 0 else "−", abs(n))) size 24 color ("#7affb0" if n > 0 else "#ff7a7a" if n < 0 else "#c8ccd8")',
        '        if st["res"] is None:',
        '            text ("Шанс успеха: %d%%" % st["p"]) size 24 color "#c8ccd8" xalign 0.5',
        '            textbutton "Бросить" style "vne_mg_btn" xalign 0.5 action Function(vne_rl_go, st) sensitive st["roll"] is None',
        "        else:",
        '            text (("%d" % st["roll"]) if q[1] == "pct" else "%d %s %d = %d" % (st["roll"], "+" if st["plus"] >= 0 else "−", abs(st["plus"]), st["roll"] + st["plus"])) size 26 color "#ffffff" xalign 0.5',
        '            text {2: "Критический успех!", 1: "Успех!", 0: "Провал", -1: "Критический провал"}[st["res"]] size 40 color ("#7affb0" if st["res"] > 0 else "#ff7a7a") xalign 0.5',
        'if st["roll"] is None:', '    key "K_RETURN" action Function(vne_rl_go, st)', '    key "K_SPACE" action Function(vne_rl_go, st)',
        'elif st["res"] is not None:', '    key "K_RETURN" action Return(st["res"])', '    key "K_SPACE" action Return(st["res"])']) emit(1, l);
      out.push("");
    }
    if (giftUsed) {
      out.push("default vne_gifted = {}");
      out.push("default vne_gift_known = {}");
      out.push("default vne_gi = None");
      out.push('default vne_gd = "none"');
      out.push("");
      const noGift = items.filter(it => it.gift === false);
      out.push("init python:");
      emit(1, `VNE_GIFT_NO = set([${noGift.map(it => py(itemKey(it))).join(", ")}])`);
      emit(1, `VNE_GIFTS = {${giftChars.map(c => `${py(charVar[c.id])}: {${items.filter(it => (((c.gifts || {}).items || {})[it.id] || {}).deg).map(it => `${py(itemKey(it))}: ${py(c.gifts.items[it.id].deg)}`).join(", ")}}`).join(", ")}}`);
      out.push(...String.raw`
    VNE_GIFT_WORD = {'love': ("обожает", "#ff9fc8"), 'like': ("нравится", "#7affb0"), 'ok': ("всё равно", "#c8ccd8"), 'bad': ("не нравится", "#ff7a7a"), 'no': ("не возьмёт", "#ff7a7a")}
    def vne_gift_left(who, n):
        # сколько подарков ещё можно сегодня
        day = getattr(renpy.store, 'vne_day', 1)
        d, k = renpy.store.vne_gifted.get(who, (day, 0))
        return 1 if n <= 0 else n - (k if d == day else 0)
    def vne_gift_give(who, item):
        # итог подарка; предмет уходит из сумки, если его взяли
        deg = VNE_GIFTS[who].get(item, 'ok')
        known = dict(renpy.store.vne_gift_known)
        known[(who, item)] = deg
        renpy.store.vne_gift_known = known
        if deg != 'no':
            vne_take(item, 1)
            day = getattr(renpy.store, 'vne_day', 1)
            d, k = renpy.store.vne_gifted.get(who, (day, 0))
            g = dict(renpy.store.vne_gifted)
            g[who] = (day, (k if d == day else 0) + 1)
            renpy.store.vne_gifted = g
        return deg`.split("\n").slice(1));
      out.push("");
      out.push('screen vne_mg_gift(who, title=""):');
      for (const l of ["modal True", "zorder 150",
        "$ have = [k for k in VNE_ITEMS if vne_inv.get(k, 0) > 0 and k not in VNE_GIFT_NO]",
        'add Solid("#000000c0")', "use vne_mg_top(title)",
        "frame:", `    xalign 0.5 yalign 0.5 padding (30, 24) xmaximum int(${W} * 0.84)`, '    background Solid("#1e2026f2")',
        "    vbox:", "        spacing 16",
        "        if not have:", '            text "В сумке нет ничего, что можно подарить." size 26 color "#c8ccd8" xalign 0.5',
        "        viewport:", `            draggable True mousewheel True xsize max(420, min(int(${W} * 0.8), len(have) * 194 - 14)) ysize min(int(${H} * 0.66), max(1, (len(have) * 194 + int(${W} * 0.8) - 1) // int(${W} * 0.8)) * 244)`,
        "            hbox:", `                box_wrap True spacing 14 box_wrap_spacing 14 xalign 0.5 xmaximum int(${W} * 0.8)`,
        "                for k in have:",
        "                    $ nm, ic, ds = VNE_ITEMS[k]", "                    $ kn = vne_gift_known.get((who, k))",
        "                    button:", "                        xysize (180, 230) padding (8, 10)",
        '                        background Solid("#2a2d38")', '                        hover_background Solid("#3d4256")',
        "                        action Return(k)",
        "                        has vbox", "                        spacing 6 xalign 0.5 yalign 0.5",
        "                        if ic:", '                            add Transform(ic, xysize=(110, 110), fit="contain") xalign 0.5',
        "                        else:", "                            fixed:", "                                xysize (110, 110) xalign 0.5", '                                text nm[:1].upper() size 64 color "#ffd27a" align (0.5, 0.5)',
        '                        text (nm + (" ×%d" % vne_inv[k] if vne_inv[k] > 1 else "")) size 22 color "#ffffff" xalign 0.5 text_align 0.5 xmaximum 164',
        "                        if kn:", "                            text VNE_GIFT_WORD[kn][0] size 18 color VNE_GIFT_WORD[kn][1] xalign 0.5",
        'textbutton "Не дарить" style "vne_mg_btn" action Return(False) xalign 0.97 yalign 0.96']) emit(1, l);
      out.push("");
    }
    // ---- пропуск мини-игры: кнопка поверх игры и окно «Не вышло» ----
    const skipKinds = [...new Set(allLines.filter(l => l.type === "game" && l.skip).map(l => skipSfx(l)))], mgSkip = skipKinds.length > 0;
    if (mgSkip) {
      const f = MG.font ? ` font ${mgFont(MG.font)}` : "", kT = Math.max(0.5, Math.min(2, num(MG.textScale, 100) / 100)) || 1;
      out.push("default vne_mg_fails = python_dict()"); // обычный словарь: откат назад не обнуляет счёт неудач
      out.push("default vne_sk = None"); out.push("default vne_skipped = False");
      out.push(...String.raw`
init python:
    VNE_SK_NOW = python_list([None])
    def vne_sk_new(key, scr, n, errs, again):
        return {'key': key, 'scr': scr, 'n': n, 'errs': errs, 'again': again, 'can': True, 'on': True, 'see': vne_mg_fails.get(key, 0) >= n if n is not None else False, 'skip': False, 'res': False}
    def vne_sk_bad():
        # ошибки в идущей сейчас игре: у одних игр они в st, у других — счётчик попыток на экране
        s = renpy.get_screen(vne_sk['scr'])
        if s is not None: VNE_SK_NOW[0] = s.scope
        sc = VNE_SK_NOW[0] or {}
        st = sc.get('st')
        if isinstance(st, dict):
            for k in ('errs', 'miss', 'fails', 'bad'):
                if isinstance(st.get(k), int): return st[k]
            return 0
        return max(0, sc.get('tries', 0) - sc['left']) if isinstance(sc.get('left'), int) else 0
    def vne_sk_show():
        vne_sk['see'] = True
        renpy.restart_interaction()
    def vne_sk_tick():
        if vne_sk['errs'] and not vne_sk['see'] and vne_mg_fails.get(vne_sk['key'], 0) + vne_sk_bad() >= vne_sk['n']: vne_sk_show()
    def vne_sk_end(r, can=True):
        q = vne_sk
        if r == "vne_skip": q['on'], q['skip'] = False, True
        elif r:
            q['on'], q['res'] = False, r
            vne_mg_fails.pop(q['key'], None)
        else:
            n = vne_sk_bad() if q['errs'] else 0
            vne_mg_fails[q['key']] = vne_mg_fails.get(q['key'], 0) + max(1, n)
            if q['n'] is not None and vne_mg_fails[q['key']] >= q['n']: q['see'] = True
            # ушёл сам — не уговариваем; проиграл — предлагаем ещё раз
            q['can'] = can
            q['on'] = bool(q['again'] and r != "" and (can or q['see']))
        VNE_SK_NOW[0] = None
    def vne_sk_next(r):
        if r != "again": vne_sk['on'], vne_sk['skip'] = False, r == "skip"
`.split("\n").slice(1));
      const qp = MG.quitPos === "bl" ? "xalign 0.03 yalign 0.1" : "xalign 0.03 yalign 0.96";
      for (const k of skipKinds) {
        const ff = k ? "" : f, tx = n => k ? n : Math.round(n * kT);
        out.push(`screen vne_mg_skip${k}(sec=None):`);
        for (const l of ["zorder 160", "if vne_sk['see']:", `    textbutton "Пропустить" style "vne_mg_btn" keyboard_focus False action Return("vne_skip") ${qp}`,
          "elif sec is not None:", "    timer max(0.1, sec) action Function(vne_sk_show)", "elif vne_sk['errs']:", "    timer 0.2 repeat True action Function(vne_sk_tick, _update_screens=False)"]) emit(1, l);
        out.push("");
        out.push(`screen vne_mg_again${k}():`);
        for (const l of ["modal True", "zorder 160", 'add Solid("#00000099")', "frame:", "    align (0.5, 0.5) padding (48, 36)", '    background Solid("#1e2026f2")', "    has vbox", "    spacing 24",
          `    text "Не вышло" size ${tx(36)} color "#ffd27a" xalign 0.5${ff}`, "    hbox:", "        spacing 16 xalign 0.5",
          "        if vne_sk['can']:", '            textbutton "Ещё раз" style "vne_mg_btn" action Return("again")',
          "        if vne_sk['see']:", '            textbutton "Пропустить" style "vne_mg_btn" action Return("skip")',
          '        textbutton "Сдаться" style "vne_mg_btn" action Return("stop")']) emit(1, l);
        out.push("");
      }
    }
    // оформление из «Интерфейс → Мини-игры»: подменяем цвета и фоны в экранах выше
    let kind = "", MG0 = MG, inPy = false;
    const anyFont = !!MG0.font || ownKinds.some(k => mgLook(MG0, k).font), badText = new Set();
    const scaleOf = M => Math.max(0.5, Math.min(2, num(M.textScale, 100) / 100)) || 1;
    const rawMG = (project.ui || {}).mg || {}, hexOr = (v, d = "") => /^#[0-9a-f]{6}$/i.test(v || "") ? v : d;
    for (let i = mgStyleEnd; i < out.length; i++) {
      let l = out[i];
      // свои надписи; для списка в редакторе — собираем исходные
      const phrase = k => {
        out[i] = out[i].replace(MG_STR, (z, s) => {
          if (/^(Уйти|Закончить обыск)$/.test(s)) return z;
          if (project._phrases) (project._phrases[k === "top" ? "base" : k] ||= new Set()).add(s);
          const y = mgPhrase(MG0, k === "top" ? "all" : k, s);
          if (y === null) { badText.add(s); return z; }
          return y === s ? z : `"${y}"`;
        });
      };
      const m = /^screen vne_mg_(\w+)/.exec(l); if (m) kind = { pins: "lock", term: "lock", signal: "radio" }[m[1]] || (/^(skip|again)(_|$)/.test(m[1]) ? m[1].replace(/^(skip|again)_?/, "") || "base" : m[1]);
      const d = /^ {4}(?:class |def )?(vne_\w+|VNE\w+)/i.exec(l); if (d && !/^screen/.test(l) && inPy) kind = MG_PREFIX.find(p => p[1].test(d[1]))[0];
      if (/^\S/.test(l)) inPy = /^init/.test(l);
      if (kind === "" || /^\s*#/.test(l)) continue;
      // «Уйти» и «Закончить обыск» — отличаем от проигрыша
      if (mgSkip && /textbutton "(Уйти|Закончить обыск)"/.test(l)) l = l.replace("Return(False)", 'Return("")').replace("Return(done)", 'Return(done or "")');
      const MG = mgLook(MG0, kind), mc = (k) => /^#[0-9a-f]{6}$/i.test(MG[k] || "") ? MG[k] : MG_DEFAULTS[k];
      const own = ownKinds.includes(kind);
      const pbB = Math.max(0, Math.floor(num(MG.panelBorder, 24)));
      const panelBg = MG.panelImage ? `Frame(${str(MG.panelImage)}, ${pbB}, ${pbB})` : `Solid("${hexA(mc("panel"), MG.panelAlpha === "" ? 95 : MG.panelAlpha)}")`;
      const backOf = kind => {
        const img = String((MG.images || {})[kind] || MG.backImage || "").trim();
        return img ? `Transform(${str(img)}, xysize=(${W}, ${H}))` : `Solid("${hexA(mc("back"), MG.backAlpha === "" ? 96 : MG.backAlpha)}")`;
      };
      const QP = { br: "xalign 0.97 yalign 0.96", bl: "xalign 0.03 yalign 0.96", tr: "xalign 0.97 yalign 0.1", tl: "xalign 0.03 yalign 0.1" }[MG.quitPos] || "xalign 0.97 yalign 0.96";
      if (kind === "top") {
        out[i] = l.replace("@TC@", mc("title")).replace("@TS@", Math.max(10, Math.floor(num(MG.titleSize, 40)))).replace("@TX@", hexOr(MG.sceneText, mc("text"))).replace("@TB@", mc("bad"));
        const k = scaleOf(MG0);
        if (k !== 1) out[i] = out[i].replace(/(text .* size )30\b/, (_, a) => a + Math.round(30 * k));
        if (anyFont) out[i] = out[i].replace(/^(screen .*)\):$/, (_, a) => `${a}, tf=${MG0.font ? mgFont(MG0.font) : "None"}):`).replace(/^(\s*text .*)$/, "$1 font (tf or gui.text_font)");
        phrase(kind);
        continue;
      }
      const vk = kind === "base" ? "" : kind;
      if (vk) {
        // текст: шрифт и размер
        const k = scaleOf(MG), f = MG.font;
        if (inPy) {
          if ((f || k !== 1) && /^\s*tick = staticmethod\(/.test(l)) l += `; font, tsc = ${f ? mgFont(f) : "None"}, ${k}`;
        } else if (/^\s*text /.test(l) && !/text f\[1\]/.test(l)) {
          if (k !== 1) l = l.replace(/ size (\d+)\b/, (z, n) => +n > 60 ? z : ` size ${Math.round(n * k)}`).replace(/ size int\(/, ` size int(${k} * `);
          if (f && !/ font "| style "/.test(l)) l += ` font ${mgFont(f)}`;
        }
        if (inPy && /return Text\(s, size=30, font="DejaVuSans/.test(l)) l = l.replace("size=30", `size=${Math.round(30 * k)}`).replace('"DejaVuSans.ttf"', f ? mgFont(f) : '"DejaVuSans.ttf"');
        // свои картинки вместо нарисованных
        for (const [key, , how] of MG_ARTS[vk] || []) {
          const mine = String(MG[key] || "").trim(), drawn = !mine && MG.art === "drawn";
          const im = mine || (drawn ? mgArtFile(MG_DRAWN[key]) : "");
          if (!im) continue;
          if (drawn && key === "tile") { l = l.replace(/Solid\("(#2a2d38|#3d4256|#3a6b4a)"\)/g, 'vne_mg_tile("$1")'); continue; } // рамка поверх цвета кнопки: слушается темы
          if (drawn && key === "cookPot") continue; // посуда из двух слоёв — см. VNE_CK_POT
          if (drawn && (key === "die20" || key === "die6Image")) { l = l.replace(how, (_, a) => `${a}vne_rl_art("${MG_DRAWN[key]}", c)`); continue; }
          if (how instanceof RegExp) l = l.replace(how, (_, a, z) => a + str(im) + z);
          else if (how === "back" && drawn && /^\s*(hover_)?background Solid\("#(2a2d38|3d4256)" if not up/.test(l)) {
            // у нарисованной карточки скруглены углы: цвет кнопки из-под неё не должен торчать
            l = l.replace(/"#(2a2d38|3d4256)" if not up/, '("#$1" if back else "#00000000") if not up');
            if (/hover_/.test(l)) l += "\n" + l.match(/^\s*/)[0] + 'hover_foreground (Solid("#ffffff24") if not up and not back else None)';
          }
          else if (how === "back") l = l.replace("elif back:", "elif True:").replace("Transform(back,", `Transform(back or ${str(im)},`);
          else if (how === "tile") { const B = Math.max(0, Math.floor(num(MG.btnBorder, 12))), F = `Frame(${str(im)}, ${B}, ${B})`; l = /hover_background/.test(l) ? l.replace(/Solid\("#3d4256"\)/g, `Transform(${F}, matrixcolor=BrightnessMatrix(0.12))`) : l.replace(/Solid\("#2a2d38"\)/g, F); }
          else if (how === "pot") {
            if (/^\s*lay\(back\)$/.test(l)) l = l.replace("lay(back)", `lay(${str(im)})`);
            if (/^\s*lay\(front\)$/.test(l)) l = l.replace("lay(front)", "pass");
            if (/^\s*lay\(vne_ck_liquid/.test(l)) l = l.replace(/lay\(.*$/, 'self.pic(rv, vne_glow(self.mix(round(t * 12) / 12.0)), gx + cx * k, gy + (cy + lq) * k, rx * 2.6 * k, ry * 4.5 * k)');
          }
        }
        // цвета деталей
        for (const [key, , def, re] of MG_PARTS[vk] || []) {
          const v = MG[key] || def;
          if (v === def || !/^#[0-9a-f]{6}$/i.test(v)) continue;
          l = l.replace(re || new RegExp(`"${def}"`, "g"), (z, al) => re ? z.replace(/#[0-9a-f]{6}/i, v) : `"${v}"`);
        }
        l = l.replace(/"#0b0c10"/g, `"${mc("display")}"`);
        // надписи прямо на сцене (с обводкой), вне панели — своим цветом; остальные белые — цветом текста
        if (!inPy && /^\s*text /.test(l)) {
          if (/outlines \[\(2,/.test(l) && hexOr(MG.sceneText)) l = l.replace(/"#(ffffff|8a8fa0|c8ccd8)"/g, `"${MG.sceneText}"`);
          else l = l.replace(/"#ffffff"/g, `"${mc("text")}"`);
        } else if (inPy && /self\.txt\(rv, "Держите/.test(l)) l = l.replace("bh * 0.36)", k => scaleOf(MG) > 1 ? "bh * 0.36 / self.tsc)" : k).replace(/"#ffffff"/g, `"${mc("btnText")}"`);
        l = l.replace(/"#3d4256"/g, `"${mc("btnHover")}"`).replace(/"#2a2d38"/g, `"${mc("btn")}"`);
        if (/cols=\("#ffffff"|add VNEStalkView\(|self\.box\(rv, "#ffffff", bx \+ bw \* st|0\.8 else "#ffffff"/.test(l)) l = l.replace('"#ffffff"', `"${mc("text")}"`);
        if (/vne_svg\('ck_(add|chop|grind|pour|stir|heat)', 64/.test(l)) l = l.replace(/"#ffffff"/g, `"${mc("btnText")}"`);
        if (vk === "board" && String((MG.images || {}).board || "").trim()) l = l.replace(/^(\s*)add Solid\("#[0-9a-f]{6}"\)$/i, (_, a) => `${a}add ${backOf("board")}`);
      }
      if (own) {
        l = l.replace(/style "vne_mg_(btn|key)"/g, `style "vne_mg_$1_${kind}"`);
        l = l.replace(/^(\s*use vne_mg_top\(.*)\)\s*$/, (_, a) => `${a}, tc="${mc("title")}", ts=${Math.max(10, Math.floor(num(MG.titleSize, 40)))}, tx="${hexOr(MG.sceneText, mc("text"))}", tb="${mc("bad")}"${anyFont ? `, tf=${MG.font ? mgFont(MG.font) : "None"}` : ""})`);
      }
      if (["torn", "pipes", "puzzle"].includes(kind)) l = l.replace('add Solid("#15161cf4")', `add ${backOf(kind)}`);
      if (["code", "timing", "qte", "memory", "cipher", "lock", "radio", "mash", "rune", "cook", "roll"].includes(kind)) l = l.replace('add Solid("#000000aa")', (MG.images || {})[kind] || MG.backImage ? `add (Transform(bg, xysize=(${W}, ${H})) if bg else ${backOf(kind)})\n    add Solid("${hexA(mc("back"), MG.dim === "" ? 67 : MG.dim)}")` : `add Solid("${hexA(mc("back"), MG.dim === "" ? 67 : MG.dim)}")`);
      if (kind === "present" || kind === "gift") l = l.replace('add Solid("#000000c0")', (MG.images || {})[kind] || MG.backImage ? `add ${backOf(kind)}\n    add Solid("${hexA(mc("back"), MG.dim === "" ? 67 : MG.dim)}")` : `add Solid("${hexA(mc("back"), String((own ? MG : rawMG).dim ?? "").trim() !== "" && num(MG.dim) !== 67 ? MG.dim : 75)}")`);
      l = l.replace('background Solid("#1e2026f2")', `background ${panelBg}`)
        .replace(/Solid\("#2a2d38"\)/g, `Solid("${mc("btn")}")`).replace(/Solid\("#3d4256"\)/g, `Solid("${mc("btnHover")}")`)
        .replace(/#ffd27a/g, mc("accent")).replace(/#7affb0/g, mc("ok")).replace(/#ff7a7a/g, mc("bad"))
        .replace(/"#(8a8fa0|c8ccd8)"/g, `"${mc("muted")}"`)
        .replace(/color "#ffffff"/g, `color "${mc("text")}"`);
      if (/textbutton "Уйти"/.test(l)) l = l.replace('"Уйти"', str(String(MG.quit || "").trim() || "Уйти")).replace(/xalign 0\.97 yalign (\(.*?\)|0\.96)/, QP);
      l = l.replace('"Закончить обыск"', str(String(MG.finish || "").trim() || "Закончить обыск"));
      out[i] = l;
      phrase(kind);
    }
    if (out.slice(mgStyleEnd).some(l => l.includes("vne_mg_tile("))) {
      emit(0, "init -5 python:");
      emit(1, "def vne_mg_tile(c):");
      emit(2, `return Fixed(Solid(c), Frame("${mgArtFile("tile")}", 18, 18))`);
      emit(0, "");
    }
    if (mgFonts.length) {
      emit(0, "init -5 python:");
      mgFonts.forEach((f, i) => emit(1, `vne_mg_f${i} = FontGroup().add("DejaVuSans.ttf", 0x2190, 0x2bff).add(${str(f)}, None, None)`));
      emit(0, "");
    }
    for (const s of badText) warnings.push(`Мини-игры, надписи: в замене для «${s}» должны остаться те же вставки (${mgHoles(s)}) — показана исходная.`);
  }

  // --- бой: пошаговый и «на реакцию»; движок подключается, если в сюжете есть «Бой» или «Способность» ---
  const BT = project.battle || {};
  const btUsed = scenes.some(s => (s.lines || []).some(l => l.type === "battle" || l.type === "skill"));
  if (btUsed) {
    const BL = Object.assign({}, BATTLE_LOOK_DEFAULTS, BT.look || {});
    const LB = Object.assign({}, BATTLE_LOOK_DEFAULTS.labels, BL.labels || {});
    const lb = k => String(LB[k] || "").trim() || BATTLE_LOOK_DEFAULTS.labels[k];
    const bc = k => /^#[0-9a-f]{6}$/i.test(BL[k] || "") ? BL[k] : BATTLE_LOOK_DEFAULTS[k];
    const T = { title: wc(WC.title, "#ffd27a"), text: wc(WC.text, "#ffffff"), muted: wc(WC.muted, "#9aa0b4"), btn: wc(WC.btn, "#c8ccd8"), hover: wc(WC.btnHover, "#ffffff"), accent: wc(WC.accent, "#ffd27a") };
    const hero = Object.assign({}, BATTLE_HERO_DEFAULTS, BT.hero || {});
    const statOf = id => stats.find(s => s.id === id);
    const statMax = s => String(s.max ?? "").trim() !== "" ? num(s.max) : Math.max(1, num(s.value, 100));
    const hp = (k, d) => {
      const c = hero[k] || {}, s = statOf(c.stat);
      if (s) return { cur: `int(store.${statVar[s.id]})`, max: statMax(s), stat: statVar[s.id] };
      const v = Math.max(0, Math.floor(num(c.val, d)));
      return { cur: String(v), max: v, stat: null };
    };
    const HP = hp("hp", 100), MP = hp("mp", 30), AT = hp("atk", 12), DF = hp("def", 3);
    const enemies = (BT.enemies || []), skills = (BT.skills || []);
    const enemyKey = e => ident(e.var || e.id, "enemy"), skillKey = x => ident(x.var || x.id, "skill");
    const SK_KINDS = ["dmg", "all", "drain", "stun", "heal", "shield"];
    const BI_KINDS = ["heal", "mp", "dmg", "all"];
    out.push("default vne_bt = None");
    out.push('default vne_bres = ""');
    if (!mgOn) out.push("default vne_won = False");
    out.push(`default vne_skills = set([${skills.filter(x => x.start).map(x => py(skillKey(x))).join(", ")}])`);
    out.push("");
    out.push("init python:");
    const P = [
      "import random",
      "import time as vne_tm",
      `VNE_SKILLS = {${skills.map(x => `${py(skillKey(x))}: (${py(x.name || skillKey(x))}, ${py(SK_KINDS.includes(x.kind) ? x.kind : "dmg")}, ${Math.max(0, Math.floor(num(x.power, 20)))}, ${Math.max(0, Math.floor(num(x.cost, 10)))}, ${py(x.desc || "")})`).join(", ")}}`,
      `VNE_SKILL_ORDER = [${skills.map(x => py(skillKey(x))).join(", ")}]`,
      `VNE_ENEMIES = {${enemies.map(e => { const sk = skills.find(x => x.id === e.skill);
        return `${py(enemyKey(e))}: (${py(e.name || enemyKey(e))}, ${e.image ? py(e.image) : "None"}, ${Math.max(1, Math.floor(num(e.hp, 50)))}, ${Math.max(0, Math.floor(num(e.atk, 8)))}, ${Math.max(0, Math.floor(num(e.def, 1)))}, ${sk ? py(skillKey(sk)) : "None"}, ${Math.max(0, Math.min(100, Math.floor(num(e.chance, 25))))})`; }).join(", ")}}`,
      `VNE_BITEMS = {${items.filter(it => BI_KINDS.includes(it.bkind)).map(it => `${py(itemKey(it))}: (${py(it.bkind)}, ${Math.max(1, Math.floor(num(it.bpow, 30)))})`).join(", ")}}`,
      "VNE_BT_SPEED = (0.55, 0.85, 1.25)",
      "VNE_BT_ZONE = (0.34, 0.24, 0.15)",
      "VNE_BT_WIN = (1.2, 0.85, 0.55)",
      'VNE_BT_KEYS = ("left", "up", "right", "down")',
      'VNE_BT_ARROW = {"left": "←", "up": "↑", "right": "→", "down": "↓"}',
      "class VneFighter(object):",
      "    def __init__(self, name, img, hp, maxhp, atk, df, skill=None, chance=0):",
      "        self.name = name",
      "        self.img = img",
      "        self.maxhp = max(1, int(maxhp))",
      "        self.hp = max(0, min(int(hp), self.maxhp))",
      "        self.atk = int(atk)",
      "        self.df = int(df)",
      "        self.skill = skill",
      "        self.chance = chance",
      "        self.mp = 0",
      "        self.maxmp = 0",
      "        self.guard = 0",
      "        self.stun = 0",
      '        self.pop = ""',
      "        self.pop_t = 0",
      "def vne_hero_stats():",
      `    mx = ${HP.max}`,
      `    mm = ${MP.max}`,
      `    return dict(hp=max(1, min(${HP.cur}, mx)), maxhp=mx, mp=max(0, min(${MP.cur}, mm)), maxmp=mm, atk=${AT.cur}, df=${DF.cur})`,
      "def vne_hero_save(hp, mp):",
      HP.stat ? `    store.${HP.stat} = max(1, hp)` : "    pass",
      MP.stat ? `    store.${MP.stat} = max(0, mp)` : "    pass",
      "def vne_learn(k):",
      "    if k in VNE_SKILLS and k not in store.vne_skills:",
      "        store.vne_skills.add(k)",
      `        renpy.notify(${py(lb("learned"))} + VNE_SKILLS[k][0])`,
      "def vne_forget(k):",
      "    store.vne_skills.discard(k)",
      "def vne_bt_begin(music=None):",
      "    store.vne_in_mg = True",
      "    store._vne_qm = getattr(store, 'quick_menu', True)",
      "    store.quick_menu = False",
      "    store._vne_btm = None",
      "    if music:",
      "        p = renpy.music.get_playing()",
      "        store._vne_btm = p or ''",
      "        renpy.music.play(music, fadein=0.5)",
      "def vne_bt_start(foes, kind, flee=True, diff=1):",
      "    h = vne_hero_stats()",
      `    hero = VneFighter(renpy.substitute(${py(String(hero.name || "").trim() || "Герой")}), ${hero.image ? py(hero.image) : "None"}, h['hp'], h['maxhp'], h['atk'], h['df'])`,
      "    hero.mp = h['mp']",
      "    hero.maxmp = h['maxmp']",
      "    fs = []",
      "    names = [VNE_ENEMIES[k][0] for k in foes if k in VNE_ENEMIES]",
      "    seen = {}",
      "    for k in foes:",
      "        if k not in VNE_ENEMIES:",
      "            continue",
      "        e = VNE_ENEMIES[k]",
      "        n = e[0]",
      "        if names.count(n) > 1:",
      "            seen[n] = seen.get(n, 0) + 1",
      "            n = '%s %d' % (n, seen[n])",
      "        fs.append(VneFighter(n, e[1], e[2], e[2], e[3], e[4], e[5], e[6]))",
      "    store.vne_bt = dict(kind=kind, hero=hero, foes=fs, log=[], phase='player', menu=None, target=0, result=None,",
      "        flee=flee, diff=max(0, min(2, diff)), queue=[], next_at=0.0, key=None, show_at=0.0, deadline=0.0, t0=0.0, cur=0)",
      `    vne_bt_log(${py(lb("startLog"))})`,
      "def vne_bt_end():",
      "    b = store.vne_bt",
      "    r = 'lose'",
      "    if b:",
      "        vne_hero_save(b['hero'].hp, b['hero'].mp)",
      "        r = b['result'] or 'lose'",
      "    store.vne_bt = None",
      "    store.vne_in_mg = False",
      "    store.quick_menu = getattr(store, '_vne_qm', True)",
      "    if store._vne_btm is not None:",
      "        if store._vne_btm:",
      "            renpy.music.play(store._vne_btm, fadein=0.5)",
      "        else:",
      "            renpy.music.stop(fadeout=0.5)",
      "    return r",
      "def vne_bt_log(s):",
      "    b = store.vne_bt",
      "    b['log'] = (b['log'] + [s])[-4:]",
      "def vne_bt_pop(f, s):",
      "    f.pop = s",
      "    f.pop_t = vne_tm.time()",
      "def vne_bt_dmg(atk, df, mult=1.0):",
      "    return max(1, int(round(atk * random.uniform(0.85, 1.15) * mult - df)))",
      "def vne_bt_hit(dst, n, crit=False):",
      "    if dst.guard > 0:",
      "        n = max(1, n // 2)",
      "    dst.hp = max(0, dst.hp - n)",
      "    vne_bt_pop(dst, ('-%d' % n) + (' !' if crit else ''))",
      "    return n",
      "def vne_bt_alive():",
      "    return [f for f in store.vne_bt['foes'] if f.hp > 0]",
      "def vne_bt_tgt():",
      "    b = store.vne_bt",
      "    fs = b['foes']",
      "    if not (0 <= b['target'] < len(fs)) or fs[b['target']].hp <= 0:",
      "        al = [i for i, f in enumerate(fs) if f.hp > 0]",
      "        b['target'] = al[0] if al else 0",
      "    return fs[b['target']]",
      "def vne_bt_select(i):",
      "    b = store.vne_bt",
      "    if b['foes'][i].hp > 0:",
      "        b['target'] = i",
      "def vne_bt_check():",
      "    b = store.vne_bt",
      "    if not vne_bt_alive():",
      "        b['result'] = 'win'",
      "    elif b['hero'].hp <= 0:",
      "        b['result'] = 'lose'",
      "    else:",
      "        return False",
      "    b['phase'] = 'end'",
      "    b['menu'] = None",
      "    return True",
      "def vne_bt_after_player():",
      "    b = store.vne_bt",
      "    b['menu'] = None",
      "    if vne_bt_check():",
      "        return",
      "    b['phase'] = 'enemy'",
      "    b['queue'] = [i for i, f in enumerate(b['foes']) if f.hp > 0]",
      "    b['next_at'] = vne_tm.time() + 0.7",
      "def vne_bt_strike(mult, crit=None):",
      "    b = store.vne_bt",
      "    h = b['hero']",
      "    t = vne_bt_tgt()",
      "    if crit is None:",
      "        crit = random.random() < 0.1",
      "        if crit:",
      "            mult *= 1.5",
      "    if mult <= 0:",
      `        vne_bt_pop(t, ${py(lb("miss"))})`,
      `        vne_bt_log(h.name + ": " + ${py(lb("missLog"))})`,
      "    else:",
      "        n = vne_bt_hit(t, vne_bt_dmg(h.atk, t.df, mult), crit)",
      `        vne_bt_log("%s → %s: −%d%s" % (h.name, t.name, n, ${py(" (" + lb("crit") + ")")} if crit else ""))`,
      "        if t.hp <= 0:",
      `            vne_bt_log(t.name + ": " + ${py(lb("down"))})`,
      "    vne_bt_after_player()",
      "def vne_bt_attack():",
      "    b = store.vne_bt",
      "    if b['phase'] != 'player':",
      "        return",
      "    if b['kind'] == 'qte':",
      "        b['phase'] = 'aim'",
      "        b['t0'] = vne_tm.time()",
      "        return",
      "    vne_bt_strike(1.0)",
      "def vne_bt_aimpos():",
      "    b = store.vne_bt",
      "    if not b:",
      "        return 0.5",
      "    x = ((vne_tm.time() - b['t0']) * VNE_BT_SPEED[b['diff']]) % 2.0",
      "    return x if x <= 1.0 else 2.0 - x",
      "def vne_bt_marker(st, at):",
      `    return Transform(Solid(${py(bc("mark"))}, xysize=(8, 64)), xpos=vne_bt_aimpos(), xanchor=0.5), 0`,
      "def vne_bt_aim_hit():",
      "    b = store.vne_bt",
      "    if b['phase'] != 'aim':",
      "        return",
      "    p = abs(vne_bt_aimpos() - 0.5)",
      "    z = VNE_BT_ZONE[b['diff']] / 2.0",
      "    b['phase'] = 'player'",
      "    if p <= z * 0.35:",
      "        vne_bt_strike(1.6, True)",
      "    elif p <= z:",
      "        vne_bt_strike(1.0, False)",
      "    else:",
      "        vne_bt_strike(0, False)",
      "def vne_bt_guard():",
      "    b = store.vne_bt",
      "    if b['phase'] != 'player':",
      "        return",
      "    b['hero'].guard = max(b['hero'].guard, 1)",
      `    vne_bt_log(b['hero'].name + ": " + ${py(lb("guardLog"))})`,
      "    vne_bt_after_player()",
      "def vne_bt_skills():",
      "    return [(k, VNE_SKILLS[k]) for k in VNE_SKILL_ORDER if k in store.vne_skills]",
      "def vne_bt_skill(k):",
      "    b = store.vne_bt",
      "    h = b['hero']",
      "    if b['phase'] != 'player' or k not in VNE_SKILLS:",
      "        return",
      "    name, kind, pw, cost, desc = VNE_SKILLS[k]",
      "    if h.mp < cost:",
      `        renpy.notify(${py(lb("noMp"))})`,
      "        return",
      "    h.mp -= cost",
      "    if kind == 'all':",
      "        for t in vne_bt_alive():",
      "            vne_bt_hit(t, vne_bt_dmg(pw, t.df // 2))",
      `        msg = "%s: %s — " % (h.name, name) + ${py(lb("allLog"))}`,
      "    elif kind == 'heal':",
      "        n = min(h.maxhp - h.hp, pw)",
      "        h.hp += n",
      "        vne_bt_pop(h, '+%d' % n)",
      `        msg = "%s: %s, +%d" % (h.name, name, n)`,
      "    elif kind == 'shield':",
      "        h.guard = 2",
      `        msg = "%s: %s — " % (h.name, name) + ${py(lb("shieldLog"))}`,
      "    else:",
      "        t = vne_bt_tgt()",
      "        n = vne_bt_hit(t, vne_bt_dmg(pw, t.df // 2))",
      `        msg = "%s: %s → %s −%d" % (h.name, name, t.name, n)`,
      "        if kind == 'drain':",
      "            d = min(h.maxhp - h.hp, n // 2)",
      "            h.hp += d",
      "            msg += ', +%d' % d",
      "        if kind == 'stun' and t.hp > 0:",
      "            t.stun = 1",
      `            msg += ", " + ${py(lb("stunned"))}`,
      "    vne_bt_log(msg)",
      "    vne_bt_after_player()",
      "def vne_bt_items():",
      "    return [(k, VNE_ITEMS[k][0], vne_count(k), VNE_BITEMS[k]) for k in VNE_BITEMS if k in VNE_ITEMS and vne_count(k) > 0]",
      "def vne_bt_item(k):",
      "    b = store.vne_bt",
      "    h = b['hero']",
      "    if b['phase'] != 'player' or k not in VNE_BITEMS or vne_count(k) <= 0:",
      "        return",
      "    kind, pw = VNE_BITEMS[k]",
      "    vne_take(k, 1)",
      "    name = VNE_ITEMS[k][0]",
      "    if kind == 'heal':",
      "        n = min(h.maxhp - h.hp, pw)",
      "        h.hp += n",
      "        vne_bt_pop(h, '+%d' % n)",
      `        msg = "%s: %s, +%d" % (h.name, name, n)`,
      "    elif kind == 'mp':",
      "        n = min(h.maxmp - h.mp, pw)",
      "        h.mp += n",
      `        msg = "%s: %s, +%d" % (h.name, name, n)`,
      "    elif kind == 'all':",
      "        for t in vne_bt_alive():",
      "            vne_bt_hit(t, pw)",
      `        msg = "%s: %s — " % (h.name, name) + ${py(lb("allLog"))}`,
      "    else:",
      "        t = vne_bt_tgt()",
      "        n = vne_bt_hit(t, pw)",
      `        msg = "%s: %s → %s −%d" % (h.name, name, t.name, n)`,
      "    vne_bt_log(msg)",
      "    vne_bt_after_player()",
      "def vne_bt_flee():",
      "    b = store.vne_bt",
      "    if b['phase'] != 'player' or not b['flee']:",
      "        return",
      "    if random.random() < 0.6:",
      "        b['result'] = 'flee'",
      "        b['phase'] = 'end'",
      "        b['menu'] = None",
      "    else:",
      `        vne_bt_log(${py(lb("fleeFail"))})`,
      "        vne_bt_after_player()",
      "def vne_bt_foe_hit(f, mult=1.0):",
      "    h = store.vne_bt['hero']",
      "    crit = random.random() < 0.08",
      "    if crit:",
      "        mult *= 1.5",
      "    n = vne_bt_hit(h, vne_bt_dmg(f.atk, h.df, mult), crit)",
      `    vne_bt_log("%s → %s: −%d%s" % (f.name, h.name, n, ${py(" (" + lb("crit") + ")")} if crit else ""))`,
      "def vne_bt_foe_skill(f):",
      "    h = store.vne_bt['hero']",
      "    name, kind, pw, cost, desc = VNE_SKILLS[f.skill]",
      "    if kind == 'heal':",
      "        n = min(f.maxhp - f.hp, pw)",
      "        f.hp += n",
      "        vne_bt_pop(f, '+%d' % n)",
      `        vne_bt_log("%s: %s, +%d" % (f.name, name, n))`,
      "    elif kind == 'shield':",
      "        f.guard = 2",
      `        vne_bt_log("%s: %s — " % (f.name, name) + ${py(lb("shieldLog"))})`,
      "    else:",
      "        n = vne_bt_hit(h, vne_bt_dmg(pw, h.df // 2))",
      `        msg = "%s: %s → %s −%d" % (f.name, name, h.name, n)`,
      "        if kind == 'drain':",
      "            d = min(f.maxhp - f.hp, n // 2)",
      "            f.hp += d",
      "            msg += ', +%d' % d",
      "        if kind == 'stun' and h.hp > 0:",
      "            h.stun = 1",
      `            msg += ", " + ${py(lb("stunned"))}`,
      "        vne_bt_log(msg)",
      "def vne_bt_dodge(k):",
      "    b = store.vne_bt",
      "    if not b or b['phase'] != 'dodge':",
      "        return",
      "    now = vne_tm.time()",
      "    f = b['foes'][b['cur']]",
      "    if k is not None and k == b['key'] and b['show_at'] <= now <= b['deadline']:",
      `        vne_bt_pop(b['hero'], ${py(lb("block"))})`,
      `        vne_bt_log(b['hero'].name + ": " + ${py(lb("blockLog"))} + " — " + f.name)`,
      "    else:",
      "        vne_bt_foe_hit(f)",
      "    b['phase'] = 'enemy'",
      "    b['next_at'] = now + 0.6",
      "    vne_bt_check()",
      "def vne_bt_end_enemy():",
      "    b = store.vne_bt",
      "    h = b['hero']",
      "    for f in [h] + b['foes']:",
      "        f.guard = max(0, f.guard - 1)",
      "    b['phase'] = 'player'",
      "    if vne_bt_check():",
      "        return",
      "    if h.stun:",
      "        h.stun = 0",
      `        vne_bt_log(h.name + ": " + ${py(lb("stunSkip"))})`,
      "        vne_bt_after_player()",
      "def vne_bt_tick():",
      "    b = store.vne_bt",
      "    if not b:",
      "        return",
      "    now = vne_tm.time()",
      "    ph = b['phase']",
      "    if ph == 'aim' and now - b['t0'] > 6:",
      "        b['phase'] = 'player'",
      "        vne_bt_strike(0, False)",
      "    elif ph == 'dodge' and now > b['deadline']:",
      "        vne_bt_dodge(None)",
      "    elif ph == 'enemy' and now >= b['next_at']:",
      "        if not b['queue']:",
      "            vne_bt_end_enemy()",
      "            return",
      "        i = b['queue'].pop(0)",
      "        f = b['foes'][i]",
      "        if f.hp <= 0:",
      "            b['next_at'] = now",
      "            return",
      "        b['next_at'] = now + 0.9",
      "        if f.stun:",
      "            f.stun = 0",
      `            vne_bt_log(f.name + ": " + ${py(lb("stunSkip"))})`,
      "            return",
      "        if f.skill in VNE_SKILLS and random.random() * 100 < f.chance:",
      "            vne_bt_foe_skill(f)",
      "        elif b['kind'] == 'qte':",
      "            b['phase'] = 'dodge'",
      "            b['cur'] = i",
      "            b['key'] = random.choice(VNE_BT_KEYS)",
      "            b['show_at'] = now + random.uniform(0.5, 1.2)",
      "            b['deadline'] = b['show_at'] + VNE_BT_WIN[b['diff']]",
      "            return",
      "        else:",
      "            vne_bt_foe_hit(f)",
      "        vne_bt_check()",
    ];
    for (const l of P) emit(1, l);
    out.push("");
    // кнопки боя — цвета окон
    out.push("style vne_bt_btn is button:");
    emit(1, "background None"); emit(1, 'hover_background Solid("#ffffff14")'); emit(1, "padding (16, 6)"); emit(1, "xfill True");
    out.push("style vne_bt_btn_text is button_text:");
    emit(1, `idle_color "${T.btn}"`); emit(1, `hover_color "${T.hover}"`); emit(1, 'insensitive_color "#666a78"'); emit(1, `size ${Math.max(12, Math.floor(num(BL.btnSize, 30)))}`);
    out.push("");
    const back = BL.backImage ? `Transform(${str(BL.backImage)}, xysize=(${W}, ${H}))` : `Solid("${hexA(bc("back"), 100)}")`;
    const bar = (val, rng, col, w, hgt) => `bar value StaticValue(${val}, ${rng}) xysize (${w}, ${hgt}) left_bar Solid("${col}") right_bar Solid("${hexA(bc("barBg"), 70)}") thumb None`;
    const arrow = k => `"{font=DejaVuSans.ttf}" + VNE_BT_ARROW[${k}] + "{/font}"`;
    out.push("screen vne_battle(bg=None):");
    emit(1, "modal True");
    emit(1, "zorder 150");
    emit(1, 'key "rollback" action NullAction()');
    emit(1, 'key "game_menu" action NullAction()');
    emit(1, "default vne_tip = None");
    emit(1, "$ b = vne_bt");
    emit(1, "$ h = b['hero']");
    emit(1, "$ now = vne_tm.time()");
    emit(1, "timer 0.05 repeat True action Function(vne_bt_tick)");
    emit(1, `add (Transform(bg, xysize=(${W}, ${H})) if bg else ${back})`);
    emit(1, `add Solid("${hexA("#000000", BL.dim === "" ? 30 : BL.dim)}")`);
    emit(1, "$ n = max(1, len(b['foes']))");
    emit(1, `$ fw = int(${W} * min(0.26, 0.86 / n))`);
    emit(1, `$ fh = int(${H} * ${(Math.max(20, Math.min(60, num(BL.enemySize, 42))) / 100).toFixed(2)})`);
    emit(1, "hbox:");
    emit(2, `xalign 0.5 ypos int(${H} * 0.06) spacing int(${W} * 0.03)`);
    emit(2, "for i, f in enumerate(b['foes']):");
    emit(3, "button:");
    emit(4, "action Function(vne_bt_select, i)");
    emit(4, "sensitive (f.hp > 0 and b['phase'] == 'player')");
    emit(4, "background None");
    emit(4, "insensitive_background None");
    emit(4, "padding (0, 0)");
    emit(4, "vbox:");
    emit(5, "spacing 6");
    emit(5, "fixed:");
    emit(6, "xysize (fw, fh)");
    emit(6, "if f.img:");
    emit(7, `add Transform(f.img, fit="contain", xysize=(fw, fh), alpha=(1.0 if f.hp > 0 else 0.25)) xalign 0.5 yalign 1.0`);
    emit(6, "else:");
    emit(7, `frame xysize (int(fw * 0.7), int(fh * 0.8)) xalign 0.5 yalign 1.0 background Solid("${hexA(bc("hp"), 40)}"):`);
    emit(8, `text f.name[:1] size int(fh * 0.4) xalign 0.5 yalign 0.5 color ("#ffffff" if f.hp > 0 else "#ffffff50")`);
    emit(6, "if f.pop and now - f.pop_t < 0.9:");
    emit(7, `text f.pop size 54 color "${bc("hp")}" xalign 0.5 yalign 0.35 outlines [(3, "#000000", 0, 0)]`);
    emit(6, "if f.stun:");
    emit(7, `text ${str(lb("stunned"))} size 22 color "${T.accent}" xalign 0.5 yalign 0.05 outlines [(2, "#000000", 0, 0)]`);
    emit(5, `text f.name size 26 xalign 0.5 color ("${T.accent}" if i == b['target'] and f.hp > 0 and len(b['foes']) > 1 else "${T.text}") outlines [(2, "#000000", 0, 0)]`);
    emit(5, `${bar("f.hp", "f.maxhp", bc("hp"), "fw", 14)} xalign 0.5`);
    emit(5, `text "%d / %d" % (f.hp, f.maxhp) size 18 color "${T.muted}" xalign 0.5 outlines [(1, "#000000", 0, 0)]`);
    emit(1, "frame:");
    emit(2, `xalign 0.5 yalign 0.97 xsize int(${W} * 0.95) ysize int(${H} * 0.32) padding (${winPad}, ${Math.round(winPad * 0.7)})`);
    emit(2, `background ${winBg("battle")}`);
    emit(2, "hbox:");
    emit(3, "spacing 36");
    // герой
    emit(3, "vbox:");
    emit(4, `xsize int(${W} * 0.25) spacing 8`);
    emit(4, "hbox:");
    emit(5, "spacing 14");
    emit(5, "if h.img:");
    emit(6, `add Transform(h.img, fit="contain", xysize=(int(${H} * 0.13), int(${H} * 0.13)))`);
    emit(5, "vbox:");
    emit(6, `text h.name size 32 color "${T.title}"`);
    emit(6, "if h.pop and now - h.pop_t < 0.9:");
    emit(7, `text h.pop size 30 color ("${bc("heroHp")}" if h.pop[:1] in "+${lb("block").slice(0, 1)}" else "${bc("hp")}")`);
    emit(6, "elif h.guard:");
    emit(7, `text ${str(lb("guarded"))} size 22 color "${T.accent}"`);
    emit(4, `text "${lb("hp")}: %d / %d" % (h.hp, h.maxhp) size 22 color "${T.muted}"`);
    emit(4, bar("h.hp", "h.maxhp", bc("heroHp"), `int(${W} * 0.24)`, 18));
    emit(4, "if h.maxmp > 0:");
    emit(5, `text "${lb("mp")}: %d / %d" % (h.mp, h.maxmp) size 22 color "${T.muted}"`);
    emit(5, bar("h.mp", "h.maxmp", bc("mp"), `int(${W} * 0.24)`, 14));
    // журнал
    emit(3, "vbox:");
    emit(4, `xsize int(${W} * 0.34) spacing 6`);
    emit(4, "for s in b['log']:");
    emit(5, `text s size 22 color "${T.text}"`);
    emit(4, "if vne_tip:");
    emit(5, `text vne_tip size 20 color "${T.muted}"`);
    // действия
    emit(3, "vbox:");
    emit(4, "spacing 2 xfill True");
    emit(4, "if b['phase'] == 'player' and b['menu'] is None:");
    emit(5, `textbutton ${str(lb("attack"))} style "vne_bt_btn" action Function(vne_bt_attack)`);
    emit(5, "if vne_bt_skills():");
    emit(6, `textbutton ${str(lb("skills"))} style "vne_bt_btn" action SetDict(b, "menu", "skills")`);
    emit(5, "if vne_bt_items():");
    emit(6, `textbutton ${str(lb("items"))} style "vne_bt_btn" action SetDict(b, "menu", "items")`);
    emit(5, `textbutton ${str(lb("guard"))} style "vne_bt_btn" action Function(vne_bt_guard)`);
    emit(5, "if b['flee']:");
    emit(6, `textbutton ${str(lb("flee"))} style "vne_bt_btn" action Function(vne_bt_flee)`);
    emit(4, "elif b['phase'] == 'player' and b['menu'] == 'skills':");
    emit(5, "viewport:");
    emit(6, `mousewheel True ysize int(${H} * 0.22)`);
    emit(6, "vbox:");
    emit(7, "for k, s in vne_bt_skills():");
    emit(8, `textbutton "%s  · %d" % (s[0], s[3]) style "vne_bt_btn" text_size 24 action Function(vne_bt_skill, k) sensitive (h.mp >= s[3]) hovered SetScreenVariable("vne_tip", s[4] or None) unhovered SetScreenVariable("vne_tip", None)`);
    emit(7, `textbutton ${str("← " + lb("back"))} style "vne_bt_btn" text_size 24 action [SetDict(b, "menu", None), SetScreenVariable("vne_tip", None)]`);
    emit(4, "elif b['phase'] == 'player' and b['menu'] == 'items':");
    emit(5, "viewport:");
    emit(6, `mousewheel True ysize int(${H} * 0.22)`);
    emit(6, "vbox:");
    emit(7, "for k, nm, c, ef in vne_bt_items():");
    emit(8, `textbutton "%s  ×%d" % (nm, c) style "vne_bt_btn" text_size 24 action Function(vne_bt_item, k)`);
    emit(7, `textbutton ${str("← " + lb("back"))} style "vne_bt_btn" text_size 24 action SetDict(b, "menu", None)`);
    emit(4, "elif b['phase'] == 'aim':");
    emit(5, `text ${str(lb("aimHint"))} size 22 color "${T.muted}"`);
    emit(5, `$ bw = int(${W} * 0.26)`);
    emit(5, "fixed:");
    emit(6, "xysize (bw, 64)");
    emit(6, `add Solid("${hexA(bc("barBg"), 70)}")`);
    emit(6, `add Solid("${bc("zone")}") xsize int(bw * VNE_BT_ZONE[b['diff']]) xalign 0.5`);
    emit(6, `add Solid("${bc("crit")}") xsize int(bw * VNE_BT_ZONE[b['diff']] * 0.35) xalign 0.5`);
    emit(6, "add DynamicDisplayable(vne_bt_marker)");
    emit(5, `textbutton ${str(lb("strike"))} style "vne_bt_btn" action Function(vne_bt_aim_hit)`);
    emit(5, 'key "K_SPACE" action Function(vne_bt_aim_hit)');
    emit(5, 'key "K_RETURN" action Function(vne_bt_aim_hit)');
    emit(4, "elif b['phase'] == 'dodge':");
    emit(5, "if now >= b['show_at']:");
    emit(6, `text ${str(lb("dodgeHint"))} + " " + ${arrow("b['key']")} size 40 color "${T.accent}"`);
    emit(5, "else:");
    emit(6, `text ${str(lb("ready"))} size 30 color "${T.muted}"`);
    emit(5, "hbox:");
    emit(6, "spacing 10");
    emit(6, "for k in VNE_BT_KEYS:");
    emit(7, `textbutton ${arrow("k")} style "vne_bt_btn" xfill False xsize 90 text_size 40 text_xalign 0.5 action Function(vne_bt_dodge, k)`);
    emit(5, 'key "K_LEFT" action Function(vne_bt_dodge, "left")');
    emit(5, 'key "K_UP" action Function(vne_bt_dodge, "up")');
    emit(5, 'key "K_RIGHT" action Function(vne_bt_dodge, "right")');
    emit(5, 'key "K_DOWN" action Function(vne_bt_dodge, "down")');
    emit(4, "elif b['phase'] == 'enemy':");
    emit(5, `text ${str(lb("enemyTurn"))} size 26 color "${T.muted}"`);
    emit(1, "if b['phase'] == 'end':");
    emit(2, `add Solid("${hexA("#000000", 55)}")`);
    emit(2, "frame:");
    emit(3, `align (0.5, 0.45) padding (${winPad * 2}, ${winPad})`);
    emit(3, `background ${winBg("battle")}`);
    emit(3, "vbox:");
    emit(4, "spacing 24");
    emit(4, `text {"win": ${str(lb("win"))}, "flee": ${str(lb("fled"))}}.get(b['result'], ${str(lb("lose"))}) size 56 xalign 0.5 color ("${bc("heroHp")}" if b['result'] == "win" else "${T.title}" if b['result'] == "flee" else "${bc("hp")}")`);
    emit(4, `textbutton ${str(lb("next"))} style "vne_bt_btn" xfill False xalign 0.5 action Return(b['result'])`);
    emit(4, 'key "K_RETURN" action Return(b["result"])');
    out.push("");
  }

  // --- телефон: переписка с контактами, ответы-развилки, история ---
  // действия кнопок (панели на экране, приложения телефона)
  const ACT = { bag: 'Show("vne_inventory")', journal: 'Show("vne_journal")', notebook: 'Show("vne_notebook")', relations: 'Show("vne_relations")', phone: 'Show("vne_phone")', flow: 'ShowMenu("vne_flow")', codex: 'ShowMenu("vne_codex")', profiles: 'ShowMenu("vne_profiles")', save: 'ShowMenu("save")', load: 'ShowMenu("load")',
      prefs: 'ShowMenu("preferences")', history: 'ShowMenu("history")', menu: "ShowMenu()", skip: "Skip()", auto: 'Preference("auto-forward", "toggle")',
      gallery: 'ShowMenu("vne_gallery")', achievements: 'ShowMenu("vne_achievements")', music: 'ShowMenu("vne_music")', chapters: 'ShowMenu("vne_chapters")' };
  const btnAct = (x, where, label) => {
            let act = ACT[x.action];
            if (x.action === "bag" && !hasBag) return null;        // нет предметов — кнопка не нужна
            if (x.action === "journal" && !hasJournal) return null;
            if (x.action === "notebook" && !hasNotes) return null;
            if (x.action === "relations" && !hasRel) return null;
            if (x.action === "phone" && !hasPhone) return null;
            if (x.action === "flow" && !flowOn) return null;
            if (x.action === "codex" && !cxOn) return null;
            if (x.action === "profiles" && !pfOn) return null;
            if (x.action === "gallery" && !gallery.length) return null;
            if (x.action === "achievements" && !achs.length) return null;
            if (x.action === "music" && !tracks.length) return null;
            if (x.action === "chapters" && !chapters.length) return null;
            if (x.action === "panel") {
              const tp = panels.find(q => q.id === x.panel);
              if (!tp) { warnings.push(`${where}: кнопка не знает, какую панель показывать.`); return null; }
              act = `ToggleSetMembership(vne_hidden_panels, ${py(tp.id)})`;
            }
            if (x.action === "map") {
              const mp = maps.find(q => q.id === x.map);
              if (!mp) { warnings.push(`${where}: кнопка «${label || "карта"}» не знает, какую карту открыть.`); return null; }
              act = `Jump(${py(labelOf[mp.id])})`;
            }
            if (x.action === "var") {
              const tg = String(x.target || "");
              const name = tg.startsWith("s:") ? statVar[tg.slice(2)] : tg.startsWith("v:") ? ident(tg.slice(2)) : "";
              if (!name) { warnings.push(`${where}: кнопка «${label || "…"}» не знает, что менять.`); return null; }
              const val = String(x.value ?? "").trim(), op = x.op || "+";
              act = op === "toggle" ? `ToggleVariable(${py(name)})`
                : op === "=" ? `SetVariable(${py(name)}, ${val || "0"})`
                : `IncrementVariable(${py(name)}, ${op === "-" ? "-" : ""}(${val || "1"}))`;
              act = `[${act}, Function(vne_clamp)]`;   // статы не выходят за свои пределы
            }
            if (x.action === "scene") {
              const t = labelOf[x.scene];
              if (!t || !scenes.some(q => q.id === x.scene)) { warnings.push(`${where}: кнопка «${label || "…"}» не знает, в какую сцену переходить.`); return null; }
              act = `Jump(${py(t)})`;
            }
            if (x.action === "time") act = x.timeMode === "nextday" ? "Function(vne_next_day, 0)" : `Function(vne_advance, ${Math.max(1, num(x.n, 1))})`;
            if (x.action === "sound") {
              if (!String(x.sound || "").trim()) { warnings.push(`${where}: у кнопки «${label || "…"}» не выбран звук.`); return null; }
              act = `Play("sound", ${str(String(x.sound).trim())})`;
            }
            if (x.action === "notify") {
              if (!String(x.message || "").trim()) return null;
              act = `Function(vne_notify, ${str(x.message)})`;
            }
            if (x.action === "window") {
              if (!String(x.title || "").trim() && !String(x.body || "").trim()) { warnings.push(`${where}: у кнопки «${label || "…"}» пустое окно.`); return null; }
              act = `Show("vne_info", title=${str(x.title || "")}, body=${str(x.body || "")}, img=${x.image ? str(x.image) : "None"})`;
            }
            if (x.action === "code") act = String(x.code || "").trim() || "NullAction()";
            return act ? [act] : null;
  };
  let infoDone = false;
  const emitInfoScreen = () => {
    if (infoDone) return;
    infoDone = true;
      const infoFrom = out.length;
      out.push('screen vne_info(title="", body="", img=None):');
      emit(1, "modal True");
      emit(1, "zorder 200");
      emit(1, `add ${winDim()}`);
      emit(1, 'key "game_menu" action Hide("vne_info")');
      emit(1, "frame:");
      emit(2, `xalign 0.5 yalign 0.5 xmaximum int(${W} * 0.66) padding (${winPad + 10}, ${winPad})`);
      emit(2, `background ${winBg("info")}`);
      emit(2, "vbox:");
      emit(3, "spacing 18");
      emit(3, "if title:");
      emit(4, 'text title size 34 color "#ffffff"');
      emit(3, "hbox:");
      emit(4, "spacing 28");
      emit(4, "if img:");
      emit(5, `add Transform(img, xysize=(int(${H} * 0.3), int(${H} * 0.3)), fit="contain")`);
      emit(4, "if body:");
      emit(5, 'text body size 24 color "#ffffff"');
      emit(3, 'textbutton "Закрыть" action Hide("vne_info") xalign 1.0 text_size 24 text_idle_color "#c8ccd8" text_hover_color "#ffffff"');
      out.push("");
      themeLines(infoFrom);
  };
  const phone = project.phone || {};
  const contacts = (phone.contacts || []).filter(c => c && c.id);
  const phApps = (phone.apps || []).filter(a => a && a.id);
  const phHome = !!(phone.home && phApps.length);
  const hasPhone = !!(mods.phone && (contacts.length || phHome));
  const phoneUsed = scenes.some(s => (s.lines || []).some(l => l.type === "phone"));
  if (hasPhone || phoneUsed) {
    const PH = uiConf(project, "phone", PHONE_DEFAULTS);
    const col = k => /^#[0-9a-f]{6}$/i.test(PH[k] || "") ? PH[k] : PHONE_DEFAULTS[k];
    const N = (k, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(num(PH[k], PHONE_DEFAULTS[k]))));
    const T = k => String(PH[k] ?? "").trim();
    const hk = (N("height", 30, 100) / 100).toFixed(3);
    const ph = "VNE_PH_H", pw = "VNE_PH_W";
    const ts = N("textSize", 10, 80), rs = N("replySize", 10, 80), pd = N("bodyBorder", 0, 120);
    const hs = N("headSize", 10, 80), av = N("avatarSize", 0, 200), padX = N("padX", 0, 80), padY = N("padY", 0, 80);
    const headH = Math.max(av, Math.round(hs * 1.35), 40) + 24;
    const F = T("font") ? ` font ${str(T("font"))}` : "", TF = T("font") ? ` text_font ${str(T("font"))}` : "";
    const bg = (img, c, b) => img ? `Frame(${str(img)}, ${b}, ${b})` : `Solid("${c}")`;
    const bb = N("bubbleBorder", 0, 120);
    const cInfo = c => {
      const ch = c.char && chars.find(x => x.id === c.char);
      const name = String(c.name || "").trim() || ch?.name || "Контакт";
      const color = /^#[0-9a-f]{6}$/i.test(ch?.color || "") ? ch.color : col("headText");
      const avi = String(c.avatar || "").trim();
      return `${py(c.id)}: (${py(name)}, ${py(color)}, ${avi ? py(avi) : "None"})`;
    };
    if (phHome && phApps.some(a => a.action === "window")) emitInfoScreen();
    out.push("default vne_phone = {}");
    out.push("default vne_phone_new = set()");
    out.push("");
    out.push("init python:");
    emit(1, `VNE_CONTACTS = {${contacts.map(cInfo).join(", ")}}`);
    emit(1, `VNE_CONTACT_ORDER = [${contacts.map(c => py(c.id)).join(", ")}]`);
    emit(1, "def vne_ph_add(cid, msgs, unread=False):");
    emit(2, "lst = list(store.vne_phone.get(cid, []))");
    emit(2, "lst.extend(msgs)");
    emit(2, "store.vne_phone[cid] = lst");
    emit(2, "if unread:");
    emit(3, "store.vne_phone_new.add(cid)");
    emit(1, "def vne_ph_read(cid):");
    emit(2, "if cid in store.vne_phone_new:");
    emit(3, "store.vne_phone_new.discard(cid)");
    emit(1, "def vne_ph_adj():");
    emit(2, "a = ui.adjustment()");
    emit(2, "a.value = 10 ** 9");
    emit(2, "return a");
    emit(1, "class VnePh(object):");
    emit(2, "def __init__(self, new):");
    emit(3, "self.new = list(new)");
    emit(3, "self.shown = 0");
    emit(3, "self.t = 0.0");
    emit(3, "self.adj = vne_ph_adj()");
    emit(2, "def wait(self):");
    emit(3, "m = self.new[self.shown]");
    emit(3, `return (0.6 if m[0] == "me" else min(2.4, 0.7 + len(m[1] or "") * 0.035)) * ${(100 / N("speed", 10, 1000)).toFixed(3)}`);
    emit(2, "def busy(self):");
    emit(3, "return self.shown < len(self.new)");
    emit(2, "def step(self):");
    emit(3, "if self.new[self.shown][0] != \"me\" and VNE_PH_SOUND:");
    emit(4, "renpy.sound.play(VNE_PH_SOUND)");
    emit(3, "self.shown += 1");
    emit(3, "self.t = 0.0");
    emit(3, "self.adj.value = 10 ** 9");
    emit(3, "renpy.restart_interaction()");
    emit(2, "def tick(self):");
    emit(3, "if not self.busy():");
    emit(4, "return");
    emit(3, "self.t += 0.1");
    emit(3, "if self.t >= self.wait():");
    emit(4, "self.step()");
    emit(2, "def skip(self):");
    emit(3, "if self.busy():");
    emit(4, "self.step()");
    emit(1, `VNE_PH_H = int(${H} * ${hk})`);
    emit(1, `VNE_PH_W = VNE_PH_H * ${N("ratio", 25, 200)} // 100`);
    emit(1, `VNE_PH_IW = VNE_PH_W - ${2 * pd}`);
    emit(1, `VNE_PH_VP = VNE_PH_H - ${2 * pd + headH}`);
    emit(1, `VNE_PH_SOUND = ${T("sound") ? py(T("sound")) : "None"}`);
    out.push("");
    out.push("transform vne_ph_dots:");
    emit(1, "alpha 0.3");
    emit(1, "linear 0.4 alpha 1.0");
    emit(1, "linear 0.4 alpha 0.3");
    emit(1, "repeat");
    out.push("");
    const dimA = N("dim", 0, 100);
    // общий корпус телефона: тело, которое допишет вызывающий
    const body = (ind) => {
      if (dimA) emit(ind, `add Solid("${hexA("#000000", dimA)}")`);
      emit(ind, "frame:");
      emit(ind + 1, `pos (${(N("posX", 0, 100) / 100).toFixed(3)}, ${(N("posY", 0, 100) / 100).toFixed(3)}) anchor (0.5, 0.5) xysize (${pw}, ${ph}) padding (${pd}, ${pd})`);
      emit(ind + 1, `background ${bg(T("bodyImage"), col("body"), pd)}`);
      emit(ind + 1, "frame:");
      emit(ind + 2, "xfill True yfill True padding (0, 0)");
      emit(ind + 2, T("wallpaper") ? `background Transform(${str(T("wallpaper"))}, xysize=(VNE_PH_IW, ${ph} - ${2 * pd}), fit="cover")` : `background Solid("${col("screen")}")`);
    };
    const headFrame = (ind) => {
      emit(ind, "frame:");
      emit(ind + 1, `xfill True ysize ${headH} padding (16, 12)`);
      emit(ind + 1, `background Solid("${hexA(col("headBg"), N("headAlpha", 0, 100))}")`);
    };
    const iconBtn = (glyph, action, extra) => `textbutton "{font=DejaVuSans.ttf}${glyph}{/font}" action ${action} ${extra} text_size ${Math.round(hs * 1.3)} text_idle_color "${col("icon")}" text_hover_color "${col("iconHover")}"`;
    const avatar = (ind, size, ci) => {
      if (!size) return;
      emit(ind, `if ${ci}[2]:`);
      emit(ind + 1, `add Transform(${ci}[2], xysize=(${size}, ${size}), fit="cover") yalign 0.5`);
      emit(ind, "else:");
      emit(ind + 1, `frame xysize (${size}, ${size}) padding (0, 0) background Solid(${ci}[1] + "55") yalign 0.5:`);
      emit(ind + 2, `text ${ci}[0][:1] size ${Math.round(size * 0.58)} color "#ffffff" xalign 0.5 yalign 0.5${F}`);
    };
    const head = (ind, back) => {
      headFrame(ind);
      emit(ind + 1, "hbox:");
      emit(ind + 2, "spacing 14 yalign 0.5");
      if (back) emit(ind + 2, iconBtn("‹", back, "yalign 0.5"));
      emit(ind + 2, "$ ci = VNE_CONTACTS.get(cid, (\"?\", \"#ffffff\", None))");
      avatar(ind + 2, av, "ci");
      emit(ind + 2, `text "[ci[0]!q]" size ${hs} color ci[1] yalign 0.5${F}`);
    };
    const bubbles = (ind, list, adj, hgt) => {
      emit(ind, "viewport:");
      emit(ind + 1, `yadjustment ${adj} mousewheel True draggable True ysize (${hgt})`);
      emit(ind + 1, "vbox:");
      emit(ind + 2, `xfill True spacing ${N("spacing", 0, 80)}`);
      emit(ind + 2, "null height 6");
      emit(ind + 2, `for m in ${list}:`);
      emit(ind + 3, '$ me = m[0] == "me"');
      emit(ind + 3, "frame:");
      emit(ind + 4, `xalign (1.0 if me else 0.0) xmaximum int(VNE_PH_IW * ${(N("bubbleWidth", 30, 100) / 100).toFixed(2)}) padding (${padX}, ${padY})`);
      emit(ind + 4, `xoffset (-10 if me else 10)`);
      emit(ind + 4, `background (${bg(T("outImage"), col("outBg"), bb)} if me else ${bg(T("inImage"), col("inBg"), bb)})`);
      emit(ind + 4, "vbox:");
      emit(ind + 5, "spacing 6");
      emit(ind + 5, "if len(m) > 2 and m[2]:");
      emit(ind + 6, `add Transform(m[2], xsize=int(VNE_PH_IW * ${(N("photoWidth", 10, 100) / 100).toFixed(2)}), fit="contain")`);
      emit(ind + 5, "if m[1]:");
      emit(ind + 6, `text m[1] size ${ts} color ("${col("outText")}" if me else "${col("inText")}")${F}`);
    };
    const rImg = T("replyImage"), rhImg = T("replyHoverImage") || rImg;
    const rBg = rImg ? `Frame(${str(rImg)}, ${bb}, ${bb})` : `Solid("${hexA(col("replyBg"), N("replyAlpha", 0, 100))}")`;
    const rHv = rhImg ? `Frame(${str(rhImg)}, ${bb}, ${bb})` : `Solid("${col("replyHover")}")`;
    // переписка из команды «Телефон»: новые сообщения появляются по одному, в конце — ответы
    out.push("screen vne_phone_chat(cid, new=[], replies=[]):");
    emit(1, "modal True");
    emit(1, "zorder 150");
    emit(1, "default ph = VnePh(new)");
    emit(1, "on \"show\" action Function(vne_ph_read, cid)");
    emit(1, "timer 0.1 repeat True action Function(ph.tick)");
    emit(1, "if ph.busy():");
    emit(2, "key \"dismiss\" action Function(ph.skip)");
    body(1);
    emit(3, "vbox:");
    head(4, null);
    emit(4, `$ vne_bot = ${ts + 40} if ph.busy() else ((len(replies) * ${rs + 2 * padY + 8} + 24) if replies else ${rs + 40})`);
    emit(4, "frame:");
    emit(5, "xfill True yfill True padding (0, 0) background None");
    emit(5, "vbox:");
    bubbles(6, "vne_phone.get(cid, []) + ph.new[:ph.shown]", "ph.adj", "VNE_PH_VP - vne_bot");
    emit(6, "if ph.busy() and ph.new[ph.shown][0] != \"me\":");
    emit(7, `frame xoffset 10 padding (${padX}, 6) background ${bg(T("inImage"), col("inBg"), bb)}:`);
    emit(8, `text ${str(T("typing") || "• • •")} size ${ts} color "${col("inText")}" at vne_ph_dots${F}`);
    emit(6, "elif not ph.busy():");
    emit(7, "vbox:");
    emit(8, "xfill True spacing 8");
    emit(8, "null height 4");
    emit(8, "if replies:");
    emit(9, "for i, r in enumerate(replies):");
    emit(10, `textbutton r action Return(i) xalign 0.5 xsize (VNE_PH_IW - 32) padding (${padX}, ${padY}) background ${rBg} hover_background ${rHv} text_size ${rs} text_idle_color "${col("replyText")}" text_hover_color "${col("replyHoverText")}" text_xalign 0.5${TF}`);
    emit(8, "else:");
    emit(9, `textbutton ${str(T("closeText") || "Закрыть")} action Return(-1) xalign 0.5 padding (16, 8) text_size ${rs} text_idle_color "${col("icon")}" text_hover_color "${col("iconHover")}"${TF}`);
    emit(8, "null height 8");
    out.push("");
    // телефон с экрана игры: список контактов → переписка
    const la = Math.max(av, 0) ? Math.round(av * 1.08) : 0;
    out.push("screen vne_phone():");
    emit(1, "modal True");
    emit(1, "zorder 140");
    emit(1, "default cid = None");
    emit(1, "default adj = vne_ph_adj()");
    if (phHome) {
      emit(1, 'default page = "home"');
      emit(1, 'key "game_menu" action If(cid, SetScreenVariable("cid", None), If(page != "home", SetScreenVariable("page", "home"), Hide("vne_phone")))');
    } else emit(1, 'key "game_menu" action If(cid, SetScreenVariable("cid", None), Hide("vne_phone"))');
    body(1);
    if (phHome) {
      // рабочий стол: приложения плиткой или списком
      const grid = (PH.appLayout || "grid") !== "list";
      const cols = N("appCols", 2, 6), S = N("appSize", 24, 200), ats = N("appTextSize", 8, 60);
      const atc = /^#[0-9a-f]{6}$/i.test(PH.appText || "") ? PH.appText : PHONE_DEFAULTS.appText;
      const badgeC = /^#[0-9a-f]{6}$/i.test(PH.badge || "") ? PH.badge : PHONE_DEFAULTS.badge;
      emit(3, 'if page == "home":');
      emit(4, "vbox:");
      headFrame(5);
      emit(6, "hbox:");
      emit(7, "xfill True yalign 0.5");
      emit(7, `text ${label(T("homeTitle") || "Телефон")} size ${N("titleSize", 10, 90)} color "${col("headText")}" yalign 0.5${F}`);
      emit(7, iconBtn("✕", 'Hide("vne_phone")', "xalign 1.0 yalign 0.5"));
      if (grid) {
        emit(5, "null height 10");
        emit(5, "vpgrid:");
        emit(6, `cols ${cols} allow_underfull True mousewheel True draggable True ysize (VNE_PH_VP - 10) xoffset 8 spacing 6`);
      } else {
        emit(5, "viewport:");
        emit(6, "mousewheel True draggable True ysize VNE_PH_VP");
        emit(6, "vbox:"); emit(7, "xfill True spacing 2"); emit(7, "null height 10");
      }
      const LEAVE = ["map", "scene"];
      let shown = 0;
      phApps.forEach((a, i) => {
        const where = `Телефон, приложение «${a.name || i + 1}»`;
        let act;
        if (a.action === "messages") act = 'SetScreenVariable("page", "msgs")';
        else {
          const parts = btnAct(a, where, a.name);
          if (!parts) return;
          // экраны меню (энциклопедия, сохранение…) открываются в своём контексте — телефон прячем и возвращаем после закрытия
          const menu = parts.some(p => /^ShowMenu\(/.test(p));
          act = LEAVE.includes(a.action) ? `[Hide("vne_phone"), ${parts.join(", ")}]`
            : menu ? `[Hide("vne_phone"), ${parts.join(", ")}, Show("vne_phone")]`
            : parts.length === 1 ? parts[0] : `[${parts.join(", ")}]`;
        }
        shown++;
        let ind = grid ? 6 : 7;
        const cond = fixCond(a.cond);
        if (cond && a.condMode !== "dim") { emit(ind, `if (${cond}):`); ind++; }
        const glyph = String(a.glyph ?? "").trim() || PHONE_APP_GLYPH[a.action] || (String(a.name || "?").trim()[0] || "?");
        const color = /^#[0-9a-f]{6}$/i.test(a.color || "") ? a.color : "#3a6fd8";
        const iS = grid ? S : Math.round(S * 0.7);
        const icon = (j) => {
          emit(j, "fixed:");
          emit(j + 1, `xysize (${iS}, ${iS}) ${grid ? "xalign 0.5" : "yalign 0.5"}`);
          if (String(a.icon || "").trim()) emit(j + 1, `add Transform(${str(a.icon)}, xysize=(${iS}, ${iS}), fit="contain")`);
          else {
            emit(j + 1, T("appImage") ? `add Transform(${str(T("appImage"))}, xysize=(${iS}, ${iS}), matrixcolor=TintMatrix("${color}"))` : `add Solid("${color}")`);
            emit(j + 1, `text ${str("{font=DejaVuSans.ttf}" + glyph.replace(/\[/g, "[[").replace(/\{/g, "{{") + "{/font}")} size ${Math.round(iS * 0.52)} color "#ffffff" xalign 0.5 yalign 0.5`);
          }
          if (a.action === "messages") {
            emit(j + 1, "if vne_phone_new:");
            emit(j + 2, `frame xalign 1.0 yalign 0.0 xoffset 6 yoffset -6 padding (7, 1) background Solid("${badgeC}"):`);
            emit(j + 3, `text "[len(vne_phone_new)]" size ${Math.max(12, Math.round(ats * 0.85))} color "#ffffff"`);
          }
        };
        emit(ind, "button:");
        emit(ind + 1, `action ${act}`);
        if (cond && a.condMode === "dim") emit(ind + 1, `sensitive (${cond})`);
        emit(ind + 1, 'background None hover_background Solid("#ffffff14")');
        if (grid) {
          emit(ind + 1, `xsize ((VNE_PH_IW - 16) // ${cols}) padding (4, 8)`);
          emit(ind + 1, "vbox:");
          emit(ind + 2, "xsize ((VNE_PH_IW - 16) // " + cols + " - 8) spacing 6");
          icon(ind + 2);
          emit(ind + 2, `text ${label(a.name || "")} size ${ats} color "${atc}" xalign 0.5 text_align 0.5 layout "subtitle"${F}`);
        } else {
          emit(ind + 1, "xfill True padding (16, 8)");
          emit(ind + 1, "hbox:");
          emit(ind + 2, "spacing 14");
          icon(ind + 2);
          emit(ind + 2, `text ${label(a.name || "")} size ${Math.round(ats * 1.3)} color "${atc}" yalign 0.5${F}`);
        }
      });
      if (!shown) emit(grid ? 6 : 7, "null");
      emit(3, "elif cid is None:");
    } else emit(3, "if cid is None:");
    emit(4, "vbox:");
    headFrame(5);
    emit(6, "hbox:");
    emit(7, "xfill True yalign 0.5");
    if (phHome) emit(7, iconBtn("‹", 'SetScreenVariable("page", "home")', "yalign 0.5"));
    emit(7, `text ${str(T("title") || "Сообщения")} size ${N("titleSize", 10, 90)} color "${col("headText")}" yalign 0.5${F}`);
    emit(7, iconBtn("✕", 'Hide("vne_phone")', "xalign 1.0 yalign 0.5"));
    emit(5, "viewport:");
    emit(6, "mousewheel True draggable True ysize VNE_PH_VP");
    emit(6, "vbox:");
    emit(7, "xfill True spacing 2");
    emit(7, "$ vne_any = [c for c in VNE_CONTACT_ORDER if vne_phone.get(c)]");
    emit(7, "if not vne_any:");
    emit(8, `text ${str(T("empty") || "Сообщений пока нет")} size ${N("prevSize", 10, 60)} color "${col("prevColor")}" xalign 0.5 yoffset 40${F}`);
    emit(7, "for c in vne_any:");
    emit(8, "$ ci = VNE_CONTACTS[c]");
    emit(8, "$ last = vne_phone[c][-1]");
    emit(8, 'button action [SetScreenVariable("cid", c), Function(vne_ph_read, c), Function(setattr, adj, "value", 10 ** 9)] xfill True padding (16, 12) background None hover_background Solid("#ffffff14"):');
    emit(9, "hbox:");
    emit(10, "spacing 14");
    avatar(10, la, "ci");
    emit(10, "vbox:");
    emit(11, "yalign 0.5");
    emit(11, `text "[ci[0]!q]" size ${N("nameSize", 10, 80)} color ci[1]${F}`);
    emit(11, `$ prev = (${py(String(PH.you ?? "Вы: "))} if last[0] == "me" else "") + (last[1] or "Фото")`);
    emit(11, `text (prev if len(prev) < 34 else prev[:32] + "…") size ${N("prevSize", 10, 60)} color "${col("prevColor")}"${F}`);
    emit(10, "if c in vne_phone_new:");
    emit(11, `text "{font=DejaVuSans.ttf}●{/font}" size 22 color "${col("unread")}" yalign 0.5`);
    emit(3, "else:");
    emit(4, "vbox:");
    head(5, 'SetScreenVariable("cid", None)');
    bubbles(5, "vne_phone.get(cid, [])", "adj", "VNE_PH_VP");
    out.push("");
  }

  // --- панели на экране (HUD) ---
  if (hud) {
    const hex = (v, d) => /^#[0-9a-f]{6}$/i.test(v || "") ? v : d;
    const aHex = a => Math.round(Math.max(0, Math.min(100, num(a))) * 2.55).toString(16).padStart(2, "0");
    out.push(`default vne_hidden_panels = set([${panels.filter(p => p.show === false).map(p => py(p.id)).join(", ")}])`);
    out.push("");
    // окно с информацией (действие кнопки «Окно с информацией»); [переменные] в тексте подставляются
    if (panels.some(p => (p.items || []).some(it => it.type === "button" && [it, ...(it.more || [])].some(x => x.action === "window")))) emitInfoScreen();
    out.push("transform vne_hover_light:");
    emit(1, "on idle:");
    emit(2, "easein 0.12 matrixcolor BrightnessMatrix(0.0)");
    emit(1, "on hover:");
    emit(2, "easein 0.12 matrixcolor BrightnessMatrix(0.18)");
    out.push("");
    const imgExpr = name => String(name).includes("[") ? `DynamicImage(${py(name)})` : str(name);
    const item = (it, ind, pname) => {
      const where = `Панель «${pname}»`;
      switch (it.type) {
        case "date": emit(ind, `text vne_date_text() size ${num(it.size, 22)} color "${hex(it.color, "#ffffff")}" yalign 0.5`); break;
        case "text": if (String(it.text || "").trim()) emit(ind, `text ${str(it.text)} size ${num(it.size, 18)} color "${hex(it.color, "#ffffff")}" yalign 0.5`); break;
        case "space": emit(ind, `null width ${num(it.size, 10)} height ${num(it.size, 10)}`); break;
        case "image":
          if (!it.image) { warnings.push(`${where}: картинка не выбрана.`); break; }
          emit(ind, `add Transform(${imgExpr(it.image)}, xysize=(${num(it.w, 120)}, ${num(it.h, 120)}), fit="contain") yalign 0.5`);
          break;
        case "stat": {
          const s = stats.find(x => x.id === it.stat);
          if (!s) { warnings.push(`${where}: стат не выбран или удалён.`); break; }
          const v = statVar[s.id], sz = num(it.size, 18);
          emit(ind, "hbox:");
          emit(ind + 1, "spacing 8");
          if (it.icon) emit(ind + 1, `add Transform(${str(it.icon)}, ysize=${sz + 6}, fit="contain") yalign 0.5`);
          if (it.name !== false) emit(ind + 1, `text ${label(s.name || v)} size ${sz} min_width ${num(it.nameW, 120)} color ${str(s.color || "#ffffff")} yalign 0.5`);
          const hasMax = s.max !== "" && s.max != null;
          if (it.view === "bar" && hasMax) {
            const lo = num(s.min), hi = num(s.max);
            emit(ind + 1, `bar value StaticValue(${v} - (${lo}), ${hi - lo || 1}) xsize ${num(it.barW, 140)} ysize ${num(it.barH, 12)} yalign 0.5` +
              ` left_bar Solid(${str(s.color || "#66c1e0")}) right_bar Solid("#ffffff30")`);
          }
          emit(ind + 1, `text "[${v}]${it.max && hasMax ? "/" + num(s.max) : ""}" size ${sz} color "#ffffff" yalign 0.5`);
          break;
        }
        case "button": {
          // одно действие кнопки → список действий Ren'Py (или null, если его не выполнить)
          const oneAct = x => btnAct(x, where, it.text);
          // переходы (карта, сцена, экраны меню) — в конец: после них остальные действия уже не выполнятся
          const LEAVE = ["map", "scene", "save", "load", "prefs", "history", "menu"];
          const list = [it, ...(it.more || [])].map((x, i) => ({ x, i }))
            .sort((a, b) => (LEAVE.includes(a.x.action) - LEAVE.includes(b.x.action)) || a.i - b.i);
          if (list.filter(e => LEAVE.includes(e.x.action)).length > 1)
            warnings.push(`${where}: у кнопки «${it.text || "…"}» несколько переходов — сработает только первый.`);
          const parts = list.map(e => oneAct(e.x)).filter(Boolean).flat();
          if (!parts.length) break;
          const act = parts.length === 1 ? parts[0] : `[${parts.join(", ")}]`;
          const showIcon = !!it.icon, showText = !(it.hideText && showIcon) && String(it.text || "").trim();
          const boxBg = it.box ? `Solid("${hex(it.bg, "#000000")}${aHex(it.alpha)}")` : "None";
          // условие доступности: кнопка серая (или спрятана), пока условие не выполнено
          const cond = fixCond(it.cond);
          if (cond && it.condMode === "hide") { emit(ind, `if (${cond}):`); ind++; }
          const dim = cond && it.condMode !== "hide";
          emit(ind, "button:");
          emit(ind + 1, `action ${act}`);
          if (dim) emit(ind + 1, `sensitive (${cond})`);
          emit(ind + 1, `background ${boxBg}`);
          emit(ind + 1, `hover_background ${it.hover === "bg" ? `Solid("${hex(it.hoverBg, "#2a4f6a")}ee")` : boxBg}`);
          emit(ind + 1, `padding ${it.box || it.hover === "bg" ? "(14, 6)" : "(0, 0)"}`);
          emit(ind + 1, "yalign 0.5");
          if (it.hover === "light") emit(ind + 1, "at vne_hover_light");
          emit(ind + 1, "hbox:");
          emit(ind + 2, "spacing 8");
          if (showIcon) emit(ind + 2, `add Transform(${str(it.icon)}, xysize=(${num(it.iconSize, 48)}, ${num(it.iconSize, 48)}), fit="contain"${dim ? `, alpha=(1.0 if (${cond}) else 0.4)` : ""}) yalign 0.5`);
          if (showText) emit(ind + 2, `text ${str(it.text)} size ${num(it.size, 20)} color "${hex(it.color, "#ffffff")}" hover_color "${hex(it.hoverColor, "#ffffff")}"${dim ? ` insensitive_color "${hex(it.color, "#ffffff")}66"` : ""} yalign 0.5`);
          break;
        }
      }
    };
    for (const p of panels) {
      const [ax, ay] = PANEL_POS[p.pos] || [1, 0];
      const offX = num(p.offX, 12), offY = num(p.offY, 12);
      out.push(`screen ${panelKey(p)}():`);
      emit(1, "zorder 50");
      emit(1, `if vne_hud_visible and not vne_in_mg and ${py(p.id)} not in vne_hidden_panels${String(p.cond || "").trim() ? ` and (${fixCond(p.cond)})` : ""}:`);
      emit(2, "frame:");
      // у края — отступ внутрь экрана, по центру — сдвиг со знаком
      emit(3, `xalign ${ax.toFixed(1)} yalign ${ay.toFixed(1)} xoffset ${ax === 1 ? -offX : offX} yoffset ${ay === 1 ? -offY : offY}`);
      if (p.look === "color" && num(p.alpha) > 0) emit(3, `background Solid("${hex(p.bg, "#000000")}${aHex(p.alpha)}")`);
      else if (p.look === "image" && p.image) emit(3, `background Frame(${str(p.image)}, 16, 16)`);
      else emit(3, "background None");
      emit(3, `padding (${num(p.padX, 16)}, ${num(p.padY, 10)})`);
      const its = p.items || [];
      if (!its.length) { emit(3, "null"); out.push(""); continue; }
      const sp = num(p.spacing, 6);
      if (p.layout === "portrait" && its[0].type === "image") {
        emit(3, "hbox:");
        emit(4, `spacing ${Math.max(sp, 12)}`);
        item(its[0], 4, p.name);
        emit(4, "vbox:");
        emit(5, `spacing ${sp} yalign 0.5`);
        for (const it of its.slice(1)) item(it, 5, p.name);
        if (its.length === 1) emit(5, "null");
      } else {
        emit(3, p.layout === "h" ? "hbox:" : "vbox:");
        emit(4, `spacing ${sp}`);
        for (const it of its) item(it, 4, p.name);
      }
      out.push("");
    }
  }

  // --- главное меню ---
  if (menu.enabled) {
    const ACTIONS = {
      start: 'Start()', load: 'ShowMenu("load")', prefs: 'ShowMenu("preferences")',
      about: 'ShowMenu("about")', help: 'ShowMenu("help")', quit: "Quit(confirm=False)", credits: 'Start("vne_credits")',
      gallery: 'ShowMenu("vne_gallery")', endings: 'ShowMenu("vne_endings")',
      achievements: 'ShowMenu("vne_achievements")', replay: 'ShowMenu("vne_replay")', music: 'ShowMenu("vne_music")', flow: 'ShowMenu("vne_flow")',
      codex: 'ShowMenu("vne_codex")', profiles: 'ShowMenu("vne_profiles")', chapters: 'ShowMenu("vne_chapters")',
    };
    const btns = (menu.buttons || []).filter(b => b.show !== false && (b.id !== "credits" || credits.enabled)
      && (b.id !== "gallery" || gallery.length) && (b.id !== "endings" || endings.length)
      && (b.id !== "achievements" || achs.length) && (b.id !== "replay" || replays.length) && (b.id !== "music" || tracks.length) && (b.id !== "flow" || flowOn)
      && (b.id !== "codex" || cxOn) && (b.id !== "profiles" || pfOn) && (b.id !== "chapters" || chapters.length));
    out.push("screen main_menu():");
    emit(1, "tag menu");
    if (menu.bg) emit(1, `add Transform(${str(menu.bg)}, xysize=(${W}, ${H}))`);
    else emit(1, "add gui.main_menu_background");
    if (menu.frame) { emit(1, "frame:"); emit(2, 'style "main_menu_frame"'); }
    const layout = menu.layout || "left";
    emit(1, layout === "bottom" ? "hbox:" : "vbox:");
    emit(2, 'style_prefix "navigation"');
    if (layout === "left") { emit(2, "xpos gui.navigation_xpos"); emit(2, "yalign 0.5"); }
    if (layout === "center") { emit(2, "xalign 0.5"); emit(2, "yalign 0.62"); }
    if (layout === "right") { emit(2, "xalign 0.94"); emit(2, "yalign 0.5"); }
    if (layout === "bottom") { emit(2, "xalign 0.5"); emit(2, "yalign 0.94"); }
    emit(2, `spacing ${menu.spacing !== "" && menu.spacing != null ? num(menu.spacing) : (layout === "bottom" ? 40 : "gui.navigation_spacing")}`);
    const tprops = [];
    if (menu.btnSize) tprops.push(`text_size ${num(menu.btnSize)}`);
    if (menu.btnColor) tprops.push(`text_idle_color ${str(menu.btnColor)}`);
    if (menu.btnHover) tprops.push(`text_hover_color ${str(menu.btnHover)}`);
    if (layout === "center") tprops.push("xalign 0.5", "text_xalign 0.5");
    if (!btns.length) warnings.push("Главное меню: не выбрано ни одной кнопки.");
    for (const b of btns) {
      const t = `textbutton _(${label(b.text || b.id)}) ${tprops.join(" ")}`.trimEnd();
      if (b.id === "continue") {
        emit(2, "if renpy.newest_slot() is not None:");
        emit(3, `${t} action FileLoad(renpy.newest_slot(), slot=True)`);
      } else emit(2, `${t} action ${ACTIONS[b.id] || "NullAction()"}`);
    }
    if (menu.title && menu.titlePos !== "hidden") {
      const tp = { top: "xalign 0.5 yalign 0.12", center: "xalign 0.5 yalign 0.35", right: "xalign 0.95 yalign 0.95", left: "xpos 60 ypos 50" }[menu.titlePos || "top"];
      emit(1, `text ${label(menu.title)} ${tp} size ${num(menu.titleSize, 60)} color ${str(menu.titleColor || "#ffffff")} outlines [(3, "#00000080", 0, 0)]` + (menu.titleFont ? ` font ${str(menu.titleFont)}` : ""));
    }
    out.push("");
    // меню внутри экранов настроек / сохранений — те же кнопки и подписи, что в главном меню
    const txt = id => { const b = (menu.buttons || []).find(x => x.id === id); return label((b && b.text) || { load: "Загрузить", prefs: "Настройки", quit: "Выход", about: "Об игре", help: "Помощь" }[id]); };
    const shown = id => btns.some(b => b.id === id);
    out.push("screen navigation():");
    emit(1, "vbox:");
    emit(2, 'style_prefix "navigation"');
    emit(2, "xpos gui.navigation_xpos");
    emit(2, "yalign 0.5");
    emit(2, "spacing gui.navigation_spacing");
    emit(2, "if main_menu:");
    for (const b of btns) {
      if (b.id === "continue") { emit(3, "if renpy.newest_slot() is not None:"); emit(4, `textbutton _(${label(b.text || b.id)}) action FileLoad(renpy.newest_slot(), slot=True)`); }
      else emit(3, `textbutton _(${label(b.text || b.id)}) action ${ACTIONS[b.id] || "NullAction()"}`);
    }
    emit(2, "else:");
    emit(3, 'textbutton _("История") action ShowMenu("history")');
    emit(3, 'textbutton _("Сохранить") action ShowMenu("save")');
    emit(3, `textbutton _(${txt("load")}) action ShowMenu("load")`);
    emit(3, `textbutton _(${txt("prefs")}) action ShowMenu("preferences")`);
    if (shown("about")) emit(3, `textbutton _(${txt("about")}) action ShowMenu("about")`);
    if (shown("help")) emit(3, `textbutton _(${txt("help")}) action ShowMenu("help")`);
    emit(3, "if _in_replay:");
    emit(4, 'textbutton _("Завершить повтор") action EndReplay(confirm=True)');
    emit(3, "else:");
    emit(4, 'textbutton _("Главное меню") action MainMenu()');
    emit(3, `textbutton _(${txt("quit")}) action Quit(confirm=not main_menu)`);
    out.push("");
  }

  // --- окно диалога ---
  const say = uiConf(project, "say", SAY_DEFAULTS);
  if (say.enabled) {
    out.push("style window:");
    if (say.look === "color") emit(1, `background Solid("${hexA(say.bg, say.alpha)}")`);
    else if (say.look === "image" && say.image) emit(1, `background Frame(${str(say.image)}, 0, 0)`);
    emit(1, `ysize ${num(say.height, 185)}`);
    const wpc = Math.max(20, Math.min(100, num(say.width, 100)));
    if (wpc < 100) { emit(1, "xfill False"); emit(1, `xsize int(${W} * ${wpc / 100})`); emit(1, "xalign 0.5"); }
    if (num(say.bottom)) emit(1, `yoffset ${-num(say.bottom)}`);
    out.push("style say_dialogue:");
    emit(1, `xpos ${num(say.textX, 268)} ypos ${num(say.textY, 50)} xsize ${num(say.textW, 744)}`);
    emit(1, `size ${num(say.textSize, 22)} color "${/^#[0-9a-f]{6}$/i.test(say.textColor || "") ? say.textColor : "#ffffff"}"`);
    out.push("style say_label:");
    emit(1, `size ${num(say.nameSize, 30)}`);
    out.push("style namebox:");
    emit(1, `xpos ${num(say.nameX, 240)} ypos ${num(say.nameY, 0)}`);
    if (/^#[0-9a-f]{6}$/i.test(say.nameBg || "")) { emit(1, `background Solid("${hexA(say.nameBg, say.nameAlpha)}")`); emit(1, "padding (14, 4)"); }
    out.push("");
  }
  // --- кнопки выбора ---
  const ch = uiConf(project, "choice", CHOICE_DEFAULTS);
  if (ch.enabled) {
    out.push("style choice_vbox:");
    emit(1, `xalign ${{ left: "0.1", right: "0.9" }[ch.align] || "0.5"} ypos ${num(ch.y, 270)} yanchor 0.5 spacing ${num(ch.spacing, 15)}`);
    out.push("style choice_button:");
    emit(1, `xsize ${num(ch.width, 790)} padding (20, ${num(ch.padY, 8)})`);
    if (ch.look === "image" && ch.image) {
      emit(1, `background Frame(${str(ch.image)}, 12, 12)`);
      emit(1, `hover_background Frame(${str(ch.hoverImage || ch.image)}, 12, 12)`);
    } else if (ch.look !== "image") {
      emit(1, `background Solid("${hexA(ch.bg, ch.alpha)}")`);
      emit(1, `hover_background Solid("${hexA(ch.hover, ch.hoverAlpha)}")`);
    }
    out.push("style choice_button_text:");
    const hx = (c, d) => /^#[0-9a-f]{6}$/i.test(c || "") ? c : d;
    emit(1, `size ${num(ch.textSize, 22)} idle_color "${hx(ch.color, "#cccccc")}" hover_color "${hx(ch.hoverColor, "#ffffff")}"`);
    out.push("");
  }
  // --- заставка при запуске ---
  const sp = uiConf(project, "splash", SPLASH_DEFAULTS);
  const slides = (sp.slides || []).filter(x => x.kind === "text" ? String(x.text || "").trim() : x.image);
  if (sp.enabled && slides.length) {
    const fade = num(sp.fade, 0.7);
    out.push("label splashscreen:");
    emit(1, "$ suppress_overlay = True");
    emit(1, `scene expression Solid("${hexA(sp.bg, 100)}")`);
    if (sp.music) emit(1, `play music ${str(sp.music)} fadein 1.0`);
    for (const x of slides) {
      if (x.kind === "text") emit(1, `show expression Text(${label(x.text)}, size=${num(x.size, 48)}, color=${py(/^#[0-9a-f]{6}$/i.test(x.color || "") ? x.color : "#ffffff")}, text_align=0.5) at truecenter as vne_splash`);
      else emit(1, `show expression Transform(${str(x.image)}, xysize=(int(${W} * 0.8), int(${H} * 0.8)), fit="contain") at truecenter as vne_splash`);
      if (fade) emit(1, `with Dissolve(${fade})`);
      emit(1, `$ renpy.pause(${num(x.time, 2.5)}${sp.skippable === false ? ", hard=True" : ""})`);
      emit(1, "hide vne_splash");
      if (fade) emit(1, `with Dissolve(${fade})`);
    }
    if (sp.music) emit(1, "stop music fadeout 1.0");
    emit(1, "$ suppress_overlay = False");
    emit(1, "return");
    out.push("");
  }
  // --- титры ---
  if (credits.enabled) {
    const t = Math.max(3, num(credits.time, 20));
    const hx = (c, d) => /^#[0-9a-f]{6}$/i.test(c || "") ? c : d;
    out.push("transform vne_credits_roll(t):");
    emit(1, "xalign 0.5 yanchor 0.0 ypos 1.0");
    emit(1, "linear t yanchor 1.0 ypos 0.0");
    out.push("");
    out.push("screen vne_credits(t):");
    emit(1, "modal True");
    emit(1, "zorder 200");
    emit(1, `add Solid("${hexA(credits.bg, 100)}")`);
    emit(1, "vbox at vne_credits_roll(t):");
    emit(2, "spacing 14");
    for (const c of creditLines(credits.text)) {
      if (c.kind === "gap") emit(2, "null height 40");
      else emit(2, `text ${label(c.text)} xalign 0.5 text_align 0.5 size ${c.kind === "head" ? Math.round(num(credits.size, 30) * 1.3) : num(credits.size, 30)} color "${c.kind === "head" ? hx(credits.headColor, "#ffd27a") : hx(credits.color, "#ffffff")}"`);
    }
    emit(1, `timer ${t + 1} action Return()`);
    emit(1, 'textbutton "Пропустить" action Return() xalign 0.98 yalign 0.98 text_size 18');
    out.push("");
    out.push("label vne_credits:");
    if (credits.music) emit(1, `play music ${str(credits.music)} fadein 1.0`);
    emit(1, `call screen vne_credits(${t})`);
    if (credits.music) emit(1, "stop music fadeout 1.5");
    emit(1, "return");
    out.push("");
  }

  // --- концовки и галерея ---
  if (endings.length || gallery.length || achs.length || replays.length || tracks.length || flowOn) {
    const KIND = { good: "#3f8f5a", bad: "#9a3a3a", neutral: "#4a5a7a", secret: "#7a3fa0" };
    out.push("default persistent.vne_endings = set()");
    out.push("");
    out.push("init python:");
    emit(1, `VNE_ENDINGS = [${endings.map(s => `(${py(labelOf[s.id])}, ${py(s.ending.name || s.title || labelOf[s.id])}, ${py(KIND[s.ending.kind] || KIND.neutral)}, ${py(s.ending.desc || "")}, ${py(s.ending.hint || "")})`).join(", ")}]`);
    emit(1, `VNE_GALLERY = [${gallery.map(g => `(${py(String(g.image).trim())}, ${py(g.name || "")})`).join(", ")}]`);
    if (achs.length) {
      emit(1, `VNE_ACH = [${achs.map(a => `(${py(achKey(a))}, ${py(a.name)}, ${py(a.desc || "")}, ${String(a.image || "").trim() ? py(String(a.image).trim()) : "None"}, ${a.hidden ? "True" : "False"})`).join(", ")}]`);
      emit(1, "for vne_a in VNE_ACH:");
      emit(2, "achievement.register(vne_a[0])");
      emit(1, "def vne_ach(key):");
      emit(2, "if key in persistent.vne_ach:");
      emit(3, "return");
      emit(2, "persistent.vne_ach.add(key)");
      emit(2, "achievement.grant(key)");
      emit(2, "for a in VNE_ACH:");
      emit(3, "if a[0] == key:");
      emit(4, 'renpy.show_screen("vne_ach_pop", name=a[1], img=a[3])');
      emit(4, "renpy.restart_interaction()");
      const auto = [];
      for (const a of achs) if (a.auto && (a.conds || []).length) {
        const { code, problems } = ifCond(a, project);
        for (const p of problems) warnings.push(`Достижение «${a.name}»: условие — ${p}.`);
        if (code) auto.push(`(${py(achKey(a))}, lambda: ${code})`);
      }
      if (auto.length) {
        emit(1, `VNE_ACH_AUTO = [${auto.join(", ")}]`);
        emit(1, "def vne_ach_check():");
        emit(2, "if main_menu or _in_replay:");
        emit(3, "return");
        emit(2, "for k, f in VNE_ACH_AUTO:");
        emit(3, "if k not in persistent.vne_ach:");
        emit(4, "try:");
        emit(5, "ok = f()");
        emit(4, "except Exception:");
        emit(5, "ok = False");
        emit(4, "if ok:");
        emit(5, "vne_ach(k)");
        emit(1, 'config.overlay_screens.append("vne_ach_watch")');
      }
    }
    if (tracks.length) {
      emit(1, "vne_mr = MusicRoom(fadeout=1.0)");
      emit(1, `VNE_MUSIC = [${tracks.map(t => `(${py(String(t.file).trim())}, ${py(t.name || String(t.file).replace(/^.*\//, "").replace(/\.[^.]+$/, ""))})`).join(", ")}]`);
      emit(1, "for vne_f, vne_t in VNE_MUSIC:");
      emit(2, "vne_mr.add(vne_f)");
    }
    if (replays.length) {
      const firstBg = s => { const l = (s.lines || []).find(x => x.type === "bg" && x.image && !bgColor(x.image)); return l ? String(l.image).trim() : ""; };
      emit(1, `VNE_REPLAY = [${replays.map(s => { const im = String(s.replay.image || "").trim() || firstBg(s); return `(${py(labelOf[s.id])}, ${py(s.replay.name || s.title || labelOf[s.id])}, ${im ? py(im) : "None"})`; }).join(", ")}]`);
    }
    if (flowOn) {
      const KC = { good: "#3f8f5a", bad: "#9a3a3a", neutral: "#4a5a7a", secret: "#7a3fa0" };
      const nodes = [...scenes.filter(x => !x.flowHide).map(x => ({ id: x.id, lbl: labelOf[x.id], name: x.title || labelOf[x.id], x: num(x.x, 0), y: num(x.y, 0),
          kind: x.ending && x.ending.on ? (KC[x.ending.kind] || KC.neutral) : "", rep: true, ends: x.ending && x.ending.on })),
        ...(FLOW.maps !== false ? maps.map(m => ({ id: m.id, lbl: labelOf[m.id], name: "🗺 " + (m.name || "Карта"), x: num(m.x, 0), y: num(m.y, 0), kind: "", rep: false, map: true })) : [])];
      const ids = new Set(nodes.map(n => n.id));
      const tg = x => {
        const r = [];
        if (x.locations) {
          for (const ev of x.events || []) r.push(ev.target);
          for (const loc of x.locations) { r.push(loc.target); for (const ev of loc.events || []) r.push(ev.target); }
          return r;
        }
        for (const l of x.lines || []) {
          if (l.type === "map") r.push(l.map);
          if (l.type === "if") r.push(l.then, l.else);
          if (l.type === "jump") r.push(l.target);
          if (l.type === "phone" && l.mode !== "notify") for (const q of l.replies || []) r.push(q.target);
          if (l.type === "battle") r.push(l.win, l.lose, l.flee !== false ? l.fleeTo : null);
          if (l.type === "game") r.push(l.win, l.lose, ...(l.skip && l.skipAs === "to" ? [l.skipTo] : []), ...(gameGated(l.kind) ? [l.needTo] : []), ...(l.kind === "touch" ? (l.objs || []).map(o => o.goto) : []));
          if (l.type === "roll") r.push(l.win, l.lose, l.critWin, l.critLose);
          if (l.type === "gift") r.push(...Object.values(l.to || {}));
          if (l.type === "choice") { for (const o of l.options || []) r.push(o.target, o.roll ? o.failTo : null); if (Number(l.timer) > 0) r.push(l.timeoutTo); }
        }
        return r;
      };
      const edges = [], seenE = new Set();
      for (const x of [...scenes, ...maps]) {
        if (!ids.has(x.id)) continue;
        for (const t of tg(x)) if (t && ids.has(t) && t !== x.id && !seenE.has(x.id + ">" + t)) { seenE.add(x.id + ">" + t); edges.push([labelOf[x.id], labelOf[t]]); }
      }
      const mx = Math.min(...nodes.map(n => n.x)), my = Math.min(...nodes.map(n => n.y));
      emit(1, `VNE_FC_K = ${W} / 1920.0`);
      emit(1, "VNE_FC_NW, VNE_FC_NH = int(230 * VNE_FC_K), int(70 * VNE_FC_K)");
      emit(1, `VNE_FC_NODES = [${nodes.map(n => `(${py(n.lbl)}, ${py(n.name)}, int(${Math.round(n.x - mx) + 40} * VNE_FC_K * 1.15), int(${Math.round(n.y - my) + 40} * VNE_FC_K * 1.15), ${n.kind ? py(n.kind) : "None"}, ${n.rep ? "True" : "False"})`).join(", ")}]`);
      emit(1, `VNE_FC_EDGES = [${edges.map(([a, b]) => `(${py(a)}, ${py(b)})`).join(", ")}]`);
      emit(1, "VNE_FC_POS = dict((n[0], n) for n in VNE_FC_NODES)");
      emit(1, "VNE_FC_W = max([n[2] for n in VNE_FC_NODES] + [0]) + VNE_FC_NW + int(60 * VNE_FC_K)");
      emit(1, "VNE_FC_H = max([n[3] for n in VNE_FC_NODES] + [0]) + VNE_FC_NH + int(60 * VNE_FC_K)");
      emit(1, `VNE_FC_MODE = ${py(["next", "all", "seen"].includes(FLOW.mode) ? FLOW.mode : "next")}`);
      emit(1, "def vne_fc(lbl):");
      emit(2, "if store._in_replay:");
      emit(3, "return");
      emit(2, "p = store.vne_fc_prev");
      emit(2, "if lbl not in persistent.vne_fc_seen:");
      emit(3, "persistent.vne_fc_seen.add(lbl)");
      emit(2, "if p and p != lbl and (p, lbl) not in persistent.vne_fc_edges:");
      emit(3, "persistent.vne_fc_edges.add((p, lbl))");
      emit(2, "store.vne_fc_prev = lbl");
      // что видно: пройденные, «???» по режиму, и связи между видимыми
      emit(1, "def vne_fc_view():");
      emit(2, "seen = persistent.vne_fc_seen");
      emit(2, "st = {}");
      emit(2, "for n in VNE_FC_NODES:");
      emit(3, "if n[0] in seen:");
      emit(4, 'st[n[0]] = "seen"');
      emit(3, 'elif VNE_FC_MODE == "all":');
      emit(4, 'st[n[0]] = "lock"');
      const st0 = scenes.find(x => x.id === project.startScene) || scenes[0];
      emit(2, `if not st and ${py(labelOf[st0.id])} in VNE_FC_POS:`);
      emit(3, `st[${py(labelOf[st0.id])}] = "lock"`);
      emit(2, 'if VNE_FC_MODE == "next":');
      emit(3, "for a, b in VNE_FC_EDGES:");
      emit(4, "if a in seen and b not in st:");
      emit(5, 'st[b] = "lock"');
      emit(2, "es = [(a, b, (a, b) in persistent.vne_fc_edges) for a, b in VNE_FC_EDGES if a in st and b in st]");
      emit(2, "return st, es");
      emit(1, "def vne_fc_seg(a, b):");
      emit(2, "A, B = VNE_FC_POS[a], VNE_FC_POS[b]");
      emit(2, "w, h = VNE_FC_NW, VNE_FC_NH");
      emit(2, "if B[2] >= A[2] + w:");
      emit(3, "return (A[2] + w, A[3] + h // 2, B[2], B[3] + h // 2)");
      emit(2, "if B[2] + w <= A[2]:");
      emit(3, "return (A[2], A[3] + h // 2, B[2] + w, B[3] + h // 2)");
      emit(2, "if B[3] > A[3]:");
      emit(3, "return (A[2] + w // 2, A[3] + h, B[2] + w // 2, B[3])");
      emit(2, "return (A[2] + w // 2, A[3], B[2] + w // 2, B[3] + h)");
      emit(1, "class VneFlowLines(renpy.Displayable):");
      emit(2, "def __init__(self, es, on, off, **kw):");
      emit(3, "super(VneFlowLines, self).__init__(**kw)");
      emit(3, "self.es, self.on, self.off = es, Color(on), Color(off)");
      emit(2, "def render(self, width, height, st, at):");
      emit(3, "import math");
      emit(3, "r = renpy.Render(VNE_FC_W, VNE_FC_H)");
      emit(3, "c = r.canvas()");
      emit(3, "lw = max(2, int(3 * VNE_FC_K))");
      emit(3, "al = max(8, int(14 * VNE_FC_K))");
      emit(3, "for a, b, walked in self.es:");
      emit(4, "x1, y1, x2, y2 = vne_fc_seg(a, b)");
      emit(4, "col = self.on if walked else self.off");
      emit(4, "c.line(col, (x1, y1), (x2, y2), lw if walked else max(1, lw // 2))");
      emit(4, "ang = math.atan2(y2 - y1, x2 - x1)");
      emit(4, "p1 = (x2 - al * math.cos(ang - 0.45), y2 - al * math.sin(ang - 0.45))");
      emit(4, "p2 = (x2 - al * math.cos(ang + 0.45), y2 - al * math.sin(ang + 0.45))");
      emit(4, "c.polygon(col, [(x2, y2), p1, p2])");
      emit(3, "return r");
    }
    out.push("");
    if (achs.length) out.push("default persistent.vne_ach = set()", "");
    if (flowOn) out.push("default persistent.vne_fc_seen = set()", "default persistent.vne_fc_edges = set()", "default vne_fc_prev = None", "");
    const galFrom = out.length;
    // окно в общем стиле «Окна и настройки»; тело — с отступом 3 внутри vbox
    const head = (kind, title, counter) => {
      emit(1, "tag menu");
      emit(1, menu.enabled && menu.bg ? `add Transform(${str(menu.bg)}, xysize=(${W}, ${H}))` : "add gui.main_menu_background");
      emit(1, `add ${winDim()}`);
      emit(1, 'key "game_menu" action Return()');
      emit(1, `$ vne_open = ${counter}`);
      emit(1, `$ vne_fw, vne_fh = int(${W} * ${winW}), int(${H} * ${winH})`);
      emit(1, "frame:");
      emit(2, `align (0.5, 0.5) xysize (vne_fw, vne_fh) padding (${winPad}, ${Math.round(winPad * 0.8)})`);
      emit(2, `background ${winBg(kind)}`);
      emit(2, "vbox:");
      emit(3, "spacing 16");
      emit(3, "hbox:");
      emit(4, "xfill True");
      emit(4, `text ${str(winTitle(kind, title))} size 36 color "#ffd27a"`);
      emit(4, 'text "Открыто: [vne_open[0]] из [vne_open[1]]" size 22 color "#9aa0b4" xalign 0.5 yalign 0.5');
      emit(4, 'textbutton "Закрыть" action Return() xalign 1.0 yalign 0.5 text_size 24 text_idle_color "#c8ccd8" text_hover_color "#ffffff"');
    };
    if (endings.length) {
      out.push("screen vne_endings():");
      head("endings", "Концовки", "(len([e for e in VNE_ENDINGS if e[0] in persistent.vne_endings]), len(VNE_ENDINGS))");
      emit(3, "viewport:");
      emit(4, 'mousewheel True draggable True scrollbars "vertical" vscrollbar_unscrollable "hide" vscrollbar_xsize 8 vscrollbar_base_bar Solid("#ffffff14") vscrollbar_thumb Solid("#ffd27a99")');
      emit(4, "vbox:");
      emit(5, "spacing 10 xfill True");
      emit(5, "for key, name, color, desc, hint in VNE_ENDINGS:");
      emit(6, "frame:");
      emit(7, "xfill True padding (20, 12)");
      emit(7, "if key in persistent.vne_endings:");
      emit(8, 'background Solid(color + "d0")');
      emit(8, "vbox:");
      emit(9, 'text "{font=DejaVuSans.ttf}★{/font} [name!q]" size 28 color "#ffffff"');
      emit(9, 'if desc:');
      emit(10, 'text "[desc!q]" size 20 color "#dddddd"');
      emit(7, "else:");
      emit(8, 'background Solid("#ffffff10")');
      emit(8, "vbox:");
      emit(9, 'text "???" size 28 color "#8a8fa0"');
      emit(9, "if hint:");
      emit(10, 'text "Подсказка: [hint!q]" size 20 color "#8a8fa0"');
      out.push("");
    }
    if (gallery.length) {
      out.push("screen vne_gallery():");
      head("gallery", "Галерея", "(len([g for g in VNE_GALLERY if renpy.seen_image(g[0])]), len(VNE_GALLERY))");
      emit(3, `$ vne_tw = (vne_fw - ${winPad * 2} - 3 * 18 - 30) // 4`);
      emit(3, "$ vne_th = vne_tw * 9 // 16");
      emit(3, "vpgrid:");
      emit(4, 'cols 4 spacing 18 mousewheel True draggable True scrollbars "vertical" vscrollbar_unscrollable "hide" vscrollbar_xsize 8 vscrollbar_base_bar Solid("#ffffff14") vscrollbar_thumb Solid("#ffd27a99")');
      emit(4, "for img, name in VNE_GALLERY:");
      emit(5, "vbox:");
      emit(6, "spacing 4");
      emit(6, "if renpy.seen_image(img):");
      emit(7, 'button action Show("vne_gallery_view", img=img) padding (0, 0):');
      emit(8, 'add Transform(img, xysize=(vne_tw, vne_th), fit="cover")');
      emit(7, 'text "[name!q]" size 20 color "#ffffff" xalign 0.5');
      emit(6, "else:");
      emit(7, 'frame xysize (vne_tw, vne_th) background Solid("#ffffff10"):');
      emit(8, 'text "?" xalign 0.5 yalign 0.5 size 60 color "#8a8fa0"');
      emit(7, 'text "???" size 20 color "#8a8fa0" xalign 0.5');
      out.push("");
      out.push("screen vne_gallery_view(img):");
      emit(1, "modal True");
      emit(1, "zorder 200");
      emit(1, 'add Solid("#000000")');
      emit(1, `add Transform(img, xysize=(${W}, ${H}), fit="contain")`);
      emit(1, 'button action Hide("vne_gallery_view") xfill True yfill True background None');
      emit(1, 'key "game_menu" action Hide("vne_gallery_view")');
      out.push("");
    }
    const scroll = 'mousewheel True draggable True scrollbars "vertical" vscrollbar_unscrollable "hide" vscrollbar_xsize 8 vscrollbar_base_bar Solid("#ffffff14") vscrollbar_thumb Solid("#ffd27a99")';
    if (achs.length) {
      out.push("screen vne_achievements():");
      head("achievements", "Достижения", "(len([a for a in VNE_ACH if a[0] in persistent.vne_ach]), len(VNE_ACH))");
      emit(3, "viewport:");
      emit(4, scroll);
      emit(4, "vbox:");
      emit(5, "spacing 10 xfill True");
      emit(5, "for key, name, desc, img, hidden in VNE_ACH:");
      emit(6, "$ got = key in persistent.vne_ach");
      emit(6, "frame:");
      emit(7, "xfill True padding (16, 10)");
      emit(7, 'background Solid("#ffffff1c" if got else "#ffffff0a")');
      emit(7, "hbox:");
      emit(8, "spacing 18");
      emit(8, 'frame xysize (72, 72) padding (0, 0) background Solid("#00000040"):');
      emit(9, "if img and (got or not hidden):");
      emit(10, 'add Transform(img, xysize=(72, 72), fit="contain", matrixcolor=(IdentityMatrix() if got else SaturationMatrix(0) * BrightnessMatrix(-0.35)))');
      emit(9, "else:");
      emit(10, 'text ("{font=DejaVuSans.ttf}★{/font}" if got else "?") xalign 0.5 yalign 0.5 size 40 color ("#ffd27a" if got else "#8a8fa0")');
      emit(8, "vbox:");
      emit(9, "yalign 0.5");
      emit(9, "if got or not hidden:");
      emit(10, 'text "[name!q]" size 28 color ("#ffffff" if got else "#a0a4b4")');
      emit(10, "if desc:");
      emit(11, 'text "[desc!q]" size 20 color ("#dddddd" if got else "#8a8fa0")');
      emit(9, "else:");
      emit(10, 'text "???" size 28 color "#8a8fa0"');
      emit(10, 'text "Скрытое достижение" size 20 color "#8a8fa0"');
      out.push("");
      out.push("transform vne_ach_tr:");
      emit(1, "on show:");
      emit(2, "alpha 0.0 yoffset -40");
      emit(2, "easein 0.35 alpha 1.0 yoffset 0");
      emit(1, "on hide:");
      emit(2, "easeout 0.4 alpha 0.0");
      out.push("");
      out.push("screen vne_ach_pop(name, img=None):");
      emit(1, "zorder 300");
      emit(1, "frame at vne_ach_tr:");
      emit(2, "xalign 0.5 ypos 30 padding (22, 14)");
      emit(2, `background ${winBg("achievements")}`);
      emit(2, "hbox:");
      emit(3, "spacing 16");
      emit(3, "if img:");
      emit(4, 'add Transform(img, xysize=(64, 64), fit="contain") yalign 0.5');
      emit(3, "else:");
      emit(4, 'text "{font=DejaVuSans.ttf}★{/font}" size 48 color "#ffd27a" yalign 0.5');
      emit(3, "vbox:");
      emit(4, 'text "Достижение получено" size 18 color "#9aa0b4"');
      emit(4, 'text "[name!q]" size 28 color "#ffd27a"');
      emit(1, 'timer 3.5 action Hide("vne_ach_pop")');
      out.push("");
      if (achs.some(a => a.auto && (a.conds || []).length)) {
        out.push("screen vne_ach_watch():");
        emit(1, "timer 0.5 repeat True action Function(vne_ach_check)");
        out.push("");
      }
    }
    if (replays.length) {
      out.push("screen vne_replay():");
      head("replay", "Повтор сцен", "(len([r for r in VNE_REPLAY if renpy.seen_label(r[0])]), len(VNE_REPLAY))");
      emit(3, `$ vne_tw = (vne_fw - ${winPad * 2} - 3 * 18 - 30) // 4`);
      emit(3, "$ vne_th = vne_tw * 9 // 16");
      emit(3, "vpgrid:");
      emit(4, "cols 4 spacing 18 " + scroll);
      emit(4, "for lbl, name, img in VNE_REPLAY:");
      emit(5, "vbox:");
      emit(6, "spacing 4");
      emit(6, "if renpy.seen_label(lbl):");
      emit(7, "button action Replay(lbl) padding (0, 0):");
      emit(8, "if img:");
      emit(9, 'add Transform(img, xysize=(vne_tw, vne_th), fit="cover")');
      emit(8, "else:");
      emit(9, 'frame xysize (vne_tw, vne_th) background Solid("#ffffff20"):');
      emit(10, 'text "{font=DejaVuSans.ttf}▶{/font}" xalign 0.5 yalign 0.5 size 50 color "#ffffff"');
      emit(7, 'text "[name!q]" size 20 color "#ffffff" xalign 0.5');
      emit(6, "else:");
      emit(7, 'frame xysize (vne_tw, vne_th) background Solid("#ffffff10"):');
      emit(8, 'text "?" xalign 0.5 yalign 0.5 size 60 color "#8a8fa0"');
      emit(7, 'text "???" size 20 color "#8a8fa0" xalign 0.5');
      out.push("");
    }
    if (flowOn) {
      const FC = Object.assign({ seen: "#2b3350", text: "#ffffff", lock: "#3a3d48", lockText: "#8a8fa0", line: "#ffd27a", lineOff: "#8a8f9a", now: "#ffd27a" }, FLOW.look || {});
      const fcc = k => /^#[0-9a-f]{6}$/i.test(FC[k] || "") ? FC[k] : { seen: "#2b3350", text: "#ffffff", lock: "#3a3d48", lockText: "#8a8fa0", line: "#ffd27a", lineOff: "#8a8f9a", now: "#ffd27a" }[k];
      out.push("screen vne_flow():");
      head("flow", String(FLOW.title || "").trim() || "Схема прохождения", "(len([n for n in VNE_FC_NODES if n[0] in persistent.vne_fc_seen]), len(VNE_FC_NODES))");
      emit(3, "$ vne_st, vne_es = vne_fc_view()");
      emit(3, "$ vne_cur = None if main_menu else vne_fc_prev");
      if (FLOW.replay !== false) emit(3, 'text ("Нажмите на пройденную сцену, чтобы пересмотреть её. Схему можно двигать мышью." if main_menu else "Схему можно двигать мышью. Пройденные сцены пересматриваются из главного меню.") size 18 color "#9aa0b4"');
      else emit(3, 'text "Схему можно двигать мышью." size 18 color "#9aa0b4"');
      emit(3, "viewport:");
      emit(4, 'mousewheel True draggable True scrollbars "both" vscrollbar_unscrollable "hide" scrollbar_unscrollable "hide" vscrollbar_xsize 8 scrollbar_ysize 8 vscrollbar_base_bar Solid("#ffffff14") vscrollbar_thumb Solid("#ffd27a99") scrollbar_base_bar Solid("#ffffff14") scrollbar_thumb Solid("#ffd27a99")');
      emit(4, "fixed:");
      emit(5, "xysize (VNE_FC_W, VNE_FC_H)");
      emit(5, `add VneFlowLines(vne_es, "${fcc("line")}", "${fcc("lineOff")}")`);
      emit(5, "for lbl, name, x, y, endc, rep in VNE_FC_NODES:");
      emit(6, "if lbl in vne_st:");
      emit(7, '$ ok = vne_st[lbl] == "seen"');
      emit(7, "button:");
      emit(8, "pos (x, y) xysize (VNE_FC_NW, VNE_FC_NH) padding (12, 6)");
      emit(8, `background Solid(((endc or "${fcc("seen")}") + "d0") if ok else "${fcc("lock")}")`);
      emit(8, `hover_background Solid(((endc or "${fcc("seen")}") if ok else "${fcc("lock")}"))`);
      emit(8, FLOW.replay !== false ? 'action (Replay(lbl) if (main_menu and ok and rep) else NullAction())' : "action NullAction()");
      emit(8, "if lbl == vne_cur:");
      emit(9, `add Solid("${fcc("now")}") xysize (6, VNE_FC_NH) xpos -12 ypos -6`);
      emit(8, 'text (name if ok else "???"):');
      emit(9, `xalign 0.5 yalign 0.5 text_align 0.5 size int(22 * VNE_FC_K) color ("${fcc("text")}" if ok else "${fcc("lockText")}") layout "subtitle"`);
      out.push("");
    }
    if (tracks.length) {
      out.push("screen vne_music():");
      head("music", "Музыка", "(len([t for t in VNE_MUSIC if vne_mr.is_unlocked(t[0])]), len(VNE_MUSIC))");
      emit(3, 'on "hide" action If(config.main_menu_music, Play("music", config.main_menu_music, fadein=1.0), Stop("music", fadeout=1.0))');
      emit(3, 'on "replaced" action If(config.main_menu_music, Play("music", config.main_menu_music, fadein=1.0), Stop("music", fadeout=1.0))');
      emit(3, "hbox:");
      emit(4, "spacing 30");
      const cb = (t, a) => emit(4, `textbutton ${str(t)} action ${a} text_size 26 text_idle_color "#c8ccd8" text_hover_color "#ffffff" text_selected_color "#ffd27a"`);
      cb("{font=DejaVuSans.ttf}◀{/font} Назад", "vne_mr.Previous()"); cb("{font=DejaVuSans.ttf}■{/font} Стоп", "vne_mr.Stop()"); cb("Вперёд {font=DejaVuSans.ttf}▶{/font}", "vne_mr.Next()");
      cb("Перемешать", "vne_mr.ToggleShuffle()"); cb("По кругу", "vne_mr.ToggleLoop()");
      emit(3, "viewport:");
      emit(4, scroll);
      emit(4, "vbox:");
      emit(5, "spacing 6 xfill True");
      emit(5, "for f, t in VNE_MUSIC:");
      emit(6, "if vne_mr.is_unlocked(f):");
      emit(7, 'textbutton "{font=DejaVuSans.ttf}♪{/font}  [t!q]" action vne_mr.Play(f) xfill True background Solid("#ffffff0a") hover_background Solid("#ffffff1c") selected_background Solid("#ffd27a30") padding (18, 10) text_size 26 text_idle_color "#dddddd" text_hover_color "#ffffff" text_selected_color "#ffd27a"');
      emit(6, "else:");
      emit(7, 'frame xfill True padding (18, 10) background Solid("#ffffff06"):');
      emit(8, 'text "???" size 26 color "#8a8fa0"');
      out.push("");
    }
    themeLines(galFrom);
  }

  // --- экраны: энциклопедия, профили, главы ---
  if (cxOn || pfOn || chapters.length) {
    const scrFrom = out.length;
    const sc2 = 'mousewheel True draggable True scrollbars "vertical" vscrollbar_unscrollable "hide" vscrollbar_xsize 8 vscrollbar_base_bar Solid("#ffffff14") vscrollbar_thumb Solid("#ffd27a99")';
    const head2 = (kind, title, counter) => {
      emit(1, "tag menu");
      emit(1, menu.enabled && menu.bg ? `add Transform(${str(menu.bg)}, xysize=(${W}, ${H}))` : "add gui.main_menu_background");
      emit(1, `add ${winDim()}`);
      emit(1, 'key "game_menu" action Return()');
      emit(1, `$ vne_open = ${counter}`);
      emit(1, `$ vne_fw, vne_fh = int(${W} * ${winW}), int(${H} * ${winH})`);
      emit(1, "frame:");
      emit(2, `align (0.5, 0.5) xysize (vne_fw, vne_fh) padding (${winPad}, ${Math.round(winPad * 0.8)})`);
      emit(2, `background ${winBg(kind)}`);
      emit(2, "vbox:");
      emit(3, "spacing 16");
      emit(3, "hbox:");
      emit(4, "xfill True");
      emit(4, `text ${str(winTitle(kind, title))} size 36 color "#ffd27a"`);
      emit(4, 'text "Открыто: [vne_open[0]] из [vne_open[1]]" size 22 color "#9aa0b4" xalign 0.5 yalign 0.5');
      emit(4, 'textbutton "Закрыть" action Return() xalign 1.0 yalign 0.5 text_size 24 text_idle_color "#c8ccd8" text_hover_color "#ffffff"');
    };
    if (cxOn) {
      out.push("screen vne_codex(sel=None):");
      emit(1, "default cur = sel");
      head2("codex", CX.title || "Энциклопедия", "(len([e for e in VNE_CX if vne_cx_has(e[0])]), len(VNE_CX))");
      emit(3, "hbox:");
      emit(4, "spacing 30");
      emit(4, "viewport:");
      emit(5, "xsize int(vne_fw * 0.3)");
      emit(5, sc2);
      emit(5, "vbox:");
      emit(6, "spacing 6");
      emit(6, "for cat in VNE_CX_CATS:");
      emit(7, "if cat:");
      emit(8, 'text cat size 22 color "#9aa0b4" yoffset 6');
      emit(7, "for e in VNE_CX:");
      emit(8, "if e[2] == cat:");
      emit(9, "if vne_cx_has(e[0]):");
      emit(10, 'textbutton e[1] action SetScreenVariable("cur", e[0]) text_size 26 text_idle_color ("#ffd27a" if cur == e[0] else "#c8ccd8") text_hover_color "#ffffff"');
      emit(9, "else:");
      emit(10, 'text "???" size 26 color "#8a8fa0"');
      emit(4, "viewport:");
      emit(5, sc2);
      emit(5, "vbox:");
      emit(6, "spacing 16");
      emit(6, "if cur and vne_cx_has(cur):");
      emit(7, "$ ce = VNE_CX_D[cur]");
      emit(7, 'text ce[1] size 34 color "#ffd27a"');
      emit(7, "if ce[4]:");
      emit(8, 'add Transform(ce[4], xysize=(int(vne_fw * 0.55), int(vne_fh * 0.35)), fit="contain", xalign=0.0)');
      emit(7, 'text ce[3] size 24 color "#ffffff"');
      emit(6, "else:");
      emit(7, 'text "Выберите открытую запись слева." size 24 color "#9aa0b4"');
      out.push("");
    }
    if (pfOn) {
      out.push("screen vne_profiles(sel=None):");
      emit(1, "default cur = sel");
      head2("profiles", PFL.title || "Персонажи", "(len([p for p in VNE_PF if vne_pf_has(p[0])]), len(VNE_PF))");
      emit(3, "hbox:");
      emit(4, "spacing 30");
      emit(4, "viewport:");
      emit(5, "xsize int(vne_fw * 0.24)");
      emit(5, sc2);
      emit(5, "vbox:");
      emit(6, "spacing 8");
      emit(6, "for p in VNE_PF:");
      emit(7, "if vne_pf_has(p[0]):");
      emit(8, 'textbutton p[1] action SetScreenVariable("cur", p[0]) text_size 28 text_idle_color (p[2] if cur == p[0] else "#c8ccd8") text_hover_color "#ffffff"');
      emit(7, "else:");
      emit(8, 'text "???" size 28 color "#8a8fa0"');
      emit(4, "if cur and vne_pf_has(cur):");
      emit(5, "$ pp = VNE_PF_D[cur]");
      emit(5, "hbox:");
      emit(6, "spacing 30");
      emit(6, "if pp[4]:");
      emit(7, 'add Transform(pp[4], xysize=(int(vne_fw * 0.2), int(vne_fh * 0.78)), fit="contain", yalign=0.0)');
      emit(6, "viewport:");
      emit(7, sc2);
      emit(7, "vbox:");
      emit(8, "spacing 14");
      emit(8, "text pp[1] size 42 color pp[2]");
      emit(8, "if pp[3]:");
      emit(9, 'text pp[3] size 24 color "#ffffff"');
      emit(8, "if pp[5]:");
      emit(9, 'text "Что известно" size 26 color "#ffd27a" yoffset 8');
      emit(9, "for f in pp[5]:");
      emit(10, "if vne_pf_known(f):");
      emit(11, 'text ("• " + f[1]) size 24 color "#ffffff"');
      emit(10, "else:");
      emit(11, 'text "• ???" size 24 color "#8a8fa0"');
      emit(4, "else:");
      emit(5, 'text "Выберите персонажа слева." size 24 color "#9aa0b4"');
      out.push("");
    }
    if (chapters.length) {
      out.push("screen vne_chapters():");
      head2("chapters", CHS.title || "Главы", "(len([c for c in VNE_CH if c[0] in persistent.vne_ch]), len(VNE_CH))");
      emit(3, "viewport:");
      emit(4, sc2);
      emit(4, "vbox:");
      emit(5, "spacing 10 xfill True");
      emit(5, "for k, n, t, lbl in VNE_CH:");
      emit(6, "frame:");
      emit(7, "xfill True padding (20, 12)");
      emit(7, 'background Solid("#ffffff1c" if k in persistent.vne_ch else "#ffffff0a")');
      emit(7, "if k in persistent.vne_ch:");
      emit(8, "hbox:");
      emit(9, "spacing 20");
      emit(9, "if n:");
      emit(10, 'text n size 24 color "#ffd27a" yalign 0.5');
      emit(9, 'textbutton (t or n) action Start(lbl) text_size 28 text_idle_color "#c8ccd8" text_hover_color "#ffffff" yalign 0.5');
      emit(7, "else:");
      emit(8, 'text "???" size 28 color "#8a8fa0"');
      out.push("");
    }
    themeLines(scrFrom);
  }

  // --- start ---
  const start = scenes.find(s => s.id === project.startScene) || scenes[0];
  out.push("label start:");
  if (start) emit(1, `jump ${labelOf[start.id]}`);
  else { emit(1, "return"); warnings.push("В проекте нет ни одной сцены."); }
  out.push("");

  // --- сцены ---
  for (const s of scenes) {
    mark({ scene: s.id, line: -1 });
    const where = `Сцена «${s.title || labelOf[s.id]}»`;
    out.push(`label ${labelOf[s.id]}:`);
    sceneLine[s.id] = out.length + 1;
    if (replayOn) emit(1, `if _in_replay and _in_replay != ${py(labelOf[s.id])}:`), emit(2, "$ renpy.end_replay()");
    if (flowOn && !s.flowHide) emit(1, `$ vne_fc(${py(labelOf[s.id])})`);
    // событие карты «команды здесь»: реплики идут на фоне этой карты, а не прошлой сцены
    if (s.mapEvent) {
      const mm = maps.find(x => x.id === s.mapEvent);
      if (camUsed) emit(1, "$ vne_cam_off()");
      if (fltBg) emit(1, "$ vne_bg_tag = None");
      if (mm && mm.bg && !((s.lines || [])[0]?.type === "bg")) emit(1, `scene expression Transform(${str(mm.bg)}, xysize=(${W}, ${H}))`);
    }
    if (s.ending && s.ending.on) {
      const key = py(labelOf[s.id]);
      emit(1, `if ${key} not in persistent.vne_endings:`);
      emit(2, `$ persistent.vne_endings.add(${key})`);
      if (s.ending.notify !== false) emit(2, `$ renpy.notify(${py("Открыта концовка: " + (s.ending.name || s.title || labelOf[s.id]))})`);
    }
    let terminated = false, count = 0, deadFrom = -1;

    for (const [lnIdx, ln] of (s.lines || []).entries()) {
      mark({ scene: s.id, line: lnIdx });
      const before = out.length;
      if (terminated && deadFrom < 0) deadFrom = lnIdx;
      terminated = false;
      switch (ln.type) {
        case "say": {
          if (!String(ln.text || "").trim()) { warnings.push(`${where}: пустая реплика пропущена.`); break; }
          const who = ln.char ? charVar[ln.char] : null;
          if (ln.char && !who) warnings.push(`${where}: персонаж удалён.`);
          let expr = (ln.expr || "").trim();
          // эмоция работает только у персонажа со спрайтами (тег картинок), иначе Ren'Py падает
          const chObj = ln.char && chars.find(c => c.id === ln.char);
          if (expr && chObj && !String(chObj.image || "").trim()) {
            warnings.push(`${where}: у персонажа «${chObj.name || chObj.var}» нет спрайтов (тега картинок) — эмоция «${expr}» пропущена. Задайте спрайты во вкладке «Персонажи» или уберите эмоцию.`);
            expr = "";
          }
          if (ln.voice) emit(1, `voice ${str(ln.voice)}`);
          const [txt, cxKeys] = cxLinkify(ln.text);
          for (const k of cxKeys) emit(1, `$ vne_cx_open(${py(k)}, ${CX.seenNotify !== false ? "True" : "False"})`);
          if (who) emit(1, `${who}${expr ? " " + expr : ""} ${str(txt)}`);
          else emit(1, str(txt));
          break;
        }
        case "bg":
          if (!ln.image) { warnings.push(`${where}: фон без картинки.`); break; }
          {
            const c = bgColor(ln.image);
            if (camUsed) emit(1, "$ vne_cam_off()");
            if (fltBg) emit(1, `$ vne_bg_tag = ${c ? "None" : py(String(ln.image).trim().split(/\s+/)[0])}`);
            emit(1, c ? `scene expression Solid(${str(c)})` : `scene ${ln.image}${fltBg ? " at vne_bgf" : ""}`);
          }
          if (ln.transition) emit(1, `with ${ln.transition}`);
          break;
        case "show":
          if (!ln.image) { warnings.push(`${where}: «показать» без картинки.`); break; }
          emit(1, `show ${ln.image}${ln.at ? " at " + ln.at : ""}`);
          if (ln.transition) emit(1, `with ${ln.transition}`);
          break;
        case "hide":
          if (!ln.image) break;
          emit(1, `hide ${ln.image}`);
          if (ln.transition) emit(1, `with ${ln.transition}`);
          break;
        case "phone": {
          const c = contacts.find(x => x.id === ln.contact);
          if (!c) { warnings.push(`${where}: в команде «Телефон» не выбран контакт.`); break; }
          const msgs = (ln.msgs || []).filter(m => String(m.text || "").trim() || String(m.image || "").trim());
          const tup = m => `(${py(m.from === "me" ? "me" : "them")}, ${py(String(m.text || ""))}, ${String(m.image || "").trim() ? py(String(m.image).trim()) : "None"})`;
          const list = `[${msgs.map(tup).join(", ")}]`;
          if (ln.mode === "notify") {
            if (!msgs.length) { warnings.push(`${where}: в команде «Телефон» нет сообщений.`); break; }
            emit(1, `$ vne_ph_add(${py(c.id)}, ${list}, unread=True)`);
            const PHc = uiConf(project, "phone", PHONE_DEFAULTS);
            const PHs = String(PHc.sound || "").trim();
            if (PHs) emit(1, `play sound ${str(PHs)}`);
            const nm = String(c.name || "").trim() || chars.find(x => x.id === c.char)?.name || "Контакт";
            const ntf = String(PHc.notify ?? PHONE_DEFAULTS.notify).trim();
            if (ntf) emit(1, `$ renpy.notify(${py(ntf.split("{name}").join(nm))})`);
            break;
          }
          const reps = (ln.replies || []).filter(r => String(r.text || "").trim());
          emit(1, `call screen vne_phone_chat(${py(c.id)}, new=${list}, replies=[${reps.map(r => py(r.text)).join(", ")}])`);
          emit(1, `$ vne_ph_add(${py(c.id)}, ${list})`);
          if (reps.length) {
            let allJump = true;
            reps.forEach((r, i) => {
              emit(1, `${i ? "elif" : "if"} _return == ${i}:`);
              emit(2, `$ vne_ph_add(${py(c.id)}, [("me", ${py(r.text)}, None)])`);
              if (r.code) emit(2, `$ ${r.code}`);
              const t = r.target ? target(r.target, where) : null;
              if (t) emit(2, `jump ${t}`); else { if (!r.code) emit(2, "pass"); allJump = false; }
            });
            terminated = allJump;
          }
          break;
        }
        case "codex": {
          const e = cxEntries.find(x => x.id === ln.entry);
          if (!cxOn) { warnings.push(`${where}: команда «Энциклопедия», но модуль «Энциклопедия» выключен (вкладка «Игра»).`); break; }
          if (!e) { warnings.push(`${where}: в команде «Энциклопедия» не выбрана запись.`); break; }
          emit(1, `$ vne_cx_open(${py(cxKey(e))}, ${ln.notify === false ? "False" : "True"})`);
          break;
        }
        case "profile": {
          const c = pfChars.find(x => x.id === ln.char);
          if (!c) { warnings.push(`${where}: в команде «Профиль» не выбран персонаж с включённым профилем.`); break; }
          const f = (c.profile.facts || []).find(x => x.id === ln.fact);
          emit(1, `$ vne_pf_open(${py(pfKey(c))}, ${f ? py(pfFactKey(f)) : "None"}, ${ln.notify === false ? "False" : "True"})`);
          break;
        }
        case "chapter": {
          const ch = chapters.find(x => x.key === ident(ln.id || "", "ch"));
          if (!ch) { warnings.push(`${where}: у главы нет ни номера, ни названия.`); break; }
          emit(1, `$ vne_chapter(${py(ch.key)})`);
          if (ln.card !== false) {
            emit(1, `show screen vne_ch_card(${py(ch.num)}, ${py(ch.title)})`);
            emit(1, "with Dissolve(0.6)");
            emit(1, `$ renpy.pause(${num(ln.dur, num(CHS.dur, 2.5))})`);
            emit(1, "hide screen vne_ch_card");
            emit(1, "with Dissolve(0.6)");
          }
          break;
        }
        case "weather": {
          const k = ln.kind || "rain";
          if (todOn && ln.tod === "off") emit(1, "$ vne_tod_on = False");
          if (todOn && ln.tod === "on") emit(1, "$ vne_tod_on = True");
          if (k === "keep") break;
          if (k === "none") emit(1, "hide screen vne_weather");
          else if (k === "image" && !String(ln.image || "").trim()) { warnings.push(`${where}: погода «своя картинка» без картинки.`); break; }
          else emit(1, `show screen vne_weather(${py(k)}, ${num(ln.power, 1)}${k === "image" ? ", " + str(String(ln.image).trim()) : ""})`);
          emit(1, "with Dissolve(1.0)");
          break;
        }
        case "cam": {
          const w = ln.wait ? ", wait=True" : "";
          if (ln.kind === "sway") { const p = Math.max(0, Math.min(3, num(ln.power, 1))); emit(1, `$ vne_sway = ${p}`); emit(1, "$ vne_layer_upd()"); emit(1, "with Dissolve(0.4)"); break; }
          const k = camOf(ln);
          if (ln.kind === "reset") emit(1, `$ vne_cam(1.0, 0.5, 0.5, ${k.dur}${w})`);
          else emit(1, `$ vne_cam(${k.z}, ${k.x.toFixed(4)}, ${k.y.toFixed(4)}, ${k.dur}${ln.ease === "lin" ? ", lin=True" : ""}${w})`);
          break;
        }
        case "filter": {
          const i = fltIdx(ln), d = ln.dur === "" || ln.dur == null ? 0.8 : Math.max(0, num(ln.dur, 0.8));
          emit(1, `$ vne_flt = ${i < 0 ? "None" : `(${i}, ${ln.scope === "bg" ? "'bg'" : "'all'"})`}`);
          emit(1, "$ vne_layer_upd()");
          if (d) emit(1, `with Dissolve(${d})`);
          break;
        }
        case "video": {
          const f = String(ln.file || "").trim();
          if (!f) { warnings.push(`${where}: в команде «Видео» не выбран файл.`); break; }
          if (VIDEO_BAD.test(f)) warnings.push(`${where}: видео «${f}» игра не покажет — Ren'Py не понимает mp4. Преобразуйте его в webm в команде «Видео».`);
          if (ln.kind === "bg") {
            if (camUsed) emit(1, "$ vne_cam_off()");
            const t = "vnebgv_" + (bgVids.indexOf(f) + 1);
            if (fltBg) emit(1, `$ vne_bg_tag = ${py(t)}`);
            emit(1, `$ renpy.music.set_volume(${ln.sound ? "1.0" : "0.0"}, channel="vne_bgv")`);
            emit(1, `scene ${t}${fltBg ? " at vne_bgf" : ""}`);
            emit(1, "with dissolve");
          } else emit(1, `$ vne_movie(${py(f)}, ${ln.skip === false ? "False" : "True"}, ${ln.keepMusic ? "False" : "True"})`);
          break;
        }
        case "outfit": {
          const c = chars.find(x => x.id === ln.char);
          if (!c || !ofTag(c)) { warnings.push(`${where}: в команде «Одежда» не выбран персонаж.`); break; }
          const o = (c.outfits || []).find(x => x.id === ln.outfit);
          if (ln.outfit && !o) { warnings.push(`${where}: в команде «Одежда» выбран удалённый наряд.`); break; }
          emit(1, `$ vne_set_outfit(${py(ofTag(c))}, ${o ? py(String(o.code)) : "None"})`);
          if (ln.trans !== "none") emit(1, `with ${ln.trans === "fade" ? "fade" : "dissolve"}`);
          break;
        }
        case "ach": {
          const a = achs.find(x => x.id === ln.ach);
          if (!a) { warnings.push(`${where}: в команде «Достижение» не выбрано достижение.`); break; }
          emit(1, `$ vne_ach(${py(achKey(a))})`);
          break;
        }
        case "music":
          if (ln.action === "stop") emit(1, `stop music fadeout ${num(ln.fade, 1.0)}`);
          else if (ln.file) emit(1, `play music ${str(ln.file)}${ln.fade ? " fadein " + num(ln.fade) : ""}`);
          break;
        case "sound":
          if (ln.file) emit(1, `play sound ${str(ln.file)}`);
          break;
        case "fx": {
          const k = ln.kind || "shake";
          const col = /^#[0-9a-f]{6}$/i.test(ln.color || "") ? ln.color : null;
          if (k === "shake") emit(1, `with ${ln.dir === "h" ? "hpunch" : "vpunch"}`);
          else if (k === "flash") emit(1, `with Fade(0.05, 0.0, ${num(ln.dur, 0.6)}, color=${py(col || "#ffffff")})`);
          else if (k === "fade") { const d = num(ln.dur, 1.0) / 2; emit(1, `with Fade(${d}, ${num(ln.hold, 0.3)}, ${d}, color=${py(col || "#000000")})`); }
          else if (k === "dissolve") emit(1, `with Dissolve(${num(ln.dur, 0.5)})`);
          break;
        }
        case "input": {
          const v = ident(ln.var || "");
          if (!v) { warnings.push(`${where}: «Ввод имени» без переменной.`); break; }
          const d = py(ln.def ?? "");
          emit(1, `$ ${v} = renpy.input(${py(ln.prompt || "Как вас зовут?")}, default=${d}, length=${num(ln.max, 20)}).strip() or ${d}`);
          break;
        }
        case "ambient":
          if (ln.action === "stop") emit(1, `stop ambient fadeout ${num(ln.fade, 1.0)}`);
          else if (ln.file) emit(1, `play ambient ${str(ln.file)}${ln.fade ? " fadein " + num(ln.fade) : ""}`);
          break;
        case "pause":
          emit(1, ln.seconds ? `pause ${num(ln.seconds)}` : "pause");
          break;
        case "set":
          if (ln.code) emit(1, `$ ${ln.code}`);
          break;
        case "stat": {
          const v = statVar[ln.stat];
          if (!v) { warnings.push(`${where}: не выбран стат.`); break; }
          if (relStats.some(s => s.id === ln.stat)) emit(1, `$ vne_rel(${py(v)}, ${py(ln.op === "-" || ln.op === "=" ? ln.op : "+")}, ${num(ln.value)})`);
          else emit(1, `$ ${v} ${ln.op === "-" ? "-=" : ln.op === "=" ? "=" : "+="} ${num(ln.value)}`);
          break;
        }
        case "time":
          if (ln.mode === "nextday") emit(1, `$ vne_next_day(${num(ln.period)})`);
          else if (ln.mode === "until") emit(1, `$ vne_goto_period(${num(ln.period)})`);
          else emit(1, `$ vne_advance(${num(ln.n, 1)})`);
          break;
        case "item": {
          const it = items.find(x => x.id === ln.item);
          if (!it) { warnings.push(`${where}: в команде «Предмет» не выбран предмет.`); break; }
          const n = Math.max(1, num(ln.n, 1));
          emit(1, ln.op === "take" ? `$ vne_take(${py(itemKey(it))}, ${n})` : `$ vne_give(${py(itemKey(it))}, ${n})`);
          break;
        }
        case "shop": {
          const sh = shops.find(x => x.id === ln.shop);
          if (!sh) { warnings.push(`${where}: в команде «Магазин» не выбран магазин.`); break; }
          emit(1, `call screen ${shopScreen(sh)}`);
          break;
        }
        case "quest": {
          const q = quests.find(x => x.id === ln.quest);
          if (!q) { warnings.push(`${where}: в команде «Задание» не выбрано задание.`); break; }
          emit(1, `$ vne_quest(${py(questKey(q))}, ${py(["active", "done", "failed"].includes(ln.state) ? ln.state : "active")})`);
          break;
        }
        case "note": {
          const x = notes.find(y => y.id === ln.note);
          if (!x) { warnings.push(`${where}: в команде «Блокнот» не выбрана запись.`); break; }
          emit(1, `$ vne_note(${py(noteKey(x))}${ln.op === "remove" ? ", False" : ""})`);
          break;
        }
        case "hud": {
          const vis = !(ln.visible === false || ln.visible === "false");
          const tp = ln.panel && panels.find(x => x.id === ln.panel);
          if (tp) emit(1, `$ vne_hidden_panels.${vis ? "discard" : "add"}(${py(tp.id)})`);
          else emit(1, `$ vne_hud_visible = ${vis ? "True" : "False"}`);
          break;
        }
        case "map": {
          const t = target(ln.map, where);
          if (t) { emit(1, `jump ${t}`); terminated = true; }
          break;
        }
        case "choice": {
          const opts = ln.options || [];
          const secs = Math.max(0, num(ln.timer));
          // выбор на время: свой экран вокруг обычного choice + скрытый вариант «не успел»
          emit(1, secs > 0 && opts.length ? `menu (screen="vne_tchoice", t=${secs}):` : "menu:");
          if (ln.prompt) emit(2, str(ln.prompt));
          if (!opts.length) { warnings.push(`${where}: выбор без вариантов.`); emit(2, `"…":`); emit(3, "pass"); }
          let allJump = opts.length > 0;
          const body = o => {
            if (o.code) emit(3, `$ ${o.code}`);
            const t = o.target ? target(o.target, where) : null;
            if (o.roll) {
              const f = o.failTo ? target(o.failTo, where) : null;
              for (const x of rollCall(o.roll)) emit(3, x);
              if (t) { emit(3, "if vne_won:"); emit(4, `jump ${t}`); }
              if (o.roll.once || f) {
                emit(3, "if not vne_won:");
                if (o.roll.once) emit(4, `$ vne_rl_failed.add(${py(o.roll.id || o.text)})`);
                if (f) emit(4, `jump ${f}`);
              }
              if (!t || !f) allJump = false;
              return;
            }
            if (t) emit(3, `jump ${t}`);
            else { if (!o.code) emit(3, "pass"); allJump = false; }
          };
          for (const o of opts) {
            const cs = [String(o.cond || "").trim() ? fixCond(o.cond) : "", o.roll?.once ? `${py(o.roll.id || o.text)} not in vne_rl_failed` : ""].filter(Boolean);
            const hint = o.roll && o.roll.show !== false ? ` {size=*0.8}([vne_rl_lbl(${rolls.indexOf(o.roll)})]){/size}` : "";
            emit(2, `${str((o.text || "…") + hint)}${cs.length ? " if " + (cs.length > 1 ? `(${cs[0]}) and ${cs[1]}` : cs[0]) : ""}:`);
            body(o);
          }
          if (secs > 0 && opts.length) {
            emit(2, '"__vne_to":');
            const ti = ln.timeout === "" || ln.timeout == null ? -1 : Math.floor(num(ln.timeout, -1));
            if (opts[ti]) body(opts[ti]);
            else body({ target: ln.timeoutTo, code: "" });
          }
          terminated = allJump;
          break;
        }
        case "roll": {
          for (const x of rollCall(ln)) emit(1, x);
          const T = id => id ? target(id, where) : null, w = T(ln.win), l = T(ln.lose), cw = T(ln.critWin), cl = T(ln.critLose);
          const okS = String(ln.okSay || "").trim(), noS = String(ln.noSay || "").trim();
          if (cw) { emit(1, "if vne_rl_res == 2:"); emit(2, `jump ${cw}`); }
          if (cl) { emit(1, "if vne_rl_res == -1:"); emit(2, `jump ${cl}`); }
          if (w || okS) { emit(1, "if vne_won:"); if (okS) emit(2, str(okS)); if (w) emit(2, `jump ${w}`); }
          if (l || noS) { emit(1, w || okS ? "else:" : "if not vne_won:"); if (noS) emit(2, str(noS)); if (l) emit(2, `jump ${l}`); }
          if (w && l) terminated = true;
          break;
        }
        case "gift": {
          const ch = chars.find(x => x.id === ln.char);
          if (!ch) { warnings.push(`${where}: в команде «Подарок» не выбран персонаж.`); break; }
          if (!items.length) { warnings.push(`${where}: в игре нет предметов — дарить нечего.`); break; }
          const G = ch.gifts || {}, key = py(charVar[ch.id]), n = Math.max(0, Math.floor(num(G.day)));
          const sayG = (ind, deg, text) => { const e = String((G.emo || {})[deg] || "").trim(); emit(ind, `${charVar[ch.id]}${e && String(ch.image || "").trim() ? " " + e : ""} ${str(text)}`); };
          emit(1, "$ vne_gi, vne_gd = None, \"none\"");
          emit(1, `if vne_gift_left(${key}, ${n}) > 0:`);
          emit(2, "$ vne_mg_begin()");
          emit(2, `call screen vne_mg_gift(who=${key}, title=${py(ln.title || `Подарок: ${ch.name || ch.var}`)})`);
          emit(2, "$ vne_mg_end()");
          emit(2, "$ vne_gi = _return or None");
          emit(2, `$ vne_gd = vne_gift_give(${key}, vne_gi) if vne_gi else "none"`);
          emit(1, "else:"); sayG(2, "full", String(G.fullSay || "").trim() || "Хватит на сегодня подарков, правда!");
          emit(1, '$ vne_won = vne_gd not in ("none", "no")');
          const gv = G.stat && statVar[G.stat];
          if (G.stat && !gv) warnings.push(`Подарки «${ch.name}»: выбранный стат удалён.`);
          GIFT_DEGS.forEach(([deg, , val, say], i) => {
            emit(1, `${i ? "elif" : "if"} vne_gd == ${py(deg)}:`);
            const v = String((G.vals || {})[deg] ?? "").trim() === "" ? val : num(G.vals[deg]);
            if (gv && v) emit(2, relStats.some(s => s.id === G.stat) ? `$ vne_rel(${py(gv)}, "+", ${v})` : `$ ${gv} += ${v}`);
            const own = items.filter(it => { const q = (G.items || {})[it.id] || {}; return (q.deg || "ok") === deg && String(q.say || "").trim(); });
            own.forEach((it, k) => { emit(2, `${k ? "elif" : "if"} vne_gi == ${py(itemKey(it))}:`); sayG(3, deg, G.items[it.id].say); });
            if (own.length) emit(2, "else:");
            sayG(own.length ? 3 : 2, deg, String((G.say || {})[deg] || "").trim() || say);
            const t = (ln.to || {})[deg] ? target(ln.to[deg], where) : null;
            if (t) emit(2, `jump ${t}`);
          });
          const tn = (ln.to || {}).none ? target(ln.to.none, where) : null;
          if (tn) { emit(1, "else:"); emit(2, `jump ${tn}`); }
          terminated = GIFT_DEGS.every(d => (ln.to || {})[d[0]] && labelOf[ln.to[d[0]]]) && !!tn;
          break;
        }
        case "if": {
          const { code, problems } = ifCond(ln, project);
          for (const p of problems) warnings.push(`${where}: условие — ${p}.`);
          if (!code) { warnings.push(`${where}: в условии нет ни одного пункта.`); break; }
          const tThen = ln.then ? target(ln.then, where) : null;
          const tElse = ln.else ? target(ln.else, where) : null;
          if (tThen) {
            emit(1, `if ${code}:`); emit(2, `jump ${tThen}`);
            if (tElse) { emit(1, "else:"); emit(2, `jump ${tElse}`); terminated = true; }
          } else if (tElse) { emit(1, `if not (${code}):`); emit(2, `jump ${tElse}`); }
          else warnings.push(`${where}: у условия не выбрано ни одной сцены.`);
          break;
        }
        case "game": {
          const k = ["code", "find", "puzzle", "present", "board", "search", "pipes", "timing", "qte", "memory", "cipher", "lock", "radio", "mash", "touch", "rune", "cook", "stalk"].includes(ln.kind) ? ln.kind : "code";
          const common = `title=${py(ln.title || "")}, cancel=${ln.cancel === false ? "False" : "True"}`;
          let call = null;
          const pre = [], need = [], gotos = [], mgStart = out.length; // условия входа и переходы прямо из игры
          // мини-игра не настроена: предупреждение в редакторе и подсказка в самой игре, чтобы не проходила молча
          const skipGame = why => {
            warnings.push(`${where}: ${why} — игра пропущена.`);
            emit(1, `$ renpy.notify(${py("Мини-игра пропущена: " + why)})`);
          };
          const bgArg = `bg=${ln.bg ? py(ln.bg) : "None"}`;
          const N = (v, d, lo, hi) => Math.max(lo, Math.min(hi, num(v === "" || v == null ? d : v, d)));
          const lightArg = ln.light ? `, light=(${(N(ln.lightR, 18, 5, 60) / 100).toFixed(3)}, ${(N(ln.dark, 96, 30, 100) / 100).toFixed(2)})` : "";
          if (k === "rune") {
            const pts = runePts(ln);
            if (pts.length < 2) { skipGame(`в «Рисовании знака» не нарисован свой знак`); break; }
            call = `call screen vne_mg_rune(pts=[${pts.map(p => `(${p.map(v => (Math.max(0, Math.min(100, num(v))) / 100).toFixed(3)).join(", ")})`).join(", ")}], tol=${(N(ln.tol, 5, 1, 20) / 100).toFixed(3)}, need=${Math.floor(N(ln.score, 70, 1, 100))}, tries=${Math.floor(N(ln.tries, 3, 0, 99))}, limit=${Math.floor(N(ln.limit, 0, 0, 3600))}, memory=${ln.byHeart ? N(ln.memory, 3, 0.5, 60) : 0}, snd=${ln.sound === false ? "False" : "True"}, ${common}, ${bgArg})`;
          } else if (k === "cook") {
            const ings = cookIngs(ln, items), steps = (ln.steps || []).map(s => ({ s, a: COOK_ACTS.find(x => x[0] === s.act) || COOK_ACTS[0] }));
            const bad = steps.findIndex(({ s, a }) => a[2] && !ings.some(q => q.id === s.ing));
            if (!steps.length) { skipGame(`в «Рецепте» нет ни одного шага`); break; }
            if (bad >= 0) { skipGame(`в «Рецепте» у шага ${bad + 1} не выбран продукт`); break; }
            const esc = t => py(String(t || "").replace(/\[/g, "[[").replace(/\{/g, "{{"));
            const uses = q => steps.filter(({ s, a }) => a[2] && s.ing === q.id).length;
            const acts = COOK_ACTS.map(a => a[0]).filter(a => ln.allTools || steps.some(x => x.a[0] === a));
            for (const q of ings) if (q.it && uses(q)) need.push(uses(q) > 1 ? `vne_has(${py(itemKey(q.it))}, ${uses(q)})` : `vne_has(${py(itemKey(q.it))})`);
            call = `call screen vne_mg_cook(steps=[${steps.map(({ s, a }) => `(${py(a[0])}, ${a[2] ? ings.findIndex(q => q.id === s.ing) : "None"}, ${N(s.n, a[4] || 1, 1, 60)}, ${s.dir === "cw" || s.dir === "ccw" ? py(s.dir) : "None"}, ${esc(cookText(s, ings))})`).join(", ")}], ings=[${ings.map(q => `(${esc(q.name)}, ${q.img ? py(q.img) : "None"}, ${q.it ? py(itemKey(q.it)) : "None"})`).join(", ")}], tools=[${acts.map(py).join(", ")}], theme=${py(["pot", "glass"].includes(ln.theme) ? ln.theme : "cauldron")}, color=${py(/^#[0-9a-f]{6}$/i.test(ln.color || "") ? ln.color : "#6fd19a")}, guide=${py(["book", "none"].includes(ln.guide) ? ln.guide : "list")}, note=${esc(ln.note)}, mistakes=${String(ln.mistakes ?? "").trim() === "" ? "None" : Math.max(0, Math.floor(num(ln.mistakes)))}, minq=${Math.floor(N(ln.score, 0, 0, 100))}, limit=${Math.floor(N(ln.limit, 0, 0, 3600))}, snd=${ln.sound === false ? "False" : "True"}, ${common}, ${bgArg})`;
          } else if (k === "timing") {
            call = `call screen vne_mg_timing(zone=${(N(ln.zone, 15, 3, 60) / 100).toFixed(3)}, speed=${N(ln.speed, 1.5, 0.3, 5)}, hits=${Math.floor(N(ln.hits, 1, 1, 20))}, tries=${Math.floor(N(ln.tries, 3, 0, 99))}, ${common}, ${bgArg})`;
          } else if (k === "qte") {
            const mode = ["arrows", "letters", "click"].includes(ln.mode) ? ln.mode : "arrows";
            call = `call screen vne_mg_qte(n=${Math.floor(N(ln.n, 5, 1, 30))}, t=${N(ln.time, 1.5, 0.3, 10)}, mistakes=${Math.floor(N(ln.mistakes, 0, 0, 30))}, mode=${py(mode)}, ${common}, ${bgArg})`;
          } else if (k === "memory") {
            const imgs = (ln.imgs || []).map(x => String(x || "").trim()).filter(Boolean).slice(0, 12);
            const faces = imgs.length >= 2 ? imgs.map(x => `(${py(x)}, "", "#ffffff")`) : Array.from({ length: Math.floor(N(ln.pairs, 6, 2, 12)) }, (_, i) => `(None, VNE_MEM_SYM[${i}][0], VNE_MEM_SYM[${i}][1])`);
            call = `call screen vne_mg_memory(faces=[${faces.join(", ")}], mistakes=${Math.floor(N(ln.mistakes, 0, 0, 99))}, limit=${Math.floor(N(ln.limit, 0, 0, 3600))}, back=${ln.back ? py(ln.back) : "None"}, ${common}, ${bgArg})`;
          } else if (k === "cipher") {
            const text = String(ln.text || "").replace(/[\[\]{}]/g, "").replace(/\s+/g, " ").trim().slice(0, 200);
            if (!/\p{L}/u.test(text)) { skipGame(`в «Шифре» нет текста`); break; }
            call = `call screen vne_mg_cipher(text=${py(text)}, hints=${Math.floor(N(ln.hints, 3, 0, 30))}, helps=${Math.floor(N(ln.helps, 2, 0, 30))}, wrong=${ln.showWrong ? "True" : "False"}, ${common}, ${bgArg})`;
          } else if (k === "lock") {
            const B = v => v ? "True" : "False";
            const pickIt = ln.type2 !== "term" && ln.pickItem && items.find(x => x.id === ln.pickItem);
            if (ln.type2 !== "term" && ln.pickItem && !pickIt) warnings.push(`${where}: предмет-отмычка удалён — отмычек столько, сколько задано числом.`);
            const tail = `item=${pickIt ? py(itemKey(pickIt)) : "None"}, limit=${Math.floor(N(ln.limit, 0, 0, 3600))}, snd=${B(ln.sound !== false)}, ${common}, ${bgArg}`;
            const picks = Math.floor(N(ln.picks, 3, 0, 99));
            if (pickIt) need.push(`vne_has(${py(itemKey(pickIt))})`);
            if (ln.type2 === "term") {
              const w = hackWords(ln);
              if (w.total < 2) { skipGame(`во «Взломе компьютера» нужно хотя бы два слова одной длины`); break; }
              // свои слова идут первыми, остальное добираем из готовых при каждой игре заново
              pre.push(`$ vne_words = vne_hack_words(${py(w.pw)}, [${w.mine.map(py).join(", ")}], [${w.dict.map(py).join(", ")}], ${w.count})`);
              call = `call screen vne_mg_term(words=vne_words, pw=${w.pw ? py(w.pw) : "vne_words[0]"}, tries=${Math.floor(N(ln.tries, 4, 0, 20))}, helps=${Math.floor(N(ln.helps, 0, 0, 10))}, limit=${Math.floor(N(ln.limit, 0, 0, 3600))}, snd=${B(ln.sound !== false)}, ${common}, ${bgArg})`;
            } else if (ln.type2 === "pins") {
              call = `call screen vne_mg_pins(n=${Math.floor(N(ln.pins, 4, 1, 8))}, window=${(N(ln.window, 350, 80, 2000) / 1000).toFixed(3)}, picks=${picks}, drop=${B(ln.drop)}, ${tail})`;
            } else {
              const im = v => String(v || "").trim() ? py(String(v).trim()) : "None";
              const own = ln.imgPlate || ln.imgCore || ln.imgPick ? `imgs=(${im(ln.imgPlate)}, ${im(ln.imgCore)}, ${im(ln.imgPick)}), ` : "";
              call = `call screen vne_mg_lock(tol=${N(ln.tol, 14, 2, 60)}, picks=${picks}, hard=${N(ln.hard, 0.8, 0.1, 10)}, ${own}${tail})`;
            }
          } else if (k === "radio") {
            const B = v => v ? "True" : "False", V = f => String(f || "").trim() ? py(String(f).trim()) : "None";
            const T = t => py(String(t || "").replace(/\s+/g, " ").trim().slice(0, 300));
            const tail = `limit=${Math.floor(N(ln.limit, 0, 0, 3600))}, snd=${B(ln.sound !== false)}, ${common}, ${bgArg}`;
            const text = String(ln.text || "").trim() ? ln.text : "Сигнал пойман";
            if (ln.type2 === "signal") {
              call = `call screen vne_mg_signal(text=${T(text)}, voice=${V(ln.voice)}, tol=${(N(ln.tolp, 6, 1, 30) / 100).toFixed(3)}, phase=${B(ln.phase)}, jitter=${(N(ln.jitter, 0, 0, 100) / 100).toFixed(2)}, hold=${N(ln.hold, 1, 0, 30)}, ${tail})`;
            } else {
              const fr = v => String(v ?? "").trim() === "" || isNaN(Number(v)) ? "None" : Math.max(88, Math.min(108, Number(v))).toFixed(1);
              const st = [`(${fr(ln.freq)}, ${T(text)}, ${V(ln.voice)})`, ...(ln.stations || []).filter(q => fr(q.freq) !== "None" && String(q.text || q.voice || "").trim()).map(q => `(${fr(q.freq)}, ${T(q.text || "♪ ♪ ♪")}, ${V(q.voice)})`)];
              call = `call screen vne_mg_radio(stations=[${st.join(", ")}], tol=${N(ln.tolf, 0.3, 0.1, 3)}, hold=${N(ln.hold, 1, 0, 30)}, ${tail})`;
            }
          } else if (k === "mash") {
            call = `call screen vne_mg_mash(n=${Math.floor(N(ln.n, 25, 1, 300))}, decay=${(N(ln.decay, 12, 0, 200) / 100).toFixed(3)}, start=${(N(ln.start, 0, 0, 90) / 100).toFixed(2)}, limit=${Math.floor(N(ln.limit, 10, 0, 3600))}, img=${ln.img ? py(ln.img) : "None"}, word=${py(String(ln.word || "").trim() || (() => { const x = String(((project.ui || {}).mg || {}).texts?.mash?.["Жми!"] || "").trim(); return x || "Жми!"; })())}, snd=${ln.sound === false ? "False" : "True"}, ${common}, ${bgArg})`;
          } else if (k === "stalk") {
            const B = v => v ? "True" : "False", im = v => String(v || "").trim() ? py(String(v).trim()) : "None";
            call = `call screen vne_mg_stalk(mode=${py(ln.type2 === "sneak" ? "sneak" : "follow")}, secs=${N(ln.secs, 12, 3, 120)}, every=${N(ln.every, 3, 0.5, 30)}, warn=${(N(ln.warn, 600, 100, 5000) / 1000).toFixed(2)}, look=${N(ln.look, 1.5, 0.3, 10)}, mistakes=${Math.floor(N(ln.mistakes, 2, 0, 50))}, feint=${B(ln.feint)}, lag=${B(ln.lag !== false)}, limit=${Math.floor(N(ln.limit, 0, 0, 3600))}, imgs=(${im(ln.imgFace)}, ${im(ln.imgBack)}), half=${B(ln.half)}, snd=${B(ln.sound !== false)}, ${common}, ${bgArg})`;
          } else if (k === "touch") {
            const objs = (ln.objs || []).filter(o => num(o.w) > 0 && num(o.h) > 0);
            if (!ln.bg || !objs.length) { skipGame(`в «Касаниях» нет картинки или мест`); break; }
            const f = v => (Math.max(0, Math.min(100, num(v))) / 100).toFixed(4);
            const esc = t => py(String(t || "").replace(/\[/g, "[[").replace(/\{/g, "{{"));
            const eff = (id, v) => id && statVar[id] && num(v) ? `[(${py(statVar[id])}, ${num(v)}, ${relStats.some(s => s.id === id) ? "True" : "False"})]` : "[]";
            const list = objs.map((o, i) => {
              let cond = "None";
              if (o.need && (o.need.conds || []).length) {
                const r = ifCond(o.need, project);
                for (const p of r.problems) warnings.push(`${where}: касание «${o.name || i + 1}» — ${p}.`);
                if (r.code) cond = py(r.code);
              }
              const t = o.goto ? target(o.goto, where) : null;
              if (t) gotos.push([i, t]);
              return `(${esc(o.name || "место " + (i + 1))}, ${f(o.x)}, ${f(o.y)}, ${f(o.w)}, ${f(o.h)}, ${zonePoly(o) || "None"}, ${esc(o.say)}, ${cond}, ${esc(o.deny)}, ${eff(o.stat, o.val)}, ${eff(o.dstat, o.dval)}, ${o.img ? py(o.img) : "None"}, ${o.snd ? py(o.snd) : "None"}, ${o.key ? "True" : "False"}, ${o.many ? "True" : "False"}, ${t ? i : "None"})`;
            });
            const who = ln.who && chars.find(c => c.id === ln.who);
            const mist = String(ln.mistakes ?? "").trim() === "" ? "None" : Math.max(0, Math.floor(num(ln.mistakes)));
            call = `call screen vne_mg_touch(bg=${ln.live ? "None" : py(ln.bg)}, zones=[${list.join(", ")}], show=${py(["hover", "dots", "none"].includes(ln.show) ? ln.show : "hover")}, mistakes=${mist}, who=${who ? `(${esc(who.name)}, ${py(/^#[0-9a-f]{6}$/i.test(who.color || "") ? who.color : "#ffd27a")})` : "None"}, ${common})`;
          } else if (k === "present") {
            const right = (ln.right || []).map(id => items.find(x => x.id === id)).filter(Boolean);
            if (!right.length) { skipGame(`в «Предъявить улику» не отмечена верная улика`); break; }
            call = `call screen vne_mg_present(right=[${right.map(it => py(itemKey(it))).join(", ")}], tries=${Math.max(0, Math.floor(num(ln.tries)))}, wrong=${py(ln.wrong || "")}, ${common})`;
          } else if (k === "board") {
            const cards = ln.cards || [];
            const idx = Object.fromEntries(cards.map((c, i) => [c.id, i]));
            const links = (ln.links || []).filter(p => p[0] in idx && p[1] in idx && p[0] !== p[1]).map(p => [Math.min(idx[p[0]], idx[p[1]]), Math.max(idx[p[0]], idx[p[1]])]);
            const uniq = [...new Set(links.map(p => p.join(",")))].map(s => s.split(","));
            if (cards.length < 2 || !uniq.length) { skipGame(`на доске улик нужно хотя бы 2 карточки и одна связь`); break; }
            const f = v => (Math.max(0, Math.min(100, num(v))) / 100).toFixed(4);
            const cl = cards.map((c, i) => `(${py(String(c.text || "карточка " + (i + 1)).replace(/\[/g, "[[").replace(/\{/g, "{{"))}, ${c.img ? py(c.img) : "None"}, ${f(c.x)}, ${f(c.y)})`);
            call = `call screen vne_mg_board(cards=[${cl.join(", ")}], links=[${uniq.map(p => `(${p[0]}, ${p[1]})`).join(", ")}], mistakes=${Math.max(0, Math.floor(num(ln.mistakes)))}, ${common}, bg=${ln.bg ? py(ln.bg) : "None"})`;
          } else if (k === "code") {
            const code = String(ln.code || "").trim();
            if (!/^\d{1,8}$/.test(code)) { skipGame(`у кодового замка код должен быть из цифр (до 8)`); break; }
            call = `call screen vne_mg_code(code=${py(code)}, hint=${py(ln.hint || "")}, tries=${Math.max(0, Math.floor(num(ln.tries)))}, ${common}, bg=${ln.bg ? py(ln.bg) : "None"})`;
          } else if (k === "pipes") {
            const pc = Math.max(3, Math.min(8, Math.floor(num(ln.pcols, 5)))), pr = Math.max(3, Math.min(7, Math.floor(num(ln.prows, 4))));
            call = `call screen vne_mg_pipes(cols=${pc}, rows=${pr}, theme=${py(ln.theme === "wires" ? "wires" : "pipes")}, limit=${Math.max(0, Math.floor(num(ln.limit)))}, ${common})`;
          } else if (k === "search") {
            const objs = (ln.objs || []).filter(o => num(o.w) > 0 && num(o.h) > 0);
            if (!ln.bg || !objs.length) { skipGame(`в «Обыске» нет картинки локации или мест`); break; }
            const f = v => (Math.max(0, Math.min(100, num(v))) / 100).toFixed(4);
            const esc = t => py(String(t).replace(/\[/g, "[[").replace(/\{/g, "{{"));
            const list = objs.map((o, i) => {
              const it = o.item && items.find(x => x.id === o.item);
              return `(${esc(o.name || "место " + (i + 1))}, ${f(o.x)}, ${f(o.y)}, ${f(o.w)}, ${f(o.h)}, ${o.img ? py(o.img) : "None"}, ${esc(o.say || "")}, ${it ? py(itemKey(it)) : "None"}${zonePoly(o) ? `, ${o.key ? "True" : "False"}, ${zonePoly(o)}` : o.key ? ", True" : ""})`;
            });
            call = `call screen vne_mg_search(bg=${py(ln.bg)}, objs=[${list.join(", ")}], ${common}, glow=${ln.glow === false ? "False" : "True"}${lightArg})`;
          } else if (k === "find") {
            const objs = (ln.objs || []).filter(o => num(o.w) > 0 && num(o.h) > 0);
            if (!ln.bg || !objs.length) { skipGame(`в «Поиске предметов» нет картинки или предметов`); break; }
            const f = v => (Math.max(0, Math.min(100, num(v))) / 100).toFixed(4);
            const list = objs.map((o, i) => `(${py(String(o.name || "предмет " + (i + 1)).replace(/\[/g, "[[").replace(/\{/g, "{{"))}, ${f(o.x)}, ${f(o.y)}, ${f(o.w)}, ${f(o.h)}, ${o.img ? py(o.img) : "None"}${zonePoly(o) ? ", " + zonePoly(o) : ""})`);
            call = `call screen vne_mg_find(bg=${py(ln.bg)}, objs=[${list.join(", ")}], limit=${Math.max(0, Math.floor(num(ln.limit)))}, ${common}, showlist=${ln.showList === false ? "False" : "True"}${lightArg})`;
          } else {
            if (!ln.image) { skipGame(`у пазла не выбрана картинка`); break; }
            const cl = v => Math.max(2, Math.min(8, Math.floor(num(v, 3))));
            const mode = ["swap", "slide", "torn"].includes(ln.mode) ? ln.mode : "swap";
            if (mode === "torn") {
              const t = ln.torn;
              if (!t || t.src !== ln.image || t.cols !== cl(ln.cols) || t.rows !== cl(ln.rows) || !(t.boxes || []).length) {
                skipGame(`порванный пазл ещё не порван — откройте его в редакторе, куски сделаются сами`); break;
              }
              const pieces = t.boxes.map((b, i) => `(${py(`images/vne_puzzle/${t.key}_${i}.png`)}, ${b.map(v => num(v).toFixed(4)).join(", ")})`);
              call = `call screen vne_mg_torn(pieces=[${pieces.join(", ")}], aspect=${num(ln.aspect, 1.5) > 0 ? num(ln.aspect, 1.5) : 1.5}, limit=${Math.max(0, Math.floor(num(ln.limit)))}, ${common})`;
            } else call = `call screen vne_mg_puzzle(img=${py(ln.image)}, cols=${cl(ln.cols)}, rows=${cl(ln.rows)}, mode=${py(mode)}, aspect=${num(ln.aspect, 1.5) > 0 ? num(ln.aspect, 1.5) : 1.5}, limit=${Math.max(0, Math.floor(num(ln.limit)))}, ${common})`;
          }
          // «условие взлома»: не выполнено — игра не начинается
          let gate = null, tDeny = null;
          if (gameGated(k)) {
            if (ln.need && (ln.need.conds || []).length) {
              const r = ifCond(ln.need, project);
              for (const p of r.problems) warnings.push(`${where}: в условии мини-игры ${p}.`);
              if (r.code) need.unshift(need.length || /\bor\b/.test(r.code) ? `(${r.code})` : r.code);
            }
            if (need.length) {
              tDeny = ln.needTo ? target(ln.needTo, where) : null;
              gate = [`if not (${need.join(" and ")}):`, "    $ vne_won = False"];
              if (String(ln.needText || "").trim()) gate.push(`    ${str(String(ln.needText).trim())}`);
              if (tDeny) gate.push(`    jump ${tDeny}`);
              gate.push("else:");
            }
          }
          // на время мини-игры прячем панели HUD и нижнее меню, чтобы не налезали на игру
          const canSkip = !!ln.skip, gs = gameSkip(ln), skipTo = canSkip && ln.skipAs === "to" && ln.skipTo ? target(ln.skipTo, where) : null;
          if (!canSkip) for (const x of pre) emit(1, x);
          emit(1, "$ vne_mg_begin()");
          if (canSkip) {
            if (ln.skipAs === "to" && !ln.skipTo) warnings.push(`${where}: у пропуска мини-игры не выбрана сцена — пропуск засчитан как победа.`);
            const sfx = mgSkipSfx(ln), n = gs.time ? "None" : Math.floor(N(ln.skipN, gs.def, 0, 999));
            emit(1, `$ vne_sk = vne_sk_new(${py(labelOf[s.id] + ":" + lnIdx)}, ${py(/vne_mg_\w+/.exec(call)[0])}, ${n}, ${gs.errs ? "True" : "False"}, ${gs.again && ln.skipAgain !== false ? "True" : "False"})`);
            emit(1, 'while vne_sk["on"]:');
            for (const x of pre) emit(2, x);
            emit(2, `show screen vne_mg_skip${sfx}${gs.time ? `(${Math.floor(N(ln.skipT, gs.sec, 0, 3600))})` : ""}`);
            emit(2, call);
            emit(2, "$ vne_sk_res = _return");
            emit(2, `hide screen vne_mg_skip${sfx}`);
            emit(2, `$ vne_sk_end(vne_sk_res${need.length ? `, bool(${need.join(" and ")})` : ""})`);
            emit(2, 'if vne_sk["on"]:');
            emit(3, `call screen vne_mg_again${sfx}`);
            emit(3, "$ vne_sk_next(_return)");
            emit(1, `$ vne_skipped, _return = vne_sk["skip"], ${ln.skipAs === "lose" || skipTo ? "False" : "True"} if vne_sk["skip"] else vne_sk["res"]`);
          } else emit(1, call);
          emit(1, "$ vne_mg_end()");
          emit(1, "$ vne_won = bool(_return)");
          if (skipTo) { emit(1, "if vne_skipped:"); emit(2, `jump ${skipTo}`); }
          if (gotos.length) emit(1, "$ vne_go = _return");
          const reward = [];
          if (ln.winStat && statVar[ln.winStat] && num(ln.winVal)) reward.push(`$ ${statVar[ln.winStat]} += ${num(ln.winVal)}`);
          const wi = ln.winItem && items.find(x => x.id === ln.winItem);
          if (wi) reward.push(`$ vne_give(${py(itemKey(wi))}, 1)`);
          const tw = ln.win ? target(ln.win, where) : null, tl = ln.lose ? target(ln.lose, where) : null;
          if (reward.length || tw || gotos.length) {
            emit(1, "if vne_won:");
            for (const r of reward) emit(2, r);
            for (const [i, t] of gotos) { emit(2, `if vne_go == "go${i}":`); emit(3, `jump ${t}`); }
            if (tw) emit(2, `jump ${tw}`);
            if (tl) { emit(1, "else:"); emit(2, `jump ${tl}`); if (tw && (!gate || tDeny)) terminated = true; }
          } else if (tl) { emit(1, "if not vne_won:"); emit(2, `jump ${tl}`); }
          if (gate) {
            for (let i = mgStart; i < out.length; i++) out[i] = "    " + out[i];
            out.splice(mgStart, 0, ...gate.map(x => "    " + x));
          }
          break;
        }
        case "battle": {
          const BTe = (project.battle || {}).enemies || [];
          const foes = (ln.foes || []).map(id => BTe.find(e => e.id === id)).filter(Boolean).slice(0, 4);
          if (!foes.length) {
            warnings.push(`${where}: в «Бое» не выбраны враги — бой пропущен.`);
            emit(1, `$ renpy.notify(${py("Бой пропущен: не выбраны враги")})`);
            break;
          }
          emit(1, `$ vne_bt_begin(${ln.music ? py(ln.music) : ""})`);
          emit(1, `$ vne_bt_start([${foes.map(e => py(ident(e.var || e.id, "enemy"))).join(", ")}], ${py(ln.kind === "qte" ? "qte" : "turn")}, flee=${ln.flee === false ? "False" : "True"}, diff=${Math.max(0, Math.min(2, Math.floor(num(ln.diff, 1))))})`);
          emit(1, `call screen vne_battle(bg=${ln.bg ? py(ln.bg) : "None"})`);
          emit(1, "$ vne_bres = vne_bt_end()");
          emit(1, '$ vne_won = vne_bres == "win"');
          emit(1, "$ renpy.block_rollback()");
          const reward = [];
          if (ln.winStat && statVar[ln.winStat] && num(ln.winVal)) reward.push(`$ ${statVar[ln.winStat]} += ${num(ln.winVal)}`);
          const wi = ln.winItem && items.find(x => x.id === ln.winItem);
          if (wi) reward.push(`$ vne_give(${py(itemKey(wi))}, ${Math.max(1, Math.floor(num(ln.winN, 1)))})`);
          const tw = ln.win ? target(ln.win, where) : null, tl = ln.lose ? target(ln.lose, where) : null;
          const tf = ln.fleeTo ? target(ln.fleeTo, where) : tl;
          const br = [['vne_bres == "win"', [...reward, ...(tw ? [`jump ${tw}`] : [])]], ['vne_bres == "flee"', tf ? [`jump ${tf}`] : []], ['vne_bres == "lose"', tl ? [`jump ${tl}`] : []]];
          let first = true;
          for (const [cond, body] of br) {
            if (!body.length) continue;
            emit(1, `${first ? "if" : "elif"} ${cond}:`);
            for (const x of body) emit(2, x);
            first = false;
          }
          if (tw && tf && tl) terminated = true;
          break;
        }
        case "skill": {
          const sk = ((project.battle || {}).skills || []).find(x => x.id === ln.skill);
          if (!sk) { warnings.push(`${where}: в команде «Способность» не выбрана способность.`); break; }
          emit(1, `$ ${ln.op === "forget" ? "vne_forget" : "vne_learn"}(${py(ident(sk.var || sk.id, "skill"))})`);
          break;
        }
        case "jump": {
          const t = target(ln.target, where);
          if (!t) break;
          if (String(ln.cond || "").trim()) { emit(1, `if ${fixCond(ln.cond)}:`); emit(2, `jump ${t}`); }
          else { emit(1, `jump ${t}`); terminated = true; }
          break;
        }
        case "raw":
          for (const l of String(ln.code || "").split(/\r?\n/)) emit(1, l);
          break;
        case "credits":
          if (!credits.enabled) { warnings.push(`${where}: титры выключены (Интерфейс → Заставка и титры).`); break; }
          if (!creditLines(credits.text).some(c => c.kind !== "gap")) warnings.push(`${where}: текст титров пустой (Интерфейс → Заставка и титры) — будет пустой экран.`);
          emit(1, "call vne_credits");
          break;
        case "end":
          emit(1, "return");
          terminated = true;
          break;
      }
      count += out.length - before;
    }
    if (!count) emit(1, "pass");
    if (deadFrom >= 0) deadLines.push({ scene: s.id, line: deadFrom });
    if (!terminated && deadFrom < 0) openEnds.push(s.id);
    if (!terminated) emit(1, "return");
    out.push("");
  }
  mark(null);

  // --- тестовый запуск из редактора: свои значения + отладочная панель (F9) ---
  const T = project._test;
  if (T) {
    const tgt = T.scene && labelOf[T.scene];
    // подпись с подстановкой значения: имя экранируем, [выражение] — нет
    const lv = (name, expr) => `(${py(String(name ?? "") + ": ")} + str(${expr}))`;
    if (T.debug !== false) {
      out.push("default vne_dbg = False");
      out.push("init python:");
      emit(1, "def vne_dbg_add(v, n):");
      emit(2, "setattr(store, v, getattr(store, v, 0) + n)");
      emit(1, "def vne_dbg_item(i, n):");
      emit(2, "store.vne_inv[i] = max(0, store.vne_inv.get(i, 0) + n)");
      emit(2, "if not store.vne_inv[i]:");
      emit(3, "del store.vne_inv[i]");
      emit(1, "def vne_dbg_period():");
      emit(2, "if VNE_PERIODS:");
      emit(3, "store.vne_period = (store.vne_period + 1) % len(VNE_PERIODS)");
      emit(1, "config.overlay_screens.append(\"vne_debug\")");
      out.push("");
      out.push("screen vne_debug():");
      emit(1, "zorder 300");
      emit(1, 'key "K_F9" action ToggleVariable("vne_dbg")');
      emit(1, "if not vne_dbg:");
      emit(2, 'textbutton "🐞 F9" action SetVariable("vne_dbg", True) xalign 0.0 yalign 1.0 text_size 16 text_color "#ffd27a99" text_hover_color "#ffd27a"');
      emit(1, "else:");
      emit(2, "frame:");
      emit(3, 'xalign 1.0 yalign 0.5 xmaximum 620 padding (18, 14) background Solid("#101218e8")');
      emit(3, "viewport:");
      emit(4, "ymaximum 900 scrollbars \"vertical\" mousewheel True draggable True");
      emit(4, "vbox:");
      emit(5, "spacing 4");
      emit(5, 'text "🐞 Отладка (F9 — скрыть)" size 24 color "#ffd27a"');
      const btn = (act, t) => `textbutton ${py(t)} action ${act} text_size 22 padding (8, 0)`;
      const row = (label_, btns) => { emit(5, "hbox:"); emit(6, "spacing 6"); emit(6, `text ${label_} size 22 min_width 300 substitute False`); for (const b of btns) emit(6, b); };
      row(lv("День", "vne_day"), [btn('Function(vne_dbg_add, "vne_day", -1)', "−1"), btn('Function(vne_dbg_add, "vne_day", 1)', "+1")]);
      row("(VNE_PERIODS[vne_period] if VNE_PERIODS else str(vne_period))", [btn("Function(vne_dbg_period)", "дальше →")]);
      if (stats.length) emit(5, 'text "Статы" size 18 color "#9aa0b4"');
      for (const st of stats) { const v = statVar[st.id]; row(lv(st.name || v, v), [-10, -1, 1, 10].map(n => btn(`Function(vne_dbg_add, ${py(v)}, ${n})`, (n > 0 ? "+" : "−") + Math.abs(n)))); }
      const nums = (project.variables || []).filter(v => v.name && /^-?\d+(\.\d+)?$/.test(String(v.value ?? "").trim()));
      if (nums.length) emit(5, 'text "Переменные" size 18 color "#9aa0b4"');
      for (const v of nums) { const n_ = ident(v.name); row(lv(v.name, n_), [btn(`Function(vne_dbg_add, ${py(n_)}, -1)`, "−1"), btn(`Function(vne_dbg_add, ${py(n_)}, 1)`, "+1")]); }
      const its = project.items || [];
      if (its.length) emit(5, 'text "Предметы" size 18 color "#9aa0b4"');
      for (const it of its) { const k = itemKey(it); row(lv(it.name || k, `vne_inv.get(${py(k)}, 0)`), [btn(`Function(vne_dbg_item, ${py(k)}, -1)`, "−1"), btn(`Function(vne_dbg_item, ${py(k)}, 1)`, "+1")]); }
      out.push("");
    }
    out.push("label vne_testrun:");
    sceneLine.__test = out.length + 1;
    if (T.day !== "" && T.day != null) emit(1, `$ vne_day = ${Math.max(1, num(T.day, 1))}`);
    if (T.period !== "" && T.period != null && num(T.period, -1) >= 0) emit(1, `$ vne_period = ${num(T.period)}`);
    for (const st of stats) { const v = (T.stats || {})[st.id]; if (v !== "" && v != null) emit(1, `$ ${statVar[st.id]} = ${num(v)}`); }
    for (const it of project.items || []) { const v = (T.items || {})[it.id]; if (v !== "" && v != null) emit(1, num(v) > 0 ? `$ vne_inv[${py(itemKey(it))}] = ${num(v)}` : `$ vne_inv.pop(${py(itemKey(it))}, None)`); }
    for (const v of project.variables || []) { const x = (T.vars || {})[v.name]; if (v.name && x !== "" && x != null) emit(1, `$ ${ident(v.name)} = ${x}`); }
    emit(1, tgt ? `jump ${tgt}` : "jump start");
    out.push("");
  }

  // --- карты ---
  const pct = v => (num(v) / 100).toFixed(4);
  // записи расписания персонажей (модуль карт)
  const npcEntries = [];
  for (const c of chars) (c.schedule || []).forEach((s, i) => {
    if (!s.map || !s.loc) return;
    if (!(c.avatar || c.image)) { warnings.push(`Персонаж «${c.name}»: для показа на карте нужен тег картинок или аватар.`); return; }
    npcEntries.push({ c, s, key: `npc:${c.id}:${i}` });
  });
  // зоны-многоугольники: своя фигура (Canvas) — для вида и для области клика
  const isPoly = loc => loc.kind !== "image" && loc.shape === "poly" && Array.isArray(loc.pts) && loc.pts.length >= 3;
  if (maps.some(m => (m.locations || []).some(isPoly))) {
    out.push("init python:");
    emit(1, "class VnePoly(renpy.Displayable):");
    emit(2, "def __init__(self, pts, color, size, **kw):");
    emit(3, "super(VnePoly, self).__init__(**kw)");
    emit(3, "self.pts = pts");
    emit(3, "self.color = renpy.easy.color(color)");
    emit(3, "self.size = size");
    emit(2, "def render(self, width, height, st, at):");
    emit(3, "w, h = self.size");
    emit(3, "r = renpy.Render(w, h)");
    emit(3, "if self.color.alpha > 0:");
    emit(4, "r.canvas().polygon(self.color, [(x * w, y * h) for x, y in self.pts])");
    emit(3, "return r");
    emit(2, "def visit(self):");
    emit(3, "return []");
    out.push("");
  }
  // подсветка зоны: цвет + сила (%); старые проекты — loc.idle / loc.hover (#rrggbbaa)
  const zoneHl = loc => {
    const old = s => /^#[0-9a-f]{8}$/i.test(s || "") ? s : null;
    const c = /^#[0-9a-f]{6}$/i.test(loc.hlColor || "") ? loc.hlColor : null;
    const a = (v, d) => hexA(c || "#ffffff", v ?? d);
    return {
      idle: c || loc.hlIdle != null ? a(loc.hlIdle, 9) : old(loc.idle) || "#ffffff18",
      hover: c || loc.hlHover != null ? a(loc.hlHover, 31) : old(loc.hover) || "#ffffff50" };
  };
  mark(null);
  for (const m of maps) {
    mark({ map: m.id });
    const where = `Карта «${m.name}»`;
    const scr = labelOf[m.id];
    out.push(`screen ${scr}():`);
    emit(1, "modal True");
    // оттенок времени суток на карте: фон и локации-картинки (зоны, надписи и иконки — нет)
    const todM = todOn && m.tod !== false;
    const mc = extra => todM ? `, matrixcolor=TintMatrix(vne_tod_now())${extra ? " * " + extra : ""}` : extra ? `, matrixcolor=${extra}` : "";
    if (m.bg) emit(1, `add Transform(${str(m.bg)}, xysize=(${W}, ${H})${mc()})`);
    else emit(1, 'add Solid("#1b1d24")');
    if (m.showTitle !== false) emit(1, `text ${label(m.name)} xalign 0.5 ypos 24 size ${num(WC.titleSize, 36)} color "${wc(WC.title, "#ffffff")}" outlines [(2, "#000000", 0, 0)]`);
    for (const loc of m.locations || []) {
      mark({ map: m.id, loc: loc.id });
      const conds = [];
      if (loc.periods && loc.periods.length) conds.push(`vne_period in (${loc.periods.join(", ")},)`);
      if (loc.cond && loc.cond.trim()) conds.push(`(${fixCond(loc.cond)})`);
      let ind = 1;
      if (conds.length) { emit(1, `if ${conds.join(" and ")}:`); ind = 2; }
      const pos = `(int(${W} * ${pct(loc.x)}), int(${H} * ${pct(loc.y)}))`;
      const size = `(int(${W} * ${pct(loc.w)}), int(${H} * ${pct(loc.h)}))`;
      if (loc.kind === "image" && loc.image) {
        // локация-картинка: кликабельна только непрозрачная часть, при наведении подсвечивается
        emit(ind, "imagebutton:");
        emit(ind + 1, `pos ${pos}`);
        emit(ind + 1, `idle Transform(${str(loc.image)}, xysize=${size}${mc()})`);
        if (loc.hoverImage) emit(ind + 1, `hover Transform(${str(loc.hoverImage)}, xysize=${size}${mc()})`);
        else emit(ind + 1, `hover Transform(${str(loc.image)}, xysize=${size}${mc("BrightnessMatrix(0.18)")})`);
        // маска клика — всегда по обычной картинке: иначе при другой форме hover-картинки
        // курсор «выпадает» из маски и кнопка мигает hover ↔ idle
        emit(ind + 1, `focus_mask Transform(${str(loc.image)}, xysize=${size})`);
        emit(ind + 1, `action Return(${py(loc.id)})`);
        if (loc.showName !== false)
          emit(ind, `text ${label(loc.name)} xpos int(${W} * ${pct(num(loc.x) + num(loc.w) / 2)}) ypos int(${H} * ${pct(num(loc.y) + num(loc.h))}) xanchor 0.5 yanchor 1.0 size 22 color "#ffffff" outlines [(2, "#000000", 0, 0)]`);
        if (!loc.image) warnings.push(`${where}: у локации «${loc.name}» не выбрана картинка.`);
      } else if (isPoly(loc)) {
        const w = num(loc.w) || 1, hh = num(loc.h) || 1, x0 = num(loc.x), y0 = num(loc.y);
        const rel = `[${loc.pts.map(([x, y]) => `(${((num(x) - x0) / w).toFixed(4)}, ${((num(y) - y0) / hh).toFixed(4)})`).join(", ")}]`;
        const hl = zoneHl(loc);
        emit(ind, "imagebutton:");
        emit(ind + 1, `pos ${pos}`);
        // фигуру рисуем непрозрачной, силу подсветки задаёт alpha (полупрозрачный цвет на холсте темнеет)
        const pd = c => `Transform(VnePoly(${rel}, "${c.slice(0, 7)}", ${size}), alpha=${(parseInt(c.slice(7, 9), 16) / 255).toFixed(3)})`;
        emit(ind + 1, `idle ${pd(hl.idle)}`);
        emit(ind + 1, `hover ${pd(hl.hover)}`);
        emit(ind + 1, `focus_mask VnePoly(${rel}, "#ffffff", ${size})`);
        emit(ind + 1, `action Return(${py(loc.id)})`);
        if (loc.showName !== false) {
          const cx = loc.pts.reduce((s, p) => s + num(p[0]), 0) / loc.pts.length, cy = loc.pts.reduce((s, p) => s + num(p[1]), 0) / loc.pts.length;
          emit(ind, `text ${label(loc.name)} xpos int(${W} * ${pct(cx)}) ypos int(${H} * ${pct(cy)}) anchor (0.5, 0.5) size 26 color "#ffffff" outlines [(2, "#000000", 0, 0)]`);
        }
      } else {
        const hl = zoneHl(loc);
        emit(ind, "button:");
        emit(ind + 1, `pos ${pos}`);
        emit(ind + 1, `xysize ${size}`);
        emit(ind + 1, `background Solid("${hl.idle}")`);
        emit(ind + 1, `hover_background Solid("${hl.hover}")`);
        emit(ind + 1, `action Return(${py(loc.id)})`);
        if (loc.showName !== false) emit(ind + 1, `text ${label(loc.name)} align (0.5, 0.5) size 26 color "#ffffff" outlines [(2, "#000000", 0, 0)]`);
      }
      // персонажи по расписанию: иконки в правом нижнем углу локации
      const npcs = npcEntries.filter(e => e.s.map === m.id && e.s.loc === loc.id);
      if (npcs.length) {
        emit(ind, "hbox:");
        emit(ind + 1, `xpos int(${W} * ${pct(num(loc.x) + num(loc.w))}) ypos int(${H} * ${pct(num(loc.y) + num(loc.h))}) xanchor 1.0 yanchor 1.0 spacing 4`);
        for (const e of npcs) {
          emit(ind + 1, `if ${eventCond(e.s)}:`);
          emit(ind + 2, "button:");
          emit(ind + 3, 'background None hover_background Solid("#ffffff40") padding (4, 4)');
          emit(ind + 3, `action Return(${py(e.key)})`);
          emit(ind + 3, "vbox:");
          const img = e.c.avatar ? str(e.c.avatar) : `vne_npc_img(${py(e.c.image)})`;
          emit(ind + 4, `add Transform(${img}, ysize=int(${H} * 0.16), fit="contain") xalign 0.5`);
          emit(ind + 4, `text ${label(e.c.name)} size 18 xalign 0.5 color ${str(e.c.color || "#ffffff")} outlines [(2, "#000000", 0, 0)]`);
        }
      }
      // отметки: «!» — здесь ждёт событие, «вы здесь» — где игрок был последний раз
      const bx = num(loc.x), by = num(loc.y), bw = num(loc.w), bh = num(loc.h);
      if (m.markEvents && (loc.events || []).length) {
        emit(ind, `if vne_ev_peek(${py(loc.id)}):`);
        emit(ind + 1, "frame:");
        emit(ind + 2, `xpos int(${W} * ${pct(bx + bw)}) ypos int(${H} * ${pct(by)}) anchor (0.5, 0.5) padding (13, 1) background Solid("#ffd27a")`);
        emit(ind + 2, 'text "!" size 30 bold True color "#1d2030"');
      }
      if (m.markHere) {
        emit(ind, `if vne_here.get(${py(m.id)}) == ${py(loc.id)}:`);
        emit(ind + 1, "frame:");
        emit(ind + 2, `xpos int(${W} * ${pct(bx + bw / 2)}) ypos int(${H} * ${pct(by)}) anchor (0.5, 1.0) padding (10, 4) background Solid("#000000b0")`);
        emit(ind + 2, `text ${label(String(m.hereText || "").trim() || "вы здесь")} size 18 color "#ffd27a"`);
      }
      // закрытая локация (не то время или не выполнено условие): серая, с подписью, клик — подсказка
      if (conds.length && loc.lockMode === "show") {
        const cap = String(loc.lockText || "").trim() || "Закрыто";
        const pos = `(int(${W} * ${pct(loc.x)}), int(${H} * ${pct(loc.y)}))`;
        const size = `(int(${W} * ${pct(loc.w)}), int(${H} * ${pct(loc.h)}))`;
        emit(1, "else:");
        let cx = bx + bw / 2, cy = by + bh / 2;
        if (loc.kind === "image" && loc.image) {
          const grey = `Transform(${str(loc.image)}, xysize=${size}, matrixcolor=SaturationMatrix(0.0) * BrightnessMatrix(-0.25))`;
          emit(2, "imagebutton:");
          emit(3, `pos ${pos}`);
          emit(3, `idle ${grey}`);
          emit(3, `hover ${grey}`);
          emit(3, `focus_mask Transform(${str(loc.image)}, xysize=${size})`);
          emit(3, `action Notify(${label(cap)})`);
          cy = by + bh;
        } else if (isPoly(loc)) {
          const w = bw || 1, hh = bh || 1;
          const rel = `[${loc.pts.map(([x, y]) => `(${((num(x) - bx) / w).toFixed(4)}, ${((num(y) - by) / hh).toFixed(4)})`).join(", ")}]`;
          emit(2, "imagebutton:");
          emit(3, `pos ${pos}`);
          emit(3, `idle Transform(VnePoly(${rel}, "#505050", ${size}), alpha=0.45)`);
          emit(3, `hover Transform(VnePoly(${rel}, "#505050", ${size}), alpha=0.55)`);
          emit(3, `focus_mask VnePoly(${rel}, "#ffffff", ${size})`);
          emit(3, `action Notify(${label(cap)})`);
          cx = loc.pts.reduce((a, p) => a + num(p[0]), 0) / loc.pts.length; cy = loc.pts.reduce((a, p) => a + num(p[1]), 0) / loc.pts.length;
        } else {
          emit(2, "button:");
          emit(3, `pos ${pos}`);
          emit(3, `xysize ${size}`);
          emit(3, 'background Solid("#20202099")');
          emit(3, 'hover_background Solid("#202020b0")');
          emit(3, `action Notify(${label(cap)})`);
        }
        emit(2, "vbox:");
        emit(3, `xpos int(${W} * ${pct(cx)}) ypos int(${H} * ${pct(cy)}) anchor (0.5, ${loc.kind === "image" && loc.image ? "1.0" : "0.5"}) spacing 2`);
        if (loc.showName !== false) emit(3, `text ${label(loc.name)} size 22 xalign 0.5 color "#c8c8c8" outlines [(2, "#000000", 0, 0)]`);
        emit(3, `text ${label(cap)} size 18 xalign 0.5 color "#ffd27a" outlines [(2, "#000000", 0, 0)]`);
      }
    }
    out.push("");

    out.push(`label ${scr}:`);
    sceneLine[m.id] = out.length + 1;
    if (replayOn) emit(1, "if _in_replay:"), emit(2, "$ renpy.end_replay()");
    if (flowOn && FLOW.maps !== false) emit(1, `$ vne_fc(${py(scr)})`);
    emit(1, `$ _vne_ev = vne_pick_event(${py("map:" + m.id)})`);
    emit(1, "if _vne_ev:");
    emit(2, "jump expression _vne_ev");
    emit(1, `call screen ${scr}`);
    emit(1, "$ _vne_loc = _return");
    if (m.markHere) emit(1, `$ vne_here[${py(m.id)}] = _vne_loc`);
    emit(1, "$ _vne_ev = vne_pick_event(_vne_loc)");
    if (!(m.locations || []).length) warnings.push(`${where}: нет ни одной локации.`);
    for (const e of npcEntries.filter(e => e.s.map === m.id)) {
      emit(1, `if _vne_loc == ${py(e.key)}:`);
      if (num(e.s.time) > 0) emit(2, `$ vne_advance(${num(e.s.time)})`);
      const t = e.s.target && labelOf[e.s.target];
      if (t) emit(2, `jump ${t}`);
      else { warnings.push(`Персонаж «${e.c.name}»: в расписании не выбрана сцена разговора.`); emit(2, str(e.c.name + ": ...")); }
    }
    for (const loc of m.locations || []) {
      mark({ map: m.id, loc: loc.id });
      emit(1, `if _vne_loc == ${py(loc.id)}:`);
      if (num(loc.time) > 0) emit(2, `$ vne_advance(${num(loc.time)})`);
      emit(2, "if _vne_ev:");
      emit(3, "jump expression _vne_ev");
      const t = loc.target && labelOf[loc.target];
      const sh = mods.items && loc.shop && shops.find(x => x.id === loc.shop);
      if (loc.target && !t) warnings.push(`${where}: у локации «${loc.name}» удалена сцена.`);
      if (t) emit(2, `jump ${t}`);
      else if (sh) emit(2, `call screen ${shopScreen(sh)}`);
      else emit(2, str(loc.empty || "Здесь пока ничего не происходит."));
    }
    emit(1, `jump ${scr}`);
    out.push("");
  }

  for (const [name, cond] of CONDX.bad) warnings.push(`Условие «${cond}»: неизвестное имя «${name}» — игра упадёт на этом месте. В условиях пишите латинское имя переменной (у статов — в «Статы и время»).`);
  CONDX = null;
  mark(null);
  // некоторые куски кода — несколько строк в одном элементе: пересчитываем номера строк в настоящие
  {
    const real = new Array(out.length + 2); let line = 1;
    for (let i = 0; i < out.length; i++) { real[i + 1] = line; line += 1 + (out[i].match(/\n/g) || []).length; }
    real[out.length + 1] = line;
    const fix = n => real[n] ?? n;
    for (const k of Object.keys(sceneLine)) sceneLine[k] = fix(sceneLine[k]);
    for (const o of origin) o[0] = fix(o[0]);
  }
  // звуки новых мини-игр (сервер кладёт их в game/audio)
  const mgRolls = allLines.flatMap(l => l.type === "roll" ? [l] : l.type === "choice" ? (l.options || []).map(o => o.roll).filter(Boolean) : []).some(r => r.sound !== false);
  const mgUsed = scenes.flatMap(s => (s.lines || []).filter(l => l.type === "game" && l.sound !== false));
  const sounds = [...new Set(mgUsed.flatMap(l => l.kind === "lock" ? (l.type2 === "term" ? ["key", "deny", "ok"] : ["pin", "click", "snap", "open"]) : l.kind === "radio" ? ["noise", "ok"] : l.kind === "mash" ? ["key", "ok"] : l.kind === "stalk" ? ["step", "pin", "deny", "ok"] : l.kind === "rune" ? ["ok", "deny"] : l.kind === "cook" ? ["key", "deny", "click", "ok", "pin"] : []).concat(mgRolls ? ["pin", "ok", "deny"] : []))];
  const code = out.join("\n"), mgArt = [...new Set([...code.matchAll(/"gui\/bluepy\/(\w+)\.webp"/g)].map(m => m[1]).concat(...["d20", "d6"].filter(n => code.includes(`vne_rl_art("${n}"`)).map(n => [n, n + "_rim"])))];
  return { blips, sounds, mgArt, code, warnings, sceneLine, origin, file: OUT_FILE, labels: labelOf, deadLines, openEnds };
}

const API = { fixCond, checkCond, BATTLE_LOOK_DEFAULTS, BATTLE_HERO_DEFAULTS, BATTLE_SKILL_KINDS, BATTLE_ITEM_KINDS, generate, OUT_FILE, ident, DEFAULT_CALENDAR, ifCond, IF_OPS, bgColor, hudItems, hudConf, HUD_DEFAULTS, QUEST_STATES, itemKey, questKey, btnConf, BTN_DEFAULTS,
  PANEL_DEFAULTS, PANEL_ITEM_DEFAULTS, PANEL_POS, BUTTON_ACTIONS, legacyPanels, panelsOf,
  FILTERS, sceneFilter, camOf, VIDEO_BAD, SAY_DEFAULTS, FACE_DEFAULTS, faceCrop, CHOICE_DEFAULTS, CTIMER_DEFAULTS, PHONE_DEFAULTS, PHONE_APP_GLYPH, MG_LOOK_KINDS, gameSkip, STALK_ART, mgLook, MG_PARTS, MG_ARTS, MG_DRAWN, MG_HAS, MG_THEMES, mgPhrases, mgPhrase, RUNES, runePts, COOK_ACTS, cookIngs, cookText, ROLL_DICE, ROLL_HOW, GIFT_DEGS, gameGated, SPLASH_DEFAULTS, CREDITS_DEFAULTS, uiConf, creditLines, WIN_DEFAULTS, WIN_KINDS, PREFS_ITEMS, PREFS_DEFAULTS, SAVES_DEFAULTS, MG_DEFAULTS, MG_KINDS, HACK_KINDS, RADIO_KINDS, HACK_LANGS, hackWords, CONFIRM_TEXTS, CONFIRM_DEFAULTS, NOTIFY_DEFAULTS, HISTORY_DEFAULTS, QM_ITEMS, QM_DEFAULTS, PIPE_SLOTS, PIPE_DEFAULTS };
if (typeof module !== "undefined") module.exports = API;
else window.VNGen = API;

