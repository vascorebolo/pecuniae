import { useEffect, useState } from 'react';
import type {
  InvestmentDashboard as InvestmentData,
  InvestmentHolding,
} from '../../shared';
import { formatMoney, getToday } from '../../utils/format';
import { Button } from '../Button/Button';
import { Icon } from '../Icon/Icon';
import styles from './InvestmentsPlaceholder.module.scss';

const toCents = (value: string) => Math.round(Number(value) * 100);
const toMicros = (value: string) => Math.round(Number(value) * 1_000_000);
const formatUnits = (micros: number) =>
  new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 }).format(
    micros / 1_000_000,
  );

const editDistance = (left: string, right: string) => {
  const row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    let diagonal = row[0];
    row[0] = leftIndex;
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const previous = row[rightIndex];
      row[rightIndex] = Math.min(
        row[rightIndex] + 1,
        row[rightIndex - 1] + 1,
        diagonal + (left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1),
      );
      diagonal = previous;
    }
  }
  return row[right.length];
};

export function InvestmentsDashboard() {
  const [dashboard, setDashboard] = useState<InvestmentData>();
  const [error, setError] = useState('');
  const [depositAmount, setDepositAmount] = useState('');
  const [depositDate, setDepositDate] = useState(getToday);
  const [depositNote, setDepositNote] = useState('');
  const [name, setName] = useState('');
  const [ticker, setTicker] = useState('');
  const [isin, setIsin] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unitPrice, setUnitPrice] = useState('');
  const [fees, setFees] = useState('0');
  const [purchaseDate, setPurchaseDate] = useState(getToday);
  const [activeIdentityField, setActiveIdentityField] = useState<
    'name' | 'ticker'
  >();
  const [activeSuggestion, setActiveSuggestion] = useState(0);

  const refresh = async () => {
    setDashboard(await window.pecuniae.getInvestmentDashboard());
  };

  useEffect(() => {
    void refresh().catch(() => setError('Could not load investment data.'));
  }, []);

  const addDeposit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    try {
      await window.pecuniae.addBrokerDeposit({
        amountCents: toCents(depositAmount),
        depositDate,
        note: depositNote,
      });
      setDepositAmount('');
      setDepositNote('');
      await refresh();
    } catch (problem) {
      setError(
        problem instanceof Error ? problem.message : 'Could not add deposit.',
      );
    }
  };

  const addPurchase = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    try {
      await window.pecuniae.addEtfPurchase({
        name,
        ticker,
        isin,
        quantityMicros: toMicros(quantity),
        unitPriceCents: toCents(unitPrice),
        feesCents: toCents(fees || '0'),
        purchaseDate,
      });
      setQuantity('');
      setUnitPrice('');
      setFees('0');
      await refresh();
    } catch (problem) {
      setError(
        problem instanceof Error ? problem.message : 'Could not add purchase.',
      );
    }
  };

  const removeActivity = async (type: 'deposit' | 'purchase', id: number) => {
    if (!window.confirm('Remove this investment activity?')) return;
    setError('');
    try {
      await window.pecuniae.deleteInvestmentActivity(type, id);
      await refresh();
    } catch (problem) {
      setError(
        problem instanceof Error
          ? problem.message
          : 'Could not remove activity.',
      );
    }
  };

  const estimatedPurchaseCents =
    Math.round((toMicros(quantity) * toCents(unitPrice)) / 1_000_000) +
    toCents(fees || '0');
  const identityQuery = activeIdentityField === 'name' ? name : ticker;
  const normalizedQuery = identityQuery.trim().toLowerCase();
  const suggestions = (dashboard?.holdings ?? [])
    .filter((holding) => {
      if (!normalizedQuery) return false;
      const tickerValue = holding.ticker.toLowerCase();
      return (
        holding.name.toLowerCase().includes(normalizedQuery) ||
        tickerValue.includes(normalizedQuery) ||
        holding.isin.toLowerCase().includes(normalizedQuery) ||
        (normalizedQuery.length >= 3 &&
          (editDistance(normalizedQuery, tickerValue) <= 2 ||
            [...normalizedQuery].every((character) =>
              tickerValue.includes(character),
            )))
      );
    })
    .slice(0, 5);

  const chooseInvestment = (holding: InvestmentHolding) => {
    setName(holding.name);
    setTicker(holding.ticker);
    setIsin(holding.isin);
    setActiveIdentityField(undefined);
    setActiveSuggestion(0);
  };

  const handleAutocompleteKey = (event: React.KeyboardEvent) => {
    if (!suggestions.length) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveSuggestion((current) => (current + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveSuggestion(
        (current) => (current - 1 + suggestions.length) % suggestions.length,
      );
    } else if (event.key === 'Enter') {
      event.preventDefault();
      chooseInvestment(suggestions[activeSuggestion] ?? suggestions[0]);
    } else if (event.key === 'Escape') {
      setActiveIdentityField(undefined);
    }
  };

  return (
    <div className={styles.dashboard}>
      <section className={styles.summary} aria-label="Investment summary">
        <article>
          <span>Total deposited</span>
          <strong>{formatMoney(dashboard?.depositedCents ?? 0)}</strong>
        </article>
        <article>
          <span>Invested at cost</span>
          <strong>{formatMoney(dashboard?.investedCents ?? 0)}</strong>
        </article>
        <article className={styles.cash}>
          <span>Available broker cash</span>
          <strong>{formatMoney(dashboard?.availableCashCents ?? 0)}</strong>
        </article>
      </section>

      {error && <p className={styles.error}>{error}</p>}

      <div className={styles.forms}>
        <section className={styles.panel}>
          <h2>
            <Icon name="income" /> Add money to broker
          </h2>
          <form onSubmit={addDeposit}>
            <label>
              Amount
              <MoneyInput
                value={depositAmount}
                onChange={setDepositAmount}
                min="0.01"
              />
            </label>
            <label>
              Date
              <input
                type="date"
                value={depositDate}
                onChange={(event) => setDepositDate(event.target.value)}
                required
              />
            </label>
            <label className={styles.fullWidth}>
              Note <small>optional</small>
              <input
                value={depositNote}
                onChange={(event) => setDepositNote(event.target.value)}
                maxLength={120}
                placeholder="Monthly contribution"
              />
            </label>
            <Button className={styles.submit} variant="primary" type="submit">
              Add deposit
            </Button>
          </form>
        </section>

        <section className={styles.panel}>
          <h2>
            <Icon name="investments" /> Record ETF purchase
          </h2>
          <form onSubmit={addPurchase}>
            <label className={styles.fullWidth}>
              ETF name
              <div className={styles.autocomplete}>
                <input
                  value={name}
                  onFocus={() => {
                    setActiveIdentityField('name');
                    setActiveSuggestion(0);
                  }}
                  onBlur={() => setActiveIdentityField(undefined)}
                  onKeyDown={handleAutocompleteKey}
                  onChange={(event) => {
                    setName(event.target.value);
                    setActiveSuggestion(0);
                  }}
                  maxLength={120}
                  placeholder="Vanguard FTSE All-World UCITS ETF"
                  autoComplete="off"
                  role="combobox"
                  aria-expanded={
                    activeIdentityField === 'name' && suggestions.length > 0
                  }
                  required
                />
                {activeIdentityField === 'name' && suggestions.length > 0 && (
                  <InvestmentSuggestions
                    suggestions={suggestions}
                    activeIndex={activeSuggestion}
                    onChoose={chooseInvestment}
                  />
                )}
              </div>
            </label>
            <label>
              Ticker
              <div className={styles.autocomplete}>
                <input
                  value={ticker}
                  onFocus={() => {
                    setActiveIdentityField('ticker');
                    setActiveSuggestion(0);
                  }}
                  onBlur={() => setActiveIdentityField(undefined)}
                  onKeyDown={handleAutocompleteKey}
                  onChange={(event) => {
                    setTicker(event.target.value);
                    setActiveSuggestion(0);
                  }}
                  maxLength={20}
                  placeholder="VWCE"
                  autoComplete="off"
                  role="combobox"
                  aria-expanded={
                    activeIdentityField === 'ticker' && suggestions.length > 0
                  }
                  required
                />
                {activeIdentityField === 'ticker' && suggestions.length > 0 && (
                  <InvestmentSuggestions
                    suggestions={suggestions}
                    activeIndex={activeSuggestion}
                    onChoose={chooseInvestment}
                  />
                )}
              </div>
            </label>
            <label>
              ISIN
              <input
                value={isin}
                onChange={(event) => setIsin(event.target.value)}
                minLength={12}
                maxLength={12}
                placeholder="IE00BK5BQT80"
                required
              />
            </label>
            <label>
              Units
              <input
                type="number"
                min="0.000001"
                step="0.000001"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                placeholder="1.5"
                required
              />
            </label>
            <label>
              Price per unit
              <MoneyInput
                value={unitPrice}
                onChange={setUnitPrice}
                min="0.01"
              />
            </label>
            <label>
              Fees
              <MoneyInput value={fees} onChange={setFees} min="0" />
            </label>
            <label>
              Date
              <input
                type="date"
                value={purchaseDate}
                onChange={(event) => setPurchaseDate(event.target.value)}
                required
              />
            </label>
            <div className={styles.purchaseFooter}>
              <span>
                Purchase total{' '}
                <strong>
                  {Number.isFinite(estimatedPurchaseCents)
                    ? formatMoney(estimatedPurchaseCents)
                    : formatMoney(0)}
                </strong>
              </span>
              <Button variant="primary" type="submit">
                Record purchase
              </Button>
            </div>
          </form>
        </section>
      </div>

      <Holdings dashboard={dashboard} />
      <Activity dashboard={dashboard} onRemove={removeActivity} />
    </div>
  );
}

function InvestmentSuggestions({
  suggestions,
  activeIndex,
  onChoose,
}: {
  suggestions: InvestmentHolding[];
  activeIndex: number;
  onChoose: (holding: InvestmentHolding) => void;
}) {
  return (
    <ul className={styles.suggestions} role="listbox">
      {suggestions.map((holding, index) => (
        <li
          key={holding.isin}
          className={index === activeIndex ? styles.activeSuggestion : ''}
          role="option"
          aria-selected={index === activeIndex}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onChoose(holding)}
        >
          <strong>{holding.ticker}</strong>
          <span>{holding.name}</span>
          <small>{holding.isin}</small>
        </li>
      ))}
    </ul>
  );
}

function MoneyInput({
  value,
  onChange,
  min,
}: {
  value: string;
  onChange: (value: string) => void;
  min: string;
}) {
  return (
    <div className={styles.moneyInput}>
      <span>€</span>
      <input
        type="number"
        min={min}
        step="0.01"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required
      />
    </div>
  );
}

function Holdings({ dashboard }: { dashboard?: InvestmentData }) {
  return (
    <section className={styles.panel}>
      <h2>
        <Icon name="investments" /> Holdings
      </h2>
      {dashboard?.holdings.length ? (
        <div className={styles.tableWrap}>
          <table>
            <thead>
              <tr>
                <th>ETF</th>
                <th>Units</th>
                <th>Average cost</th>
                <th>Total cost</th>
              </tr>
            </thead>
            <tbody>
              {dashboard.holdings.map((holding) => (
                <tr key={holding.isin}>
                  <td>
                    <strong>{holding.ticker}</strong>
                    <span>{holding.name}</span>
                    <small>{holding.isin}</small>
                  </td>
                  <td>{formatUnits(holding.quantityMicros)}</td>
                  <td>{formatMoney(holding.averageCostCents)}</td>
                  <td>{formatMoney(holding.totalCostCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className={styles.empty}>
          Your ETF holdings will appear here after the first purchase.
        </p>
      )}
    </section>
  );
}

function Activity({
  dashboard,
  onRemove,
}: {
  dashboard?: InvestmentData;
  onRemove: (type: 'deposit' | 'purchase', id: number) => Promise<void>;
}) {
  return (
    <section className={styles.panel}>
      <h2>
        <Icon name="transactions" /> Broker activity
      </h2>
      {dashboard?.recentActivity.length ? (
        <ul className={styles.activity}>
          {dashboard.recentActivity.map((activity) => (
            <li key={`${activity.type}-${activity.id}`}>
              <div
                className={
                  activity.type === 'deposit'
                    ? styles.depositMark
                    : styles.purchaseMark
                }
              >
                <Icon
                  name={activity.type === 'deposit' ? 'income' : 'investments'}
                  size={16}
                />
              </div>
              <div>
                <strong>{activity.title}</strong>
                <span>
                  {activity.detail ||
                    (activity.type === 'deposit'
                      ? 'Broker funding'
                      : 'ETF purchase')}
                </span>
              </div>
              <time>
                {new Intl.DateTimeFormat(undefined, {
                  dateStyle: 'medium',
                }).format(new Date(`${activity.date}T12:00:00`))}
              </time>
              <b className={activity.type === 'deposit' ? styles.positive : ''}>
                {activity.type === 'deposit' ? '+' : '−'}
                {formatMoney(activity.amountCents)}
              </b>
              <Button
                variant="plain"
                onClick={() => void onRemove(activity.type, activity.id)}
                aria-label={`Remove ${activity.title}`}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.empty}>No broker activity yet.</p>
      )}
    </section>
  );
}
