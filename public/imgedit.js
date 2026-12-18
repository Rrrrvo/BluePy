"use strict";
// ================= маленький графический редактор картинок =================
// Спрайты, фоны и иконка игры: поворот, обрезка рамкой, автообрезка пустых краёв, масштаб,
// отражение, яркость / контраст / насыщенность, отмена шагов.
// Сохраняет PNG поверх файла; старый файл уходит в <проект>/vne_trash (резервная копия).

function loadImg(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("Не удалось открыть картинку")); i.src = src; });
}
const freshUrl = rel => assetUrl(rel) + "&t=" + Date.now();
// повёрнутая копия картинки (0 / 90 / 180 / 270 по часовой)
function rotated(img, rot) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const c = document.createElement("canvas");
  c.width = rot % 180 ? h : w; c.height = rot % 180 ? w : h;
  const g = c.getContext("2d");
  g.translate(c.width / 2, c.height / 2); g.rotate(rot * Math.PI / 180); g.drawImage(img, -w / 2, -h / 2);
  return c;
}
// границы непрозрачной части картинки
function opaqueBox(src) {
  const c = document.createElement("canvas"); c.width = src.width; c.height = src.height;
  const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(src, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    if (d[(y * c.width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
const filterOf = st => (st.bright !== 100 || st.contrast !== 100 || st.sat !== 100)
  ? `brightness(${st.bright}%) contrast(${st.contrast}%) saturate(${st.sat}%)` : "none";
// результат правки: поворот → рамка → цвет → масштаб (ступенями, без «лесенки») → отражение → поля до квадрата
function renderEdit(img, st) {
  const base = rotated(img, st.rot);
  const crop = st.crop || { x: 0, y: 0, w: base.width, h: base.height };
  const W = Math.max(1, Math.round(crop.w * st.scale)), H = Math.max(1, Math.round(crop.h * st.scale));
  let src = document.createElement("canvas"); src.width = crop.w; src.height = crop.h;
  const g0 = src.getContext("2d"); g0.filter = filterOf(st);
  g0.drawImage(base, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
  while (src.width / 2 >= W && src.height / 2 >= H) {
    const half = document.createElement("canvas"); half.width = Math.round(src.width / 2); half.height = Math.round(src.height / 2);
    const g = half.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(src, 0, 0, half.width, half.height); src = half;
  }
  const S = st.square ? Math.max(W, H) : 0;
  const out = document.createElement("canvas"); out.width = S || W; out.height = S || H;
  const g = out.getContext("2d"); g.imageSmoothingQuality = "high";
  const ox = S ? (S - W) / 2 : 0, oy = S ? (S - H) / 2 : 0;
  if (st.flip) { g.translate(out.width, 0); g.scale(-1, 1); }
  g.drawImage(src, ox, oy, W, H);
  return out;
}
const canvasFile = (cv, name) => new Promise(res => cv.toBlob(b => res(new File([b], name, { type: "image/png" })), "image/png"));

// сохранить: старый файл в корзину проекта, новый — PNG с тем же именем картинки
async function saveEdited(rel, canvas) {
  const newRel = rel.replace(/\.[^.]+$/, "") + ".png";
  const t = await api("/api/trash-asset", { rel });
  if (!t.ok) throw new Error(t.data.error || "Не удалось сделать резервную копию");
  await uploadFile(await canvasFile(canvas, "image.png"), newRel, true);
  return newRel;
}

// im: { rel, name } — картинка из проекта, или { src: dataURL/objectURL, name } (иконка)
// opts.kind: "sprite" (по умолчанию) | "bg" | "icon"; opts.char — персонаж (для «со всеми спрайтами»);
// opts.onSave(canvas) — свой обработчик сохранения вместо записи поверх файла
async function openImageEditor(im, c, opts = {}) {
  const kind = opts.kind || (c ? "sprite" : "sprite");
  let img;
  try { img = await loadImg(im.src || freshUrl(im.rel)); } catch (e) { return toast(e.message, true); }
  const blank = rot => ({ rot, flip: false, crop: null, scale: 1, bright: 100, contrast: 100, sat: 100, square: kind === "icon" });
  let st = blank(0);
  let base = rotated(img, 0);
  const others = c ? charImages(c).filter(i => i.rel !== im.rel) : [];
  // отмена / повтор: снимки состояния
  const undo = [], redo = [];
  const snap = () => JSON.stringify(st);
  function commit(fn) { undo.push(snap()); redo.length = 0; fn(); afterChange(); }
  function restore(json) { const rot0 = st.rot; st = JSON.parse(json); if (st.rot !== rot0) { base = rotated(img, st.rot); layout(); } afterChange(); }
  const fullCrop = () => ({ x: 0, y: 0, w: base.width, h: base.height });
  const crop = () => st.crop || fullCrop();
  const aspect = () => kind === "icon" && !st.square ? 1 : kind === "bg" && st.lockAspect ? GW() / GH() : null;

  // --- холст с рамкой обрезки ---
  const cv = h("canvas", { class: "ie-canvas" });
  const BOX = { w: 560, h: 470 }, dpr = window.devicePixelRatio || 1;
  let k = 1;
  const g = cv.getContext("2d");
  function layout() {
    k = Math.min(BOX.w / base.width, BOX.h / base.height, 4) * dpr;
    cv.width = Math.round(base.width * k); cv.height = Math.round(base.height * k);
    cv.style.width = cv.width / dpr + "px";
  }
  layout();
  function draw() {
    g.clearRect(0, 0, cv.width, cv.height);
    g.save(); g.filter = filterOf(st);
    if (st.flip) { g.translate(cv.width, 0); g.scale(-1, 1); }
    g.drawImage(base, 0, 0, cv.width, cv.height); g.restore();
    const r = cropOnCanvas();
    g.fillStyle = "#000a";
    g.fillRect(0, 0, cv.width, r.y); g.fillRect(0, r.y + r.h, cv.width, cv.height - r.y - r.h);
    g.fillRect(0, r.y, r.x, r.h); g.fillRect(r.x + r.w, r.y, cv.width - r.x - r.w, r.h);
    g.strokeStyle = "#c98bff"; g.lineWidth = 2; g.setLineDash([6, 4]); g.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2); g.setLineDash([]);
    g.fillStyle = "#fff";
    for (const [hx, hy] of handles(r)) g.fillRect(hx - 5, hy - 5, 10, 10);
  }
  // рамка в координатах холста (с отражением рамка зеркалится вместе с картинкой)
  function cropOnCanvas() {
    const c0 = crop(), x = st.flip ? base.width - c0.x - c0.w : c0.x;
    return { x: x * k, y: c0.y * k, w: c0.w * k, h: c0.h * k };
  }
  function setCropFromCanvas(r) {
    let x = r.x / k, y = r.y / k, w = r.w / k, hh = r.h / k;
    if (st.flip) x = base.width - x - w;
    x = Math.max(0, Math.round(x)); y = Math.max(0, Math.round(y));
    w = Math.max(8, Math.min(base.width - x, Math.round(w))); hh = Math.max(8, Math.min(base.height - y, Math.round(hh)));
    st.crop = { x, y, w, h: hh };
  }
  // самая большая рамка нужной пропорции по центру
  function centeredCrop(ratio) {
    let w = base.width, hh = Math.round(w / ratio);
    if (hh > base.height) { hh = base.height; w = Math.round(hh * ratio); }
    return { x: Math.round((base.width - w) / 2), y: Math.round((base.height - hh) / 2), w, h: hh };
  }
  const handles = r => [[r.x, r.y], [r.x + r.w / 2, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h / 2],
    [r.x + r.w, r.y + r.h], [r.x + r.w / 2, r.y + r.h], [r.x, r.y + r.h], [r.x, r.y + r.h / 2]];
  const HANDLE_SIDES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
  const CURSORS = { nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize", n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize", move: "move", new: "crosshair" };
  const pos = e => { const b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left) * cv.width / b.width, y: (e.clientY - b.top) * cv.height / b.height }; };
  function hit(p) {
    const r = cropOnCanvas();
    const i = handles(r).findIndex(([hx, hy]) => Math.abs(p.x - hx) < 10 && Math.abs(p.y - hy) < 10);
    if (i >= 0) return aspect() && HANDLE_SIDES[i].length === 1 ? "move" : HANDLE_SIDES[i];
    if (p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h) return "move";
    return "new";
  }
  cv.addEventListener("mousemove", e => { if (!drag) cv.style.cursor = CURSORS[hit(pos(e))]; });
  let drag = null;
  cv.addEventListener("mousedown", e => {
    e.preventDefault();
    const p = pos(e); drag = { mode: hit(p), p, r: cropOnCanvas(), before: snap() };
    const move = ev => {
      const q = pos(ev), dx = q.x - drag.p.x, dy = q.y - drag.p.y, r0 = drag.r, ratio = aspect();
      let { x, y, w, h: hh } = r0;
      if (drag.mode === "move") { x = Math.min(Math.max(0, x + dx), cv.width - w); y = Math.min(Math.max(0, y + dy), cv.height - hh); }
      else if (drag.mode === "new") {
        x = Math.min(drag.p.x, q.x); y = Math.min(drag.p.y, q.y); w = Math.abs(dx); hh = ratio ? w / ratio : Math.abs(dy);
        if (w < 6 || hh < 6) return;
      } else {
        if (drag.mode.includes("w")) { x = Math.min(r0.x + dx, r0.x + r0.w - 10); w = r0.x + r0.w - x; }
        if (drag.mode.includes("e")) w = Math.max(10, r0.w + dx);
        if (drag.mode.includes("n")) { y = Math.min(r0.y + dy, r0.y + r0.h - 10); hh = r0.y + r0.h - y; }
        if (drag.mode.includes("s")) hh = Math.max(10, r0.h + dy);
        if (ratio) { const nh = w / ratio; if (drag.mode.includes("n")) y = r0.y + r0.h - nh; hh = nh; }
      }
      if (x < 0) { w += x; x = 0; } if (y < 0) { hh += y; y = 0; }
      w = Math.min(w, cv.width - x); hh = Math.min(hh, cv.height - y);
      const ratio2 = aspect(); if (ratio2) { if (w / hh > ratio2) w = hh * ratio2; else hh = w / ratio2; }
      setCropFromCanvas({ x, y, w, h: hh }); draw(); info();
    };
    const up = () => {
      removeEventListener("mousemove", move); removeEventListener("mouseup", up);
      if (snap() !== drag.before) { undo.push(drag.before); redo.length = 0; afterChange(); }
      drag = null;
    };
    addEventListener("mousemove", move); addEventListener("mouseup", up);
  });

  // --- панель настроек ---
  const pct = h("input", { type: "number", min: "5", max: "400", step: "1", class: "ie-num" });
  const range = h("input", { type: "range", min: "5", max: "200", step: "1" });
  const outH = h("input", { type: "number", min: "8", step: "1", class: "ie-num", title: "Высота результата в пикселях" });
  // ползунки меняют значение «вживую», а в историю попадает одно действие — на отпускании
  function liveInput(el, apply) {
    let before = null;
    el.addEventListener("pointerdown", () => { before = snap(); });
    el.addEventListener("focus", () => { before ??= snap(); });
    el.addEventListener("input", () => { before ??= snap(); apply(); draw(); info(); });
    el.addEventListener("change", () => { if (before && before !== snap()) { undo.push(before); redo.length = 0; } before = null; afterChange(); });
  }
  const setScale = s => { st.scale = Math.max(0.05, Math.min(4, s)); };
  liveInput(pct, () => +pct.value && setScale(+pct.value / 100));
  liveInput(range, () => setScale(+range.value / 100));
  liveInput(outH, () => +outH.value && setScale(+outH.value / crop().h));
  const color = {};
  const colorRow = (key, label) => {
    const r = h("input", { type: "range", min: "0", max: "200", step: "1" });
    const v = h("span", { class: "muted ie-cv" });
    color[key] = { r, v };
    liveInput(r, () => { st[key] = +r.value; });
    return h("div", { class: "row" }, h("span", { class: "fixed ie-cl" }, label), r, v);
  };
  const sizeInfo = h("div", { class: "ie-info" });
  const allChk = h("input", { type: "checkbox" });
  const undoBtn = h("button", { class: "mini", title: "Отменить (Ctrl+Z)", onclick: () => { if (undo.length) { redo.push(snap()); restore(undo.pop()); } } }, "↶ Отменить");
  const redoBtn = h("button", { class: "mini", title: "Повторить (Ctrl+Y)", onclick: () => { if (redo.length) { undo.push(snap()); restore(redo.pop()); } } }, "↷ Повторить");
  const sameSize = [];
  function info() {
    const c0 = crop(), W = Math.round(c0.w * st.scale), H = Math.round(c0.h * st.scale);
    if (document.activeElement !== pct) pct.value = Math.round(st.scale * 100);
    range.value = Math.min(200, Math.round(st.scale * 100));
    if (document.activeElement !== outH) outH.value = H;
    for (const key in color) { color[key].r.value = st[key]; color[key].v.textContent = st[key] + "%"; }
    undoBtn.disabled = !undo.length; redoBtn.disabled = !redo.length;
    sizeInfo.innerHTML = "";
    const S = st.square ? Math.max(W, H) : 0;
    sizeInfo.append(
      h("div", {}, "Было: ", h("b", {}, `${img.naturalWidth}×${img.naturalHeight}`)),
      h("div", {}, "Станет: ", h("b", {}, S ? `${S}×${S}` : `${W}×${H}`)),
      kind === "icon" ? h("div", { class: "muted" }, "Из этой картинки сделаются иконки нужных размеров.")
        : h("div", { class: "muted" }, kind === "bg"
          ? `Экран игры ${GW()}×${GH()}: ` + (W === GW() && H === GH() ? "размер совпадает ✓" : `картинка займёт ${Math.round(W / GW() * 100)}% ширины и ${Math.round(H / GH() * 100)}% высоты`)
          : `В игре займёт ${Math.round(H / GH() * 100)}% высоты экрана (${GW()}×${GH()})`),
      ...(st.scale > 1.01 ? [h("div", { class: "warn-note" }, "Увеличение больше 100% делает картинку мыльной. Лучше взять исходник крупнее.")] : []));
  }
  function afterChange() { draw(); info(); }
  const btn = (text, title, fn) => h("button", { class: "mini", title, onclick: () => commit(fn) }, text);
  const rotate = d => commit(() => { st.rot = (st.rot + d + 360) % 360; st.crop = null; base = rotated(img, st.rot); layout(); });

  const sizeBtns = kind === "bg"
    ? [btn(`Под экран ${GW()}×${GH()}`, "Вырезать кадр с пропорциями экрана и подогнать размер точно под экран игры", () => {
        st.crop = centeredCrop(GW() / GH()); st.scale = GW() / st.crop.w; st.lockAspect = true; }),
       btn("100%", "Исходный размер", () => { st.scale = 1; })]
    : kind === "icon"
      ? [btn("256 px", "Иконка 256×256 — самый крупный размер, который нужен Windows", () => { st.scale = 256 / Math.max(crop().w, crop().h); }),
         btn("100%", "Исходный размер", () => { st.scale = 1; })]
      : [btn("Во весь экран", "Высота = высота экрана игры", () => { st.scale = GH() / crop().h; }),
         btn("¾ экрана", "Высота = 75% экрана", () => { st.scale = GH() * 0.75 / crop().h; }),
         btn("100%", "Исходный размер", () => { st.scale = 1; })];
  const side = h("div", { class: "ie-side" },
    h("div", { class: "ie-btns" }, undoBtn, redoBtn),
    h("div", { class: "field-label" }, "Обрезка"),
    h("p", { class: "hint" }, kind === "icon" ? "Рамка квадратная: выберите, какая часть картинки станет иконкой." : "Тяните рамку или её уголки прямо на картинке."),
    h("div", { class: "ie-btns" },
      btn("✂ Пустые края", "Обрезать прозрачные поля вокруг", () => {
        const b = opaqueBox(base); if (!b) return toast("Картинка полностью прозрачная", true);
        st.crop = b;
      }),
      kind === "bg" ? h("label", { class: "chk ie-lock", title: "Рамка всегда с пропорциями экрана игры" },
        h("input", { type: "checkbox", checked: !!st.lockAspect, onchange: e => commit(() => {
          st.lockAspect = e.target.checked; if (st.lockAspect) st.crop = centeredCrop(GW() / GH()); }) }), "пропорции экрана") : null,
      kind === "icon" ? h("label", { class: "chk ie-lock", title: "Вся картинка целиком, по краям — прозрачные поля" },
        h("input", { type: "checkbox", checked: st.square, onchange: e => commit(() => {
          st.square = e.target.checked; st.crop = st.square ? null : centeredCrop(1); }) }), "целиком, с полями") : null,
      btn("Сбросить", "Вернуть картинку целиком", () => { st.crop = kind === "icon" && !st.square ? centeredCrop(1) : null; })),
    h("div", { class: "field-label" }, "Поворот и разворот"),
    h("div", { class: "ie-btns" },
      h("button", { class: "mini", title: "Повернуть на 90° против часовой", onclick: () => rotate(-90) }, "⟲ 90°"),
      h("button", { class: "mini", title: "Повернуть на 90° по часовой", onclick: () => rotate(90) }, "⟳ 90°"),
      btn("⇋ Отразить", "Зеркально по горизонтали — персонаж посмотрит в другую сторону", () => { st.flip = !st.flip; })),
    h("div", { class: "field-label" }, "Размер"),
    h("div", { class: "row" }, range, pct, h("span", { class: "muted fixed" }, "%")),
    h("div", { class: "row" }, h("span", { class: "muted fixed" }, "высота"), outH, h("span", { class: "muted fixed" }, "px")),
    h("div", { class: "ie-btns" }, ...sizeBtns),
    h("div", { class: "field-label" }, "Цвет"),
    colorRow("bright", "Яркость"), colorRow("contrast", "Контраст"), colorRow("sat", "Насыщенность"),
    h("div", { class: "ie-btns" }, btn("Сбросить цвет", "Вернуть исходные цвета", () => { st.bright = st.contrast = st.sat = 100; })),
    sizeInfo,
    others.length ? h("label", { class: "chk ie-all", title: "Чтобы эмоции одного персонажа совпадали по размеру и положению" }, allChk,
      h("span", {}, `Сделать так же со всеми спрайтами персонажа (${others.length + 1})`)) : null,
    others.length ? h("p", { class: "hint ie-all-hint" }) : null);

  // спрайты того же размера получат ту же рамку; другого — всё, кроме рамки
  (async () => {
    for (const o of others) { try { const oi = await loadImg(freshUrl(o.rel)); sameSize.push({ o, oi, same: oi.naturalWidth === img.naturalWidth && oi.naturalHeight === img.naturalHeight }); } catch {} }
    const hint = side.querySelector(".ie-all-hint");
    if (hint) { const diff = sameSize.filter(x => !x.same).length;
      hint.textContent = diff ? `${diff} из них другого размера — к ним применится всё, кроме рамки обрезки.` : "Все спрайты одного размера — рамка, масштаб и цвет применятся одинаково."; }
  })();

  const isNoop = () => !st.crop && st.rot === 0 && Math.abs(st.scale - 1) < 0.001 && !st.flip && filterOf(st) === "none" && !opts.onSave;
  const saveBtn = h("button", { class: "primary", onclick: async () => {
    if (isNoop()) return closeModal();
    saveBtn.disabled = true; saveBtn.textContent = "Сохраняю…";
    try {
      if (opts.onSave) { await opts.onSave(renderEdit(img, st)); closeModal(); return; }
      await saveEdited(im.rel, renderEdit(img, st));
      let n = 1;
      if (allChk.checked) for (const { o, oi, same } of sameSize) {
        await saveEdited(o.rel, renderEdit(oi, { ...st, crop: same ? st.crop : null })); n++;
      }
      await loadAssets(); closeModal();
      if (currentView === "chars") renderChars(); else changed(false);
      toast(n > 1 ? `Сохранено картинок: ${n}. Старые версии — в папке vne_trash проекта` : "Сохранено. Старая версия — в папке vne_trash проекта");
    } catch (e) { toast(e.message, true); saveBtn.disabled = false; saveBtn.textContent = opts.saveText || "Сохранить"; }
  } }, opts.saveText || "Сохранить");

  const keys = e => {
    if (!$("#modalBox").contains(cv)) return removeEventListener("keydown", keys, true);
    if (!(e.ctrlKey || e.metaKey) || e.target.tagName === "INPUT" && e.target.type !== "range" && e.target.type !== "checkbox") return;
    const key = e.key.toLowerCase();
    if (key === "z" || key === "я") { e.preventDefault(); e.stopPropagation(); (e.shiftKey ? redoBtn : undoBtn).click(); }
    else if (key === "y" || key === "н") { e.preventDefault(); e.stopPropagation(); redoBtn.click(); }
  };
  addEventListener("keydown", keys, true);

  const title = { sprite: "Редактор картинки", bg: "Редактор фона", icon: "Иконка игры" }[kind];
  modal(
    h("h2", {}, title + " ", h("span", { class: "muted mono", style: "font-size:13px;font-weight:400" }, im.name || "")),
    h("div", { class: "ie-wrap" }, h("div", { class: "ie-stage" }, cv), side),
    h("div", { class: "actions" },
      h("span", { class: "muted", style: "margin-right:auto;font-size:12px" }, opts.note || "Старая версия сохранится в папке vne_trash проекта."),
      h("button", { onclick: closeModal }, "Отмена"), saveBtn));
  $("#modalBox").classList.add("wide");
  if (kind === "icon") { st.crop = null; st.scale = Math.min(1, 256 / Math.max(base.width, base.height)); }
  afterChange();
}
