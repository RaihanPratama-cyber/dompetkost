// DompetKost logic tests. Run: npm test  (node --test)
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createStore, addTransaction, removeTransaction, updateTransaction,
  summarize, categoryTotals, setBudget, budgetStatus,
  daysOfMoneyLeft, setGoal, goalProgress,
  exportData, importData, formatIDR, monthKey, monthLabel,
  validateTransaction, seedDemoData, isValidDateStr,
} from '../src/logic.js';

const tx = (over = {}) => ({
  type: 'expense', amount: 20000, category: 'Food', date: '2026-12-03', note: 'Lunch', ...over,
});

describe('validation', () => {
  it('accepts a valid transaction', () => {
    assert.deepEqual(validateTransaction(tx()), []);
  });
  it('rejects zero and negative amounts', () => {
    assert.ok(validateTransaction(tx({ amount: 0 })).length > 0);
    assert.ok(validateTransaction(tx({ amount: -5 })).length > 0);
  });
  it('rejects non-integer amounts', () => {
    assert.ok(validateTransaction(tx({ amount: 10.5 })).length > 0);
  });
  it('rejects a wrong category for the type', () => {
    assert.ok(validateTransaction(tx({ category: 'Allowance' })).length > 0);
    assert.deepEqual(validateTransaction(tx({ type: 'income', category: 'Allowance' })), []);
  });
  it('rejects bad dates', () => {
    assert.ok(validateTransaction(tx({ date: '2026-13-01' })).length > 0);
    assert.ok(validateTransaction(tx({ date: '2026-02-30' })).length > 0);
    assert.ok(validateTransaction(tx({ date: 'yesterday' })).length > 0);
    assert.equal(isValidDateStr('2026-02-28'), true);
  });
  it('rejects a note over 120 characters', () => {
    assert.ok(validateTransaction(tx({ note: 'x'.repeat(121) })).length > 0);
  });
});

describe('add / remove / update', () => {
  it('adds and counts a transaction', () => {
    const s = createStore();
    const r = addTransaction(s, tx());
    assert.equal(r.ok, true);
    assert.equal(s.transactions.length, 1);
    assert.equal(s.transactions[0].id, r.item.id);
  });
  it('refuses an invalid transaction without adding it', () => {
    const s = createStore();
    const r = addTransaction(s, tx({ amount: -1 }));
    assert.equal(r.ok, false);
    assert.equal(s.transactions.length, 0);
  });
  it('removes by id and reports false for unknown id', () => {
    const s = createStore();
    const { item } = addTransaction(s, tx());
    assert.equal(removeTransaction(s, item.id), true);
    assert.equal(removeTransaction(s, item.id), false);
    assert.equal(s.transactions.length, 0);
  });
  it('updates amount and re-validates', () => {
    const s = createStore();
    const { item } = addTransaction(s, tx());
    assert.equal(updateTransaction(s, item.id, { amount: 35000 }).ok, true);
    assert.equal(s.transactions[0].amount, 35000);
    assert.equal(updateTransaction(s, item.id, { amount: 0 }).ok, false);
    assert.equal(s.transactions[0].amount, 35000);
    assert.equal(updateTransaction(s, 'nope', { amount: 1 }).ok, false);
  });
});

describe('summaries', () => {
  it('summarizes one month only', () => {
    const s = createStore();
    addTransaction(s, tx({ date: '2026-12-03' }));
    addTransaction(s, tx({ type: 'income', amount: 100000, category: 'Allowance', date: '2026-12-01' }));
    addTransaction(s, tx({ date: '2026-11-30' }));
    const m = summarize(s, '2026-12');
    assert.equal(m.income, 100000);
    assert.equal(m.expense, 20000);
    assert.equal(m.balance, 80000);
    assert.equal(m.count, 2);
    assert.deepEqual(summarize(s, '2026-11'), { income: 0, expense: 20000, balance: -20000, byCategory: { Food: 20000 }, count: 1 });
  });
  it('totals by category', () => {
    const s = createStore();
    addTransaction(s, tx({ amount: 10000 }));
    addTransaction(s, tx({ amount: 15000, category: 'Transport' }));
    assert.deepEqual(categoryTotals(s, '2026-12', 'expense'), { Food: 10000, Transport: 15000 });
  });
  it('empty month summarizes to zero', () => {
    const m = summarize(createStore(), '2026-12');
    assert.deepEqual(m, { income: 0, expense: 0, balance: 0, byCategory: {}, count: 0 });
  });
});

describe('budgets', () => {
  it('reports spent vs limit and flags over-budget', () => {
    const s = createStore();
    addTransaction(s, tx({ amount: 120000 }));
    setBudget(s, 'Food', 100000);
    const [b] = budgetStatus(s, '2026-12');
    assert.equal(b.category, 'Food');
    assert.equal(b.spent, 120000);
    assert.equal(b.remaining, -20000);
    assert.equal(b.pct, 120);
    assert.equal(b.over, true);
  });
  it('hides categories with no limit and no spend', () => {
    const s = createStore();
    setBudget(s, 'Food', 50000);
    assert.equal(budgetStatus(s, '2026-12').length, 1);
    assert.equal(budgetStatus(createStore(), '2026-12').length, 0);
  });
  it('removes a budget when limit is set to 0', () => {
    const s = createStore();
    setBudget(s, 'Food', 50000);
    setBudget(s, 'Food', 0);
    assert.equal(budgetStatus(s, '2026-12').length, 0);
  });
  it('rejects unknown categories and bad limits', () => {
    const s = createStore();
    assert.equal(setBudget(s, 'Allowance', 100).ok, false);
    assert.equal(setBudget(s, 'Food', -1).ok, false);
    assert.equal(setBudget(s, 'Food', 10.5).ok, false);
  });
});

describe('forecast and goal', () => {
  it('forecasts days of money left from average daily spend', () => {
    const s = createStore();
    addTransaction(s, tx({ type: 'income', amount: 1000000, category: 'Allowance', date: '2026-12-01' }));
    addTransaction(s, tx({ amount: 20000, date: '2026-12-02' }));
    // Day 2: spent 20.000 in 2 days -> avg 10.000/day; balance 980.000 -> 98 days.
    assert.equal(daysOfMoneyLeft(s, '2026-12', '2026-12-02'), 98);
  });
  it('returns 0 days when balance is not positive', () => {
    const s = createStore();
    addTransaction(s, tx({ amount: 5000 }));
    assert.equal(daysOfMoneyLeft(s, '2026-12', '2026-12-05'), 0);
  });
  it('returns null with no spending yet', () => {
    const s = createStore();
    addTransaction(s, tx({ type: 'income', amount: 100000, category: 'Allowance', date: '2026-12-01' }));
    assert.equal(daysOfMoneyLeft(s, '2026-12', '2026-12-01'), null);
  });
  it('tracks goal progress and remaining amount', () => {
    const s = createStore();
    setGoal(s, 'Laptop', 1000000, 250000);
    assert.deepEqual(goalProgress(s), { name: 'Laptop', target: 1000000, saved: 250000, pct: 25, remaining: 750000 });
    assert.equal(goalProgress(createStore()), null);
  });
  it('rejects a bad goal', () => {
    const s = createStore();
    assert.equal(setGoal(s, '', 100, 0).ok, false);
    assert.equal(setGoal(s, 'X', 0, 0).ok, false);
    assert.equal(setGoal(s, 'X', 100, -1).ok, false);
  });
});

describe('export / import', () => {
  it('round-trips data through JSON', () => {
    const s = seedDemoData();
    const r = importData(exportData(s));
    assert.equal(r.ok, true);
    assert.equal(r.store.transactions.length, s.transactions.length);
    assert.deepEqual(r.store.budgets, s.budgets);
    assert.deepEqual(r.store.goal, s.goal);
  });
  it('rejects broken JSON and wrong shapes', () => {
    assert.equal(importData('not json').ok, false);
    assert.equal(importData('{"a":1}').ok, false);
    assert.equal(importData('{"transactions":[{"type":"expense","amount":-1}]}').ok, false);
  });
});

describe('formatting helpers', () => {
  it('formats rupiah with Indonesian separators', () => {
    assert.equal(formatIDR(1500000), 'Rp 1.500.000');
    assert.equal(formatIDR(0), 'Rp 0');
  });
  it('builds month keys and labels', () => {
    assert.equal(monthKey('2026-12-25'), '2026-12');
    assert.equal(monthLabel('2026-12'), 'December 2026');
  });
});

describe('demo seed', () => {
  it('seeds a realistic month that stays in budget except food', () => {
    const s = seedDemoData();
    const m = summarize(s, '2026-12');
    assert.equal(m.income, 1850000);
    assert.ok(m.expense > 0 && m.expense < m.income);
    assert.equal(m.balance, m.income - m.expense);
    assert.equal(s.transactions.length, 15);
    assert.deepEqual(Object.keys(s.budgets).sort(), ['Entertainment', 'Food', 'Transport']);
    assert.equal(s.goal.name, 'New laptop fund');
  });
});
