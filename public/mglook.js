// ---------- вид мини-игр: «Интерфейс → Мини-игры» ----------
function mgEdit() { const g = P.ui.mg ||= {}; g.images ||= {}; g.kinds ||= {}; g.texts ||= {}; return g; }
const MG_LOOK_ICON = { roll: "🎲", gift: "🎁", torn: "🧩" };
const mgKindName = k => (VNGen.MG_LOOK_KINDS.find(x => x[0] === k) || ["", k])[1];
const mgKindIcon = k => MG_LOOK_ICON[k] || GAME_KINDS[k]?.icon || "🎮";
// к какому виду относится команда: порванный пазл настраивается отдельно от обычного
const mgKindOfLine = l => l.type === "roll" || l.type === "gift" ? l.type : l.type === "choice" ? ((l.options || []).some(o => o.roll) ? "roll" : "") : l.type !== "game" ? "" : l.kind === "puzzle" && l.mode === "torn" ? "torn" : gameKindOf(l);
const mgUses = k => P.scenes.flatMap(s => s.lines.map((l, i) => ({ s, l, i }))).filter(x => mgKindOfLine(x.l) === k);
const mgPhrasesOf = k => VNGen.mgPhrases()[k] || [];
const mgFilled = o => Object.entries(o || {}).some(([k, v]) => k !== "own" && String(v ?? "").trim() !== "");
const mgTouched = k => { const G = mgEdit(); return !!(G.kinds[k]?.own || mgFilled(G.kinds[k]) || G.images[k] || mgFilled(G.texts[k])); };
// все цвета общего вида (без цветов отдельных игр)
const MG_PART_COLORS = [...new Set(Object.values(VNGen.MG_PARTS).flat().map(p => p[0]))];
const MG_COLORS = Object.keys(VNGen.MG_DEFAULTS).filter(k => /^#/.test(VNGen.MG_DEFAULTS[k]) && !MG_PART_COLORS.includes(k)).concat("sceneText");
function openMgLook(kind) {
  uiState.mgKind = uiState.pvMg = kind;
  uiState.tab = "minigames"; localStorage.setItem("vne_uitab", "minigames");
  setView("ui");
}

// ---------- пробный запуск одной игры ----------
const mgAnyBg = () => P.scenes.flatMap(s => s.lines).find(l => l.type === "bg" && l.image && !VNGen.bgColor(l.image))?.image || (assets.images || []).map(i => i.name).find(n => /^bg /.test(n || "")) || "";
// образец, если такой игры в сюжете ещё нет; строка — почему показать нельзя
function mgSample(kind) {
  const bg = mgAnyBg(), g = o => ({ ...newLine("game"), kind, ...o }), noBg = "Добавьте в проект хотя бы один фон — эта игра идёт поверх картинки.";
  const objs = [{ name: "Окно", x: 20, y: 25, w: 18, h: 25, say: "Ничего особенного." }, { name: "Дверь", x: 60, y: 40, w: 14, h: 35, say: "Заперто." }];
  switch (kind) {
    case "find": case "search": case "touch": return bg ? g({ bg, objs, title: mgKindName(kind) }) : noBg;
    case "puzzle": return bg ? g({ image: bg, mode: "swap", title: "Соберите картинку" }) : noBg;
    case "torn": return "Порванный пазл можно проверить, когда он есть в сюжете: картинку рвёт редактор.";
    case "present": return P.items.length ? g({ right: [P.items[0].id], title: "Чем это доказать?", wrong: "Это здесь ни при чём." }) : "Сначала создайте хотя бы один предмет — улики берутся из сумки.";
    case "board": return g({ title: "Кто виноват?", cards: [{ id: "a", text: "Садовник", x: 25, y: 40 }, { id: "b", text: "Нож", x: 60, y: 35 }, { id: "c", text: "Письмо", x: 45, y: 72 }], links: [["a", "b"]] });
    case "code": return g({ code: "1234", hint: "Код: 1 2 3 4", tries: "3", title: "Сейф" });
    case "cipher": return g({ text: "ночь темна", title: "Записка" });
    case "radio": return g({ text: "Встречаемся в полночь у старой пристани.", title: "Поймайте волну" });
    case "lock": return g({ type2: "wheel", title: "Дверь кладовой" });
    case "cook": { const l = g({}); cookSample(l); return l; }
    case "roll": return { type: "roll", ...rollNew(), name: "Убеждение" };
    case "gift": return !P.characters.length || !P.items.length ? "Для подарка нужны персонаж и хотя бы один предмет." : { type: "gift", char: (P.characters.find(c => c.gifts) || P.characters[0]).id, title: "", to: {} };
    default: return g({ title: mgKindName(kind) });
  }
}
function mgTry(l) {
  if (typeof l === "string") return toast(l, true);
  const x = structuredClone(l);
  // только сама игра: без условий входа и переходов по сюжету
  for (const k of ["need", "pickItem", "needTo", "win", "lose", "critWin", "critLose", "winStat", "winItem"]) if (k in x) delete x[k];
  x.to = {}; x.cancel = true;
  if (x.skipAs === "to") delete x.skipAs;
  for (const o of x.objs || []) for (const k of ["to", "target", "goto"]) if (typeof o[k] === "string") o[k] = "";
  // фон — тот, что в сцене к этому месту, иначе любой из проекта
  const s = P.scenes.find(s => s.lines.includes(l)), bg = (s && s.lines.slice(0, s.lines.indexOf(l)).findLast(q => q.type === "bg" && q.image)?.image) || mgAnyBg();
  runGame(null, { play: [...(bg ? [{ type: "bg", image: bg }] : []), x], debug: false, items: Object.fromEntries(P.items.map(i => [i.id, 9])) });
}
const mgTryKind = kind => { const u = mgUses(kind).find(x => x.l.type !== "choice"); mgTry(u ? u.l : mgSample(kind)); };
// кнопки внизу команды в сцене
const mgLineTools = l => h("div", { class: "row z-act" },
  h("button", { class: "mini fixed", title: "Запустить только эту игру, без сцены вокруг", onclick: () => mgTry(l) }, "▶ Попробовать"),
  h("button", { class: "mini fixed", title: "Цвета, картинки и надписи этой игры", onclick: () => openMgLook(mgKindOfLine(l)) }, "🎨 Вид игры"));

// ---------- рисованная графика ----------
// адрес картинки детали: своя из проекта, иначе из рисованного набора (g — вид игры из mgLook)
const mgArtUrl = (g, key) => imgUrlOf(g[key]) || (g.art === "drawn" && !String(g[key] || "").trim() && VNGen.MG_DRAWN[key] ? `mgart/${VNGen.MG_DRAWN[key]}.webp` : "");
function mgArtSeg(K, one) {
  const now = K.art || "", G = mgEdit(), opts = one ? [["", `Как у всех (${G.art === "drawn" ? "рисованная" : "простая"})`], ["plain", "Простая"], ["drawn", "🖌 Рисованная"]] : [["", "Простая"], ["drawn", "🖌 Рисованная"]];
  return h("div", { class: "seg wrap" }, ...opts.map(([v, t]) => h("button", { class: now === v ? "on" : "", onclick: () => { if (v) K.art = v; else delete K.art; changed(true); } }, t)));
}

// ---------- форма ----------
// раздел, который помнит, открыт он или нет
function mgSec(id, title, kids, open = false) {
  const st = uiState.mgOpen ||= {};
  return h("details", { class: "mg-sec", open: st[id] ?? open, ontoggle: e => { st[id] = e.target.open; } }, h("summary", {}, title), h("div", {}, ...kids));
}
// цвет с кнопкой «вернуть»
function mgColor(o, key, def, label, redraw) {
  const val = () => /^#[0-9a-f]{6}$/i.test(o[key] || "") ? o[key] : def;
  const inputEl = h("input", { type: "color", value: val(), oninput: e => { o[key] = e.target.value; back.hidden = false; changed(false); redraw(); } });
  const back = h("button", { class: "mini fixed", title: "Вернуть как было", hidden: !o[key], onclick: e => { e.preventDefault(); delete o[key]; inputEl.value = val(); back.hidden = true; changed(false); redraw(); } }, "↺");
  return h("label", { class: "mg-color" }, inputEl, h("span", {}, label), back);
}
function mgThemes(kind, redraw) {
  const G = mgEdit(), T = VNGen.MG_THEMES, one = kind !== "all";
  const apply = t => {
    const tgt = one ? G.kinds[kind] ||= {} : G;
    for (const k of [...MG_COLORS, ...MG_PART_COLORS, "panelAlpha", "backAlpha", "dim"]) delete tgt[k];
    for (const k of one ? [kind] : Object.keys(VNGen.MG_PARTS)) {
      const K = G.kinds[k] ||= {};
      for (const c of MG_PART_COLORS) delete K[c];
      Object.assign(K, (t[3] || {})[k] || {});
    }
    Object.assign(tgt, t[2], one ? (t[3] || {})[kind] : {});
    changed(true);
    toast(`Тема «${t[1]}» применена. Не понравилось — Ctrl+Z`);
  };
  return h("div", { class: "mg-themes" }, ...T.map(t => { const c = { ...VNGen.MG_DEFAULTS, ...t[2] };
    return h("button", { title: "Поменяются только цвета — картинки и надписи останутся", onclick: () => apply(t) },
      h("span", { class: "mg-sw", style: `background:${c.panel}` }, h("i", { style: `background:${c.btn}` }), h("i", { style: `background:${c.accent}` }), h("i", { style: `background:${c.ok}` }), h("i", { style: `background:${c.text}` })), t[1]); }));
}
function mgTextRows(kind, redraw) {
  const T = mgEdit().texts[kind] ||= {}, list = mgPhrasesOf(kind);
  if (!list.length) return [h("p", { class: "hint" }, "Своих надписей у этой игры нет — только общие.")];
  return [h("p", { class: "hint" }, "Пусто — останется как есть. ", h("code", {}, "%d"), " и ", h("code", {}, "%s"), " — сюда игра подставит число или слово: оставьте их в том же порядке. Для процента после числа пишите ", h("code", {}, "%%"), "."),
    ...list.map(s => {
      const el = h("input", { class: "spell", value: T[s] || "", placeholder: s.trim(), title: s.trim(), oninput: e => {
        if (e.target.value.trim()) T[s] = e.target.value; else delete T[s];
        mark(); changed(false); redraw();
      } });
      const mark = () => { const bad = VNGen.mgPhrase(mgEdit(), kind, s) === null; el.classList.toggle("bad", bad); el.title = bad ? `Должны остаться вставки: ${s.match(/%[ds]/g).join(" ")} — иначе покажется исходная надпись` : s.trim(); };
      mark();
      return h("div", { class: "mg-text" }, h("small", {}, s.trim()), el);
    })];
}
// игры списком: сначала те, что есть в сюжете
function mgPicker(value, onpick) {
  const used = VNGen.MG_LOOK_KINDS.map(([k]) => k).filter(k => mgUses(k).length), rest = VNGen.MG_LOOK_KINDS.map(([k]) => k).filter(k => !used.includes(k)), all = [...used, ...rest];
  const opt = k => h("option", { value: k, selected: k === value }, `${mgKindIcon(k)} ${mgKindName(k)}${mgTouched(k) ? " ✦" : ""}`);
  const step = d => onpick(all[(all.indexOf(value) + d + all.length) % all.length]);
  return h("div", { class: "row mg-pick" }, h("button", { class: "mini fixed", title: "Предыдущая игра", onclick: () => step(-1) }, "◀"),
    h("select", { onchange: e => onpick(e.target.value) }, used.length ? h("optgroup", { label: "Есть в вашем сюжете" }, ...used.map(opt)) : null, h("optgroup", { label: used.length ? "Остальные" : "Все игры" }, ...rest.map(opt))),
    h("button", { class: "mini fixed", title: "Следующая игра", onclick: () => step(1) }, "▶"));
}
const mgPreviewKind = () => { const k = uiState.pvMg; return VNGen.MG_LOOK_KINDS.some(x => x[0] === k) ? k : (uiState.pvMg = VNGen.MG_LOOK_KINDS.map(x => x[0]).find(x => mgUses(x).length) || "code"); };

function mgSection(redraw) {
  const G = mgEdit(), H = VNGen.MG_HAS, one = !!uiState.mgKind && uiState.mgKind !== "all", kind = one ? mgPreviewKind() : "all";
  const K = one ? G.kinds[kind] ||= {} : G, own = !one || !!K.own;
  // пустое поле игры показывает значение общего вида
  const D = { ...VNGen.MG_DEFAULTS }; if (one) for (const [k, v] of Object.entries(G)) if ((k in D || k === "sceneText") && typeof v !== "object" && String(v ?? "").trim() !== "") D[k] = v;
  const has = k => !one || H[k].includes(kind);
  const col = (key, label) => mgColor(K, key, D[key], label, redraw);
  const n = (key, label, extra = {}) => h("label", {}, label, inp(K, key, { type: "number", placeholder: String(D[key]), after: redraw, ...extra }));
  const img = (key, label, ph, o = K) => h("label", {}, label, h("div", { class: "row" }, ...imageField(o, key, ph, () => "ui minigame " + (one ? kind + " " : "") + key.toLowerCase(), undefined, true)));
  const out = [
    h("div", { class: "seg wrap" }, h("button", { class: one ? "" : "on", onclick: () => { uiState.mgKind = "all"; renderUI(); } }, "🎨 Общий вид — для всех"), h("button", { class: one ? "on" : "", onclick: () => { uiState.mgKind = mgPreviewKind(); renderUI(); } }, "🎮 Отдельная игра")),
  ];
  if (one) {
    const u = mgUses(kind);
    out.push(mgPicker(kind, k => { uiState.mgKind = uiState.pvMg = k; renderUI(); }),
      h("div", { class: "muted", style: "font-size:12px" }, u.length ? "В сюжете: " : "В сюжете этой игры пока нет — настройки сохранятся на будущее.",
        ...u.slice(0, 4).flatMap(x => [h("a", { href: "#", onclick: e => { e.preventDefault(); setView("story"); select(x.s.id); focusLine(x.i); } }, x.s.title || x.s.label), " "]), u.length > 4 ? `и ещё ${u.length - 4}` : ""),
      h("div", { class: "seg" }, h("button", { class: K.own ? "" : "on", onclick: () => { K.own = false; changed(true); } }, "Цвета и кнопки как у всех"), h("button", { class: K.own ? "on" : "", onclick: () => { K.own = true; changed(true); } }, "Свои")));
  }
  // --- детали игры
  const parts = VNGen.MG_PARTS[kind] || [], arts = VNGen.MG_ARTS[kind] || [];
  if (one && (parts.length || arts.length)) out.push(mgSec("parts", `Детали: ${mgKindName(kind)}`, [
    parts.length ? h("div", { class: "grid3" }, ...parts.map(p => mgColor(K, p[0], G[p[0]] || p[2], p[1], redraw))) : null,
    arts.length ? h("label", {}, "Графика") : null, arts.length ? mgArtSeg(K, true) : null,
    arts.length ? h("p", { class: "hint" }, "Ниже можно поставить свои картинки — они важнее выбранной графики. Лучше PNG с прозрачным фоном.") : null,
    ...arts.map(([key, t, , size]) => h("div", { class: "row win-kind" }, h("span", { class: "fixed", style: "width:170px" }, t, h("small", { class: "muted", style: "display:block;font-size:10px" }, size)), ...imageField(K, key, "как нарисовано", () => `ui minigame ${kind} ${key.toLowerCase()}`, undefined, true))),
    kind === "memory" || kind === "lock" || kind === "mash" ? h("p", { class: "hint" }, "Если картинка выбрана в самой команде, в той игре будет она.") : null], true));
  if (!one) out.push(mgSec("art", "Графика", [mgArtSeg(G, false),
    h("div", { class: "mg-artrow" }, ...["plate", "cauldron", "d20", "man_face", "back", "mortar", "button"].map(n => h("img", { src: `mgart/${n}.webp`, alt: "", loading: "lazy" }))),
    h("p", { class: "hint" }, "Рисованная меняет картинки во «Взломе», «Рецепте», «Слежке», «Мемори», «Кликере», «Проверке навыка» и рамки карточек у улик и подарков. Свои картинки важнее, а в отдельной игре можно выбрать иначе.")], true));
  if (!one) out.push(mgSec("theme", "Готовые темы", [mgThemes(kind, redraw)], true));
  else if (own) out.push(mgSec("theme", "Готовые темы и копирование", [mgThemes(kind, redraw), (() => {
    const from = VNGen.MG_LOOK_KINDS.map(x => x[0]).filter(k => k !== kind && G.kinds[k]?.own);
    return from.length ? h("label", {}, "Взять вид у другой игры", h("select", { onchange: e => { const s = G.kinds[e.target.value], skip = new Set(["art", ...MG_PART_COLORS, ...Object.values(VNGen.MG_ARTS).flat().map(a => a[0])]); if (!s) return;
      for (const k of Object.keys(K)) if (!skip.has(k)) delete K[k];
      for (const [k, v] of Object.entries(s)) if (!skip.has(k)) K[k] = v;
      changed(true); toast(`Вид взят у игры «${mgKindName(e.target.value)}»`); } }, h("option", { value: "" }, "— выберите —"), ...from.map(k => h("option", { value: k }, mgKindName(k))))) : null; })()]));
  // --- фон и панель
  const scene = one && H.scene.includes(kind);
  if (scene) out.push(h("p", { class: "hint" }, "Эта игра идёт поверх картинки из команды — фон здесь не задаётся."));
  else if (one && !own) out.push(mgSec("bg", "Фон", [img(kind, "Свой фон у этой игры", kind === "board" ? "пусто — цвет доски" : "пусто — общий фон", G.images)], true));
  else out.push(mgSec("bg", "Фон и панель", [
    kind === "board" ? null : h("div", { class: "grid3" }, col("back", "цвет фона")),
    kind === "board" ? null : h("div", { class: "grid3" },
      has("dim") ? n("dim", one ? "Затемнение сцены, %" : "Затемнение сцены под игрой, %", { min: "0", max: "100", title: "Насколько видна сцена за игрой. 100 — не видна" }) : null,
      has("back") ? n("backAlpha", one ? "Непрозрачность фона, %" : "Фон пазлов и труб, %", { min: "0", max: "100", title: "У пазлов и труб фон сплошной" }) : null),
    img("backImage", one ? "Картинка фона" : "Картинка фона для всех игр", kind === "board" ? "пусто — цвет доски" : "пусто — видна сцена"),
    has("panel") ? h("h3", {}, "Панель") : null,
    has("panel") ? h("div", { class: "grid3" }, col("panel", "цвет панели")) : null,
    has("panel") ? h("div", { class: "grid3" }, n("panelAlpha", "Непрозрачность, %", { min: "0", max: "100" }), n("panelBorder", "Края рамки, px", { min: "0", title: "Эта часть картинки-рамки не растягивается" })) : null,
    has("panel") ? img("panelImage", "Картинка-рамка панели", "пусто — цвет") : null], !one));
  if (own) out.push(
    mgSec("text", "Надписи: цвета и шрифт", [
      h("div", { class: "grid3" }, col("title", "заголовок"), col("text", one && scene ? "текст" : "текст на панели"), mgColor(K, "sceneText", D.sceneText || D.text, "текст поверх сцены", redraw), col("muted", "подсказки"), col("accent", "выделенное"), col("ok", "успех"), col("bad", "ошибка, таймер")),
      h("label", {}, "Шрифт", (() => { const s = fontSelect(K, "font", redraw); s.options[0].textContent = one ? "Как в общем виде" : "Как в игре"; return s; })()),
      h("div", { class: "grid3" }, n("titleSize", "Размер заголовка", { min: "10" }), n("textScale", "Размер надписей, %", { min: "50", max: "200", step: "10", title: "Крупнее — удобнее на телефоне" }))], !one),
    mgSec("btn", "Кнопки", [
      h("div", { class: "grid3" }, col("btn", "фон"), col("btnHover", "под мышью"), col("btnText", "текст"), col("btnTextHover", "текст под мышью"), col("btnOff", "недоступная"), col("btnOffText", "её текст")),
      img("btnImage", "Картинка кнопки", "пусто — цвет"), img("btnHoverImage", "Картинка под мышью", "пусто — та же"),
      h("div", { class: "grid3" }, n("btnSize", "Размер текста", { min: "10" }), n("btnBorder", "Края картинки, px", { min: "0" })),
      kind === "roll" ? null : h("div", { class: "grid3" }, kind === "gift" ? null : h("label", {}, "Кнопка выхода", inp(K, "quit", { placeholder: D.quit, after: redraw })),
        kind === "gift" ? null : h("label", {}, "Где она", h("select", { onchange: e => { K.quitPos = e.target.value; changed(false); redraw(); } },
          ...[["br", "справа внизу"], ["bl", "слева внизу"], ["tr", "справа вверху"], ["tl", "слева вверху"]].map(([v, t]) => h("option", { value: v, selected: (K.quitPos || D.quitPos) === v }, t)))),
        !one || kind === "search" ? h("label", {}, "Конец обыска", inp(K, "finish", { placeholder: D.finish, after: redraw })) : null)]));
  out.push(mgSec("words", one ? "Слова этой игры" : "Слова, общие для многих игр", mgTextRows(kind, redraw)));
  if (!one) out.push(mgSec("show", "Появление игры", [h("div", { class: "seg wrap" }, ...[["", "сразу"], ["fade", "плавно"], ["black", "через чёрный экран"]].map(([v, t]) => h("button", { class: (G.appear || "") === v ? "on" : "", onclick: () => { G.appear = v; changed(true); } }, t)))]));
  const touched = one ? mgTouched(kind) : mgFilled(Object.fromEntries(Object.entries(G).filter(([k]) => !["images", "kinds", "texts"].includes(k)))) || mgFilled(G.texts.all);
  if (touched) out.push(h("button", { class: "mini danger", style: "justify-self:start", onclick: () => {
    if (!confirm(one ? `Вернуть игре «${mgKindName(kind)}» обычный вид? Её цвета, картинки и слова сбросятся.` : "Сбросить общий вид мини-игр? Настройки отдельных игр останутся.")) return;
    if (one) { delete G.kinds[kind]; delete G.images[kind]; delete G.texts[kind]; } else { for (const k of Object.keys(G)) if (!["images", "kinds", "texts"].includes(k)) delete G[k]; delete G.texts.all; }
    changed(true);
  } }, one ? "Сбросить настройки этой игры" : "Сбросить общий вид"));
  return h("section", { class: "v-form mg-look" }, h("h2", {}, "Вид мини-игр"), ...out);
}

// ---------- превью ----------
function mgPreview() {
  const shown = mgPreviewKind(), one = !!uiState.mgKind && uiState.mgKind !== "all";
  const kind = shown === "torn" ? "puzzle" : shown, G = mgEdit(), g = VNGen.mgLook(G, shown);
  const pd = Object.fromEntries((VNGen.MG_PARTS[shown] || []).map(p => [p[0], p[2]]));
  const v = k => { const x = g[k]; return x === "" || x == null ? pd[k] ?? VNGen.MG_DEFAULTS[k] : x; };
  // надпись из игры: своя или обычная, вместо вставок — примеры
  const W = (s, ...a) => (VNGen.mgPhrase(G, mgPhrasesOf("all").includes(s) ? "all" : shown, s) ?? s).replace(/\[\[/g, "[").replace(/%[ds]/g, () => a.shift() ?? "").replace(/%%/g, "%").trim();
  const seg = one ? null : h("label", {}, "Показать на примере", mgPicker(shown, k => { uiState.pvMg = k; renderUI(); }));
  if (kind === "pipes") return h("div", {}, seg, pipesPreview());
  const SW = Math.max(360, Math.min(680, ($(".ui-right")?.clientWidth || 520) - 44)), k = SW / GW(), SH = Math.round(GH() * k), px = x => Math.max(1, Math.round(x * k)) + "px";
  const aH = a => Math.round(Math.max(0, Math.min(100, Number(a) || 0)) * 2.55).toString(16).padStart(2, "0");
  const sc = Math.max(0.5, Math.min(2, (Number(v("textScale")) || 100) / 100));
  const T = (t, size, color, extra = "") => h("div", { style: `font-size:${px(size * (size > 60 ? 1 : sc))};color:${color};${extra}` }, t);
  const onScene = VNGen.MG_HAS.scene.includes(kind), hasBack = VNGen.MG_HAS.back.includes(shown);
  const bgImg = onScene ? null : imgUrlOf((g.images || {})[shown] || (kind === "board" ? "" : g.backImage)), sceneImg = imgUrlOf(mgAnyBg());
  const stage = h("div", { class: "winpv-stage", style: `width:${SW}px;height:${SH}px;display:block;font-family:${cssFont(g.font) || cssFont(P.ui.fonts?.text?.file) || "inherit"};` });
  if (kind === "board") stage.style.background = bgImg ? `url("${bgImg}") center/100% 100%` : v("boardBg");
  else if (bgImg || sceneImg) stage.style.background = `url("${bgImg || sceneImg}") center/cover`;
  if (!onScene && kind !== "board") stage.append(h("div", { class: "winpv-dim", style: `background:${v("back")}${aH(hasBack ? (bgImg ? 0 : v("backAlpha")) : v("dim"))}` }));
  const abs = (el, css) => { el.style.cssText += ";position:absolute;" + css; return el; };
  const over = g.sceneText || v("text"), mid = "left:50%;top:50%;transform:translate(-50%,-50%)", shade = "text-shadow:0 0 3px #000";
  if (kind !== "roll") stage.append(abs(T("Заголовок игры", (Number(v("titleSize")) || 40) / sc, v("title"), shade), "top:3%;left:0;right:0;text-align:center"));
  const right = t => stage.append(abs(T(t, 30, over, shade), "top:3%;right:3%")), left = t => stage.append(abs(T(t, 30, over, shade), "top:3%;left:3%"));
  const btnCss = st => {
    const im = imgUrlOf(st === true ? (g.btnHoverImage || g.btnImage) : g.btnImage), B = Number(v("btnBorder")) || 0;
    return (im ? `border-style:solid;border-width:${px(B)};border-image:url("${im}") ${B} fill / ${px(B)} stretch;${st === "off" ? "opacity:.5;" : ""}` : `background:${st === "off" ? v("btnOff") : st ? v("btnHover") : v("btn")};`) + `color:${st === "off" ? v("btnOffText") : st ? v("btnTextHover") : v("btnText")};font-size:${px(Number(v("btnSize")) || 28)};padding:${px(10)} ${px(22)};display:inline-block;white-space:nowrap`;
  };
  const QP = { br: "right:3%;bottom:4%", bl: "left:3%;bottom:4%", tr: "right:3%;top:10%", tl: "left:3%;top:10%" }[g.quitPos || "br"];
  const panelCss = () => {
    const im = imgUrlOf(g.panelImage), B = Number(v("panelBorder")) || 0;
    return im ? `border-style:solid;border-width:${px(B)};border-image:url("${im}") ${B} fill / ${px(B)} stretch;` : `background:${v("panel")}${aH(v("panelAlpha"))};`;
  };
  const tileCss = sel => { const im = imgUrlOf(g.tile), B = Number(v("btnBorder")) || 0; if (!im && mgArtUrl(g, "tile")) return `background:${sel || v("btn")};border-style:solid;border-width:${px(18)};border-image:url("${mgArtUrl(g, "tile")}") 18 / ${px(18)} stretch;box-sizing:border-box;`; return im && !sel ? `border-style:solid;border-width:${px(B)};border-image:url("${im}") ${B} fill / ${px(B)} stretch;box-sizing:border-box;` : `background:${sel || v("btn")};`; };
  const pic = (key, w, hh, css, alt) => { const u = mgArtUrl(g, key); stage.append(abs(u ? h("img", { src: u, style: `width:${px(w)};height:${px(hh)}` }) : alt, css)); return !!u; };
  const svg = (w, hh, vb, body, css = "") => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", vb); s.setAttribute("style", `width:${px(w)};height:${px(hh)};display:block;${css}`); s.innerHTML = body; return s; };
  const panel = (kids, css = "") => stage.append(abs(h("div", { style: panelCss() + `padding:${px(28)} ${px(36)};display:flex;flex-direction:column;gap:${px(18)};align-items:center;text-align:center;` }, ...kids), "left:50%;top:54%;transform:translate(-50%,-50%);" + css));
  const bar = (w, hh, p, color, bg = v("display")) => h("div", { style: `width:${px(w)};height:${px(hh)};background:${bg}` }, h("div", { style: `width:${p}%;height:100%;background:${color}` }));
  const S = GH();
  if (kind === "code") panel([T("Код на обороте фото", 24, v("muted")),
    h("div", { style: `background:${v("display")};width:${px(340)};padding:${px(8)}` }, T("4 7 _ _", 48, v("accent"))), T(W("Попыток: %d", 3), 22, v("muted")),
    h("div", { style: `display:grid;grid-template-columns:repeat(3,${px(96)});gap:${px(10)};justify-content:center` },
      ..."123456789←0K".split("").map((d, i) => h("div", { style: btnCss(i === 4) + `;padding:0;height:${px(72)};display:flex;align-items:center;justify-content:center;font-size:${px(34)}` }, d === "K" ? "OK" : d)))]);
  const cards = list => h("div", { style: `display:flex;gap:${px(14)}` }, ...list.map(([t, sub, c, sel]) => h("div", { style: tileCss(sel) + `width:${px(180)};height:${px(220)};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${px(8)}` }, h("div", { style: `width:${px(110)};height:${px(110)};background:#8884` }), T(t, 22, v("text")), sub ? T(sub, 18, c) : null)));
  if (kind === "present") panel([cards([["Ключ"], ["Письмо", "", "", v("sel")], ["Фото"]]), T(W("Это здесь ни при чём."), 24, v("bad"))]);
  if (kind === "gift") panel([cards([["Букет", W("обожает"), v("love")], ["Книга", W("нравится"), v("ok")], ["Гвоздь", W("не нравится"), v("bad")]])]);
  if (kind === "board") {
    const cs = [[0.25, 0.4, "Садовник"], [0.6, 0.35, "Нож"], [0.45, 0.72, "Письмо"]];
    cs.forEach(([x, y, t], i) => stage.append(abs(h("div", { style: `background:${i === 0 ? v("accent") : v("card")};width:${px(GW() * 0.15)};height:${px(S * 0.2)};display:flex;align-items:center;justify-content:center;color:${v("cardText")};font-size:${px(22 * sc)}` }, t), `left:${x * 100}%;top:${y * 100}%;transform:translate(-50%,-50%)`)));
    stage.append(abs(svg(GW(), S, `0 0 ${SW} ${SH}`, `<line x1="${0.25 * SW}" y1="${0.316 * SH}" x2="${0.6 * SW}" y2="${0.266 * SH}" stroke="${v("thread")}" stroke-width="2"/>` + cs.map(([x, y]) => `<rect x="${x * SW - 3}" y="${(y - 0.084) * SH - 3}" width="6" height="6" fill="${v("thread")}"/>`).join("")), "inset:0"));
    right(W("Связей: %d / %d", 1, 2));
  }
  if (kind === "puzzle") {
    const bw = S * 0.72 * 1.5, bh = S * 0.72, u = sceneImg, torn = shown === "torn", order = [0, 1, 5, 3, 4, 2, 6, 8, 7];
    stage.append(abs(h("div", { style: `display:grid;grid-template-columns:repeat(3,1fr);gap:${px(4)};background:${v("display")};width:${px(bw)};height:${px(bh)}` },
      ...order.map((n, i) => torn && (i === 2 || i === 7) ? h("div") : h("div", { style: `background:${u ? `url("${u}") ${n % 3 * 50}% ${Math.floor(n / 3) * 50}%/300% 300%` : `linear-gradient(${n * 40}deg,#4a5a70,#8a6a7a)`};${i === 4 && !torn ? `outline:${px(6)} solid ${v("accent")};outline-offset:-${px(6)}` : ""}` }))), "left:50%;top:54%;transform:translate(-50%,-50%)"));
    if (torn) right(W("Собрано: %d / %d", 7, 9)); else left(W("Время: %d", 42));
  }
  if (kind === "timing") {
    const bw = GW() * 0.55;
    panel([h("div", { style: `position:relative;width:${px(bw)};height:${px(60)};background:${v("display")}` }, h("div", { style: `position:absolute;left:55%;width:15%;top:0;bottom:0;background:${v("ok")}` }), h("div", { style: `position:absolute;left:30%;width:${px(8)};top:-${px(8)};bottom:-${px(8)};background:${v("needle")}` })),
      T(W("Промахов можно: %d", 3), 24, v("muted")), h("div", { style: btnCss(false) }, W("Стоп!"))]);
  }
  if (kind === "qte") { panel([T("→", 150, v("accent"), "line-height:1"), bar(360, 14, 60, v("accent")), T(W("Жмите клавишу на экране"), 22, v("muted"))]); right("2 / 5"); }
  if (kind === "memory") {
    const back = mgArtUrl(g, "cardBack");
    stage.append(abs(h("div", { style: `display:grid;grid-template-columns:repeat(4,${px(130)});gap:${px(14)}` }, ...Array.from({ length: 8 }, (_, i) => { const up = i === 2 || i === 5 || i === 7; return h("div", { style: `height:${px(162)};background:${i === 7 ? v("memOpen") : up ? v("memDone") : back ? `url("${back}") center/100% 100%` : v("btn")};display:flex;align-items:center;justify-content:center;font-size:${px(up ? 74 : 52)};color:${v("accent")}` }, i === 7 ? "🔑" : up ? "🍎" : back ? "" : "?"); })), "left:50%;top:56%;transform:translate(-50%,-50%)"));
    right(W("Пар: %d / %d", 1, 4));
  }
  if (kind === "cipher") {
    const L = (a, c, sel) => h("div", { style: `display:flex;flex-direction:column;align-items:center;gap:${px(2)}` }, T(a, 36, a === "_" ? v("accent") : v("text")), h("div", { style: `width:${px(34)};background:${sel ? v("accent") : v("btn")};font-size:${px(20)};color:${sel ? v("display") : v("muted")}` }, c));
    panel([h("div", { style: `display:flex;gap:${px(4)}` }, L("Н", "Щ"), L("О", "Д"), L("_", "К", true), L("Ь", "Ж")), h("div", { style: `display:grid;grid-template-columns:repeat(11,${px(56)});gap:${px(6)}` }, ..."АБВГДЕЁЖЗИЙ".split("").map((c, i) => h("div", { style: btnCss(i === 3) + `;padding:0;height:${px(52)};display:flex;align-items:center;justify-content:center;font-size:${px(26)}` }, c))),
      h("div", { style: btnCss(false) }, W("Стереть"))]);
  }
  if (kind === "lock") {
    const s = S * 0.56, u = mgUses("lock")[0]?.l.type2, t = uiState.lockPv ||= ["pins", "term"].includes(u) ? u : "wheel";
    if (t === "wheel") {
      pic("lockPlate", s, s, "left:50%;top:47%;transform:translate(-50%,-50%)", h("div", { style: `width:${px(s)};height:${px(s)};border-radius:50%;background:radial-gradient(circle,#0b0c0f 63%,#6b707c 69%)` }));
      pic("lockCore", s, s, "left:50%;top:47%;transform:translate(-50%,-50%) rotate(15deg)", h("div", { style: `width:${px(s * 0.64)};height:${px(s * 0.64)};border-radius:50%;background:radial-gradient(circle,#14100a 14%,#c79a4c 16%)` }));
      pic("lockPick", s, s, "left:50%;top:47%;transform:translate(-50%,-50%) rotate(35deg)", svg(s, s, "0 0 600 600", '<path d="M300 306V150" stroke="#dfe4ee" stroke-width="10"/><rect x="284" y="6" width="32" height="140" rx="8" fill="#7c2f2a"/>'));
      stage.append(abs(bar(s * 0.6, 12, 70, v("accent")), "left:50%;top:80%;transform:translateX(-50%)"));
    } else if (t === "pins") {
      const cw = S * 0.1, bh = S * 0.44;
      stage.append(abs(h("div", { style: `background:${v("metal")};padding:${px(cw * 0.35)};display:flex;gap:${px(cw * 0.33)}` }, ...[0.2, 0.9, 0.5, 0.1].map((p, i) => { const pin = mgArtUrl(g, "lockPin"), sp = mgArtUrl(g, "lockSpring"), top = (1 - p) * 0.42;
        return h("div", { style: `position:relative;width:${px(cw * 1.12)};height:${px(bh)};background:${v("hole")}` },
          h(sp ? "img" : "div", { ...(sp ? { src: sp } : {}), style: `position:absolute;left:25%;width:50%;top:0;height:${top * 100}%;${sp ? "" : "background:repeating-linear-gradient(#aab0bd 0 2px,transparent 2px 6px)"}` }),
          h(pin ? "img" : "div", { ...(pin ? { src: pin } : {}), style: `position:absolute;left:5%;width:90%;top:${top * 100}%;height:42%;${pin ? "" : "background:linear-gradient(90deg,#7a5d2b,#f0d79d 35%,#6e5325);clip-path:polygon(0 0,100% 0,100% 72%,64% 100%,36% 100%,0 72%)"}` }), i === 1 ? h("div", { style: `position:absolute;left:0;right:0;top:0;height:${px(8)};background:${v("ok")}` }) : null); })), "left:50%;top:44%;transform:translate(-50%,-50%)"));
      pic("lockRake", S * 0.9, S * 0.06, "right:46%;top:76%", h("div", { style: `width:${px(S * 0.8)};height:${px(12)};background:#c9cfda` }));
    } else panel([T(W("Введите пароль"), 30, v("accent")), h("div", { style: `display:grid;grid-template-columns:1fr 1fr;gap:${px(8)}` }, ...["СЛОВО", "СЛИВА", "САПОГ", "СЕВЕР"].map((x, i) => h("div", { style: btnCss(i === 1) }, x))), T("САПОГ — " + W("Совпало букв: %d из %d", 1, 5), 24, v("muted"))]);
    if (t !== "term") right(W("Отмычек: %d", 3));
  }
  if (kind === "radio") {
    const w = GW() * 0.6;
    panel([h("div", { style: `position:relative;width:${px(w)};height:${px(S * 0.26)};background:${v("display")}` }, T("104.5", 64, v("accent")), h("div", { style: `position:absolute;left:5%;right:5%;top:62%;border-top:1px solid ${v("muted")}` }), h("div", { style: `position:absolute;left:78%;top:40%;width:${px(6)};height:45%;background:${v("bad")}` })),
      T("Гов#р?т м%як…", 30, v("text")), T(W("Мышь, колесо или ← → — крутить шкалу"), 22, v("muted"))]);
  }
  if (kind === "mash") {
    const s = S * 0.36;
    pic("mashImage", s, s, "left:50%;top:42%;transform:translate(-50%,-50%)", h("div", { style: `width:${px(s)};height:${px(s)};border-radius:50%;background:linear-gradient(#fff,#b9bcc6)` }));
    stage.append(abs(T(W("Жми!"), 54, v("mashText"), "font-weight:600"), "left:50%;top:42%;transform:translate(-50%,-50%)"), abs(bar(GW() * 0.55, S * 0.055, 60, v("accent")), "left:50%;top:74%;transform:translateX(-50%)"),
      abs(T(W("Быстро кликайте мышкой или жмите пробел"), 24, g.sceneText || v("muted"), shade), "left:0;right:0;top:84%;text-align:center"));
  }
  if (kind === "rune") {
    const pts = VNGen.RUNES[0][2], s = S * 0.64, L = q => q.map(p => p.join(",")).join(" "), half = pts.slice(0, Math.round(pts.length * 0.55)), e = half.at(-1);
    const line = (q, c, w) => `<polyline points="${L(q)}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
    stage.append(abs(svg(s, s, "0 0 100 100", line(pts, v("runeEdge"), 5.3) + line(pts, v("runeLine"), 3.1) + line(half, v("accent"), 2.9) + line(half.map(p => [p[0] + 1.5, p[1] - 1]), v("runeTrail"), 0.8) + `<circle cx="${e[0]}" cy="${e[1]}" r="7" fill="${v("accent")}" opacity=".45"/>`, "overflow:visible"), mid),
      abs(T(W("Зажмите кнопку мыши и проведите по знаку"), 24, over, shade), "left:0;right:0;top:88%;text-align:center"));
    right(W("Попыток: %d", 3));
  }
  if (kind === "cook") {
    const card = (t, i, c) => h("div", { style: tileCss(i === 0 ? v("sel") : "") + `width:${px(GW() * 0.085)};height:${px(S * 0.16)};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${px(6)}` }, h("div", { style: `width:${px(60)};height:${px(60)};border-radius:50%;background:${c}` }), T(t, 22, v("text")));
    const board = uiState.cookPv === "chop";
    stage.append(abs(h("div", { style: panelCss() + `padding:${px(14)};display:grid;gap:${px(10)}` }, card("Корень", 0, "#5fa863"), card("Мята", 1, "#c9785a"), card("Роса", 2, "#5b8fd0")), "left:2%;top:48%;transform:translateY(-50%)"));
    if (board) {
      pic("cookBoard", S * 0.7, S * 0.33, "left:50%;top:55%;transform:translate(-50%,-50%)", h("div", { style: `width:${px(S * 0.7)};height:${px(S * 0.33)};background:#c0905a;border:${px(8)} solid #7a5230;border-radius:${px(26)};box-sizing:border-box` }));
      stage.append(abs(h("div", { style: `width:${px(S * 0.2)};height:${px(S * 0.2)};border-radius:50%;background:#5fa863` }), "left:50%;top:55%;transform:translate(-50%,-50%)"), abs(bar(GW() * 0.3, S * 0.026, 40, v("accent")), "left:50%;top:21%;transform:translateX(-50%)"));
      pic("cookKnife", S * 0.09, S * 0.315, "left:46%;top:44%;transform:translate(-50%,-50%)", h("div", { style: `width:${px(S * 0.045)};height:${px(S * 0.3)};background:linear-gradient(#5a3b22 40%,#dfe5ee 40%)` }));
    } else {
      pic("cookPot", S * 0.6, S * 0.56, "left:50%;top:55%;transform:translate(-50%,-50%)", h("div", { style: `width:${px(S * 0.44)};height:${px(S * 0.36)};background:linear-gradient(90deg,#22252e,#565c6b 35%,#191b22);border-radius:12% 12% 48% 48%;border-top:${px(44)} solid ${v("water")};box-sizing:border-box` }));
      // рисованный котёл: жидкость между задним и передним слоем
      if (!imgUrlOf(g.cookPot) && mgArtUrl(g, "cookPot")) stage.append(abs(svg(S * 0.6, S * 0.56, "0 0 600 560", `<ellipse cx="300" cy="167" rx="170" ry="53" fill="${v("water")}"/>`), "left:50%;top:55%;transform:translate(-50%,-50%)"),
        abs(h("img", { src: "mgart/cauldron_front.webp", style: `width:${px(S * 0.6)};height:${px(S * 0.56)}` }), "left:50%;top:55%;transform:translate(-50%,-50%)"));
      stage.append(abs(h("div", { style: `position:relative;width:${px(GW() * 0.3)};height:${px(S * 0.026)};background:${v("display")}` }, h("div", { style: `position:absolute;left:55%;width:25%;top:0;bottom:0;background:${v("zone")}` }), h("div", { style: `position:absolute;left:48%;width:${px(8)};top:-20%;bottom:-20%;background:#fff` })), "left:50%;top:21%;transform:translateX(-50%)"));
    }
    stage.append(abs(h("div", { style: panelCss() + `padding:${px(16)}` }, T(W("Рецепт"), 32, v("accent")), T("1. Положить: Мята", 24, v("ok")), T("2. Нарезать: Корень", 24, v("accent")), T("3. Помешать ×3", 24, v("muted"))), "right:2%;top:19%"),
      abs(h("div", { style: `display:flex;gap:${px(10)}` }, ...["Положить", "Нарезать", "Помешать"].map((t, i) => h("div", { style: btnCss(i === 1 ? true : i === 2 ? "off" : false) }, W(t)))), "left:50%;bottom:4%;transform:translateX(-50%)"));
  }
  if (kind === "roll") {
    const six = uiState.rollPv === "2d6", u = mgArtUrl(g, six ? "die6Image" : "die20"), sz = S * 0.22;
    const die = n => h("div", { style: `position:relative;width:${px(sz)};height:${px(sz)}` }, u ? h("img", { src: u, style: "width:100%;height:100%" }) : six ? svg(sz, sz, "0 0 200 200", `<rect x="14" y="14" width="172" height="172" rx="30" fill="${v("die6")}" stroke="${v("ok")}" stroke-width="8"/>`)
      : svg(sz, sz, "0 0 200 200", `<path d="M100 6 182 53V147L100 194 18 147V53Z" fill="${v("die")}" stroke="${v("ok")}" stroke-width="7"/><path d="M100 44 150 132H50Z" fill="${v("dieMid")}" stroke="${v("ok")}" stroke-width="4"/>`), abs(T(n, six ? sz * 0.32 / sc : sz * 0.24 / sc, six ? v("die6Text") : v("dieText")), "left:0;right:0;top:50%;transform:translateY(-50%);line-height:1"));
    panel([T("Убеждение", 38, v("accent")), T(W("Сложность: %d", 12), 26, v("text")), h("div", { style: `display:flex;gap:${px(16)}` }, ...(six ? [die("5"), die("4")] : [die("15")])), T("Харизма +3", 24, v("ok")), T(W("Успех!"), 40, v("ok")), h("div", { style: btnCss(false) }, W("Бросить"))], "top:48%");
  }
  if (onScene) {
    const box = (x, y, w, hh, done) => stage.append(abs(h("div", { style: `background:${done ? v("ok") + "50" : v("spot") + "22"};border:1px dashed ${done ? v("ok") : v("spot") + "88"};box-sizing:border-box` }), `left:${x}%;top:${y}%;width:${w}%;height:${hh}%`));
    if (kind !== "stalk") { box(14, 40, 14, 22, true); box(55, 52, 12, 18, false); }
    if (kind === "find") { left(W("Время: %d", 42)); stage.append(abs(h("div", { style: `display:flex;gap:${px(24)};background:${v("plate")}b0;padding:${px(8)} ${px(20)}` }, T("Кресло", 26, v("ok"), "text-decoration:line-through"), T("Костёр", 26, v("text")), T("Люстра", 26, v("text"))), "bottom:4%;left:50%;transform:translateX(-50%)")); }
    else if (kind === "stalk") {
      const seen = uiState.stalkPv === "face", own = mgArtUrl(g, seen ? "stalkFace" : "stalkBack"), fh = S * 0.55;
      stage.append(abs(own ? h("img", { src: own, style: `height:${px(fh)};display:block` }) : svg(fh * 300 / 760, fh, "0 0 300 760", VNGen.STALK_ART[seen ? "face" : "back"]), "left:50%;bottom:22%;transform:translateX(-50%)"),
        abs(T(seen ? "!" : "?", S * 0.08 / sc, v(seen ? "bad" : "accent"), shade), "left:0;right:0;top:12%;text-align:center"));
      if (seen) stage.append(abs(h("div", { style: `background:${v("bad")}1c` }), "inset:0"));
      stage.append(abs(h("div", { style: `position:relative;width:${px(GW() * 0.5)};height:${px(S * 0.022)};background:${v("display")};border:${px(4)} solid ${v("display")}` }, h("div", { style: `width:45%;height:100%;background:${v("accent")}` }), h("div", { style: `position:absolute;left:60%;top:${px(-8)};bottom:${px(-8)};width:${px(8)};background:${v("text")}` })), "left:50%;top:84%;transform:translateX(-50%)"),
        abs(h("div", { style: `background:${v("plate")}b0;padding:${px(10)} ${px(22)}` }, T(W("Не попадайтесь на глаза и не отставайте"), 24, v("text"))), "bottom:4%;left:50%;transform:translateX(-50%)"));
      right(W("Попались: %d / %d", 1, 2));
    }
    else if (kind === "touch") stage.append(abs(h("div", { style: `background:${v("plate")}c8;padding:${px(14)} ${px(26)}` }, T("Имя", 26, v("accent")), T(W("Пока нельзя"), 28, v("bad"))), "bottom:4%;left:50%;transform:translateX(-50%)"));
    else {
      right(W("Осмотрено: %d / %d", 1, 2));
      stage.append(abs(h("div", { style: `background:${v("plate")}c8;padding:${px(14)} ${px(26)}` }, T("Пусто. Только пыль.", 28, v("text"))), "bottom:4%;left:50%;transform:translateX(-50%)"));
    }
  }
  if (kind !== "roll") stage.append(abs(h("div", { style: btnCss(false) }, kind === "gift" ? W("Не дарить") : kind === "search" ? String(g.finish || "").trim() || VNGen.MG_DEFAULTS.finish : String(g.quit || "").trim() || "Уйти"), kind === "gift" ? "right:3%;bottom:4%" : QP));
  // у некоторых игр несколько экранов — их видно по очереди
  const more = { lock: ["lockPv", [["wheel", "круговой"], ["pins", "штифты"], ["term", "компьютер"]]], cook: ["cookPv", [["pot", "котёл"], ["chop", "нарезка"]]], roll: ["rollPv", [["d20", "d20"], ["2d6", "2d6"]]], stalk: ["stalkPv", [["back", "спиной"], ["face", "обернулась"]]] }[kind];
  return h("div", {}, seg, more ? h("div", { class: "seg", style: "margin:4px 0 8px" }, ...more[1].map(([id, t], i) => h("button", { class: (uiState[more[0]] || more[1][0][0]) === id ? "on" : "", onclick: () => { uiState[more[0]] = id; renderUI(); } }, t))) : null, stage);
}
