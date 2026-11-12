import { contextBridge, ipcRenderer } from 'electron';
import type {
  AddBrokerDepositInput,
  AddEtfPurchaseInput,
  CreateCategoryInput,
  CreateTransactionInput,
  PecuniaeApi,
  UpdateCategoryInput,
  UpdateTransactionInput,
  InvestmentActivity,
} from './shared';

const api: PecuniaeApi = {
  getDashboard: (month?: string, excludeExtras?: boolean) =>
    ipcRenderer.invoke('pecuniae:get-dashboard', month, excludeExtras),
  getAnalytics: (
    scope: 'all' | 'month',
    month: string,
    excludeExtras?: boolean,
  ) =>
    ipcRenderer.invoke('pecuniae:get-analytics', scope, month, excludeExtras),
  getFormOptions: () => ipcRenderer.invoke('pecuniae:get-form-options'),
  addTransaction: (input: CreateTransactionInput) =>
    ipcRenderer.invoke('pecuniae:add-transaction', input),
  createCategory: (input: CreateCategoryInput) =>
    ipcRenderer.invoke('pecuniae:create-category', input),
  deleteCategory: (id: number) =>
    ipcRenderer.invoke('pecuniae:delete-category', id),
  updateCategory: (input: UpdateCategoryInput) =>
    ipcRenderer.invoke('pecuniae:update-category', input),
  updateTransaction: (input: UpdateTransactionInput) =>
    ipcRenderer.invoke('pecuniae:update-transaction', input),
  deleteTransaction: (id: number) =>
    ipcRenderer.invoke('pecuniae:delete-transaction', id),
  getInvestmentDashboard: () =>
    ipcRenderer.invoke('pecuniae:get-investment-dashboard'),
  addBrokerDeposit: (input: AddBrokerDepositInput) =>
    ipcRenderer.invoke('pecuniae:add-broker-deposit', input),
  addEtfPurchase: (input: AddEtfPurchaseInput) =>
    ipcRenderer.invoke('pecuniae:add-etf-purchase', input),
  deleteInvestmentActivity: (type: InvestmentActivity['type'], id: number) =>
    ipcRenderer.invoke('pecuniae:delete-investment-activity', type, id),
};

contextBridge.exposeInMainWorld('pecuniae', api);
