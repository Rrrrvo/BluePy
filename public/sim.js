"use strict";
// ================= статы и календарь =================

const STAT_PRESETS = [
  { var: "money", name: "Деньги", min: 0, max: "", value: 100, hud: "number", color: "#ffd27a" },
  { var: "energy", name: "Энергия", min: 0, max: 100, value: 100, hud: "bar", color: "#7ad1ff" },
  { var: "mood", name: "Настроение", min: 0, max: 100, value: 50, hud: "bar", color: "#b6f08a" },
  { var: "intellect", name: "Интеллект", min: 0, max: 100, value: 0, hud: "number", color: "#c9a7ff" },
];

function addStat(preset) {
  const base = preset ? preset.var : "stat";
  let v = base, i = 2; while (P.stats.some(s => s.var === v)) v = base + "_" + i++;
  P.stats.push({ id: uid("st"), min: 0, max: 100, value: 0, hud: "number", color: "#ffffff", name: "Новый стат", ...(preset || {}), var: v });
  changed(true);
}

function hudPreview() {
  const cal = calendarOf();
  const box = h("div", { class: "hud-preview" });
  const parts = [`День ${cal.startDay || 1}`];
  if (cal.enabled && cal.weekdays.length) parts.push(cal.weekdays[(Number(cal.startWeekday) || 0) % cal.weekdays.length]);
  if (cal.enabled && cal.periods.length) parts.push(cal.periods[Math.min(Number(cal.startPeriod) || 0, cal.periods.length - 1)]);
  if (cal.enabled && cal.showDate) box.append(h("div", { class: "hud-date" }, parts.join(", ")));
  for (const s of P.stats.filter(s => s.hud && s.hud !== "none")) {
    const lo = Number(s.min) || 0, hi = Number(s.max), val = Number(s.value) || 0;
    box.append(h("div", { class: "hud-row" },
      h("span", { style: `color:${s.color}` }, s.name || s.var),
      s.hud === "bar" && s.max !== "" ? h("div", { class: "hud-bar" }, h("i", { style: `width:${Math.max(0, Math.min(100, (val - lo) / ((hi - lo) || 1) * 100))}%;background:${s.color}` })) : null,
      h("b", {}, String(val))));
  }
  if (!box.children.length) box.append(h("span", { class: "muted" }, "HUD пуст — в игре он не появится."));
  return box;
}

// оттенок сцены по времени суток: цвет и сила для каждой части дня
const TOD_DEF = [["#ffd9b0", 20], ["#ffffff", 0], ["#ff9a5c", 30], ["#4a5aa8", 50]];
function todBlock(cal) {
  cal.tod ||= { on: false, colors: [], strength: [] };
  const T = cal.tod;
  T.colors ||= []; T.strength ||= [];
  const chk = h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!T.on, onchange: e => { T.on = e.target.checked; changed(true); } }), " 🌗 Подкрашивать сцену по времени суток");
  if (!T.on) return h("div", { class: "ending-box" }, chk, h("div", { class: "muted", style: "font-size:12px" }, "Утром — тёплый свет, вечером — закат, ночью — синие сумерки. Один фон на все части дня. Плавно меняется вместе со временем."));
  const sw = h("div", { class: "tod-row" });
  const draw = () => {
    sw.innerHTML = "";
    cal.periods.forEach((name, i) => {
      const colr = T.colors[i] ?? (TOD_DEF[i] || ["#ffffff"])[0], st = T.strength[i] ?? (TOD_DEF[i] || [0, 0])[1];
      sw.append(h("div", { class: "tod-cell" },
        h("div", { class: "tod-sample", style: `--tc:${colr};--ts:${st / 100}` }),
        h("b", {}, name),
        h("input", { type: "color", value: colr, oninput: e => { T.colors[i] = e.target.value; changed(false); draw(); } }),
        h("input", { type: "range", min: 0, max: 80, value: st, title: `Сила: ${st}%`, oninput: e => { T.strength[i] = Number(e.target.value); changed(false); draw(); } }),
        h("small", { class: "muted" }, st + "%")));
    });
  };
  draw();
  return h("div", { class: "ending-box on" }, chk, sw,
    h("div", { class: "muted", style: "font-size:12px" }, "Красится вся сцена — фон и спрайты, интерфейс нет. В помещении оттенок можно выключить командой «Погода» → «выключить оттенок»."));
}

function renderSim() {
  const root = $("#view-sim");
  root.innerHTML = "";
  const cal = P.calendar;

  // ---- статы ----
  const table = h("table", { class: "stats" },
    h("thead", {}, h("tr", {}, ...["Название", "Переменная", "Старт", "Мин", "Макс", "На экране", "Цвет", ""].map(t => h("th", {}, t)))),
    h("tbody", {}, ...P.stats.map(s => h("tr", {},
      h("td", {}, inp(s, "name", { after: refreshHud })),
      h("td", {}, inp(s, "var", { class: "mono", title: "Имя переменной: латиница, цифры, _" })),
      h("td", {}, inp(s, "value", { type: "number", after: refreshHud })),
      h("td", {}, inp(s, "min", { type: "number", placeholder: "—", after: refreshHud })),
      h("td", {}, inp(s, "max", { type: "number", placeholder: "—", after: refreshHud })),
      h("td", {}, statOnScreen(s, refreshHud)),
      h("td", {}, h("input", { type: "color", value: s.color || "#ffffff", oninput: e => { s.color = e.target.value; changed(false); refreshHud(); } })),
      h("td", {}, h("button", { class: "mini danger", title: "Удалить стат", onclick: () => {
        const used = P.scenes.some(sc => sc.lines.some(l => l.type === "stat" && l.stat === s.id));
        if (used && !confirm(`Стат «${s.name}» используется в сценах. Удалить?`)) return;
        P.stats = P.stats.filter(x => x !== s); changed(true);
      } }, "✕"))))));

  const statsSec = h("section", { class: "v-form" },
    h("h2", {}, "Статы"),
    h("p", { class: "hint" }, "Числовые характеристики героя и отношения. Значения сами удерживаются в пределах мин/макс. В сюжете меняются командой «Стат», в условиях пишутся по имени переменной: ",
      h("code", {}, "money >= 50"), "."),
    P.stats.length ? table : h("p", { class: "muted" }, "Статов пока нет."),
    h("div", { class: "addbar" },
      h("button", { onclick: () => addStat() }, "+ стат"),
      ...STAT_PRESETS.filter(p => !P.stats.some(s => s.var === p.var)).map(p => h("button", { onclick: () => addStat(p) }, "+ " + p.name))));

  // ---- календарь ----
  const listEditor = (arr, placeholder) => h("div", { class: "chips" },
    ...arr.map((v, i) => h("span", { class: "chip" },
      h("input", { value: v, size: Math.max(3, v.length), oninput: e => { arr[i] = e.target.value; e.target.size = Math.max(3, e.target.value.length); changed(false); refreshHud(); } }),
      h("button", { class: "mini", title: "Удалить", onclick: () => { arr.splice(i, 1); changed(true); } }, "✕"))),
    h("button", { class: "mini", onclick: () => { arr.push(placeholder); changed(true); } }, "+"));

  const calSec = h("section", { class: "v-form" },
    h("h2", {}, "Дни и время суток"),
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: cal.enabled, onchange: e => { cal.enabled = e.target.checked; changed(true); } }),
      "Включить смену дней и времени суток"),
    cal.enabled ? h("div", {},
      h("div", { class: "field-label" }, "Части дня (по порядку)"), listEditor(cal.periods, "Новая часть"),
      h("div", { class: "field-label" }, "Дни недели"), listEditor(cal.weekdays, "День"),
      h("div", { class: "grid3" },
        h("label", {}, "Первый день", inp(cal, "startDay", { type: "number", min: "1", after: refreshHud })),
        h("label", {}, "День недели", h("select", { onchange: e => { cal.startWeekday = Number(e.target.value); changed(false); refreshHud(); } },
          ...cal.weekdays.map((w, i) => h("option", { value: i, selected: Number(cal.startWeekday) === i }, w)))),
        h("label", {}, "Часть дня", h("select", { onchange: e => { cal.startPeriod = Number(e.target.value); changed(false); refreshHud(); } },
          ...cal.periods.map((p, i) => h("option", { value: i, selected: Number(cal.startPeriod) === i }, p))))),
      h("label", { class: "chk" }, h("input", { type: "checkbox", checked: cal.showDate, onchange: e => { cal.showDate = e.target.checked; changed(false); refreshHud(); } }),
        "Показывать дату на экране игры"),
      todBlock(cal)) : null,
    h("div", { class: "help" },
      h("b", {}, "Как пользоваться"),
      h("ul", {},
        h("li", {}, "Команда «Время» в сцене сдвигает время или переводит на следующий день."),
        h("li", {}, "Локации карты тратят время при посещении (поле «Тратит времени»)."),
        h("li", {}, "События на карте фильтруются по части дня, дню недели и номеру дня."),
        h("li", {}, "В условиях доступны: ", h("code", {}, "vne_day"), " (номер дня), ", h("code", {}, "vne_period"),
          " (часть дня, с 0), ", h("code", {}, "vne_weekday()"), " (день недели, с 0)."),
        h("li", {}, "Команда «HUD» скрывает или показывает панели экрана игры (например, в катсценах)."))));

  const prev = h("section", { class: "v-form" }, h("h2", {}, "Экран игры"), h("div", { class: "hud-stage" }, hudStage()),
    h("p", { class: "hint" }, "Показаны стартовые значения. Панели, портреты, кнопки, положение и вид — во вкладке «Интерфейс» → «Экран игры»."),
    h("button", { onclick: () => { uiState.tab = "screen"; localStorage.setItem("vne_uitab", "screen"); setView("ui"); } }, "Настроить экран игры →"));
  root.append(statsSec, h("div", { class: "sim-right" }, calSec, prev));

  function refreshHud() {
    const st = prev.querySelector(".hud-stage"); st.innerHTML = ""; st.append(hudStage());
  }
}

VIEWS.sim = { render: renderSim };

// галочка «на экране»: стат есть хоть в одной панели экрана игры
function statOnScreen(s, after) {
  const on = (Array.isArray(P.ui.panels) ? P.ui.panels : VNGen.legacyPanels(P)).some(p => (p.items || []).some(it => it.type === "stat" && it.stat === s.id));
  return h("label", { class: "chk", title: "Показывать стат в панели на экране игры. Вид и место — «Интерфейс» → «Экран игры»" },
    h("input", { type: "checkbox", checked: on, onchange: e => {
      const list = panelsEdit();
      if (e.target.checked) {
        let p = list.find(x => x.items.some(it => it.type === "stat")) || list.find(x => !x.items.some(it => it.type === "button"));
        if (!p) { addPanel("empty"); p = list[list.length - 1]; p.name = "Статы"; }
        const hasMax = s.max !== "" && s.max != null;
        p.items.push({ ...newPanelItem("stat"), stat: s.id, view: hasMax ? "bar" : "number" });
      } else for (const p of list) p.items = p.items.filter(it => !(it.type === "stat" && it.stat === s.id));
      changed(false); after && after();
    } }), "показ");
}
