// ---- мини-игры: кодовый замок, поиск предметов, пазл ----
// Одна команда сцены «Мини-игра»: тип игры + настройки + что будет при победе и проигрыше.
const GAME_KINDS = {
  code: { name: "Кодовый замок", icon: "🔒", hint: "Игрок набирает код на панели с цифрами. Подсказку к коду спрячьте в сюжете — в записке, на стене, в реплике." },
  find: { name: "Поиск предметов", icon: "🔍", hint: "На картинке надо найти и кликнуть все отмеченные предметы. Обведите их мышкой на картинке ниже." },
  puzzle: { name: "Пазл", icon: "🧩", hint: "Картинка режется на кусочки и перемешивается — собрать обратно. Для порванного письма загрузите картинку письма." },
  search: { name: "Обыск", icon: "🗄", hint: "Игрок осматривает локацию: кликает по местам (ящик, шкаф, картина), читает, что там, и забирает найденные предметы. Обыскал всё — победа." },
  present: { name: "Предъявить улику", icon: "🗂", hint: "Допрос: игрок открывает сумку и выбирает предмет, который докажет его правоту. Поставьте команду сразу после реплики вроде «Докажи!»." },
  pipes: { name: "Трубы и провода", icon: "🔧", hint: "Поле из кусков трубы или провода: клик поворачивает кусок. Нужно провести воду (или ток) от входа слева до выхода справа. Каждый раз поле новое и всегда решаемое." },
  board: { name: "Доска улик", icon: "📌", hint: "Карточки с фактами на доске: игрок соединяет нитками те, что связаны. Все правильные связи найдены — победа." },
  timing: { name: "Шкала-тайминг", icon: "⏱", hint: "По полоске бегает бегунок — нужно остановить его в зелёной зоне. Взлом отмычкой, рыбалка, точный удар, готовка." },
  qte: { name: "Быстрые нажатия", icon: "⚡", hint: "На экране появляются клавиши или кружки — их надо успеть нажать. Погоня, драка, «поймать падающую чашку»." },
  memory: { name: "Мемори", icon: "🃏", hint: "Карточки рубашкой вверх: игрок открывает по две и ищет пары. Картинки — ваши или готовые значки." },
  cipher: { name: "Шифр", icon: "🔤", hint: "Записка зашифрована заменой букв — игрок подбирает буквы, пока текст не станет читаемым." },
  lock: { name: "Взлом", icon: "🗝", hint: "Три вида: круговой замок с отмычкой, замок со штифтами и подбор пароля в компьютере." },
  radio: { name: "Поиск волны", icon: "📻", hint: "Поймать станцию на шкале радио или подогнать волну под образец — из шума проступает сообщение." },
  mash: { name: "Кликер", icon: "👊", hint: "Быстро-быстро кликать, чтобы заполнить шкалу, пока она убывает." },
  rune: { name: "Рисование знака", icon: "✨", hint: "Игрок ведёт мышкой по светящемуся контуру, как на уроке заклинаний. Чем точнее — тем выше процент." },
  cook: { name: "Рецепт", icon: "🧪", hint: "Приготовить зелье, блюдо или коктейль по шагам: положить, нарезать, растолочь, налить, помешать, нагреть." },
  stalk: { name: "Слежка", icon: "🕵", hint: "Игрок идёт, пока цель не смотрит, и замирает, когда она оборачивается. Проследить за незнакомцем или подкрасться к охраннику." },
  touch: { name: "Касания", icon: "👆", hint: "Игрок касается разных мест на картинке: где-то будет реакция, а где-то пока нельзя — например, пока мало доверия." },
};
const PUZZLE_MODES = [
  ["torn", "порванные куски", "Картинка рвётся на неровные куски, они разбросаны по экрану. Игрок перетаскивает их мышкой на место — кусок защёлкивается, если поставить его рядом со своим местом."],
  ["swap", "поменять местами", "Ровные квадраты: клик по кусочку, потом по другому — они меняются местами."],
  ["slide", "пятнашки", "Один кусочек убран, остальные сдвигаются в пустое место."],
];
const puzzleMode = l => PUZZLE_MODES.find(m => m[0] === l.mode) || PUZZLE_MODES.find(m => m[0] === "swap");
const gameKindOf = l => GAME_KINDS[l.kind] ? l.kind : "code";
function gameTitle(l) { const k = GAME_KINDS[gameKindOf(l)]; return l.light && ["find", "search"].includes(l.kind) ? `🔦 ${k.name} с фонариком` : `${k.icon} ${k.name}`; }
// поиск, обыск и фонарик — одна кнопка, вид выбирается внутри
const SEEK = ["find", "search"];

function gameEditor(l) {
  const kind = gameKindOf(l);
  const out = [
    h("div", { class: "seg wrap" }, ...Object.entries(GAME_KINDS).filter(([k]) => k !== "search").map(([k, g]) => k === "find"
      ? h("button", { class: SEEK.includes(kind) ? "on" : "", onclick: () => { if (!SEEK.includes(l.kind)) { l.kind = "find"; changed(true); } } }, "🔍 Поиск и обыск")
      : h("button", { class: kind === k ? "on" : "", onclick: () => { l.kind = k; changed(true); } }, `${g.icon} ${g.name}`))),
    SEEK.includes(kind) ? h("div", { class: "seg wrap" }, ...[["find", "🔍 Найти предметы"], ["search", "🗄 Обыск"], ["light", "🔦 С фонариком"]].map(([k, t]) =>
      h("button", { class: (l.light ? "light" : kind) === k ? "on" : "", onclick: () => { if (k === "light") l.light = true; else { l.light = false; l.kind = k; } changed(true); } }, t))) : null,
    SEEK.includes(kind) && l.light ? h("div", {}, h("label", { class: "field-label" }, "Что делать в темноте", h("div", { class: "seg wrap" }, ...[["find", "искать предметы"], ["search", "осматривать места"]].map(([k, t]) =>
        h("button", { class: kind === k ? "on" : "", onclick: () => { l.kind = k; changed(true); } }, t)))),
      h("div", { class: "grid-fields", style: "grid-template-columns:1fr 1fr" }, numF(l, "lightR", "Пятно света, %", "18", { min: "5", max: "60", title: "Радиус в процентах высоты экрана" }), numF(l, "dark", "Темнота, %", "96", { min: "30", max: "100", title: "100 — вокруг не видно ничего" })),
      h("div", { class: "muted", style: "font-size:11px" }, "Экран тёмный, свет идёт за мышкой. На телефоне: первое касание светит, второе — нажимает.")) : null,
    h("div", { class: "muted", style: "font-size:11px" }, GAME_KINDS[kind].hint),
    h("label", { class: "field-label" }, kind === "present" ? "Вопрос сверху" : "Заголовок сверху (необязательно)",
      inp(l, "title", { placeholder: { code: "Сейф в кабинете", lock: "Дверь кладовой", radio: "Поймайте волну", mash: "Выбейте дверь", stalk: "Не упустите незнакомца", rune: "Начертите знак", cook: "Сонное зелье", touch: "Погладьте кошку", find: "Найдите улики", puzzle: "Соберите письмо", search: "Обыщите кабинет", pipes: "Почините водопровод", present: "Чем вы это докажете?", board: "Что здесь связано?" }[kind] })),
  ];
  if (kind === "present") out.push(...presentFields(l));
  if (kind === "board") out.push(...boardFields(l));
  if (kind === "code") out.push(...codeFields(l));
  if (kind === "find") out.push(...findFields(l));
  if (kind === "search") out.push(...findFields(l, true));
  if (kind === "puzzle") out.push(...puzzleFields(l));
  if (kind === "pipes") out.push(...pipesFields(l));
  if (kind === "timing") out.push(...timingFields(l));
  if (kind === "qte") out.push(...qteFields(l));
  if (kind === "memory") out.push(...memoryFields(l));
  if (kind === "cipher") out.push(...cipherFields(l));
  if (kind === "lock") out.push(...lockFields(l));
  if (kind === "radio") out.push(...radioFields(l));
  if (kind === "mash") out.push(...mashFields(l));
  if (kind === "rune") out.push(...runeFields(l));
  if (kind === "cook") out.push(...cookFields(l));
  if (kind === "stalk") out.push(...stalkFields(l));
  if (kind === "touch") out.push(...touchGameFields(l));
  out.push(...resultFields(l));
  return out;
}

function codeFields(l) {
  const ok = /^\d{1,8}$/.test(String(l.code || ""));
  return [
    h("div", { class: "grid-fields", style: "grid-template-columns:minmax(0,1fr) 110px" },
      h("label", {}, "Код (только цифры, до 8)", inp(l, "code", { class: "mono" + (ok ? "" : " bad"), inputmode: "numeric", placeholder: "1234",
        after: e => e.target.classList.toggle("bad", !/^\d{1,8}$/.test(e.target.value)) })),
      h("label", {}, "Попыток", inp(l, "tries", { type: "number", min: "0", placeholder: "без лимита" }))),
    h("label", { class: "field-label" }, "Подсказка на замке (необязательно)", inp(l, "hint", { placeholder: "напр. Год основания города" })),
    h("label", { class: "field-label" }, "Картинка за замком (необязательно — иначе видна текущая сцена)",
      h("div", { class: "row" }, ...imageField(l, "bg", "напр. bg safe", stem => "bg " + imgWord(stem), "bg", true))),
    h("div", { class: "muted", style: "font-size:11px" }, "Код можно набирать и с клавиатуры. Неверный код стирается; когда попытки кончатся — проигрыш."),
  ];
}

// картинка как ресурс проекта: url для превью или null
const gameImgUrl = name => { const a = assets.images.find(i => i.name === String(name || "").trim().toLowerCase()); return a ? assetUrl(a.rel) : null; };

function findFields(l, search = false) {
  return [
    h("label", { class: "field-label" }, search ? "Локация, которую обыскивают" : "Картинка, на которой ищут",
      h("div", { class: "row" }, ...imageField(l, "bg", "напр. bg room", stem => "bg " + imgWord(stem), "bg", true))),
    ...zoneBlock(l, search ? "search" : "find"),
    ...(search ? [
      h("label", { class: "chk" }, h("input", { type: "checkbox", checked: l.glow !== false, onchange: e => { l.glow = e.target.checked; changed(false); } }),
        " подсвечивать место при наведении мыши"),
      h("div", { class: "muted", style: "font-size:11px" }, "Игрок кликает по местам в любом порядке. Каждое место показывает текст «что видит герой» и один раз отдаёт предмет. Кнопка «Закончить обыск»: если осмотрено всё — победа, иначе — проигрыш (его можно никуда не вести). Если отметить места «🔑 главное», обыск заканчивается победой, как только все они найдены: остальное больше не кликается, а клик в любом месте закрывает обыск."),
    ] : [
    h("div", { class: "grid-fields", style: "grid-template-columns:110px" },
      h("label", {}, "Время, с", inp(l, "limit", { type: "number", min: "0", placeholder: "без лимита" }))),
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: l.showList !== false, onchange: e => { l.showList = e.target.checked; changed(false); } }),
      " показывать игроку список, что искать"),
    h("div", { class: "muted", style: "font-size:11px" }, "Если предмет уже нарисован на фоне — просто обведите его. Если нет — задайте ему «свою картинку», она появится в рамке."),
    ]),
  ];
}

function puzzleFields(l) {
  const url = gameImgUrl(l.image);
  // пропорции картинки нужны игре, чтобы кусочки не растягивались
  if (url) { const im = new Image(); im.onload = () => { const a = Math.round(im.naturalWidth / im.naturalHeight * 1000) / 1000; if (a && a !== l.aspect) { l.aspect = a; scheduleSave(); } }; im.src = url; }
  const mode = puzzleMode(l);
  const cols = Math.max(2, Math.min(8, Number(l.cols) || 3)), rows = Math.max(2, Math.min(8, Number(l.rows) || 3));
  const torn = mode[0] === "torn";
  const tornOk = torn && tornFresh(l, cols, rows);
  if (torn && url && !tornOk && !TEARING.has(l)) tearPuzzle(l, url, cols, rows); // порвать сразу, как только всё выбрано
  const prev = url ? h("div", { class: "mg-puz" + (torn ? " torn" : ""), style: `aspect-ratio:${l.aspect || 1.5};background-image:url("${url}");--c:${cols};--r:${rows}` }) : null;
  if (prev && tornOk) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 1 1"); svg.setAttribute("preserveAspectRatio", "none");
    for (const p of l.torn.polys) {
      const pg = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
      pg.setAttribute("points", p.join(" ")); svg.append(pg);
    }
    prev.append(svg);
  }
  return [
    h("label", { class: "field-label" }, "Картинка (письмо, фото, рисунок)",
      h("div", { class: "row" }, ...imageField(l, "image", "напр. letter", stem => imgWord(stem), "sprite", true))),
    prev,
    torn && url ? h("div", { class: "row" },
      h("button", { disabled: TEARING.has(l), onclick: () => tearPuzzle(l, url, cols, rows, true) }, TEARING.has(l) ? "Рву…" : "🔀 Порвать по-другому"),
      h("span", { class: "muted", style: "font-size:11px" }, tornOk ? `Кусков: ${l.torn.polys.length}. Они сохранены в game/images/vne_puzzle.` : "")) : null,
    h("div", { class: "grid-fields", style: "grid-template-columns:1fr 1fr 110px" },
      h("label", {}, "Столбцов", inp(l, "cols", { type: "number", min: "2", max: "8", placeholder: "3", after: () => changed(true) })),
      h("label", {}, "Рядов", inp(l, "rows", { type: "number", min: "2", max: "8", placeholder: "3", after: () => changed(true) })),
      h("label", {}, "Время, с", inp(l, "limit", { type: "number", min: "0", placeholder: "без лимита" }))),
    h("div", { class: "seg wrap" }, ...PUZZLE_MODES.map(([v, t]) =>
      h("button", { class: mode[0] === v ? "on" : "", onclick: () => { l.mode = v; changed(true); } }, t))),
    h("div", { class: "muted", style: "font-size:11px" }, mode[2], ` Кусочков: ${cols * rows}.`),
  ];
}

function resultFields(l) {
  const rows = [
    h("div", { class: "mg-sep" }, "Результат"),
    h("div", { class: "grid-fields", style: "grid-template-columns:minmax(0,1fr) minmax(0,1fr)" },
      h("label", {}, "✔ Победа →", sceneSelect(l, "win", "— продолжить сцену —")),
      h("label", {}, "✘ Проигрыш →", sceneSelect(l, "lose", "— продолжить сцену —"))),
  ];
  // награда за победу: стат и/или предмет
  const rew = [];
  if (P.stats.length) rew.push(h("select", { onchange: e => { l.winStat = e.target.value; changed(true); } },
      h("option", { value: "" }, "— без стата —"), ...P.stats.map(s => h("option", { value: s.id, selected: s.id === l.winStat }, s.name || s.var))),
    l.winStat ? inp(l, "winVal", { type: "number", class: "stat-val", placeholder: "+10" }) : null);
  if (moduleOn("items") && P.items.length) rew.push(h("select", { onchange: e => { l.winItem = e.target.value; changed(true); } },
    h("option", { value: "" }, "— без предмета —"), ...P.items.map(x => h("option", { value: x.id, selected: x.id === l.winItem }, "+ " + x.name))));
  if (rew.length) rows.push(h("label", { class: "field-label" }, "Награда за победу", h("div", { class: "row" }, ...rew)));
  rows.push(h("label", { class: "chk" }, h("input", { type: "checkbox", checked: l.cancel !== false, onchange: e => { l.cancel = e.target.checked; changed(false); } }),
      l.kind === "search" ? " можно закончить обыск, не осмотрев всё (это проигрыш)" : " игрок может отказаться (кнопка «Уйти» — это проигрыш)"),
    ...skipFields(l),
    h("div", { class: "muted", style: "font-size:11px" }, "Итог запоминается в переменной ", h("code", {}, "vne_won"),
      " (True — победа). Если сцены не выбраны, история идёт дальше по этой сцене."));
  return rows;
}

// ---- пропуск: кнопка «Пропустить» после нескольких неудач ----
function skipFields(l) {
  const box = h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!l.skip, onchange: e => { l.skip = e.target.checked; changed(true); } }), " можно пропустить (кнопка «Пропустить»)");
  if (!l.skip) return [box];
  const s = VNGen.gameSkip(l), as = ["lose", "to"].includes(l.skipAs) ? l.skipAs : "win", again = s.again && l.skipAgain !== false;
  const text = s.time ? "Проиграть в этой игре нельзя, поэтому кнопка появляется по времени."
    : (s.errs ? "Попытки здесь не ограничены, поэтому неудача — каждая ошибка (и выход из игры)." : "Неудача — это проигрыш или выход из игры.") +
      (s.errs || again ? "" : " Счёт копится: кнопка появится, когда сюжет снова приведёт в эту игру.");
  return [box, h("div", { class: "z-need" },
    h("div", { class: "grid-fields", style: "grid-template-columns:1fr" }, s.time
      ? numF(l, "skipT", "Через сколько секунд показать кнопку", String(s.sec), { title: "0 — сразу" })
      : numF(l, "skipN", "После скольких неудач показать кнопку", String(s.def), { title: "0 — кнопка видна сразу" })),
    s.again ? chkF(l, "skipAgain", "после проигрыша предлагать «Ещё раз»", true) : null,
    h("label", { class: "field-label" }, "Пропуск считается как", h("div", { class: "seg wrap" }, ...[["win", "победа"], ["lose", "проигрыш"], ["to", "своя сцена"]].map(([v, t]) =>
      h("button", { class: as === v ? "on" : "", onclick: () => { l.skipAs = v; changed(true); } }, t)))),
    as === "to" ? h("label", { class: "field-label" }, "⏭ Пропустил →", sceneSelect(l, "skipTo", "— выберите сцену —")) : null,
    h("div", { class: "muted", style: "font-size:11px" }, text, as === "win" ? " За пропуск игрок получит и награду за победу." : as === "to" ? " Награды за пропуск нет." : ""))];
}

// ---- предъявить улику: какой предмет из сумки «верный» ----
function presentFields(l) {
  l.right ||= [];
  if (!moduleOn("items") || !P.items.length) return [
    h("div", { class: "muted" }, "Улики — это предметы из сумки игрока. Включите модуль «Предметы» и создайте предметы (записка, фото, ключ…)."),
    h("button", { onclick: () => setView("items") }, "Открыть «Предметы» →")];
  const tries = Math.max(0, Math.floor(Number(l.tries) || 0));
  return [
    h("div", { class: "field-label" }, "Верная улика (можно несколько — подойдёт любая из отмеченных)"),
    h("div", { class: "mg-items" }, ...P.items.map(it => h("label", { class: "chk" + (l.right.includes(it.id) ? " on" : "") },
      h("input", { type: "checkbox", checked: l.right.includes(it.id), onchange: e => {
        l.right = e.target.checked ? [...l.right, it.id] : l.right.filter(x => x !== it.id); changed(true); } }),
      it.icon ? imageThumb(it.icon) : null, " ", it.name))),
    h("div", { class: "grid-fields", style: "grid-template-columns:110px minmax(0,1fr)" },
      h("label", {}, "Попыток", inp(l, "tries", { type: "number", min: "0", placeholder: "без лимита" })),
      h("label", {}, "Ответ на неверную улику", inp(l, "wrong", { placeholder: "Это здесь ни при чём." }))),
    h("div", { class: "muted", style: "font-size:11px" },
      "Игрок видит только то, что у него есть в сумке — улику нужно сначала дать ему (команда «Предмет» или поиск предметов). ",
      tries === 1 ? "Одна попытка: неверная улика — сразу проигрыш." : tries ? `После ${tries} неверных — проигрыш.` : "Без лимита: можно пробовать, пока не угадает или не нажмёт «Уйти».",
      !l.right.length ? h("b", { style: "color:var(--warn)" }, " Отметьте верную улику.") : null),
  ];
}

// ---- доска улик: карточки на доске и правильные связи между ними ----
function boardFields(l) {
  l.cards ||= []; l.links ||= [];
  const scr = status.screen || { w: 1280, h: 720 };
  const url = gameImgUrl(l.bg);
  const board = h("div", { class: "mg-board" + (url ? " img" : ""), style: `aspect-ratio:${scr.w} / ${scr.h};${url ? `background-image:url("${url}")` : ""}` });
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "mg-threads"); svg.setAttribute("viewBox", "0 0 100 100"); svg.setAttribute("preserveAspectRatio", "none");
  board.append(svg);
  let pick = null; // первая карточка при соединении
  const cardOf = id => l.cards.find(c => c.id === id);
  const linked = (a, b) => l.links.findIndex(p => (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a));
  const PIN = 8; // булавка у верхнего края карточки (карточка — 20% высоты), в процентах доски
  const draw = () => {
    board.querySelectorAll(".mg-card").forEach(e => e.remove());
    svg.innerHTML = "";
    for (const [a, b] of l.links) {
      const A = cardOf(a), B = cardOf(b); if (!A || !B) continue;
      const ln = document.createElementNS("http://www.w3.org/2000/svg", "line");
      ln.setAttribute("x1", A.x); ln.setAttribute("y1", A.y - PIN); ln.setAttribute("x2", B.x); ln.setAttribute("y2", B.y - PIN);
      svg.append(ln);
    }
    l.cards.forEach((c, i) => {
      const im = gameImgUrl(c.img);
      board.insertBefore(h("div", { class: "mg-card" + (pick === c.id ? " pick" : ""), "data-id": c.id, style: `left:${c.x}%;top:${c.y}%` },
        h("i", {}), im ? h("img", { src: im }) : null, h("span", {}, c.text || `карточка ${i + 1}`)), svg);
    });
  };
  board.addEventListener("mousedown", e => {
    const el = e.target.closest(".mg-card"); if (!el || e.button !== 0) return;
    e.preventDefault();
    const c = cardOf(el.dataset.id), r = board.getBoundingClientRect();
    const sx = e.clientX, sy = e.clientY, ox = c.x, oy = c.y;
    let moved = false;
    const move = ev => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
      moved = true;
      c.x = Math.round(Math.max(8, Math.min(92, ox + (ev.clientX - sx) / r.width * 100)) * 10) / 10;
      c.y = Math.round(Math.max(11, Math.min(89, oy + (ev.clientY - sy) / r.height * 100)) * 10) / 10;
      draw();
    };
    const up = () => {
      window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up);
      if (moved) return changed(false);
      // клик без перетаскивания: первая карточка — выбрать, вторая — связать (или развязать)
      if (!pick) { pick = c.id; return draw(); }
      if (pick !== c.id) { const k = linked(pick, c.id); if (k >= 0) l.links.splice(k, 1); else l.links.push([pick, c.id]); pick = null; return changed(true); }
      pick = null; draw();
    };
    window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
  });
  draw();
  const addCard = () => {
    const n = l.cards.length, col = n % 5, row = Math.floor(n / 5) % 3;
    l.cards.push({ id: "c" + Date.now().toString(36), text: "", img: "", x: 12 + col * 19, y: 22 + row * 28 });
    changed(true);
  };
  const name = c => (c.text || "").trim() || `карточка ${l.cards.indexOf(c) + 1}`;
  // связать две карточки списками — для тех, кому неудобно кликать по доске
  function linkAdder() {
    const opts = () => l.cards.map(c => h("option", { value: c.id }, name(c)));
    const a = h("select", {}, ...opts()), b = h("select", {}, ...opts());
    b.value = l.cards[1].id;
    return h("div", { class: "row mg-linkadd" }, "🧵", a, "—", b,
      h("button", { onclick: () => {
        if (a.value === b.value) return toast("Выберите две разные карточки");
        if (linked(a.value, b.value) >= 0) return toast("Эти карточки уже связаны");
        l.links.push([a.value, b.value]); changed(true);
      } }, "+ связь"));
  }
  const mistakes = Math.max(0, Math.floor(Number(l.mistakes) || 0));
  return [
    l.cards.length ? board : null,
    h("div", { class: "muted", style: "font-size:11px" }, l.cards.length
      ? "Тяните карточку — переставить. Клик по одной карточке, потом по другой — правильная связь (нитка); повторно — убрать."
      : "Добавьте карточки с фактами: имена, места, улики, время."),
    h("div", { class: "mg-objs" }, ...l.cards.map((c, i) => h("div", { class: "mg-obj" },
      h("b", {}, String(i + 1)),
      inp(c, "text", { placeholder: "факт, напр. «Нож в саду»", after: () => draw() }),
      h("button", { class: "mini", title: "Удалить", onclick: () => { l.cards.splice(i, 1); l.links = l.links.filter(p => p[0] !== c.id && p[1] !== c.id); changed(true); } }, "✕"),
      h("div", { class: "mg-obj-img" }, ...imageField(c, "img", "картинка на карточке (необяз.)", stem => imgWord(stem)))))),
    h("button", { onclick: addCard }, "+ карточка"),
    l.cards.length >= 2 ? linkAdder() : null,
    l.cards.length < 2 || !l.links.length ? h("div", { class: "mg-warn" },
      l.cards.length < 2 ? "Нужно хотя бы 2 карточки." : "Нет ни одной правильной связи — в игре доска будет пропущена.",
      l.cards.length >= 2 ? " Свяжите карточки: выберите их выше и нажмите «+ связь» или кликните по одной карточке на доске, потом по другой." : "") : null,
    l.links.length ? h("div", { class: "mg-links" }, h("div", { class: "field-label" }, `Правильные связи (${l.links.length})`),
      ...l.links.map((p, k) => cardOf(p[0]) && cardOf(p[1]) ? h("div", { class: "row" },
        h("span", {}, `🧵 ${name(cardOf(p[0]))} — ${name(cardOf(p[1]))}`),
        h("button", { class: "mini fixed", title: "Убрать связь", onclick: () => { l.links.splice(k, 1); changed(true); } }, "✕")) : null)) : null,
    h("div", { class: "grid-fields", style: "grid-template-columns:110px minmax(0,1fr)" },
      h("label", {}, "Ошибок можно", inp(l, "mistakes", { type: "number", min: "0", placeholder: "без лимита" })),
      h("label", {}, "Фон доски (необяз.)", h("div", { class: "row" }, ...imageField(l, "bg", "иначе — пробковая доска", stem => "bg " + imgWord(stem), "bg", true)))),
    h("div", { class: "muted", style: "font-size:11px" }, "Игрок соединяет карточки так же — кликом по двум. Неверная нитка мигает и исчезает",
      mistakes ? `; после ${mistakes} ошибок — проигрыш.` : ", ошибки не ограничены.",
      " Лишние карточки без связей — хорошие «обманки»."),
  ];
}

// ---- порванный пазл: рвём картинку на неровные куски прямо в редакторе ----
const TEARING = new Set();
const tornFresh = (l, cols, rows) => !!(l.torn && l.torn.src === l.image && l.torn.cols === cols && l.torn.rows === rows && (l.torn.polys || []).length === cols * rows);

// неровная сетка: узлы сдвинуты, внутренние края — рваные ломаные (общие для соседних кусков)
function tornShapes(cols, rows, aspect, seed) {
  let s = (seed >>> 0) || 1;
  const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const cw = aspect / cols, ch = 1 / rows, cell = Math.min(cw, ch);
  const V = [];
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    let x = c * cw, y = r * ch;
    if (c > 0 && c < cols) x += (rnd() - 0.5) * cw * 0.45;
    if (r > 0 && r < rows) y += (rnd() - 0.5) * ch * 0.45;
    V.push([x, y]);
  }
  const at = (r, c) => V[r * (cols + 1) + c];
  const edge = (a, b, rough) => {
    if (!rough) return [a, b];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    const bulge = (rnd() * 2 - 1) * cell * 0.16, n = 18, pts = [a];
    for (let k = 1; k < n; k++) {
      const t = k / n + (rnd() - 0.5) * 0.5 / n;
      const off = bulge * Math.sin(Math.PI * t) + (rnd() - 0.5) * cell * 0.07;
      pts.push([a[0] + dx * t + nx * off, a[1] + dy * t + ny * off]);
    }
    pts.push(b);
    return pts;
  };
  const H = [], Vt = [];
  for (let r = 0; r <= rows; r++) { H[r] = []; for (let c = 0; c < cols; c++) H[r][c] = edge(at(r, c), at(r, c + 1), r > 0 && r < rows); }
  for (let r = 0; r < rows; r++) { Vt[r] = []; for (let c = 0; c <= cols; c++) Vt[r][c] = edge(at(r, c), at(r + 1, c), c > 0 && c < cols); }
  const polys = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const pts = [...H[r][c], ...Vt[r][c + 1].slice(1), ...H[r + 1][c].slice().reverse().slice(1), ...Vt[r][c].slice().reverse().slice(1, -1)];
    polys.push(pts.map(([x, y]) => [+(Math.min(1, Math.max(0, x / aspect))).toFixed(4), +(Math.min(1, Math.max(0, y))).toFixed(4)].join(",")));
  }
  return polys;
}

async function tearPuzzle(l, url, cols, rows, again = false) {
  if (TEARING.has(l)) return;
  if (!status.projectOk) return toast("Сначала укажите проект Ren'Py в настройках", true);
  TEARING.add(l);
  if (again) changed(false);
  try {
    const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error("не удалось открыть картинку")); im.src = url; });
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const W = Math.round(img.naturalWidth * k), Hh = Math.round(img.naturalHeight * k);
    const polys = tornShapes(cols, rows, W / Hh, again || !l.torn ? Date.now() : (l.torn.seed || Date.now()));
    const key = "pz" + Date.now().toString(36);
    const edgeW = Math.max(3, W / 260);
    const boxes = [];
    for (let i = 0; i < polys.length; i++) {
      const pts = polys[i].map(p => p.split(",").map(Number)).map(([x, y]) => [x * W, y * Hh]);
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      const bx = Math.max(0, Math.floor(Math.min(...xs))), by = Math.max(0, Math.floor(Math.min(...ys)));
      const bw = Math.min(W, Math.ceil(Math.max(...xs))) - bx, bh = Math.min(Hh, Math.ceil(Math.max(...ys))) - by;
      const cv = document.createElement("canvas"); cv.width = bw; cv.height = bh;
      const g = cv.getContext("2d");
      g.translate(-bx, -by);
      g.beginPath(); pts.forEach(([x, y], j) => j ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath();
      g.save(); g.clip();
      g.drawImage(img, 0, 0, W, Hh);
      g.lineWidth = edgeW; g.strokeStyle = "rgba(246,241,228,0.95)"; g.stroke(); // светлая кромка рваной бумаги
      g.restore();
      const blob = await new Promise(res => cv.toBlob(res, "image/png"));
      await uploadFile(blob, `images/vne_puzzle/${key}_${i}.png`, true);
      boxes.push([bx / W, by / Hh, bw / W, bh / Hh].map(v => +v.toFixed(4)));
    }
    l.torn = { key, src: l.image, cols, rows, seed: Date.now(), polys, boxes };
    l.aspect = Math.round(W / Hh * 1000) / 1000;
    await loadAssets();
  } catch (e) { toast("Не удалось порвать картинку: " + e.message, true); }
  TEARING.delete(l);
  changed(true);
}

// ---- трубы и провода: поле генерируется в игре, здесь — размер, вид и пример ----
const pipesSize = l => [Math.max(3, Math.min(8, Math.floor(Number(l.pcols) || 5))), Math.max(3, Math.min(7, Math.floor(Number(l.prows) || 4)))];
// пример поля для превью: тот же способ, что и в игре — случайный путь слева направо + лишние куски
function pipesSample(cols, rows) {
  const R = n => Math.floor(Math.random() * n);
  const start = [R(rows), 0], key = ([r, c]) => r * cols + c;
  const nb = ([r, c]) => [[r - 1, c], [r, c + 1], [r + 1, c], [r, c - 1]].filter(([y, x]) => y >= 0 && y < rows && x >= 0 && x < cols);
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = R(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const seen = new Set([key(start)]), stack = [[start, shuffle(nb(start))]];
  while (stack.length && stack[stack.length - 1][0][1] !== cols - 1) {
    const top = stack[stack.length - 1];
    if (!top[1].length) { stack.pop(); continue; }
    const n = top[1].pop();
    if (!seen.has(key(n))) { seen.add(key(n)); stack.push([n, shuffle(nb(n))]); }
  }
  const path = stack.map(x => x[0]), m = Array(cols * rows).fill(0), on = new Set(path.map(key));
  const dir = (a, b) => b[0] < a[0] ? 1 : b[1] > a[1] ? 2 : b[0] > a[0] ? 4 : 8;
  path.forEach((p, k) => { m[key(p)] = (k ? dir(p, path[k - 1]) : 8) | (k < path.length - 1 ? dir(p, path[k + 1]) : 2); });
  const rot = x => ((x << 1) | (x >> 3)) & 15;
  for (let i = 0; i < m.length; i++) if (!on.has(i)) { let x = [5, 3, 3, 7, 5][R(5)]; for (let k = R(4); k; k--) x = rot(x); m[i] = x; }
  return { m, on, rs: start[0], re: path[path.length - 1][0] };
}
function pipesFields(l) {
  const [cols, rows] = pipesSize(l);
  const wires = l.theme === "wires";
  const S = pipesSample(cols, rows), ts = 30, pad = 18, w = cols * ts + pad * 2, hgt = rows * ts;
  const on = wires ? "#ffd24a" : "#4fb3ff", off = wires ? "#6b6b6b" : "#7d8799", pw = wires ? 4 : 9;
  const svgNS = "http://www.w3.org/2000/svg", svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", `0 0 ${w} ${hgt}`); svg.setAttribute("class", "mg-pipes");
  const line = (x1, y1, x2, y2, c) => { const e = document.createElementNS(svgNS, "line"); Object.entries({ x1, y1, x2, y2, stroke: c, "stroke-width": pw, "stroke-linecap": "square" }).forEach(([k, v]) => e.setAttribute(k, v)); svg.append(e); };
  for (let i = 0; i < S.m.length; i++) {
    const cx = pad + (i % cols) * ts + ts / 2, cy = Math.floor(i / cols) * ts + ts / 2, c = S.on.has(i) ? on : off, x = S.m[i];
    const r = document.createElementNS(svgNS, "rect");
    Object.entries({ x: cx - ts / 2 + 1, y: cy - ts / 2 + 1, width: ts - 2, height: ts - 2, fill: "#1b1d26" }).forEach(([k, v]) => r.setAttribute(k, v)); svg.append(r);
    if (x & 1) line(cx, cy, cx, cy - ts / 2, c); if (x & 2) line(cx, cy, cx + ts / 2, cy, c);
    if (x & 4) line(cx, cy, cx, cy + ts / 2, c); if (x & 8) line(cx, cy, cx - ts / 2, cy, c);
  }
  line(0, S.rs * ts + ts / 2, pad, S.rs * ts + ts / 2, on); line(w - pad, S.re * ts + ts / 2, w, S.re * ts + ts / 2, on);
  return [
    h("div", { class: "seg" }, ...[["pipes", "💧 трубы (вода)"], ["wires", "⚡ провода (ток)"]].map(([v, t]) =>
      h("button", { class: (l.theme || "pipes") === v ? "on" : "", onclick: () => { l.theme = v; changed(true); } }, t))),
    h("div", { class: "mg-pipes-wrap", title: "Пример уже собранного поля. В игре куски будут повёрнуты случайно." }, svg),
    h("div", { class: "grid-fields", style: "grid-template-columns:1fr 1fr 110px" },
      h("label", {}, "Столбцов", inp(l, "pcols", { type: "number", min: "3", max: "8", placeholder: "5", after: () => changed(true) })),
      h("label", {}, "Рядов", inp(l, "prows", { type: "number", min: "3", max: "7", placeholder: "4", after: () => changed(true) })),
      h("label", {}, "Время, с", inp(l, "limit", { type: "number", min: "0", placeholder: "без лимита" }))),
    h("div", { class: "muted", style: "font-size:11px" }, `Поле ${cols}×${rows}. Выше — пример собранного поля; в игре куски перемешаны, а лишние куски сбивают с толку. Чем больше поле, тем сложнее.`),
  ];
}

// ---- общее: картинка за игрой ----
const mgBgField = l => h("label", { class: "field-label" }, "Картинка за игрой (необязательно — иначе видна текущая сцена)",
  h("div", { class: "row" }, ...imageField(l, "bg", "напр. bg street", stem => "bg " + imgWord(stem), "bg", true)));
const mgNote = t => h("div", { class: "muted", style: "font-size:11px" }, t);

// ---- шкала-тайминг ----
const TM_SPEEDS = [["2.2", "медленно"], ["1.5", "средне"], ["1", "быстро"], ["0.6", "очень быстро"]];
function timingFields(l) {
  const zone = Math.max(3, Math.min(60, Number(l.zone) || 15)), spd = String(l.speed || "1.5");
  const bar = h("div", { class: "mg-tm" }, h("div", { class: "mg-tm-zone", style: `left:${(100 - zone) / 2}%;width:${zone}%` }), h("div", { class: "mg-tm-cur", style: `animation-duration:${Number(spd) || 1.5}s` }));
  return [
    bar,
    h("label", { class: "field-label" }, "Скорость бегунка",
      h("div", { class: "seg wrap" }, ...TM_SPEEDS.map(([v, t]) => h("button", { class: (TM_SPEEDS.some(x => x[0] === spd) ? spd : "") === v ? "on" : "", onclick: () => { l.speed = v; changed(true); } }, t)),
        inp(l, "speed", { type: "number", min: "0.3", max: "5", step: "0.1", class: "stat-val", title: "Секунд на один проход полоски", after: () => changed(true) }))),
    h("div", { class: "grid-fields", style: "grid-template-columns:1fr 1fr 1fr" },
      h("label", {}, "Зелёная зона, % полоски", inp(l, "zone", { type: "number", min: "3", max: "60", placeholder: "15", after: () => changed(true) })),
      h("label", {}, "Нужно попаданий", inp(l, "hits", { type: "number", min: "1", max: "20", placeholder: "1" })),
      h("label", {}, "Промахов можно", inp(l, "tries", { type: "number", min: "0", placeholder: "3", title: "0 — сколько угодно" }))),
    mgBgField(l),
    mgNote("Бегунок ходит туда-обратно; игрок останавливает его пробелом, Enter или кнопкой «Стоп!». После каждого попадания зона прыгает в новое место. Подходит для взлома, рыбалки, точного удара, готовки."),
  ];
}

// ---- быстрые нажатия ----
const QTE_MODES = [["arrows", "⬆ стрелки"], ["letters", "🔤 буквы W A S D Q E"], ["click", "🖱 клики по кружкам"]];
const QTE_TIMES = [["2.5", "спокойно"], ["1.5", "средне"], ["1", "быстро"], ["0.7", "очень быстро"]];
function qteFields(l) {
  const mode = QTE_MODES.some(m => m[0] === l.mode) ? l.mode : "arrows", tm = String(l.time || "1.5");
  return [
    h("div", { class: "seg wrap" }, ...QTE_MODES.map(([v, t]) => h("button", { class: mode === v ? "on" : "", onclick: () => { l.mode = v; changed(true); } }, t))),
    h("label", { class: "field-label" }, "Время на одно нажатие",
      h("div", { class: "seg wrap" }, ...QTE_TIMES.map(([v, t]) => h("button", { class: (QTE_TIMES.some(x => x[0] === tm) ? tm : "") === v ? "on" : "", onclick: () => { l.time = v; changed(true); } }, `${t} (${v} с)`)),
        inp(l, "time", { type: "number", min: "0.3", max: "10", step: "0.1", class: "stat-val", title: "Секунд на одно нажатие", after: () => changed(true) }))),
    h("div", { class: "grid-fields", style: "grid-template-columns:1fr 1fr" },
      h("label", {}, "Сколько нажатий", inp(l, "n", { type: "number", min: "1", max: "30", placeholder: "5" })),
      h("label", {}, "Ошибок можно", inp(l, "mistakes", { type: "number", min: "0", placeholder: "0", title: "0 — любая ошибка = проигрыш" }))),
    mgBgField(l),
    mgNote(mode === "click" ? "Кружок появляется в случайном месте экрана — по нему надо успеть кликнуть. Не успел — ошибка." :
      "В центре экрана появляется клавиша — её надо успеть нажать. Не та клавиша или не успел — ошибка. Последовательность каждый раз новая. Для погони, драки, «поймать падающую чашку»."),
  ];
}

// ---- мемори ----
function memoryFields(l) {
  l.imgs ||= [];
  const useImgs = l.imgs.filter(x => String(x || "").trim()).length >= 2;
  const pairs = useImgs ? Math.min(12, l.imgs.filter(x => String(x || "").trim()).length) : Math.max(2, Math.min(12, Number(l.pairs) || 6));
  const SYM = ["🍎", "⭐", "🔑", "🎵", "🌸", "💎", "🔥", "🍀", "🌙", "🎲", "👑", "🐱"].map(e => [e, "#fff"]);
  const prev = h("div", { class: "mg-mem" }, ...Array.from({ length: pairs }, (_, i) => {
    const url = useImgs && gameImgUrl(l.imgs.filter(x => String(x || "").trim())[i]);
    return h("div", { class: "mg-mem-card", title: useImgs && !url ? "Картинка не найдена в проекте" : "", style: url ? `background-image:url("${url}")` : `color:${SYM[i][1]}` }, url ? "" : useImgs ? "?" : SYM[i][0]);
  }));
  return [
    prev,
    h("div", { class: "field-label" }, "Картинки карточек (пары сделаются сами; если меньше двух — будут значки 🍎 ⭐ 🔑…)"),
    ...l.imgs.map((x, i) => h("div", { class: "row" }, ...imageField(l.imgs, i, "напр. face yuna", stem => imgWord(stem), "sprite", true),
      h("button", { class: "mini fixed danger", onclick: () => { l.imgs.splice(i, 1); changed(true); } }, "✕"))),
    l.imgs.length < 12 ? h("button", { class: "mini", onclick: () => { l.imgs.push(""); changed(true); } }, "+ картинка") : null,
    h("div", { class: "grid-fields", style: "grid-template-columns:1fr 1fr 1fr" },
      useImgs ? h("label", {}, "Пар", h("div", { class: "muted", style: "padding:6px 0" }, `${pairs} (по картинкам)`)) :
        h("label", {}, "Пар значков", inp(l, "pairs", { type: "number", min: "2", max: "12", placeholder: "6", after: () => changed(true) })),
      h("label", {}, "Ошибок можно", inp(l, "mistakes", { type: "number", min: "0", placeholder: "∞", title: "Пусто — сколько угодно" })),
      h("label", {}, "Время, с", inp(l, "limit", { type: "number", min: "0", placeholder: "без лимита" }))),
    h("label", { class: "field-label" }, "Рубашка карточек (необязательно)", h("div", { class: "row" }, ...imageField(l, "back", "напр. card back", stem => imgWord(stem), "sprite", true))),
    mgBgField(l),
    mgNote(`Карточек: ${pairs * 2}. Игрок открывает по две — одинаковые остаются открытыми. Расклад каждый раз новый.`),
  ];
}

// ---- шифр ----
function cipherFields(l) {
  const text = String(l.text || "");
  const letters = new Set(text.toUpperCase().replace(/[^\p{L}]/gu, ""));
  const long = text.length > 140;
  // пример того, как выглядит шифр (в игре замена каждый раз своя)
  const abc = /[ҐЄІЇґєії]/.test(text) ? "АБВГҐДЕЄЖЗИІЇЙКЛМНОПРСТУФХЦЧШЩЬЮЯ" : /[А-Яа-яЁё]/.test(text) ? "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ" : "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const sample = text.toUpperCase().split("").map(c => { const i = abc.indexOf(c); return i < 0 ? c : abc[(i * 7 + 3) % abc.length]; }).join("");
  return [
    h("label", { class: "field-label" }, "Текст записки (его игрок расшифрует)",
      h("textarea", { rows: 2, class: "spell" + (text.length > 200 ? " bad" : ""), placeholder: "напр. Встретимся у старой мельницы в полночь",
        oninput: e => { l.text = e.target.value; e.target.classList.toggle("bad", e.target.value.length > 200); changed(false); }, onchange: () => renderInspector() }, text)),
    text.trim() ? h("div", { class: "mg-cipher" }, sample) : null,
    h("div", { class: long ? "warn" : "muted", style: "font-size:11px" }, `Букв в шифре: ${letters.size}. ${long ? "Длинный текст — расшифровывать будет долго и он может не влезть на экран (лучше до 140 знаков)." : "Лучше 30–120 знаков: короче — слишком просто, длиннее — утомительно."}`),
    h("div", { class: "grid-fields", style: "grid-template-columns:1fr 1fr" },
      h("label", {}, "Букв открыто сразу", inp(l, "hints", { type: "number", min: "0", placeholder: "3" })),
      h("label", {}, "Кнопок «Подсказка»", inp(l, "helps", { type: "number", min: "0", placeholder: "2" }))),
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!l.showWrong, onchange: e => { l.showWrong = e.target.checked; changed(false); } }),
      h("span", {}, " подсвечивать неверные буквы красным (проще)")),
    mgBgField(l),
    mgNote("Каждая буква записки заменена другой — по всему тексту одинаково. Игрок выбирает букву шифра и нажимает, какая это буква на самом деле. Замена каждый раз новая. Язык (русский, украинский, английский) определяется по тексту."),
  ];
}
