// ================= инструменты: понятные ошибки, подсказки в условиях, поиск, сценарий и статистика =================

// ---------- понятные ошибки Ren'Py ----------
const ERR_RULES = [
  [/NameError: name '([^']+)' is not defined/, m => `Ren'Py не знает имени «${m[1]}». Обычно это условие или код, где переменная написана по-русски, с опечаткой или ещё не объявлена. В условиях пишите латинское имя переменной — из «Статы и время» или из «Переменных» слева.`],
  [/Say has image attributes \(([^)]*)\)/, m => `У реплики стоит эмоция (${m[1].replace(/[',]/g, " ").trim()}), а у персонажа нет спрайтов. Уберите эмоцию у реплики или задайте персонажу спрайты во вкладке «Персонажи».`],
  [/Image '([^']+)' does not accept attributes '([^']*)'/, m => `У картинки «${m[1]}» нет варианта «${m[2]}». Скорее всего, нет файла с такой эмоцией или одеждой — проверьте имя эмоции или загрузите картинку.`],
  [/Image '([^']+)' not found/, m => `Картинка «${m[1]}» не найдена. Проверьте имя в команде или загрузите файл в «Ресурсы».`],
  [/Couldn't find file '([^']+)'/, m => `Файл «${m[1]}» не найден. Его удалили или переименовали — выберите файл заново.`],
  [/could not find label '([^']+)'/i, m => `Переход ведёт в сцену «${m[1]}», которой нет. Её удалили или переименовали метку — выберите сцену заново.`],
  [/not supported between instances of '(\w+)' and '(\w+)'/, m => `Сравниваются разные типы (${m[1]} и ${m[2]}): например, текст с числом. Проверьте условие — у переменной, видимо, текстовое значение.`],
  [/SyntaxError|invalid syntax|unexpected EOF|was never closed/, () => `Ошибка в записи условия или кода: лишний или пропущенный символ, незакрытая скобка или кавычка. Условия пишутся как «money >= 10 and vne_day == 2».`],
  [/ZeroDivisionError/, () => `Деление на ноль в коде или условии.`],
];
function errLoc(text) {
  const top = String(text).split(/-- Full Traceback/)[0];
  const re = /File "game\/vne_script\.rpy", line (\d+)[^\n]*\n\s*([^\n]*)/g;
  let m, last = null;
  while ((m = re.exec(top))) last = { line: Number(m[1]), code: m[2].trim() };
  return last;
}
function originAt(line) {
  let o = null;
  for (const [n, x] of gen.origin || []) { if (n > line) break; o = x; }
  return o;
}
function placeName(o) {
  if (!o) return "";
  if (o.scene) {
    const s = scene(o.scene); if (!s) return "";
    const l = s.lines[o.line];
    return `Сцена «${s.title || s.label}»` + (l ? ` → команда №${o.line + 1} (${TYPES[l.type] || l.type})` : "");
  }
  const m = mapOf(o.map); if (!m) return "";
  const loc = o.loc && (m.locations || []).find(x => x.id === o.loc);
  return `Карта «${m.name}»` + (loc ? ` → локация «${loc.name}»` : "");
}
function openPlace(o) {
  if (!o) return;
  if (o.scene && scene(o.scene)) {
    setView("story"); select(o.scene);
    if (o.line >= 0) requestAnimationFrame(() => {
      const el = $(`#inspector .line[data-idx="${o.line}"]`);
      if (el) { el.scrollIntoView({ block: "center" }); el.classList.add("flash-hit"); setTimeout(() => el.classList.remove("flash-hit"), 2200); }
    });
  } else if (o.map && mapOf(o.map)) {
    mapsState.sel = o.map; mapsState.loc = o.loc || null; setView("maps");
  }
}
function showRenpyError(e) {
  const text = String(e.text || "");
  let why = "";
  for (const [re, f] of ERR_RULES) { const m = text.match(re); if (m) { why = f(m); break; } }
  const at = errLoc(text);
  const o = at && originAt(at.line);
  const where = placeName(o);
  modal(h("h2", {}, "Игра остановилась с ошибкой"),
    why ? h("p", {}, why) : h("p", { class: "muted" }, "Ren'Py сообщил об ошибке. Полный текст — ниже."),
    where ? h("p", {}, h("b", {}, "Где: "), where) : null,
    at && at.code ? h("p", {}, h("span", { class: "muted" }, "Строка: "), h("code", {}, at.code)) : null,
    h("details", { class: "err-raw" }, h("summary", {}, `Полный текст ошибки (${e.file})`), h("pre", {}, text)),
    h("div", { class: "actions" },
      h("button", { onclick: closeModal }, "Понятно"),
      where ? h("button", { class: "primary", onclick: () => { closeModal(); openPlace(o); } }, "Открыть это место →") : null));
}

// ---------- подсказки в полях условий ----------
const COND_KW = new Set(["and", "or", "not", "in", "is", "True", "False", "None", "if", "else"]);
const COND_FN = new Set(["renpy", "len", "min", "max", "abs", "int", "str", "float", "round", "store", "persistent", "config",
  "vne_day", "vne_period", "vne_weekday", "vne_inv", "vne_won", "vne_has", "vne_count", "vne_qstate", "vne_seen", "vne_bres", "_return", "_vne_loc"]);
function condSuggestions() {
  const out = [];
  for (const s of P.stats || []) {
    const v = VNGen.ident(s.var || s.id, "stat");
    out.push({ label: s.name || v, ins: v, hint: "стат · " + v });
  }
  for (const v of P.variables || []) if (v.name) out.push({ label: v.name, ins: v.name, hint: "переменная" });
  out.push({ label: "vne_day", ins: "vne_day", hint: "номер дня" }, { label: "vne_period", ins: "vne_period", hint: "часть дня, с 0" },
    { label: "vne_weekday()", ins: "vne_weekday()", hint: "день недели, с 0" }, { label: "vne_won", ins: "vne_won", hint: "победа в последней игре/бою" });
  for (const it of P.items || []) out.push({ label: it.name || it.id, ins: `vne_has(${JSON.stringify(VNGen.itemKey(it))})`, hint: "есть предмет" });
  for (const q of P.quests || []) out.push({ label: q.name || q.id, ins: `vne_qstate(${JSON.stringify(VNGen.questKey(q))}) == "done"`, hint: "задание выполнено" });
  out.push({ label: "and", ins: "and", hint: "и" }, { label: "or", ins: "or", hint: "или" }, { label: "not", ins: "not", hint: "не" });
  return out;
}
function condCheck(text) {
  const src = String(text || "").trim();
  if (!src) return { level: "", msg: "" };
  const { fixed, bad } = VNGen.checkCond(src, P);
  if (bad.length) return { level: "bad", msg: `✕ Неизвестно: ${bad.map(b => "«" + b + "»").join(", ")} — игра упадёт. Пишите латинское имя переменной.`, fixed };
  // скобки и кавычки
  const bare = fixed.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, "\"\"");
  if (/["']/.test(bare)) return { level: "bad", msg: "✕ Незакрытая кавычка.", fixed };
  let depth = 0; for (const ch of bare) { if (ch === "(") depth++; if (ch === ")") depth--; if (depth < 0) break; }
  if (depth !== 0) return { level: "bad", msg: "✕ Не хватает скобки ( или ).", fixed };
  // латинские имена, которых редактор не знает — может быть опечатка (или ваша переменная из своего .rpy)
  const known = new Set([...COND_KW, ...COND_FN, ...(P.stats || []).map(s => VNGen.ident(s.var || s.id, "stat")), ...(P.variables || []).map(v => v.name)]);
  const unknown = [];
  for (const m of bare.matchAll(/(^|[^\w.])([A-Za-z_]\w*)/g)) if (!known.has(m[2]) && !unknown.includes(m[2])) unknown.push(m[2]);
  const note = fixed !== src ? ` В игре будет: ${fixed}` : "";
  if (unknown.length) return { level: "warn", msg: `⚠ Редактор не знает: ${unknown.join(", ")} — проверьте, нет ли опечатки.${note}`, fixed };
  return { level: "ok", msg: "✓ Условие понятно" + (note ? "." + note : ""), fixed };
}
let condPop = null;
function condPopClose() { condPop?.el.remove(); condPop = null; }
function condWord(inp) {
  const pos = inp.selectionStart ?? inp.value.length;
  const m = inp.value.slice(0, pos).match(/(?<![\p{L}\p{N}_])[\p{L}_][\p{L}\p{N}_]*$/u);
  return { word: m ? m[0] : "", start: m ? pos - m[0].length : pos, end: pos };
}
function condRender(inp) {
  let st = condCheck(inp.value);
  // слово, которое ещё печатается, не ругаем — пока для него есть подсказки
  { const cw = condWord(inp).word; if (st.level === "warn" && cw && st.msg.includes(": " + cw + " —") && condSuggestions().some(x => x.ins.startsWith(cw))) st = { level: "", msg: "" }; }
  inp.classList.toggle("cond-bad", st.level === "bad");
  inp.classList.toggle("cond-warn", st.level === "warn");
  inp.classList.toggle("cond-ok", st.level === "ok");
  inp.title = st.msg || "";
  const { word } = condWord(inp);
  const w = word.toLowerCase();
  const all = condSuggestions();
  const list = (w ? all.filter(s => s.label.toLowerCase().includes(w) || s.ins.toLowerCase().startsWith(w)) : inp.value.trim() ? [] : all)
    .filter(s => !(w && s.ins.toLowerCase() === w)).slice(0, 8);
  if (!list.length && !st.msg) return condPopClose();
  if (!condPop || condPop.inp !== inp) { condPopClose(); condPop = { inp, el: h("div", { class: "cond-pop" }), idx: -1 }; document.body.append(condPop.el); }
  condPop.list = list; if (condPop.idx >= list.length) condPop.idx = -1;
  const el = condPop.el; el.innerHTML = "";
  list.forEach((s, i) => el.append(h("div", { class: "cond-item" + (i === condPop.idx ? " on" : ""), onmousedown: ev => { ev.preventDefault(); condInsert(inp, s); } },
    h("b", {}, s.label), h("span", {}, s.label === s.ins ? s.hint : `${s.hint} → ${s.ins}`))));
  if (st.msg) el.append(h("div", { class: "cond-status " + st.level }, st.msg));
  const r = inp.getBoundingClientRect();
  el.style.left = Math.max(8, Math.min(innerWidth - 380, r.left)) + "px";
  el.style.width = Math.max(260, Math.min(420, r.width)) + "px";
  const below = r.bottom + 4, hgt = el.offsetHeight;
  el.style.top = (below + hgt > innerHeight - 8 ? Math.max(8, r.top - hgt - 4) : below) + "px";
}
function condInsert(inp, s) {
  const { start, end } = condWord(inp);
  const v = inp.value, ins = s.ins + " ";
  inp.value = v.slice(0, start) + ins + v.slice(end).replace(/^\s+/, "");
  const p = start + ins.length; inp.setSelectionRange(p, p);
  inp.dispatchEvent(new Event("input", { bubbles: true }));
  inp.focus();
}
document.addEventListener("focusin", e => { const t = e.target; if (t.matches?.("input[data-cond]")) condRender(t); else if (condPop && t !== condPop.inp) condPopClose(); });
document.addEventListener("input", e => { if (e.target.matches?.("input[data-cond]")) condRender(e.target); });
document.addEventListener("focusout", e => { if (condPop && e.target === condPop.inp) setTimeout(() => { if (document.activeElement !== condPop?.inp) condPopClose(); }, 120); });
document.addEventListener("keydown", e => {
  if (!condPop || e.target !== condPop.inp) return;
  const n = condPop.list.length;
  if (e.key === "ArrowDown" && n) { condPop.idx = (condPop.idx + 1) % n; condRender(condPop.inp); e.preventDefault(); }
  else if (e.key === "ArrowUp" && n) { condPop.idx = (condPop.idx - 1 + n) % n; condRender(condPop.inp); e.preventDefault(); }
  else if ((e.key === "Enter" || e.key === "Tab") && condPop.idx >= 0 && n) { condInsert(condPop.inp, condPop.list[condPop.idx]); condPop.idx = -1; e.preventDefault(); }
  else if (e.key === "Escape") { condPopClose(); e.stopPropagation(); }
}, true);
window.addEventListener("scroll", () => condPopClose(), true);
// при загрузке/перерисовке подсветим уже заполненные поля
new MutationObserver(() => {
  for (const i of document.querySelectorAll("input[data-cond]:not([data-cond-seen])")) {
    i.dataset.condSeen = "1";
    if (i.value.trim()) { const st = condCheck(i.value); i.classList.toggle("cond-bad", st.level === "bad"); i.classList.toggle("cond-warn", st.level === "warn"); i.title = st.msg; }
  }
}).observe(document.body, { childList: true, subtree: true });

// ---------- поиск по проекту ----------
const stripTags = t => String(t ?? "").replace(/\{[^{}]*\}/g, "").replace(/\[\[/g, "[").replace(/\{\{/g, "{");
function lineSummary(l) {
  const ch = l.char && P.characters.find(c => c.id === l.char);
  switch (l.type) {
    case "say": return `${ch ? ch.name : "Рассказчик"}: ${stripTags(l.text)}`;
    case "choice": return [l.prompt, ...(l.options || []).map(o => "→ " + o.text + (o.cond ? ` [если ${o.cond}]` : ""))].filter(Boolean).join("  ");
    case "stat": { const st = (P.stats || []).find(s => s.id === l.stat); return `${st ? st.name + " (" + (st.var || "") + ")" : "стат"} ${l.op || "+"} ${l.value ?? ""}`; }
    default: {
      const vals = [];
      const walk = v => { if (v == null) return; if (typeof v === "string") { if (/\p{L}/u.test(v) && !/^[a-z0-9]{10,}$/.test(v)) vals.push(v); } else if (Array.isArray(v)) v.forEach(walk); else if (typeof v === "object") Object.entries(v).forEach(([k, x]) => k !== "id" && walk(x)); };
      walk(l); return vals.join(" · ");
    }
  }
}
function searchProject(q) {
  q = q.trim().toLowerCase();
  const res = [];
  if (q.length < 2) return res;
  const hit = t => String(t || "").toLowerCase().includes(q);
  // стат по имени: найти и места, где он записан переменной в условиях
  const statVars = (P.stats || []).filter(s => hit(s.name) || hit(s.var)).map(s => VNGen.ident(s.var || s.id, "stat").toLowerCase());
  const hitX = t => hit(t) || statVars.some(v => new RegExp(`(^|[^\\w])${v}([^\\w]|$)`).test(String(t || "").toLowerCase()));
  for (const s of P.scenes) {
    if (hit(s.title) || hit(s.label)) res.push({ group: "Сцены", title: s.title || s.label, text: "label " + s.label, o: { scene: s.id, line: -1 } });
    (s.lines || []).forEach((l, i) => {
      const t = lineSummary(l);
      if (hitX(t)) res.push({ group: "Реплики и команды", title: `${s.title || s.label} · ${TYPES[l.type] || l.type}`, text: t, o: { scene: s.id, line: i } });
    });
  }
  for (const m of P.maps || []) {
    if (hit(m.name)) res.push({ group: "Карты", title: m.name, text: `${(m.locations || []).length} локаций`, o: { map: m.id } });
    for (const loc of m.locations || []) {
      const t = [loc.name, loc.cond && "если " + loc.cond, loc.empty, ...(loc.events || []).map(e => [e.name, e.cond].filter(Boolean).join(" "))].filter(Boolean).join(" · ");
      if (hitX(t)) res.push({ group: "Карты", title: `${m.name} · ${loc.name}`, text: t, o: { map: m.id, loc: loc.id } });
    }
    for (const e of m.events || []) if (hitX([e.name, e.cond].join(" "))) res.push({ group: "Карты", title: `${m.name} · событие`, text: [e.name, e.cond].filter(Boolean).join(" · "), o: { map: m.id } });
  }
  for (const c of P.characters) if (hit(c.name) || hit(c.var)) res.push({ group: "Персонажи", title: c.name, text: c.var, char: c.id });
  for (const s of P.stats || []) if (hit(s.name) || hit(s.var)) res.push({ group: "Статы", title: s.name, text: "переменная " + (s.var || s.id), view: "sim" });
  for (const it of P.items || []) if (hit(it.name)) res.push({ group: "Предметы", title: it.name, text: it.desc || "", view: "items" });
  return res;
}
function openSearch() {
  const input = h("input", { class: "search-q", placeholder: "Текст реплики, имя стата, сцена, локация… (от 2 букв)" });
  const list = h("div", { class: "search-res" });
  const draw = () => {
    list.innerHTML = "";
    const q = input.value;
    const res = searchProject(q);
    if (q.trim().length >= 2 && !res.length) list.append(h("div", { class: "muted" }, "Ничего не найдено."));
    if (res.length >= 300) list.append(h("div", { class: "muted" }, `Показаны первые 300 из ${res.length}.`));
    let grp = "";
    const ql = q.trim().toLowerCase();
    const mark = t => { const s = String(t || ""); const i = s.toLowerCase().indexOf(ql); return i < 0 ? s.slice(0, 160) : [s.slice(Math.max(0, i - 50), i), h("mark", {}, s.slice(i, i + ql.length)), s.slice(i + ql.length, i + ql.length + 100)]; };
    for (const r of res.slice(0, 300)) {
      if (r.group !== grp) { grp = r.group; list.append(h("div", { class: "search-grp" }, grp)); }
      list.append(h("div", { class: "search-item", onclick: () => {
        closeModal();
        if (r.o) openPlace(r.o);
        else if (r.char) { charsState.sel = r.char; setView("chars"); }
        else if (r.view) setView(r.view);
      } }, h("b", {}, r.title), h("div", { class: "muted" }, ...[].concat(mark(r.text)))));
    }
  };
  input.addEventListener("input", draw);
  modal(h("h2", {}, "🔍 Поиск по проекту"), input, list,
    h("div", { class: "actions" }, h("span", { class: "muted", style: "flex:1;font-size:12px" }, "Ctrl+Shift+F — открыть поиск. Имя стата находит и условия, где он записан переменной."), h("button", { onclick: closeModal }, "Закрыть")));
  $("#modalBox").classList.add("wide");
  setTimeout(() => input.focus(), 30);
}
window.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === "KeyF") { e.preventDefault(); openSearch(); } });

// ---------- сценарий и статистика ----------
function scenesInOrder() {
  const seen = new Set(), order = [];
  const start = P.startScene && scene(P.startScene) ? [P.startScene] : [];
  const queue = [...start];
  while (queue.length) {
    const id = queue.shift(); if (seen.has(id)) continue; seen.add(id);
    const n = scene(id) || mapOf(id); if (!n) continue;
    if (scene(id)) order.push(scene(id));
    for (const e of edgesOf(n)) if (!seen.has(e.to)) queue.push(e.to);
  }
  for (const s of P.scenes) if (!seen.has(s.id)) order.push(s);
  return order;
}
const countWords = t => (stripTags(t).match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*/gu) || []).length;
function projectStats() {
  const st = { scenes: P.scenes.length, lines: 0, says: 0, choices: 0, options: 0, words: 0, endings: P.scenes.filter(s => s.ending && s.ending.on).length, byChar: new Map(), maps: (P.maps || []).length, locs: 0 };
  for (const m of P.maps || []) st.locs += (m.locations || []).length;
  for (const s of P.scenes) for (const l of s.lines || []) {
    st.lines++;
    if (l.type === "say") {
      st.says++; const w = countWords(l.text); st.words += w;
      const ch = l.char && P.characters.find(c => c.id === l.char);
      const k = ch ? ch.name : "Рассказчик"; st.byChar.set(k, (st.byChar.get(k) || 0) + w);
    } else if (l.type === "choice") {
      st.choices++; st.options += (l.options || []).length;
      st.words += countWords(l.prompt) + (l.options || []).reduce((a, o) => a + countWords(o.text), 0);
    }
  }
  return st;
}
function stageNote(l) {
  const base = f => String(f || "").split("/").pop().replace(/\.[a-z0-9]+$/i, "");
  const who = img => { const c = P.characters.find(x => x.image && String(img || "").split(" ")[0] === x.image); return c ? c.name : String(img || ""); };
  switch (l.type) {
    case "bg": return l.image ? "Фон: " + l.image : "Фон";
    case "show": return "Показать: " + who(l.image) + (l.at ? `, ${l.at}` : "");
    case "hide": return "Убрать: " + who(l.image);
    case "music": return l.action === "stop" ? "Музыка стоп" : "Музыка: " + base(l.file);
    case "sound": return "Звук: " + base(l.file);
    case "stat": return "Стат: " + lineSummary(l);
    case "time": return "Время идёт";
    case "roll": return "Проверка навыка" + (l.name ? ": " + l.name : "");
    case "gift": return "Подарок: " + (P.characters.find(c => c.id === l.char)?.name || "?");
    case "game": return "Мини-игра" + (l.title ? ": " + l.title : "");
    case "battle": return "Бой";
    default: return "";
  }
}
function scriptText(withStage) {
  const out = [];
  const nm = id => (scene(id)?.title || mapOf(id)?.name || "?");
  for (const s of scenesInOrder()) {
    out.push({ k: "h", t: s.title || s.label });
    for (const l of s.lines || []) {
      const ch = l.char && P.characters.find(c => c.id === l.char);
      if (l.type === "say") out.push(ch ? { k: "say", who: ch.name, t: stripTags(l.text) } : { k: "nar", t: stripTags(l.text) });
      else if (l.type === "choice") {
        out.push({ k: "dir", t: "ВЫБОР" + (l.prompt ? ": " + stripTags(l.prompt) : "") });
        for (const o of l.options || []) out.push({ k: "opt", t: `${stripTags(o.text)}${o.target ? "  → " + nm(o.target) : ""}${o.cond ? `  (если ${o.cond})` : ""}${o.roll ? `  [проверка${o.roll.name ? ": " + o.roll.name : ""}${o.failTo ? ", провал → " + nm(o.failTo) : ""}]` : ""}` });
      } else if (l.type === "jump" && l.target) out.push({ k: "dir", t: `→ ${nm(l.target)}${l.cond ? ` (если ${l.cond})` : ""}` });
      else if (l.type === "map" && l.map) out.push({ k: "dir", t: `→ карта «${nm(l.map)}»` });
      else if (withStage) { const t = stageNote(l); if (t) out.push({ k: "dir", t }); }
    }
  }
  return out;
}
function download(name, data, type) {
  const a = h("a", { href: URL.createObjectURL(new Blob([data], { type })), download: name });
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function exportScript(kind, withStage) {
  const rows = scriptText(withStage);
  const title = P.name || "Сценарий";
  if (kind === "txt") {
    const txt = rows.map(r => r.k === "h" ? `\n=== ${r.t} ===` : r.k === "say" ? `${r.who}: ${r.t}` : r.k === "nar" ? r.t : r.k === "opt" ? `   • ${r.t}` : `   [${r.t}]`).join("\n");
    download(`${title} — сценарий.txt`, "\ufeff" + title + "\n" + txt.trim() + "\n", "text/plain;charset=utf-8");
  } else {
    const esc = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const body = rows.map(r => r.k === "h" ? `<h2>${esc(r.t)}</h2>` : r.k === "say" ? `<p><b>${esc(r.who)}:</b> ${esc(r.t)}</p>` : r.k === "nar" ? `<p><i>${esc(r.t)}</i></p>` : r.k === "opt" ? `<p class="opt">• ${esc(r.t)}</p>` : `<p class="dir">[${esc(r.t)}]</p>`).join("\n");
    const html = `<html><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font-family:Calibri,Arial;font-size:12pt}h1{font-size:20pt}h2{font-size:14pt;margin-top:18pt;border-bottom:1px solid #999}p{margin:3pt 0}.dir{color:#777;font-size:10pt}.opt{margin-left:18pt}</style></head><body><h1>${esc(title)}</h1>\n${body}</body></html>`;
    download(`${title} — сценарий.doc`, "\ufeff" + html, "application/msword");
  }
}
function openScriptStats() {
  const st = projectStats();
  const min = Math.round(st.words / 150);
  const time = min >= 60 ? `${Math.floor(min / 60)} ч ${min % 60} мин` : `${Math.max(1, min)} мин`;
  const stage = h("input", { type: "checkbox" });
  const row = (a, b) => h("tr", {}, h("td", {}, a), h("td", {}, b));
  const chars = [...st.byChar.entries()].sort((a, b) => b[1] - a[1]);
  modal(h("h2", {}, "📄 Сценарий и статистика"),
    h("table", { class: "stats-tbl" },
      row("Слов в репликах и выборах", h("b", {}, st.words.toLocaleString("ru"))),
      row("Время чтения (≈150 слов/мин)", h("b", {}, "≈ " + time)),
      row("Сцен", st.scenes), row("Команд", st.lines), row("Реплик", st.says),
      row("Выборов / вариантов", `${st.choices} / ${st.options}`), row("Концовок", st.endings),
      st.maps ? row("Карт / локаций", `${st.maps} / ${st.locs}`) : null),
    chars.length ? h("div", {}, h("div", { class: "field-label" }, "Кто сколько говорит (слов)"),
      h("table", { class: "stats-tbl" }, ...chars.map(([n, w]) => row(n, w.toLocaleString("ru") + ` · ${st.words ? Math.round(w / st.words * 100) : 0}%`)))) : null,
    h("div", { class: "field-label" }, "Выгрузить сценарий"),
    h("p", { class: "muted", style: "font-size:12px;margin:2px 0 6px" }, "Все реплики по сценам, начиная со стартовой, с именами персонажей и вариантами выбора — для вычитки или отправки редактору."),
    h("label", { class: "chk" }, stage, " с ремарками (фон, музыка, статы, мини-игры)"),
    h("div", { class: "actions" },
      h("button", { onclick: closeModal }, "Закрыть"),
      h("button", { onclick: () => exportScript("txt", stage.checked) }, "Скачать .txt"),
      h("button", { class: "primary", onclick: () => exportScript("doc", stage.checked) }, "Скачать для Word")));
}

// ---------- тестовый запуск: свои стартовые значения + отладочная панель ----------
function openTestRun() {
  const T = P.testRun ||= { scene: sel && (scene(sel) || mapOf(sel)) ? sel : P.startScene || "", day: "", period: "", stats: {}, items: {}, vars: {}, debug: true };
  T.stats ||= {}; T.items ||= {}; T.vars ||= {};
  const cal = calendarOf();
  const save = () => scheduleSave();
  const num = (obj, key, ph, title) => h("input", { type: "number", class: "stat-val", value: obj[key] ?? "", placeholder: ph, title: title || "", oninput: e => { obj[key] = e.target.value; save(); } });
  const grid = (title, rows) => rows.length ? h("div", {}, h("div", { class: "field-label" }, title), h("div", { class: "tr-grid" }, ...rows.flat())) : null;
  const sceneSel = sceneSelect(T, "scene", "— стартовая сцена —", true);
  sceneSel.addEventListener("change", save);
  const items = P.items || [];
  modal(h("h2", {}, "🧪 Тестовый запуск"),
    h("p", { class: "muted", style: "font-size:12px;margin:0 0 8px" }, "Игра начнётся сразу с выбранной сцены или карты с этими значениями. Пустое поле — значение как в начале игры. Настройки запоминаются; повторить — Ctrl+F5 → Enter."),
    h("div", { class: "field-label" }, "Откуда начать"), sceneSel,
    h("div", { class: "tr-grid", style: "margin-top:8px" },
      h("span", {}, "День"), num(T, "day", String((P.calendar || {}).startDay || 1)),
      cal.periods.length ? h("span", {}, "Время суток") : null,
      cal.periods.length ? h("select", { onchange: e => { T.period = e.target.value; save(); } },
        h("option", { value: "" }, "— как в начале —"), ...cal.periods.map((p, i) => h("option", { value: i, selected: String(T.period) === String(i) }, p))) : null),
    grid("Статы", (P.stats || []).map(s => [h("span", {}, s.name || s.var), num(T.stats, s.id, String(s.value ?? 0))])),
    grid("Предметы (сколько штук)", items.map(it => [h("span", {}, it.name || it.id), num(T.items, it.id, "—")])),
    grid("Переменные (значение как в Python: 5, True, \"текст\")", (P.variables || []).filter(v => v.name).map(v => [h("span", { class: "mono" }, v.name),
      h("input", { class: "mono", value: T.vars[v.name] ?? "", placeholder: String(v.value ?? ""), oninput: e => { T.vars[v.name] = e.target.value; save(); } })])),
    h("label", { class: "chk", style: "margin-top:10px" }, h("input", { type: "checkbox", checked: T.debug !== false, onchange: e => { T.debug = e.target.checked; save(); } }),
      " 🐞 отладочная панель в игре (F9): менять статы, день, время, предметы на ходу"),
    h("div", { class: "actions" },
      h("button", { onclick: () => { P.testRun = null; save(); closeModal(); } , title: "Очистить все значения" }, "Сбросить"),
      h("button", { onclick: closeModal }, "Закрыть"),
      h("button", { class: "primary", id: "trGo", onclick: () => { closeModal(); runGame(null, testPayload(T)); } }, "▶ Запустить")));
  $("#modalBox").classList.add("wide");
  setTimeout(() => $("#trGo")?.focus(), 30);
}
function testPayload(T) {
  const clean = o => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== "" && v != null));
  return { scene: T.scene || P.startScene || "", day: T.day, period: T.period, stats: clean(T.stats), items: clean(T.items), vars: clean(T.vars), debug: T.debug !== false };
}

// ---------- скорость печати и звук печати ----------
const BLIP_TONES = [["", "по умолчанию проекта"], ["off", "без звука"], ["1100", "очень высокий"], ["820", "высокий"], ["600", "средний"], ["420", "низкий"], ["260", "очень низкий"], ["custom", "свой, Гц…"]];
const CPS_PRESETS = [["", "как в Ren'Py (обычно мгновенно)"], ["0", "мгновенно"], ["15", "медленно — 15 знаков/с"], ["30", "спокойно — 30 знаков/с"], ["50", "обычно — 50 знаков/с"], ["90", "быстро — 90 знаков/с"]];
let blipCtx = null;
function playBlip(hz, n = 10, cps = 12) {
  hz = Number(hz); if (!(hz >= 60)) return;
  blipCtx ||= new (window.AudioContext || window.webkitAudioContext)();
  const vol = Math.max(0, Math.min(100, Number((P.game || {}).blipVol ?? 60))) / 100;
  const t0 = blipCtx.currentTime + 0.02;
  for (let i = 0; i < n; i++) {
    const o = blipCtx.createOscillator(), g = blipCtx.createGain(), t = t0 + i / cps;
    o.frequency.value = hz; o.type = "sine";
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.25 * vol, t + 0.003); g.gain.linearRampToValueAtTime(0, t + 0.035);
    o.connect(g).connect(blipCtx.destination); o.start(t); o.stop(t + 0.04);
  }
}
function toneSelect(obj, key, hzKey, withDefault, rerender) {
  const opts = withDefault ? BLIP_TONES : BLIP_TONES.filter(([k]) => k !== "");
  const sel = h("select", { onchange: e => { obj[key] = e.target.value; changed(true); rerender(); } },
    ...opts.map(([k, t]) => h("option", { value: k, selected: String(obj[key] ?? "") === k }, t)));
  const hzOf = () => obj[key] === "custom" ? obj[hzKey] : obj[key] === "off" ? 0 : obj[key] || (withDefault ? (P.game || {}).blip : 0);
  return h("div", { class: "row" }, sel,
    obj[key] === "custom" ? inp(obj, hzKey, { type: "number", min: "60", max: "4000", class: "stat-val", placeholder: "500" }) : null,
    h("button", { class: "fixed", title: "Послушать", onclick: () => { const hz = hzOf(); hz ? playBlip(hz) : toast("Звук выключен"); } }, "▶ послушать"));
}
function textSpeedSection() {
  const G = P.game ||= {};
  const rerender = () => renderGame();
  return h("section", { class: "v-form" },
    h("h2", {}, "⌨ Печать текста"),
    h("label", {}, "Скорость появления текста (для всего проекта)",
      h("select", { onchange: e => { G.cps = e.target.value; changed(true); } },
        ...CPS_PRESETS.map(([k, t]) => h("option", { value: k, selected: String(G.cps ?? "") === k }, t)),
        !CPS_PRESETS.some(([k]) => k === String(G.cps ?? "")) ? h("option", { value: G.cps, selected: true }, `${G.cps} знаков/с`) : null)),
    h("div", { class: "row" }, h("span", { class: "fixed muted" }, "или своё число:"), inp(G, "cps", { type: "number", min: "0", class: "stat-val", placeholder: "40" }), h("span", { class: "muted" }, "знаков в секунду, 0 — мгновенно")),
    h("p", { class: "hint" }, "Игрок всё равно может поменять скорость в «Настройках» игры. Отдельным персонажам можно сделать речь медленнее или быстрее — «Персонажи» → «🗣 Голос». Замедлить кусок фразы: кнопка 🐢 в тексте реплики."),
    h("div", { class: "field-label" }, "🔊 Звук печати — тон для всех персонажей"),
    toneSelect(G, "blip", "blipHz", false, rerender),
    h("div", { class: "field-label" }, "Звук печати у рассказчика"),
    h("select", { onchange: e => { G.narratorBlip = e.target.value; changed(true); } },
      ...[["", "без звука"], ["same", "как у всех"], ["1100", "очень высокий"], ["820", "высокий"], ["600", "средний"], ["420", "низкий"], ["260", "очень низкий"]]
        .map(([k, t]) => h("option", { value: k, selected: String(G.narratorBlip ?? "") === k }, t))),
    h("div", { class: "row", style: "margin-top:6px" }, h("span", { class: "fixed muted" }, "Громкость"),
      h("input", { type: "range", min: "0", max: "100", value: G.blipVol ?? 60, oninput: e => { G.blipVol = e.target.value; changed(false); } }),
      h("button", { class: "fixed", onclick: () => playBlip(G.blip === "custom" ? G.blipHz : G.blip || 600) }, "▶")),
    h("p", { class: "hint" }, "Тихий «бип» звучит, пока печатается текст реплики. У каждого персонажа можно задать свой тон («Персонажи» → «🗣 Голос»). При мгновенной печати звука нет. Громкость для игрока — ползунок «Звуки» в настройках игры."));
}
function voiceBlock(c) {
  const v = c.voice ||= {};
  const rerender = () => renderChars();
  return h("div", { class: "v-form" },
    h("div", { class: "field-label" }, "Скорость речи"),
    h("select", { onchange: e => { v.speed = e.target.value; changed(true); } },
      ...[["", "обычная"], ["0.5", "медленная (×0.5)"], ["0.75", "чуть медленнее (×0.75)"], ["1.5", "быстрее (×1.5)"], ["2", "быстрая (×2)"]]
        .map(([k, t]) => h("option", { value: k, selected: String(v.speed ?? "") === k }, t))),
    h("div", { class: "field-label" }, "🔊 Звук печати"),
    toneSelect(v, "blip", "hz", true, rerender),
    h("p", { class: "hint" }, "Скорость умножает общую скорость проекта («Игра» → «⌨ Печать текста»). Тон «по умолчанию» берётся оттуда же."));
}

// ---------- орфография в репликах (словари браузера: русский, украинский, английский) ----------
const SPELL_LANGS = [["ru", "русский"], ["uk", "украинский"], ["en", "английский"]];
function spellConf() { try { return Object.assign({ on: true, langs: ["ru", "uk", "en"] }, JSON.parse(localStorage.getItem("vne_spell") || "{}")); } catch { return { on: true, langs: ["ru", "uk", "en"] }; } }
function applySpell(root = document) {
  const c = spellConf();
  for (const el of root.querySelectorAll("textarea.say, input.spell, textarea.spell")) {
    el.spellcheck = !!c.on;
    el.lang = c.langs[0] || "ru";
  }
}
new MutationObserver(muts => { for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) applySpell(n); }).observe(document.body, { childList: true, subtree: true });
applySpell();
function browserName() {
  const u = navigator.userAgent;
  return /YaBrowser/.test(u) ? "yandex" : /Edg\//.test(u) ? "edge" : /OPR\//.test(u) ? "opera" : /Firefox\//.test(u) ? "firefox" : /Chrome\//.test(u) ? "chrome" : "other";
}
function spellBlock() {
  const c = spellConf();
  const save = () => { localStorage.setItem("vne_spell", JSON.stringify(c)); applySpell(); };
  const b = browserName();
  const how = {
    chrome: "Chrome: откройте адрес chrome://settings/languages → «Проверка правописания» → включите и добавьте нужные языки (русский, украинский, английский) кнопкой «Добавить языки».",
    edge: "Edge: откройте адрес edge://settings/languages → добавьте языки (русский, украинский, английский) → включите «Проверка правописания» для каждого.",
    yandex: "Яндекс Браузер: browser://settings/languages → добавьте языки и включите для них проверку правописания.",
    opera: "Opera: opera://settings/languages → «Проверка правописания» → включите нужные языки.",
    firefox: "Firefox: щёлкните правой кнопкой в поле реплики → «Языки» → «Добавить словари…» и установите русский, украинский и английский. Firefox проверяет одним словарём за раз — выбирается там же.",
    other: "Включите проверку правописания и словари нужных языков в настройках браузера." }[b];
  return h("details", { class: "newproj" },
    h("summary", {}, "✍ Проверка орфографии в репликах" + (c.on ? " — включена" : " — выключена")),
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: c.on, onchange: e => { c.on = e.target.checked; save(); } }), " подчёркивать ошибки в тексте реплик и вариантов выбора"),
    h("div", { class: "row" }, h("span", { class: "fixed muted" }, "Основной язык текста:"),
      h("select", { onchange: e => { c.langs = [e.target.value, ...SPELL_LANGS.map(x => x[0]).filter(x => x !== e.target.value)]; save(); } },
        ...SPELL_LANGS.map(([k, t]) => h("option", { value: k, selected: c.langs[0] === k }, t)))),
    h("p", { class: "hint" }, "Подчёркивает сам браузер своими словарями — несколько языков сразу (русский + украинский + английский), если они в нём включены. Правый клик по подчёркнутому слову — варианты исправления или «Добавить в словарь»."),
    h("p", { class: "hint" }, "Если подчёркиваний нет — включите словари: ", how));
}
