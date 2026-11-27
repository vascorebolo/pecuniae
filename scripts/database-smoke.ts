import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseService } from '../src/database';

const directory = mkdtempSync(join(tmpdir(), 'pecuniae-test-'));
const filename = join(directory, 'persistence.sqlite3');

try {
  const first = new DatabaseService(filename);
  const options = first.getFormOptions();
  assert.equal(options.accounts.length, 1);
  assert.ok(options.categories.length >= 10);
  let category = first.createCategory({
    name: 'Side project',
    type: 'income',
    color: '#4C8BF5',
  });
  assert.match(category.color, /^#[0-9A-F]{6}$/i);
  category = first.updateCategory({
    ...category,
    name: 'Side projects',
    color: '#123ABC',
  });
  assert.equal(category.color, '#123ABC');
  const unusedCategory = first.createCategory({
    name: 'Temporary',
    type: 'expense',
    color: '#D66A5C',
  });
  first.deleteCategory(unusedCategory.id);
  const transaction = first.addTransaction({
    accountId: options.accounts[0].id,
    categoryId: category.id,
    type: 'income',
    amountCents: 12345,
    description: 'Persistence test',
    transactionDate: new Date().toISOString().slice(0, 10),
    splitInHalf: false,
    isExtra: false,
  });
  first.addTransaction({
    accountId: options.accounts[0].id,
    categoryId: category.id,
    type: 'income',
    amountCents: 100,
    description: 'Persistence test',
    transactionDate: new Date().toISOString().slice(0, 10),
    splitInHalf: false,
    isExtra: false,
  });
  first.addBrokerDeposit({
    amountCents: 100000,
    depositDate: '2026-01-02',
    note: 'Initial broker funding',
  });
  first.addEtfPurchase({
    isin: 'IE00BK5BQT80',
    ticker: 'VWCE',
    name: 'Vanguard FTSE All-World UCITS ETF',
    quantityMicros: 2500000,
    unitPriceCents: 10000,
    feesCents: 100,
    purchaseDate: '2026-01-03',
  });
  first.close();

  const reopened = new DatabaseService(filename);
  const dashboard = reopened.getDashboard();
  assert.equal(dashboard.balanceCents, 12445);
  assert.equal(dashboard.monthIncomeCents, 12445);
  assert.equal(dashboard.recentTransactions[0].description, 'Persistence test');
  assert.equal(dashboard.recentTransactions[0].categoryColor, category.color);
  const investments = reopened.getInvestmentDashboard();
  assert.equal(investments.depositedCents, 100000);
  assert.equal(investments.investedCents, 25100);
  assert.equal(investments.availableCashCents, 74900);
  assert.equal(investments.holdings[0].quantityMicros, 2500000);
  assert.equal(investments.holdings[0].averageCostCents, 10040);
  assert.equal(investments.recentActivity.length, 2);
  assert.throws(() =>
    reopened.addEtfPurchase({
      isin: 'IE00BK5BQT80',
      ticker: 'VWCE',
      name: 'Vanguard FTSE All-World UCITS ETF',
      quantityMicros: 1000000,
      unitPriceCents: 100000,
      feesCents: 0,
      purchaseDate: '2026-01-04',
    }),
  );
  assert.ok(
    reopened
      .getFormOptions()
      .categories.some((item) => item.name === 'Side projects'),
  );
  assert.deepEqual(
    reopened.getFormOptions().descriptionSuggestions.income.slice(0, 1),
    ['Persistence test'],
  );
  assert.deepEqual(
    reopened.getFormOptions().descriptionSuggestions.expense,
    [],
  );
  assert.throws(() => reopened.deleteCategory(category.id));
  assert.throws(() =>
    reopened.updateCategory({ ...category, type: 'expense' }),
  );
  reopened.addTransaction({
    accountId: options.accounts[0].id,
    categoryId: category.id,
    type: 'income',
    amountCents: 500,
    description: 'Historical transaction',
    transactionDate: '2000-01-15',
    splitInHalf: true,
    isExtra: false,
  });
  const historical = reopened.getDashboard('2000-01');
  assert.equal(historical.monthIncomeCents, 500);
  assert.equal(historical.monthSharedExpenseCents, 0);
  assert.equal(historical.recentTransactions.length, 1);
  assert.equal(reopened.getDashboard('2000-02').recentTransactions.length, 0);
  const monthlyAnalytics = reopened.getAnalytics('month', '2000-01');
  assert.equal(monthlyAnalytics.incomeCents, 500);
  assert.equal(
    monthlyAnalytics.categoryTotals[0].categoryName,
    'Side projects',
  );
  assert.equal(
    monthlyAnalytics.categoryTotals[0].categoryColor,
    category.color,
  );
  assert.equal(reopened.getAnalytics('all', '2000-01').incomeCents, 12945);
  const expenseCategory = options.categories.find(
    (item) => item.type === 'expense',
  );
  assert.ok(expenseCategory);
  const sharedExpense = reopened.addTransaction({
    accountId: options.accounts[0].id,
    categoryId: expenseCategory.id,
    type: 'expense',
    amountCents: 1001,
    description: 'Shared expense test',
    transactionDate: '2000-01-20',
    splitInHalf: true,
    isExtra: false,
  });
  assert.equal(reopened.getDashboard('2000-01').monthSharedExpenseCents, 501);
  reopened.deleteTransaction(sharedExpense.id);
  const extraExpense = reopened.addTransaction({
    accountId: options.accounts[0].id,
    categoryId: expenseCategory.id,
    type: 'expense',
    amountCents: 2000,
    description: 'Optional extra',
    transactionDate: '2000-01-21',
    splitInHalf: false,
    isExtra: true,
  });
  assert.equal(reopened.getDashboard('2000-01').monthExpenseCents, 2000);
  assert.equal(reopened.getDashboard('2000-01', true).monthExpenseCents, 0);
  assert.equal(
    reopened.getDashboard('2000-01', true).recentTransactions.length,
    1,
  );
  assert.equal(reopened.getAnalytics('month', '2000-01', true).expenseCents, 0);
  reopened.deleteTransaction(extraExpense.id);
  const updated = reopened.updateTransaction({
    id: transaction.id,
    accountId: transaction.accountId,
    categoryId: category.id,
    type: 'income',
    amountCents: 15000,
    description: 'Updated persistence test',
    transactionDate: transaction.transactionDate,
    splitInHalf: false,
    isExtra: false,
  });
  assert.equal(updated.amountCents, 15000);
  assert.equal(reopened.getDashboard().balanceCents, 15600);
  reopened.deleteTransaction(transaction.id);
  assert.equal(reopened.getDashboard().recentTransactions.length, 1);
  reopened.close();
  console.log(
    'Database migrations, categories, cents, and reopen persistence verified.',
  );
} finally {
  rmSync(directory, { recursive: true, force: true });
}
