"use strict";
// ================= конструктор персонажа =================
// Спрайты хранятся как обычные файлы Ren'Py: game/images/<тег>/<тег> <эмоция>.png
// Ren'Py сам объявит из них картинки «<тег> <эмоция>», а реплика e happy "…" покажет нужную эмоцию.

const charsState = { sel: null, preview: null };
const NAME_RE = /^[a-z0-9_]+$/;

function charImages(c) {
  const tag = String(c.image || "").trim().toLowerCase();
  if (!tag) return [];
  return assets.images
    .filter(i => i.name === tag || i.name.startsWith(tag + " "))
    .map(i => ({ ...i, emo: i.name === tag ? "" : i.name.slice(tag.length + 1) }))
    .sort((a, b) => (a.emo === "" ? -1 : b.emo === "" ? 1 : a.emo.localeCompare(b.emo)));
}

function readAsDataURL(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
}
async function uploadFile(file, rel, overwrite = false) {
  const r = await api("/api/upload", { rel, data: await readAsDataURL(file), overwrite });
  if (!r.ok) throw new Error(r.data.error || "Ошибка загрузки");
  return r.data.rel;
}
function pickFiles(multiple = true, accept = "image/*") {
  return new Promise(res => {
    const fp = $("#filePick");
    fp.multiple = multiple; fp.value = ""; fp.accept = accept;
    fp.onchange = () => res([...fp.files]);
    fp.click();
  });
}
const extOf = f => (f.name.match(/\.[^.]+$/) || [".png"])[0].toLowerCase();
function emoFromFile(fname, tag) {
  let stem = fname.replace(/\.[^.]+$/, "").toLowerCase().trim();
  if (tag && stem.startsWith(tag + " ")) stem = stem.slice(tag.length + 1);
  if (tag && stem === tag) return "";
  return stem.replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
}

function newCharacter() {
  const n = P.characters.length + 1;
  const c = { id: uid("c"), var: "c" + n, name: "Персонаж " + n, color: "#ffd27a", image: "char" + n };
  P.characters.push(c);
  charsState.sel = c.id;
  changed(true);
  renderChars();
  setTimeout(() => $("#view-chars .char-name")?.select(), 0);
}

async function addSprites(c, files, forcedEmo) {
  const tag = String(c.image || "").trim().toLowerCase();
  if (!status.projectOk) return toast("Сначала укажите проект Ren'Py в настройках", true);
  if (!NAME_RE.test(tag)) return toast("Тег картинок: только латиница, цифры и _", true);
  let ok = 0;
  for (const f of files) {
    if (!f.type.startsWith("image/")) continue;
    let emo = forcedEmo != null ? forcedEmo : emoFromFile(f.name, tag);
    if (forcedEmo == null && charImages(c).some(i => i.emo === emo)) emo = emo ? emo + "_2" : "new";
    if (emo && !NAME_RE.test(emo)) { toast(`«${emo}»: имя эмоции — латиница, цифры и _`, true); continue; }
    const rel = `images/${tag}/${tag}${emo ? " " + emo : ""}${extOf(f)}`;
    try { await uploadFile(f, rel); ok++; } catch (e) { toast(e.message, true); }
  }
  await loadAssets();
  if (ok) toast(`Загружено спрайтов: ${ok}`);
  renderChars();
}

async function renameTag(c, oldTag, newTag) {
  const imgs = assets.images.filter(i => i.name === oldTag || i.name.startsWith(oldTag + " "));
  if (!imgs.length) return;
  if (!confirm(`Переименовать ${imgs.length} файлов спрайтов с «${oldTag}» на «${newTag}»?`)) return;
  for (const i of imgs) {
    const emo = i.name === oldTag ? "" : i.name.slice(oldTag.length + 1);
    const ext = i.rel.match(/\.[^.]+$/)[0];
    const r = await api("/api/rename-asset", { from: i.rel, to: `images/${newTag}/${newTag}${emo ? " " + emo : ""}${ext}` });
    if (!r.ok) toast(r.data.error, true);
  }
  // обновим команды «показать/скрыть», где упоминался старый тег
  for (const s of P.scenes) for (const l of s.lines) {
    if ((l.type === "show" || l.type === "hide") && l.image && (l.image === oldTag || l.image.startsWith(oldTag + " ")))
      l.image = newTag + l.image.slice(oldTag.length);
  }
  await loadAssets();
}

function renderChars() {
  const root = $("#view-chars");
  root.innerHTML = "";
  if (!P.characters.find(c => c.id === charsState.sel)) charsState.sel = P.characters[0]?.id || null;
  const c = P.characters.find(c => c.id === charsState.sel);

  // --- список ---
  const list = h("aside", { class: "v-list" },
    h("h3", {}, "Персонажи", h("button", { class: "mini", onclick: newCharacter }, "+ новый")),
    ...P.characters.map(ch => {
      const im = charImages(ch)[0];
      return h("div", { class: "v-item" + (ch.id === charsState.sel ? " sel" : ""), onclick: () => { charsState.sel = ch.id; charsState.preview = null; renderChars(); } },
        im ? h("img", { src: assetUrl(im.rel) }) : h("div", { class: "ph" }, "👤"),
        h("div", {}, h("div", { style: `color:${ch.color};font-weight:600` }, ch.name || "(без имени)"),
          h("div", { class: "muted mono" }, `${ch.var || "?"} · ${charImages(ch).length} спр.`)));
    }),
    !P.characters.length ? h("p", { class: "hint" }, "Создайте первого персонажа.") : null);
  root.append(list);

  if (!c) { root.append(h("div", { class: "empty", style: "grid-column: span 2" }, "Нет персонажей. Нажмите «+ новый».")); return; }

  const imgs = charImages(c);
  const prevImg = imgs.find(i => i.emo === charsState.preview) || imgs[0];

  // --- превью ---
  const preview = h("section", { class: "char-preview" },
    h("div", { class: "stage" },
      prevImg ? h("img", { src: assetUrl(prevImg.rel) }) : h("div", { class: "muted", style: "margin:auto" }, "Загрузите спрайты →"),
      h("div", { class: "say-box" },
        h("div", { class: "say-name", style: `color:${c.color || "#fff"}` }, c.name || "Имя"),
        h("div", {}, prevImg ? `${c.var} ${prevImg.emo ? prevImg.emo + " " : ""}"Так выглядит реплика."` : "Так выглядит реплика."))),
    h("p", { class: "hint" }, "Превью приблизительное: в игре размер и положение спрайта задаёт Ren'Py (позиции left / center / right)."));

  // --- форма ---
  let oldTag = c.image;
  const tagInput = inp(c, "image", { class: "mono", placeholder: "eileen", title: "Латиница, цифры и _" });
  tagInput.addEventListener("change", async () => {
    const nt = String(c.image || "").trim().toLowerCase();
    c.image = nt; tagInput.value = nt;
    if (nt && !NAME_RE.test(nt)) { toast("Тег: только латиница, цифры и _", true); return; }
    if (oldTag && nt && oldTag !== nt) await renameTag(c, oldTag, nt);
    oldTag = nt; changed(true);
  });

  const form = h("section", { class: "v-form" },
    h("div", { class: "row" },
      h("h2", { style: "margin:0;flex:1" }, "Персонаж"),
      h("button", { class: "danger", onclick: () => {
        if (!confirm(`Удалить персонажа «${c.name}»? Файлы спрайтов останутся в проекте.`)) return;
        P.characters = P.characters.filter(x => x !== c); changed(true); renderChars();
      } }, "Удалить персонажа")),
    h("div", { class: "grid2" },
      h("label", {}, "Имя (как в игре)", inp(c, "name", { class: "char-name", after: () => refreshNameColor() })),
      h("label", {}, "Цвет имени", h("div", { class: "row" },
        h("input", { type: "color", value: c.color || "#ffffff", oninput: e => { c.color = e.target.value; refreshNameColor(); changed(false); } }),
        h("span", { class: "muted mono" }, c.color || ""))),
      h("label", {}, "Переменная в коде", inp(c, "var", { class: "mono", placeholder: "e", title: "Короткое имя: e \"Привет\"" })),
      h("label", {}, "Тег картинок", tagInput)),
    h("p", { class: "hint" }, "Тег связывает персонажа с картинками: файл ", h("code", {}, `${c.image || "tag"} happy.png`),
      " даёт эмоцию ", h("code", {}, "happy"), ". Файл без эмоции (", h("code", {}, `${c.image || "tag"}.png`), ") — основной спрайт."),

    h("h3", {}, "Спрайты и эмоции",
      h("span", {}, h("button", { class: "mini", onclick: async () => addSprites(c, await pickFiles(true)) }, "+ загрузить"))),
    spriteGrid(c, imgs),

    h("h3", {}, "Отношения"),
    relationsBlock(c),
    moduleOn("maps") ? scheduleBlock(c) : null);

  root.append(form, preview);

  function refreshNameColor() {
    root.querySelectorAll(".say-name").forEach(n => { n.style.color = c.color; n.textContent = c.name || "Имя"; });
  }
}

function spriteGrid(c, imgs) {
  const grid = h("div", { class: "sprite-grid" });
  for (const im of imgs) {
    const nameIn = h("input", { value: im.emo || "", placeholder: "основной", class: "mono",
      title: "Имя эмоции. Пусто — основной спрайт", onchange: async e => {
        const ne = e.target.value.trim().toLowerCase();
        if (ne && !NAME_RE.test(ne)) { toast("Эмоция: латиница, цифры и _", true); e.target.value = im.emo; return; }
        const ext = im.rel.match(/\.[^.]+$/)[0];
        const r = await api("/api/rename-asset", { from: im.rel, to: `images/${c.image}/${c.image}${ne ? " " + ne : ""}${ext}` });
        if (!r.ok) { toast(r.data.error, true); e.target.value = im.emo; return; }
        for (const s of P.scenes) for (const l of s.lines) if (l.type === "say" && l.char === c.id && l.expr === im.emo && im.emo) l.expr = ne;
        await loadAssets(); changed(true); renderChars();
      } });
    grid.append(h("div", { class: "sprite" + (charsState.preview === im.emo ? " sel" : ""),
      onclick: e => { if (e.target.tagName === "INPUT" || e.target.tagName === "BUTTON") return; charsState.preview = im.emo; renderChars(); } },
      h("img", { src: assetUrl(im.rel) }),
      nameIn,
      h("button", { class: "mini", title: "Обрезать, изменить размер, отразить", onclick: () => openImageEditor(im, c) }, "✎ Править"),
      h("div", { class: "row" },
        h("button", { class: "mini", title: "Заменить картинку", onclick: async () => {
          const [f] = await pickFiles(false); if (!f) return;
          const rel = im.rel.replace(/\.[^.]+$/, "") + extOf(f);
          try {
            if (rel !== im.rel) await api("/api/trash-asset", { rel: im.rel });
            await uploadFile(f, rel, true); await loadAssets(); renderChars(); toast("Картинка заменена");
          } catch (err) { toast(err.message, true); }
        } }, "Заменить"),
        h("button", { class: "mini danger", title: "Убрать в корзину (vne_trash в папке проекта)", onclick: async () => {
          if (!confirm(`Убрать спрайт «${im.name}» в корзину проекта?`)) return;
          const r = await api("/api/trash-asset", { rel: im.rel });
          if (!r.ok) return toast(r.data.error, true);
          await loadAssets(); renderChars();
        } }, "✕"))));
  }
  // карточка «добавить»
  const emoIn = h("input", { placeholder: "имя эмоции (happy)", class: "mono" });
  const drop = h("div", { class: "sprite add" },
    h("div", { class: "drop-hint" }, "Перетащите сюда картинки", h("br"), h("span", { class: "muted" }, "имя файла станет эмоцией")),
    emoIn,
    h("button", { class: "mini", onclick: async () => {
      const emo = emoIn.value.trim().toLowerCase();
      if (emo && !NAME_RE.test(emo)) return toast("Эмоция: латиница, цифры и _", true);
      const [f] = await pickFiles(false); if (f) addSprites(c, [f], emo);
    } }, "Выбрать файл…"));
  for (const el of [grid]) {
    el.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("over"); });
    el.addEventListener("dragleave", () => drop.classList.remove("over"));
    el.addEventListener("drop", e => {
      e.preventDefault(); drop.classList.remove("over");
      const files = [...e.dataTransfer.files];
      if (files.length) addSprites(c, files);
    });
  }
  grid.append(drop);
  if (!status.projectOk) grid.prepend(h("p", { class: "hint", style: "grid-column: 1 / -1" }, "Чтобы загружать спрайты, укажите проект Ren'Py в ⚙ Настройках."));
  return grid;
}

// ---- расписание: где персонаж бывает на карте ----
function scheduleBlock(c) {
  c.schedule ||= [];
  const cal = calendarOf();
  const body = h("div", { class: "sched" });
  if (!P.maps.length) return h("div", {}, h("h3", {}, "Где бывает"), h("p", { class: "muted" }, "Сначала создайте карту во вкладке «Карты»."));
  c.schedule.forEach((e, i) => {
    const m = P.maps.find(x => x.id === e.map);
    body.append(h("div", { class: "event" },
      h("div", { class: "row" },
        h("select", { onchange: ev => { e.map = ev.target.value; e.loc = ""; changed(true); } },
          ...P.maps.map(x => h("option", { value: x.id, selected: x.id === e.map }, "🗺 " + x.name))),
        h("select", { onchange: ev => { e.loc = ev.target.value; changed(true); } },
          h("option", { value: "" }, "— локация —"), ...(m?.locations || []).map(l => h("option", { value: l.id, selected: l.id === e.loc }, l.name))),
        h("button", { class: "mini fixed danger", title: "Убрать", onclick: () => { c.schedule.splice(i, 1); changed(true); } }, "✕")),
      cal.periods.length ? h("div", {}, h("div", { class: "field-label" }, "Когда (пусто — всегда)"), checkGroup(cal.periods, e, "periods")) : null,
      cal.weekdays.length ? h("div", {}, h("div", { class: "field-label" }, "Дни недели (пусто — все)"), checkGroup(cal.weekdays, e, "weekdays")) : null,
      h("label", {}, "Клик по персонажу → сцена разговора", sceneSelect(e, "target")),
      h("div", { class: "row" },
        h("span", { class: "fixed muted" }, "Тратит времени"), inp(e, "time", { type: "number", min: "0", class: "stat-val", placeholder: "0" }),
        inp(e, "cond", { class: "mono", placeholder: "доп. условие (необязательно), напр. gg_love >= 10" }))));
  });
  return h("div", {},
    h("h3", {}, "Где бывает (на карте)"),
    h("p", { class: "hint" }, "Персонаж появится на карте в выбранной локации в указанное время. Игрок кликает по нему — начинается сцена разговора."),
    body,
    h("button", { onclick: () => {
      c.schedule.push({ map: P.maps[0].id, loc: P.maps[0].locations[0]?.id || "", periods: [], weekdays: [], target: "", time: 0, cond: "" });
      changed(true);
    } }, "+ место и время"),
    h("label", {}, "Картинка на карте (необязательно)", h("div", { class: "row" },
      inp(c, "avatar", { list: "dlImages", placeholder: `пусто — спрайт «${c.image || "тег"}»` }))));
}

function relationsBlock(c) {
  const rel = P.stats.filter(s => s.owner === c.id);
  return h("div", {},
    ...rel.map(s => h("div", { class: "row", style: "margin-bottom:4px" },
      h("span", { style: "flex:1" }, `${s.name} `, h("code", {}, s.var)),
      h("span", { class: "muted" }, `${s.min ?? ""}…${s.max ?? ""}, старт ${s.value}`))),
    h("button", { onclick: () => {
      const base = (c.var || "c") + "_love";
      let v = base, i = 2; while (P.stats.some(s => s.var === v)) v = base + "_" + i++;
      P.stats.push({ id: uid("st"), var: v, name: "Симпатия: " + (c.name || c.var), min: 0, max: 100, value: 0, hud: "bar", color: c.color || "#ff9fc8", owner: c.id });
      changed(true); renderChars(); toast(`Добавлен стат ${v} — его можно менять командой «Стат»`);
    } }, "+ стат отношений"),
    h("p", { class: "hint" }, "Статы отношений редактируются во вкладке «Статы и время», меняются командой «Стат» и проверяются в условиях: ",
      h("code", {}, `${c.var || "e"}_love >= 30`), "."));
}

VIEWS.chars = { render: renderChars };
