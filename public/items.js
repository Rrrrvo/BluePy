"use strict";
// ================= предметы и магазины (модуль «items») =================

const itemsState = { tab: "items", shop: null };
const ITEM_VAR_RE = /^[a-z_][a-z0-9_]*$/;

function newItem() {
  const n = P.items.length + 1;
  const it = { id: uid("it"), var: "item" + n, name: "Предмет " + n, icon: "", price: 10, start: 0, desc: "" };
  P.items.push(it);
  return it;
}
function newShop() {
  const sh = { id: uid("sh"), name: "Магазин " + (P.shops.length + 1), label: "shop" + (P.shops.length + 1),
    currency: (P.stats.find(s => /money|gold|cash|coin|деньг|монет/i.test(s.var + s.name)) || {}).id || "", bg: "", items: [] };
  P.shops.push(sh);
  return sh;
}
const itemIcon = it => {
  const a = it.icon && assets.images.find(i => i.name === String(it.icon).toLowerCase());
  return a ? h("img", { class: "item-ico", src: assetUrl(a.rel) }) : h("span", { class: "item-ico noicon" }, "?");
};
async function uploadItemIcon(it) {
  if (!status.projectOk) return toast("Сначала укажите проект Ren'Py в настройках", true);
  const [f] = await pickFiles(false); if (!f) return;
  const name = ("item_" + VNGen.ident(it.var || it.id)).toLowerCase();
  try { await uploadFile(f, `images/items/${name}${extOf(f)}`, true); } catch (e) { return toast(e.message, true); }
  it.icon = name; await loadAssets(); changed(true);
}
// где используется предмет — чтобы предупредить перед удалением
function itemUsage(id) {
  let n = 0;
  for (const s of P.scenes) for (const l of s.lines) {
    if (l.type === "item" && l.item === id) n++;
    if (l.type === "if" && (l.conds || []).some(c => c.what === "i:" + id)) n++;
  }
  for (const sh of P.shops) if (sh.items.some(r => r.item === id)) n++;
  return n;
}

function renderItems() {
  const root = $("#view-items");
  root.innerHTML = "";
  const tabs = h("div", { class: "subtabs" }, ...[["items", `Предметы (${P.items.length})`], ["shops", `Магазины (${P.shops.length})`]].map(([k, t]) =>
    h("button", { class: itemsState.tab === k ? "on" : "", onclick: () => { itemsState.tab = k; renderItems(); } }, t)));
  root.append(h("div", { class: "items-wrap" }, tabs, itemsState.tab === "shops" ? shopsSection() : itemsSection()));
}

function itemsSection() {
  const rows = P.items.map(it => h("tr", {},
    h("td", {}, h("div", { class: "row" }, itemIcon(it), h("button", { class: "mini fixed", title: "Загрузить иконку", onclick: () => uploadItemIcon(it) }, "📁"))),
    h("td", {}, inp(it, "name", { placeholder: "Название" })),
    h("td", {}, inp(it, "var", { class: "mono", title: "Имя для кода: латиница, цифры, _", after: e => e.target.classList.toggle("bad", !ITEM_VAR_RE.test(it.var)) })),
    h("td", {}, inp(it, "price", { type: "number", min: "0", class: "num" })),
    h("td", {}, inp(it, "start", { type: "number", min: "0", class: "num", title: "Сколько штук у игрока в начале игры" })),
    h("td", {}, inp(it, "desc", { placeholder: "описание (видно в сумке и магазине)" })),
    h("td", {}, h("button", { class: "mini danger", onclick: () => {
      const u = itemUsage(it.id);
      if (u && !confirm(`Предмет «${it.name}» используется в ${u} местах. Удалить?`)) return;
      P.items = P.items.filter(x => x !== it);
      for (const sh of P.shops) sh.items = sh.items.filter(r => r.item !== it.id);
      changed(true);
    } }, "✕"))));
  return h("section", { class: "v-form" },
    h("h2", {}, "Предметы", h("button", { class: "mini", style: "margin-left:10px", onclick: () => { newItem(); changed(true); } }, "+ предмет")),
    P.items.length ? h("table", { class: "stats items" },
      h("thead", {}, h("tr", {}, ...["Иконка", "Название", "Код", "Цена", "В начале", "Описание", ""].map(t => h("th", {}, t)))),
      h("tbody", {}, ...rows)) : h("p", { class: "muted" }, "Пока нет предметов. Подарки, еда, ключи, букет — всё, что игрок может получить или купить."),
    panelButtonNote("bag", "Сумка"),
    h("div", { class: "help" }, h("b", {}, "Как пользоваться"), h("ul", {},
      h("li", {}, "Команда «Предмет» в сцене — дать или забрать предмет (например, получить букет в подарок)."),
      h("li", {}, "Команда «Условие» → «Предмет: Букет ≥ 1» — проверить, есть ли он у игрока."),
      h("li", {}, "Купить предмет можно в магазине: вкладка «Магазины», команда «Магазин» или магазин в локации карты."),
      h("li", {}, "В своём коде: ", h("code", {}, 'vne_has("bouquet")'), ", ", h("code", {}, 'vne_count("bouquet")'), "."))));
}

function shopsSection() {
  if (!P.shops.some(s => s.id === itemsState.shop)) itemsState.shop = P.shops[0]?.id || null;
  const sh = P.shops.find(s => s.id === itemsState.shop);
  const list = h("div", { class: "v-list" },
    h("div", { class: "v-list-h" }, h("b", {}, "Магазины"), h("button", { class: "mini", onclick: () => { itemsState.shop = newShop().id; changed(true); } }, "+ новый")),
    ...P.shops.map(s => h("div", { class: "v-item" + (s.id === itemsState.shop ? " sel" : ""), onclick: () => { itemsState.shop = s.id; renderItems(); } },
      h("b", {}, s.name), h("div", { class: "muted" }, `${s.items.length} товаров`))));
  if (!sh) return h("div", { class: "shops" }, list, h("section", { class: "v-form" }, h("p", { class: "muted" }, "Создайте магазин: например, «Цветочная лавка» с букетом и шоколадом.")));
  const money = P.stats.length
    ? h("select", { class: sh.currency ? "" : "bad", onchange: e => { sh.currency = e.target.value; changed(true); } },
      h("option", { value: "" }, "— выберите стат —"), ...P.stats.map(s => h("option", { value: s.id, selected: s.id === sh.currency }, `${s.name || s.var} (${s.var})`)))
    : h("button", { onclick: () => setView("sim") }, "Сначала создайте стат «Деньги» →");
  const rows = sh.items.map((r, i) => {
    const it = P.items.find(x => x.id === r.item);
    return h("div", { class: "row shop-row" },
      it ? itemIcon(it) : h("span", { class: "item-ico noicon" }, "?"),
      h("select", { onchange: e => { r.item = e.target.value; changed(true); } },
        ...P.items.map(x => h("option", { value: x.id, selected: x.id === r.item }, x.name))),
      h("span", { class: "fixed muted" }, "цена"),
      inp(r, "price", { type: "number", min: "0", class: "stat-val", placeholder: String(it?.price ?? 0), title: "Пусто — цена из списка предметов" }),
      h("button", { class: "mini fixed danger", onclick: () => { sh.items.splice(i, 1); changed(true); } }, "✕"));
  });
  const form = h("section", { class: "v-form" },
    h("h2", {}, "Магазин"),
    h("div", { class: "row" }, h("label", {}, "Название", inp(sh, "name")), h("label", {}, "Метка (латиница)", inp(sh, "label", { class: "mono" }))),
    h("label", {}, "Чем платят", money),
    h("label", {}, "Фон (необязательно)", h("div", { class: "row" }, ...imageField(sh, "bg", "картинка фона магазина"))),
    h("h3", {}, "Товары"),
    ...rows,
    P.items.length
      ? h("button", { onclick: () => { sh.items.push({ item: P.items.find(x => !sh.items.some(r => r.item === x.id))?.id || P.items[0].id, price: "" }); changed(true); } }, "+ товар")
      : h("button", { onclick: () => { itemsState.tab = "items"; renderItems(); } }, "Сначала создайте предметы →"),
    h("div", { class: "help" }, h("b", {}, "Как открыть магазин"), h("ul", {},
      h("li", {}, "Командой «Магазин» в любой сцене — после покупок сцена продолжится."),
      h("li", {}, "Из карты: у локации выберите «Магазин» — клик по ней откроет лавку."))),
    h("div", {}, h("button", { class: "danger", onclick: () => {
      if (!confirm(`Удалить магазин «${sh.name}»?`)) return;
      P.shops = P.shops.filter(x => x !== sh);
      for (const m of P.maps) for (const l of m.locations) if (l.shop === sh.id) l.shop = "";
      changed(true);
    } }, "Удалить магазин")));
  return h("div", { class: "shops" }, list, form);
}

VIEWS.items = { render: renderItems };
