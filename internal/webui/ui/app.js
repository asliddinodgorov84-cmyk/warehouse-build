const TOKEN_KEY = "wh_token";
const USER_KEY = "wh_user";
const views = ["stock", "receipt", "sale", "debt", "loader", "audit"];
const state = {
  view: "stock",
  search: "",
  refs: { products: [], parties: [], loaders: [], units: [] },
  rows: [],
  edit: null,
  trace: [],
};

const $ = (sel) => document.querySelector(sel);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));

function today() {
  const d = new Date();
  return d.toISOString().slice(0, 10);
}
function tomorrowEvening() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(18, 0, 0, 0);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function roundTo(value, precision) {
  const m = 10 ** (precision || 0);
  return Math.round((value + Number.EPSILON) * m) / m;
}
function productById(id) {
  return state.refs.products.find((p) => p.id === Number(id));
}
function partyName(id) {
  return state.refs.parties.find((p) => p.id === Number(id))?.name || id;
}
function productName(id) {
  const p = productById(id);
  return p ? p.name : id;
}
function tonToPcs(ton, product) {
  if (!product) return "";
  return roundTo(ton * product.conversion_factor, product.conversion_precision);
}
function pcsToTon(pcs, product) {
  if (!product || !product.conversion_factor) return "";
  return roundTo(pcs / product.conversion_factor, product.conversion_precision);
}
function hoursBetween(start, end) {
  if (!start || !end) return 0;
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  let mins = (eh * 60 + em) - (sh * 60 + sm);
  if (mins < 0) mins += 24 * 60;
  return Math.round((mins / 60) * 100) / 100;
}
function listOf(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.data)) return payload.data;
  return [];
}
function oneOf(payload) {
  if (payload && payload.data && !Array.isArray(payload.data)) return payload.data;
  return payload;
}

async function api(path, { method = "GET", body, reason } = {}) {
  const headers = {};
  const token = sessionStorage.getItem(TOKEN_KEY);
  if (token) headers.Authorization = "Bearer " + token;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (reason) headers["X-Change-Reason"] = encodeURIComponent(reason);
  const res = await fetch("/api/v1" + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    showLogin();
    throw new Error(data.error || "нужен вход");
  }
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

function showLogin() {
  $("#login").hidden = false;
  $("#desk").hidden = true;
}
function showDesk() {
  $("#login").hidden = true;
  $("#desk").hidden = false;
  const user = JSON.parse(sessionStorage.getItem(USER_KEY) || "{}");
  $("#who").textContent = user.full_name || "Оператор";
}

function options(items, label) {
  return `<option value="">—</option>` + items.map((item) =>
    `<option value="${item.id}">${esc(label(item))}</option>`).join("");
}

function formShell(title, body, extra) {
  return `<section class="form">
    <h2>${title}</h2>
    ${body}
    <label>Причина правки или удаления
      <input name="reason" placeholder="обязательна, если меняете или удаляете запись" value="">
    </label>
    <p class="hint">Новая запись пишется в журнал сразу. Правка и удаление без причины не проходят. <kbd>Ctrl</kbd>+<kbd>Enter</kbd> сохраняет.</p>
    <div class="actions">
      <button class="primary" type="button" id="save">Сохранить</button>
      <button class="danger" type="button" id="remove" hidden>Удалить</button>
      <button class="ghost" type="button" id="trace-btn" hidden>След</button>
      <button class="ghost" type="button" id="reset">Новая</button>
    </div>
    <div id="trace" hidden></div>
    <p id="form-error" class="error" hidden></p>
    ${extra || ""}
  </section>`;
}

function table(headers, body) {
  return `<section class="list"><table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${body || `<tr><td colspan="${headers.length}">Пусто</td></tr>`}</tbody></table></section>`;
}

function render() {
  document.querySelectorAll("nav button").forEach((btn) => {
    btn.classList.toggle("on", btn.dataset.view === state.view);
  });
  const main = $("#main");
  main.classList.toggle("wide", state.view === "stock" || state.view === "audit");
  const q = encodeURIComponent(state.search);
  if (state.view === "stock") main.innerHTML = stockView();
  if (state.view === "receipt") main.innerHTML = docView("receipt");
  if (state.view === "sale") main.innerHTML = docView("sale");
  if (state.view === "debt") main.innerHTML = debtView();
  if (state.view === "loader") main.innerHTML = loaderView();
  if (state.view === "audit") main.innerHTML = auditView();
  bind(q);
}

function stockView() {
  const body = state.rows.map((s) => `<tr>
    <td>${esc(s.sku)}</td><td>${esc(s.name)}</td>
    <td>${esc(s.stock_ton)}</td><td>${esc(s.stock_pcs)}</td>
    <td class="${s.stock_status === "LOW" ? "low" : "ok"}">${esc(s.stock_status)}</td>
  </tr>`).join("");
  const ton = state.refs.units.find((u) => u.code === "ton");
  const pcs = state.refs.units.find((u) => u.code === "pcs");
  return `<section class="form">
    <h2>Новый товар</h2>
    <label>Артикул<input name="sku" required></label>
    <label>Название<input name="name" required></label>
    <label>Штук в одной тонне<input name="conversion_factor" type="number" min="0.000001" step="0.001" value="1"></label>
    <input type="hidden" name="base_unit_id" value="${ton ? ton.id : ""}">
    <input type="hidden" name="secondary_unit_id" value="${pcs ? pcs.id : ""}">
    <p class="hint">Коэффициент замораживается в каждой накладной. Старые документы не пересчитываются.</p>
    <button class="primary" type="button" id="save">Добавить товар</button>
    <p id="form-error" class="error" hidden></p>
  </section>` + table(["Артикул", "Товар", "Тонны", "Штуки", "Остаток"], body);
}

function docView(kind) {
  const sale = kind === "sale";
  const title = sale ? "Продажа" : "Приход";
  const parties = state.refs.parties.filter((p) => sale ? p.is_buyer : p.is_supplier);
  const body = `
    <label>Номер<input name="doc_number" required></label>
    <label>Дата<input name="doc_date" type="date" value="${today()}" required></label>
    <label>${sale ? "Покупатель" : "Поставщик"}
      <select name="party_id">${options(parties, (p) => p.name)}</select>
    </label>
    <label>Или новый контрагент<input name="party_name" placeholder="название"></label>
    <label>Товар<select name="product_id">${options(state.refs.products, (p) => `${p.sku} · ${p.name}`)}</select></label>
    <div class="row">
      <label>Тонны<input name="qty_ton" type="number" min="0" step="0.001" value=""></label>
      <label>Штуки<input name="qty_pcs" type="number" min="0" step="1" value=""></label>
    </div>
    <div class="preview"><span>Пересчёт по коэффициенту товара</span><b id="conv">—</b></div>
    <label>Цена за тонну<input name="unit_price_ton" type="number" min="0" step="0.01" ${sale ? "required" : ""}></label>
    ${sale ? `<label><input name="create_debt" type="checkbox"> Продажа в долг</label>
      <label>Срок возврата, дата и время<input name="debt_due_at" type="datetime-local" value="${tomorrowEvening()}"></label>` : ""}
    <label>Заметка<textarea name="notes" rows="2"></textarea></label>`;
  const rows = state.rows.map((row) => `<tr data-id="${row.id}">
    <td>${esc(row.doc_number)}</td>
    <td>${esc(String(row.doc_date).slice(0, 10))}</td>
    <td>${esc(partyName(sale ? row.buyer_id : row.supplier_id))}</td>
    <td>${esc(productName(row.product_id))}</td>
    <td>${esc(row.qty_ton)}</td>
    <td>${esc(row.qty_pcs)}</td>
    <td>${esc(row.status)}</td>
  </tr>`).join("");
  return formShell(title, body) + table(["Номер", "Дата", sale ? "Покупатель" : "Поставщик", "Товар", "Тонны", "Штуки", "Статус"], rows);
}

function debtView() {
  const buyers = state.refs.parties.filter((p) => p.is_buyer);
  const body = `
    <label>Покупатель<select name="buyer_id">${options(buyers, (p) => p.name)}</select></label>
    <label>Или новый покупатель<input name="party_name"></label>
    <div class="row">
      <label>Тонны<input name="amount_ton" type="number" min="0" step="0.001"></label>
      <label>Деньги<input name="amount_money" type="number" min="0" step="0.01"></label>
    </div>
    <label>Срок возврата, дата и время<input name="due_at" type="datetime-local" value="${tomorrowEvening()}" required></label>
    <label>Заметка<textarea name="notes" rows="2"></textarea></label>
    <label>Платёж, тонны<input name="pay_ton" type="number" min="0" step="0.001"></label>
    <label>Платёж, деньги<input name="pay_money" type="number" min="0" step="0.01"></label>
    <label>Способ
      <select name="payment_method">
        <option value="cash">наличные</option>
        <option value="card">карта</option>
        <option value="transfer">перевод</option>
        <option value="offset">взаимозачёт</option>
      </select>
    </label>`;
  const rows = state.rows.map((row) => `<tr data-id="${row.id}">
    <td>${row.id}</td>
    <td>${esc(partyName(row.buyer_id))}</td>
    <td>${esc(row.amount_ton)}</td>
    <td>${esc(row.amount_pcs)}</td>
    <td>${esc(row.amount_money)}</td>
    <td>${esc(new Date(row.due_at).toLocaleString("ru"))}</td>
    <td><span class="tag">${esc(row.status)}</span></td>
  </tr>`).join("");
  return formShell("Долг", body, `<button class="ghost" type="button" id="pay">Принять платёж</button>`) +
    table(["№", "Покупатель", "Тонны", "Штуки", "Деньги", "Срок", "Статус"], rows);
}

function loaderView() {
  const body = `
    <label>Грузчик<select name="loader_id">${options(state.refs.loaders, (l) => l.full_name)}</select></label>
    <label>Или новый грузчик<input name="loader_name"></label>
    <label>Дата<input name="work_date" type="date" value="${today()}"></label>
    <div class="row">
      <label>Начало<input name="shift_start" type="time" value="08:00"></label>
      <label>Конец<input name="shift_end" type="time" value="17:00"></label>
    </div>
    <label>Товар<select name="product_id">${options(state.refs.products, (p) => p.name)}</select></label>
    <div class="row">
      <label>Тонны<input name="tons_moved" type="number" min="0" step="0.001"></label>
      <label>Штуки<input name="qty_pcs" type="number" min="0" step="1"></label>
    </div>
    <label>Работа
      <select name="work_type">
        <option value="loading">погрузка</option>
        <option value="unloading">разгрузка</option>
        <option value="moving">перемещение</option>
        <option value="packing">упаковка</option>
      </select>
    </label>
    <div class="row">
      <label>Ставка за тонну<input name="rate_per_ton" type="number" min="0" step="0.01"></label>
      <label>Ставка за час<input name="rate_per_hour" type="number" min="0" step="0.01"></label>
    </div>
    <div class="preview"><span>Часы / оценка зарплаты</span><b id="pay-preview">—</b></div>`;
  const rows = state.rows.map((row) => `<tr>
    <td>${esc(state.refs.loaders.find((l) => l.id === row.loader_id)?.full_name || row.full_name)}</td>
    <td>${esc(String(row.work_date || row.month || "").slice(0, 10))}</td>
    <td>${esc(row.tons_moved ?? row.total_tons)}</td>
    <td>${esc(row.pcs_moved ?? row.total_pcs)}</td>
    <td>${esc(row.hours_worked ?? row.total_hours)}</td>
    <td>${esc(row.earnings ?? row.total_earnings)}</td>
  </tr>`).join("");
  return formShell("Выработка грузчика", body) + table(["Грузчик", "Дата", "Тонны", "Штуки", "Часы", "Зарплата"], rows);
}

function auditView() {
  const rows = state.rows.map((row) => `<tr>
    <td>${esc(new Date(row.created_at).toLocaleString("ru"))}</td>
    <td>${esc(row.user_name || "—")}</td>
    <td>${esc(row.action)}</td>
    <td>${esc(row.table_name)} #${row.record_id}</td>
    <td>${esc((row.changed_fields || []).slice(0, 6).join(", "))}</td>
    <td>${esc(row.reason || "—")}</td>
  </tr>`).join("");
  return table(["Когда", "Кто", "Что", "Запись", "Поля", "Причина"], rows);
}

function bind() {
  $("#save")?.addEventListener("click", save);
  $("#remove")?.addEventListener("click", remove);
  $("#reset")?.addEventListener("click", () => { state.edit = null; render(); });
  $("#trace-btn")?.addEventListener("click", showTrace);
  $("#pay")?.addEventListener("click", payDebt);
  document.querySelectorAll("tbody tr[data-id]").forEach((tr) => {
    tr.addEventListener("click", () => pick(Number(tr.dataset.id)));
  });
  const form = $(".form");
  form?.addEventListener("input", preview);
  form?.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) {
      ev.preventDefault();
      save();
    }
  });
  if (state.edit) fillEdit();
  preview();
}

function field(name) {
  return document.querySelector(`[name="${name}"]`);
}
function val(name) {
  return field(name)?.value?.trim() || "";
}

function preview() {
  const product = productById(val("product_id"));
  const conv = $("#conv");
  if (conv && product) {
    const ton = Number(val("qty_ton"));
    conv.textContent = val("qty_ton") ? `${tonToPcs(ton, product)} шт` : "выберите тонны или штуки";
  }
  const pay = $("#pay-preview");
  if (pay) {
    const hours = hoursBetween(val("shift_start"), val("shift_end"));
    const money = (Number(val("tons_moved")) || 0) * (Number(val("rate_per_ton")) || 0)
      + hours * (Number(val("rate_per_hour")) || 0);
    pay.textContent = `${hours} ч · ${roundTo(money, 2)}`;
  }
}

document.addEventListener("input", (ev) => {
  if (ev.target.name === "qty_pcs" && field("product_id")) {
    const product = productById(val("product_id"));
    if (product && field("qty_ton") && document.activeElement === ev.target) {
      field("qty_ton").value = pcsToTon(Number(ev.target.value), product);
    }
    const product2 = productById(val("product_id"));
    if (product2 && field("tons_moved") && document.activeElement === ev.target) {
      field("tons_moved").value = pcsToTon(Number(ev.target.value), product2);
    }
  }
  if ((ev.target.name === "qty_ton" || ev.target.name === "tons_moved") && document.activeElement === ev.target) {
    const product = productById(val("product_id"));
    if (product && field("qty_pcs")) {
      const ton = Number(ev.target.value);
      field("qty_pcs").value = tonToPcs(ton, product);
    }
  }
});

function fillEdit() {
  const row = state.rows.find((r) => r.id === state.edit);
  if (!row) return;
  document.querySelector(`tr[data-id="${row.id}"]`)?.classList.add("picked");
  $("#remove").hidden = false;
  $("#trace-btn").hidden = false;
  const set = (name, value) => { if (field(name) && value != null) field(name).value = value; };
  set("doc_number", row.doc_number);
  set("doc_date", String(row.doc_date || "").slice(0, 10));
  set("party_id", row.supplier_id || row.buyer_id || "");
  set("buyer_id", row.buyer_id || "");
  set("product_id", row.product_id || "");
  set("qty_ton", row.qty_ton ?? "");
  set("unit_price_ton", row.unit_price_ton ?? "");
  set("notes", row.notes || "");
  set("amount_ton", row.amount_ton ?? "");
  set("amount_money", row.amount_money ?? "");
  if (row.due_at && field("due_at")) {
    const d = new Date(row.due_at);
    const pad = (n) => String(n).padStart(2, "0");
    field("due_at").value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
}

async function ensureParty(kind) {
  const selected = val("party_id") || val("buyer_id");
  if (selected) return Number(selected);
  const name = val("party_name");
  if (!name) throw new Error(kind === "buyer" ? "выберите покупателя" : "выберите контрагента");
  const created = oneOf(await api("/counterparties", {
    method: "POST",
    body: {
      name,
      is_supplier: kind !== "buyer",
      is_buyer: kind !== "supplier",
    },
  }));
  await loadRefs();
  return created.id;
}

async function ensureLoader() {
  if (val("loader_id")) return Number(val("loader_id"));
  const name = val("loader_name");
  if (!name) throw new Error("выберите грузчика");
  const created = oneOf(await api("/loaders", {
    method: "POST",
    body: { full_name: name, hire_date: new Date().toISOString(), is_active: true },
  }));
  await loadRefs();
  return created.id;
}

function reasonOrThrow() {
  const reason = val("reason");
  if ([...reason].length < 3) throw new Error("укажите причину правки или удаления");
  return reason;
}

async function save() {
  const err = $("#form-error");
  try {
    if (state.view === "stock") {
      await api("/products", {
        method: "POST",
        body: {
          sku: val("sku"),
          name: val("name"),
          base_unit_id: Number(val("base_unit_id")),
          secondary_unit_id: Number(val("secondary_unit_id")),
          conversion_factor: Number(val("conversion_factor")),
          conversion_precision: 0,
        },
      });
    } else if (state.view === "receipt" || state.view === "sale") {
      const sale = state.view === "sale";
      const party = await ensureParty(sale ? "buyer" : "supplier");
      const body = {
        doc_number: val("doc_number"),
        doc_date: val("doc_date"),
        product_id: Number(val("product_id")),
        qty_ton: Number(val("qty_ton")),
        notes: val("notes"),
      };
      if (!body.product_id || !body.qty_ton) throw new Error("нужны товар и тонны");
      if (sale) {
        body.buyer_id = party;
        body.unit_price_ton = Number(val("unit_price_ton"));
        body.create_debt = field("create_debt")?.checked || false;
        if (body.create_debt) body.debt_due_at = new Date(val("debt_due_at")).toISOString();
      } else {
        body.supplier_id = party;
        if (val("unit_price_ton")) body.unit_price_ton = Number(val("unit_price_ton"));
      }
      const path = sale ? "/sales" : "/receipts";
      if (state.edit) {
        await api(`${path}/${state.edit}`, { method: "PUT", body, reason: reasonOrThrow() });
      } else {
        await api(path, { method: "POST", body });
      }
    } else if (state.view === "debt") {
      const buyer = await ensureParty("buyer");
      const body = {
        buyer_id: buyer,
        amount_ton: Number(val("amount_ton")),
        amount_money: Number(val("amount_money")),
        due_at: new Date(val("due_at")).toISOString(),
        notes: val("notes"),
      };
      if (state.edit) {
        await api(`/debts/${state.edit}`, { method: "PUT", body, reason: reasonOrThrow() });
      } else {
        await api("/debts", { method: "POST", body });
      }
    } else if (state.view === "loader") {
      const loaderID = await ensureLoader();
      await api(`/loaders/${loaderID}/work`, {
        method: "POST",
        body: {
          loader_id: loaderID,
          work_date: val("work_date"),
          shift_start: val("shift_start"),
          shift_end: val("shift_end"),
          product_id: val("product_id") ? Number(val("product_id")) : undefined,
          tons_moved: Number(val("tons_moved") || 0),
          work_type: val("work_type"),
          rate_per_ton: val("rate_per_ton") ? Number(val("rate_per_ton")) : undefined,
          rate_per_hour: val("rate_per_hour") ? Number(val("rate_per_hour")) : undefined,
        },
      });
    }
    state.edit = null;
    await refresh();
  } catch (e) {
    if (err) {
      err.hidden = false;
      err.textContent = e.message;
    }
  }
}

async function remove() {
  const err = $("#form-error");
  try {
    const reason = reasonOrThrow();
    const paths = { receipt: "/receipts", sale: "/sales", debt: "/debts" };
    const path = paths[state.view];
    if (!path || !state.edit) return;
    await api(`${path}/${state.edit}`, { method: "DELETE", reason });
    state.edit = null;
    await refresh();
  } catch (e) {
    err.hidden = false;
    err.textContent = e.message;
  }
}

async function payDebt() {
  const err = $("#form-error");
  try {
    if (!state.edit) throw new Error("выберите долг в таблице");
    await api(`/debts/${state.edit}/payment`, {
      method: "POST",
      reason: reasonOrThrow(),
      body: {
        debt_id: state.edit,
        amount_ton: Number(val("pay_ton")),
        amount_money: Number(val("pay_money")),
        payment_method: val("payment_method"),
      },
    });
    await refresh();
  } catch (e) {
    err.hidden = false;
    err.textContent = e.message;
  }
}

async function showTrace() {
  const tableName = { receipt: "receipts", sale: "sales", debt: "debts" }[state.view];
  const box = $("#trace");
  const entries = listOf(await api(`/audit?table=${tableName}&record_id=${state.edit}&limit=20`));
  box.hidden = false;
  box.innerHTML = entries.length ? entries.map((e) => `<div><b>${esc(e.action)}</b> ${esc(new Date(e.created_at).toLocaleString("ru"))} · ${esc(e.user_name || "—")}<br>${esc(e.reason || "без причины")}<br>${esc((e.changed_fields || []).join(", "))}</div>`).join("") : "Следов нет";
}

function pick(id) {
  state.edit = id;
  render();
}

async function loadRefs() {
  const [products, parties, loaders, units] = await Promise.all([
    api("/products?page_size=100"),
    api("/counterparties?page_size=100"),
    api("/loaders"),
    api("/units"),
  ]);
  state.refs.products = listOf(products);
  state.refs.parties = listOf(parties);
  state.refs.loaders = listOf(loaders);
  state.refs.units = listOf(units);
}

async function refresh() {
  const q = encodeURIComponent(state.search);
  if (state.view === "stock") {
    const all = listOf(await api("/stock"));
    state.rows = state.search
      ? all.filter((s) => `${s.sku} ${s.name}`.toLowerCase().includes(state.search.toLowerCase()))
      : all;
  } else if (state.view === "receipt") {
    state.rows = listOf(await api(`/receipts?page_size=100&search=${q}`));
  } else if (state.view === "sale") {
    state.rows = listOf(await api(`/sales?page_size=100&search=${q}`));
  } else if (state.view === "debt") {
    state.rows = listOf(await api(`/debts?page_size=100&search=${q}`));
  } else if (state.view === "loader") {
    state.rows = listOf(await api("/productivity"));
    if (state.search) {
      const needle = state.search.toLowerCase();
      state.rows = state.rows.filter((r) => String(r.full_name || "").toLowerCase().includes(needle));
    }
  } else if (state.view === "audit") {
    state.rows = listOf(await api(`/audit?limit=100&search=${q}`));
  }
  await loadRefs();
  render();
}

let timer;
$("#search")?.addEventListener("input", (ev) => {
  state.search = ev.target.value.trim();
  clearTimeout(timer);
  timer = setTimeout(refresh, 120);
});
document.querySelectorAll("nav button").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.view = btn.dataset.view;
    state.edit = null;
    refresh();
  });
});
document.addEventListener("keydown", (ev) => {
  if (ev.key === "/" && document.activeElement !== $("#search")) {
    ev.preventDefault();
    $("#search").focus();
    $("#search").select();
  }
  if (ev.altKey && ev.key >= "1" && ev.key <= "6") {
    state.view = views[Number(ev.key) - 1];
    state.edit = null;
    refresh();
  }
});

$("#login-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const fd = new FormData(ev.target);
  const err = $("#login-error");
  try {
    const res = oneOf(await api("/auth/login", {
      method: "POST",
      body: { username: fd.get("username"), password: fd.get("password") },
    }));
    sessionStorage.setItem(TOKEN_KEY, res.token);
    sessionStorage.setItem(USER_KEY, JSON.stringify(res.user));
    err.hidden = true;
    showDesk();
    await refresh();
  } catch (e) {
    err.hidden = false;
    err.textContent = e.message;
  }
});
$("#logout").addEventListener("click", () => {
  sessionStorage.clear();
  showLogin();
});

if (sessionStorage.getItem(TOKEN_KEY)) {
  showDesk();
  refresh().catch(() => showLogin());
}
