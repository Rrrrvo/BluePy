"use strict";
// ================= журнал заданий (модуль «quests») =================

function newQuest() {
  const n = P.quests.length + 1;
  const q = { id: uid("q"), var: "quest" + n, name: "Новое задание", desc: "" };
  P.quests.push(q);
  return q;
}
function questUsage(id) {
  let n = 0;
  for (const s of P.scenes) for (const l of s.lines) {
    if (l.type === "quest" && l.quest === id) n++;
    if (l.type === "if" && (l.conds || []).some(c => c.what === "q:" + id)) n++;
  }
  return n;
}

const NOTE_CATS = [["people", "👤 Люди"], ["clues", "🔎 Улики"], ["places", "📍 Места"], ["thoughts", "💭 Мысли"]];
const questsState = { tab: "quests" };
function newNote(cat = "clues") {
  const n = P.notes.length + 1;
  const x = { id: uid("nt"), var: "note" + n, title: "Новая запись", text: "", image: "", cat };
  P.notes.push(x);
  return x;
}
function noteUsage(id) {
  let n = 0;
  for (const s of P.scenes) for (const l of s.lines) {
    if (l.type === "note" && l.note === id) n++;
    if (l.type === "if" && (l.conds || []).some(c => c.what === "n:" + id)) n++;
  }
  return n;
}
function notesSection() {
  const cards = P.notes.map(x => h("div", { class: "quest-card note-card" },
    h("div", { class: "row" },
      h("select", { class: "fixed", style: "width:auto", onchange: e => { x.cat = e.target.value; changed(true); } },
        ...NOTE_CATS.map(([k, t]) => h("option", { value: k, selected: (x.cat || "clues") === k }, t))),
      inp(x, "title", { placeholder: "Заголовок, напр. «Нож в саду»", class: "q-name" }),
      inp(x, "var", { class: "mono fixed", style: "width:130px", title: "Имя для кода: латиница, цифры, _" }),
      h("button", { class: "mini fixed danger", onclick: () => {
        const u = noteUsage(x.id);
        if (u && !confirm(`Запись «${x.title}» используется в ${u} местах. Удалить?`)) return;
        P.notes = P.notes.filter(y => y !== x); changed(true);
      } }, "✕")),
    textArea(x, "text", "Что записал герой: факты, догадки, приметы…"),
    h("div", { class: "row note-img" }, ...imageField(x, "image", "картинка (необяз.): фото, портрет, улика", stem => imgWord(stem))),
    h("div", { class: "muted", style: "font-size:11px" }, `Используется: ${noteUsage(x.id)} раз`)));
  return h("section", { class: "v-form" },
    h("h2", {}, "Блокнот", h("button", { class: "mini", style: "margin-left:10px", onclick: () => { newNote(); changed(true); } }, "+ запись")),
    cards.length ? h("div", { class: "quest-list" }, ...cards) : h("p", { class: "muted" }, "Пока нет записей. Например: «Садовник — врёт о времени», «Нож в саду», «Ночь, 23:00 — свет в окне»."),
    panelButtonNote("notebook", "Блокнот"),
    h("div", { class: "help" }, h("b", {}, "Как пользоваться"), h("ul", {},
      h("li", {}, "Команда «Блокнот» в сцене — записать (или вычеркнуть) запись. Игрок увидит уведомление «В блокноте: …»."),
      h("li", {}, "В игре блокнот разбит на разделы: люди, улики, места, мысли. Новые записи отмечены точкой, пока игрок их не прочтёт."),
      h("li", {}, "Команда «Условие» → «Запись: … = записано» — ветвление: знает ли герой этот факт."))));
}
function textArea(obj, key, placeholder) {
  const ta = h("textarea", { rows: 3, placeholder, oninput: e => { obj[key] = e.target.value; changed(false); } });
  ta.value = obj[key] || "";
  return ta;
}

function renderQuests() {
  const root = $("#view-quests");
  root.innerHTML = "";
  const tabs = h("div", { class: "subtabs" }, ...[["quests", `Задания (${P.quests.length})`], ["notes", `Блокнот (${P.notes.length})`]].map(([k, t]) =>
    h("button", { class: questsState.tab === k ? "on" : "", onclick: () => { questsState.tab = k; renderQuests(); } }, t)));
  if (questsState.tab === "notes") return root.append(h("div", { class: "items-wrap" }, tabs, notesSection()));
  const cards = P.quests.map(q => h("div", { class: "quest-card" },
    h("div", { class: "row" },
      inp(q, "name", { placeholder: "Название задания", class: "q-name" }),
      inp(q, "var", { class: "mono fixed", style: "width:130px", title: "Имя для кода: латиница, цифры, _" }),
      h("button", { class: "mini fixed danger", onclick: () => {
        const u = questUsage(q.id);
        if (u && !confirm(`Задание «${q.name}» используется в ${u} местах. Удалить?`)) return;
        P.quests = P.quests.filter(x => x !== q); changed(true);
      } }, "✕")),
    inp(q, "desc", { placeholder: "Что нужно сделать (видно игроку в журнале, пока задание взято)" }),
    h("div", { class: "muted", style: "font-size:11px" }, `Используется: ${questUsage(q.id)} раз`)));
  root.append(h("div", { class: "items-wrap" }, tabs, h("section", { class: "v-form" },
    h("h2", {}, "Задания", h("button", { class: "mini", style: "margin-left:10px", onclick: () => { newQuest(); changed(true); } }, "+ задание")),
    cards.length ? h("div", { class: "quest-list" }, ...cards) : h("p", { class: "muted" }, "Пока нет заданий. Например: «Пригласить Ежика на свидание», «Найти ключ от подвала»."),
    panelButtonNote("journal", "Задания"),
    h("div", { class: "help" }, h("b", {}, "Как пользоваться"), h("ul", {},
      h("li", {}, "Команда «Задание» в сцене: взять, выполнить или провалить. Игрок увидит уведомление."),
      h("li", {}, "Команда «Условие» → «Задание: … = взято / выполнено» — ветвление по состоянию задания."),
      h("li", {}, "В журнале игрок видит взятые (•), выполненные (✔) и проваленные (✘) задания."))))));
}

VIEWS.quests = { render: renderQuests };
