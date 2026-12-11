'use strict';

const STORAGE_KEY = 'paymentSchedule.v1';
const SOON_DAYS = 3; 

const FREQUENCIES = {
  once:      { label: 'Одноразово' },
  weekly:    { label: 'Щотижня', days: 7 },
  monthly:   { label: 'Щомісяця', months: 1 },
  quarterly: { label: 'Щокварталу', months: 3 },
  yearly:    { label: 'Щороку', months: 12 },
};

const CATEGORIES = {
  housing:       'Житло',
  utilities:     'Комунальні послуги',
  credit:        'Кредити',
  subscriptions: 'Підписки',
  insurance:     'Страхування',
  education:     'Навчання',
  other:         'Інше',
};

const MONTHS = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень',
  'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const MONTHS_GEN = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня',
  'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const WEEKDAYS = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

const money = new Intl.NumberFormat('uk-UA', { style: 'currency', currency: 'UAH' });


const pad = (n) => String(n).padStart(2, '0');
const toISO = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`; // m — від 0
const parseISO = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return { y, m: m - 1, d };
};
const daysInMonth = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const dayNumber = (s) => {
  const { y, m, d } = parseISO(s);
  return Date.UTC(y, m, d) / 86400000;
};
const fromDayNumber = (n) => {
  const dt = new Date(n * 86400000);
  return toISO(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
};
const weekdayOf = (s) => new Date(dayNumber(s) * 86400000).getUTCDay();
const todayISO = () => {
  const t = new Date();
  return toISO(t.getFullYear(), t.getMonth(), t.getDate());
};
const formatDate = (s) => {
  const { y, m, d } = parseISO(s);
  return `${d} ${MONTHS_GEN[m]} ${y}`;
};

// Розрахунок дат платежів

function occurrencesInMonth(p, y, m) {
  const first = toISO(y, m, 1);
  const last = toISO(y, m, daysInMonth(y, m));
  const result = [];

  if (p.start > last || (p.end && p.end < first)) return result;

  const freq = FREQUENCIES[p.freq];

  if (p.freq === 'once') {
    if (p.start >= first) result.push(p.start);
  } else if (freq.days) {
    const start = dayNumber(p.start);
    const from = dayNumber(first);
    const to = dayNumber(last);
    const k = Math.max(0, Math.ceil((from - start) / freq.days));
    for (let n = start + k * freq.days; n <= to; n += freq.days) {
      result.push(fromDayNumber(n));
    }
  } else {
    const s = parseISO(p.start);
    const diff = (y * 12 + m) - (s.y * 12 + s.m);
    if (diff >= 0 && diff % freq.months === 0) {
      // 31-ше число в коротшому місяці переноситься на останній день місяця
      result.push(toISO(y, m, Math.min(s.d, daysInMonth(y, m))));
    }
  }

  return result.filter((date) => date >= p.start && (!p.end || date <= p.end));
}

// Найближча неоплачена дата платежу
function nextOccurrence(p, fromDate) {
  let { y, m } = parseISO(fromDate);
  for (let i = 0; i < 14; i++) {
    const found = occurrencesInMonth(p, y, m).find((d) => d >= fromDate);
    if (found) return found;
    m += 1;
    if (m > 11) { m = 0; y += 1; }
  }
  return null;
}

// Стан і збереження

const state = {
  payments: [],
  paid: {},
  viewYear: 0,
  viewMonth: 0,
  selectedDay: null,
  category: 'all',
};

const paidKey = (id, date) => `${id}|${date}`;

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      state.payments = Array.isArray(data.payments) ? data.payments : [];
      state.paid = data.paid && typeof data.paid === 'object' ? data.paid : {};
      return;
    }
  } catch (err) {
    console.warn('Не вдалося прочитати збережені дані:', err);
  }
  seedDemo();
  save();
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      payments: state.payments,
      paid: state.paid,
    }));
  } catch (err) {
    console.warn('Не вдалося зберегти дані:', err);
  }
}

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// Приклад даних
function seedDemo() {
  const t = parseISO(todayISO());
  const yearStart = (d) => toISO(t.y, 0, d);
  const addMonths = (n, d) => {
    const total = t.y * 12 + t.m + n;
    const y = Math.floor(total / 12);
    const m = total % 12;
    return toISO(y, m, Math.min(d, daysInMonth(y, m)));
  };

  state.payments = [
    { id: uid(), name: 'Оренда квартири', amount: 14000, category: 'housing', freq: 'monthly', start: yearStart(5), end: '', note: 'Переказ власнику' },
    { id: uid(), name: 'Комунальні послуги', amount: 2350, category: 'utilities', freq: 'monthly', start: yearStart(20), end: '', note: 'Газ, вода, світло' },
    { id: uid(), name: 'Домашній інтернет', amount: 300, category: 'utilities', freq: 'monthly', start: yearStart(12), end: '', note: '' },
    { id: uid(), name: 'Кредит на ноутбук', amount: 2150, category: 'credit', freq: 'monthly', start: addMonths(-4, 10), end: addMonths(7, 10), note: 'Розстрочка на 12 місяців' },
    { id: uid(), name: 'Стрімінговий сервіс', amount: 199, category: 'subscriptions', freq: 'monthly', start: yearStart(25), end: '', note: '' },
    { id: uid(), name: 'Тренування з тренером', amount: 450, category: 'other', freq: 'weekly', start: addMonths(-1, 3), end: '', note: '' },
    { id: uid(), name: 'Курси англійської', amount: 6000, category: 'education', freq: 'quarterly', start: addMonths(-2, 1), end: '', note: '' },
    { id: uid(), name: 'Страхування авто (ОСЦПВ)', amount: 3900, category: 'insurance', freq: 'yearly', start: addMonths(0, 28), end: '', note: '' },
  ];

  // Усі платежі, що вже минули, позначаємо як оплачені,
  // крім останніх комунальних
  const today = todayISO();
  const past = [];
  for (let total = (t.y - 1) * 12; total <= t.y * 12 + t.m; total++) {
    const y = Math.floor(total / 12);
    const m = total % 12;
    for (const p of state.payments) {
      for (const date of occurrencesInMonth(p, y, m)) {
        if (date < today) past.push({ p, date });
      }
    }
  }
  const overdue = past.filter((x) => x.p.name === 'Комунальні послуги').pop();
  state.paid = {};
  for (const x of past) {
    if (x !== overdue) state.paid[paidKey(x.p.id, x.date)] = true;
  }
}

// Utils
const $ = (sel) => document.querySelector(sel);

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'style') node.style.cssText = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key in node && typeof value !== 'string') node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

const catColor = (cat) => `--chip: var(--cat-${CATEGORIES[cat] ? cat : 'other'})`;

function pluralPayments(n) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} платіж`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} платежі`;
  return `${n} платежів`;
}

function statusOf(date, isPaid, today) {
  if (isPaid) return { key: 'paid', label: 'Оплачено' };
  if (date < today) return { key: 'overdue', label: 'Прострочено' };
  if (date === today) return { key: 'today', label: 'Сьогодні' };
  if (dayNumber(date) - dayNumber(today) <= SOON_DAYS) return { key: 'soon', label: 'Скоро' };
  return { key: 'planned', label: 'Заплановано' };
}

// Усі платежі обраного місяця
function monthEntries() {
  const today = todayISO();
  const entries = [];
  for (const p of state.payments) {
    if (state.category !== 'all' && p.category !== state.category) continue;
    for (const date of occurrencesInMonth(p, state.viewYear, state.viewMonth)) {
      const isPaid = Boolean(state.paid[paidKey(p.id, date)]);
      entries.push({ payment: p, date, isPaid, status: statusOf(date, isPaid, today) });
    }
  }
  entries.sort((a, b) => a.date.localeCompare(b.date) || a.payment.name.localeCompare(b.payment.name, 'uk'));
  return entries;
}

// Рендер

function render() {
  const entries = monthEntries();
  $('#monthLabel').textContent = `${MONTHS[state.viewMonth]} ${state.viewYear}`;
  renderSummary(entries);
  renderCalendar(entries);
  renderSchedule(entries);
  renderPayments();
}

function renderSummary(entries) {
  let total = 0, paid = 0, overdue = 0, overdueCount = 0, leftCount = 0;
  for (const e of entries) {
    total += e.payment.amount;
    if (e.isPaid) {
      paid += e.payment.amount;
    } else {
      leftCount += 1;
      if (e.status.key === 'overdue') { overdue += e.payment.amount; overdueCount += 1; }
    }
  }
  $('#sumTotal').textContent = money.format(total);
  $('#countTotal').textContent = pluralPayments(entries.length);
  $('#sumPaid').textContent = money.format(paid);
  $('#progressBar').style.width = total ? `${(paid / total) * 100}%` : '0';
  $('#sumLeft').textContent = money.format(total - paid);
  $('#countLeft').textContent = leftCount ? pluralPayments(leftCount) : 'Усе сплачено';
  $('#sumOverdue').textContent = money.format(overdue);
  $('#countOverdue').textContent = overdueCount ? pluralPayments(overdueCount) : 'Немає';
}

function renderCalendar(entries) {
  const grid = $('#calendar');
  const { viewYear: y, viewMonth: m } = state;
  const today = todayISO();
  const byDate = new Map();
  for (const e of entries) {
    if (!byDate.has(e.date)) byDate.set(e.date, []);
    byDate.get(e.date).push(e);
  }

  const cells = [];
  const offset = (weekdayOf(toISO(y, m, 1)) + 6) % 7; // тиждень починається з понеділка
  for (let i = 0; i < offset; i++) cells.push(el('div', { class: 'day empty-cell', 'aria-hidden': 'true' }));

  for (let d = 1; d <= daysInMonth(y, m); d++) {
    const date = toISO(y, m, d);
    const dayEntries = byDate.get(date) || [];
    const wd = weekdayOf(date);
    const classes = ['day'];
    if (wd === 0 || wd === 6) classes.push('weekend');
    if (date === today) classes.push('today');
    if (date === state.selectedDay) classes.push('selected');
    if (dayEntries.some((e) => e.status.key === 'overdue')) classes.push('has-overdue');
    else if (dayEntries.length && dayEntries.every((e) => e.isPaid)) classes.push('all-paid');

    const sum = dayEntries.reduce((acc, e) => acc + e.payment.amount, 0);
    const label = dayEntries.length
      ? `${formatDate(date)}: ${pluralPayments(dayEntries.length)} на ${money.format(sum)}`
      : formatDate(date);

    const chips = dayEntries.slice(0, 3).map((e) =>
      el('span', { class: `chip${e.isPaid ? ' paid' : ''}`, style: catColor(e.payment.category) }, e.payment.name));
    if (dayEntries.length > 3) chips.push(el('span', { class: 'chip-more' }, `+${dayEntries.length - 3}`));

    cells.push(el('button', {
      type: 'button',
      class: classes.join(' '),
      dataset: { date },
      'aria-label': label,
      'aria-pressed': date === state.selectedDay ? 'true' : 'false',
      title: label,
    }, el('span', { class: 'day-num' }, d), chips));
  }

  grid.replaceChildren(...cells);
}

function renderSchedule(entries) {
  const list = $('#scheduleList');
  const shown = state.selectedDay ? entries.filter((e) => e.date === state.selectedDay) : entries;

  $('#dayFilter').hidden = !state.selectedDay;
  if (state.selectedDay) $('#dayFilterLabel').textContent = `Показано: ${formatDate(state.selectedDay)}`;
  $('#scheduleTitle').textContent = `Платежі: ${MONTHS[state.viewMonth].toLowerCase()} ${state.viewYear}`;

  list.replaceChildren(...shown.map((e) => {
    const { payment: p, date, isPaid, status } = e;
    const { d } = parseISO(date);
    const id = `chk-${p.id}-${date}`;
    const meta = [CATEGORIES[p.category] || CATEGORIES.other, FREQUENCIES[p.freq].label.toLowerCase()];
    if (p.note) meta.push(p.note);

    return el('li', { class: `item is-${status.key}`, style: catColor(p.category) },
      el('input', {
        type: 'checkbox',
        id,
        checked: isPaid,
        dataset: { id: p.id, date },
        'aria-label': `${p.name}, ${formatDate(date)}: позначити як оплачений`,
      }),
      el('label', { class: 'item-date', for: id },
        el('strong', {}, d),
        el('span', {}, WEEKDAYS[weekdayOf(date)])),
      el('div', { class: 'item-main' },
        el('div', { class: 'item-name', title: p.name }, p.name),
        el('div', { class: 'item-meta' }, meta.join(' · '))),
      el('div', { class: 'item-right' },
        el('div', { class: 'item-amount' }, money.format(p.amount)),
        el('span', { class: `badge badge-${status.key}` }, status.label)));
  }));

  $('#scheduleEmpty').hidden = shown.length > 0;
}

function renderPayments() {
  const body = $('#paymentsBody');
  const today = todayISO();
  const rows = [...state.payments]
    .sort((a, b) => a.name.localeCompare(b.name, 'uk'))
    .map((p) => {
      const next = nextOccurrence(p, today);
      let nextCell;
      if (next) nextCell = formatDate(next);
      else if (p.start > today) nextCell = formatDate(p.start);
      else nextCell = el('span', { class: 'ended' }, 'Завершено');

      let freqText = FREQUENCIES[p.freq].label;
      if (p.end && p.freq !== 'once') freqText += ` до ${formatDate(p.end)}`;

      return el('tr', {},
        el('td', { class: 'name-cell' }, p.name, p.note ? el('small', {}, p.note) : null),
        el('td', {}, el('span', { class: 'cat-dot', style: catColor(p.category) }), CATEGORIES[p.category] || CATEGORIES.other),
        el('td', {}, freqText),
        el('td', { class: 'num' }, money.format(p.amount)),
        el('td', {}, nextCell),
        el('td', { class: 'actions' },
          el('button', { type: 'button', class: 'icon-btn', dataset: { action: 'edit', id: p.id } }, 'Змінити'),
          el('button', { type: 'button', class: 'icon-btn danger', dataset: { action: 'delete', id: p.id } }, 'Видалити')));
    });

  body.replaceChildren(...rows);
  $('#paymentsEmpty').hidden = rows.length > 0;
  $('.payments-table').hidden = rows.length === 0;

  const monthlyTotal = state.payments
    .filter((p) => p.freq === 'monthly' && (!p.end || p.end >= today))
    .reduce((acc, p) => acc + p.amount, 0);
  $('#paymentsCount').textContent = rows.length
    ? `${pluralPayments(rows.length)} · щомісячні: ${money.format(monthlyTotal)}`
    : '';
}

// Форма

const dialog = $('#paymentDialog');
const form = $('#paymentForm');

function fillSelect(select, options, withAll) {
  const items = Object.entries(options).map(([value, label]) =>
    el('option', { value }, typeof label === 'string' ? label : label.label));
  if (withAll) items.unshift(el('option', { value: 'all' }, 'Усі категорії'));
  select.replaceChildren(...items);
}

function openForm(payment) {
  form.reset();
  clearErrors();
  const f = form.elements;
  if (payment) {
    $('#dialogTitle').textContent = 'Редагування платежу';
    f.id.value = payment.id;
    f.name.value = payment.name;
    f.amount.value = payment.amount;
    f.category.value = payment.category;
    f.freq.value = payment.freq;
    f.start.value = payment.start;
    f.end.value = payment.end || '';
    f.note.value = payment.note || '';
  } else {
    $('#dialogTitle').textContent = 'Новий платіж';
    f.id.value = '';
    f.category.value = 'other';
    f.freq.value = 'monthly';

    const t = parseISO(todayISO());
    f.start.value = state.selectedDay
      || (t.y === state.viewYear && t.m === state.viewMonth ? todayISO() : toISO(state.viewYear, state.viewMonth, 1));
  }
  updateFreqFields();
  dialog.showModal();
  f.name.focus();
}

function updateFreqFields() {
  const once = form.elements.freq.value === 'once';
  $('#endField').hidden = once;
  $('#startLabel').textContent = once ? 'Дата платежу' : 'Перший платіж';
}

function clearErrors() {
  form.querySelectorAll('.error').forEach((e) => { e.textContent = ''; });
  form.querySelectorAll('[aria-invalid]').forEach((e) => e.removeAttribute('aria-invalid'));
}

function setError(name, message) {
  const input = form.elements[name];
  input.setAttribute('aria-invalid', 'true');
  form.querySelector(`.error[data-for="${name}"]`).textContent = message;
}

function validate() {
  clearErrors();
  const f = form.elements;
  const errors = [];
  const name = f.name.value.trim();
  const amount = Number(f.amount.value);

  if (!name) errors.push(['name', 'Вкажіть назву платежу.']);
  if (!f.amount.value || !Number.isFinite(amount) || amount <= 0) errors.push(['amount', 'Сума має бути більшою за нуль.']);
  else if (amount > 1e9) errors.push(['amount', 'Занадто велика сума.']);
  if (!f.start.value) errors.push(['start', 'Оберіть дату.']);
  if (f.freq.value !== 'once' && f.end.value && f.start.value && f.end.value < f.start.value) {
    errors.push(['end', 'Дата завершення не може бути раніше за перший платіж.']);
  }

  errors.forEach(([field, msg]) => setError(field, msg));
  if (errors.length) f[errors[0][0]].focus();
  return errors.length === 0;
}

function submitForm(event) {
  event.preventDefault();
  if (!validate()) return;

  const f = form.elements;
  const data = {
    id: f.id.value || uid(),
    name: f.name.value.trim(),
    amount: Math.round(Number(f.amount.value) * 100) / 100,
    category: f.category.value,
    freq: f.freq.value,
    start: f.start.value,
    end: f.freq.value === 'once' ? '' : f.end.value,
    note: f.note.value.trim(),
  };

  const index = state.payments.findIndex((p) => p.id === data.id);
  if (index >= 0) {
    const old = state.payments[index];
    state.payments[index] = data;
    if (old.start !== data.start || old.freq !== data.freq || old.end !== data.end) {
      for (const key of Object.keys(state.paid)) {
        const [id, date] = key.split('|');
        if (id !== data.id) continue;
        const { y, m } = parseISO(date);
        if (!occurrencesInMonth(data, y, m).includes(date)) delete state.paid[key];
      }
    }
  } else {
    state.payments.push(data);
  }

  save();
  dialog.close();
  render();
}

// Дії

function setMonth(y, m) {
  const total = y * 12 + m;
  state.viewYear = Math.floor(total / 12);
  state.viewMonth = ((total % 12) + 12) % 12;
  state.selectedDay = null;
  render();
}

function deletePayment(id) {
  const p = state.payments.find((x) => x.id === id);
  if (!p || !confirm(`Видалити платіж «${p.name}»? Історію оплат також буде видалено.`)) return;
  state.payments = state.payments.filter((x) => x.id !== id);
  for (const key of Object.keys(state.paid)) {
    if (key.startsWith(`${id}|`)) delete state.paid[key];
  }
  save();
  render();
}

function exportCsv() {
  const entries = monthEntries();
  if (!entries.length) {
    alert('У цьому місяці немає платежів для експорту.');
    return;
  }
  const esc = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [['Дата', 'Назва', 'Категорія', 'Періодичність', 'Сума, грн', 'Статус', 'Примітка'].map(esc).join(';')];
  for (const e of entries) {
    const p = e.payment;
    lines.push([
      e.date,
      p.name,
      CATEGORIES[p.category] || CATEGORIES.other,
      FREQUENCIES[p.freq].label,
      p.amount.toFixed(2).replace('.', ','),
      e.status.label,
      p.note || '',
    ].map(esc).join(';'));
  }
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: `platezhi-${state.viewYear}-${pad(state.viewMonth + 1)}.csv` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Ініціалізація

function init() {
  load();

  fillSelect($('#categorySelect'), CATEGORIES);
  fillSelect($('#categoryFilter'), CATEGORIES, true);
  fillSelect($('#freqSelect'), FREQUENCIES);

  const t = parseISO(todayISO());
  state.viewYear = t.y;
  state.viewMonth = t.m;

  $('#addPaymentBtn').addEventListener('click', () => openForm(null));
  $('#prevMonth').addEventListener('click', () => setMonth(state.viewYear, state.viewMonth - 1));
  $('#nextMonth').addEventListener('click', () => setMonth(state.viewYear, state.viewMonth + 1));
  $('#todayBtn').addEventListener('click', () => {
    const now = parseISO(todayISO());
    setMonth(now.y, now.m);
  });

  $('#categoryFilter').addEventListener('change', (e) => {
    state.category = e.target.value;
    render();
  });
  $('#exportCsv').addEventListener('click', exportCsv);
  $('#clearDay').addEventListener('click', () => {
    state.selectedDay = null;
    render();
  });

  $('#calendar').addEventListener('click', (e) => {
    const cell = e.target.closest('button.day');
    if (!cell) return;
    state.selectedDay = state.selectedDay === cell.dataset.date ? null : cell.dataset.date;
    render();
    const focusTarget = $(`#calendar button[data-date="${cell.dataset.date}"]`);
    if (focusTarget) focusTarget.focus();
  });

  $('#scheduleList').addEventListener('change', (e) => {
    const box = e.target;
    if (box.type !== 'checkbox') return;
    const key = paidKey(box.dataset.id, box.dataset.date);
    if (box.checked) state.paid[key] = true;
    else delete state.paid[key];
    save();
    render();
    const again = document.getElementById(box.id);
    if (again) again.focus();
  });

  $('#paymentsBody').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'edit') {
      openForm(state.payments.find((p) => p.id === btn.dataset.id));
    } else if (btn.dataset.action === 'delete') {
      deletePayment(btn.dataset.id);
    }
  });

  form.addEventListener('submit', submitForm);
  form.elements.freq.addEventListener('change', updateFreqFields);
  $('#cancelDialog').addEventListener('click', () => dialog.close());

  // Синхронізація між вкладками
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY) return;
    load();
    render();
  });

  render();
}

init();
