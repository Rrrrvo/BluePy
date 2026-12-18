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

function renderQuests() {
  const root = $("#view-quests");
  root.innerHTML = "";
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
  root.append(h("div", { class: "items-wrap" }, h("section", { class: "v-form" },
    h("h2", {}, "Задания", h("button", { class: "mini", style: "margin-left:10px", onclick: () => { newQuest(); changed(true); } }, "+ задание")),
    cards.length ? h("div", { class: "quest-list" }, ...cards) : h("p", { class: "muted" }, "Пока нет заданий. Например: «Пригласить Ежика на свидание», «Найти ключ от подвала»."),
    panelButtonNote("journal", "Задания"),
    h("div", { class: "help" }, h("b", {}, "Как пользоваться"), h("ul", {},
      h("li", {}, "Команда «Задание» в сцене: взять, выполнить или провалить. Игрок увидит уведомление."),
      h("li", {}, "Команда «Условие» → «Задание: … = взято / выполнено» — ветвление по состоянию задания."),
      h("li", {}, "В журнале игрок видит взятые (•), выполненные (✔) и проваленные (✘) задания."))))));
}

VIEWS.quests = { render: renderQuests };
