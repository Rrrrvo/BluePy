// ================= портрет говорящего у окна диалога =================
// Своя картинка «face тег эмоция» важнее; иначе лицо вырезается из спрайта с текущей эмоцией.
function faceSrc(c, emo) {
  const tag = String(c?.image || "").trim().toLowerCase(); if (!tag) return null;
  const img = n => assets.images.find(i => i.name === n), e = String(emo || "").trim().toLowerCase();
  const own = (e && img(`face ${tag} ${e}`)) || img(`face ${tag}`);
  if (own) return { own: true, rel: own.rel };
  const list = charImages(c).filter(i => !liveFrameOf(i.emo));
  const f = list.find(i => i.emo === e) || list[0];
  return f ? { own: false, rel: f.rel } : null;
}
const FACE_IMG = "position:absolute;max-width:none;max-height:none;";
// квадрат с лицом, заполняет родителя
function faceImg(c, emo) {
  const src = faceSrc(c, emo); if (!src) return null;
  const k = VNGen.faceCrop(c);
  return h("img", { draggable: "false", src: assetUrl(src.rel), style: FACE_IMG + (src.own ? "left:0;top:0;width:100%;height:100%;object-fit:contain;object-position:50% 100%"
    : `left:0;top:0;width:${100 / k.s}%;transform:translate(${-k.x * 100}%,${-k.y * 100}%)`) });
}
// портрет на месте, как в игре; px — перевод пикселей игры в единицы превью
// сколько места у края занимает портрет; стандартное окно диалога само отодвигает от него текст (как gen.js)
function faceEdge() {
  const F = VNGen.uiConf(P, "face", VNGen.FACE_DEFAULTS);
  if (!F.enabled) return { left: 0, right: 0 };
  const e = (Number(F.size) || 230) + (F.look === "box" ? 2 * Math.max(0, Number(F.border) || 0) : 0) + (Number(F.x) || 0);
  return F.side === "right" ? { left: 0, right: e } : { left: e, right: 0 };
}
function faceRoom(S) {
  const e = faceEdge(), W = GW();
  if (e.left) {
    const dx = Math.max(0, e.left + Math.floor(W / 320) - Math.min(S.textX, S.nameX));
    S.nameX += dx; S.textX += dx; S.textW = Math.max(200, Math.min(S.textW, W - Math.floor(W / 32) - S.textX));
  } else if (e.right) S.textW = Math.max(200, Math.min(S.textW, W - e.right - S.textX - Math.floor(W / 128)));
  return S;
}
function faceBox(c, emo, px) {
  const F = VNGen.uiConf(P, "face", VNGen.FACE_DEFAULTS);
  if (!F.enabled || !c || c.face?.off) return null;
  const im = faceImg(c, emo); if (!im) return null;
  const S = Number(F.size) || 230, b = F.look === "box" ? Math.max(0, Number(F.border) || 0) : 0;
  return h("div", { class: "face-box", style: `width:${px(S + 2 * b)};height:${px(S + 2 * b)};${F.side === "right" ? "right" : "left"}:${px(F.x)};bottom:${px(F.y)};` +
    (F.look === "box" ? `background:${hexAlpha(F.bg, F.alpha)};border:${px(b)} solid ${F.borderColor};` : "") },
    h("div", { class: "face-in", style: F.flip ? "transform:scaleX(-1)" : "" }, im));
}

// где на спрайте лицо: ищем непрозрачную фигуру и берём квадрат у её верха
async function guessFace(rel) {
  const im = new Image(); im.src = assetUrl(rel); await im.decode();
  const k = Math.min(1, 240 / Math.max(im.naturalWidth, im.naturalHeight));
  const w = Math.max(1, Math.round(im.naturalWidth * k)), hh = Math.max(1, Math.round(im.naturalHeight * k));
  const cv = document.createElement("canvas"); cv.width = w; cv.height = hh;
  const g = cv.getContext("2d", { willReadFrequently: true }); g.drawImage(im, 0, 0, w, hh);
  const d = g.getImageData(0, 0, w, hh).data, solid = (x, y) => d[(y * w + x) * 4 + 3] > 60;
  let x0 = w, x1 = -1, y0 = hh, y1 = -1;
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) if (solid(x, y)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return { x: 0.2, y: 0, s: 0.6 };
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  // фигура в полный рост — голова мала; по пояс — велика
  const side = Math.min(w, hh, Math.max(bh * Math.max(0.24, Math.min(0.5, 0.6 - 0.12 * bh / bw)), 8));
  let sum = 0, n = 0;
  for (let y = y0; y < y0 + side * 0.6 && y < hh; y++) for (let x = x0; x <= x1; x++) if (solid(x, y)) { sum += x; n++; }
  const cx = n ? sum / n : (x0 + x1) / 2, r = v => Math.round(v * 1000) / 1000;
  return { x: r(Math.max(0, Math.min(w - side, cx - side / 2)) / w), y: r(Math.max(0, Math.min(hh - side, y0 - side * 0.04)) / hh), s: r(side / w) };
}
// персонажам без настроенной рамки подбираем её сами
let facesBusy = false;
async function autoFaces() {
  if (facesBusy || !P?.ui?.face?.enabled || !status.projectOk) return;
  facesBusy = true;
  let n = 0;
  try {
    for (const c of P.characters) {
      if (c.face?.off || c.face?.s) continue;
      const f = charImages(c).find(i => !liveFrameOf(i.emo)); if (!f) continue;
      try { c.face = { ...(c.face || {}), ...await guessFace(f.rel) }; n++; } catch {}
    }
  } finally { facesBusy = false; }
  if (n) changed(true);
}

// ---------- «Интерфейс → Диалог и выбор» ----------
function faceSection(redraw) {
  const F = cfgEdit("face", VNGen.FACE_DEFAULTS), a = cfgFields(F, redraw);
  const say = P.ui.say, k = GW() / 1280;
  // текст начинается под портретом? (стандартное окно отодвигает его само)
  const S = say;
  const winW = GW() * Math.max(20, Math.min(100, Number(say.enabled ? say.width : 100) || 100)) / 100, off = (GW() - winW) / 2;
  const full = (Number(F.size) || 230) + (F.look === "box" ? 2 * (Number(F.border) || 0) : 0) + (Number(F.x) || 0);
  const tx = off + Math.min(Number(S.textX) || 0, Number(S.nameX) || 0), tr = off + (Number(S.textX) || 0) + (Number(S.textW) || 0);
  const clash = F.enabled && say.enabled && (F.side === "right" ? tr > GW() - full : tx < full);
  return h("div", {},
    h("h2", {}, "Портрет говорящего"),
    a.on("enabled", "Показывать у окна диалога лицо того, кто говорит, с его текущей эмоцией", () => { if (F.enabled) { fitDefaults(F, VNGen.FACE_DEFAULTS); autoFaces(); } }),
    F.enabled ? h("div", { class: "cfg-block" },
      h("div", { class: "row" }, h("span", { class: "fixed muted" }, "Где"), a.seg("side", [["left", "слева"], ["right", "справа"]]),
        h("label", { class: "chk fixed" }, h("input", { type: "checkbox", checked: !!F.flip, onchange: e => { F.flip = e.target.checked; a.upd(true); } }), "отзеркалить")),
      h("div", { class: "row" }, h("span", { class: "fixed muted" }, "Когда"), a.seg("when", [["always", "всегда"], ["hidden", "только если спрайта нет на экране"]])),
      h("div", { class: "grid3" }, a.num("size", "Размер", 230, { min: "20" }), a.num("x", "Отступ от края", 5), a.num("y", "Отступ снизу", 0)),
      h("div", { class: "row" }, h("span", { class: "fixed muted" }, "Вид"), a.seg("look", [["none", "без рамки"], ["box", "в рамке"]])),
      F.look === "box" ? h("div", {}, a.bgAlpha("bg", "alpha", "Фон"), h("div", { class: "grid3" }, a.color("borderColor", "Цвет рамки"), a.num("border", "Толщина рамки", 3, { min: "0" }), h("span"))) : null,
      clash ? h("div", { class: "warn-note" }, "Портрет закрывает текст реплики. ",
        h("button", { class: "mini", onclick: () => {
          const gap = Math.round(20 * k), need = Math.round(full - off + gap);
          if (F.side === "right") say.textW = Math.max(100, Math.round(GW() - full - gap - off - (Number(say.textX) || 0)));
          else {
            const dx = need - Math.min(Number(say.textX) || 0, Number(say.nameX) || 0), right = Math.min(winW - gap, (Number(say.textX) || 0) + (Number(say.textW) || 0));
            say.textX = (Number(say.textX) || 0) + dx; say.nameX = (Number(say.nameX) || 0) + dx; say.textW = Math.max(100, Math.round(right - say.textX));
          }
          a.upd(true);
        } }, "Подвинуть текст")) : null,
      P.characters.length ? h("div", { class: "face-list" }, ...P.characters.map(c => h("button", { title: "Выбрать, какая часть спрайта — лицо", onclick: () => { charsState.sel = c.id; charsState.tab = "face"; setView("chars"); } },
        h("div", { class: "face-mini" }, c.face?.off ? h("span", {}, "выкл") : faceImg(c, "") || h("span", {}, "нет спрайта")), c.name || c.var))) : null,
      h("p", { class: "hint" }, "Лицо вырезается из спрайта. Нажмите на персонажа, чтобы поправить рамку или загрузить отдельные портреты.")) : null);
}

// ---------- «Персонажи → Портрет» ----------
function faceBlock(c) {
  const F = VNGen.uiConf(P, "face", VNGen.FACE_DEFAULTS);
  const tag = String(c.image || "").trim().toLowerCase();
  c.face ||= {};
  const box = h("div", {}, h("h3", {}, "Портрет у окна диалога"));
  if (!F.enabled) {
    box.append(h("p", { class: "hint" }, "Когда персонаж говорит, рядом с репликой видно его лицо с текущей эмоцией. Включается сразу для всей игры."),
      h("button", { class: "primary", onclick: () => { const f = cfgEdit("face", VNGen.FACE_DEFAULTS); f.enabled = true; fitDefaults(f, VNGen.FACE_DEFAULTS); changed(true); autoFaces(); } }, "Включить портреты"));
    return box;
  }
  box.append(h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !c.face.off, onchange: e => { c.face.off = !e.target.checked; changed(true); autoFaces(); } }), "Показывать портрет этого персонажа"));
  if (c.face.off) return box;
  const list = charImages(c).filter(i => !liveFrameOf(i.emo));
  if (list.length) {
    const base = list.find(i => i.emo === charsState.preview) || list[0];
    const prev = h("div", { class: "face-prev" });
    const img = h("img", { src: assetUrl(base.rel), draggable: "false" }), sq = h("div", { class: "face-sq" });
    const area = h("div", { class: "face-area" }, img, sq);
    const size = h("input", { type: "range", min: "5", max: "100", step: "0.5" });
    // квадрат не выходит за картинку: сторона в долях ширины, высота — по пропорциям спрайта
    const draw = () => {
      const k = VNGen.faceCrop(c), ar = (img.naturalWidth || 1) / (img.naturalHeight || 1), s = Math.min(k.s, 1 / ar);
      sq.style.cssText = `left:${Math.min(k.x, 1 - s) * 100}%;top:${Math.min(k.y, 1 - s * ar) * 100}%;width:${s * 100}%;height:${s * ar * 100}%`;
      size.value = s * 100;
      prev.innerHTML = ""; const f = faceImg(c, base.emo); if (f) prev.append(f);
    };
    const set = (x, y, s) => {
      const ar = img.naturalWidth / img.naturalHeight, r = v => Math.round(v * 1000) / 1000;
      s = Math.max(0.05, Math.min(1, 1 / ar, s));
      Object.assign(c.face, { s: r(s), x: r(Math.max(0, Math.min(1 - s, x))), y: r(Math.max(0, Math.min(1 - s * ar, y))) });
      draw(); changed(false);
    };
    size.oninput = () => { const k = VNGen.faceCrop(c), s = size.value / 100, ar = img.naturalWidth / img.naturalHeight; set(k.x + (k.s - s) / 2, k.y + (k.s - s) * ar / 2, s); };
    area.addEventListener("pointerdown", e => {
      e.preventDefault(); area.setPointerCapture(e.pointerId);
      const r = area.getBoundingClientRect(), k = VNGen.faceCrop(c), ar = img.naturalWidth / img.naturalHeight;
      const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      const inside = px >= k.x && px <= k.x + k.s && py >= k.y && py <= k.y + k.s * ar;
      const dx = inside ? px - k.x : k.s / 2, dy = inside ? py - k.y : k.s * ar / 2;
      const mv = ev => set((ev.clientX - r.left) / r.width - dx, (ev.clientY - r.top) / r.height - dy, VNGen.faceCrop(c).s);
      mv(e); area.addEventListener("pointermove", mv);
      const up = () => { area.removeEventListener("pointermove", mv); area.removeEventListener("pointerup", up); area.removeEventListener("pointercancel", up); };
      area.addEventListener("pointerup", up); area.addEventListener("pointercancel", up);
    });
    img.onload = draw; if (img.complete && img.naturalWidth) draw();
    box.append(h("div", { class: "face-edit" }, area, h("div", { class: "face-side" },
      h("div", { class: "field-label" }, "Так будет в игре"), prev,
      h("label", {}, "Размер рамки", size),
      h("button", { onclick: async () => { try { Object.assign(c.face, await guessFace(base.rel)); } catch { return toast("Картинка не читается", true); } draw(); changed(false); } }, "Подобрать само"),
      h("p", { class: "hint" }, "Перетащите рамку на лицо. Она одна на все эмоции и наряды, поэтому спрайты персонажа должны быть одного размера."))));
  } else box.append(h("p", { class: "hint" }, tag ? "У персонажа пока нет спрайтов. Загрузите их на вкладке «Спрайты» или добавьте отдельный портрет ниже." : "Сначала задайте «Тег картинок»."));
  if (!NAME_RE.test(tag)) return box;

  // свои портреты по эмоциям
  const own = e => assets.images.find(i => i.name === `face ${tag}${e ? " " + e : ""}`);
  const emos = [...new Set(["", ...list.map(i => i.emo), ...assets.images.filter(i => i.name.startsWith(`face ${tag} `)).map(i => i.name.slice(tag.length + 6))])];
  const upload = async e => {
    if (!status.projectOk) return toast("Сначала укажите проект Ren'Py в настройках", true);
    const [f] = await pickFiles(false); if (!f) return;
    const cur = own(e), rel = `images/${tag}/face ${tag}${e ? " " + e : ""}${extOf(f)}`;
    try { if (cur && cur.rel !== rel) await api("/api/trash-asset", { rel: cur.rel }); await uploadFile(f, rel, true); await loadAssets(); renderChars(); } catch (err) { toast(err.message, true); }
  };
  box.append(h("details", { class: "newproj", open: emos.some(own) }, h("summary", {}, "Отдельные портреты вместо вырезанных"),
    h("p", { class: "hint" }, "Для эмоции без своей картинки берётся «основной» портрет, а если нет и его — лицо со спрайта."),
    h("div", { class: "face-list" }, ...emos.map(e => { const f = own(e); return h("div", { class: "face-own" },
      h("div", { class: "face-mini" + (f ? "" : " ghost"), title: f ? "Заменить" : "Загрузить", onclick: () => upload(e) }, faceImg(c, e) || h("span", {}, "+")),
      h("div", { class: "mono" }, e || "основной"),
      h("div", { class: "row" }, h("button", { class: "mini", onclick: () => upload(e) }, f ? "Заменить" : "Загрузить"),
        f ? h("button", { class: "mini danger fixed", title: "Убрать в корзину проекта", onclick: async () => {
          if (!confirm(`Убрать портрет «${f.name}» в корзину проекта?`)) return;
          const r = await api("/api/trash-asset", { rel: f.rel }); if (!r.ok) return toast(r.data.error, true);
          await loadAssets(); renderChars();
        } }, "✕") : null)); }))));
  return box;
}
