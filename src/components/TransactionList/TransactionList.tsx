import { useEffect, useMemo, useRef, useState } from 'react';
import type { Category, Transaction, TransactionType } from '../../shared';
import { formatMoney, formatMonth } from '../../utils/format';
import styles from './TransactionList.module.scss';
import { Button } from '../Button/Button';
import { Icon } from '../Icon/Icon';

interface Props {
  transactions: Transaction[];
  categories: Category[];
  month: string;
  onTransactionsChanged: () => Promise<void>;
}
interface EditState {
  id: number;
  type: TransactionType;
  amount: string;
  categoryId: string;
  description: string;
  transactionDate: string;
  accountId: number;
  splitInHalf: boolean;
  isExtra: boolean;
}

export function TransactionList({
  transactions,
  categories,
  month,
  onTransactionsChanged,
}: Props) {
  const [edit, setEdit] = useState<EditState>();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'date' | 'amount'>('date');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [typeFilter, setTypeFilter] = useState<
    'all' | 'shared' | TransactionType
  >('all');
  const [highlightedId, setHighlightedId] = useState<number>();
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  useEffect(
    () => () => {
      if (highlightTimer.current) clearTimeout(highlightTimer.current);
    },
    [],
  );

  const pulseRow = (id: number) => {
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
    setHighlightedId(id);
    highlightTimer.current = setTimeout(
      () => setHighlightedId(undefined),
      1200,
    );
  };

  const visibleTransactions = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    return transactions
      .filter((item) => {
        if (typeFilter === 'shared' && !item.splitInHalf) return false;
        if (
          typeFilter !== 'all' &&
          typeFilter !== 'shared' &&
          item.type !== typeFilter
        )
          return false;
        if (!search) return true;
        return [
          item.description,
          item.categoryName,
          item.accountName,
          item.type,
          item.transactionDate,
          String(item.amountCents / 100),
        ].some((value) => value.toLocaleLowerCase().includes(search));
      })
      .sort((left, right) => {
        const comparison =
          sortBy === 'date'
            ? left.transactionDate.localeCompare(right.transactionDate) ||
              left.id - right.id
            : left.amountCents - right.amountCents || left.id - right.id;
        return sortDirection === 'asc' ? comparison : -comparison;
      });
  }, [transactions, query, sortBy, sortDirection, typeFilter]);

  const startEditing = (item: Transaction) => {
    setError('');
    setEdit({
      id: item.id,
      type: item.type,
      amount: (item.amountCents / 100).toFixed(2),
      categoryId: String(item.categoryId),
      description: item.description,
      transactionDate: item.transactionDate,
      accountId: item.accountId,
      splitInHalf: item.splitInHalf,
      isExtra: item.isExtra,
    });
  };

  const save = async () => {
    if (!edit) return;
    const amountCents = Math.round(Number(edit.amount.replace(',', '.')) * 100);
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0)
      return setError('Enter a valid amount greater than zero.');
    setSaving(true);
    setError('');
    try {
      await window.pecuniae.updateTransaction({
        id: edit.id,
        accountId: edit.accountId,
        categoryId: Number(edit.categoryId),
        type: edit.type,
        amountCents,
        description: edit.description,
        transactionDate: edit.transactionDate,
        splitInHalf: edit.splitInHalf,
        isExtra: edit.isExtra,
      });
      setEdit(undefined);
      pulseRow(edit.id);
      await onTransactionsChanged();
    } catch (problem) {
      setError(
        problem instanceof Error
          ? problem.message
          : 'Could not update transaction.',
      );
    } finally {
      setSaving(false);
    }
  };

  const remove = async (item: Transaction) => {
    if (!window.confirm(`Delete “${item.description || item.categoryName}”?`))
      return;
    setError('');
    try {
      await window.pecuniae.deleteTransaction(item.id);
      await onTransactionsChanged();
    } catch (problem) {
      setError(
        problem instanceof Error
          ? problem.message
          : 'Could not delete transaction.',
      );
    }
  };

  return (
    <section className={styles.panel}>
      <h2>
        <Icon name="transactions" />
        Transactions · {formatMonth(month)}
      </h2>
      <div className={styles.typeFilter} aria-label="Filter transaction type">
        {(['all', 'expense', 'income', 'shared'] as const).map((filter) => (
          <Button
            key={filter}
            className={typeFilter === filter ? styles.active : ''}
            onClick={() => setTypeFilter(filter)}
            aria-pressed={typeFilter === filter}
          >
            {filter === 'all'
              ? 'All'
              : filter === 'expense'
                ? 'Expenses'
                : filter === 'income'
                  ? 'Income'
                  : 'Shared'}
          </Button>
        ))}
      </div>
      <div className={styles.toolbar}>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search transactions"
          aria-label="Search transactions"
        />
        <select
          value={sortBy}
          onChange={(event) =>
            setSortBy(event.target.value as 'date' | 'amount')
          }
          aria-label="Sort transactions by"
        >
          <option value="date">Date</option>
          <option value="amount">Amount</option>
        </select>
        <select
          value={sortDirection}
          onChange={(event) =>
            setSortDirection(event.target.value as 'asc' | 'desc')
          }
          aria-label="Sort direction"
        >
          <option value="desc">Descending</option>
          <option value="asc">Ascending</option>
        </select>
      </div>
      {error && <p className={styles.error}>{error}</p>}
      {!transactions.length ? (
        <div className={styles.empty}>
          <span>◎</span>
          <p>No transactions yet.</p>
          <small>Add your first one to get started.</small>
        </div>
      ) : !visibleTransactions.length ? (
        <div className={styles.noResults}>No matching transactions found.</div>
      ) : (
        <ul>
          {visibleTransactions.map((item) =>
            edit?.id === item.id ? (
              <li className={styles.editRow} key={item.id}>
                <div className={styles.editGrid}>
                  <input
                    className={styles.description}
                    value={edit.description}
                    onChange={(event) =>
                      setEdit({ ...edit, description: event.target.value })
                    }
                    placeholder="Description"
                    maxLength={200}
                  />
                  <select
                    value={edit.type}
                    onChange={(event) =>
                      setEdit({
                        ...edit,
                        type: event.target.value as TransactionType,
                        categoryId: '',
                        splitInHalf:
                          event.target.value === 'expense'
                            ? edit.splitInHalf
                            : false,
                        isExtra:
                          event.target.value === 'expense'
                            ? edit.isExtra
                            : false,
                      })
                    }
                  >
                    <option value="expense">Expense</option>
                    <option value="income">Income</option>
                  </select>
                  <input
                    className={styles.amount}
                    value={edit.amount}
                    onChange={(event) =>
                      setEdit({ ...edit, amount: event.target.value })
                    }
                    inputMode="decimal"
                    aria-label="Amount"
                  />
                  <select
                    value={edit.categoryId}
                    onChange={(event) =>
                      setEdit({ ...edit, categoryId: event.target.value })
                    }
                    aria-label="Category"
                  >
                    <option value="">Category</option>
                    {categories
                      .filter((category) => category.type === edit.type)
                      .map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                  </select>
                  <input
                    type="date"
                    value={edit.transactionDate}
                    onChange={(event) =>
                      setEdit({ ...edit, transactionDate: event.target.value })
                    }
                  />
                  {edit.type === 'expense' && (
                    <div className={styles.editExpenseOptions}>
                      <fieldset className={styles.editSharing}>
                        <legend>Sharing</legend>
                        <label>
                          <input
                            type="radio"
                            name={`edit-sharing-${edit.id}`}
                            checked={!edit.splitInHalf}
                            onChange={() =>
                              setEdit({ ...edit, splitInHalf: false })
                            }
                          />
                          Full amount
                        </label>
                        <label>
                          <input
                            type="radio"
                            name={`edit-sharing-${edit.id}`}
                            checked={edit.splitInHalf}
                            onChange={() =>
                              setEdit({ ...edit, splitInHalf: true })
                            }
                          />
                          Divide by 2
                        </label>
                      </fieldset>
                      <label className={styles.editExtra}>
                        <input
                          type="checkbox"
                          checked={edit.isExtra}
                          onChange={(event) =>
                            setEdit({ ...edit, isExtra: event.target.checked })
                          }
                        />
                        Extra expense
                      </label>
                    </div>
                  )}
                </div>
                <div className={styles.editActions}>
                  <Button
                    type="button"
                    onClick={() => {
                      setEdit(undefined);
                      pulseRow(item.id);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    className={styles.save}
                    type="button"
                    onClick={() => void save()}
                    disabled={saving || !edit.categoryId}
                  >
                    {saving ? 'Saving…' : 'Save'}
                  </Button>
                </div>
              </li>
            ) : (
              <li
                className={`${styles.transactionRow} ${highlightedId === item.id ? styles.pulse : ''}`}
                key={item.id}
              >
                <div className={styles.details}>
                  <strong>{item.description || item.categoryName}</strong>
                  <span>
                    <i
                      className={styles.categoryColor}
                      style={{ background: item.categoryColor }}
                    />
                    {item.categoryName} · {item.transactionDate}
                    {item.splitInHalf && ' · Shared ÷ 2'}
                    {item.isExtra && (
                      <em className={styles.extraBadge}>Extra</em>
                    )}
                  </span>
                </div>
                <div className={styles.rowEnd}>
                  <strong
                    className={
                      item.type === 'income' ? styles.positive : styles.negative
                    }
                  >
                    {item.type === 'income' ? '+' : '−'}
                    {formatMoney(item.amountCents)}
                  </strong>
                  <div className={styles.rowActions}>
                    <Button type="button" onClick={() => startEditing(item)}>
                      Edit
                    </Button>
                    <Button
                      variant="danger"
                      className={styles.delete}
                      type="button"
                      onClick={() => void remove(item)}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  );
}
