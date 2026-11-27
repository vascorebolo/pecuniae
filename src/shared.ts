export type TransactionType = 'income' | 'expense';

export interface Account {
  id: number;
  name: string;
}
export interface Category {
  id: number;
  name: string;
  type: TransactionType;
  color: string;
}
export interface Transaction {
  id: number;
  accountId: number;
  accountName: string;
  categoryId: number;
  categoryName: string;
  categoryColor: string;
  type: TransactionType;
  amountCents: number;
  description: string;
  transactionDate: string;
  splitInHalf: boolean;
  isExtra: boolean;
}
export interface CreateTransactionInput {
  accountId: number;
  categoryId: number;
  type: TransactionType;
  amountCents: number;
  description: string;
  transactionDate: string;
  splitInHalf: boolean;
  isExtra: boolean;
}
export interface UpdateTransactionInput extends CreateTransactionInput {
  id: number;
}
export interface Dashboard {
  month: string;
  balanceCents: number;
  monthIncomeCents: number;
  monthExpenseCents: number;
  monthSharedExpenseCents: number;
  recentTransactions: Transaction[];
}
export interface CategoryTotal {
  categoryId: number;
  categoryName: string;
  categoryColor: string;
  type: TransactionType;
  amountCents: number;
}
export interface Analytics {
  incomeCents: number;
  expenseCents: number;
  categoryTotals: CategoryTotal[];
}
export interface FormOptions {
  accounts: Account[];
  categories: Category[];
  descriptionSuggestions: Record<TransactionType, string[]>;
}
export interface CreateCategoryInput {
  name: string;
  type: TransactionType;
  color: string;
}
export interface UpdateCategoryInput extends CreateCategoryInput {
  id: number;
}
export interface AddBrokerDepositInput {
  amountCents: number;
  depositDate: string;
  note: string;
}
export interface AddEtfPurchaseInput {
  isin: string;
  ticker: string;
  name: string;
  quantityMicros: number;
  unitPriceCents: number;
  feesCents: number;
  purchaseDate: string;
}
export interface InvestmentHolding {
  isin: string;
  ticker: string;
  name: string;
  quantityMicros: number;
  totalCostCents: number;
  averageCostCents: number;
}
export interface InvestmentActivity {
  id: number;
  type: 'deposit' | 'purchase';
  date: string;
  title: string;
  detail: string;
  amountCents: number;
}
export interface InvestmentDashboard {
  depositedCents: number;
  investedCents: number;
  availableCashCents: number;
  holdings: InvestmentHolding[];
  recentActivity: InvestmentActivity[];
}
export interface PecuniaeApi {
  getDashboard(month?: string, excludeExtras?: boolean): Promise<Dashboard>;
  getAnalytics(
    scope: 'all' | 'month',
    month: string,
    excludeExtras?: boolean,
  ): Promise<Analytics>;
  getFormOptions(): Promise<FormOptions>;
  addTransaction(input: CreateTransactionInput): Promise<Transaction>;
  updateTransaction(input: UpdateTransactionInput): Promise<Transaction>;
  deleteTransaction(id: number): Promise<void>;
  createCategory(input: CreateCategoryInput): Promise<Category>;
  updateCategory(input: UpdateCategoryInput): Promise<Category>;
  deleteCategory(id: number): Promise<void>;
  getInvestmentDashboard(): Promise<InvestmentDashboard>;
  addBrokerDeposit(input: AddBrokerDepositInput): Promise<void>;
  addEtfPurchase(input: AddEtfPurchaseInput): Promise<void>;
  deleteInvestmentActivity(
    type: InvestmentActivity['type'],
    id: number,
  ): Promise<void>;
}
