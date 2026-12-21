// ================= история: снимки проекта и возврат к ним =================
const SNAP_KINDS = { auto: ["⏱", "во время работы"], run: ["▶", "перед запуском игры"], build: ["📦", "перед сборкой"], del: ["🗑", "до удаления сцены"],
  manual: ["📌", "сделан вручную"], restore: ["↩", "до возврата к снимку"], other: ["🗂", "версия из другой вкладки"] };
const DIFF_PARTS = [["scenes", "Сцены"], ["characters", "Персонажи"], ["maps", "Карты"], ["items", "Предметы"], ["shops", "Магазины"], ["recipes", "Рецепты"],
  ["quests", "Задания"], ["notes", "Блокнот"], ["stats", "Статы"], ["variables", "Переменные"], ["gallery", "Галерея"], ["achievements", "Достижения"], ["music", "Музыка"]];

// что изменится, если вместо проекта a открыть проект b (перемещение узлов на графе не считаем)
function projectDiff(a, b) {
  const nm = x => x.title || x.name || x.label || x.var || "без названия";
  const txt = x => JSON.stringify(x, (k, v) => k === "x" || k === "y" ? undefined : v);
  const res = [];
  for (const [key, name] of DIFF_PARTS) {
    const key1 = (x, i) => x.id || x.name || String(i);
    const A = new Map((a[key] || []).map((x, i) => [key1(x, i), x])), B = new Map((b[key] || []).map((x, i) => [key1(x, i), x]));
    const back = [], gone = [], chg = [];
    for (const [id, x] of B) { if (!A.has(id)) back.push(nm(x)); else if (txt(A.get(id)) !== txt(x)) chg.push(nm(x)); }
    for (const [id, x] of A) if (!B.has(id)) gone.push(nm(x));
    if (back.length || gone.length || chg.length) res.push({ name, back, gone, chg });
  }
  const known = new Set([...DIFF_PARTS.map(p => p[0])]);
  const rest = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => !known.has(k) && k !== "modules" && txt(a[k] ?? null) !== txt(b[k] ?? null));
  if (rest.length) res.push({ name: "Настройки и оформление", back: [], gone: [], chg: [], note: "отличаются" });
  return res;
}
const snapDate = t => new Date(t).toLocaleDateString("ru", { day: "numeric", month: "long", year: "numeric" });
const snapTime = t => new Date(t).toLocaleTimeString("ru", { hour: "2-digit", minute: "2-digit" });
const plural = (n, a, b, c) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c}`;

async function openHistory() {
  if (isDirty()) await saveNow();
  const list = h("div", { class: "snap-list" }, h("div", { class: "muted" }, "Загружаю…"));
  const view = h("div", { class: "snap-view muted" }, "Нажмите на снимок — здесь будет видно, чем он отличается от проекта сейчас.");
  const note = h("input", { placeholder: "Подпись, например «перед переделкой концовки»", maxlength: "50" });
  const make = h("button", { class: "primary fixed", onclick: async () => {
    make.disabled = true;
    const r = await sendProject("/api/history-add", { note: note.value });
    make.disabled = false;
    if (!r.ok) return toast(r.data.error || "Снимок не сделан", true);
    note.value = ""; toast("Снимок сделан"); load();
  } }, "📌 Сделать снимок");
  modal(h("h2", {}, "🕘 История проекта"),
    h("p", { class: "hint" }, "Снимки делаются сами: во время работы (не чаще раза в 10 минут), перед запуском, перед сборкой и до удаления сцены. Снимок хранит сюжет, персонажей и настройки, но не картинки и звуки."),
    h("div", { class: "row snap-new" }, note, make),
    h("div", { class: "snap-wrap" }, list, view),
    h("div", { class: "actions" }, h("span", { class: "muted", style: "flex:1;font-size:12px" }, "Хранятся 40 последних и по одному за каждый из 30 дней. Сделанные вручную сами не удаляются."),
      h("button", { onclick: closeModal }, "Закрыть")));
  $("#modalBox").classList.add("wide");
  load();

  async function load() {
    const r = await api("/api/history");
    list.innerHTML = "";
    if (!r.ok) return list.append(h("div", { class: "bad" }, r.data.error || "Не удалось прочитать историю"));
    if (!r.data.items.length) return list.append(h("div", { class: "muted" }, "Снимков пока нет. Первый появится, как только вы что-нибудь измените."));
    let day = "";
    for (const x of r.data.items) {
      const d = snapDate(x.time);
      if (d !== day) { day = d; list.append(h("div", { class: "search-grp" }, d)); }
      const [ico, why] = SNAP_KINDS[x.kind] || ["•", x.kind];
      const el = h("div", { class: "snap", onclick: () => { list.querySelectorAll(".snap.on").forEach(e => e.classList.remove("on")); el.classList.add("on"); show(x); } },
        h("b", {}, snapTime(x.time)), h("span", { class: "snap-why" }, ico + " " + (x.note || why)),
        h("span", { class: "muted" }, `${plural(x.scenes, "сцена", "сцены", "сцен")}, ${plural(x.lines, "команда", "команды", "команд")}`));
      list.append(el);
    }
  }
  async function show(x) {
    view.className = "snap-view"; view.innerHTML = "";
    const r = await api("/api/history-get?id=" + encodeURIComponent(x.id));
    if (!r.ok) return view.append(h("div", { class: "bad" }, r.data.error || "Снимок не читается"));
    const old = r.data.project;
    // текущий проект — в том же виде, в каком снимок окажется после открытия
    const cur = P; P = JSON.parse(JSON.stringify(old)); let norm;
    try { normalizeProject(); norm = P; } finally { P = cur; }
    const diff = projectDiff(cur, norm);
    const names = a => a.slice(0, 8).join(", ") + (a.length > 8 ? ` и ещё ${a.length - 8}` : "");
    view.innerHTML = "";
    view.append(h("h3", {}, `${snapDate(x.time)}, ${snapTime(x.time)}`),
      diff.length ? h("div", {}, h("p", { class: "muted" }, "Если вернуть этот снимок:"),
        ...diff.map(p => h("div", { class: "snap-part" }, h("b", {}, p.name), p.note ? h("div", { class: "muted" }, p.note) : null,
          p.back.length ? h("div", { class: "ok" }, "+ появятся: ", names(p.back)) : null,
          p.gone.length ? h("div", { class: "bad" }, "− исчезнут: ", names(p.gone)) : null,
          p.chg.length ? h("div", {}, "~ станут как были: ", names(p.chg)) : null)))
        : h("p", { class: "muted" }, "Совпадает с проектом сейчас."),
      h("div", { class: "row", style: "margin-top:12px" },
        diff.length ? h("button", { class: "primary", onclick: () => restore(norm, x) }, "↩ Вернуть этот снимок") : null,
        h("button", { class: "danger fixed", onclick: async () => {
          if (!confirm("Удалить этот снимок? Вернуть его будет нельзя.")) return;
          const q = await api("/api/history-delete", { id: x.id });
          if (!q.ok) return toast(q.data.error || "Не удалось удалить", true);
          view.innerHTML = ""; load();
        } }, "Удалить снимок")));
  }
  async function restore(proj, x) {
    histCommit();
    // сначала — снимок того, что есть сейчас: возврат тоже можно отменить
    const r = await sendProject("/api/history-add", { kind: "restore" });
    if (!r.ok) return toast(r.data.error || "Не получилось сохранить текущую версию — возврат отменён", true);
    hist.undo.push(hist.snap); if (hist.undo.length > 100) hist.undo.shift();
    hist.redo = [];
    P = proj; hist.snap = JSON.stringify(P); updHistBtns();
    if (sel && !nodeItem(sel)) sel = P.startScene || P.scenes[0]?.id || null;
    markDirty(); closeModal(); renderAll();
    if (await saveNow()) toast(`Проект вернулся к ${snapTime(x.time)}, ${snapDate(x.time)}. Отменить — Ctrl+Z`);
    log(`История: возврат к снимку от ${snapDate(x.time)}, ${snapTime(x.time)}`);
  }
}
// файл проекта не читается: рассказываем, что открыто вместо него
function damagedDialog(d) {
  const s = d.damaged.snapshot;
  modal(h("h2", {}, "⚠ Файл проекта повреждён"),
    h("p", {}, "Файл ", h("code", {}, "vne_project.json"), " не читается. Так бывает, если компьютер выключился во время записи."),
    s ? h("p", {}, "Открыт последний целый снимок: ", h("b", {}, `${snapDate(s)}, ${snapTime(s)}`), ". Правки, сделанные после него, могли пропасть.")
      : h("p", {}, "Целых снимков у этого проекта нет, поэтому открыт пустой проект."),
    h("p", {}, "Повреждённый файл не потерян, его копия лежит здесь: ", h("code", {}, d.damaged.saved)),
    h("div", { class: "actions" }, s ? h("button", { onclick: openHistory }, "Открыть историю") : null, h("button", { class: "primary", onclick: closeModal }, "Понятно")));
}
$("#btnHistory").onclick = openHistory;
