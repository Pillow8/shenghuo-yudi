import { cities } from '../data/cities';
import type { City } from '../data/cities';
import { burdens } from '../data/burdens';
import type { BurdenId } from '../data/burdens';

export const MAX_AMOUNT = 9_999_999;

export const housingLabels = {
  whole: '整租',
  shared: '合租/单间',
  dorm: '宿舍/包住',
  own: '住家/自有',
} as const;

export const fieldLabels = {
  rent: '房租',
  utilities: '水电网',
  food: '餐饮',
  transport: '通勤',
  daily: '日用',
} as const;

export type Housing = keyof typeof housingLabels;
export type ExpenseKey = keyof typeof fieldLabels;

export const expenseKeys = Object.keys(fieldLabels) as ExpenseKey[];

interface FieldState {
  value: number;
  mode: 'reference' | 'manual';
}

export interface CalcState {
  city: string;
  housing: Housing;
  income: number;
  fields: Record<ExpenseKey, FieldState>;
  burdens: Record<BurdenId, { active: boolean; value: number }>;
}

const tierBudgets = [
  { utilities: 260, food: 1800, transport: 330, daily: 620 },
  { utilities: 220, food: 1500, transport: 270, daily: 490 },
  { utilities: 180, food: 1250, transport: 220, daily: 390 },
  { utilities: 150, food: 1080, transport: 160, daily: 320 },
];

const rentShare: Record<Housing, number> = { whole: 1, shared: 0.48, dorm: 0, own: 0 };
const utilityShare: Record<Housing, number> = { whole: 1, shared: 0.65, dorm: 0.4, own: 0.8 };

function keyed<Key extends string, Value>(keys: readonly Key[], make: (key: Key) => Value): Record<Key, Value> {
  return Object.fromEntries(keys.map((key) => [key, make(key)])) as Record<Key, Value>;
}

export function referenceExpenses(city: City, housing: Housing): Record<ExpenseKey, number> {
  const budget = tierBudgets[city.tier];
  return {
    ...budget,
    rent: Math.round(city.listingRent * rentShare[housing] / 10) * 10,
    utilities: Math.round(budget.utilities * utilityShare[housing] / 10) * 10,
  };
}

export function createCalcState(city = cities[0], housing: Housing = 'shared'): CalcState {
  const references = referenceExpenses(city, housing);
  return {
    city: city.pinyin, housing, income: 0,
    fields: keyed(expenseKeys, (key) => ({ value: references[key], mode: 'reference' })),
    burdens: Object.fromEntries(burdens.map(({ id, reference }) =>
      [id, { active: false, value: reference }],
    )) as CalcState['burdens'],
  };
}

export function useLocation(state: CalcState, city: City, housing: Housing): CalcState {
  const references = referenceExpenses(city, housing);
  return {
    ...state, city: city.pinyin, housing,
    fields: keyed(expenseKeys, (key) => state.fields[key].mode === 'manual'
      ? state.fields[key] : { value: references[key], mode: 'reference' }),
  };
}

export function restoreReferences(state: CalcState, city: City): CalcState {
  return { ...state, fields: createCalcState(city, state.housing).fields };
}

export function setExpense(state: CalcState, key: ExpenseKey, value: number): CalcState {
  return { ...state, fields: { ...state.fields, [key]: { value: clampAmount(value), mode: 'manual' } } };
}

function clampAmount(value: number): number {
  return Math.max(0, Math.min(MAX_AMOUNT, Math.trunc(value)));
}

export function parseAmount(text: string): number | undefined {
  const digits = text.normalize('NFKC').trim().replace(/[,，]/g, '');
  if (!/^\d+$/.test(digits)) return;
  return clampAmount(Number(digits));
}

export function sliderMaximum(defaultMax: number, ...values: number[]): number {
  const target = Math.max(defaultMax, ...values);
  const increment = 10 ** Math.max(0, Math.floor(Math.log10(target)) - 1);
  return Math.min(MAX_AMOUNT, Math.ceil(target / increment) * increment);
}

export function baselineIncome(totalExpenses: number): number {
  return Math.ceil(totalExpenses / 0.8);
}

export const expenseBreakdown = [
  { key: 'housing', label: '住房', color: '#0071E3' },
  { key: 'base', label: '基本开销', color: '#FF9500' },
  { key: 'burdens', label: '专项负担', color: '#AF52DE' },
] as const;

export function calculate(state: CalcState) {
  const housing = state.fields.rent.value;
  const base = expenseKeys.filter((key) => key !== 'rent').reduce((sum, key) => sum + state.fields[key].value, 0);
  const special = Object.values(state.burdens).reduce((sum, entry) => sum + (entry.active ? entry.value : 0), 0);
  const total = housing + base + special;
  const balance = state.income - total;
  const rate = state.income === 0 ? null : 100 * balance / state.income;
  const baseline = baselineIncome(total);
  const byCategory = { housing, base, burdens: special };
  const segments = expenseBreakdown.map((category) => ({
    ...category, amount: byCategory[category.key],
    proportion: total === 0 ? 0 : byCategory[category.key] / total,
  }));
  return {
    total, balance, baseline, rate, segments,
    rateLabel: rate === null ? '—' : `${rate.toFixed(1)}%`,
    cushion: rate === null ? '待填写收入' : state.income >= baseline ? '已留出 20% 安全垫' : '尚未留足 20% 安全垫',
  };
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : undefined;
}

function validAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function restoreCalcState(saved: unknown): CalcState {
  const data = record(saved);
  const city = cities.find(({ pinyin }) => pinyin === data?.city) ?? cities[0];
  const housing = typeof data?.housing === 'string' && Object.prototype.hasOwnProperty.call(housingLabels, data.housing)
    ? data.housing as Housing : 'shared';
  const state = createCalcState(city, housing);
  if (validAmount(data?.income)) state.income = clampAmount(data.income);
  for (const key of expenseKeys) {
    const field = record(record(data?.fields)?.[key]);
    if (field?.mode === 'manual' && validAmount(field.value)) {
      state.fields[key] = { value: clampAmount(field.value), mode: 'manual' };
    }
  }
  for (const { id } of burdens) {
    const burden = record(record(data?.burdens)?.[id]);
    if (burden && validAmount(burden.value)) {
      state.burdens[id] = { active: burden.active === true, value: clampAmount(burden.value) };
    }
  }
  return state;
}
