"use strict";
// ================= конструктор персонажа =================
// Спрайты хранятся как обычные файлы Ren'Py: game/images/<тег>/<тег> <эмоция>.png
// Ren'Py сам объявит из них картинки «<тег> <эмоция>», а реплика e happy "…" покажет нужную эмоцию.

const charsState = { sel: null, preview: null, outfit: "", tab: localStorage.getItem("vne_chartab") || "sprites" };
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
  const ofPfx = (c.outfits || []).filter(o => o.code).map(o => `${oldTag}_${o.code}`);
  const imgs = assets.images.filter(i => i.name === oldTag || i.name.startsWith(oldTag + " ") || ofPfx.some(p => i.name === p || i.name.startsWith(p + " ")));
  imgs.push(...assets.images.filter(i => i.name === `face ${oldTag}` || i.name.startsWith(`face ${oldTag} `)));
  if (!imgs.length) return;
  if (!confirm(`Переименовать ${imgs.length} файлов спрайтов с «${oldTag}» на «${newTag}»?`)) return;
  for (const i of imgs) {
    const face = i.name.startsWith("face ") && oldTag !== "face" ? "face " : "";
    const rest = i.name.slice((face + oldTag).length); // « emo», «_код emo» или пусто
    const ext = i.rel.match(/\.[^.]+$/)[0];
    const r = await api("/api/rename-asset", { from: i.rel, to: `images/${newTag}/${face}${newTag}${rest}${ext}` });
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

  const allImgs = charImages(c);
  const live = c.live?.on ? c.live : null;
  // кадры «глаза закрыты» / «рот открыт» живут в ячейках у своей эмоции, а не отдельными карточками
  const imgs = live ? allImgs.filter(i => !liveFrameOf(i.emo) || !allImgs.some(b => b.emo === liveFrameOf(i.emo).base)) : allImgs;
  // разделы персонажа: показываем один за раз
  const TABS = [["sprites", "🖼 Спрайты", charImages(c).filter(i => !liveFrameOf(i.emo)).length || ""], ["outfits", "👕 Одежда", (c.outfits || []).length || ""],
    ["live", "✨ Живой спрайт", c.live?.on ? "вкл" : ""], ["profile", "👤 Профиль", c.profile?.on ? "вкл" : ""],
    ["rel", "💞 Отношения", P.stats.filter(s => s.owner === c.id).length || ""], ["gifts", "🎁 Подарки", c.gifts ? "вкл" : ""], ["face", "🙂 Портрет", !VNGen.uiConf(P, "face", VNGen.FACE_DEFAULTS).enabled ? "" : c.face?.off ? "выкл" : "вкл"], ["voice", "🗣 Голос", c.voice && (c.voice.blip || c.voice.speed) ? "✓" : ""], ...(moduleOn("maps") ? [["sched", "🗺 Где бывает", (c.schedule || []).length || ""]] : [])];
  if (!TABS.some(t => t[0] === charsState.tab)) charsState.tab = "sprites";
  const tab = charsState.tab;
  const outfit = tab === "outfits" ? (c.outfits || []).find(o => o.id === charsState.outfit && o.code) : null;
  const ofImg = (emo, o = outfit) => o && assets.images.find(i => i.name === outfitImgName(c, o, emo));
  const prevBase = imgs.find(i => i.emo === charsState.preview) || imgs[0];
  const prevImg = prevBase && outfit ? (ofImg(prevBase.emo) || prevBase) : prevBase;
  const frameImg = (emo, kind) => (outfit && ofImg(liveFrameName(emo, kind))) || (outfit ? null : allImgs.find(i => i.emo === liveFrameName(emo, kind)));

  // --- превью ---
  const preview = h("section", { class: "char-preview" },
    h("div", { class: "stage" },
      prevImg ? h("div", { class: "live-wrap" + (live && live.breathe !== false ? " breathe" : "") },
        h("img", { src: assetUrl(prevImg.rel) }),
        live && live.blink !== false && frameImg(prevImg.emo, "blink") ? h("img", { class: "live-blink", src: assetUrl(frameImg(prevImg.emo, "blink").rel) }) : null,
        live && live.talk !== false && frameImg(prevImg.emo, "talk") ? h("img", { class: "live-talk", src: assetUrl(frameImg(prevImg.emo, "talk").rel) }) : null)
        : h("div", { class: "muted", style: "margin:auto" }, "Загрузите спрайты →"),
      h("div", { class: "say-box" },
        h("div", { class: "say-name", style: `color:${c.color || "#fff"}` }, c.name || "Имя"),
        h("div", {}, prevBase ? `${c.var} ${prevBase.emo ? prevBase.emo + " " : ""}"Так выглядит реплика."` : "Так выглядит реплика."))),
    outfit ? h("p", { class: "hint" }, `Наряд «${outfit.name || outfit.code}»` + (prevBase && !ofImg(prevBase.emo) ? " — для этой эмоции картинки наряда нет, в игре покажется основная одежда." : "")) : null,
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

    h("div", { class: "char-tabs" }, ...TABS.map(([id, t, n]) => h("button", { class: tab === id ? "on" : "",
      onclick: () => { charsState.tab = id; localStorage.setItem("vne_chartab", id); renderChars(); } }, t, n !== "" ? h("span", { class: "n" }, String(n)) : null))),
    ...(tab === "sprites" ? [
      h("h3", {}, "Спрайты и эмоции", h("span", {}, h("button", { class: "mini", onclick: async () => addSprites(c, await pickFiles(true)) }, "+ загрузить"))),
      spriteGrid(c, imgs, live ? allImgs : null)]
    : tab === "outfits" ? [
      outfitsBlock(c),
      (c.outfits || []).length ? h("div", {}, h("div", { class: "seg wrap" },
        ...[{ id: "", name: "Основная одежда" }, ...c.outfits].map(o => h("button", { class: (charsState.outfit || "") === o.id || (!outfit && !o.id) ? "on" : "",
          onclick: () => { charsState.outfit = o.id; renderChars(); } }, o.id ? "👕 " + (o.name || o.code || "наряд") : o.name)))) : null,
      outfit ? outfitGrid(c, outfit, imgs.filter(i => !liveFrameOf(i.emo)), live) : (c.outfits || []).length ? h("p", { class: "hint" }, "Выберите наряд выше, чтобы загрузить его картинки.") : null]
    : tab === "live" ? [liveBlock(c)]
    : tab === "profile" ? [profileBlock(c)]
    : tab === "rel" ? [h("h3", {}, "Отношения"), relationsBlock(c)]
    : tab === "gifts" ? [h("h3", {}, "Подарки"), giftsBlock(c)]
    : tab === "face" ? [faceBlock(c)]
    : tab === "voice" ? [h("h3", {}, "Голос"), voiceBlock(c)]
    : [scheduleBlock(c)]));

  root.append(form, preview);

  function refreshNameColor() {
    root.querySelectorAll(".say-name").forEach(n => { n.style.color = c.color; n.textContent = c.name || "Имя"; });
  }
}

// кадры живого спрайта: «happy» → «happy_blink» / «happy_talk», основной спрайт → «blink» / «talk»
const liveFrameName = (emo, kind) => emo ? `${emo}_${kind}` : kind;
// наряд: картинки «tag_код эмоция» (tag_код — для основного спрайта) в той же папке персонажа
const outfitImgName = (c, o, emo) => `${String(c.image || "").trim().toLowerCase()}_${o.code}${emo ? " " + emo : ""}`;
function outfitsBlock(c) {
  c.outfits ||= [];
  const tag = String(c.image || "").trim().toLowerCase();
  const filesOf = o => assets.images.filter(i => i.name === `${tag}_${o.code}` || i.name.startsWith(`${tag}_${o.code} `));
  return h("div", { class: "ending-box" + (c.outfits.length ? " on" : "") },
    h("b", {}, "👕 Одежда"),
    h("div", { class: "muted", style: "font-size:12px" }, "Наряды персонажа. Для наряда загрузите картинки тех же эмоций — команда сцены «Одежда» переодевает персонажа, и дальше все его реплики и эмоции показываются в этом наряде. Нет картинки эмоции в наряде — покажется основная одежда."),
    ...c.outfits.map((o, i) => {
      const n = filesOf(o).length;
      const codeIn = h("input", { value: o.code || "", class: "mono", placeholder: "код: casual", title: "Латиница, цифры и _. Из него имена файлов: " + `${tag || "tag"}_код эмоция.png`, onchange: async e => {
        const nc = e.target.value.trim().toLowerCase();
        if (!NAME_RE.test(nc)) { toast("Код наряда: латиница, цифры и _", true); e.target.value = o.code || ""; return; }
        if (c.outfits.some(x => x !== o && x.code === nc)) { toast("Такой код уже есть", true); e.target.value = o.code || ""; return; }
        if (o.code && o.code !== nc) for (const f of filesOf(o)) {
          const ext = f.rel.match(/\.[^.]+$/)[0], rest = f.name.slice(`${tag}_${o.code}`.length);
          const r = await api("/api/rename-asset", { from: f.rel, to: `images/${tag}/${tag}_${nc}${rest}${ext}` });
          if (!r.ok) { toast(r.data.error, true); e.target.value = o.code; return; }
        }
        o.code = nc; await loadAssets(); changed(true); renderChars();
      } });
      return h("div", { class: "row" },
        h("span", { class: "fixed" }, "👕"),
        inp(o, "name", { placeholder: "Название, напр. «Повседневная»", after: () => {} }),
        codeIn,
        h("span", { class: "muted fixed", style: "font-size:11px" }, `картинок: ${n}`),
        h("button", { class: "mini fixed", onclick: () => { charsState.outfit = o.id; renderChars(); } }, "картинки →"),
        h("button", { class: "mini fixed danger", title: "Удалить наряд (картинки останутся в проекте)", onclick: () => {
          const used = P.scenes.reduce((k, s) => k + s.lines.filter(l => l.type === "outfit" && l.outfit === o.id).length, 0);
          if (!confirm(`Удалить наряд «${o.name || o.code}»?` + (used ? ` Он используется в командах «Одежда»: ${used}.` : "") + " Картинки останутся в проекте.")) return;
          c.outfits.splice(i, 1); if (charsState.outfit === o.id) charsState.outfit = ""; changed(true); renderChars();
        } }, "✕"));
    }),
    h("button", { class: "mini", onclick: () => {
      if (!NAME_RE.test(tag)) return toast("Сначала задайте тег картинок персонажа", true);
      let k = c.outfits.length + 1, code = "outfit" + k;
      while (c.outfits.some(o => o.code === code)) code = "outfit" + (++k);
      const o = { id: uid("of"), name: "Наряд " + k, code };
      c.outfits.push(o); charsState.outfit = o.id; changed(true); renderChars();
    } }, "+ наряд"));
}
// профиль: карточка персонажа для игрока, факты открываются по ходу сюжета
function profileBlock(c) {
  const on = !!c.profile?.on;
  const box = h("div", { class: "ending-box" + (on ? " on" : "") },
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: on, onchange: e => {
      c.profile ||= { open: "talk", bio: "", image: "", facts: [] };
      c.profile.on = e.target.checked; changed(true); renderChars();
    } }), h("b", {}, " 👤 Профиль для игрока")),
    h("div", { class: "muted", style: "font-size:12px" }, "Карточка в окне «Персонажи»: портрет, описание и факты. Факт открывается командой сцены «Профиль»."));
  if (!on) return box;
  const p = c.profile;
  p.facts ||= [];
  box.append(
    h("label", {}, "Когда персонаж появится в списке", h("select", { onchange: e => { p.open = e.target.value; changed(true); } },
      ...[["talk", "когда впервые заговорит"], ["start", "сразу, с начала игры"], ["cmd", "только командой «Профиль»"]].map(([v, t]) => h("option", { value: v, selected: (p.open || "talk") === v }, t)))),
    h("label", {}, "Описание", h("textarea", { rows: 3, placeholder: "Кто это, чем живёт", oninput: e => { p.bio = e.target.value; changed(false); } }, p.bio || "")),
    h("div", { class: "row" }, ...imageField(p, "image", "портрет (пусто — основной спрайт)", stem => `${c.image || "char"} profile`)),
    h("div", { class: "field-label" }, "Факты (открываются по ходу сюжета)"),
    ...p.facts.map((f, i) => h("div", { class: "row" },
      h("span", { class: "fixed" }, "💡"),
      inp(f, "text", { placeholder: "Например: «Любит чёрный кофе»" }),
      h("label", { class: "chk fixed", title: "Факт виден сразу, без команды" }, h("input", { type: "checkbox", checked: !!f.start, onchange: e => { f.start = e.target.checked; changed(false); } }), " сразу"),
      h("button", { class: "mini fixed danger", onclick: () => { p.facts.splice(i, 1); changed(true); renderChars(); } }, "✕"))),
    h("button", { class: "mini", onclick: () => { p.facts.push({ id: uid("pf"), text: "", start: false }); changed(true); renderChars(); } }, "+ факт"));
  return box;
}
// картинки наряда: по одной ячейке на каждую эмоцию основной одежды
function outfitGrid(c, o, baseImgs, live) {
  const tag = String(c.image || "").trim().toLowerCase();
  const grid = h("div", { class: "sprite-grid" });
  const find = emo => assets.images.find(i => i.name === outfitImgName(c, o, emo));
  const upload = async (emo, cur) => {
    if (!status.projectOk) return toast("Сначала укажите проект Ren'Py в настройках", true);
    const [file] = await pickFiles(false); if (!file) return;
    const rel = `images/${tag}/${outfitImgName(c, o, emo)}${extOf(file)}`;
    try {
      if (cur && cur.rel !== rel) await api("/api/trash-asset", { rel: cur.rel });
      await uploadFile(file, rel, true); await loadAssets(); renderChars();
    } catch (err) { toast(err.message, true); }
  };
  const slot = (emo, kind, icon, title) => {
    const f = find(liveFrameName(emo, kind));
    return h("div", { class: "live-slot" + (f ? " has" : ""), title: title + (f ? " — нажмите, чтобы заменить" : " — нажмите, чтобы загрузить"), onclick: () => upload(liveFrameName(emo, kind), f) },
      f ? h("img", { src: assetUrl(f.rel) }) : h("span", {}, icon), f ? h("small", {}, icon) : null);
  };
  for (const b of baseImgs) {
    const f = find(b.emo);
    grid.append(h("div", { class: "sprite" + (charsState.preview === b.emo ? " sel" : "") + (f ? "" : " of-missing"),
      onclick: e => { if (e.target.closest("button") || e.target.closest(".live-slot")) return; charsState.preview = b.emo; renderChars(); } },
      f ? h("img", { src: assetUrl(f.rel) }) : h("div", { class: "of-ghost" }, h("img", { src: assetUrl(b.rel) }), h("span", {}, "нет в наряде")),
      h("div", { class: "mono", style: "text-align:center;font-size:12px" }, b.emo || "основной"),
      live && f ? h("div", { class: "row live-slots" }, slot(b.emo, "blink", "👁", "Глаза закрыты"), slot(b.emo, "talk", "👄", "Рот открыт")) : null,
      f ? h("button", { class: "mini", onclick: () => openImageEditor(f, c) }, "✎ Править") : null,
      h("div", { class: "row" },
        h("button", { class: "mini", onclick: () => upload(b.emo, f) }, f ? "Заменить" : "Загрузить"),
        f ? h("button", { class: "mini danger", title: "Убрать в корзину проекта", onclick: async () => {
          if (!confirm(`Убрать картинку «${f.name}» в корзину проекта?`)) return;
          const r = await api("/api/trash-asset", { rel: f.rel }); if (!r.ok) return toast(r.data.error, true);
          await loadAssets(); renderChars();
        } }, "✕") : null)));
  }
  if (!baseImgs.length) grid.append(h("p", { class: "hint", style: "grid-column: 1 / -1" }, "Сначала загрузите спрайты основной одежды — наряд повторяет их эмоции."));
  // перетаскивание: имя файла = эмоция (можно с префиксом тега наряда)
  grid.addEventListener("dragover", e => e.preventDefault());
  grid.addEventListener("drop", async e => {
    e.preventDefault();
    let ok = 0;
    for (const file of [...e.dataTransfer.files]) {
      if (!file.type.startsWith("image/")) continue;
      let emo = emoFromFile(file.name, `${tag}_${o.code}`);
      if (emo === `${tag}_${o.code}`) emo = "";
      if (!baseImgs.some(b => b.emo === emo) && !liveFrameOf(emo)) { toast(`«${file.name}»: нет такой эмоции у основной одежды`, true); continue; }
      try { await uploadFile(file, `images/${tag}/${outfitImgName(c, o, emo)}${extOf(file)}`, true); ok++; } catch (err) { toast(err.message, true); }
    }
    await loadAssets(); if (ok) toast(`Загружено картинок наряда: ${ok}`); renderChars();
  });
  return h("div", {}, h("p", { class: "hint" }, `Файлы наряда: ${tag}_${o.code} эмоция.png. Можно перетащить сюда сразу несколько — имя файла = эмоция.`), grid);
}
function liveFrameOf(emo) {
  for (const kind of ["blink", "talk"]) {
    if (emo === kind) return { base: "", kind };
    if (emo.endsWith("_" + kind)) return { base: emo.slice(0, -kind.length - 1), kind };
  }
  return null;
}
function liveBlock(c) {
  const L = c.live || {};
  const opt = (k, t) => h("label", { class: "chk" }, h("input", { type: "checkbox", checked: L[k] !== false, onchange: e => { c.live[k] = e.target.checked; changed(true); } }), " " + t);
  return h("div", {},
    h("h3", {}, "Живой спрайт"),
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!L.on, onchange: e => { c.live = { ...(c.live || {}), on: e.target.checked }; changed(true); } }),
      " Оживить спрайт — персонаж дышит, моргает, говорит"),
    L.on ? h("div", { class: "cfg-block" },
      opt("breathe", "дыхание — лёгкое покачивание"),
      opt("blink", "моргание — нужна картинка «глаза закрыты» у эмоции"),
      opt("talk", "рот двигается, пока печатается реплика — нужна картинка «рот открыт»"),
      opt("dim", "притушить, когда говорит другой персонаж на экране"),
      opt("hop", "подпрыгнуть при смене эмоции"),
      h("p", { class: "hint" }, "Картинки «глаза закрыты» и «рот открыт» — тот же спрайт, отличаются только глаза или рот. Загрузите их в ячейки 👁 и 👄 под каждой эмоцией (файлы ",
        h("code", {}, `${c.image || "tag"} happy_blink.png`), ", ", h("code", {}, `${c.image || "tag"} happy_talk.png`), "). Без них эмоция просто дышит.")) : null);
}

function spriteGrid(c, imgs, allImgs) {
  const grid = h("div", { class: "sprite-grid" });
  const slot = (im, kind, icon, title) => {
    const f = allImgs.find(i => i.emo === liveFrameName(im.emo, kind));
    return h("div", { class: "live-slot" + (f ? " has" : ""), title: title + (f ? " — нажмите, чтобы заменить" : " — нажмите, чтобы загрузить") , onclick: async () => {
      const [file] = await pickFiles(false); if (!file) return;
      if (f) { const rel = f.rel.replace(/\.[^.]+$/, "") + extOf(file); try { if (rel !== f.rel) await api("/api/trash-asset", { rel: f.rel }); await uploadFile(file, rel, true); await loadAssets(); renderChars(); } catch (err) { toast(err.message, true); } }
      else addSprites(c, [file], liveFrameName(im.emo, kind));
    } }, f ? h("img", { src: assetUrl(f.rel) }) : h("span", {}, icon), f ? h("small", {}, icon) : null);
  };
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
      allImgs && !liveFrameOf(im.emo) ? h("div", { class: "row live-slots" }, slot(im, "blink", "👁", "Глаза закрыты"), slot(im, "talk", "👄", "Рот открыт")) : null,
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

// уровни по умолчанию: делят шкалу стата на 4 части
function relDefaultLevels(s) {
  const lo = Number(s.min) || 0, hi = s.max === "" || s.max == null ? lo + 100 : Number(s.max), st = (hi - lo) / 4;
  return ["Незнакомец", "Знакомый", "Друг", "Близкий"].map((name, k) => ({ from: String(Math.round(lo + st * k)), name }));
}
function relationsBlock(c) {
  const rel = P.stats.filter(s => s.owner === c.id);
  const card = s => {
    s.levels ||= [];
    const lv = h("div", { class: "rel-levels" },
      ...s.levels.map((x, k) => h("div", { class: "row" },
        h("span", { class: "fixed muted" }, "от"),
        inp(x, "from", { type: "number", class: "stat-val fixed", placeholder: "0" }),
        inp(x, "name", { placeholder: "название, напр. «Подруга»" }),
        h("button", { class: "mini fixed danger", onclick: () => { s.levels.splice(k, 1); changed(true); renderChars(); } }, "✕"))),
      h("div", { class: "row" },
        h("button", { class: "mini fixed", onclick: () => { const last = s.levels.at(-1); s.levels.push({ from: last ? String((Number(last.from) || 0) + 10) : String(Number(s.min) || 0), name: "" }); changed(true); renderChars(); } }, "+ уровень"),
        !s.levels.length ? h("button", { class: "mini fixed", onclick: () => { s.levels = relDefaultLevels(s); changed(true); renderChars(); } }, "Заполнить: незнакомец → близкий") : null));
    const fromName = s.from ? (P.characters.find(x => x.id === s.from)?.name || "?") : null;
    return h("div", { class: "rel-card" },
      h("div", { class: "row" },
        inp(s, "name", { placeholder: "Симпатия", after: () => changed(false) }),
        h("code", { class: "fixed" }, s.var),
        h("span", { class: "muted fixed" }, `${s.min ?? ""}…${s.max ?? ""}, старт ${s.value}`),
        h("button", { class: "mini fixed", title: "Перестать считать это отношениями: стат останется обычным (вкладка «Статы и время»), команды и условия продолжат работать", onclick: () => {
          delete s.owner; delete s.from; changed(true); renderChars(); toast(`${s.var} теперь обычный стат — он в «Мир → Статы и время»`);
        } }, "↩ в обычный стат"),
        h("button", { class: "mini fixed danger", title: "Удалить стат совсем", onclick: () => {
          const uses = P.scenes.reduce((n, sc) => n + (sc.lines || []).filter(l => l.stat === s.id || JSON.stringify(l).includes(s.var)).length, 0);
          if (!confirm(`Удалить отношение «${s.name}» (${s.var})?` + (uses ? `\n\nОно используется в командах и условиях: ${uses} шт. — они перестанут работать.` : ""))) return;
          P.stats = P.stats.filter(x => x !== s); changed(true); renderChars();
        } }, "✕ удалить")),
      fromName ? h("div", { class: "muted", style: "font-size:11px" }, `Отношение ${fromName} → ${c.name} (не к герою)`) : null,
      h("div", { class: "muted", style: "font-size:11px" }, "Уровни — как герой видит эти отношения. Уровень действует, пока значение не дорастёт до следующего."),
      lv,
      h("label", { class: "chk" }, h("input", { type: "checkbox", checked: s.notify !== false, onchange: e => { s.notify = e.target.checked; changed(false); } }),
        h("span", {}, ` показывать уведомление при изменении — «${c.name || c.var}: ${(s.name || "").replace(c.name || "\u0000", "").replace(/^[\s:—–-]+|[\s:—–-]+$/g, "") || "Отношения"} +1»`)),
      h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!s.relHidden, onchange: e => { s.relHidden = e.target.checked; changed(false); } }),
        h("span", {}, " скрыть в окне «Отношения», пока не изменится в первый раз")));
  };
  const hero = P.hero === c.id;
  return h("div", {},
    hero ? h("p", { class: "hint" }, "Это главный герой (выбран в «Мир → 💞 Отношения»). Отношения других персонажей к герою настраиваются у них, а с самим собой отношения не нужны.") : null,
    ...rel.map(card),
    hero ? null : h("button", { onclick: () => {
      const base = (c.var || "c") + "_love";
      let v = base, i = 2; while (P.stats.some(s => s.var === v)) v = base + "_" + i++;
      const st = { id: uid("st"), var: v, name: "Симпатия: " + (c.name || c.var), min: 0, max: 100, value: 0, hud: "none", color: c.color || "#ff9fc8", owner: c.id };
      st.levels = relDefaultLevels(st);
      P.stats.push(st);
      changed(true); renderChars(); toast(`Добавлен стат ${v} — его можно менять командой «Стат»`);
    } }, rel.length ? "+ ещё шкала (доверие, страх…)" : "+ отношения с этим персонажем"),
    h("p", { class: "hint" }, "Меняются командой «Стат» — игрок увидит уведомление. В «Условии» можно проверить число или уровень («Юна — уровень ≥ Друг»). В игре всё видно в окне «Отношения»."),
    typeof panelButtonNote === "function" && P.stats.some(s => s.owner) ? panelButtonNote("relations", "Отношения") : null);
}

VIEWS.chars = { render: renderChars };
