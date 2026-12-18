"use strict";
// ================= бои и способности (модуль «battle») =================

const battleState = { tab: localStorage.getItem("vne_bttab") || "hero" };
function battleData() {
  P.battle ||= {};
  const B = P.battle;
  B.hero ||= {}; B.enemies ||= []; B.skills ||= []; B.look ||= {};
  for (const k of ["hp", "mp", "atk", "def"]) B.hero[k] ||= { stat: "", val: VNGen.BATTLE_HERO_DEFAULTS[k].val };
  B.look.labels ||= {};
  return B;
}
const BT_PARAMS = [["hp", "Здоровье", "Сколько ударов герой выдержит. Если привязать к стату — здоровье сохраняется между боями (лечите едой, сном, командой «Стат»)."],
  ["mp", "Энергия", "Тратится на способности. 0 — у героя нет способностей в бою."],
  ["atk", "Атака", "Сила обычного удара. Привяжите к стату «Сила» — и герой будет расти, когда стат растёт."],
  ["def", "Защита", "Вычитается из каждого удара по герою."]];

function newEnemy() {
  const B = battleData(), n = B.enemies.length + 1;
  const e = { id: uid("en"), var: "enemy" + n, name: "Враг " + n, image: "", hp: 50, atk: 8, def: 1, skill: "", chance: 25 };
  B.enemies.push(e);
  return e;
}
function newSkill() {
  const B = battleData(), n = B.skills.length + 1;
  const x = { id: uid("sk"), var: "skill" + n, name: "Способность " + n, kind: "dmg", power: 25, cost: 10, desc: "", start: true };
  B.skills.push(x);
  return x;
}
function enemyUsage(id) {
  let n = 0;
  for (const s of P.scenes) for (const l of s.lines) if (l.type === "battle" && (l.foes || []).includes(id)) n++;
  return n;
}
function skillUsage(id) {
  let n = 0;
  for (const s of P.scenes) for (const l of s.lines) if (l.type === "skill" && l.skill === id) n++;
  for (const e of battleData().enemies) if (e.skill === id) n++;
  return n;
}
// числа героя для оценки: стат — его начальное значение
function heroNums() {
  const H = battleData().hero, out = {};
  for (const [k] of BT_PARAMS) {
    const c = H[k] || {}, st = P.stats.find(s => s.id === c.stat);
    out[k] = st ? Number(st.value) || 0 : Number(c.val ?? VNGen.BATTLE_HERO_DEFAULTS[k].val) || 0;
    if (k === "hp" && st && String(st.max ?? "").trim() !== "") out.hpMax = Number(st.max) || out.hp;
  }
  out.hpMax ||= out.hp;
  out.hp = Math.max(1, out.hp);
  return out;
}
// грубая оценка боя «в среднем»: герой бьёт обычной атакой по очереди, враги отвечают
function btBalance(foes) {
  const hn = heroNums();
  const fs = foes.map(e => ({ hp: Math.max(1, Number(e.hp) || 1), atk: Number(e.atk) || 0, def: Number(e.def) || 0 }));
  if (!fs.length) return null;
  let hp = hn.hp, round = 0;
  while (round < 99) {
    round++;
    const t = fs.find(f => f.hp > 0);
    t.hp -= Math.max(1, hn.atk - t.def);
    if (!fs.some(f => f.hp > 0)) return { win: true, round, hp, max: hn.hp };
    for (const f of fs) if (f.hp > 0) hp -= Math.max(1, f.atk - hn.def);
    if (hp <= 0) return { win: false, round, hp: 0, max: hn.hp };
  }
  return { win: false, round, hp, max: hn.hp, long: true };
}
function balanceNote(foes) {
  const r = btBalance(foes);
  if (!r) return null;
  const ok = r.win && r.hp / r.max > 0.6, mid = r.win && r.hp / r.max > 0.25;
  const txt = r.long ? "Бой очень долгий: за 99 ходов никто не победил — герой и враги почти не ранят друг друга."
    : r.win ? `Герой побеждает примерно за ${r.round} ход(а), остаётся ~${Math.round(r.hp)} из ${r.max} здоровья — ${ok ? "лёгкий бой" : mid ? "средний бой" : "тяжёлый бой"}.`
    : `Герой проигрывает примерно на ${r.round}-м ходу. Сделайте врагов слабее или героя сильнее, дайте зелья или способности.`;
  return h("div", { class: "bt-balance " + (ok ? "easy" : mid ? "mid" : "hard") }, "⚖ ", txt,
    h("span", { class: "muted" }, " Оценка без способностей, предметов и удачи."));
}

function renderBattle() {
  const root = $("#view-battle");
  root.innerHTML = "";
  const B = battleData();
  const tab = ["hero", "enemies", "skills", "look"].includes(battleState.tab) ? battleState.tab : "hero";
  const preview = h("div", { class: "ui-preview" });
  const redraw = () => { preview.innerHTML = ""; preview.append(battlePreview(B.enemies.slice(0, 3))); };
  const tabs = h("div", { class: "subtabs" }, ...[["hero", "Герой"], ["enemies", `Враги (${B.enemies.length})`], ["skills", `Способности (${B.skills.length})`], ["look", "Вид боя"]].map(([k, t]) =>
    h("button", { class: k === tab ? "on" : "", onclick: () => { battleState.tab = k; localStorage.setItem("vne_bttab", k); renderBattle(); } }, t)));
  const form = tab === "enemies" ? enemiesSection(redraw) : tab === "skills" ? skillsSection() : tab === "look" ? battleLookSection(redraw) : heroSection(redraw);
  root.append(h("div", { class: "ui-forms" }, tabs, form),
    h("section", { class: "v-form ui-right" }, h("h2", {}, "Превью"), preview,
      h("p", { class: "hint" }, "Так примерно выглядит бой с первыми врагами из списка. Точный вид — поставьте команду «Бой» в сцену и нажмите «▶ Запустить сцену»."),
      h("div", { class: "help" }, h("b", {}, "Как устроен бой"), h("ul", {},
        h("li", {}, "Создайте врагов и способности здесь, потом в сцене: «+ Команда» → «Бой». Там выбираются враги, вид боя, награда и куда идти после победы, поражения и побега."),
        h("li", {}, h("b", {}, "Пошаговый"), " — игрок выбирает «Атака», «Способности», «Предметы», «Защита», «Сбежать»; враги отвечают по очереди."),
        h("li", {}, h("b", {}, "На реакцию"), " — то же, но удар нужно поймать: метка бегает по полосе, жмите пробел в зелёной зоне (в жёлтой — сильный удар). Когда бьёт враг — успейте нажать показанную стрелку."),
        h("li", {}, "Предметы для боя (зелья, бомбы) отмечаются во вкладке «Предметы» — колонка «В бою»."),
        h("li", {}, "Новая способность — команда «Способность» в сцене (например, после разговора с учителем).")))));
  redraw();
}

function heroSection(redraw) {
  const H = battleData().hero;
  const statOpts = cur => [h("option", { value: "" }, "число"), ...P.stats.map(s => h("option", { value: s.id, selected: s.id === cur }, "стат: " + (s.name || s.var)))];
  const rows = BT_PARAMS.map(([k, name, hint]) => {
    const c = H[k];
    const st = P.stats.find(s => s.id === c.stat);
    return h("div", { class: "quest-card" },
      h("div", { class: "row" }, h("b", { class: "fixed", style: "width:90px" }, name),
        h("select", { class: "fixed", style: "width:auto", onchange: e => { c.stat = e.target.value; changed(true); } }, ...statOpts(c.stat)),
        st ? h("span", { class: "muted" }, `сейчас в начале игры: ${st.value}${String(st.max ?? "").trim() !== "" ? ", максимум " + st.max : ""}`)
          : inp(c, "val", { type: "number", min: "0", class: "stat-val", placeholder: String(VNGen.BATTLE_HERO_DEFAULTS[k].val), after: redraw })),
      h("div", { class: "muted", style: "font-size:11px" }, hint));
  });
  return h("section", { class: "v-form" },
    h("h2", {}, "Герой в бою"),
    h("div", { class: "grid3", style: "grid-template-columns:1fr 1fr" },
      h("label", {}, "Имя в бою", inp(H, "name", { placeholder: "Герой — или [имя], если игрок вводит имя", after: redraw })),
      h("label", {}, "Портрет (необязательно)", h("div", { class: "row" }, ...imageField(H, "image", "картинка героя", stem => "hero " + imgWord(stem))))),
    ...rows,
    !P.stats.length ? h("p", { class: "hint" }, "Статов в проекте нет — значения задаются числами. Чтобы здоровье и сила менялись по сюжету, создайте статы во вкладке «Статы и время».") : null,
    h("p", { class: "hint" }, "После боя здоровье и энергия, привязанные к статам, записываются обратно (здоровье — не меньше 1). Не привязанные — в каждом бою полные."));
}

function enemiesSection(redraw) {
  const B = battleData();
  const cards = B.enemies.map(e => { const note = { el: balanceNote([e]) }; const upd = () => { redraw(); const n = balanceNote([e]); note.el.replaceWith(n); note.el = n; };
    return h("div", { class: "quest-card" },
    h("div", { class: "row" },
      h("div", { class: "fixed bt-face" }, e.image ? imageThumb(e.image) : h("span", {}, (e.name || "?").slice(0, 1))),
      inp(e, "name", { placeholder: "Имя, напр. «Волк»", class: "q-name", after: redraw }),
      inp(e, "var", { class: "mono fixed", style: "width:120px", title: "Имя для кода: латиница, цифры, _" }),
      h("button", { class: "mini fixed danger", onclick: () => {
        const u = enemyUsage(e.id);
        if (u && !confirm(`Враг «${e.name}» стоит в ${u} боях. Удалить?`)) return;
        B.enemies = B.enemies.filter(x => x !== e);
        for (const s of P.scenes) for (const l of s.lines) if (l.type === "battle") l.foes = (l.foes || []).filter(id => id !== e.id);
        changed(true);
      } }, "✕")),
    h("div", { class: "row" }, ...imageField(e, "image", "картинка врага (лучше PNG с прозрачным фоном)", stem => "enemy " + imgWord(stem), "sprite")),
    h("div", { class: "grid3", style: "grid-template-columns:repeat(3,1fr)" },
      h("label", {}, "Здоровье", inp(e, "hp", { type: "number", min: "1", placeholder: "50", after: upd })),
      h("label", {}, "Атака", inp(e, "atk", { type: "number", min: "0", placeholder: "8", after: upd })),
      h("label", {}, "Защита", inp(e, "def", { type: "number", min: "0", placeholder: "1", after: upd }))),
    h("div", { class: "row" }, h("span", { class: "muted fixed" }, "Особый приём:"),
      h("select", { onchange: e2 => { e.skill = e2.target.value; changed(true); } },
        h("option", { value: "" }, "— только обычные удары —"), ...B.skills.map(x => h("option", { value: x.id, selected: x.id === e.skill }, x.name))),
      e.skill ? inp(e, "chance", { type: "number", min: "0", max: "100", class: "stat-val fixed", placeholder: "25", title: "Шанс приёма в каждом ходу, %" }) : null,
      e.skill ? h("span", { class: "muted fixed" }, "% шанс") : null),
    note.el); });
  return h("section", { class: "v-form" },
    h("h2", {}, "Враги", h("button", { class: "mini", style: "margin-left:10px", onclick: () => { newEnemy(); changed(true); } }, "+ враг")),
    cards.length ? h("div", { class: "quest-list" }, ...cards) : h("p", { class: "muted" }, "Пока нет врагов. Волк, бандит, призрак, босс — у каждого здоровье, атака и защита."),
    h("p", { class: "hint" }, "Под каждым врагом — оценка боя один на один с героем. Особый приём берётся из вкладки «Способности»: волк может «Выть» (оглушить), шаман — «Лечиться»."));
}

function skillsSection() {
  const B = battleData();
  const kinds = VNGen.BATTLE_SKILL_KINDS;
  const cards = B.skills.map(x => h("div", { class: "quest-card" },
    h("div", { class: "row" },
      inp(x, "name", { placeholder: "Название, напр. «Огненный шар»", class: "q-name" }),
      inp(x, "var", { class: "mono fixed", style: "width:120px", title: "Имя для кода: латиница, цифры, _" }),
      h("button", { class: "mini fixed danger", onclick: () => {
        const u = skillUsage(x.id);
        if (u && !confirm(`Способность «${x.name}» используется в ${u} местах. Удалить?`)) return;
        B.skills = B.skills.filter(y => y !== x);
        for (const e of B.enemies) if (e.skill === x.id) e.skill = "";
        changed(true);
      } }, "✕")),
    h("div", { class: "grid3", style: "grid-template-columns:2fr 1fr 1fr" },
      h("label", {}, "Что делает", h("select", { onchange: e => { x.kind = e.target.value; changed(true); } },
        ...kinds.map(([k, t]) => h("option", { value: k, selected: (x.kind || "dmg") === k }, t)))),
      h("label", {}, x.kind === "heal" ? "Сколько лечит" : x.kind === "shield" ? "Сила (не важна)" : "Сила удара", inp(x, "power", { type: "number", min: "0", placeholder: "25" })),
      h("label", {}, "Цена, энергии", inp(x, "cost", { type: "number", min: "0", placeholder: "10" }))),
    inp(x, "desc", { placeholder: "Подсказка игроку (видна при наведении), напр. «Бьёт огнём, игнорирует половину защиты»" }),
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!x.start, onchange: e => { x.start = e.target.checked; changed(false); } }),
      " есть у героя с начала игры (иначе — выучить командой «Способность»)")));
  return h("section", { class: "v-form" },
    h("h2", {}, "Способности", h("button", { class: "mini", style: "margin-left:10px", onclick: () => { newSkill(); changed(true); } }, "+ способность")),
    cards.length ? h("div", { class: "quest-list" }, ...cards) : h("p", { class: "muted" }, "Пока нет способностей. Огненный шар, лечение, оглушающий удар, щит…"),
    h("p", { class: "hint" }, "Способности тратят энергию героя. Удары способностями пробивают половину защиты врага. Эти же способности можно дать врагам как особый приём."));
}

function battleLookSection(redraw) {
  const L = battleData().look, D = VNGen.BATTLE_LOOK_DEFAULTS;
  const col = (k, t) => h("label", {}, t, colorIn(L, k, D[k], redraw));
  const lab = (k, t) => h("label", {}, t, inp(L.labels, k, { placeholder: D.labels[k], after: redraw }));
  return h("section", { class: "v-form" },
    h("h2", {}, "Вид боя"),
    h("p", { class: "hint" }, "Нижняя панель и кнопки — в общем стиле окон («Интерфейс» → «Окна и настройки»: цвета, рамка; фон панели — окно «Бой (панель)»)."),
    h("label", {}, "Фон боя, если в команде «Бой» не выбран свой", h("div", { class: "row" }, ...imageField(L, "backImage", "пусто — заливка цветом ниже", stem => "bg " + imgWord(stem)))),
    h("div", { class: "grid3" }, col("back", "Цвет фона"), h("label", {}, "Затемнение фона, %", inp(L, "dim", { type: "number", min: "0", max: "100", placeholder: String(D.dim), after: redraw })),
      h("label", {}, "Высота врагов, % экрана", inp(L, "enemySize", { type: "number", min: "20", max: "60", placeholder: String(D.enemySize), after: redraw }))),
    h("div", { class: "grid3" }, col("hp", "Здоровье врагов"), col("heroHp", "Здоровье героя"), col("mp", "Энергия")),
    h("div", { class: "grid3" }, col("zone", "Зелёная зона (реакция)"), col("crit", "Сильный удар (реакция)"), col("mark", "Метка (реакция)")),
    h("div", { class: "grid3" }, h("label", {}, "Размер кнопок", inp(L, "btnSize", { type: "number", min: "12", placeholder: String(D.btnSize), after: redraw }))),
    h("h3", {}, "Подписи"),
    h("div", { class: "grid3" }, lab("attack", "Атака"), lab("skills", "Способности"), lab("items", "Предметы")),
    h("div", { class: "grid3" }, lab("guard", "Защита"), lab("flee", "Сбежать"), lab("back", "Назад")),
    h("div", { class: "grid3" }, lab("hp", "Здоровье"), lab("mp", "Энергия"), lab("next", "Дальше")),
    h("div", { class: "grid3" }, lab("win", "Победа"), lab("lose", "Поражение"), lab("fled", "Побег")),
    h("div", { class: "grid3" }, lab("startLog", "Начало боя"), lab("strike", "Кнопка удара (реакция)"), lab("dodgeHint", "Защита (реакция)")),
    h("div", { class: "grid3" }, lab("aimHint", "Подсказка к полосе"), lab("enemyTurn", "Ход противника"), lab("learned", "Новая способность")));
}

// превью экрана боя (приблизительное), масштаб — как в игре
function battlePreview(foes, opts = {}) {
  const B = battleData(), L = Object.assign({}, VNGen.BATTLE_LOOK_DEFAULTS, B.look), LB = Object.assign({}, VNGen.BATTLE_LOOK_DEFAULTS.labels, B.look.labels || {});
  const lb = k => String(LB[k] || "").trim() || VNGen.BATTLE_LOOK_DEFAULTS.labels[k];
  const W = GW(), Hh = GH(), hn = heroNums(), H = B.hero;
  const c = k => /^#[0-9a-f]{6}$/i.test(L[k] || "") ? L[k] : VNGen.BATTLE_LOOK_DEFAULTS[k];
  const wcol = k => winVal(k);
  const bgUrl = imgUrlOf(opts.bg || L.backImage);
  const stage = h("div", { class: "mm-prev cq-stage", style: `background:${bgUrl ? `url("${bgUrl}") center/cover` : c("back")}` });
  stage.append(h("div", { style: `position:absolute;inset:0;background:#000;opacity:${(Number(L.dim) || 0) / 100}` }));
  const n = Math.max(1, foes.length), fw = W * Math.min(0.26, 0.86 / n), fh = Hh * Math.max(20, Math.min(60, Number(L.enemySize) || 42)) / 100;
  const row = h("div", { style: `position:absolute;left:0;right:0;top:${gpx(Hh * 0.06)};display:flex;justify-content:center;gap:${gpx(W * 0.03)}` });
  (foes.length ? foes : [{ name: "Враг", hp: 50 }]).forEach((e, i) => {
    const url = imgUrlOf(e.image);
    row.append(h("div", { style: `width:${gpx(fw)};text-align:center` },
      h("div", { style: `height:${gpx(fh)};display:flex;align-items:flex-end;justify-content:center` },
        url ? h("img", { src: url, style: "max-width:100%;max-height:100%;object-fit:contain" })
          : h("div", { style: `width:70%;height:80%;background:${c("hp")}66;display:flex;align-items:center;justify-content:center;color:#fff;font-size:${gpx(fh * 0.4)}` }, (e.name || "?").slice(0, 1))),
      h("div", { style: `font-size:${gpx(26)};color:${i === 0 && foes.length > 1 ? wcol("accent") : wcol("text")};text-shadow:0 0 2px #000` }, e.name || "Враг"),
      h("div", { style: `height:${gpx(14)};background:${c("barBg")}b3` }, h("div", { style: `height:100%;width:${i === 0 ? 65 : 100}%;background:${c("hp")}` })),
      h("div", { style: `font-size:${gpx(18)};color:${wcol("muted")}` }, `${i === 0 ? Math.round((Number(e.hp) || 50) * 0.65) : Number(e.hp) || 50} / ${Number(e.hp) || 50}`)));
  });
  stage.append(row);
  const wimg = imgUrlOf((winEdit().images || {}).battle || winEdit().image), B2 = Number(winVal("border")) || 24;
  const panelBg = wimg ? `border-style:solid;border-width:${gpx(B2)};border-image:url("${wimg}") ${B2} fill / ${gpx(B2)} stretch;` : `background:${wcol("bg")}${alphaHexBt(winVal("alpha"))};`;
  const bar = (val, col, hgt) => h("div", { style: `height:${gpx(hgt)};width:${gpx(W * 0.24)};background:${c("barBg")}b3` }, h("div", { style: `height:100%;width:${val}%;background:${col}` }));
  const btn = t => h("div", { style: `font-size:${gpx(Number(L.btnSize) || 30)};color:${wcol("btn")};padding:${gpx(3)} ${gpx(16)}` }, t);
  const actions = opts.kind === "qte"
    ? h("div", {}, h("div", { style: `font-size:${gpx(22)};color:${wcol("muted")}` }, lb("aimHint")),
        h("div", { style: `position:relative;width:${gpx(W * 0.26)};height:${gpx(64)};background:${c("barBg")}b3` },
          h("div", { style: `position:absolute;left:38%;width:24%;top:0;bottom:0;background:${c("zone")}` }),
          h("div", { style: `position:absolute;left:45.8%;width:8.4%;top:0;bottom:0;background:${c("crit")}` }),
          h("div", { style: `position:absolute;left:58%;width:${gpx(8)};top:0;bottom:0;background:${c("mark")}` })),
        btn(lb("strike")))
    : h("div", {}, btn(lb("attack")), B.skills.length ? btn(lb("skills")) : null, btn(lb("items")), btn(lb("guard")), opts.flee !== false ? btn(lb("flee")) : null);
  stage.append(h("div", { style: `position:absolute;left:2.5%;right:2.5%;bottom:${gpx(Hh * 0.03)};height:${gpx(Hh * 0.32)};box-sizing:border-box;padding:${gpx(20)} ${gpx(30)};display:flex;gap:${gpx(36)};${panelBg}` },
    h("div", { style: `width:${gpx(W * 0.25)}` },
      h("div", { style: `font-size:${gpx(32)};color:${wcol("title")}` }, String(H.name || "").trim() || "Герой"),
      h("div", { style: `font-size:${gpx(22)};color:${wcol("muted")}` }, `${lb("hp")}: ${hn.hp} / ${hn.hpMax}`), bar(100 * hn.hp / Math.max(1, hn.hpMax), c("heroHp"), 18),
      hn.mp > 0 ? h("div", { style: `font-size:${gpx(22)};color:${wcol("muted")};margin-top:${gpx(6)}` }, `${lb("mp")}: ${hn.mp} / ${hn.mp}`) : null, hn.mp > 0 ? bar(100, c("mp"), 14) : null),
    h("div", { style: `width:${gpx(W * 0.34)};font-size:${gpx(22)};color:${wcol("text")};line-height:1.5` }, h("div", {}, lb("startLog")),
      h("div", {}, `${String(H.name || "").trim() || "Герой"} → ${(foes[0] || {}).name || "Враг"}: −${Math.max(1, hn.atk - (Number((foes[0] || {}).def) || 0))}`)),
    actions));
  return stage;
}
const alphaHexBt = a => Math.round(Math.max(0, Math.min(100, Number(a) || 0)) * 2.55).toString(16).padStart(2, "0");

// ---- команда «Бой» в сцене ----
function battleLineEditor(l) {
  const B = battleData();
  l.foes ||= [];
  if (!B.enemies.length) return [h("div", { class: "muted" }, "Сначала создайте врагов во вкладке «Мир» → «⚔ Бои»."),
    h("button", { onclick: () => { battleState.tab = "enemies"; setView("battle"); } }, "Создать врагов →")];
  const foes = l.foes.map(id => B.enemies.find(e => e.id === id)).filter(Boolean);
  const rows = [
    h("div", { class: "row" }, h("div", { class: "seg" }, ...[["turn", "Пошаговый"], ["qte", "На реакцию"]].map(([v, t]) =>
      h("button", { class: (l.kind || "turn") === v ? "on" : "", onclick: () => { l.kind = v; changed(true); } }, t))),
      l.kind === "qte" ? h("div", { class: "seg" }, ...[[0, "легко"], [1, "средне"], [2, "сложно"]].map(([v, t]) =>
        h("button", { class: Number(l.diff ?? 1) === v ? "on" : "", onclick: () => { l.diff = v; changed(true); } }, t))) : null),
    h("div", { class: "field-label" }, "Враги (до 4; один и тот же можно добавить несколько раз)"),
    h("div", { class: "bt-foes" }, ...foes.map((e, i) => h("span", { class: "bt-chip" }, e.name,
      h("button", { class: "mini", title: "Убрать", onclick: () => { l.foes.splice(i, 1); changed(true); } }, "✕"))),
      l.foes.length < 4 ? h("select", { onchange: e => { if (e.target.value) { l.foes.push(e.target.value); changed(true); } } },
        h("option", { value: "" }, "+ добавить врага"), ...B.enemies.map(e => h("option", { value: e.id }, e.name))) : null),
    foes.length ? balanceNote(foes) : h("div", { class: "muted", style: "color:var(--warn)" }, "Добавьте хотя бы одного врага."),
    h("div", { class: "grid-fields", style: "grid-template-columns:repeat(auto-fit,minmax(150px,1fr))" },
      h("label", {}, "Фон боя", h("div", { class: "row" }, ...imageField(l, "bg", "как в «Виде боя»"))),
      h("label", {}, "Музыка боя", inp(l, "music", { list: "dlAudio", placeholder: "без смены музыки" }))),
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: l.flee !== false, onchange: e => { l.flee = e.target.checked; changed(true); } }), " можно сбежать (удаётся в 60% случаев)"),
    h("div", { class: "mg-sep" }, "Результат"),
    h("div", { class: "grid-fields", style: "grid-template-columns:repeat(auto-fit,minmax(150px,1fr))" },
      h("label", {}, "✔ Победа →", sceneSelect(l, "win", "— продолжить сцену —")),
      h("label", {}, "✘ Поражение →", sceneSelect(l, "lose", "— продолжить сцену —")),
      l.flee !== false ? h("label", {}, "↩ Побег →", sceneSelect(l, "fleeTo", "— как при поражении —")) : null),
  ];
  const rew = [];
  if (P.stats.length) rew.push(h("select", { onchange: e => { l.winStat = e.target.value; changed(true); } },
    h("option", { value: "" }, "— без стата —"), ...P.stats.map(s => h("option", { value: s.id, selected: s.id === l.winStat }, s.name || s.var))),
    l.winStat ? inp(l, "winVal", { type: "number", class: "stat-val", placeholder: "+10" }) : null);
  if (moduleOn("items") && P.items.length) rew.push(h("select", { onchange: e => { l.winItem = e.target.value; changed(true); } },
    h("option", { value: "" }, "— без предмета —"), ...P.items.map(x => h("option", { value: x.id, selected: x.id === l.winItem }, "+ " + x.name))),
    l.winItem ? inp(l, "winN", { type: "number", min: "1", class: "stat-val", placeholder: "1" }) : null);
  if (rew.length) rows.push(h("label", { class: "field-label" }, "Награда за победу", h("div", { class: "row" }, ...rew)));
  rows.push(h("div", { class: "muted", style: "font-size:11px" }, "Итог — в переменной ", h("code", {}, "vne_bres"), " (\"win\", \"lose\" или \"flee\"); ",
    h("code", {}, "vne_won"), " — True при победе. Если сцены не выбраны, история идёт дальше по этой сцене."),
    h("button", { class: "mini", onclick: () => { battleState.tab = "enemies"; setView("battle"); } }, "Враги, способности и вид боя →"));
  return rows;
}
function skillLineEditor(l) {
  const B = battleData();
  if (!B.skills.length) return [h("div", { class: "muted" }, "Сначала создайте способности во вкладке «Мир» → «⚔ Бои»."),
    h("button", { onclick: () => { battleState.tab = "skills"; setView("battle"); } }, "Создать способность →")];
  const x = B.skills.find(s => s.id === l.skill);
  return [h("div", { class: "row" },
      h("div", { class: "seg fixed" }, ...[["learn", "выучить"], ["forget", "забыть"]].map(([v, t]) =>
        h("button", { class: (l.op || "learn") === v ? "on" : "", onclick: () => { l.op = v; changed(true); } }, t))),
      h("select", { class: x ? "" : "bad", onchange: e => { l.skill = e.target.value; changed(true); } },
        h("option", { value: "" }, "— способность —"), ...B.skills.map(s => h("option", { value: s.id, selected: s.id === l.skill }, s.name)))),
    x ? h("div", { class: "stat-sum" }, l.op === "forget" ? `Герой больше не сможет использовать «${x.name}».` : `Игрок увидит «${VNGen.BATTLE_LOOK_DEFAULTS.labels.learned}${x.name}» и сможет использовать её в бою.`) : null];
}

VIEWS.battle = { render: renderBattle };
