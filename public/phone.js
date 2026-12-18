"use strict";
// ================= телефон и сообщения =================
// Контакты (можно привязать к персонажу), вид телефона, команда «Телефон» в сцене.

const phoneState = { tab: localStorage.getItem("vne_phtab") || "contacts" };

function phoneData() {
  P.phone ||= {};
  P.phone.contacts ||= [];
  return P.phone;
}
function phoneContactName(c) {
  const ch = c.char && P.characters.find(x => x.id === c.char);
  return String(c.name || "").trim() || ch?.name || "Контакт";
}
function phoneContactColor(c) {
  const ch = c.char && P.characters.find(x => x.id === c.char);
  return ch?.color || "#ffffff";
}
const phoneUsage = id => P.scenes.reduce((n, s) => n + s.lines.filter(l => l.type === "phone" && l.contact === id).length, 0);

// макет телефона для превью: корпус, шапка с контактом, пузыри сообщений (или список переписок)
function phoneMock(c, msgs, typing = true, opts = {}) {
  const L = VNGen.uiConf(P, "phone", VNGen.PHONE_DEFAULTS), D = VNGen.PHONE_DEFAULTS;
  const col = k => /^#[0-9a-f]{6}$/i.test(L[k] || "") ? L[k] : D[k];
  const N = (k, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(Number(L[k] === "" || L[k] == null ? D[k] : L[k]) || 0)));
  const T = k => String(L[k] ?? "").trim();
  const aH = a => Math.round(Math.max(0, Math.min(100, a)) * 2.55).toString(16).padStart(2, "0");
  const k = opts.scale || 0.55, px = v => `${Math.round(v * k)}px`;
  const H = 1080 * N("height", 30, 100) / 100, W = H * N("ratio", 25, 200) / 100;
  const pd = N("bodyBorder", 0, 120), hs = N("headSize", 10, 80), av = N("avatarSize", 0, 200);
  const headH = Math.max(av, Math.round(hs * 1.35), 40) + 24;
  const font = T("font") && typeof cssFont === "function" ? cssFont(T("font")) : "";
  const frameCss = (img, color, b) => { const u = uiImgUrl(img); return u ? `border-style:solid;border-width:${px(b)};border-image:url("${u}") ${b} fill / ${px(b)} stretch;` : `background:${color};`; };
  const bb = N("bubbleBorder", 0, 120);
  const ava = (cc, size) => {
    if (!size) return null;
    const u = cc && uiImgUrl(cc.avatar), nm = cc ? phoneContactName(cc) : "К";
    return u ? h("img", { src: u, style: `width:${px(size)};height:${px(size)};object-fit:cover;flex:none` })
      : h("div", { class: "phm-av", style: `width:${px(size)};height:${px(size)};background:${(cc ? phoneContactColor(cc) : "#ffffff")}55;font-size:${px(size * 0.58)}` }, nm.slice(0, 1));
  };
  const icon = g => h("span", { style: `color:${col("icon")};font-size:${px(hs * 1.3)}` }, g);
  const headBox = (...kids) => h("div", { class: "phm-head", style: `height:${px(headH)};box-sizing:border-box;padding:0 ${px(16)};gap:${px(14)};background:${col("headBg")}${aH(N("headAlpha", 0, 100))}` }, ...kids);
  let inner;
  if (opts.list) {
    const items = (P.phone?.contacts || []).slice(0, 4);
    inner = [headBox(h("b", { style: `flex:1;font-size:${px(N("titleSize", 10, 90))};color:${col("headText")}` }, T("title") || D.title), icon("✕")),
      h("div", { class: "phm-list", style: "justify-content:flex-start" }, ...(items.length ? items.map((cc, i) => h("div", { style: `display:flex;align-items:center;gap:${px(14)};padding:${px(12)} ${px(16)}` },
        ava(cc, Math.round(av * 1.08)),
        h("div", { style: "flex:1;min-width:0" }, h("div", { style: `font-size:${px(N("nameSize", 10, 80))};color:${phoneContactColor(cc)}` }, phoneContactName(cc)),
          h("div", { style: `font-size:${px(N("prevSize", 10, 60))};color:${col("prevColor")};white-space:nowrap;overflow:hidden;text-overflow:ellipsis` }, i === 0 ? (L.you ?? D.you) + "До встречи!" : "Привет, как дела?")),
        i === 1 ? h("span", { style: `color:${col("unread")};font-size:${px(22)}` }, "●") : null))
        : [h("div", { style: `color:${col("prevColor")};font-size:${px(N("prevSize", 10, 60))};text-align:center;margin-top:${px(40)}` }, T("empty") || D.empty)]))];
  } else {
    const name = c ? phoneContactName(c) : "Контакт";
    const bubble = m => {
      const me = m.from === "me", im = uiImgUrl(m.image);
      return h("div", { class: "phm-b" + (me ? " me" : ""), style: frameCss(me ? L.outImage : L.inImage, me ? col("outBg") : col("inBg"), bb) + `color:${me ? col("outText") : col("inText")};font-size:${px(N("textSize", 10, 80))};padding:${px(N("padY", 0, 80))} ${px(N("padX", 0, 80))};max-width:${N("bubbleWidth", 30, 100)}%;box-sizing:border-box` },
        im ? h("img", { src: im, style: `width:${px((W - 2 * pd) * N("photoWidth", 10, 100) / 100)}` }) : null, m.text ? h("div", {}, typeof pvFill === "function" ? pvFill(m.text) : m.text) : null);
    };
    const reps = opts.replies || [];
    inner = [headBox(opts.back ? icon("‹") : null, ava(c, av), h("b", { style: `font-size:${px(hs)};color:${c ? phoneContactColor(c) : col("headText")}` }, name)),
      h("div", { class: "phm-list", style: `gap:${px(N("spacing", 0, 80))};padding:${px(10)}` },
        ...msgs.map(bubble),
        typing ? h("div", { class: "phm-b phm-typing", style: frameCss(L.inImage, col("inBg"), bb) + `color:${col("inText")};font-size:${px(N("textSize", 10, 80))};padding:${px(6)} ${px(N("padX", 0, 80))}` }, T("typing") || D.typing) : null,
        ...reps.map((r, i) => { const u = uiImgUrl(i === 0 ? (L.replyHoverImage || L.replyImage) : L.replyImage);
          return h("div", { style: (u ? `border-style:solid;border-width:${px(bb)};border-image:url("${u}") ${bb} fill / ${px(bb)} stretch;` : `background:${i === 0 ? col("replyHover") : col("replyBg") + aH(N("replyAlpha", 0, 100))};`) + `color:${i === 0 ? col("replyHoverText") : col("replyText")};font-size:${px(N("replySize", 10, 80))};padding:${px(N("padY", 0, 80))} ${px(N("padX", 0, 80))};text-align:center;margin:0 ${px(6)}` }, r); }))];
  }
  const wp = uiImgUrl(L.wallpaper);
  return h("div", { class: "phm", style: frameCss(L.bodyImage, col("body"), pd) + `width:${px(W)};height:${px(H)};padding:${L.bodyImage ? 0 : px(pd)};box-sizing:border-box;${font ? `font-family:${font};` : ""}` },
    h("div", { class: "phm-screen", style: wp ? `background:url("${wp}") center/cover` : `background:${col("screen")}` }, ...inner));
}

function renderPhone() {
  const root = $("#view-phone");
  root.innerHTML = "";
  const D = phoneData();
  const tab = ["contacts", "look"].includes(phoneState.tab) ? phoneState.tab : "contacts";
  const preview = h("div", { class: "ui-preview ph-preview" });
  const redraw = () => {
    preview.innerHTML = "";
    const c = D.contacts[0];
    phoneState.pv ||= "chat";
    preview.append(h("div", { class: "seg", style: "margin-bottom:8px" }, ...[["chat", "Переписка"], ["replies", "Ответы"], ["list", "Список"]].map(([k, t]) =>
      h("button", { class: phoneState.pv === k ? "on" : "", onclick: () => { phoneState.pv = k; redraw(); } }, t))));
    const msgs = [{ from: "them", text: "Привет! Ты сегодня свободен?" }, { from: "me", text: "Да, после шести." }, { from: "them", text: "Отлично, встретимся у кафе 🙂" }];
    const L = VNGen.uiConf(P, "phone", VNGen.PHONE_DEFAULTS);
    const stage = h("div", { style: `position:relative;display:flex;justify-content:center;background:#000${Math.round(Math.max(0, Math.min(100, Number(L.dim ?? 50))) * 2.55).toString(16).padStart(2, "0")};padding:8px 0` },
      phoneState.pv === "list" ? phoneMock(null, [], false, { list: true }) :
      phoneState.pv === "replies" ? phoneMock(c, msgs, false, { replies: ["Конечно!", "Не сегодня"] }) : phoneMock(c, msgs, true));
    preview.append(stage);
  };
  const tabs = h("div", { class: "subtabs" }, ...[["contacts", `Контакты (${D.contacts.length})`], ["look", "Вид телефона"]].map(([k, t]) =>
    h("button", { class: k === tab ? "on" : "", onclick: () => { phoneState.tab = k; localStorage.setItem("vne_phtab", k); renderPhone(); } }, t)));
  root.append(h("div", { class: "ui-forms" }, tabs, tab === "look" ? phoneLookSection(redraw) : contactsSection()),
    h("section", { class: "v-form ui-right" }, h("h2", {}, "Превью"), preview,
      h("p", { class: "hint" }, "Примерный вид. Точный — поставьте команду «Телефон» в сцену и запустите её."),
      h("div", { class: "help" }, h("b", {}, "Как это работает"), h("ul", {},
        h("li", {}, "Создайте контакты здесь. Потом в сцене: «+ Команда» → «Телефон» — выберите контакт и напишите сообщения."),
        h("li", {}, h("b", {}, "Открыть переписку"), " — телефон появляется на экране, входящие приходят по одному с «• • •», в конце — ваши варианты ответа (каждый может вести в свою сцену)."),
        h("li", {}, h("b", {}, "Только уведомление"), " — сообщения тихо попадают в телефон, игрок видит «Новое сообщение» и читает, когда захочет."),
        h("li", {}, "Чтобы игрок мог открыть телефон сам, добавьте кнопку на экран игры:"),
        typeof panelButtonNote === "function" ? panelButtonNote("phone", "Телефон") : null))));
  redraw();
}

function contactsSection() {
  const D = phoneData();
  const card = (c, i) => {
    const n = phoneUsage(c.id);
    return h("div", { class: "quest-card" },
      h("div", { class: "row" },
        h("span", { class: "fixed" }, "📱"),
        h("select", { title: "Персонаж (имя и цвет возьмутся у него)", onchange: e => { c.char = e.target.value; changed(true); } },
          h("option", { value: "" }, "— не персонаж —"), ...P.characters.map(x => h("option", { value: x.id, selected: x.id === c.char }, x.name || x.var))),
        inp(c, "name", { placeholder: c.char ? `имя: ${phoneContactName({ char: c.char })}` : "Имя, напр. «Мама»", after: () => changed(false) }),
        h("button", { class: "mini fixed", disabled: i === 0, title: "Выше", onclick: () => { D.contacts.splice(i - 1, 0, D.contacts.splice(i, 1)[0]); changed(true); } }, "↑"),
        h("button", { class: "mini fixed danger", title: "Удалить контакт", onclick: () => {
          if (n && !confirm(`Контакт «${phoneContactName(c)}» используется в ${n} командах «Телефон». Удалить?`)) return;
          D.contacts.splice(i, 1); changed(true);
        } }, "✕")),
      h("div", { class: "row" }, h("span", { class: "fixed muted" }, "Аватар"), ...imageField(c, "avatar", "картинка (лучше квадратная); пусто — первая буква", stem => "phone " + imgWord(stem))),
      h("div", { class: "muted", style: "font-size:11px" }, n ? `Переписок в сюжете: ${n}.` : "Пока не используется: добавьте в сцену команду «Телефон»."));
  };
  return h("section", { class: "v-form" },
    h("h2", {}, "Контакты"),
    h("p", { class: "hint" }, "С кем переписывается герой. Контакт можно связать с персонажем — имя и цвет подтянутся сами."),
    ...D.contacts.map(card),
    h("div", { class: "row" },
      h("button", { class: "fixed", onclick: () => { D.contacts.push({ id: uid("pc"), char: "", name: "", avatar: "" }); changed(true); } }, "+ контакт"),
      P.characters.some(ch => !D.contacts.some(c => c.char === ch.id)) ? h("button", { class: "fixed", onclick: () => {
        for (const ch of P.characters) if (!D.contacts.some(c => c.char === ch.id)) D.contacts.push({ id: uid("pc"), char: ch.id, name: "", avatar: "" });
        changed(true);
      } }, "+ все персонажи") : null));
}

function phoneLookSection(redraw) {
  const L = cfgEdit("phone", VNGen.PHONE_DEFAULTS), D = VNGen.PHONE_DEFAULTS;
  const col = (key, label) => h("label", { class: "row" }, colorIn(L, key, D[key], redraw), h("span", {}, " " + label));
  const n = (key, label, extra = {}) => h("label", {}, label, inp(L, key, { type: "number", placeholder: String(D[key]), after: redraw, ...extra }));
  const t = (key, label) => h("label", {}, label, inp(L, key, { placeholder: D[key] || "", after: redraw }));
  const img = (key, label, ph) => h("label", {}, label, h("div", { class: "row" }, ...imageField(L, key, ph, () => "phone " + key.toLowerCase(), undefined, true)));
  return h("section", { class: "v-form" },
    h("h2", {}, "Вид телефона"),
    h("h3", {}, "Положение и размер"),
    h("div", { class: "grid3" }, n("posX", "Центр по горизонтали, %", { min: "0", max: "100" }), n("posY", "Центр по вертикали, %", { min: "0", max: "100" }), n("dim", "Затемнение игры, %", { min: "0", max: "100" })),
    h("div", { class: "grid3" }, n("height", "Высота, % экрана", { min: "30", max: "100" }), n("ratio", "Ширина, % от высоты", { min: "25", max: "200" }), h("span")),
    h("div", { class: "row", style: "gap:6px;flex-wrap:wrap" }, ...[["Слева", 22], ["По центру", 50], ["Справа", 78]].map(([tt, x]) =>
      h("button", { class: "mini", onclick: () => { L.posX = x; L.posY = 50; changed(true); } }, tt))),
    h("h3", {}, "Корпус и экран"),
    h("div", { class: "grid3" }, col("body", "корпус"), col("screen", "экран"), n("bodyBorder", "Толщина корпуса, px", { min: "0" })),
    img("bodyImage", "Картинка корпуса (рамка телефона; края = толщина корпуса)", "пусто — цвет"),
    img("wallpaper", "Обои на экране", "пусто — цвет экрана"),
    h("label", {}, "Шрифт телефона (из «Интерфейс → Шрифты»)", fontSelect(L, "font", redraw)),
    h("h3", {}, "Шапка"),
    h("div", { class: "grid3" }, col("headBg", "фон шапки"), n("headAlpha", "Непрозрачность, %", { min: "0", max: "100" }), col("headText", "заголовок и имена")),
    h("div", { class: "grid3" }, n("headSize", "Размер имени", { min: "10" }), n("avatarSize", "Аватар, px (0 — без)", { min: "0" }), h("span")),
    h("div", { class: "grid3" }, col("icon", "кнопки ‹ ✕"), col("iconHover", "под мышью"), h("span")),
    h("h3", {}, "Сообщения"),
    h("div", { class: "grid3" }, col("inBg", "входящие: фон"), col("inText", "входящие: текст"), n("textSize", "Размер текста", { min: "10" })),
    h("div", { class: "grid3" }, col("outBg", "мои: фон"), col("outText", "мои: текст"), n("spacing", "Между сообщениями, px", { min: "0" })),
    img("inImage", "Картинка пузыря входящих", "пусто — цвет"),
    img("outImage", "Картинка пузыря моих", "пусто — цвет"),
    h("div", { class: "grid3" }, n("bubbleBorder", "Края картинки пузыря, px", { min: "0" }), n("padX", "Отступ внутри: по бокам", { min: "0" }), n("padY", "сверху и снизу", { min: "0" })),
    h("div", { class: "grid3" }, n("bubbleWidth", "Макс. ширина пузыря, %", { min: "30", max: "100" }), n("photoWidth", "Ширина фото, %", { min: "10", max: "100" }), h("span")),
    h("div", { class: "grid3" }, t("typing", "«Печатает»"), n("speed", "Скорость сообщений, %", { min: "10" }), h("span")),
    h("h3", {}, "Ответы игрока"),
    h("div", { class: "grid3" }, col("replyBg", "фон"), n("replyAlpha", "Непрозрачность, %", { min: "0", max: "100" }), col("replyHover", "фон под мышью")),
    h("div", { class: "grid3" }, col("replyText", "текст"), col("replyHoverText", "текст под мышью"), n("replySize", "Размер текста", { min: "10" })),
    img("replyImage", "Картинка кнопки ответа", "пусто — цвет"),
    img("replyHoverImage", "Картинка под мышью", "пусто — та же"),
    t("closeText", "Кнопка, когда ответов нет"),
    h("h3", {}, "Список переписок"),
    h("div", { class: "grid3" }, t("title", "Заголовок"), n("titleSize", "Размер заголовка", { min: "10" }), n("nameSize", "Размер имён", { min: "10" })),
    h("div", { class: "grid3" }, col("prevColor", "последнее сообщение"), n("prevSize", "его размер", { min: "10" }), col("unread", "точка «непрочитано»")),
    h("div", { class: "grid3" }, t("you", "Перед своим сообщением"), t("empty", "Если сообщений нет"), h("span")),
    h("h3", {}, "Уведомление"),
    t("notify", "Текст ({name} — имя контакта; пусто — без уведомления)"),
    h("label", {}, "Звук входящего сообщения (необязательно)", audioField(L, "sound", "audio/message.ogg")),
    h("div", {}, h("button", { onclick: () => { if (!confirm("Сбросить весь вид телефона?")) return; P.ui.phone = { ...VNGen.PHONE_DEFAULTS }; changed(true); } }, "Сбросить вид")));
}

// ---- команда «Телефон» в инспекторе сцены ----
function phoneLineEditor(l) {
  const D = phoneData();
  l.msgs ||= []; l.replies ||= [];
  if (!D.contacts.length) return [h("div", { class: "muted" }, "Сначала создайте контакты во вкладке «Мир» → «📱 Телефон»."),
    h("button", { onclick: () => { phoneState.tab = "contacts"; setView("phone"); } }, "Создать контакты →")];
  const c = D.contacts.find(x => x.id === l.contact);
  const nm = c ? phoneContactName(c) : "контакт";
  const msgRow = (m, i) => h("div", { class: "ph-msg" + (m.from === "me" ? " me" : "") },
    h("div", { class: "row" },
      h("div", { class: "seg fixed" }, ...[["them", nm.length > 10 ? nm.slice(0, 9) + "…" : nm], ["me", "я"]].map(([v, t]) =>
        h("button", { class: (m.from || "them") === v ? "on" : "", onclick: () => { m.from = v; changed(true); } }, t))),
      h("button", { class: "mini fixed", title: "Выше", disabled: i === 0, onclick: () => { l.msgs.splice(i - 1, 0, l.msgs.splice(i, 1)[0]); changed(true); } }, "↑"),
      h("button", { class: "mini fixed" + (m.photo ? " on" : ""), title: m.photo ? "Убрать фото" : "Прикрепить фото", onclick: () => { m.photo = !m.photo; if (!m.photo) m.image = ""; changed(true); } }, "📷"),
      h("button", { class: "mini fixed danger", title: "Удалить сообщение", onclick: () => { l.msgs.splice(i, 1); changed(true); } }, "✕")),
    inp(m, "text", { placeholder: m.from === "me" ? "моё сообщение" : `сообщение от ${nm}` }),
    m.photo ? h("div", { class: "row" }, ...imageField(m, "image", "картинка-фото")) : null);
  return [
    h("div", { class: "row" },
      h("select", { onchange: e => { l.contact = e.target.value; changed(true); } },
        h("option", { value: "" }, "— контакт —"), ...D.contacts.map(x => h("option", { value: x.id, selected: x.id === l.contact }, "📱 " + phoneContactName(x))))),
    h("div", { class: "seg" }, ...[["open", "открыть переписку"], ["notify", "только уведомление"]].map(([v, t]) =>
      h("button", { class: (l.mode || "open") === v ? "on" : "", onclick: () => { l.mode = v; changed(true); } }, t))),
    ...l.msgs.map(msgRow),
    h("div", { class: "row" },
      h("button", { class: "mini fixed", onclick: () => { l.msgs.push({ from: "them", text: "", image: "" }); changed(true); } }, `+ от ${nm}`),
      h("button", { class: "mini fixed", onclick: () => { l.msgs.push({ from: "me", text: "", image: "" }); changed(true); } }, "+ моё")),
    l.mode === "notify" ? h("div", { class: "muted", style: "font-size:11px" }, "Сообщения тихо придут в телефон, игрок увидит «Новое сообщение» и прочитает через кнопку телефона на экране игры.") :
    h("div", {},
      h("div", { class: "field-label" }, "Варианты ответа игрока (необязательно)"),
      ...l.replies.map((r, i) => h("div", { class: "opt" },
        h("div", { class: "row" }, inp(r, "text", { placeholder: `Ответ ${i + 1}` }),
          h("button", { class: "mini fixed danger", onclick: () => { l.replies.splice(i, 1); changed(true); } }, "✕")),
        h("div", { class: "row" }, sceneSelect(r, "target")),
        h("div", { class: "row" }, inp(r, "code", { placeholder: "при выборе: $ …", style: "font-family:var(--mono)" })))),
      h("button", { class: "mini", onclick: () => { l.replies.push({ text: "", target: "", code: "" }); changed(true); } }, "+ вариант ответа"),
      h("div", { class: "muted", style: "font-size:11px" }, l.replies.length ? "Выбранный ответ уйдёт сообщением от игрока и (если выбрана сцена) переведёт туда." : "Без ответов внизу будет кнопка «Закрыть»."))];
}

VIEWS.phone = { render: renderPhone };
