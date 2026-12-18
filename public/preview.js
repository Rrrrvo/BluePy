"use strict";
// ================= превью сцены прямо в редакторе =================
// Приблизительный проигрыватель: фон, спрайты, реплики, выбор, эффекты и звук.
// Логику (статы, предметы, время) не считает — показывает заметкой и идёт дальше.

const PV = { root: null, sceneId: null, idx: 0, vars: {}, outfit: {}, sprites: new Map(), music: null, ambient: null, voice: null, waiting: null, history: [] };

const pvImg = name => {
  const a = assets.images.find(i => i.name === String(name || "").trim().toLowerCase().replace(/\s+/g, " "));
  return a ? assetUrl(a.rel) : null;
};
const PV_POS = { left: 20, center: 50, right: 80, truecenter: 50, offscreenleft: -20, offscreenright: 120 };

function pvFill(t) {
  return String(t ?? "").replace(/\[(\w+)\]/g, (m, n) => n in PV.vars ? PV.vars[n] : m);
}
function pvInitVars() {
  const v = {};
  for (const x of P.variables || []) if (x.name) v[x.name] = String(x.value ?? "").replace(/^["']|["']$/g, "");
  for (const s of P.stats || []) v[s.var] = s.value ?? 0;
  for (const s of P.scenes) for (const l of s.lines) if (l.type === "input" && l.var && !(l.var in v)) v[l.var] = l.def || "";
  v.vne_day = calendarOf().startDay || 1;
  PV.vars = v;
}

function openScenePreview(sceneId) {
  closeScenePreview();
  pvInitVars();
  const stage = h("div", { class: "pv-stage" },
    h("div", { class: "pv-bg" }), h("div", { class: "pv-sprites" }), h("div", { class: "pv-fx" }),
    h("div", { class: "pv-notes" }), h("div", { class: "pv-ui" }));
  const bar = h("div", { class: "pv-bar" },
    h("b", { class: "pv-title" }),
    h("span", { class: "pv-step muted" }),
    h("div", { class: "spacer" }),
    h("button", { title: "Шаг назад", onclick: () => pvBack() }, "⟵"),
    h("button", { title: "С начала сцены", onclick: () => pvStart(PV.sceneId) }, "⟲ сначала"),
    h("button", { title: "Закрыть (Esc)", onclick: closeScenePreview }, "✕"));
  PV.root = h("div", { class: "pv-overlay", onclick: e => { if (e.target === PV.root) closeScenePreview(); } },
    h("div", { class: "pv-box" }, bar, stage,
      h("div", { class: "pv-hint muted" }, "Клик или пробел — дальше · ← — назад · Esc — закрыть. Превью приблизительное: точный вид — в игре.")));
  stage.addEventListener("click", e => { if (!e.target.closest("button, input")) pvAdvance(); });
  document.body.append(PV.root);
  window.addEventListener("keydown", pvKeys, true);
  pvStart(sceneId);
}
function closeScenePreview() {
  if (!PV.root) return;
  PV.root.remove(); PV.root = null;
  window.removeEventListener("keydown", pvKeys, true);
  for (const k of ["music", "ambient", "voice"]) { if (PV[k]) PV[k].pause(); PV[k] = null; }
}
function pvKeys(e) {
  if (!PV.root) return;
  if (e.target.tagName === "INPUT") { if (e.key === "Escape") { e.stopImmediatePropagation(); closeScenePreview(); } return; }
  e.stopImmediatePropagation();
  if (e.key === "Escape") { e.preventDefault(); closeScenePreview(); }
  else if (e.key === " " || e.key === "Enter" || e.key === "ArrowRight") { e.preventDefault(); pvAdvance(); }
  else if (e.key === "ArrowLeft" || e.key === "Backspace") { e.preventDefault(); pvBack(); }
}
const $pv = sel => PV.root.querySelector(sel);

function pvStart(sceneId, keepState) {
  const s = scene(sceneId);
  if (!s) return;
  PV.sceneId = sceneId; PV.idx = 0;
  if (!keepState) {
    PV.sprites.clear(); PV.history = []; PV.outfit = {};
    $pv(".pv-bg").style.cssText = "background:#000";
    $pv(".pv-sprites").innerHTML = "";
  }
  $pv(".pv-title").textContent = s.title || "(без названия)";
  pvRun();
}
// для шага назад: переигрываем сцену с начала до нужной команды без задержек
function pvBack() {
  const prev = PV.history.pop();
  if (!prev) return;
  const target = prev;
  const hist = PV.history.slice();
  pvStart(target.sceneId);
  PV.history = [];
  PV.fast = true;
  while (PV.idx < target.idx && PV.sceneId === target.sceneId) { if (!pvStep()) break; }
  PV.fast = false;
  PV.history = hist;
  pvRun();
}
function pvAdvance() {
  if (!PV.waiting) return;
  if (PV.waiting === "click") { PV.waiting = null; PV.idx++; pvRun(); }
}
function pvRun() {
  // выполняем команды, пока не дойдём до той, что ждёт игрока
  let guard = 0;
  while (guard++ < 500) {
    const r = pvStep();
    if (!r) return;
    if (r === "wait") return;
  }
}
function pvNote(text, kind = "") {
  if (PV.fast) return;
  const n = h("div", { class: "pv-note " + kind }, text);
  $pv(".pv-notes").append(n);
  setTimeout(() => n.classList.add("out"), 2200);
  setTimeout(() => n.remove(), 2700);
}
function pvUi(...nodes) { const ui = $pv(".pv-ui"); ui.innerHTML = ""; ui.append(...nodes.filter(Boolean)); }
function pvAnim(el, cls) {
  if (PV.fast || !cls) return;
  el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), 1200);
}
function pvAudio(kind, file, loop) {
  if (PV.fast) return;
  if (PV[kind]) { PV[kind].pause(); PV[kind] = null; }
  if (!file) return;
  const a = new Audio(assetUrl(file)); a.loop = !!loop; a.volume = kind === "ambient" ? 0.6 : 0.8;
  a.play().catch(() => {});
  PV[kind] = a;
}
function pvGo(targetId, note) {
  if (!targetId || !scene(targetId)) { pvEnd(note || "Переход никуда не ведёт"); return false; }
  if (note) pvNote(note, "go");
  pvStart(targetId, true);
  return false;
}
function pvEnd(text) {
  pvUi(h("div", { class: "pv-end" }, h("div", {}, text || "Конец сцены"),
    h("button", { onclick: () => pvStart(PV.sceneId) }, "⟲ сначала")));
  PV.waiting = "end";
}

function pvShowSprite(image, at, trans) {
  const name = String(image || "").trim().toLowerCase().replace(/\s+/g, " ");
  const tag = name.split(" ")[0];
  const box = $pv(".pv-sprites");
  let sp = PV.sprites.get(tag);
  const o = PV.outfit[tag], rest = name.slice(tag.length);
  const url = (o && pvImg(tag + "_" + o + rest)) || pvImg(name);
  if (!sp) {
    sp = { el: h("div", { class: "pv-sprite" }, h("img")), pos: 50 };
    PV.sprites.set(tag, sp); box.append(sp.el);
  }
  sp.name = name;
  if (at && at in PV_POS) sp.pos = PV_POS[at];
  sp.el.style.left = sp.pos + "%";
  const img = sp.el.firstChild;
  if (url) {
    // как в Ren'Py: спрайт в родном размере относительно экрана игры (высота 720)
    img.onload = () => { sp.el.style.height = Math.min(100, img.naturalHeight / GH() * 100) + "%"; };
    img.src = url; img.alt = ""; sp.el.classList.remove("missing");
  }
  else { img.removeAttribute("src"); sp.el.classList.add("missing"); sp.el.dataset.name = name; }
  const anim = { dissolve: "pv-in-fade", fade: "pv-in-fade", easeinleft: "pv-in-left", moveinleft: "pv-in-left", easeinright: "pv-in-right",
    moveinright: "pv-in-right", easeinbottom: "pv-in-bottom", moveinbottom: "pv-in-bottom", zoomin: "pv-in-zoom" }[trans];
  pvAnim(sp.el, anim || (trans ? "pv-in-fade" : ""));
}
function pvHideSprite(image, trans) {
  const tag = String(image || "").trim().toLowerCase().split(/\s+/)[0];
  const sp = PV.sprites.get(tag);
  if (!sp) return;
  PV.sprites.delete(tag);
  const anim = { dissolve: "pv-out-fade", fade: "pv-out-fade", easeoutleft: "pv-out-left", moveoutleft: "pv-out-left", easeoutright: "pv-out-right",
    moveoutright: "pv-out-right", zoomout: "pv-out-zoom" }[trans];
  if (PV.fast || !trans) sp.el.remove();
  else { sp.el.classList.add(anim || "pv-out-fade"); setTimeout(() => sp.el.remove(), 600); }
}

// оформление окна диалога и кнопок выбора — как в «Интерфейсе»
const pvPx = v => `${(Number(v) || 0) * 100 / GW()}cqw`;
const pvHexA = (c, a) => (c || "#000000") + Math.round((Number(a) || 0) * 2.55).toString(16).padStart(2, "0");
function pvSayBox(ch, text, isPrompt) {
  const say = VNGen.uiConf(P, "say", VNGen.SAY_DEFAULTS);
  const f = P.ui.fonts || {};
  const font = rel => rel && typeof cssFont === "function" ? `font-family:${cssFont(rel)};` : "";
  if (!say.enabled) {
    return h("div", { class: "pv-say" },
      ch ? h("div", { class: "pv-name", style: `color:${ch.color || "#fff"};${font(f.name?.file)}` }, pvFill(ch.name)) : null,
      h("div", { class: "pv-text" + (ch || isPrompt ? "" : " narr"), style: font(f.text?.file) }, text),
      isPrompt ? null : h("div", { class: "pv-ctc" }, "▼"));
  }
  const w = Math.max(20, Math.min(100, Number(say.width) || 100));
  let bg = "transparent";
  if (say.look === "color") bg = pvHexA(say.bg, say.alpha);
  else if (say.look === "image") { const u = pvImg(say.image); bg = u ? `url("${u}") center/100% 100%` : "#0008"; }
  else bg = "#000000a8";
  return h("div", { class: "pv-say2", style: `height:${pvPx(say.height || 185)};width:${w}%;left:${(100 - w) / 2}%;bottom:${pvPx(say.bottom)};background:${bg}` },
    ch ? h("div", { class: "pv-name2", style: `left:${pvPx(say.nameX)};top:${pvPx(say.nameY)};font-size:${pvPx(say.nameSize || 30)};color:${ch.color || "#fff"};${font(f.name?.file)}` +
      (say.nameBg ? `background:${pvHexA(say.nameBg, say.nameAlpha)};padding:${pvPx(4)} ${pvPx(14)};` : "") }, pvFill(ch.name)) : null,
    h("div", { class: "pv-text2" + (ch || isPrompt ? "" : " narr"), style: `left:${pvPx(say.textX)};top:${pvPx(say.textY)};width:${pvPx(say.textW)};font-size:${pvPx(say.textSize || 22)};color:${say.textColor || "#fff"};${font(f.text?.file)}` }, text),
    isPrompt ? null : h("div", { class: "pv-ctc" }, "▼"));
}
function pvChoiceStyle() {
  const ch = VNGen.uiConf(P, "choice", VNGen.CHOICE_DEFAULTS);
  if (!ch.enabled) return null;
  const x = { left: "10%", right: "90%" }[ch.align] || "50%";
  let bg = pvHexA(ch.bg, ch.alpha), hov = pvHexA(ch.hover, ch.hoverAlpha);
  if (ch.look === "image") {
    const u = pvImg(ch.image), hu = pvImg(ch.hoverImage || ch.image);
    bg = u ? `url("${u}") center/100% 100%` : "#0008"; hov = hu ? `url("${hu}") center/100% 100%` : bg;
  }
  return { box: `left:${x};top:${pvPx(ch.y || 270)};gap:${pvPx(ch.spacing)}`,
    btn: `width:${pvPx(ch.width || 790)};padding:${pvPx(ch.padY)} 0;font-size:${pvPx(ch.textSize || 22)};--bg:${bg};--hov:${hov};--c:${ch.color};--hc:${ch.hoverColor}` };
}

// выполнить текущую команду; вернуть "wait" (ждём игрока), true (дальше) или false (стоп)
function pvStep() {
  const s = scene(PV.sceneId);
  const total = s.lines.length;
  if (PV.idx >= total) { pvEnd(); return false; }
  const l = s.lines[PV.idx];
  if (!PV.fast) {
    $pv(".pv-step").textContent = `команда ${PV.idx + 1} из ${total}: ${TYPES[l.type] || l.type}`;
    pvUi();
  }
  const next = () => { PV.idx++; return true; };
  const wait = () => {
    PV.history.push({ sceneId: PV.sceneId, idx: PV.idx });
    PV.waiting = "click";
    if (PV.fast) { PV.waiting = null; PV.idx++; return true; }
    return "wait";
  };
  switch (l.type) {
    case "say": {
      const ch = P.characters.find(c => c.id === l.char);
      if (ch && ch.image && l.expr && PV.sprites.has(ch.image)) pvShowSprite(ch.image + " " + l.expr);
      if (!PV.fast) {
        pvUi(pvSayBox(ch, pvFill(l.text)));
        pvAudio("voice", l.voice || "", false);
      }
      return wait();
    }
    case "bg": {
      const col = VNGen.bgColor(l.image);
      const url = col ? null : pvImg(l.image);
      const bg = $pv(".pv-bg");
      bg.style.cssText = col ? `background:${col}` : url ? `background:#000 url("${url}") center/cover no-repeat` : "background:#222";
      bg.dataset.missing = !col && !url && l.image ? "нет картинки: " + l.image : "";
      for (const [, sp] of PV.sprites) sp.el.remove();
      PV.sprites.clear();
      if (l.transition) pvAnim(bg, "pv-in-fade");
      return next();
    }
    case "show": if (l.image) pvShowSprite(l.image, l.at, l.transition); return next();
    case "hide": if (l.image) pvHideSprite(l.image, l.transition); return next();
    case "music":
      if (l.action === "stop") { pvAudio("music", ""); pvNote("♪ музыка выключена"); }
      else { pvAudio("music", l.file, true); pvNote("♪ " + (l.file || "музыка")); }
      return next();
    case "ambient":
      if (l.action === "stop") { pvAudio("ambient", ""); pvNote("🌧 фоновый звук выключен"); }
      else { pvAudio("ambient", l.file, true); pvNote("🌧 " + (l.file || "фоновый звук")); }
      return next();
    case "sound":
      if (!PV.fast && l.file) new Audio(assetUrl(l.file)).play().catch(() => {});
      return next();
    case "fx": {
      const fx = $pv(".pv-fx"), stage = $pv(".pv-stage");
      const k = l.kind || "shake";
      if (k === "shake") pvAnim(stage, l.dir === "h" ? "pv-shake-h" : "pv-shake-v");
      else if (k === "flash" || k === "fade") {
        fx.style.setProperty("--c", l.color || (k === "flash" ? "#ffffff" : "#000000"));
        fx.style.setProperty("--d", (Number(l.dur) || (k === "flash" ? 0.6 : 1)) + "s");
        pvAnim(fx, k === "flash" ? "pv-flash" : "pv-fade");
      } else pvAnim($pv(".pv-sprites"), "pv-in-fade");
      return next();
    }
    case "pause":
      if (PV.fast) return next();
      if (Number(l.seconds) > 0) {
        PV.waiting = "timer";
        const sid = PV.sceneId, i = PV.idx;
        setTimeout(() => { if (PV.root && PV.sceneId === sid && PV.idx === i) { PV.waiting = null; PV.idx++; pvRun(); } }, Number(l.seconds) * 1000);
        return "wait";
      }
      return wait();
    case "choice": {
      if (PV.fast) { PV.history.push({ sceneId: PV.sceneId, idx: PV.idx }); return false; }
      PV.history.push({ sceneId: PV.sceneId, idx: PV.idx });
      PV.waiting = "choice";
      const cs = pvChoiceStyle();
      pvUi(l.prompt ? pvSayBox(null, pvFill(l.prompt), true) : null,
        h("div", { class: "pv-choices" + (cs ? " custom" : ""), style: cs?.box || "" }, ...(l.options || []).map(o => h("button", { style: cs?.btn || "", onclick: () => {
          PV.waiting = null;
          if (o.cond) pvNote("условие варианта в превью не проверяется: " + o.cond);
          if (o.target) pvGo(o.target, "→ " + (scene(o.target)?.title || ""));
          else { PV.idx++; pvRun(); }
        } }, pvFill(o.text) || "(пустой вариант)", o.cond ? h("small", {}, " ⚑") : null)),
          Number(l.timer) > 0 ? h("button", { class: "pv-timeout", onclick: () => {
            PV.waiting = null;
            const o = (l.options || [])[Number(l.timeout)];
            const t = l.timeout === "" || l.timeout == null || !o ? l.timeoutTo : o.target;
            pvNote(`⏱ не успел за ${l.timer} с` + (o ? ` — как «${o.text}»` : " — промолчал"));
            if (t) pvGo(t, "→ " + (scene(t)?.title || "")); else { PV.idx++; pvRun(); }
          } }, `⏱ ${l.timer} с — не успеть`) : null));
      return "wait";
    }
    case "if": {
      if (PV.fast) { PV.history.push({ sceneId: PV.sceneId, idx: PV.idx }); return false; }
      PV.history.push({ sceneId: PV.sceneId, idx: PV.idx });
      PV.waiting = "if";
      const go = t => { PV.waiting = null; if (t) pvGo(t, "→ " + (scene(t)?.title || "")); else { PV.idx++; pvRun(); } };
      pvUi(h("div", { class: "pv-cond" },
        h("div", {}, "Условие: ", h("b", {}, ifText(l))),
        h("div", { class: "muted" }, "В превью значения не считаются — выберите ветку:"),
        h("div", { class: "row" },
          h("button", { onclick: () => go(l.then) }, "✔ да → " + (scene(l.then)?.title || "дальше")),
          h("button", { onclick: () => go(l.else) }, "✘ иначе → " + (scene(l.else)?.title || "дальше")))));
      return "wait";
    }
    case "battle": {
      if (PV.fast) { PV.history.push({ sceneId: PV.sceneId, idx: PV.idx }); return false; }
      PV.history.push({ sceneId: PV.sceneId, idx: PV.idx });
      PV.waiting = "if";
      const foes = (l.foes || []).map(id => (P.battle?.enemies || []).find(e => e.id === id)).filter(Boolean);
      const res = r => {
        PV.waiting = null;
        if (r === "win") {
          const st = P.stats.find(x => x.id === l.winStat);
          if (st && Number(l.winVal)) { PV.vars[st.var] = (Number(PV.vars[st.var]) || 0) + Number(l.winVal); pvNote(`${st.name || st.var}: +${l.winVal} → ${PV.vars[st.var]}`, "stat"); }
          const it = P.items.find(x => x.id === l.winItem);
          if (it) pvNote(`Получено: ${it.name}`, "stat");
        }
        const t = r === "win" ? l.win : r === "flee" ? (l.fleeTo || l.lose) : l.lose;
        if (t) pvGo(t, "→ " + (scene(t)?.title || "")); else { PV.idx++; pvRun(); }
      };
      pvUi(h("div", { class: "pv-cond" },
        h("div", {}, "⚔ Бой: ", h("b", {}, foes.map(e => e.name).join(", ") || "враги не выбраны"), l.kind === "qte" ? " (на реакцию)" : " (пошаговый)"),
        h("div", { class: "muted" }, "В превью бой не играется (его видно в игре, кнопка ▶). Чем закончился?"),
        h("div", { class: "row" },
          h("button", { onclick: () => res("win") }, "✔ победа → " + (scene(l.win)?.title || "дальше")),
          h("button", { onclick: () => res("lose") }, "✘ поражение → " + (scene(l.lose)?.title || "дальше")),
          l.flee !== false ? h("button", { onclick: () => res("flee") }, "↩ побег → " + (scene(l.fleeTo || l.lose)?.title || "дальше")) : null)));
      return "wait";
    }
    case "game": {
      if (PV.fast) { PV.history.push({ sceneId: PV.sceneId, idx: PV.idx }); return false; }
      PV.history.push({ sceneId: PV.sceneId, idx: PV.idx });
      PV.waiting = "if";
      const res = won => {
        PV.waiting = null;
        if (won) {
          const st = P.stats.find(x => x.id === l.winStat);
          if (st && Number(l.winVal)) { PV.vars[st.var] = (Number(PV.vars[st.var]) || 0) + Number(l.winVal); pvNote(`${st.name || st.var}: +${l.winVal} → ${PV.vars[st.var]}`, "stat"); }
          const it = P.items.find(x => x.id === l.winItem);
          if (it) pvNote(`Получено: ${it.name}`, "stat");
        }
        const t = won ? l.win : l.lose;
        if (t) pvGo(t, "→ " + (scene(t)?.title || "")); else { PV.idx++; pvRun(); }
      };
      pvUi(h("div", { class: "pv-cond" },
        h("div", {}, "Мини-игра: ", h("b", {}, gameTitle(l)), l.title ? ` — «${l.title}»` : ""),
        h("div", { class: "muted" }, "В превью мини-игра не запускается (её видно в игре, кнопка ▶). Чем закончилась?"),
        h("div", { class: "row" },
          h("button", { onclick: () => res(true) }, "✔ победа → " + (scene(l.win)?.title || "дальше")),
          h("button", { onclick: () => res(false) }, "✘ проигрыш → " + (scene(l.lose)?.title || "дальше")))));
      return "wait";
    }
    case "jump":
      if (PV.fast) return false;
      PV.idx++;
      return pvGo(l.target, "→ " + (scene(l.target)?.title || "")) ;
    case "input": {
      if (PV.fast) return next();
      PV.history.push({ sceneId: PV.sceneId, idx: PV.idx });
      PV.waiting = "input";
      const field = h("input", { value: PV.vars[l.var] || l.def || "", maxlength: l.max || 20 });
      const ok = () => { PV.vars[l.var] = field.value.trim() || l.def || ""; PV.waiting = null; PV.idx++; pvRun(); };
      field.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); ok(); } });
      pvUi(h("div", { class: "pv-input" }, h("div", {}, pvFill(l.prompt || "Как вас зовут?")), field, h("button", { onclick: ok }, "Готово")));
      setTimeout(() => field.focus(), 0);
      return "wait";
    }
    case "credits": {
      const cr = P.ui.credits || {};
      if (!cr.enabled) { pvNote("титры выключены"); return next(); }
      if (PV.fast) return next();
      PV.history.push({ sceneId: PV.sceneId, idx: PV.idx });
      PV.waiting = "click";
      const t = Math.max(3, Number(cr.time) || 20);
      pvUi(h("div", { class: "pv-credits", style: `background:${cr.bg || "#000"}` },
        h("div", { class: "credits-mock", style: `animation-duration:${t}s;animation-iteration-count:1;animation-fill-mode:forwards` },
          ...VNGen.creditLines(cr.text).map(c => c.kind === "gap" ? h("div", { style: `height:${pvPx(40)}` })
            : h("div", { style: `font-size:${pvPx(c.kind === "head" ? Math.round((Number(cr.size) || 30) * 1.3) : Number(cr.size) || 30)};color:${c.kind === "head" ? cr.headColor || "#ffd27a" : cr.color || "#fff"}` }, c.text))),
        h("div", { class: "pv-ctc" }, "клик — пропустить")));
      if (cr.music) pvAudio("music", cr.music, false);
      return "wait";
    }
    case "end":
      if (!PV.fast) pvEnd("Конец ветки — в игре здесь выход в главное меню");
      return false;
    case "map": {
      const m = P.maps.find(x => x.id === l.map);
      if (!PV.fast) pvEnd(`Дальше игрок попадает на карту «${m?.name || "?"}» — в превью карта не показывается`);
      return false;
    }
    case "stat": {
      const st = P.stats.find(x => x.id === l.stat);
      if (st) {
        const v = Number(l.value) || 0, cur = Number(PV.vars[st.var]) || 0;
        PV.vars[st.var] = l.op === "-" ? cur - v : l.op === "=" ? v : cur + v;
        pvNote(`${st.name || st.var}: ${l.op === "=" ? "= " : l.op}${l.value} → ${PV.vars[st.var]}`, "stat");
      }
      return next();
    }
    case "item": {
      const it = P.items.find(x => x.id === l.item);
      if (it) pvNote(`${l.op === "take" ? "Забрали" : "Получено"}: ${it.name}${Number(l.n) > 1 ? " ×" + l.n : ""}`, "stat");
      return next();
    }
    case "quest": {
      const q = P.quests.find(x => x.id === l.quest);
      if (q) pvNote(`${{ active: "Новое задание", done: "Задание выполнено", failed: "Задание провалено" }[l.state || "active"]}: ${q.name}`, "stat");
      return next();
    }
    case "note": {
      const x = P.notes.find(y => y.id === l.note);
      if (x) pvNote(`${l.op === "remove" ? "Вычеркнуто из блокнота" : "📓 В блокноте"}: ${x.title}`, "stat");
      return next();
    }
    case "time": pvNote("🕐 время идёт"); return next();
    case "shop": { const sh = P.shops.find(x => x.id === l.shop); pvNote(`🛒 открывается магазин «${sh?.name || "?"}»`); return next(); }
    case "hud": pvNote(l.visible === false ? "HUD скрыт" : "HUD показан"); return next();
    case "set": if (l.code) pvNote("$ " + l.code); return next();
    case "raw": pvNote("код Ren'Py пропущен"); return next();
    case "phone": {
      const c = (P.phone?.contacts || []).find(x => x.id === l.contact);
      const nm = c ? phoneContactName(c) : "?";
      if (l.mode === "notify") { pvNote(`📱 новое сообщение — ${nm}`, "stat"); return next(); }
      if (PV.fast) { PV.history.push({ sceneId: PV.sceneId, idx: PV.idx }); return false; }
      PV.history.push({ sceneId: PV.sceneId, idx: PV.idx });
      PV.waiting = "phone";
      const reps = (l.replies || []).filter(r => r.text);
      const go = r => {
        PV.waiting = null;
        if (r?.target) pvGo(r.target, "→ " + (scene(r.target)?.title || "")); else { PV.idx++; pvRun(); }
      };
      pvUi(h("div", { class: "pv-phone" }, phoneMock(c, (l.msgs || []).filter(m => m.text || m.image), false),
        h("div", { class: "row", style: "justify-content:center;flex-wrap:wrap;gap:6px;margin-top:6px" },
          ...(reps.length ? reps.map(r => h("button", { onclick: () => go(r) }, "📱 " + pvFill(r.text))) : [h("button", { onclick: () => go(null) }, "Закрыть телефон")]))));
      return "wait";
    }
    case "outfit": {
      const ch = P.characters.find(x => x.id === l.char), tag = String(ch?.image || "").trim().toLowerCase();
      const o = (ch?.outfits || []).find(x => x.id === l.outfit);
      if (tag) {
        if (o && o.code) PV.outfit[tag] = o.code; else delete PV.outfit[tag];
        const sp = PV.sprites.get(tag);
        if (sp && sp.name) pvShowSprite(sp.name, null, PV.fast || l.trans === "none" ? "" : "dissolve");
      }
      if (!PV.fast) pvNote(`👕 ${ch?.name || "?"}: ${o ? o.name || o.code : "основная одежда"}`, "stat");
      return next();
    }
    case "ach": { const a = P.achievements.find(x => x.id === l.ach); if (a) pvNote(`🏆 достижение «${a.name}»`, "stat"); return next(); }
    default: return next();
  }
}
