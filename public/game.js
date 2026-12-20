"use strict";
// ================= вкладка «Игра»: модули проекта и настройки игры =================

function renderGame() {
  const root = $("#view-game");
  root.innerHTML = "";
  P.game ||= {};
  const g = P.game;

  const modules = h("section", { class: "v-form" },
    h("h2", {}, "Модули проекта"),
    h("p", { class: "hint" }, "Включайте только то, что нужно вашей игре — выключенные модули не показываются в меню и командах. Данные при выключении не удаляются."),
    h("div", { class: "mod-grid" }, ...MODULES.map(m => h("label", { class: "mod-card" + (moduleOn(m.id) ? " on" : "") },
      h("input", { type: "checkbox", checked: moduleOn(m.id), onchange: e => {
        P.modules[m.id] = e.target.checked;
        if (m.id === "codex") { P.codex ||= { entries: [] }; P.codex.on = e.target.checked; }
        if (m.id === "flow") { P.flow ||= {}; P.flow.on = e.target.checked; }
        applyModules(); changed(false); renderGame();
      } }),
      h("div", {}, h("b", {}, m.name), h("div", { class: "muted" }, m.desc))))),
    h("p", { class: "hint" }, "Расписание персонажей включается вместе с картами (раздел «Где бывает» у персонажа)."));

  const pickIcon = async () => {
    if (!status.projectOk) return toast("Сначала укажите проект Ren'Py в настройках", true);
    const [f] = await pickFiles(false, "image/png,image/jpeg,image/webp"); if (!f) return;
    openImageEditor({ src: URL.createObjectURL(f), name: f.name }, null, {
      kind: "icon", saveText: "Сделать иконкой игры",
      note: "Станет иконкой окна, значком .exe собранной игры и иконкой Android. Старые — в vne_backup.",
      onSave: async cv => {
        const r = await api("/api/game-icon", iconFiles(cv));
        if (!r.ok) throw new Error(r.data.error || "Не удалось сохранить иконку");
        g.icon = r.data.window; await loadAssets(); changed(false); renderGame(); toast("Иконка сохранена ✓ — в окне игры она видна сразу, а в .exe и APK — после новой сборки (📦 Собрать игру)");
      } });
  };
  const iconRel = g.icon || "gui/window_icon.png";
  const about = h("section", { class: "v-form" },
    h("h2", {}, "Об игре"),
    h("label", {}, "Название игры (заголовок окна, главное меню)", inp(g, "title", { placeholder: P.name || "как в options.rpy" })),
    h("label", {}, "Версия", inp(g, "version", { placeholder: "1.0" })),
    h("label", {}, "Имя файла игры (латиница, без пробелов)", inp(g, "buildName", { class: "mono", placeholder: "MyNovel — так будут называться архив и .exe" })),
    h("label", {}, "Иконка игры", h("div", { class: "row" },
      status.projectOk ? h("img", { class: "game-icon fixed", src: assetUrl(iconRel), onerror: e => e.target.style.visibility = "hidden" }) : null,
      h("button", { class: "fixed", onclick: pickIcon }, "Выбрать картинку…"),
      h("span", { class: "muted" }, "окно игры сразу; значок .exe и Android — после пересборки"))),
    h("p", { class: "hint" }, "Пустое поле — остаётся как в options.rpy проекта. Название и версия попадают и в имя архива при сборке, например ",
      h("code", {}, `${(g.buildName || "MyNovel")}-${g.version || "1.0"}-pc.zip`), ". Разрешение экрана меняется в ⚙ Настройках."));

  root.append(h("div", { class: "game-cols" }, checkSection(), h("div", {}, modules, about, textSpeedSection(), endingsSection(), profilesSection(), replaySection())));
}

VIEWS.game = { render: renderGame };

// ---------- переход к найденному месту ----------
function gotoNode(id) {
  if (P.maps.some(m => m.id === id)) { mapsState.sel = id; setView("maps"); return; }
  setView("story"); select(id);
}
const menuBtnNote = ids => {
  const m = P.ui.menu || {};
  const on = (m.buttons || []).filter(b => ids.includes(b.id) && b.show !== false);
  if (!m.enabled) return h("div", { class: "help" }, "Кнопка появится в главном меню, когда включено своё меню: ",
    h("button", { class: "mini", onclick: () => { uiState.tab = "menu"; localStorage.setItem("vne_uitab", "menu"); setView("ui"); } }, "Интерфейс → Главное меню →"));
  return on.length ? h("p", { class: "hint" }, "Кнопка в главном меню включена.")
    : h("div", { class: "help" }, "Кнопка в главном меню выключена: ",
      h("button", { class: "mini", onclick: () => { for (const b of m.buttons) if (ids.includes(b.id)) b.show = true; changed(true); } }, "включить"));
};

// ---------- концовки ----------
function endingsSection() {
  const list = P.scenes.filter(s => s.ending?.on);
  const kind = Object.fromEntries(ENDING_KINDS);
  return h("section", { class: "v-form" },
    h("h2", {}, `Концовки (${list.length})`),
    h("p", { class: "hint" }, "Отметьте сцену галочкой «🏁 Это концовка» в её свойствах (вкладка «Сюжет»). Открытые концовки запоминаются между прохождениями, игрок видит их в главном меню."),
    list.length ? h("div", { class: "end-list" }, ...list.map(s => h("div", { class: "row" },
      h("span", { class: "fixed" }, kind[s.ending.kind || "good"]?.split(" ")[0] || "🏁"),
      h("b", {}, s.ending.name || s.title),
      h("span", { class: "muted" }, "сцена «" + (s.title || s.label) + "»"),
      h("button", { class: "mini fixed", onclick: () => gotoNode(s.id) }, "открыть →"))))
      : h("p", { class: "muted" }, "Пока ни одна сцена не отмечена как концовка."),
    list.length ? menuBtnNote(["endings"]) : null);
}

// ---------- галерея ----------
function gallerySection() {
  const items = P.gallery.map((g, i) => {
    const a = g.image && assets.images.find(x => x.name === String(g.image).trim().toLowerCase());
    return h("div", { class: "gal-item" },
      a ? h("img", { src: assetUrl(a.rel) }) : h("div", { class: "noimg" }, g.image ? "нет файла" : "картинка?"),
      inp(g, "image", { list: "dlImages", placeholder: "картинка, напр. cg kiss", after: () => renderGame() }),
      h("div", { class: "row" }, inp(g, "name", { placeholder: "подпись" }),
        h("button", { class: "mini fixed danger", onclick: () => { P.gallery.splice(i, 1); changed(true); } }, "✕")));
  });
  // картинки, которые показываются в сценах, — кандидаты в галерею
  const used = new Set();
  for (const s of P.scenes) for (const l of s.lines) if ((l.type === "bg" || l.type === "show") && l.image && !VNGen.bgColor(l.image)) used.add(String(l.image).trim().toLowerCase());
  const inGal = new Set(P.gallery.map(g => String(g.image || "").trim().toLowerCase()));
  const cand = [...used].filter(x => !inGal.has(x) && (x.startsWith("cg") || x.startsWith("bg")));
  return h("section", { class: "v-form" },
    h("h2", {}, `Галерея (${P.gallery.length})`),
    h("p", { class: "hint" }, "Картинка открывается в галерее, как только игрок увидит её в игре (фон или «Показать»). Обычно сюда кладут CG — особые иллюстрации."),
    items.length ? h("div", { class: "gal-grid" }, ...items) : null,
    h("div", { class: "row" },
      h("button", { class: "fixed", onclick: () => { P.gallery.push({ image: "", name: "" }); changed(true); } }, "+ картинка"),
      cand.length ? h("button", { class: "fixed", title: cand.join(", "), onclick: () => { for (const x of cand) P.gallery.push({ image: x, name: "" }); changed(true); } }, `+ все фоны и CG из сцен (${cand.length})`) : null),
    P.gallery.length ? menuBtnNote(["gallery"]) : null);
}

// ---------- достижения ----------
function achievementsSection() {
  const list = P.achievements;
  const uses = id => P.scenes.reduce((n, s) => n + s.lines.filter(l => l.type === "ach" && l.ach === id).length, 0);
  const card = (a, i) => {
    const n = uses(a.id);
    return h("div", { class: "event" },
      h("div", { class: "row" },
        h("span", { class: "fixed" }, "🏆"),
        inp(a, "name", { placeholder: "Название, напр. «Первое свидание»" }),
        h("button", { class: "mini fixed", title: "Выше", disabled: i === 0, onclick: () => { list.splice(i - 1, 0, list.splice(i, 1)[0]); changed(true); } }, "↑"),
        h("button", { class: "mini fixed danger", title: "Удалить достижение", onclick: () => {
          if (n && !confirm(`Достижение «${a.name}» выдаётся в ${n} местах сюжета. Удалить?`)) return;
          list.splice(i, 1); changed(true);
        } }, "✕")),
      inp(a, "desc", { placeholder: "Описание — за что получено" }),
      h("div", { class: "row" }, ...imageField(a, "image", "значок (необязательно), квадратная картинка", stem => "ach " + imgWord(stem))),
      h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!a.hidden, onchange: e => { a.hidden = e.target.checked; changed(false); } }),
        " скрытое — пока не получено, в списке видно «???»"),
      h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!a.auto, onchange: e => {
        a.auto = e.target.checked;
        if (a.auto && !(a.conds || []).length) { a.conds = [{ what: P.stats[0] ? "s:" + P.stats[0].id : "day", op: ">=", val: "" }]; a.join = "and"; }
        changed(true);
      } }), " выдаётся само, когда выполнено условие"),
      a.auto ? h("div", { class: "ach-cond" }, ...ifEditor(a, { branches: false })) : null,
      h("div", { class: "muted", style: "font-size:11px" }, n ? `Выдаётся командой «Достижение» в сюжете (мест: ${n}).` : a.auto ? "Проверяется во время игры каждые полсекунды." : "Пока нигде не выдаётся: добавьте в сцену команду «Достижение» или включите условие."),
      a.auto && (a.conds || []).some(c => c.what === "chance") ? h("div", { class: "help" }, "«Случайный шанс» в условии достижения срабатывает почти сразу — лучше выдавать такое командой в сцене.") : null);
  };
  return h("section", { class: "v-form" },
    h("h2", {}, `Достижения (${list.length})`),
    h("p", { class: "hint" }, "Награды за поступки игрока. Выдаются командой «Достижение» в сцене или сами по условию (стат, предмет, задание…). Запоминаются навсегда, между прохождениями; при получении всплывает окошко. В главном меню — экран «Достижения». Подходит и для Steam: код достижения совпадает с его кодом."),
    ...list.map(card),
    h("button", { onclick: () => { list.push({ id: uid("a"), name: "", desc: "", image: "", hidden: false, auto: false, conds: [], join: "and" }); changed(true); } }, "+ достижение"),
    list.length ? menuBtnNote(["achievements"]) : null);
}

// ---------- энциклопедия ----------
function codexSection() {
  const C = P.codex;
  C.entries ||= [];
  const toggle = null;
  const about = h("p", { class: "hint" }, "Словарь мира: места, термины, события, персонажи. Записи открываются навсегда, между прохождениями. Слово из записи в тексте реплики само становится ссылкой — игрок нажимает на него и читает статью, а запись открывается, как только слово встретилось. Выключается модулем во вкладке «Игра».");
  const cats = [...new Set(C.entries.map(e => String(e.cat || "").trim()).filter(Boolean))];
  const uses = id => P.scenes.reduce((n, s) => n + s.lines.filter(l => l.type === "codex" && l.entry === id).length, 0);
  const card = (e, i) => h("div", { class: "event" },
    h("div", { class: "row" },
      h("span", { class: "fixed" }, "📖"),
      inp(e, "name", { placeholder: "Название, напр. «Аркана»" }),
      inp(e, "cat", { placeholder: "раздел: Места", list: "cx-cats", style: "max-width:150px" }),
      h("button", { class: "mini fixed", title: "Выше", disabled: i === 0, onclick: () => { C.entries.splice(i - 1, 0, C.entries.splice(i, 1)[0]); changed(true); } }, "↑"),
      h("button", { class: "mini fixed danger", title: "Удалить запись", onclick: () => {
        const n = uses(e.id);
        if (!confirm(`Удалить запись «${e.name}»?` + (n ? ` Она открывается командами в сюжете: ${n}.` : ""))) return;
        C.entries.splice(i, 1); changed(true);
      } }, "✕")),
    h("textarea", { rows: 3, placeholder: "Текст статьи", oninput: ev => { e.text = ev.target.value; changed(false); } }, e.text || ""),
    h("div", { class: "row" }, ...imageField(e, "image", "картинка (необязательно)", stem => "codex " + imgWord(stem))),
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: e.auto !== false, onchange: ev => { e.auto = ev.target.checked; changed(true); } }), " слово в репликах — ссылка; запись открывается, когда оно встретилось"),
    e.auto !== false ? h("label", {}, "Другие формы слова (через запятую)", inp(e, "alias", { placeholder: "Арканы, Аркане, Аркану" })) : null,
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!e.start, onchange: ev => { e.start = ev.target.checked; changed(false); } }), " открыта с самого начала"));
  return h("section", { class: "v-form" }, h("h2", {}, `📖 Энциклопедия (${C.entries.length})`), about, toggle,
    h("datalist", { id: "cx-cats" }, ...cats.map(c => h("option", { value: c }))),
    h("div", { class: "grid2" },
      h("label", {}, "Заголовок окна", inp(C, "title", { placeholder: "Энциклопедия" })),
      h("label", {}, "Цвет ссылок в тексте", h("div", { class: "row" }, h("input", { type: "color", value: C.link || "#ffd27a", oninput: e => { C.link = e.target.value; changed(false); } })))),
    h("label", {}, "Уведомление при открытии ({name} — название записи; пусто — без уведомления)", inp(C, "notify", { placeholder: "Новая запись: {name}" })),
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: C.seenNotify !== false, onchange: e => { C.seenNotify = e.target.checked; changed(false); } }), " уведомлять и тогда, когда запись открылась словом в тексте"),
    ...C.entries.map(card),
    h("button", { onclick: () => { C.entries.push({ id: uid("cx"), name: "", cat: cats[0] || "", text: "", image: "", alias: "", auto: true, start: false }); changed(true); } }, "+ запись"),
    h("p", { class: "hint" }, "Открыть энциклопедию: кнопка главного меню «Энциклопедия» и/или кнопка на экране игры «Открыть → Энциклопедию». Команда сцены «Энциклопедия» открывает запись без слова в тексте."),
    menuBtnNote(["codex"]));
}

// ---------- вкладки «Мира»: энциклопедия, главы, схема, дополнения ----------
function renderWorldPage(id, ...sections) {
  const root = $("#view-" + id);
  const st = root.scrollTop;
  root.innerHTML = "";
  root.append(h("div", { class: sections.length > 1 ? "game-cols world-page" : "world-page one" }, ...sections));
  root.scrollTop = st;
}
VIEWS.codex = { render: () => renderWorldPage("codex", codexSection()) };
VIEWS.chapters = { render: () => renderWorldPage("chapters", chaptersSection()) };
VIEWS.flow = { render: () => renderWorldPage("flow", flowSection()) };
VIEWS.extras = { render: () => renderWorldPage("extras", gallerySection(), h("div", {}, achievementsSection(), musicSection())) };

// ---------- главы ----------
function chaptersSection() {
  P.chapterLook ||= {};
  const L = P.chapterLook;
  const list = [];
  for (const s of P.scenes) for (const l of s.lines) if (l.type === "chapter") list.push({ s, l });
  const col = (k, d, t) => h("label", { class: "row" }, h("input", { type: "color", value: L[k] || d, oninput: e => { L[k] = e.target.value; changed(false); redraw(); } }), h("span", {}, " " + t));
  const pv = h("div", { class: "ch-pv" });
  const redraw = () => {
    pv.style.background = L.bg || "#000000";
    pv.innerHTML = "";
    const f = list[0]?.l || { num: "Глава 1", title: "Начало" };
    pv.append(f.num ? h("div", { style: `color:${L.numColor || "#ffd27a"};font-size:${(Number(L.numSize) || 40) / 5}px` }, f.num) : "",
      h("div", { style: `color:${L.titleColor || "#ffffff"};font-size:${(Number(L.titleSize) || 76) / 5}px` }, f.title || "Название главы"));
  };
  redraw();
  return h("section", { class: "v-form" }, h("h2", {}, `🔖 Главы (${list.length})`),
    h("p", { class: "hint" }, "Глава ставится командой «Глава» в сцене: показывает заставку и запоминается навсегда. В главном меню «Главы» игрок может начать игру с любой открытой главы (с начала сцены, где стоит команда; переменные — как в начале игры)."),
    list.length ? h("div", { class: "end-list" }, ...list.map(({ s, l }) => h("div", { class: "row" },
      h("span", { class: "fixed" }, "🔖"), h("b", {}, [l.num, l.title].filter(Boolean).join(". ") || "(без названия)"),
      h("span", { class: "muted" }, "сцена «" + (s.title || s.label) + "»"),
      h("button", { class: "mini fixed", onclick: () => gotoNode(s.id) }, "открыть →")))) : h("p", { class: "muted" }, "Пока нет ни одной команды «Глава»."),
    h("div", { class: "grid2" },
      h("label", {}, "Заголовок окна «Главы»", inp(L, "title", { placeholder: "Главы" })),
      h("label", {}, "Заставка, секунд", inp(L, "dur", { type: "number", min: "0.5", step: "0.5", placeholder: "2.5" }))),
    h("div", { class: "grid3" }, col("bg", "#000000", "фон заставки"), col("numColor", "#ffd27a", "номер главы"), col("titleColor", "#ffffff", "название")),
    h("div", { class: "grid2" },
      h("label", {}, "Размер номера", inp(L, "numSize", { type: "number", placeholder: "40", after: redraw })),
      h("label", {}, "Размер названия", inp(L, "titleSize", { type: "number", placeholder: "76", after: redraw }))),
    pv,
    list.length ? menuBtnNote(["chapters"]) : null);
}

// ---------- профили персонажей ----------
function profilesSection() {
  P.profiles ||= {};
  const on = P.characters.filter(c => c.profile?.on);
  return h("section", { class: "v-form" }, h("h2", {}, `👤 Профили персонажей (${on.length})`),
    h("p", { class: "hint" }, "Карточки персонажей для игрока: портрет, описание и факты, которые открываются по ходу сюжета. Включаются у каждого персонажа во вкладке «Персонажи» → «Профиль». Открытое запоминается навсегда."),
    on.length ? h("div", { class: "end-list" }, ...on.map(c => h("div", { class: "row" },
      h("span", { class: "fixed" }, "👤"), h("b", { style: `color:${c.color || "#fff"}` }, c.name || c.var),
      h("span", { class: "muted" }, `фактов: ${(c.profile.facts || []).filter(f => f.text).length}`),
      h("button", { class: "mini fixed", onclick: () => { charsState.sel = c.id; setView("chars"); } }, "открыть →")))) : h("p", { class: "muted" }, "Профиль пока не включён ни у одного персонажа."),
    h("div", { class: "grid2" },
      h("label", {}, "Заголовок окна", inp(P.profiles, "title", { placeholder: "Персонажи" })),
      h("label", {}, "Уведомление ({name} — имя; пусто — без)", inp(P.profiles, "notify", { placeholder: "Новое о персонаже: {name}" }))),
    on.length ? menuBtnNote(["profiles"]) : null);
}

// ---------- повтор сцен ----------
function replaySection() {
  const list = P.scenes.filter(s => s.replay?.on);
  return h("section", { class: "v-form" },
    h("h2", {}, `Повтор сцен (${list.length})`),
    h("p", { class: "hint" }, "Отметьте сцену галочкой «🎬 В повторе сцен» в её свойствах (вкладка «Сюжет»). Когда игрок увидит сцену, её можно будет пересмотреть из главного меню — например, свидание или важный разговор."),
    list.length ? h("div", { class: "end-list" }, ...list.map(s => h("div", { class: "row" },
      h("span", { class: "fixed" }, "🎬"),
      h("b", {}, s.replay.name || s.title),
      h("span", { class: "muted" }, "сцена «" + (s.title || s.label) + "»"),
      h("button", { class: "mini fixed", onclick: () => gotoNode(s.id) }, "открыть →"))))
      : h("p", { class: "muted" }, "Пока ни одна сцена не отмечена."),
    list.length ? menuBtnNote(["replay"]) : null);
}

// ---------- схема прохождения ----------
const FLOW_LOOK = { seen: "#2b3350", text: "#ffffff", lock: "#3a3d48", lockText: "#8a8fa0", line: "#ffd27a", lineOff: "#8a8f9a", now: "#ffd27a" };
function flowSection() {
  P.flow ||= {};
  const F = P.flow;
  F.look ||= {};
  const on = !!F.on;
  const toggle = h("p", { class: "hint" }, "Дерево сцен для игрока: пройденные сцены подписаны, следующие за ними — «???». Открытое запоминается навсегда, между прохождениями. Сцены стоят так же, как на холсте «Сюжета». Выключается модулем во вкладке «Игра».");
  const col = (k, t) => h("label", { class: "row" }, h("input", { type: "color", value: F.look[k] || FLOW_LOOK[k], oninput: e => { F.look[k] = e.target.value; changed(false); redraw(); } }), h("span", {}, " " + t));
  const pv = h("div", { class: "flow-pv" });
  const redraw = () => {
    const L = k => F.look[k] || FLOW_LOOK[k];
    pv.innerHTML = "";
    const nodes = [[8, 40, "Начало", "seen", 1], [38, 12, "Кафе", "seen", 0], [38, 68, "???", "lock", 0], [70, 12, "???", "lock", 0]];
    if (F.mode === "seen") nodes.splice(2, 2);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 100 100"); svg.setAttribute("preserveAspectRatio", "none");
    svg.innerHTML = `<line x1="28" y1="50" x2="38" y2="22" stroke="${L("line")}" stroke-width="0.8"/>` + (F.mode === "seen" ? "" : `<line x1="28" y1="50" x2="38" y2="78" stroke="${L("lineOff")}" stroke-width="0.4"/><line x1="58" y1="22" x2="70" y2="22" stroke="${L("lineOff")}" stroke-width="0.4"/>`);
    pv.append(svg, ...nodes.map(([x, y, t, st, cur]) => h("div", { class: "flow-node", style: `left:${x}%;top:${y}%;background:${st === "seen" ? L("seen") : L("lock")};color:${st === "seen" ? L("text") : L("lockText")};${cur ? `box-shadow:inset 4px 0 0 ${L("now")}` : ""}` }, t)));
  };
  redraw();
  const hidden = P.scenes.filter(s => s.flowHide);
  return h("section", { class: "v-form" }, h("h2", {}, "🧭 Схема прохождения"), toggle,
    h("label", {}, "Заголовок окна", inp(F, "title", { placeholder: "Схема прохождения" })),
    h("label", {}, "Что видно игроку", h("select", { onchange: e => { F.mode = e.target.value; changed(false); redraw(); } },
      ...[["next", "пройденное и следующие шаги «???»"], ["all", "всё дерево, непройденное — «???»"], ["seen", "только пройденное"]].map(([v, t]) => h("option", { value: v, selected: (F.mode || "next") === v }, t)))),
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: F.replay !== false, onchange: e => { F.replay = e.target.checked; changed(false); } }), " Клик по пройденной сцене в главном меню — пересмотреть её"),
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: F.maps !== false, onchange: e => { F.maps = e.target.checked; changed(false); } }), " Показывать карты 🗺 как узлы схемы"),
    h("h3", {}, "Цвета"),
    h("div", { class: "grid3" }, col("seen", "пройденная сцена"), col("text", "её надпись"), col("now", "текущая сцена")),
    h("div", { class: "grid3" }, col("lock", "«???»"), col("lockText", "надпись «???»"), h("span")),
    h("div", { class: "grid3" }, col("line", "пройденный путь"), col("lineOff", "ещё не пройденный"), h("span")),
    pv,
    h("p", { class: "hint" }, "Концовки красятся в цвет своего вида (хорошая, плохая…). Служебные сцены можно убрать из схемы галочкой «🧭 Показывать в схеме» в свойствах сцены." + (hidden.length ? ` Скрыто сцен: ${hidden.length}.` : "")),
    h("p", { class: "hint" }, "Открыть схему: кнопка главного меню «Схема прохождения» и/или кнопка на экране игры с действием «Открыть → Схему прохождения»."),
    menuBtnNote(["flow"]));
}

// ---------- музыкальная комната ----------
function musicSection() {
  const list = P.music;
  const used = new Set();
  for (const s of P.scenes) for (const l of s.lines) if (l.type === "music" && l.action !== "stop" && l.file) used.add(String(l.file).trim());
  const inList = new Set(list.map(t => String(t.file || "").trim()));
  const cand = [...used].filter(x => !inList.has(x));
  return h("section", { class: "v-form" },
    h("h2", {}, `Музыка (${list.length})`),
    h("p", { class: "hint" }, "Музыкальная комната в главном меню. Трек открывается, когда игрок услышал его в игре; закрытые видны как «???»."),
    ...list.map((t, i) => h("div", { class: "row" },
      h("span", { class: "fixed" }, "♪"),
      h("div", { style: "flex:2" }, audioField(t, "file", "audio/theme.ogg")),
      inp(t, "name", { placeholder: "название трека", style: "flex:1" }),
      h("button", { class: "mini fixed danger", onclick: () => { list.splice(i, 1); changed(true); } }, "✕"))),
    h("div", { class: "row" },
      h("button", { class: "fixed", onclick: () => { list.push({ file: "", name: "" }); changed(true); } }, "+ трек"),
      cand.length ? h("button", { class: "fixed", title: cand.join(", "), onclick: () => { for (const x of cand) list.push({ file: x, name: "" }); changed(true); } }, `+ вся музыка из сцен (${cand.length})`) : null),
    list.length ? menuBtnNote(["music"]) : null);
}

// ---------- проверка сюжета ----------
function storyCheck() {
  const out = [];
  const add = (level, text, id) => out.push({ level, text, id });
  const t = s => `«${s.title || s.label || "без названия"}»`;
  const byId = id => P.scenes.find(s => s.id === id) || P.maps.find(m => m.id === id);
  if (!P.scenes.length) { add("error", "В проекте нет ни одной сцены."); return out; }
  const start = P.scenes.find(s => s.id === P.startScene) || P.scenes[0];
  if (!P.scenes.some(s => s.id === P.startScene)) add("warn", `Стартовая сцена не выбрана — игра начнётся с ${t(start)}.`, start.id);

  // достижимость: обход от стартовой сцены по всем переходам (включая карты и расписания)
  const next = id => {
    const n = byId(id); if (!n) return [];
    const res = edgesOf(n).map(e => e.to);
    if (n.locations) {
      for (const c of P.characters) for (const e of c.schedule || []) if (e.map === n.id && e.target) res.push(e.target);
    }
    return res;
  };
  const seen = new Set([start.id]), queue = [start.id];
  while (queue.length) for (const to of next(queue.shift())) if (!seen.has(to) && byId(to)) { seen.add(to); queue.push(to); }

  for (const s of P.scenes) {
    const where = "Сцена " + t(s);
    if (!seen.has(s.id)) add("warn", `${where} недостижима: в неё не ведёт ни один переход от стартовой сцены.`, s.id);
    if (!s.lines.length) add("warn", `${where} пустая.`, s.id);
    let ended = false;
    s.lines.forEach((l, i) => {
      const n = `${where}, команда ${i + 1}`;
      if (l.type === "jump") { if (!l.target) add("error", `${n}: «Переход» никуда не ведёт.`, s.id); else if (!l.cond) ended = true; }
      if (l.type === "if") {
        if (!l.then && !l.else) add("error", `${n}: у «Условия» не выбрана ни одна сцена.`, s.id);
        if (l.then && l.else) ended = true;
      }
      if (l.type === "choice") {
        const opts = l.options || [];
        if (!opts.length) add("error", `${n}: «Выбор» без вариантов.`, s.id);
        opts.forEach((o, k) => { if (!String(o.text || "").trim()) add("error", `${n}: у варианта ${k + 1} нет текста.`, s.id); });
        if (opts.length && opts.every(o => o.target)) ended = true;
      }
      if (l.type === "battle") {
        const en = P.battle?.enemies || [];
        if (!(l.foes || []).some(id => en.some(e => e.id === id))) add("error", `${n}: в «Бое» не выбраны враги.`, s.id);
      }
      if (l.type === "outfit" && !P.characters.some(x => x.id === l.char)) add("error", `${n}: в команде «Одежда» не выбран персонаж.`, s.id);
      if (l.type === "outfit" && l.outfit && !(P.characters.find(x => x.id === l.char)?.outfits || []).some(o => o.id === l.outfit)) add("error", `${n}: в команде «Одежда» выбран удалённый наряд.`, s.id);
      if (l.type === "phone" && !(P.phone?.contacts || []).some(x => x.id === l.contact)) add("error", `${n}: в команде «Телефон» не выбран контакт.`, s.id);
      if (l.type === "codex" && !(P.codex?.entries || []).some(x => x.id === l.entry && x.name)) add("error", `${n}: в команде «Энциклопедия» не выбрана запись.`, s.id);
      if (l.type === "codex" && !P.codex?.on) add("warn", `${n}: команда «Энциклопедия», но модуль «Энциклопедия» выключен (вкладка «Игра»).`, s.id);
      if (l.type === "profile" && !P.characters.some(x => x.id === l.char && x.profile?.on)) add("error", `${n}: в команде «Профиль» не выбран персонаж с профилем.`, s.id);
      if (l.type === "chapter" && !String(l.num || l.title || "").trim()) add("error", `${n}: у главы нет ни номера, ни названия.`, s.id);
      if (l.type === "weather" && l.kind === "image" && !l.image) add("error", `${n}: в «Погоде» не выбрана картинка частицы.`, s.id);
      if (l.type === "ach" && !P.achievements.some(x => x.id === l.ach)) add("error", `${n}: в команде «Достижение» не выбрано достижение.`, s.id);
      if (l.type === "skill" && !(P.battle?.skills || []).some(x => x.id === l.skill)) add("error", `${n}: в команде «Способность» не выбрана способность.`, s.id);
      if (l.type === "game") {
        const k = l.kind || "code";
        if (k === "code" && !/^\d{1,8}$/.test(String(l.code || ""))) add("error", `${n}: у кодового замка код должен быть из цифр (до 8).`, s.id);
        if (k === "find" && !l.bg) add("error", `${n}: в «Поиске предметов» не выбрана картинка.`, s.id);
        else if (k === "find" && !(l.objs || []).length) add("error", `${n}: в «Поиске предметов» не отмечено ни одного предмета.`, s.id);
        if (k === "search" && !l.bg) add("error", `${n}: в «Обыске» не выбрана картинка локации.`, s.id);
        else if (k === "search" && !(l.objs || []).length) add("error", `${n}: в «Обыске» не отмечено ни одного места.`, s.id);
        if (k === "puzzle" && !l.image) add("error", `${n}: у пазла не выбрана картинка.`, s.id);
        else if (k === "puzzle" && l.mode === "torn" && !(l.torn && l.torn.src === l.image)) add("error", `${n}: порванный пазл ещё не порван — откройте сцену, куски сделаются сами.`, s.id);
        if (k === "present" && !(l.right || []).some(id => P.items.some(x => x.id === id))) add("error", `${n}: в «Предъявить улику» не отмечена верная улика.`, s.id);
        if (k === "board" && ((l.cards || []).length < 2 || !(l.links || []).length)) add("error", `${n}: на доске улик нужно хотя бы 2 карточки и одна правильная связь.`, s.id);
        if (l.win && l.lose) ended = true;
      }
      if (l.type === "map") { if (!l.map || !P.maps.some(m => m.id === l.map)) add("error", `${n}: не выбрана карта.`, s.id); else ended = true; }
      if (l.type === "end") ended = true;
      if (l.type === "say" && !String(l.text || "").trim()) add("warn", `${n}: пустая реплика.`, s.id);
      if (l.type === "item" && !P.items.some(x => x.id === l.item)) add("error", `${n}: не выбран предмет.`, s.id);
      if (l.type === "shop" && !P.shops.some(x => x.id === l.shop)) add("error", `${n}: не выбран магазин.`, s.id);
      if (l.type === "quest" && !P.quests.some(x => x.id === l.quest)) add("error", `${n}: не выбрано задание.`, s.id);
      if (l.type === "note" && !P.notes.some(x => x.id === l.note)) add("error", `${n}: в команде «Блокнот» не выбрана запись.`, s.id);
      if (l.type === "stat" && !P.stats.some(x => x.id === l.stat)) add("error", `${n}: не выбран стат.`, s.id);
    });
    if (s.lines.length && !ended && !s.ending?.on)
      add("warn", `${where} — тупик: после неё игра закончится и вернётся в главное меню. Добавьте переход, выбор или отметьте сцену как концовку.`, s.id);
  }
  for (const m of P.maps) {
    if (!seen.has(m.id)) add("warn", `Карта «${m.name}» недостижима: ни одна сцена не отправляет на неё.`, m.id);
    for (const loc of m.locations || []) {
      const npc = P.characters.some(c => (c.schedule || []).some(e => e.map === m.id && e.loc === loc.id));
      if (!loc.target && !loc.shop && !(loc.events || []).length && !npc) add("warn", `Карта «${m.name}», локация «${loc.name}»: клик по ней ничего не делает.`, m.id);
    }
  }
  for (const sh of P.shops) {
    if (!sh.currency) add("error", `Магазин «${sh.name}»: не выбрано, чем платить.`);
    if (!sh.items.length) add("warn", `Магазин «${sh.name}»: нет товаров.`);
  }
  // то, что создано, но нигде не используется
  const lines = P.scenes.flatMap(s => s.lines);
  const codeText = lines.filter(l => l.type === "set" || l.type === "raw").map(l => l.code || "").join("\n");
  for (const st of P.stats) if (!lines.some(l => l.type === "stat" && l.stat === st.id) && !codeText.includes(st.var)
    && !(moduleOn("items") && P.shops.some(sh => sh.currency === st.id)))
    add("info", `Стат «${st.name || st.var}» нигде не меняется.`);
  if (moduleOn("items")) for (const it of P.items)
    if (!(Number(it.start) > 0) && !lines.some(l => l.type === "item" && l.item === it.id && l.op !== "take") && !P.shops.some(sh => sh.items.some(r => r.item === it.id)))
      add("info", `Предмет «${it.name}» игрок нигде не может получить.`);
  if (moduleOn("quests")) for (const q of P.quests) if (!lines.some(l => l.type === "quest" && l.quest === q.id && (l.state || "active") === "active"))
    add("info", `Задание «${q.name}» нигде не выдаётся.`);
  if (!P.scenes.some(s => s.ending?.on)) add("info", "Ни одна сцена не отмечена как концовка — экрана «Концовки» в игре не будет.");
  // предупреждения генератора и отсутствующие файлы
  try { for (const w of VNGen.generate(P).warnings) add("info", w); } catch (e) { add("error", "Ошибка генерации: " + e.message); }
  for (const w of assetWarnings()) add("warn", w);
  // убираем повторы
  const uniq = new Map(); for (const x of out) uniq.set(x.level + x.text, x);
  return [...uniq.values()];
}
function checkSection() {
  const res = storyCheck();
  const order = { error: 0, warn: 1, info: 2 };
  res.sort((a, b) => order[a.level] - order[b.level]);
  const cnt = l => res.filter(x => x.level === l).length;
  const ICON = { error: "⛔", warn: "⚠️", info: "ℹ️" };
  return h("section", { class: "v-form" },
    h("h2", {}, "Проверка сюжета", h("button", { class: "mini", style: "margin-left:10px", onclick: () => { renderGame(); toast("Проверено"); } }, "↻ проверить снова")),
    h("p", { class: "hint" }, "Ищет недостижимые сцены, тупики, пустые переходы и забытые настройки. ⛔ — сломает игру, ⚠️ — скорее всего ошибка, ℹ️ — на заметку."),
    h("div", { class: "check-sum" }, h("span", {}, `⛔ ${cnt("error")}`), h("span", {}, `⚠️ ${cnt("warn")}`), h("span", {}, `ℹ️ ${cnt("info")}`)),
    res.length ? h("div", { class: "check-list" }, ...res.map(x => h("div", { class: "check-row " + x.level },
      h("span", { class: "ic" }, ICON[x.level]), h("span", { class: "tx" }, x.text),
      x.id ? h("button", { class: "mini fixed", onclick: () => gotoNode(x.id) }, "открыть →") : null)))
      : h("p", {}, "✅ Проблем не найдено."));
}

// иконка: квадрат → PNG нужных размеров для ico, окна и Android
function iconFiles(cv) {
  const S = Math.max(cv.width, cv.height);
  const sq = document.createElement("canvas"); sq.width = sq.height = S;
  sq.getContext("2d").drawImage(cv, (S - cv.width) / 2, (S - cv.height) / 2);
  const at = (size, pad = 0, bg = null) => {
    // ступенчатое уменьшение — мелкие значки остаются чёткими
    let src = sq;
    while (src.width / 2 >= size * (1 - pad)) {
      const half = document.createElement("canvas"); half.width = half.height = Math.round(src.width / 2);
      const hg = half.getContext("2d"); hg.imageSmoothingQuality = "high"; hg.drawImage(src, 0, 0, half.width, half.height); src = half;
    }
    const c = document.createElement("canvas"); c.width = c.height = size;
    const g = c.getContext("2d"); g.imageSmoothingQuality = "high";
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, size, size); }
    const inner = size * (1 - pad), o = (size - inner) / 2;
    g.drawImage(src, o, o, inner, inner);
    return c.toDataURL("image/png");
  };
  // фон Android-иконки — средний цвет непрозрачных пикселей картинки
  const t = document.createElement("canvas"); t.width = t.height = 16;
  const tg = t.getContext("2d", { willReadFrequently: true }); tg.drawImage(sq, 0, 0, 16, 16);
  const d = tg.getImageData(0, 0, 16, 16).data; let r = 0, gg = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; }
  const avg = n ? `rgb(${Math.round(r / n * .6)},${Math.round(gg / n * .6)},${Math.round(b / n * .6)})` : "#1b1b24";
  const bgc = document.createElement("canvas"); bgc.width = bgc.height = 432;
  const bgg = bgc.getContext("2d"); bgg.fillStyle = avg; bgg.fillRect(0, 0, 432, 432);
  const sizes = {}; for (const s of [16, 24, 32, 48, 64, 128, 256]) sizes[s] = at(s);
  // у Android-иконки края обрезаются кругом/«каплей»: рисунок кладём в безопасную середину
  return { window: at(256), sizes, androidFg: at(432, 0.34), androidBg: bgc.toDataURL("image/png") };
}
