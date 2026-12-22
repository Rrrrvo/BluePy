// ---- рисование знака, рецепт, проверка навыка, подарки: настройки ----
const grid3 = (...f) => h("div", { class: "grid-fields", style: "grid-template-columns:1fr 1fr 1fr" }, ...f);
const grid2f = (...f) => h("div", { class: "grid-fields", style: "grid-template-columns:minmax(0,1fr) minmax(0,1fr)" }, ...f);
const selOf = (o, key, list, after = true) => h("select", { onchange: e => { o[key] = e.target.value; changed(after); } }, ...list.map(([v, t]) => h("option", { value: v, selected: String(o[key] || list[0][0]) === String(v) }, t)));
const segOf = (o, key, list) => h("div", { class: "seg wrap" }, ...list.map(([v, t]) => h("button", { class: (o[key] || list[0][0]) === v ? "on" : "", onclick: () => { o[key] = v; changed(true); } }, t)));

// ---------- рисование знака ----------
function runeSvg(pts, cls = "") {
  const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "polyline");
  s.setAttribute("viewBox", "-6 -6 112 112"); s.setAttribute("class", "rn-svg " + cls);
  p.setAttribute("points", pts.map(q => q.join(",")).join(" ")); s.append(p);
  if (pts.length) { const c = document.createElementNS(NS, "circle"); c.setAttribute("cx", pts[0][0]); c.setAttribute("cy", pts[0][1]); c.setAttribute("r", 5); s.append(c); }
  return s;
}
let runeTool = "free";
function runePad(l) {
  l.pts ||= [];
  const pad = h("div", { class: "rn-pad", title: "Жёлтая точка — отсюда игрок начнёт" });
  const draw = () => { pad.innerHTML = ""; pad.append(runeSvg(l.pts)); };
  const at = e => { const r = pad.getBoundingClientRect(), f = (v, a, w) => Math.round(Math.max(0, Math.min(100, (v - a) / w * 112 - 6)) * 10) / 10; return [f(e.clientX, r.left, r.width), f(e.clientY, r.top, r.height)]; };
  pad.addEventListener("mousedown", e => {
    if (e.button !== 0) return;
    e.preventDefault();
    if (runeTool === "pen") { l.pts.push(at(e)); return changed(true); }
    const was = l.pts; l.pts = [at(e)]; draw();
    const move = ev => { const p = at(ev), q = l.pts.at(-1); if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.8) { l.pts.push(p); draw(); } };
    const up = () => {
      window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up);
      const len = l.pts.reduce((a, q, i) => i ? a + Math.hypot(q[0] - l.pts[i - 1][0], q[1] - l.pts[i - 1][1]) : 0, 0);
      l.pts = len > 15 ? zoneSimplify(l.pts, 0.6) : was; // случайный щелчок рисунок не стирает
      changed(true);
    };
    window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
  });
  draw();
  return h("div", {},
    h("div", { class: "row" }, h("div", { class: "seg" }, ...[["free", "от руки"], ["pen", "по точкам"]].map(([v, t]) => h("button", { class: runeTool === v ? "on" : "", onclick: () => { runeTool = v; changed(true); } }, t))),
      h("button", { class: "mini fixed", disabled: !l.pts.length, title: "Убрать последнюю точку", onclick: () => { l.pts.pop(); changed(true); } }, "↶ точка"),
      h("button", { class: "mini fixed danger", disabled: !l.pts.length, onclick: () => { l.pts = []; changed(true); } }, "Стереть")),
    pad,
    h("div", { class: "muted", style: "font-size:11px" }, runeTool === "pen" ? "Щёлкайте по полю — точки соединятся прямыми." : "Нарисуйте знак одним движением, не отпуская кнопку. Новый рисунок заменит старый."));
}
function runeFields(l) {
  const own = l.shape === "own", cur = own ? "own" : VNGen.RUNES.some(r => r[0] === l.shape) ? l.shape : VNGen.RUNES[0][0];
  return [
    h("div", { class: "field-label" }, "Знак"),
    h("div", { class: "rn-shapes" }, ...VNGen.RUNES.map(([id, name, pts]) => h("button", { class: cur === id ? "on" : "", title: name, onclick: () => { l.shape = id; changed(true); } }, runeSvg(pts), h("small", {}, name))),
      h("button", { class: own ? "on" : "", title: "Нарисовать самому", onclick: () => { l.shape = "own"; changed(true); } }, (l.pts || []).length > 1 ? runeSvg(l.pts) : h("span", { class: "rn-plus" }, "✎"), h("small", {}, "Свой знак"))),
    own ? runePad(l) : null,
    hardSeg(l, [{ tol: 8, score: 60, tries: 5 }, { tol: 5, score: 70, tries: 3 }, { tol: 3.5, score: 85, tries: 2 }]),
    grid3(numF(l, "tol", "Отклонение, %", "5", { min: "1", max: "20", step: "0.5", title: "Насколько можно отойти от линии. Меньше — труднее" }), numF(l, "score", "Нужна точность, %", "70", { min: "1", max: "100" }),
      numF(l, "tries", "Попыток", "3", { title: "0 — сколько угодно" }), numF(l, "limit", "Время, с", "без лимита")),
    chkF(l, "byHeart", "по памяти: знак покажут и спрячут"),
    l.byHeart ? grid3(numF(l, "memory", "Показать на, с", "3", { min: "0.5", step: "0.5" })) : null,
    ...needBlock(l, "🔑 Условие: герой уже выучил заклинание", "напр. Вы ещё не знаете этого заклинания."), soundF(l), mgBgField(l),
    mgNote("Игрок зажимает кнопку мыши на горящей точке и ведёт по контуру — за курсором летят искры, пройденное загорается. В конце видно точность в процентах; она остаётся в переменной vne_score. Урок магии, подпись, рисунок, шрам на карте."),
  ];
}

// ---------- рецепт ----------
const cookSample = l => {
  const id = () => uid("ig"), [a, b, c] = [id(), id(), id()];
  l.ings = [{ id: a, name: "Корень", img: "", item: "" }, { id: b, name: "Мята", img: "", item: "" }, { id: c, name: "Роса", img: "", item: "" }, { id: id(), name: "Соль", img: "", item: "" }];
  l.steps = [{ act: "pour", ing: c }, { act: "chop", ing: a, n: "5" }, { act: "stir", n: "3", dir: "cw" }, { act: "add", ing: b }, { act: "heat", n: "4" }];
  if (!l.title) l.title = "Сонное зелье";
};
function cookFields(l) {
  l.ings ||= []; l.steps ||= [];
  const itemsOn = moduleOn("items") && P.items.length, ings = VNGen.cookIngs(l, P.items), A = VNGen.COOK_ACTS;
  const used = id => l.steps.some(s => s.ing === id && A.find(a => a[0] === s.act)?.[2]);
  const move = (i, d) => { const [x] = l.steps.splice(i, 1); l.steps.splice(i + d, 0, x); changed(true); };
  return [
    !l.steps.length && !l.ings.length ? h("button", { class: "primary", onclick: () => { cookSample(l); changed(true); } }, "Заполнить примером: сонное зелье") : null,
    h("label", { class: "field-label" }, "Посуда", segOf(l, "theme", [["cauldron", "Котёл"], ["pot", "Кастрюля"], ["glass", "Стакан"]])),
    h("label", { class: "row" }, h("input", { type: "color", class: "fixed", style: "width:44px;flex:none", value: l.color || "#6fd19a", oninput: e => { l.color = e.target.value; changed(false); } }), h("span", { class: "muted" }, "цвет готового")),
    h("div", { class: "mg-sep" }, "Продукты на полке"),
    ...l.ings.map((q, i) => h("div", { class: "z-row" },
      h("div", { class: "z-head" }, h("b", {}, String(i + 1)), inp(q, "name", { placeholder: ings[i].it ? ings[i].it.name : "напр. Корень", onchange: () => changed(true) }),
        used(q.id) ? null : h("span", { class: "muted fixed", style: "font-size:11px", title: "Лежит на полке, чтобы запутать игрока" }, "лишний"),
        h("button", { class: "mini fixed danger", title: "Убрать с полки", onclick: () => { l.ings.splice(i, 1); for (const s of l.steps) if (s.ing === q.id) s.ing = ""; changed(true); } }, "✕")),
      h("div", { class: "row" }, ...imageField(q, "img", ings[i].it?.icon ? "иконка предмета" : "картинка (необяз.)", stem => imgWord(stem), "sprite", true)),
      itemsOn ? h("select", { title: "Предмет потратится, когда игрок использует его в рецепте", onchange: e => { q.item = e.target.value; changed(true); } }, h("option", { value: "" }, "есть всегда, сумка не нужна"), ...P.items.map(x => h("option", { value: x.id, selected: x.id === q.item }, "из сумки: " + x.name))) : null)),
    h("button", { class: "mini", onclick: () => { l.ings.push({ id: uid("ig"), name: "", img: "", item: "" }); changed(true); } }, "+ продукт"),
    h("div", { class: "mg-sep" }, "Рецепт по шагам"),
    ...l.steps.map((s, i) => {
      const a = A.find(x => x[0] === s.act) || A[0];
      return h("div", { class: "z-row" },
        h("div", { class: "row" }, h("b", { class: "fixed", style: "color:#ffd27a" }, `${i + 1}.`), selOf(s, "act", A.map(x => [x[0], x[1]])),
          a[2] ? h("select", { class: ings.some(q => q.id === s.ing) ? "" : "bad", onchange: e => { s.ing = e.target.value; changed(true); } }, h("option", { value: "" }, "— что? —"), ...ings.map(q => h("option", { value: q.id, selected: q.id === s.ing }, q.name))) : null,
          a[0] === "stir" ? selOf(s, "dir", [["", "в любую сторону"], ["cw", "по часовой"], ["ccw", "против часовой"]]) : null,
          a[3] ? inp(s, "n", { type: "number", min: "1", max: "60", class: "stat-val fixed", style: "width:56px", placeholder: String(a[4]), title: a[3], onchange: () => changed(true) }) : null),
        h("div", { class: "row" }, inp(s, "text", { placeholder: VNGen.cookText({ ...s, text: "" }, ings), title: "Как шаг записан в рецепте. Пусто — напишется само" }),
          h("button", { class: "mini fixed", disabled: !i, title: "Выше", onclick: () => move(i, -1) }, "↑"), h("button", { class: "mini fixed", disabled: i === l.steps.length - 1, title: "Ниже", onclick: () => move(i, 1) }, "↓"),
          h("button", { class: "mini fixed danger", title: "Удалить шаг", onclick: () => { l.steps.splice(i, 1); changed(true); } }, "✕")));
    }),
    h("div", { class: "row z-act" }, ...A.map(a => h("button", { class: "mini fixed", onclick: () => { l.steps.push({ act: a[0], ing: a[2] ? l.ings.find(q => !used(q.id))?.id || l.ings[0]?.id || "" : "", n: a[4] ? String(a[4]) : "", dir: "" }); changed(true); } }, "+ " + a[1].toLowerCase()))),
    h("div", { class: "mg-sep" }, "Как играть"),
    h("label", { class: "field-label" }, "Видит ли игрок рецепт", segOf(l, "guide", [["list", "всегда на экране"], ["book", "по кнопке"], ["none", "нет — помнит сам"]])),
    l.guide === "none" ? h("div", { class: "muted", style: "font-size:11px" }, "Рецепт спрячьте в сюжете: в книге, записке, реплике.") : h("label", { class: "field-label" }, "Запись над рецептом (необяз.)", inp(l, "note", { placeholder: "напр. Из бабушкиной тетради" })),
    grid3(numF(l, "mistakes", "Ошибок можно", "сколько угодно", { title: "Взял не то или сделал не то. Больше — проигрыш" }), numF(l, "score", "Качество от, %", "любое", { max: "100", title: "Качество падает, если резать мимо, перелить, перегреть" }), numF(l, "limit", "Время, с", "без лимита")),
    chkF(l, "allTools", "показать все шесть действий, даже лишние"),
    ...needBlock(l, "🔑 Условие: например, есть кухня", "напр. Не хватает продуктов."), soundF(l), mgBgField(l),
    mgNote("Игрок берёт продукт с полки и выбирает действие по рецепту. Резать — щёлкать, когда нож над чертой; толочь — водить вверх-вниз; мешать — по кругу; лить и греть — держать кнопку и вовремя отпустить. Качество остаётся в переменной vne_score."),
  ];
}

// ---------- проверка навыка ----------
const rollDc = r => String(r.dc ?? "").trim() !== "" ? Math.round(Number(r.dc) || 0) : { pct: 50, "2d6": 8 }[r.die] || 12;
const rollNew = () => ({ id: uid("rl"), name: "", die: "d20", dc: "12", stat: P.stats.find(s => !s.owner && !(P.shops || []).some(x => x.currency === s.id))?.id || "", how: "raw", mods: [], adv: "", crit: true });
// шанс при известной прибавке — та же арифметика, что в игре
function rollChance(r, plus) {
  const die = r.die || "d20", dc = rollDc(r), crit = r.crit !== false, f = [];
  if (die === "pct") for (let i = 1; i <= 100; i++) f.push(crit && i <= 5 ? 1 : crit && i > 95 ? 0 : i <= dc + plus);
  else if (die === "2d6") { for (let a = 1; a < 7; a++) for (let b = 1; b < 7; b++) f.push(crit && a + b === 12 ? 1 : crit && a + b === 2 ? 0 : a + b + plus >= dc); }
  else for (let i = 1; i <= 20; i++) f.push(crit && i === 20 ? 1 : crit && i === 1 ? 0 : i + plus >= dc);
  const p = f.filter(Boolean).length / f.length;
  return Math.round((r.adv === "adv" ? 1 - (1 - p) ** 2 : r.adv === "dis" ? p * p : p) * 100);
}
const rollPlus = (r, v) => r.how === "dnd" ? Math.floor((v - 10) / 2) : r.how === "ten" ? Math.floor(v / 10) : Math.trunc(v);
function rollFields(r, inOption = false) {
  r.mods ||= [];
  const st = P.stats.find(s => s.id === r.stat), pct = r.die === "pct", start = st ? rollPlus(r, Number(st.value) || 0) : 0, all = r.mods.reduce((a, m) => a + Math.max(0, Number(m.n) || 0), 0);
  const re = { onchange: () => changed(true) };
  const c0 = rollChance(r, start);
  return [
    h("label", { class: "field-label" }, "Что проверяем", inp(r, "name", { placeholder: "напр. Убеждение" })),
    h("label", { class: "field-label" }, "Кубик", segOf(r, "die", VNGen.ROLL_DICE)),
    grid2f(h("label", { title: pct ? "Шанс без прибавок" : "Бросок и прибавки вместе должны быть не меньше" }, pct ? "Шанс, %" : "Сложность", inp(r, "dc", { type: "number", placeholder: String(rollDc({ die: r.die })), ...re })),
      h("label", {}, "Кубиков", selOf(r, "adv", [["", "один бросок"], ["adv", "преимущество: лучший из двух"], ["dis", "помеха: худший из двух"]]))),
    P.stats.length ? grid2f(h("label", {}, "Прибавка от стата", h("select", { onchange: e => { r.stat = e.target.value; changed(true); } }, h("option", { value: "" }, "— нет —"), ...P.stats.map(s => h("option", { value: s.id, selected: s.id === r.stat }, s.name || s.var)))),
      r.stat ? h("label", {}, "Как считать", selOf(r, "how", VNGen.ROLL_HOW)) : h("span")) : h("div", { class: "muted", style: "font-size:11px" }, "Создайте стат (сила, харизма…) — он будет прибавляться к броску."),
    ...r.mods.map((m, i) => h("div", { class: "z-row" }, h("div", { class: "row" }, inp(m, "name", { placeholder: "за что, напр. красивый букет" }), inp(m, "n", { type: "number", class: "stat-val", placeholder: "+2", ...re }),
        h("button", { class: "mini fixed danger", title: "Удалить", onclick: () => { r.mods.splice(i, 1); changed(true); } }, "✕")),
      h("div", { class: "z-need" }, ...ifEditor(m.need ||= { conds: [{ what: "day", op: ">=", val: "1" }], join: "and" }, { branches: false, note: " — прибавка действует" })))),
    h("button", { class: "mini", title: "Предмет, отношения, знание, часть дня — всё, что помогает или мешает", onclick: () => { r.mods.push({ name: "", n: "2", need: { conds: [{ what: moduleOn("items") && P.items[0] ? "i:" + P.items[0].id : "day", op: ">=", val: "1" }], join: "and" } }); changed(true); } }, "+ прибавка по условию"),
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: r.crit !== false, onchange: e => { r.crit = e.target.checked; changed(true); } }),
      h("span", {}, pct ? " критические: 1–5 — всегда успех, 96–100 — всегда провал" : r.die === "2d6" ? " критические: 12 — всегда успех, 2 — всегда провал" : " критические: 20 — всегда успех, 1 — всегда провал")),
    h("div", { class: c0 === 0 || c0 === 100 ? "mg-warn" : "muted", style: "font-size:12px" }, "🎲 Шанс ", st ? `в начале игры (${st.name || st.var} = ${st.value || 0})` : "без прибавок", ": ", h("b", {}, c0 + "%"), all ? `, со всеми прибавками — ${rollChance(r, start + all)}%` : ""),
    soundF(r),
    inOption ? null : mgBgField(r),
  ];
}
function rollLineEditor(l) {
  l.id ||= uid("rl");
  return [...rollFields(l),
    h("div", { class: "mg-sep" }, "Результат"),
    grid2f(h("label", {}, "✔ Успех →", sceneSelect(l, "win", "— продолжить сцену —")), h("label", {}, "✘ Провал →", sceneSelect(l, "lose", "— продолжить сцену —"))),
    grid2f(h("label", {}, "Сказать при успехе", inp(l, "okSay", { class: "spell", placeholder: "Страж отходит в сторону." })), h("label", {}, "Сказать при провале", inp(l, "noSay", { class: "spell", placeholder: "Он вам не верит." }))),
    l.crit !== false ? h("details", { class: "z-more", open: !!(l.critWin || l.critLose) }, h("summary", {}, "Отдельные сцены для критических"),
      grid2f(h("label", {}, "✨ Крит. успех →", sceneSelect(l, "critWin", "— как успех —")), h("label", {}, "💀 Крит. провал →", sceneSelect(l, "critLose", "— как провал —")))) : null,
    h("div", { class: "muted", style: "font-size:11px" }, "Игрок видит сложность, свои прибавки и шанс, сам бросает кубик. Итог — в ", h("code", {}, "vne_won"), ", число на кубике — в ", h("code", {}, "vne_roll"), ". Проверку можно поставить и прямо на вариант в команде «Выбор».")];
}
// проверка на варианте выбора
function rollOption(o) {
  const r = o.roll;
  return [
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!r, onchange: e => {
      if (e.target.checked) o.roll = o._roll || rollNew(); else { o._roll = o.roll; delete o.roll; }
      changed(true);
    } }), " 🎲 проверка навыка"),
    r ? h("div", { class: "z-need" }, ...rollFields(r, true),
      h("label", { class: "field-label" }, "✘ Провал →", sceneSelect(o, "failTo", "— продолжить сцену —")),
      h("label", { class: "chk" }, h("input", { type: "checkbox", checked: r.show !== false, onchange: e => { r.show = e.target.checked; changed(false); } }), " показать шанс рядом с вариантом"),
      h("label", { class: "chk", title: "Если игра вернётся к этому выбору, варианта в нём уже не будет" }, h("input", { type: "checkbox", checked: !!r.once, onchange: e => { r.once = e.target.checked; changed(false); } }), " провалил — вариант больше не появится")) : null];
}

// ---------- подарки ----------
const giftOn = c => !!c?.gifts;
function giftLineEditor(l) {
  if (!moduleOn("items") || !P.items.length) return [h("div", { class: "muted" }, "Дарят предметы из сумки. Включите модуль «Предметы» и создайте хотя бы один."), h("button", { onclick: () => setView("items") }, "Открыть «Предметы» →")];
  l.to ||= {};
  const c = P.characters.find(x => x.id === l.char);
  return [
    h("label", { class: "field-label" }, "Кому", h("select", { class: c ? "" : "bad", onchange: e => { l.char = e.target.value; changed(true); } }, h("option", { value: "" }, "— персонаж —"), ...P.characters.map(x => h("option", { value: x.id, selected: x.id === l.char }, x.name || x.var)))),
    c ? h("button", { class: "mini", onclick: () => { charsState.sel = c.id; charsState.tab = "gifts"; setView("chars"); } }, `🎁 Что любит ${c.name || c.var} →`) : null,
    c && !giftOn(c) ? h("div", { class: "muted", style: "font-size:11px" }, "Вкусы ещё не настроены: на любой подарок будет один вежливый ответ.") : null,
    h("label", { class: "field-label" }, "Заголовок окна (необяз.)", inp(l, "title", { placeholder: c ? "Подарок: " + (c.name || c.var) : "Подарок" })),
    h("details", { class: "z-more", open: Object.values(l.to).some(Boolean) }, h("summary", {}, "Куда идёт история"),
      h("div", { class: "grid-fields", style: "grid-template-columns:minmax(0,1fr) minmax(0,1fr)" },
        ...[...VNGen.GIFT_DEGS.map(d => [d[0], GIFT_ICON[d[0]] + " " + d[1]]), ["none", "↩ не подарил"]].map(([k, t]) => h("label", {}, t + " →", sceneSelect(l.to, k, "— продолжить сцену —"))))),
    h("div", { class: "muted", style: "font-size:11px" }, "Игрок выбирает предмет из сумки, персонаж отвечает, отношения меняются. Что подарили — в ", h("code", {}, "vne_gi"), ", как понравилось — в ", h("code", {}, "vne_gd"), ".")];
}
const GIFT_ICON = { love: "❤", like: "🙂", ok: "😐", bad: "👎", no: "🚫" };
function giftsBlock(c) {
  const re = () => { changed(true); renderChars(); };
  if (!moduleOn("items") || !P.items.length) return h("div", {}, h("p", { class: "muted" }, "Дарят предметы из сумки игрока. Сначала включите модуль «Предметы и магазины» и создайте предметы: букет, книгу, конфеты…"), h("button", { onclick: () => setView("items") }, "Открыть «Предметы» →"));
  if (!c.gifts) return h("div", {}, h("p", { class: "muted" }, `Отметьте, что ${c.name || "персонаж"} любит, а что нет — и игрок сможет дарить предметы из сумки.`),
    h("button", { class: "primary", onclick: () => { c.gifts = { stat: P.stats.find(s => s.owner === c.id)?.id || "", day: "1", vals: {}, say: {}, emo: {}, items: {} }; re(); } }, "Настроить подарки"));
  const G = c.gifts; G.vals ||= {}; G.say ||= {}; G.emo ||= {}; G.items ||= {};
  const emos = charImages(c).filter(i => i.emo && !liveFrameOf(i.emo)).map(i => i.emo);
  const emoSel = k => emos.length ? h("select", { class: "fixed", style: "width:120px", title: "Эмоция в ответе", onchange: e => { G.emo[k] = e.target.value; changed(false); } }, h("option", { value: "" }, "эмоция…"), ...emos.map(x => h("option", { value: x, selected: x === G.emo[k] }, x))) : null;
  const uses = P.scenes.some(s => s.lines.some(l => l.type === "gift" && l.char === c.id));
  return h("div", { class: "gifts" },
    h("div", { class: "grid2" },
      h("label", {}, "Что растёт от подарков", h("select", { onchange: e => { G.stat = e.target.value; re(); } }, h("option", { value: "" }, "— ничего, только ответ —"), ...P.stats.map(s => h("option", { value: s.id, selected: s.id === G.stat }, s.name || s.var)))),
      h("label", {}, "Подарков в день", inp(G, "day", { type: "number", min: "0", placeholder: "сколько угодно" }))),
    !P.stats.some(s => s.owner === c.id) ? h("p", { class: "hint" }, "Отношений с этим персонажем пока нет — их можно добавить во вкладке «💞 Отношения».") : null,
    h("h3", {}, "Вкусы"),
    h("div", {}, ...P.items.filter(it => it.gift !== false).map(it => {
      const q = G.items[it.id] || {}, set = v => { G.items[it.id] = { ...q, ...v }; };
      return h("div", { class: "z-row gift-row" }, h("div", { class: "fixed" }, itemIcon(it)), h("b", {}, it.name || it.var),
        h("select", { onchange: e => { set({ deg: e.target.value }); re(); } }, ...VNGen.GIFT_DEGS.map(d => h("option", { value: d[0], selected: (q.deg || "ok") === d[0] }, `${GIFT_ICON[d[0]]} ${d[1]}`))),
        h("input", { class: "spell", value: q.say || "", placeholder: "свой ответ на этот подарок (необяз.)", oninput: e => { set({ say: e.target.value }); q.say = e.target.value; changed(false); } }));
    })),
    h("p", { class: "hint" }, "Ключи и важные вещи от случайного подарка можно закрыть: «Мир → Предметы», галочка «Можно дарить»."),
    h("h3", {}, "Ответы"),
    ...[...VNGen.GIFT_DEGS, ["full", "хватит на сегодня", null, "Хватит на сегодня подарков, правда!"]].map(([k, t, v, say]) => h("div", { class: "z-row" },
      h("div", { class: "row" }, h("span", {}, `${GIFT_ICON[k] || "⏳"} ${t}`),
        !G.stat || v == null ? null : k === "no" ? h("span", { class: "fixed muted", style: "font-size:11px" }, "вернёт предмет") : inp(G.vals, k, { type: "number", class: "stat-val fixed", style: "width:64px", title: "Насколько изменится стат", placeholder: (v > 0 ? "+" : "") + v }),
        emoSel(k)),
      k === "full" ? inp(G, "fullSay", { class: "spell", placeholder: say }) : inp(G.say, k, { class: "spell", placeholder: say }))),
    h("p", { class: uses ? "hint" : "mg-warn" }, uses ? "Подарить можно в сценах с командой «Подарок»." : "Чтобы игрок мог подарить, добавьте в сцену команду «Подарок» (+ ещё → Предметы и магазин). Удобно вариантом в разговоре."),
    h("button", { class: "mini danger", onclick: () => { if (!confirm("Убрать настройки подарков у этого персонажа?")) return; delete c.gifts; re(); } }, "Убрать подарки"));
}
