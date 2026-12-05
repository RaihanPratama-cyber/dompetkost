// DompetKost, pure finance logic (no DOM, no storage).
// Usable in the browser (ES module) and in Node tests.
// All money is integer IDR (rupiah). Dates are "YYYY-MM-DD" strings.

export const INCOME_CATEGORIES = ['Allowance', 'Part-time', 'Scholarship', 'Other income'];
export const EXPENSE_CATEGORIES = [
  'Food', 'Transport', 'Rent', 'Internet & Data',
  'Study', 'Entertainment', 'Health', 'Other expense',
];
export const ALL_CATEGORIES = [...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES];

export function uid() {
  return 'tx_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function createStore() {
  return { transactions: [], budgets: {}, goal: null };
}

export function monthKey(dateStr) {
  return String(dateStr).slice(0, 7); // "YYYY-MM-DD" -> "YYYY-MM"
}

export function isValidDateStr(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function validateTransaction(tx) {
  const errors = [];
  if (!tx || typeof tx !== 'object') return ['Transaction must be an object.'];
  if (tx.type !== 'income' && tx.type !== 'expense') errors.push('Type must be income or expense.');
  if (typeof tx.amount !== 'number' || !Number.isFinite(tx.amount) || tx.amount <= 0) {
    errors.push('Amount must be a positive number.');
  } else if (!Number.isInteger(tx.amount)) {
    errors.push('Amount must be a whole number of rupiah.');
  }
  const cats = tx.type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  if (!cats.includes(tx.category)) errors.push('Unknown category for this type: ' + String(tx.category));
  if (!isValidDateStr(tx.date)) errors.push('Date must be a valid YYYY-MM-DD date.');
  if (tx.note !== undefined && typeof tx.note !== 'string') errors.push('Note must be text.');
  if (typeof tx.note === 'string' && tx.note.length > 120) errors.push('Note is too long (max 120 characters).');
  return errors;
}

export function addTransaction(store, tx) {
  const errors = validateTransaction(tx);
  if (errors.length) return { ok: false, errors };
  const item = {
    id: tx.id || uid(),
    type: tx.type,
    amount: tx.amount,
    category: tx.category,
    date: tx.date,
    note: (tx.note || '').trim(),
  };
  store.transactions.push(item);
  return { ok: true, item };
}

export function removeTransaction(store, id) {
  const before = store.transactions.length;
  store.transactions = store.transactions.filter((t) => t.id !== id);
  return store.transactions.length < before;
}

export function updateTransaction(store, id, patch) {
  const item = store.transactions.find((t) => t.id === id);
  if (!item) return { ok: false, errors: ['Transaction not found.'] };
  const next = { ...item, ...patch, id: item.id };
  const errors = validateTransaction(next);
  if (errors.length) return { ok: false, errors };
  Object.assign(item, next);
  return { ok: true, item };
}

export function transactionsInMonth(store, ym) {
  return store.transactions.filter((t) => monthKey(t.date) === ym);
}

export function summarize(store, ym) {
  const list = transactionsInMonth(store, ym);
  let income = 0;
  let expense = 0;
  const byCategory = {};
  for (const t of list) {
    if (t.type === 'income') income += t.amount;
    else expense += t.amount;
    byCategory[t.category] = (byCategory[t.category] || 0) + t.amount;
  }
  return { income, expense, balance: income - expense, byCategory, count: list.length };
}

export function categoryTotals(store, ym, type) {
  const out = {};
  for (const t of transactionsInMonth(store, ym)) {
    if (t.type === type) out[t.category] = (out[t.category] || 0) + t.amount;
  }
  return out;
}

// Budgets: { [expenseCategory]: monthlyLimit }, limits are positive integers.
export function setBudget(store, category, limit) {
  if (!EXPENSE_CATEGORIES.includes(category)) return { ok: false, errors: ['Unknown expense category.'] };
  if (typeof limit !== 'number' || !Number.isFinite(limit) || limit < 0 || !Number.isInteger(limit)) {
    return { ok: false, errors: ['Budget limit must be a whole number of rupiah, 0 or more.'] };
  }
  if (limit === 0) delete store.budgets[category];
  else store.budgets[category] = limit;
  return { ok: true };
}

export function budgetStatus(store, ym) {
  const spent = categoryTotals(store, ym, 'expense');
  return EXPENSE_CATEGORIES.map((cat) => {
    const limit = store.budgets[cat] || 0;
    const used = spent[cat] || 0;
    return {
      category: cat,
      limit,
      spent: used,
      remaining: limit - used,
      pct: limit > 0 ? Math.round((used / limit) * 100) : 0,
      over: limit > 0 && used > limit,
    };
  }).filter((b) => b.limit > 0 || b.spent > 0);
}

// Forecast: how many days the current balance lasts at the month's average
// daily spend so far. Returns null when it cannot be computed.
export function daysOfMoneyLeft(store, ym, asOfDateStr) {
  const s = summarize(store, ym);
  if (s.balance <= 0) return 0;
  const day = Number(String(asOfDateStr).slice(8, 10));
  if (!Number.isInteger(day) || day < 1) return null;
  const avgDaily = s.expense / day;
  if (avgDaily <= 0) return null;
  return Math.floor(s.balance / avgDaily);
}

export function setGoal(store, name, target, saved) {
  if (typeof name !== 'string' || !name.trim()) return { ok: false, errors: ['Goal needs a name.'] };
  if (!Number.isInteger(target) || target <= 0) return { ok: false, errors: ['Goal target must be a positive whole number.'] };
  if (!Number.isInteger(saved) || saved < 0) return { ok: false, errors: ['Saved amount must be a whole number, 0 or more.'] };
  store.goal = { name: name.trim(), target, saved };
  return { ok: true };
}

export function goalProgress(store) {
  if (!store.goal) return null;
  const { name, target, saved } = store.goal;
  return { name, target, saved, pct: Math.min(100, Math.round((saved / target) * 100)), remaining: Math.max(0, target - saved) };
}

export function exportData(store) {
  return JSON.stringify(store, null, 2);
}

export function importData(jsonText) {
  let data;
  try {
    data = JSON.parse(jsonText);
  } catch {
    return { ok: false, errors: ['File is not valid JSON.'] };
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.transactions)) {
    return { ok: false, errors: ['File does not look like DompetKost data.'] };
  }
  const store = createStore();
  for (const tx of data.transactions) {
    const r = addTransaction(store, tx);
    if (!r.ok) return { ok: false, errors: ['Bad transaction in file: ' + r.errors.join(' ')] };
  }
  if (data.budgets && typeof data.budgets === 'object') {
    for (const [cat, limit] of Object.entries(data.budgets)) {
      const r = setBudget(store, cat, limit);
      if (!r.ok) return { ok: false, errors: ['Bad budget in file: ' + r.errors.join(' ')] };
    }
  }
  if (data.goal) {
    const r = setGoal(store, data.goal.name, data.goal.target, data.goal.saved);
    if (!r.ok) return { ok: false, errors: ['Bad goal in file: ' + r.errors.join(' ')] };
  }
  return { ok: true, store };
}

export function formatIDR(n) {
  return 'Rp ' + Number(n).toLocaleString('id-ID');
}

export function monthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  const names = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];
  return names[m - 1] + ' ' + y;
}

// Demo data: a realistic December 2026 month for an Indonesian boarding student.
export function seedDemoData() {
  const store = createStore();
  const demo = [
    ['income', 1500000, 'Allowance', '2026-12-01', 'Monthly allowance from parents'],
    ['income', 350000, 'Part-time', '2026-12-05', 'Weekend campus cafe shift'],
    ['expense', 18000, 'Food', '2026-12-01', 'Nasi padang lunch'],
    ['expense', 25000, 'Food', '2026-12-01', 'Groceries at warung'],
    ['expense', 12000, 'Transport', '2026-12-01', 'Bus to campus'],
    ['expense', 500000, 'Rent', '2026-12-02', 'Kost room, December'],
    ['expense', 15000, 'Food', '2026-12-02', 'Breakfast + coffee'],
    ['expense', 75000, 'Internet & Data', '2026-12-03', 'Monthly data package'],
    ['expense', 22000, 'Food', '2026-12-03', 'Dinner with friends'],
    ['expense', 45000, 'Study', '2026-12-04', 'Photocopies + notebook'],
    ['expense', 10000, 'Transport', '2026-12-04', 'Ojek to campus'],
    ['expense', 30000, 'Entertainment', '2026-12-05', 'Movie night'],
    ['expense', 20000, 'Food', '2026-12-05', 'Lunch'],
    ['expense', 60000, 'Health', '2026-12-06', 'Vitamins + medicine'],
    ['expense', 17000, 'Food', '2026-12-06', 'Dinner'],
  ];
  for (const [type, amount, category, date, note] of demo) {
    addTransaction(store, { type, amount, category, date, note });
  }
  setBudget(store, 'Food', 600000);
  setBudget(store, 'Transport', 150000);
  setBudget(store, 'Entertainment', 100000);
  setGoal(store, 'New laptop fund', 3000000, 1250000);
  return store;
}
