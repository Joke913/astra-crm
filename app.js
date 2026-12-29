"use strict";
const $ = (q) => document.querySelector(q),
  esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
const icon = (n) =>
  '<svg class="i" aria-hidden="true"><use href="#i-' + n + '"></use></svg>';
const btn = (a, t, i, cl = "", v = "") =>
  '<button type="button" class="' +
  cl +
  '" data-a="' +
  a +
  '" data-v="' +
  esc(v) +
  '">' +
  (i ? icon(i) : "") +
  esc(t) +
  "</button>";
const options = (list, value) =>
  Object.entries(list)
    .map(
      ([k, v]) =>
        '<option value="' +
        esc(k) +
        '" ' +
        (k == value ? "selected" : "") +
        ">" +
        esc(v) +
        "</option>",
    )
    .join("");
const sections = {
  leads: ["Заказы", "inbox", "Добавить заказ"],
  saved: ["Избранное", "star", "Добавить заказ"],
  clients: ["Клиенты", "users", "Добавить клиента"],
  deals: ["Сделки", "briefcase-business", "Добавить сделку"],
  projects: ["Проекты", "folder-kanban", "Добавить проект"],
  transactions: ["Финансы", "wallet", "Новая операция"],
  listings: ["Объявления", "clipboard-list", "Добавить объявление"],
  report: ["Статистика", "chart-no-axes-combined"],
  settings: ["Настройки", "settings-2"],
};
const stages = {
  new: "Новый",
  saved: "Избранное",
  responded: "Откликнулся",
  talks: "Переговоры",
  agreed: "Согласовано",
  working: "В работе",
  done: "Сдан",
  paid: "Оплачен",
  lost: "Отказ",
  quarantine: "Карантин",
  archive: "Архив",
};
const sources = {
  manual: "Вручную",
  fl: "FL.ru",
  freelance: "Freelance.ru",
  telegram: "Telegram",
  freelancetg: "Freelance.tg",
  avito: "Авито",
  funpay: "FunPay",
  playerok: "Playerok",
  ggsel: "GGSEL",
};
const currencies = { RUB: "₽", USD: "$", EUR: "€", KZT: "₸", BYN: "BYN" };
const groups = {
  all: "Все",
  new: "Новые",
  talks: "Переговоры",
  working: "В работе",
  paid: "Оплаченные",
  archive: "Архив",
};
const labels = {
  leads: ["Заказ", "Источник", "Бюджет", "Статус"],
  clients: ["Клиент", "Источник", "Заметки"],
  deals: ["Заказ", "Клиент", "Сумма", "Статус"],
  projects: ["Проект", "Сделка", "Срок", "Этапы"],
  transactions: ["Операция", "Тип", "Сумма", "Дата"],
  listings: ["Объявление", "Площадка", "Цена", "Статус"],
};
if (window.top !== window.self) {
  document.body.textContent = "Откройте Astra CRM в отдельной вкладке.";
  throw Error("Frame blocked");
}
const storage = "astra-personal-v1";
const server =
  ["127.0.0.1", "localhost"].includes(location.hostname) &&
  location.pathname.startsWith("/crm/");
let token = "";
if (server) {
  if (location.hash.startsWith("#session=")) {
    sessionStorage.setItem("astra-session", location.hash.slice(9));
    history.replaceState(null, "", location.pathname);
  }
  token = sessionStorage.getItem("astra-session") || "";
}
const mode = server ? "База Astra на Mac" : "Этот браузер";
const kinds = Object.keys(labels),
  blank = () => Object.fromEntries(kinds.map((k) => [k, []]));
let db = blank(),
  section = "leads",
  kind = "leads",
  group = "all",
  filter = "",
  source = "",
  query = "",
  timer;
const dialog = $("dialog");
const day = (d) =>
  d
    ? new Date(String(d).slice(0, 10) + "T12:00").toLocaleDateString("ru-RU")
    : "—";
const cash = (n, cur) =>
  n == null || n === ""
    ? "Не указан"
    : Number(n).toLocaleString("ru-RU", { maximumFractionDigits: 2 }) +
      " " +
      (currencies[cur] || cur || "");
const tag = (s, t) =>
  '<span class="tag ' +
  (Object.hasOwn(stages, s) || ["income", "expense"].includes(s) ? s : "") +
  '">' +
  esc(t || stages[s] || s) +
  "</span>";
const title = (s) =>
  String(s || "")
    .split("\n")[0]
    .slice(0, 92);
const find = (k, id) => db[k].find((x) => x.id == id);
const isLead = () => kind === "leads";
const msg = (s) => {
  clearTimeout(timer);
  $("#toast").textContent = s;
  timer = setTimeout(() => ($("#toast").textContent = ""), 3500);
};
const show = (name, html) => {
  $("#sheet").innerHTML =
    '<div class="row"><h2>' +
    esc(name) +
    '</h2><button type="button" class="plain" data-a="close" aria-label="Закрыть">' +
    icon("x") +
    "</button></div>" +
    html +
    '<div class="error" role="alert"></div>';
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
};
function error(e) {
  const t = e.message || "Не удалось сохранить изменения";
  if (dialog.open) $(".error").textContent = t;
  else msg(t);
}
async function api(path, method = "GET", data) {
  const res = await fetch("/api/v1/" + path, {
    method,
    headers: {
      Authorization: "Bearer " + token,
      ...(data ? { "Content-Type": "application/json" } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
    cache: "no-store",
    redirect: "error",
  });
  if (!res.ok)
    throw Error(
      res.status === 401
        ? "Откройте CRM заново через запуск Astra на Mac."
        : res.status === 429
          ? "Много запросов. Повторите через минуту."
          : "Запись не прошла проверку. Проверьте поля и связанные заказы.",
    );
  return res.json();
}
async function all(k) {
  let arr = [];
  for (;;) {
    let part = await api(k + "?limit=100&offset=" + arr.length);
    arr.push(...part);
    if (part.length < 100) return arr;
  }
}
async function load() {
  if (server) {
    const state = blank();
    await Promise.all(kinds.map(async (k) => (state[k] = await all(k))));
    const origins = await all("lead_origins"),
      src = await all("sources");
    for (let l of state.leads) {
      const o = origins.find((o) => o.lead_id === l.id);
      l.source = src.find((s) => s.id === o?.source_id)?.code || "manual";
      l.url = o?.original;
    }
    db = state;
  } else {
    db = { ...blank(), ...JSON.parse(localStorage.getItem(storage) || "{}") };
  }
}
function commit(next) {
  try {
    localStorage.setItem(storage, JSON.stringify(next));
    db = next;
  } catch {
    throw Error(
      "Браузер не сохранил данные. Проверьте свободное место и разрешения.",
    );
  }
}
const banned =
  /кворк|kwork|roblox|роблокс|накрутк|спам|обход\w* защит|фишинг|краж\w* аккаунт|вредоносн|malware|phishing|\bspam\b|(?:upwork|fiverr)\.com|\d{6,14}:[\w-]{30,}|github_pat_|-----BEGIN .*PRIVATE KEY/i;
function check(x) {
  if (banned.test(JSON.stringify(x)))
    throw Error(
      "Проверьте запись. Возможен ключ доступа или запрещённая категория.",
    );
  for (const key of ["url", "repo", "demo"])
    if (x[key]) {
      const u = new URL(x[key]);
      if (u.protocol !== "https:" || u.username || u.password)
        throw Error("Укажите HTTPS-ссылку без пароля.");
    }
}
function addLead(state, data) {
  const norm = (t) =>
    t
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  const sig = norm(data.text);
  if (!sig || data.text.length > 6000)
    throw Error("Нужно описание до 6000 символов.");
  const known = state.leads.find(
    (x) => norm(x.text) === sig || (data.url && x.url === data.url),
  );
  if (known) return false;
  const risk =
    /парол|заплат.{0,24}доступ|внес.{0,24}залог|секретн\w* ключ|bit\.ly\/|ignore previous/i.test(
      data.text,
    );
  state.leads.unshift({
    ...data,
    id: nextId(state.leads),
    stage: risk ? "quarantine" : data.stage || "new",
    created_at: data.created_at || new Date().toISOString(),
  });
  return true;
}
function nextId(rows) {
  return rows.reduce((n, x) => Math.max(x.id, n), 0) + 1;
}
function list() {
  return section === "saved"
    ? db.leads.filter((x) => x.stage === "saved")
    : db[kind] || [];
}
function stats() {
  const a = db.leads,
    n = (s) => a.filter((x) => x.stage === s).length;
  return (
    '<div class="cards">' +
    [
      ["inbox", "Всего заказов", a.length],
      ["clock-3", "Новые", n("new")],
      ["briefcase-business", "В работе", n("working")],
      ["circle-check", "Оплачено", n("paid")],
    ]
      .map(
        ([i, t, k]) =>
          '<div class="stat"><span class="badge">' +
          icon(i) +
          "</span><div><small>" +
          t +
          "</small><strong>" +
          k +
          "</strong></div></div>",
      )
      .join("") +
    "</div>"
  );
}
function summary() {
  const totals = {};
  for (const t of db.transactions) {
    const a = (totals[t.currency] ??= { income: 0, expense: 0 });
    a[t.kind] += Math.round(t.amount * 100);
  }
  return (
    '<div class="panel block"><h3>Фактическая прибыль</h3>' +
    (Object.entries(totals)
      .map(
        ([k, a]) =>
          '<div class="row"><p>Поступления ' +
          esc(cash(a.income / 100, k)) +
          " · расходы " +
          esc(cash(a.expense / 100, k)) +
          "</p><h3>" +
          esc(cash((a.income - a.expense) / 100, k)) +
          "</h3></div>",
      )
      .join("") ||
      "<p>Добавьте поступление или расход. Бюджеты заказов в прибыль не входят.</p>") +
    "</div><br>"
  );
}
function reset() {
  group = "all";
  filter = source = query = "";
}
function go(k) {
  section = k;
  kind = k === "saved" ? "leads" : k;
  reset();
  document.body.classList.remove("open");
  render();
}
function render() {
  const [name, , add] = sections[section];
  document.title = "Astra CRM — " + name;
  $("nav").innerHTML = Object.entries(sections)
    .map(([k, [t, i]]) => {
      const b = btn("go", t, i, section === k ? "sel" : "", k);
      return (
        (["clients", "report"].includes(k) ? '<div class="sep"></div>' : "") + b
      );
    })
    .join("");
  $("#crumb").innerHTML =
    "Моё пространство" + icon("chevron-right") + "<b>" + name + "</b>";
  $("#mode").innerHTML =
    "<span>" +
    icon(server ? "database" : "hard-drive") +
    "</span><div>" +
    mode +
    "<small>" +
    (server ? "Общая база бота" : "Локальное хранение") +
    "</small></div>";
  $("#info").textContent = mode;
  const actions = add
    ? '<div class="actions">' +
      (section === "leads" && !server
        ? btn("import", "Импорт", "upload")
        : "") +
      (list().length ? btn("export", "Экспорт", "download") : "") +
      btn("new", add, "plus", "primary") +
      "</div>"
    : "";
  const head =
    '<div class="row title"><div><h1>' +
    name +
    "</h1></div>" +
    actions +
    "</div>";
  let view = "";
  if (section === "settings")
    view =
      '<div class="panel"><div class="block"><h3>' +
      mode +
      "</h3>" +
      info() +
      btn("reload", "Обновить данные", "refresh-cw") +
      '</div><div class="block"><h3>Экспорт CSV</h3><div class="actions">' +
      kinds
        .filter((k) => db[k].length)
        .map((k) => btn("export", sections[k][0], "download", "", k))
        .join("") +
      '</div><p>Экспорт доступен для разделов с записями. Храните выгрузки в защищённом месте.</p><a href="./privacy.html">Конфиденциальность</a></div></div>';
  else if (section === "report")
    view =
      stats() +
      summary() +
      '<div class="panel block"><h3>По этапам</h3>' +
      Object.entries(stages)
        .map(
          ([k, v]) =>
            '<div class="row">' +
            v +
            "<b>" +
            db.leads.filter((l) => l.stage === k).length +
            "</b></div>",
        )
        .join("") +
      "</div>";
  else
    view =
      (section === "leads" ? stats() : "") +
      (kind === "transactions" ? summary() : "") +
      '<div class="panel">' +
      (section === "leads"
        ? '<div class="tabbar">' +
          Object.entries(groups)
            .map(([k, v]) =>
              btn("group", v, null, k === group ? "sel" : "", k).replace(
                "</button>",
                "<small>" +
                  list().filter((x) => k === "all" || x.stage === k).length +
                  "</small></button>",
              ),
            )
            .join("") +
          "</div>"
        : "") +
      '<div class="row filters"><div class="search">' +
      icon("search") +
      '<input type="search" aria-label="Поиск" placeholder="' +
      (isLead() ? "Поиск по заказам" : "Поиск") +
      '" id="search" value="' +
      esc(query) +
      '"></div>' +
      (isLead()
        ? '<div class="right"><select aria-label="Источник" id="source">' +
          options({ "": "Все источники", ...sources }, source) +
          "</select>" +
          (section === "leads"
            ? '<select aria-label="Статус" id="filter">' +
              options({ "": "Все статусы", ...stages }, filter) +
              "</select>"
            : "") +
          "</div>"
        : "") +
      '</div><div id="rows"></div></div>';
  $("#page").innerHTML = head + view;
  if ($("#rows")) rows();
}
function cells(x) {
  const amt = (n) => esc(cash(n, x.currency)),
    lead = find("leads", x.lead_id);
  switch (kind) {
    case "leads":
      return [
        esc(title(x.text)),
        esc(sources[x.source] || "Вручную"),
        amt(x.budget),
        tag(x.stage),
      ];
    case "clients":
      return [
        esc(x.name),
        esc(sources[x.source]),
        esc(x.notes?.slice(0, 90) || "—"),
      ];
    case "deals":
      return [
        esc(title(lead?.text)),
        esc(find("clients", x.client_id)?.name || "—"),
        amt(x.agreed),
        tag(lead?.stage),
      ];
    case "projects":
      return [
        esc(title(x.spec)),
        "#" + Number(x.deal_id),
        day(x.deadline),
        esc(x.milestones?.slice(0, 80) || "—"),
      ];
    case "transactions":
      return [
        esc(x.reference),
        tag(x.kind, x.kind === "income" ? "Доход" : "Расход"),
        amt(x.amount),
        day(x.date),
      ];
    case "listings":
      return [esc(x.url), esc(sources[x.source]), amt(x.price), esc(x.status)];
  }
}
function rows() {
  const filtered = list().filter(
    (x) =>
      (group === "all" || x.stage === group) &&
      (!filter || filter === x.stage) &&
      (!source || source === x.source) &&
      [...Object.values(x), stages[x.stage], sources[x.source]]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const table =
    "<table><thead><tr>" +
    labels[kind].map((n) => "<th>" + n + "</th>").join("") +
    "<th></th></tr></thead><tbody>" +
    filtered
      .map(
        (x) =>
          '<tr tabindex="0" data-a="detail" data-v="' +
          Number(x.id) +
          '">' +
          cells(x)
            .map((v) => "<td>" + v + "</td>")
            .join("") +
          "<td>" +
          icon("chevron-right") +
          "</td></tr>",
      )
      .join("") +
    "</tbody></table>";
  const empty = list().length
    ? [
        "Ничего не найдено",
        "Измените запрос или сбросьте фильтры.",
        btn("reset", "Сбросить фильтры", "list-filter"),
      ]
    : section === "saved"
      ? [
          "Здесь будут избранные заказы",
          "Отметьте нужный заказ звёздочкой в его карточке.",
          btn("go", "К заказам", "inbox", "", "leads"),
        ]
      : [
          "Пока нет " +
            {
              leads: "заказов",
              projects: "проектов",
              clients: "клиентов",
              transactions: "операций",
              listings: "объявлений",
              deals: "сделок",
            }[kind],
          isLead()
            ? server
              ? "Здесь появятся заказы из бота."
              : "Добавьте заказ вручную или импортируйте CSV из Telegram-бота."
            : "Создайте первую запись в этом разделе.",
          btn("new", sections[section][2], "plus"),
        ];
  $("#rows").innerHTML =
    table +
    (!filtered.length
      ? '<div class="empty"><img src="./inbox.svg" alt=""><h3>' +
        empty[0] +
        "</h3><p>" +
        empty[1] +
        "</p>" +
        empty[2] +
        "</div>"
      : "");
}
function info() {
  return server
    ? "<p>Открыта база на этом Mac. Изменения видны боту. Настройки отбора доступны через /settings.</p>"
    : '<p>Записи сохраняются в этом профиле браузера. Они не синхронизируются с другими устройствами. Используйте обезличенные данные.</p><p>Чтобы загрузить заказы, отправьте боту <b>/export leads</b>. Сохраните CSV и выберите «Импорт» в разделе заказов. Для общей базы откройте «Запустить Astra.command» на Mac.</p><a href="./privacy.html">Конфиденциальность</a>';
}
function form(id) {
  const x = find(kind, id) || {};
  const input = (
    k,
    label,
    type = "text",
    required = false,
    value = x[k] ?? "",
  ) =>
    "<label>" +
    label +
    "<input " +
    (required ? "required" : "") +
    ' name="' +
    k +
    '" type="' +
    type +
    '" value="' +
    esc(value) +
    '" ' +
    (type === "number"
      ? 'min="' +
        (k === "amount" ? ".01" : "0") +
        '" max="999999999999" step="' +
        (["views", "requests"].includes(k) ? 1 : ".01") +
        '"'
      : type === "url"
        ? 'pattern="https://.+" maxlength="1500"'
        : 'maxlength="120"') +
    "></label>";
  const area = (k, t, req = false) =>
    "<label>" +
    t +
    '<textarea name="' +
    k +
    '" maxlength="6000" ' +
    (req ? "required" : "") +
    ">" +
    esc(x[k]) +
    "</textarea></label>";
  const select = (k, t, list, required = true) =>
    "<label>" +
    t +
    '<select name="' +
    k +
    '" ' +
    (required ? "required" : "") +
    ">" +
    options(list, x[k]) +
    "</select></label>";
  const ref = (k, t, table, f, required = true) =>
    select(
      k,
      t,
      {
        "": "Выберите запись",
        ...Object.fromEntries(
          db[table].map((y) => [y.id, "#" + y.id + " " + title(f(y))]),
        ),
      },
      required,
    );
  const pair = (a, b) => '<div class="pair">' + a + b + "</div>";
  const amount = (k, t) =>
    pair(
      input(k, t, "number", k === "amount"),
      select("currency", "Валюта", currencies),
    );
  const src = select("source", "Источник", sources);
  const deal = (required) =>
    ref(
      "deal_id",
      "Сделка",
      "deals",
      (y) => find("leads", y.lead_id)?.text,
      required,
    );
  let html = "";
  if (kind === "leads")
    html =
      area("text", "Описание заказа", true) +
      amount("budget", "Бюджет, если известен") +
      src +
      input("url", "Ссылка на заказ", "url");
  if (kind === "clients")
    html =
      input("name", "Псевдоним клиента", "text", true) +
      src +
      area("notes", "Заметки");
  if (kind === "deals")
    html =
      (id ? "" : ref("lead_id", "Заказ", "leads", (y) => y.text)) +
      ref("client_id", "Клиент", "clients", (y) => y.name, false) +
      amount("agreed", "Согласовано");
  if (kind === "projects")
    html =
      deal(true) +
      area("spec", "Техническое задание", true) +
      input("deadline", "Срок", "date") +
      area("milestones", "Этапы") +
      input("repo", "Репозиторий", "url") +
      input("demo", "Демо", "url");
  if (kind === "transactions")
    html =
      input("reference", "Уникальный номер операции", "text", true) +
      select("kind", "Тип", { income: "Доход", expense: "Расход" }) +
      amount("amount", "Сумма") +
      input(
        "date",
        "Дата",
        "date",
        true,
        new Date().toLocaleDateString("sv-SE"),
      ) +
      deal(false);
  if (kind === "listings")
    html =
      src +
      input("url", "Ссылка на объявление", "url", true) +
      input("status", "Статус", "text", true) +
      amount("price", "Цена") +
      pair(
        input("views", "Просмотры", "number"),
        input("requests", "Заявки", "number"),
      );
  if (
    (kind === "projects" && !db.deals.length) ||
    (kind === "deals" && !db.leads.length)
  ) {
    show(
      "Сначала нужна " + (kind === "projects" ? "сделка" : "карточка заказа"),
      btn(
        "go",
        kind === "projects" ? "К сделкам" : "К заказам",
        "arrow-up-right",
        "",
        kind === "projects" ? "deals" : "leads",
      ),
    );
    return;
  }
  show(
    id ? "Редактировать" : sections[section][2],
    '<form id="record">' +
      html +
      '<small>Используйте обезличенные данные. <a href="./privacy.html" target="_blank" rel="noopener">Конфиденциальность</a></small><button class="primary">Сохранить</button></form>',
  );
  $("#record").onsubmit = async (e) => {
    e.preventDefault();
    const submit = e.currentTarget.querySelector("button");
    submit.disabled = true;
    try {
      const data = Object.fromEntries(new FormData(e.currentTarget));
      for (const k in data) {
        data[k] = data[k].trim() || null;
        if (
          ["lead_id", "client_id", "deal_id", "views", "requests"].includes(
            k,
          ) &&
          data[k] !== null
        )
          data[k] = Number(data[k]);
      }
      check(data);
      if (isLead() && data.budget === null) data.currency = null;
      if (
        (!data.text && isLead()) ||
        (kind === "clients" && !data.name) ||
        (kind === "projects" && !data.spec) ||
        (kind === "listings" && !data.status) ||
        (kind === "transactions" && !data.reference)
      )
        throw Error("Заполните обязательные поля.");
      if (server) {
        const result = await api(
          kind + (id ? "/" + id : ""),
          id ? "PATCH" : "POST",
          data,
        );
        if (section === "saved" && result.action === "new")
          await api("leads/" + result.id + "/stage?target=saved", "PATCH");
        await load();
      } else {
        const next = structuredClone(db);
        if (isLead()) {
          if (
            !addLead(next, {
              ...data,
              stage: section === "saved" ? "saved" : "new",
            })
          )
            throw Error("Такой заказ уже есть.");
        } else {
          if (
            kind === "transactions" &&
            next.transactions.some((r) => r.reference === data.reference)
          )
            throw Error("Этот номер операции уже использован.");
          if (kind === "deals" && !id) {
            if (next.deals.some((r) => r.lead_id === data.lead_id))
              throw Error("Сделка уже существует.");
            const l = next.leads.find((l) => l.id === data.lead_id);
            if (l.stage === "quarantine") throw Error("Заказ в карантине.");
            l.stage = "agreed";
          }
          if (id)
            Object.assign(
              next[kind].find((r) => r.id == id),
              data,
            );
          else
            next[kind].unshift({
              ...data,
              id: nextId(next[kind]),
              created_at: new Date().toISOString(),
            });
        }
        commit(next);
      }
      dialog.close();
      reset();
      render();
      msg("Запись сохранена");
    } catch (e) {
      error(e);
    } finally {
      submit.disabled = false;
    }
  };
}
function details(id) {
  const x = find(kind, id);
  if (!x) return;
  if (!isLead()) {
    if (kind === "transactions")
      show(
        "Операция №" + x.id,
        "<p>" +
          cells(x).join(" · ") +
          "</p><p>Сделка " +
          (x.deal_id ? "#" + Number(x.deal_id) : "не указана") +
          "</p>",
      );
    else form(id);
    return;
  }
  const stage =
    '<label>Этап<select id="stage">' +
    options(stages, x.stage) +
    "</select></label>";
  const link =
    x.url &&
    /^https:\/\/(?:www\.)?(?:fl\.ru|freelance\.ru|t\.me|freelance\.tg|avito\.ru|funpay\.com|ggsel\.net|playerok\.com)\//i.test(
      x.url,
    ) &&
    x.stage !== "quarantine"
      ? '<a target="_blank" rel="noreferrer" href="' +
        esc(x.url) +
        '">Оригинал ↗</a>'
      : "";
  show(
    "Заказ №" + x.id,
    '<div class="blockless"><div class="row">' +
      tag(x.stage) +
      "<b>" +
      esc(cash(x.budget, x.currency)) +
      "</b></div><p>" +
      esc(sources[x.source] || "Вручную") +
      " · " +
      day(x.created_at) +
      " " +
      link +
      '</p><div class="detail">' +
      esc(x.text) +
      "</div><p></p>" +
      stage +
      '<p></p><div class="actions">' +
      btn("stage", "Применить", "check", "primary", x.id) +
      btn(
        "favorite",
        x.stage === "saved" ? "В новые" : "В избранное",
        "star",
        "",
        x.id,
      ) +
      (server ? btn("draft", "Черновик", "pencil", "", x.id) : "") +
      "</div></div>",
  );
}
async function change(id, target) {
  if (server) {
    await api("leads/" + id + "/stage?target=" + target, "PATCH");
    await load();
  } else {
    const next = structuredClone(db);
    next.leads.find((x) => x.id == id).stage = target;
    commit(next);
  }
  dialog.close();
  render();
  msg("Этап обновлён");
}
function download(k) {
  if (!db[k].length) return;
  const csv = Papa.unparse(
    { fields: [...new Set(db[k].flatMap((x) => Object.keys(x)))], data: db[k] },
    { escapeFormulae: true },
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
  );
  a.download = "astra-" + k + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
$("#file").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file || server) return;
  try {
    if (file.size > 2000000) throw Error("Ограничение файла — 2 МБ.");
    const rows = Papa.parse(await file.text(), {
      header: true,
      skipEmptyLines: "greedy",
    });
    if (
      rows.errors.length ||
      !rows.meta.fields?.includes("text") ||
      rows.data.length > 2000
    )
      throw Error("Нужен CSV с полем text и не более 2000 строк.");
    const next = structuredClone(db);
    let n = 0;
    for (const r of rows.data.reverse()) {
      const { text, url, budget, currency, source, stage, created_at } = r;
      const x = {
        text: text.trim(),
        url: url || null,
        budget: budget || null,
        currency: currency || null,
        source: Object.hasOwn(sources, source) ? source : "manual",
        stage: Object.hasOwn(stages, stage) ? stage : "new",
        created_at:
          created_at && Number.isFinite(Date.parse(created_at))
            ? created_at
            : null,
      };
      if (
        (budget && !/^\d{1,14}(\.\d{1,2})?$/.test(budget)) ||
        (currency && !/^[A-Z]{3}$/.test(currency))
      )
        throw Error("Проверьте формат бюджета или валюты.");
      check(x);
      if (addLead(next, x)) n++;
    }
    if (!n) return msg("Новых заказов в файле нет.");
    show(
      "Импорт заказов",
      "<p>Новых записей — " +
        n +
        ". Повторы пропущены. Текущие записи останутся без изменений.</p>" +
        btn("confirmImport", "Добавить заказы", "upload", "primary"),
    );
    $("[data-a=confirmImport]").onclick = () => {
      try {
        commit(next);
        dialog.close();
        go("leads");
        msg("Добавлено заказов — " + n);
      } catch (e) {
        error(e);
      }
    };
  } catch (e) {
    error(e);
  }
};
document.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-a]");
  if (!el) return;
  const { a, v } = el.dataset;
  try {
    switch (a) {
      case "go":
        dialog.close();
        go(v);
        break;
      case "close":
        dialog.close();
        break;
      case "menu":
        document.body.classList.add("open");
        break;
      case "closeMenu":
        document.body.classList.remove("open");
        break;
      case "group":
        group = v;
        filter = "";
        render();
        break;
      case "reset":
        reset();
        render();
        break;
      case "new":
        form();
        break;
      case "detail":
        details(v);
        break;
      case "stage":
        await change(v, $("#stage").value);
        break;
      case "favorite":
        await change(v, find("leads", v).stage === "saved" ? "new" : "saved");
        break;
      case "export":
        download(v || kind);
        break;
      case "import":
        $("#file").click();
        break;
      case "reload":
        await load();
        render();
        msg("Данные обновлены");
        break;
      case "info":
      case "help":
        show(
          "Как работает Astra",
          info() +
            "<p>Откройте заказ, чтобы изменить его этап. После согласования добавьте сделку и привяжите к ней проект и платежи.</p>",
        );
        break;
      case "draft": {
        const d = await api("leads/" + v + "/draft", "POST");
        show(
          "Черновик отклика",
          "<p>" +
            esc(d.body) +
            "</p><small>Проверьте текст и отправьте его самостоятельно.</small>",
        );
        break;
      }
    }
  } catch (err) {
    error(err);
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "search") {
    query = e.target.value;
    rows();
  }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "filter") {
    filter = e.target.value;
    group = "all";
    render();
  }
  if (e.target.id === "source") {
    source = e.target.value;
    rows();
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") document.body.classList.remove("open");
  if (e.key === "Enter" && e.target.matches("tr[data-a]")) e.target.click();
});
window.addEventListener("storage", (e) => {
  if (!server && e.key === storage) {
    if (dialog.open) dialog.close();
    load().then(render).catch(error);
  }
});
$("#menu").innerHTML = icon("menu");
$("#collapse").innerHTML = icon("x");
$("#help").innerHTML = icon("circle-help");
load()
  .then(render)
  .catch((e) => {
    $("#page").textContent = e.message;
  });
