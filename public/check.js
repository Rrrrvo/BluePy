// ================= проверка перед выпуском: один отчёт по всему проекту =================
const sceneByLabel = g => new Map(P.scenes.map(s => [(g.labels || {})[s.id] || s.label, s.id]));

// куда можно попасть из сцены или с карты: любое поле, где записана сцена или карта, и переходы в «Своём коде»
function placeRefs(node, ids, labels) {
  const out = new Set();
  const walk = (v, key) => {
    if (typeof v === "string") {
      if (ids.has(v)) out.add(v);
      else if (key === "code" || key === "text" && /jump|call|Start\(/.test(v)) for (const m of v.matchAll(/\b(?:jump|call|Jump|Call|Start)\b[\s("']*(\w+)/g)) if (labels.has(m[1])) out.add(labels.get(m[1]));
    } else if (v && typeof v === "object") for (const k in v) walk(v[k], Array.isArray(v) ? key : k);
  };
  walk(node, "");
  return out;
}
function reachable(g) {
  const ids = new Set([...P.scenes, ...P.maps].map(x => x.id)), labels = sceneByLabel(g);
  const start = scene(P.startScene) ? P.startScene : P.scenes[0]?.id;
  // всё, что не сцена и не карта (кнопки экранов, статы, задания…), доступно игроку в любой момент
  const { scenes: _s, maps: _m, startScene: _st, flow: _f, characters, _test, ...rest } = P;
  const queue = [start, ...placeRefs(rest, ids, labels)].filter(Boolean), seen = new Set();
  while (queue.length) {
    const id = queue.pop(); if (seen.has(id)) continue; seen.add(id);
    const m = mapOf(id), s = scene(id);
    queue.push(...placeRefs(m ? { locations: m.locations, events: m.events } : (s && s.lines) || [], ids, labels));
    // расписание персонажей: разговор начинается на той карте, где персонаж стоит
    if (m) for (const c of characters || []) if (JSON.stringify(c.schedule || c.sched || "").includes(`"${id}"`)) queue.push(...[...placeRefs(c, ids, labels)].filter(x => scene(x)));
  }
  return seen;
}

function releaseReport() {
  const g = VNGen.generate(P);
  const out = { bad: [], warn: [], info: [] };
  const add = (lvl, group, text, go) => out[lvl].push({ group, text, go });
  const sName = s => s.title || s.label || "без названия";
  const at = (id, line = -1) => ({ scene: id, line });

  // --- сюжет ---
  const seen = reachable(g);
  for (const s of P.scenes) if (!seen.has(s.id)) add("warn", "Сюда нельзя попасть", `Сцена «${sName(s)}»: ни один переход, выбор или карта не ведёт в неё из начала игры`, at(s.id));
  for (const m of P.maps) if (moduleOn("maps") && !seen.has(m.id)) add("warn", "Сюда нельзя попасть", `Карта «${m.name}» нигде не открывается`, { map: m.id });
  for (const id of g.openEnds || []) {
    const s = scene(id); if (!s || !seen.has(id) || (s.ending && s.ending.on)) continue;
    const last = s.lines[s.lines.length - 1];
    if (last && (last.type === "credits" || last.type === "raw" && /\b(jump|return|Jump|MainMenu|Start|full_restart)\b/.test(last.code || last.text || ""))) continue;
    add("warn", "Тупики", !s.lines.length ? `Сцена «${sName(s)}» пустая: игрок сразу окажется в главном меню`
      : `Сцена «${sName(s)}» кончается без перехода: игрок окажется в главном меню. Добавьте переход или отметьте сцену как концовку`, at(id, s.lines.length - 1));
  }
  for (const d of g.deadLines || []) { const s = scene(d.scene); if (s) add("warn", "Команды после перехода", `Сцена «${sName(s)}»: с команды №${d.line + 1} и дальше ничего не сработает — выше уже стоит переход`, at(d.scene, d.line)); }

  // --- тексты ---
  const blank = t => !String(t || "").trim();
  for (const s of P.scenes) s.lines.forEach((l, i) => {
    const where = `Сцена «${sName(s)}», команда №${i + 1}`;
    if (l.type === "say" && blank(l.text)) add("warn", "Пустые тексты", `${where}: пустая реплика`, at(s.id, i));
    if (l.type === "choice") {
      if (!(l.options || []).length) add("bad", "Ошибки в сценах", `${where}: выбор без вариантов`, at(s.id, i));
      (l.options || []).forEach((o, k) => blank(o.text) && add("warn", "Пустые тексты", `${where}: вариант выбора №${k + 1} без текста`, at(s.id, i)));
      if ((l.options || []).length && l.options.every(o => !blank(o.cond) || o.roll?.once)) add("warn", "Ошибки в сценах", `${where}: у всех вариантов есть условие. Если ни одно не выполнится, выбор молча пропустится`, at(s.id, i));
    }
    if (l.type === "phone") (l.msgs || []).forEach((m, k) => blank(m.text) && blank(m.image) && add("warn", "Пустые тексты", `${where}: сообщение №${k + 1} в телефоне пустое`, at(s.id, i)));
  });
  P.characters.forEach(c => blank(c.name) && add("warn", "Пустые тексты", `Персонаж «${c.var || "без имени"}»: не задано имя`, { char: c.id }));

  // --- файлы ---
  const used = { img: new Set(), file: new Set() }, miss = new Map();
  const names = new Set(assets.images.map(i => i.name)), files = new Set([...assets.audio, ...assets.fonts, ...assets.images, ...assets.video].map(x => x.rel.toLowerCase()));
  const norm = x => String(x || "").trim().toLowerCase().replace(/\s+/g, " ");
  const hasImg = n => { if (names.has(n)) return true; const [t, ...a] = n.split(" "); return assets.images.some(i => { const [q, ...b] = i.name.split(" "); return q === t && a.every(x => b.includes(x)); }); };
  const IMG_KEY = /(image|^img|^bg|icon|avatar|wallpaper|^back|imgs|images)$/i;
  const lost = (what, text, go) => { const k = what + text; if (!miss.has(k)) { miss.set(k, 1); add("bad", "Нет файла", text, go); } };
  const scan = (v, key, place, go) => {
    if (v && typeof v === "object") { for (const k in v) scan(v[k], Array.isArray(v) || /^(imgs|images)$/.test(key) ? key : k, place, go); return; }
    if (typeof v !== "string" || !v.trim()) return;
    const t = v.trim();
    if (/\.(ogg|mp3|wav|opus|flac|m4a|ttf|otf|png|jpe?g|webp|avif|webm|mkv|ogv|avi|mpe?g|mp4|m4v|mov)$/i.test(t)) {
      const f = t.toLowerCase(); used.file.add(f);
      if (/^gui\//.test(f) || /vne_(pipes|puzzle)\//.test(f)) return;
      if (status.projectOk && !files.has(f)) lost(f, `${place}: файла «${t}» нет в папке game`, go);
    } else if (IMG_KEY.test(key) && /^[^#./\\]+$/.test(t) && !VNGen.bgColor(t)) {
      const n = norm(t); used.img.add(n);
      if (/^[a-z0-9_ -]+$/.test(n) && status.projectOk && !hasImg(n)) lost(n, `${place}: картинки «${n}» нет в game/images`, go);
    }
  };
  for (const s of P.scenes) {
    s.lines.forEach((l, i) => scan(l, "", `Сцена «${sName(s)}», команда №${i + 1}`, at(s.id, i)));
    s.lines.forEach((l, i) => {
      if (l.type !== "say" || !norm(l.expr)) return;
      const c = P.characters.find(x => x.id === l.char); if (!c) return;
      const n = `${norm(c.image)} ${norm(l.expr)}`; used.img.add(n);
      if (c.image && status.projectOk && !hasImg(n) && !hasImg("face " + n)) lost(n, `Сцена «${sName(s)}», команда №${i + 1}: у «${c.name}» нет эмоции «${norm(l.expr)}»`, at(s.id, i));
    });
    scan({ ending: s.ending, replay: s.replay }, "", `Сцена «${sName(s)}»`, at(s.id));
  }
  for (const m of P.maps) {
    scan({ ...m, locations: null }, "", `Карта «${m.name}»`, { map: m.id });
    for (const loc of m.locations || []) scan(loc, "", `Карта «${m.name}», локация «${loc.name}»`, { map: m.id, loc: loc.id });
  }
  for (const c of P.characters) {
    const { image, ...rest } = c;
    if (image && status.projectOk && !charImages(c).length) add("bad", "Нет файла", `Персонаж «${c.name}»: нет ни одного спрайта с тегом «${image}»`, { char: c.id });
    scan(rest, "", `Персонаж «${c.name}»`, { char: c.id });
  }
  const PARTS = [["items", "Предметы", "items"], ["shops", "Магазины", "items"], ["quests", "Задания", "quests"], ["notes", "Блокнот", "quests"], ["phone", "Телефон", "phone"], ["battle", "Бои", "battle"],
    ["codex", "Энциклопедия", "codex"], ["chapterLook", "Главы", "chapters"], ["profiles", "Профили", "chars"], ["gallery", "Галерея", "extras"], ["achievements", "Достижения", "extras"], ["music", "Музыка", "extras"],
    ["ui", "Интерфейс", "ui"], ["game", "Игра", "game"], ["calendar", "Время", "sim"], ["stats", "Статы", "sim"]];
  for (const [k, name, view] of PARTS) scan(P[k], "", name, { view });

  // --- недоделанные команды, карты, магазины; то, что нигде не используется ---
  const broken = new Set();
  for (const x of storyCheck()) {
    const go = x.id ? (mapOf(x.id) ? { map: x.id } : at(x.id, x.line)) : null;
    if (x.level === "error" && x.id) broken.add(x.id);
    add({ error: "bad", warn: "warn", info: "info" }[x.level], x.level === "info" ? "К сведению" : "Недоделано", x.text, go);
  }

  // --- остальное, что заметил генератор ---
  const bySceneName = new Map(P.scenes.map(s => [sName(s), s.id])), byMap = new Map(P.maps.map(m => [m.name, m.id])), byChar = new Map(P.characters.map(c => [c.name, c.id]));
  // об этом уже сказано выше — с номером команды
  const SAID = /не выбран|выбран удалённый|не указана цель|ни номера, ни названия|ни одного пункта|ни одной сцены|пропущен|погода «своя картинка»|но модуль/;
  for (const w of new Set(g.warnings)) {
    if (/пустая реплика|выбор без вариантов/.test(w)) continue;
    let m, go = null;
    if ((m = w.match(/^Сцена «(.*?)»:/)) && bySceneName.has(m[1])) go = at(bySceneName.get(m[1]));
    else if ((m = w.match(/^Карта «(.*?)»/)) && byMap.has(m[1])) go = { map: byMap.get(m[1]) };
    else if ((m = w.match(/^Персонаж «(.*?)»/)) && byChar.has(m[1])) go = { char: byChar.get(m[1]) };
    if (!go && (m = w.match(/^Условие «([\s\S]*?)»: /))) {
      for (const s of P.scenes) { const i = s.lines.findIndex(l => JSON.stringify(l).includes(JSON.stringify(m[1]).slice(1, -1))); if (i >= 0) { go = at(s.id, i); break; } }
    }
    if (go && go.scene && broken.has(go.scene) && SAID.test(w)) continue;
    const crash = /игра упадёт|удалена|удалён|не покажет/.test(w);
    add(crash ? "bad" : "warn", crash ? "Ошибки в сценах" : "Недоделано", w.replace(/\.$/, ""), go);
  }

  // --- к сведению ---
  const usedTags = new Set([...used.img].map(n => n.split(" ")[0]).concat(P.characters.flatMap(c => [norm(c.image), ...(c.outfits || []).map(o => `${norm(c.image)}_${o.code}`)])));
  const raw = JSON.stringify(P).toLowerCase();
  const mb = n => (n / 1048576).toFixed(1) + " МБ";
  const spare = [...assets.images.filter(i => !/^images\/vne_/.test(i.rel) && !i.name.startsWith("face ") && !used.img.has(i.name) && !(i.name.includes(" ") && i.name.split(" ")[0] !== "bg" && usedTags.has(i.name.split(" ")[0])) && !usedTags.has(i.name) && !raw.includes(i.name)),
    ...[...assets.audio, ...assets.video].filter(a => !/vne_(blip|mg)_/.test(a.rel) && !raw.includes(a.rel.toLowerCase()))].filter(x => x.size);
  if (spare.length) add("info", "К сведению", `В редакторе нигде не используются ${plural(spare.length, "файл", "файла", "файлов")}, ${mb(spare.reduce((n, x) => n + x.size, 0))}: ${spare.sort((a, b) => b.size - a.size).slice(0, 5).map(x => x.rel.split("/").pop()).join(", ")}${spare.length > 5 ? "…" : ""}. Они тоже попадут в сборку`);
  const heavy = [...assets.images, ...assets.audio, ...assets.video.filter(v => v.size > 60 * 1048576)].filter(x => x.size > 8 * 1048576).sort((a, b) => b.size - a.size);
  if (heavy.length) add("info", "К сведению", `Тяжёлые файлы: ${heavy.slice(0, 5).map(x => `${x.rel.split("/").pop()} (${mb(x.size)})`).join(", ")}${heavy.length > 5 ? "…" : ""}`);
  if (blank(P.game?.title)) add("info", "К сведению", "Не задано название игры (вкладка «Игра»)", { view: "game" });
  if (blank(P.game?.version)) add("info", "К сведению", "Не задана версия игры (вкладка «Игра»)", { view: "game" });
  return out;
}

function goPlace(go) {
  if (go.char) { charsState.sel = go.char; setView("chars"); }
  else if (go.view) setView(go.view);
  else openPlace(go);
}
async function openCheck() {
  modal(h("h2", {}, "🩺 Проверка перед выпуском"), h("p", { class: "muted" }, "Проверяю…"));
  await loadAssets();
  if ($("#modal").classList.contains("hidden")) return;
  const rep = releaseReport();
  modal(h("h2", {}, "🩺 Проверка перед выпуском"),
    h("p", { class: "hint" }, "Нажмите на строку, чтобы открыть нужное место. ", status.projectOk ? "" : "Проект Ren'Py не выбран, поэтому картинки и звуки не проверялись. ",
      "Проверка читает проект и не запускает игру: пройти её самому всё равно стоит."),
    h("div", { class: "chk-scroll" }, reportBody(rep)),
    h("div", { class: "actions" },
      h("button", { onclick: () => navigator.clipboard.writeText(reportText(rep) || "Замечаний нет").then(() => toast("Отчёт скопирован"), () => toast("Браузер не дал скопировать", true)) }, "Скопировать отчёт"),
      h("button", { title: "Проверка самим Ren'Py: ошибки в коде", onclick: () => { closeModal(); $("#btnLint").click(); } }, "Проверить в Ren'Py (lint)"),
      h("button", { onclick: () => { closeModal(); openBuild(); } }, "📦 Собрать игру…"),
      h("button", { class: "primary", onclick: closeModal }, "Закрыть")));
  $("#modalBox").classList.add("wide");
}
const LV = [["bad", "✗", "Нужно исправить", "в игре будет ошибка или пустое место"], ["warn", "⚠", "Стоит посмотреть", "может быть задумано так"], ["info", "ℹ", "К сведению", ""]];
const reportText = rep => LV.filter(([k]) => rep[k].length).map(([k, , name]) => `${name}: ${rep[k].length}\n` + rep[k].map(x => ` - ${x.text}`).join("\n")).join("\n\n");
function reportBody(rep) {
  const body = h("div", { class: "chk-res" });
  for (const [k, ico, name, hint] of LV) {
    if (!rep[k].length) continue;
    body.append(h("div", { class: "chk-lvl " + k }, `${ico} ${name}: ${rep[k].length}`, hint ? h("span", { class: "muted" }, " — " + hint) : null));
    const groups = new Map();
    for (const x of rep[k]) (groups.get(x.group) || groups.set(x.group, []).get(x.group)).push(x);
    for (const [g, items] of groups) {
      if (g !== name) body.append(h("div", { class: "search-grp" }, `${g} (${items.length})`));
      for (const x of items) body.append(h("div", { class: "chk-item" + (x.go ? " go" : ""), title: x.go ? "Открыть это место" : "", onclick: x.go ? () => { closeModal(); goPlace(x.go); } : null },
        h("span", {}, x.text), x.go ? h("span", { class: "chk-go" }, "открыть →") : null));
    }
  }
  if (!rep.bad.length && !rep.warn.length) body.prepend(h("div", { class: "chk-lvl ok" }, "✓ Замечаний нет: тупиков, пропавших файлов и пустых реплик не нашлось"));
  return body;
}
$("#btnCheck").onclick = () => { $(".run-group").classList.remove("open"); openCheck(); };
