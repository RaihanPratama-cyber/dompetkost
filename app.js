// DompetKost, UI wiring. Pure logic lives in ./src/logic.js (unit-tested).
import {
  INCOME_CATEGORIES, EXPENSE_CATEGORIES,
  createStore, addTransaction, removeTransaction, updateTransaction,
  summarize, budgetStatus, daysOfMoneyLeft, setBudget, setGoal, goalProgress,
  exportData, importData, formatIDR, monthKey, monthLabel, seedDemoData,
} from './src/logic.js';

const STORAGE_KEY = 'dompetkost-v1';
const CHART_COLORS = ['#1f6f8b', '#e07a5f', '#81b29a', '#f2cc8f', '#6d597a', '#a7c957', '#bc6c25', '#457b9d'];

const $ = (id) => document.getElementById(id);
const todayStr = () => new Date().toISOString().slice(0, 10);

let store = load();
let currentMonth = monthKey(todayStr());
let editingId = null;
let filter = { type: 'all', category: 'all', search: '' };

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createStore();
    const r = importData(raw);
    return r.ok ? r.store : createStore();
  } catch {
    return createStore();
  }
}
function save() {
  try { localStorage.setItem(STORAGE_KEY, exportData(store)); } catch { /* storage full/blocked: app still works in memory */ }
}

function fillOptions(select, values) {
  select.innerHTML = values.map((v) => `<option value="${v}">${v}</option>`).join('');
}
function syncCategoryOptions() {
  const type = document.querySelector('input[name="type"]:checked').value;
  const cats = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  fillOptions($('category'), cats);
  if (!editingId) $('date').value = todayStr();
}
function shiftMonth(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

function render() {
  const s = summarize(store, currentMonth);
  $('monthLabel').textContent = monthLabel(currentMonth);
  $('sumIncome').textContent = formatIDR(s.income);
  $('sumExpense').textContent = formatIDR(s.expense);
  $('sumBalance').textContent = formatIDR(s.balance);
  $('sumIncomeCount').textContent = s.count + ' entries this month';
  $('sumExpenseCount').textContent = Object.keys(s.byCategory).length + ' categories used';
  $('sumBalanceNote').textContent = s.balance < 0 ? 'You spent more than you earned' : 'of this month\'s income';

  const asOf = currentMonth === monthKey(todayStr())
    ? todayStr()
    : currentMonth + '-' + new Date(Number(currentMonth.slice(0, 4)), Number(currentMonth.slice(5, 7)), 0).getDate();
  const days = daysOfMoneyLeft(store, currentMonth, asOf);
  $('sumDays').textContent = days === null ? '—' : days + (days === 1 ? ' day' : ' days');
  $('sumDaysNote').textContent = days === null
    ? 'add spending to see the forecast'
    : 'at your current daily spending';

  renderBudgets(s);
  renderGoal();
  renderDonut(s);
  renderTrend();
  renderList();
}

function renderBudgets(s) {
  const list = $('budgetList');
  const rows = budgetStatus(store, currentMonth);
  if (!rows.length) {
    list.innerHTML = '<li class="hint">No budgets set yet. Add one below to keep a category in check.</li>';
    return;
  }
  list.innerHTML = rows.map((b) => `
    <li>
      <div class="budget-head">
        <span>${b.category}</span>
        <span class="${b.over ? 'over' : ''}">${formatIDR(b.spent)} of ${formatIDR(b.limit)}${b.over ? ', over budget' : ''}</span>
      </div>
      <div class="bar"><span class="bar-fill${b.over ? ' over' : ''}" style="width:${Math.min(100, b.pct)}%"></span></div>
    </li>`).join('');
}

function renderGoal() {
  const g = goalProgress(store);
  $('goalEmpty').hidden = !!g;
  $('goalView').hidden = !g;
  if (!g) return;
  $('goalNameView').textContent = g.name;
  $('goalDetail').textContent = `${formatIDR(g.saved)} saved of ${formatIDR(g.target)}, ${formatIDR(g.remaining)} to go (${g.pct}%).`;
  const bar = $('goalBar');
  bar.setAttribute('aria-valuenow', String(g.pct));
  bar.setAttribute('aria-label', `Savings goal ${g.name}: ${g.pct} percent`);
  bar.querySelector('.bar-fill').style.width = g.pct + '%';
}

function renderDonut(s) {
  const canvas = $('donut');
  const ctx = canvas.getContext('2d');
  const entries = Object.entries(s.byCategory).filter(([c]) => EXPENSE_CATEGORIES.includes(c) && s.byCategory[c] > 0);
  const total = entries.reduce((a, [, v]) => a + v, 0);
  $('chartEmpty').hidden = total > 0;
  canvas.style.display = total > 0 ? '' : 'none';
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const legend = $('chartLegend');
  if (!total) { legend.innerHTML = ''; return; }
  let angle = -Math.PI / 2;
  const cx = canvas.width / 2, cy = canvas.height / 2, r = 95;
  entries.forEach(([cat, val], i) => {
    const slice = (val / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, angle, angle + slice);
    ctx.closePath();
    ctx.fillStyle = CHART_COLORS[i % CHART_COLORS.length];
    ctx.fill();
    angle += slice;
  });
  ctx.beginPath();
  ctx.arc(cx, cy, 52, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.fillStyle = '#1d2b33';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(formatIDR(total), cx, cy + 5);
  legend.innerHTML = entries.map(([cat, val], i) => `
    <li><span><span class="swatch" style="background:${CHART_COLORS[i % CHART_COLORS.length]}"></span>${cat}</span>
    <span>${formatIDR(val)} (${Math.round((val / total) * 100)}%)</span></li>`).join('');
}

function renderTrend() {
  const canvas = $('trend');
  const ctx = canvas.getContext('2d');
  const months = [];
  for (let i = 5; i >= 0; i--) months.push(shiftMonth(currentMonth, -i));
  const values = months.map((ym) => summarize(store, ym).expense);
  const max = Math.max(...values, 1);
  $('trendEmpty').hidden = values.some((v) => v > 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const barW = 56, gap = (canvas.width - barW * 6) / 7;
  months.forEach((ym, i) => {
    const h = (values[i] / max) * 150;
    const x = gap + i * (barW + gap);
    const y = 170 - h;
    ctx.fillStyle = ym === currentMonth ? '#1f6f8b' : '#9db8c2';
    ctx.fillRect(x, y, barW, h);
    ctx.fillStyle = '#1d2b33';
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(monthLabel(ym).slice(0, 3) + ' ' + ym.slice(2, 4), x + barW / 2, 190);
    if (values[i] > 0) ctx.fillText(formatIDR(values[i]), x + barW / 2, y - 6);
  });
}

function renderList() {
  const list = $('txList');
  let items = store.transactions
    .filter((t) => monthKey(t.date) === currentMonth)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  if (filter.type !== 'all') items = items.filter((t) => t.type === filter.type);
  if (filter.category !== 'all') items = items.filter((t) => t.category === filter.category);
  if (filter.search) {
    const q = filter.search.toLowerCase();
    items = items.filter((t) => (t.note || '').toLowerCase().includes(q));
  }
  $('listEmpty').hidden = items.length > 0;
  list.innerHTML = items.map((t) => `
    <li>
      <div class="tx-main">
        <div class="tx-note">${t.note ? escapeHtml(t.note) : t.category}</div>
        <div class="tx-meta">${t.category} · ${t.date}</div>
      </div>
      <span class="tx-amount ${t.type}">${t.type === 'income' ? '+' : '−'}${formatIDR(t.amount)}</span>
      <div class="tx-actions">
        <button type="button" data-edit="${t.id}">Edit</button>
        <button type="button" data-del="${t.id}">Delete</button>
      </div>
    </li>`).join('');
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function showError(el, msg) {
  el.textContent = msg;
  el.hidden = !msg;
}

// ---- transaction form ----
function resetTxForm() {
  editingId = null;
  $('txForm').reset();
  $('formTitle').textContent = 'Add a transaction';
  $('submitBtn').textContent = 'Add transaction';
  $('cancelEditBtn').hidden = true;
  showError($('formError'), '');
  syncCategoryOptions();
}
$('txForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const type = document.querySelector('input[name="type"]:checked').value;
  const data = {
    type,
    amount: Number($('amount').value),
    category: $('category').value,
    date: $('date').value,
    note: $('note').value,
  };
  const r = editingId ? updateTransaction(store, editingId, data) : addTransaction(store, data);
  if (!r.ok) { showError($('formError'), r.errors.join(' ')); return; }
  save();
  resetTxForm();
  render();
});
$('cancelEditBtn').addEventListener('click', resetTxForm);
document.querySelectorAll('input[name="type"]').forEach((r) => r.addEventListener('change', syncCategoryOptions));
$('txList').addEventListener('click', (e) => {
  const editId = e.target.dataset.edit;
  const delId = e.target.dataset.del;
  if (editId) {
    const t = store.transactions.find((x) => x.id === editId);
    if (!t) return;
    editingId = t.id;
    document.querySelector(`input[name="type"][value="${t.type}"]`).checked = true;
    syncCategoryOptions();
    $('category').value = t.category;
    $('amount').value = t.amount;
    $('date').value = t.date;
    $('note').value = t.note || '';
    $('formTitle').textContent = 'Edit transaction';
    $('submitBtn').textContent = 'Save changes';
    $('cancelEditBtn').hidden = false;
    $('txForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  if (delId) {
    if (window.confirm('Delete this transaction?')) {
      removeTransaction(store, delId);
      save();
      render();
    }
  }
});

// ---- budgets ----
fillOptions($('budgetCategory'), EXPENSE_CATEGORIES);
$('budgetForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const r = setBudget(store, $('budgetCategory').value, Number($('budgetLimit').value));
  if (!r.ok) { showError($('budgetError'), r.errors.join(' ')); return; }
  showError($('budgetError'), '');
  $('budgetLimit').value = '';
  save();
  render();
});

// ---- goal ----
$('goalForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const r = setGoal(store, $('goalName').value, Number($('goalTarget').value), Number($('goalSaved').value || 0));
  if (!r.ok) { showError($('goalError'), r.errors.join(' ')); return; }
  showError($('goalError'), '');
  save();
  render();
});
$('goalEditBtn').addEventListener('click', () => {
  const g = store.goal;
  if (!g) return;
  $('goalName').value = g.name;
  $('goalTarget').value = g.target;
  $('goalSaved').value = g.saved;
  $('goalEmpty').hidden = false;
  $('goalView').hidden = true;
});

// ---- filters ----
fillOptions($('filterCategory'), ['all', ...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES]);
$('filterCategory').firstElementChild.textContent = 'All';
$('filterType').addEventListener('change', (e) => { filter.type = e.target.value; renderList(); });
$('filterCategory').addEventListener('change', (e) => { filter.category = e.target.value; renderList(); });
$('filterSearch').addEventListener('input', (e) => { filter.search = e.target.value; renderList(); });

// ---- month nav + data tools ----
$('prevMonth').addEventListener('click', () => { currentMonth = shiftMonth(currentMonth, -1); render(); });
$('nextMonth').addEventListener('click', () => { currentMonth = shiftMonth(currentMonth, 1); render(); });
$('seedBtn').addEventListener('click', () => {
  if (store.transactions.length && !window.confirm('Load demo data? Your current data will be replaced.')) return;
  store = seedDemoData();
  currentMonth = '2026-12';
  save();
  resetTxForm();
  render();
});
$('exportBtn').addEventListener('click', () => {
  const blob = new Blob([exportData(store)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'dompetkost-data.json';
  a.click();
  URL.revokeObjectURL(a.href);
});
$('importBtn').addEventListener('click', () => $('importFile').click());
$('importFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const text = await file.text();
  const r = importData(text);
  if (!r.ok) { window.alert('Could not import: ' + r.errors.join(' ')); return; }
  store = r.store;
  save();
  render();
  e.target.value = '';
});
$('resetBtn').addEventListener('click', () => {
  if (!window.confirm('Delete ALL DompetKost data in this browser? This cannot be undone.')) return;
  store = createStore();
  save();
  resetTxForm();
  render();
});

// ---- init ----
resetTxForm();
render();
