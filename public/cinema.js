// ================= камера, фильтры сцены и видео =================

// что на экране перед командой: фон и спрайты (в пределах сцены)
function stageAt(s, idx) {
  let bg = null; const sp = new Map();
  for (const l of s.lines.slice(0, idx)) {
    if (l.type === "bg" && l.image) { bg = { image: l.image }; sp.clear(); }
    else if (l.type === "video" && l.kind === "bg" && l.file) { bg = { video: l.file }; sp.clear(); }
    else if (l.type === "show" && l.image) {
      const name = String(l.image).trim().toLowerCase().replace(/\s+/g, " "), tag = name.split(" ")[0], old = sp.get(tag);
      const at = l.at && l.at in PV_POS ? l.at : null;
      sp.set(tag, { name, pos: at ? PV_POS[at] : old ? old.pos : 50, mid: at ? at === "truecenter" : !!(old && old.mid) });
    } else if (l.type === "hide" && l.image) sp.delete(String(l.image).trim().toLowerCase().split(/\s+/)[0]);
    else if (l.type === "say" && l.expr) { const c = P.characters.find(x => x.id === l.char), o = c && sp.get(c.image); if (o) o.name = `${c.image} ${l.expr}`.toLowerCase(); }
  }
  return { bg, sprites: [...sp.entries()] };
}
// уменьшенная сцена; onReady — когда у спрайтов известны размеры
function miniScene(s, idx, onReady) {
  const st = stageAt(s, idx), box = h("div", { class: "cam-scene" }), bg = h("div", { class: "cam-bg" });
  const col = st.bg && st.bg.image && VNGen.bgColor(st.bg.image), url = st.bg && st.bg.image && !col ? pvImg(st.bg.image) : null;
  if (col) bg.style.background = col; else if (url) bg.style.background = `#000 url("${url}") center/cover`;
  if (st.bg && st.bg.video) bg.append(h("video", { src: assetUrl(st.bg.video), muted: true, preload: "metadata" }));
  box.append(bg);
  for (const [tag, o] of st.sprites) {
    const u = pvImg(o.name) || (assets.images.find(i => i.name.split(" ")[0] === tag) || {}).name; if (!u) continue;
    const im = h("img", { src: u.startsWith("/api") ? u : pvImg(u), draggable: "false", style: `left:${o.pos}%` });
    im.onload = () => { o.h = im.naturalHeight / GH(); o.w = im.naturalWidth / GW(); im.style.height = Math.min(100, o.h * 100) + "%"; if (o.mid) im.style.bottom = (1 - Math.min(1, o.h)) * 50 + "%"; onReady && onReady(); };
    box.append(im);
  }
  return { box, st };
}

// ---------- «Камера» ----------
function camBody(l, idx, s) {
  const k = l.kind || "move";
  const seg = (key, list, def) => h("div", { class: "seg wrap" }, ...list.map(([v, t]) => h("button", { class: (l[key] ?? def) === v ? "on" : "", onclick: () => { l[key] = v; changed(true); } }, t)));
  const time = [h("div", { class: "row" }, h("span", { class: "fixed muted" }, "За сколько секунд"), inp(l, "dur", { type: "number", min: "0", step: "0.5", class: "stat-val", placeholder: "1.5" })),
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!l.wait, onchange: e => { l.wait = e.target.checked; changed(true); } }), "сначала доехать, потом продолжить сцену")];
  const top = seg("kind", [["move", "🔍 Навести"], ["reset", "↩ Вернуть"], ["sway", "〰 Покачивать"]], "move");
  if (k === "reset") return [top, ...time, h("div", { class: "stat-sum" }, "Камера плавно вернётся к обычному виду")];
  if (k === "sway") return [top, seg("power", [[0, "выключить"], [0.6, "слабо"], [1, "средне"], [2, "сильно"]], 1),
    h("div", { class: "stat-sum" }, Number(l.power ?? 1) ? "Сцена будет медленно покачиваться: лодка, поезд, съёмка с рук. Не остановится, пока не выключите" : "Покачивание остановится")];

  const frame = h("div", { class: "cam-frame" }), zoomIn = h("input", { type: "range", min: "1", max: "4", step: "0.05" }), zoomTx = h("b", { class: "fixed" });
  const faces = h("div", { class: "seg wrap" });
  const draw = () => {
    const c = VNGen.camOf(l);
    frame.style.cssText = `left:${(c.x - 0.5 / c.z) * 100}%;top:${(c.y - 0.5 / c.z) * 100}%;width:${100 / c.z}%;height:${100 / c.z}%`;
    zoomIn.value = c.z; zoomTx.textContent = "×" + c.z.toFixed(2).replace(/\.?0+$/, "");
  };
  const set = v => { const r = x => Math.round(x * 1000) / 1000, c = VNGen.camOf({ ...l, ...v }); Object.assign(l, { zoom: r(c.z), x: r(c.x), y: r(c.y) }); draw(); changed(false); };
  const { box, st } = miniScene(s, idx, () => {
    faces.innerHTML = "";
    for (const [tag, o] of st.sprites) {
      const c = P.characters.find(x => x.image === tag); if (!o.h || !c) continue;
      // лицо — та же рамка, что у портрета
      const f = VNGen.faceCrop(c), H = Math.min(1, o.h), W = o.w * H / o.h, topY = o.mid ? (1 - H) / 2 : 1 - H, side = f.s * W * GW() / GH();
      const x = o.pos / 100 - W / 2 + (f.x + f.s / 2) * W, y = topY + f.y * H + side / 2;
      faces.append(h("button", { onclick: () => set({ zoom: Math.min(3, 0.55 / side), x, y }) }, "🙂 " + c.name));
    }
    faces.append(h("button", { onclick: () => set({ zoom: 1, x: 0.5, y: 0.5 }) }, "вся сцена"));
  });
  faces.append(h("button", { onclick: () => set({ zoom: 1, x: 0.5, y: 0.5 }) }, "вся сцена"));
  const area = h("div", { class: "cam-area", style: `aspect-ratio:${GW()}/${GH()}` }, box, frame);
  if (!st.bg) area.append(h("div", { class: "cam-empty" }, "Фон задан в другой сцене"));
  zoomIn.oninput = () => set({ zoom: Number(zoomIn.value) });
  area.addEventListener("wheel", e => { if (!e.ctrlKey && !area.matches(":hover")) return; e.preventDefault(); set({ zoom: VNGen.camOf(l).z * (e.deltaY < 0 ? 1.1 : 1 / 1.1) }); }, { passive: false });
  area.addEventListener("pointerdown", e => {
    e.preventDefault(); area.setPointerCapture(e.pointerId);
    const r = area.getBoundingClientRect(), c = VNGen.camOf(l), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    const inside = Math.abs(px - c.x) < 0.5 / c.z && Math.abs(py - c.y) < 0.5 / c.z, dx = inside ? px - c.x : 0, dy = inside ? py - c.y : 0;
    const mv = ev => set({ x: (ev.clientX - r.left) / r.width - dx, y: (ev.clientY - r.top) / r.height - dy });
    mv(e); area.addEventListener("pointermove", mv);
    const up = () => { for (const [n, f] of [["pointermove", mv], ["pointerup", up], ["pointercancel", up]]) area.removeEventListener(n, f); };
    area.addEventListener("pointerup", up); area.addEventListener("pointercancel", up);
  });
  draw();
  return [top, h("div", { class: "muted", style: "font-size:12px" }, "Перетащите рамку — это увидит игрок:"), area,
    h("div", { class: "row" }, h("span", { class: "fixed muted" }, "Приближение"), zoomIn, zoomTx), faces, ...time,
    h("div", { class: "row" }, h("span", { class: "fixed muted" }, "Движение"), seg("ease", [["ease", "мягкое"], ["lin", "ровное"]], "ease")),
    h("div", { class: "stat-sum" }, "Камера останется там до «Вернуть» или до следующей команды «Фон»")];
}

// ---------- «Фильтр» ----------
// матрица цвета из gen.js → фильтр CSS: в редакторе тот же цвет, что в игре
function cssFilter(l, onlyColor) {
  const f = VNGen.sceneFilter(l); if (!f) return "none";
  let r = "";
  if (f.m) {
    const id = "vneflt" + f.m.flat().map(v => Math.round(v * 1000)).join("_").replace(/-/g, "n");
    if (!document.getElementById(id)) {
      let svg = $("#vneFilters"); if (!svg) { document.body.append(h("div", { id: "vneFilters", style: "position:absolute;width:0;height:0;overflow:hidden" })); svg = $("#vneFilters"); }
      svg.insertAdjacentHTML("beforeend", `<svg width="0" height="0"><filter id="${id}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${f.m.map(q => `${q[0]} ${q[1]} ${q[2]} 0 ${q[3]}`).join(" ")} 0 0 0 1 0"/></filter></svg>`);
    }
    r = `url(#${id})`;
  }
  if (f.blur && !onlyColor) r += ` blur(${f.blur * 100 / 1280}cqw)`;
  return r || "none";
}
function filterBody(l, idx, s) {
  const k = l.kind || "sepia", all = l.scope !== "bg";
  const tiles = h("div", { class: "flt-tiles" }, ...VNGen.FILTERS.map(([v, t]) => {
    const { box } = miniScene(s, idx);
    const spec = { ...l, kind: v }, css = cssFilter(spec);
    if (v !== "none") { if (all) box.style.filter = css; else box.firstChild.style.filter = css; }
    return h("button", { class: k === v ? "on" : "", onclick: () => { l.kind = v; changed(true); } }, h("div", { class: "cam-area", style: `aspect-ratio:${GW()}/${GH()}` }, box), h("span", {}, t));
  }));
  const pw = Math.max(5, Math.min(100, Number(l.power) || 100));
  return [tiles,
    k === "none" ? null : h("div", { class: "row" }, h("span", { class: "fixed muted" }, "Сила"),
      h("input", { type: "range", min: "10", max: "100", step: "5", value: String(pw), onchange: e => { l.power = Number(e.target.value); changed(true); } }), h("b", { class: "fixed" }, pw + "%"),
      k === "color" ? h("input", { type: "color", class: "fixed", title: "Цвет", value: l.color || "#ff9ecb", onchange: e => { l.color = e.target.value; changed(true); } }) : null),
    k === "none" ? null : h("div", { class: "row" }, h("span", { class: "fixed muted" }, "На что"), h("div", { class: "seg" }, ...[["all", "вся сцена"], ["bg", "только фон"]].map(([v, t]) =>
      h("button", { class: (l.scope || "all") === v ? "on" : "", onclick: () => { l.scope = v; changed(true); } }, t)))),
    h("div", { class: "row" }, h("span", { class: "fixed muted" }, "Сменить за"), inp(l, "dur", { type: "number", min: "0", step: "0.1", class: "stat-val", placeholder: "0.8" }), h("span", { class: "fixed muted" }, "с")),
    h("div", { class: "stat-sum" }, k === "none" ? "Сцена снова станет обычной" : "Останется и при смене фона — до «Убрать». Кнопки, текст и карты не меняются")];
}

// ---------- «Видео» ----------
const videoSize = n => n > 1048576 ? (n / 1048576).toFixed(1) + " МБ" : Math.max(1, Math.round(n / 1024)) + " КБ";
async function putVideo(blob, rel, overwrite) {
  let r;
  try { r = await fetch(`/api/upload-video?rel=${encodeURIComponent(rel)}${overwrite ? "&overwrite=1" : ""}`, { method: "POST", body: blob }); }
  catch { throw new Error("Нет связи с программой: проверьте, что BluePy.exe запущен"); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || "Ошибка загрузки"), { exists: r.status === 409 });
  return d.rel;
}
// mp4 → webm прямо в браузере: ролик проигрывается без звука для вас и записывается заново
async function toWebm(src, onProgress, ctl) {
  const mime = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
  const v = document.createElement("video");
  if (!mime || !(v.captureStream || v.mozCaptureStream)) throw new Error("Этот браузер не умеет преобразовывать видео. Откройте редактор в Chrome или Edge");
  v.src = src; v.preload = "auto"; v.playsInline = true;
  await new Promise((ok, bad) => { v.onloadeddata = ok; v.onerror = () => bad(new Error("Браузер не может открыть это видео. Сохраните его как обычный mp4 (H.264) и попробуйте снова")); });
  const ac = new AudioContext(); await ac.resume();
  const dest = ac.createMediaStreamDestination(); ac.createMediaElementSource(v).connect(dest);
  const parts = []; let rec = null;
  try {
    await v.play();
    const tracks = (v.captureStream ? v.captureStream() : v.mozCaptureStream()).getVideoTracks();
    if (!tracks.length) throw new Error("В файле нет изображения");
    const px = v.videoWidth * v.videoHeight;
    rec = new MediaRecorder(new MediaStream([tracks[0], ...dest.stream.getAudioTracks()]), { mimeType: mime, videoBitsPerSecond: Math.max(4e6, Math.min(16e6, px * 5)), audioBitsPerSecond: 160000 });
    rec.ondataavailable = e => e.data.size && parts.push(e.data);
    const stopped = new Promise(r => { rec.onstop = r; });
    rec.start(1000);
    await new Promise((ok, bad) => {
      const t = setInterval(() => {
        if (ctl.stop) { clearInterval(t); bad(new Error("stop")); }
        else if (v.ended) { clearInterval(t); ok(); }
        else { if (v.paused) v.play().catch(() => {}); onProgress(v.currentTime, v.duration); }
      }, 200);
    });
    rec.stop(); await stopped;
    return new Blob(parts, { type: "video/webm" });
  } finally { v.pause(); if (rec && rec.state !== "inactive") rec.stop(); v.removeAttribute("src"); v.load(); ac.close(); }
}
async function convertVideo(src, rel) {
  const ctl = {}, bar = h("div", { class: "vid-bar" }, h("i")), tx = h("p", { class: "muted" }, "Открываю видео…");
  modal(h("h2", {}, "🎬 Преобразую видео в webm"),
    h("p", { class: "hint" }, "Ren'Py не проигрывает mp4, поэтому редактор делает копию в webm. Это занимает столько же, сколько идёт ролик. Не закрывайте и не сворачивайте эту вкладку."),
    bar, tx, h("div", { class: "actions" }, h("button", { onclick: () => { ctl.stop = true; closeModal(); } }, "Отменить")));
  const fmt = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  try {
    const blob = await toWebm(src, (t, d) => { bar.firstChild.style.width = Math.min(100, t / d * 100) + "%"; tx.textContent = `${fmt(t)} из ${fmt(d)}`; if ($("#modal").classList.contains("hidden")) ctl.stop = true; }, ctl);
    tx.textContent = "Сохраняю…";
    await putVideo(blob, rel, true); closeModal(); return rel;
  } catch (e) { if (e.message !== "stop") { closeModal(); toast(e.message, true); } return null; }
}
async function pickVideo(l) {
  if (!status.projectOk) return toast("Сначала укажите проект Ren'Py в настройках", true);
  const [f] = await pickFiles(false, "video/*,.mkv,.avi,.ogv"); if (!f) return;
  const bad = VNGen.VIDEO_BAD.test(f.name), stem = imgWord(f.name.replace(/\.[^.]+$/, "")) || "video";
  const rel = `video/${stem}${bad ? ".webm" : extOf(f)}`;
  if (assets.video.some(a => a.rel.toLowerCase() === rel) && !confirm(`Видео «${rel}» уже есть в проекте. Заменить его?`)) return;
  if (bad) {
    const u = URL.createObjectURL(f), ok = await convertVideo(u, rel); URL.revokeObjectURL(u);
    if (!ok) return;
  } else {
    toast("Загружаю видео…");
    try { await putVideo(f, rel, true); } catch (e) { return toast(e.message, true); }
  }
  l.file = rel; await loadAssets(); changed(true); toast(`Видео добавлено: ${rel}`);
}
function videoBody(l) {
  const k = l.kind || "cut", a = assets.video.find(x => x.rel === l.file);
  const chk = (key, on, text, inv) => h("label", { class: "chk" }, h("input", { type: "checkbox", checked: on, onchange: e => { l[key] = inv ? !e.target.checked : e.target.checked; changed(true); } }), text);
  return [h("div", { class: "seg wrap" }, ...[["cut", "🎬 Ролик на весь экран"], ["bg", "🔁 Живой фон"]].map(([v, t]) => h("button", { class: k === v ? "on" : "", onclick: () => { l.kind = v; changed(true); } }, t))),
    h("div", { class: "row" }, h("select", { onchange: e => { l.file = e.target.value; changed(true); } },
      h("option", { value: "" }, assets.video.length ? "— выберите видео —" : "видео в проекте пока нет"),
      l.file && !a ? h("option", { value: l.file, selected: true }, l.file + " (файла нет)") : null,
      ...assets.video.map(x => h("option", { value: x.rel, selected: x.rel === l.file }, `${x.rel} · ${videoSize(x.size)}`))),
      h("button", { class: "fixed", onclick: () => pickVideo(l) }, "📁 Загрузить")),
    a ? h("video", { class: "vid-prev", src: assetUrl(a.rel), controls: true, preload: "metadata" }) : null,
    a && VNGen.VIDEO_BAD.test(a.rel) ? h("div", { class: "warn-note" }, "Ren'Py не проигрывает mp4. ", h("button", { class: "mini", onclick: async () => {
      const rel = await convertVideo(assetUrl(a.rel), a.rel.replace(/\.[^.]+$/, ".webm")); if (rel) { l.file = rel; await loadAssets(); changed(true); toast("Готово. Старый mp4 больше не нужен: его можно удалить в «Ресурсах»"); }
    } }, "Преобразовать в webm")) : null,
    ...(k === "cut" ? [chk("skip", l.skip !== false, "можно пропустить щелчком"), chk("keepMusic", !l.keepMusic, "остановить музыку на время ролика", true)] : [chk("sound", !!l.sound, "со звуком из видео")]),
    h("div", { class: "stat-sum" }, k === "bg" ? "Видео будет идти по кругу вместо фона — до следующей команды «Фон»"
      : l.skip === false ? "Ролик нельзя пропустить при первом просмотре, при повторном — можно" : "Сцена продолжится, когда ролик закончится или игрок щёлкнет")];
}

// ---------- в превью сцены ----------
function pvCamera(l) {
  const el = $pv(".pv-cam"), c = l && l.kind !== "reset" ? VNGen.camOf(l) : { z: 1, x: 0.5, y: 0.5, dur: l ? VNGen.camOf(l).dur : 0 };
  const d = PV.fast || !l ? 0 : c.dur, cl = v => Math.min(0, Math.max(1 - c.z, v));
  el.style.transition = d ? `transform ${d}s ${l.ease === "lin" ? "linear" : "ease-in-out"}` : "none";
  el.style.transform = `translate(${cl(0.5 - c.x * c.z) * 100}%,${cl(0.5 - c.y * c.z) * 100}%) scale(${c.z})`;
  return d;
}
function pvFilter(l) {
  PV.flt = l && l.kind !== "none" ? l : null;
  const css = l ? cssFilter(l) : "none", bg = l && l.scope === "bg", tr = PV.fast || !l ? "none" : `filter ${l.dur === "" || l.dur == null ? 0.8 : Number(l.dur)}s`;
  for (const [sel, on] of [[".pv-sway", !bg], [".pv-bgbox", bg]]) { const el = $pv(sel); el.style.transition = tr; el.style.filter = on ? css : "none"; }
}
function pvSway(p) { const el = $pv(".pv-sway"); el.classList.toggle("on", p > 0); el.style.setProperty("--p", p || 0); }
function pvBgVideo(rel, sound) {
  const box = $pv(".pv-bg"); box.innerHTML = "";
  if (!rel) return;
  const v = h("video", { src: assetUrl(rel), loop: true, muted: !sound }); v.muted = !sound; box.append(v); v.play().catch(() => {});
}
