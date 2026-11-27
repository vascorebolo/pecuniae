import Database from 'better-sqlite3';
import type {
  Account,
  AddBrokerDepositInput,
  AddEtfPurchaseInput,
  Analytics,
  Category,
  CreateCategoryInput,
  CreateTransactionInput,
  Dashboard,
  FormOptions,
  InvestmentDashboard,
  Transaction,
  UpdateCategoryInput,
  UpdateTransactionInput,
} from './shared';

const migrations = [
  `CREATE TABLE accounts (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE categories (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(name, type)
    );
    CREATE TABLE transactions (
      id INTEGER PRIMARY KEY,
      account_id INTEGER NOT NULL REFERENCES accounts(id),
      category_id INTEGER NOT NULL REFERENCES categories(id),
      type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
      amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
      description TEXT NOT NULL DEFAULT '', transaction_date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX transactions_date_idx ON transactions(transaction_date DESC);`,
  `INSERT OR IGNORE INTO accounts (name) VALUES ('Main account');
    INSERT OR IGNORE INTO categories (name, type) VALUES
      ('Salary', 'income'), ('Freelance', 'income'), ('Interest', 'income'),
      ('Other income', 'income'), ('Housing', 'expense'), ('Groceries', 'expense'),
      ('Transport', 'expense'), ('Utilities', 'expense'), ('Dining', 'expense'),
      ('Health', 'expense'), ('Entertainment', 'expense'), ('Other expense', 'expense');`,
  `ALTER TABLE categories ADD COLUMN color TEXT NOT NULL DEFAULT '#1687F8';
   UPDATE categories SET color = CASE name
     WHEN 'Salary' THEN '#2F9E66'
     WHEN 'Freelance' THEN '#4C8BF5'
     WHEN 'Interest' THEN '#8B78BD'
     WHEN 'Other income' THEN '#4FA89A'
     WHEN 'Housing' THEN '#D66A5C'
     WHEN 'Groceries' THEN '#E59A55'
     WHEN 'Transport' THEN '#D6B84C'
     WHEN 'Utilities' THEN '#5C91B8'
     WHEN 'Dining' THEN '#BD70A0'
     WHEN 'Health' THEN '#69A781'
     WHEN 'Entertainment' THEN '#8B78BD'
     WHEN 'Other expense' THEN '#8E9B72'
     ELSE color END;`,
  `ALTER TABLE transactions ADD COLUMN split_in_half INTEGER NOT NULL DEFAULT 0
     CHECK (split_in_half IN (0, 1));`,
  `CREATE TABLE broker_deposits (
      id INTEGER PRIMARY KEY,
      amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
      deposit_date TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE etf_purchases (
      id INTEGER PRIMARY KEY,
      isin TEXT NOT NULL,
      ticker TEXT NOT NULL,
      name TEXT NOT NULL,
      quantity_micros INTEGER NOT NULL CHECK (quantity_micros > 0),
      unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents > 0),
      fees_cents INTEGER NOT NULL DEFAULT 0 CHECK (fees_cents >= 0),
      total_cents INTEGER NOT NULL CHECK (total_cents > 0),
      purchase_date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX broker_deposits_date_idx ON broker_deposits(deposit_date DESC);
    CREATE INDEX etf_purchases_date_idx ON etf_purchases(purchase_date DESC);
    CREATE INDEX etf_purchases_isin_idx ON etf_purchases(isin);`,
  `ALTER TABLE transactions ADD COLUMN is_extra INTEGER NOT NULL DEFAULT 0
     CHECK (is_extra IN (0, 1));`,
];

interface TransactionRow {
  id: number;
  account_id: number;
  account_name: string;
  category_id: number;
  category_name: string;
  category_color: string;
  type: 'income' | 'expense';
  amount_cents: number;
  description: string;
  transaction_date: string;
  split_in_half: number;
  is_extra: number;
}

const mapTransaction = (row: TransactionRow): Transaction => ({
  id: row.id,
  accountId: row.account_id,
  accountName: row.account_name,
  categoryId: row.category_id,
  categoryName: row.category_name,
  categoryColor: row.category_color,
  type: row.type,
  amountCents: row.amount_cents,
  description: row.description,
  transactionDate: row.transaction_date,
  splitInHalf: row.split_in_half === 1,
  isExtra: row.is_extra === 1,
});

const transactionSelect = `SELECT t.id, t.account_id, a.name AS account_name,
  t.category_id, c.name AS category_name, c.color AS category_color, t.type, t.amount_cents,
  t.description, t.transaction_date, t.split_in_half, t.is_extra FROM transactions t
  JOIN accounts a ON a.id = t.account_id JOIN categories c ON c.id = t.category_id`;

export class DatabaseService {
  private readonly db: Database.Database;

  constructor(filename: string) {
    this.db = new Database(filename);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.migrate();
  }

  private migrate() {
    const currentVersion = this.db.pragma('user_version', {
      simple: true,
    }) as number;
    migrations.slice(currentVersion).forEach((migration, index) => {
      const version = currentVersion + index + 1;
      this.db.transaction(() => {
        this.db.exec(migration);
        this.db.pragma(`user_version = ${version}`);
      })();
    });
  }

  getFormOptions(): FormOptions {
    const accounts = this.db
      .prepare('SELECT id, name FROM accounts ORDER BY name')
      .all() as Account[];
    const categories = this.db
      .prepare(
        'SELECT id, name, type, color FROM categories ORDER BY type DESC, name',
      )
      .all() as Category[];
    const getDescriptionSuggestions = (type: Transaction['type']) =>
      (
        this.db
          .prepare(
            `SELECT TRIM(description) AS description
             FROM transactions
             WHERE type = ? AND TRIM(description) <> ''
             GROUP BY TRIM(description) COLLATE NOCASE
             ORDER BY COUNT(*) DESC, MAX(transaction_date) DESC, MAX(id) DESC
             LIMIT 20`,
          )
          .all(type) as { description: string }[]
      ).map((item) => item.description);
    return {
      accounts,
      categories,
      descriptionSuggestions: {
        expense: getDescriptionSuggestions('expense'),
        income: getDescriptionSuggestions('income'),
      },
    };
  }

  createCategory(input: CreateCategoryInput): Category {
    const name = input.name.trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!name) throw new Error('Category name is required.');
    if (input.type !== 'income' && input.type !== 'expense') {
      throw new Error('Category type is invalid.');
    }
    const color = this.validateColor(input.color);
    try {
      const result = this.db
        .prepare('INSERT INTO categories (name, type, color) VALUES (?, ?, ?)')
        .run(name, input.type, color);
      return this.db
        .prepare('SELECT id, name, type, color FROM categories WHERE id = ?')
        .get(result.lastInsertRowid) as Category;
    } catch (error) {
      if (error instanceof Error && error.message.includes('UNIQUE')) {
        throw new Error('That category already exists.');
      }
      throw error;
    }
  }

  updateCategory(input: UpdateCategoryInput): Category {
    if (!Number.isSafeInteger(input.id))
      throw new Error('Category is invalid.');
    const name = input.name.trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!name) throw new Error('Category name is required.');
    if (input.type !== 'income' && input.type !== 'expense')
      throw new Error('Category type is invalid.');
    const color = this.validateColor(input.color);
    const existing = this.db
      .prepare('SELECT type FROM categories WHERE id = ?')
      .get(input.id) as { type: string } | undefined;
    if (!existing) throw new Error('Category not found.');
    if (existing.type !== input.type) {
      const usage = this.db
        .prepare(
          'SELECT COUNT(*) AS count FROM transactions WHERE category_id = ?',
        )
        .get(input.id) as { count: number };
      if (usage.count > 0)
        throw new Error('The type of a category in use cannot be changed.');
    }
    try {
      this.db
        .prepare(
          'UPDATE categories SET name = ?, type = ?, color = ? WHERE id = ?',
        )
        .run(name, input.type, color, input.id);
      return this.db
        .prepare('SELECT id, name, type, color FROM categories WHERE id = ?')
        .get(input.id) as Category;
    } catch (error) {
      if (error instanceof Error && error.message.includes('UNIQUE'))
        throw new Error('That category already exists.');
      throw error;
    }
  }

  private validateColor(color: string): string {
    if (!/^#[0-9a-f]{6}$/i.test(color))
      throw new Error('Category color is invalid.');
    return color.toUpperCase();
  }

  deleteCategory(id: number): void {
    if (!Number.isSafeInteger(id)) throw new Error('Category is invalid.');
    const usage = this.db
      .prepare(
        'SELECT COUNT(*) AS count FROM transactions WHERE category_id = ?',
      )
      .get(id) as { count: number };
    if (usage.count > 0) {
      throw new Error('Categories used by transactions cannot be deleted.');
    }
    const result = this.db
      .prepare('DELETE FROM categories WHERE id = ?')
      .run(id);
    if (!result.changes) throw new Error('Category not found.');
  }

  addTransaction(input: CreateTransactionInput): Transaction {
    this.validateTransaction(input);
    const result = this.db
      .prepare(`INSERT INTO transactions
      (account_id, category_id, type, amount_cents, description, transaction_date, split_in_half, is_extra)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(
        input.accountId,
        input.categoryId,
        input.type,
        input.amountCents,
        input.description.trim().slice(0, 200),
        input.transactionDate,
        input.type === 'expense' && input.splitInHalf ? 1 : 0,
        input.type === 'expense' && input.isExtra ? 1 : 0,
      );
    return this.getTransaction(Number(result.lastInsertRowid));
  }

  updateTransaction(input: UpdateTransactionInput): Transaction {
    if (!Number.isSafeInteger(input.id))
      throw new Error('Transaction is invalid.');
    this.validateTransaction(input);
    const result = this.db
      .prepare(`UPDATE transactions SET account_id = ?, category_id = ?, type = ?,
        amount_cents = ?, description = ?, transaction_date = ?, split_in_half = ?, is_extra = ? WHERE id = ?`)
      .run(
        input.accountId,
        input.categoryId,
        input.type,
        input.amountCents,
        input.description.trim().slice(0, 200),
        input.transactionDate,
        input.type === 'expense' && input.splitInHalf ? 1 : 0,
        input.type === 'expense' && input.isExtra ? 1 : 0,
        input.id,
      );
    if (!result.changes) throw new Error('Transaction not found.');
    return this.getTransaction(input.id);
  }

  deleteTransaction(id: number): void {
    if (!Number.isSafeInteger(id)) throw new Error('Transaction is invalid.');
    const result = this.db
      .prepare('DELETE FROM transactions WHERE id = ?')
      .run(id);
    if (!result.changes) throw new Error('Transaction not found.');
  }

  private validateTransaction(input: CreateTransactionInput): void {
    if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0) {
      throw new Error('Amount must be a positive number of cents.');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.transactionDate))
      throw new Error('Transaction date is invalid.');
    const category = this.db
      .prepare('SELECT type FROM categories WHERE id = ?')
      .get(input.categoryId) as { type: string } | undefined;
    if (!category || category.type !== input.type)
      throw new Error('The category does not match the transaction type.');
    if (
      !this.db
        .prepare('SELECT id FROM accounts WHERE id = ?')
        .get(input.accountId)
    )
      throw new Error('Account not found.');
  }

  private getTransaction(id: number): Transaction {
    const row = this.db
      .prepare(`${transactionSelect} WHERE t.id = ?`)
      .get(id) as TransactionRow | undefined;
    if (!row) throw new Error('Transaction not found.');
    return mapTransaction(row);
  }

  getDashboard(month?: string, excludeExtras = false): Dashboard {
    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const selectedMonth =
      month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : currentMonth;
    const [year, monthNumber] = selectedMonth.split('-').map(Number);
    const monthStart = `${selectedMonth}-01`;
    const nextMonth = new Date(year, monthNumber, 1);
    const monthEnd = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, '0')}-01`;
    const includeRow = excludeExtras ? ' AND is_extra = 0' : '';
    const totals = this.db
      .prepare(`SELECT
      COALESCE(SUM(CASE WHEN type = 'income'${includeRow} THEN amount_cents WHEN type = 'expense'${includeRow} THEN -amount_cents ELSE 0 END), 0) AS balance,
      COALESCE(SUM(CASE WHEN type = 'income' AND transaction_date >= ? AND transaction_date < ?${includeRow} THEN amount_cents ELSE 0 END), 0) AS month_income,
      COALESCE(SUM(CASE WHEN type = 'expense' AND transaction_date >= ? AND transaction_date < ?${includeRow} THEN amount_cents ELSE 0 END), 0) AS month_expense
      , CAST(ROUND(COALESCE(SUM(CASE WHEN type = 'expense' AND split_in_half = 1 AND transaction_date >= ? AND transaction_date < ?${includeRow} THEN amount_cents ELSE 0 END), 0) / 2.0) AS INTEGER) AS month_shared_expense
      FROM transactions`)
      .get(
        monthStart,
        monthEnd,
        monthStart,
        monthEnd,
        monthStart,
        monthEnd,
      ) as {
      balance: number;
      month_income: number;
      month_expense: number;
      month_shared_expense: number;
    };
    const rows = this.db
      .prepare(
        `${transactionSelect} WHERE t.transaction_date >= ? AND t.transaction_date < ?${excludeExtras ? ' AND t.is_extra = 0' : ''}
         ORDER BY t.transaction_date DESC, t.id DESC LIMIT 100`,
      )
      .all(monthStart, monthEnd) as TransactionRow[];
    return {
      month: selectedMonth,
      balanceCents: totals.balance,
      monthIncomeCents: totals.month_income,
      monthExpenseCents: totals.month_expense,
      monthSharedExpenseCents: totals.month_shared_expense,
      recentTransactions: rows.map(mapTransaction),
    };
  }

  getAnalytics(
    scope: 'all' | 'month',
    month: string,
    excludeExtras = false,
  ): Analytics {
    if (scope !== 'all' && scope !== 'month')
      throw new Error('Analytics scope is invalid.');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
      throw new Error('Analytics month is invalid.');
    const [year, monthNumber] = month.split('-').map(Number);
    const monthStart = `${month}-01`;
    const nextMonth = new Date(year, monthNumber, 1);
    const monthEnd = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, '0')}-01`;
    const conditions =
      scope === 'month'
        ? ['t.transaction_date >= ?', 't.transaction_date < ?']
        : [];
    if (excludeExtras) conditions.push('t.is_extra = 0');
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const parameters = scope === 'month' ? [monthStart, monthEnd] : [];
    const rows = this.db
      .prepare(`SELECT c.id AS categoryId, c.name AS categoryName, c.color AS categoryColor, t.type,
        SUM(t.amount_cents) AS amountCents FROM transactions t
        JOIN categories c ON c.id = t.category_id ${where}
        GROUP BY c.id, c.name, c.color, t.type ORDER BY amountCents DESC`)
      .all(...parameters) as Analytics['categoryTotals'];
    return {
      incomeCents: rows
        .filter((row) => row.type === 'income')
        .reduce((sum, row) => sum + row.amountCents, 0),
      expenseCents: rows
        .filter((row) => row.type === 'expense')
        .reduce((sum, row) => sum + row.amountCents, 0),
      categoryTotals: rows,
    };
  }

  getInvestmentDashboard(): InvestmentDashboard {
    const totals = this.db
      .prepare(`SELECT
        COALESCE((SELECT SUM(amount_cents) FROM broker_deposits), 0) AS deposited,
        COALESCE((SELECT SUM(total_cents) FROM etf_purchases), 0) AS invested`)
      .get() as { deposited: number; invested: number };
    const holdings = this.db
      .prepare(`SELECT isin, MAX(ticker) AS ticker, MAX(name) AS name,
        SUM(quantity_micros) AS quantityMicros,
        SUM(total_cents) AS totalCostCents,
        CAST(ROUND(SUM(total_cents) * 1000000.0 / SUM(quantity_micros)) AS INTEGER) AS averageCostCents
        FROM etf_purchases GROUP BY isin ORDER BY totalCostCents DESC`)
      .all() as InvestmentDashboard['holdings'];
    const recentActivity = this.db
      .prepare(`SELECT id, 'deposit' AS type, deposit_date AS date,
          'Cash deposit' AS title, note AS detail, amount_cents AS amountCents
        FROM broker_deposits
        UNION ALL
        SELECT id, 'purchase' AS type, purchase_date AS date,
          ticker AS title,
          printf('%s · %.6f units', name, quantity_micros / 1000000.0) AS detail,
          total_cents AS amountCents
        FROM etf_purchases
        ORDER BY date DESC, id DESC LIMIT 50`)
      .all() as InvestmentDashboard['recentActivity'];
    return {
      depositedCents: totals.deposited,
      investedCents: totals.invested,
      availableCashCents: totals.deposited - totals.invested,
      holdings,
      recentActivity,
    };
  }

  addBrokerDeposit(input: AddBrokerDepositInput): void {
    if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0)
      throw new Error('Deposit amount must be positive.');
    this.validateInvestmentDate(input.depositDate);
    this.db
      .prepare(
        'INSERT INTO broker_deposits (amount_cents, deposit_date, note) VALUES (?, ?, ?)',
      )
      .run(
        input.amountCents,
        input.depositDate,
        input.note.trim().slice(0, 120),
      );
  }

  addEtfPurchase(input: AddEtfPurchaseInput): void {
    const isin = input.isin.trim().toUpperCase();
    const ticker = input.ticker.trim().toUpperCase().slice(0, 20);
    const name = input.name.trim().replace(/\s+/g, ' ').slice(0, 120);
    if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin))
      throw new Error('Enter a valid 12-character ISIN.');
    if (!ticker) throw new Error('Ticker is required.');
    if (!name) throw new Error('ETF name is required.');
    if (
      !Number.isSafeInteger(input.quantityMicros) ||
      input.quantityMicros <= 0
    )
      throw new Error('Quantity must be positive.');
    if (
      !Number.isSafeInteger(input.unitPriceCents) ||
      input.unitPriceCents <= 0
    )
      throw new Error('Unit price must be positive.');
    if (!Number.isSafeInteger(input.feesCents) || input.feesCents < 0)
      throw new Error('Fees cannot be negative.');
    this.validateInvestmentDate(input.purchaseDate);
    const totalCents =
      Math.round((input.quantityMicros * input.unitPriceCents) / 1_000_000) +
      input.feesCents;
    if (!Number.isSafeInteger(totalCents) || totalCents <= 0)
      throw new Error('Purchase total is invalid.');
    const dashboard = this.getInvestmentDashboard();
    if (totalCents > dashboard.availableCashCents)
      throw new Error('There is not enough available broker cash.');
    this.db
      .prepare(`INSERT INTO etf_purchases
        (isin, ticker, name, quantity_micros, unit_price_cents, fees_cents, total_cents, purchase_date)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(
        isin,
        ticker,
        name,
        input.quantityMicros,
        input.unitPriceCents,
        input.feesCents,
        totalCents,
        input.purchaseDate,
      );
  }

  deleteInvestmentActivity(type: 'deposit' | 'purchase', id: number): void {
    if (!Number.isSafeInteger(id)) throw new Error('Activity is invalid.');
    if (type !== 'deposit' && type !== 'purchase')
      throw new Error('Activity type is invalid.');
    if (type === 'deposit') {
      const deposit = this.db
        .prepare('SELECT amount_cents FROM broker_deposits WHERE id = ?')
        .get(id) as { amount_cents: number } | undefined;
      if (!deposit) throw new Error('Deposit not found.');
      if (
        deposit.amount_cents > this.getInvestmentDashboard().availableCashCents
      )
        throw new Error('This deposit is already funding ETF purchases.');
    }
    const table = type === 'deposit' ? 'broker_deposits' : 'etf_purchases';
    const result = this.db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
    if (!result.changes) throw new Error('Activity not found.');
  }

  private validateInvestmentDate(date: string): void {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Date is invalid.');
  }

  close() {
    this.db.close();
  }
}
