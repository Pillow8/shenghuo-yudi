import { describe, expect, it } from 'vitest';
import { cities, searchCities } from '../src/data/cities';
import { burdens } from '../src/data/burdens';
import {
  MAX_AMOUNT, baselineIncome, calculate, createCalcState, expenseKeys, parseAmount, referenceExpenses,
  restoreCalcState, restoreReferences, setExpense, sliderMaximum, useLocation,
} from '../src/core/calc-engine';

describe('city references and manual values', () => {
  const beijing = cities.find(({ name }) => name === '北京')!;
  const guangzhou = cities.find(({ name }) => name === '广州')!;
  const chongqing = cities.find(({ name }) => name === '重庆')!;

  it('immediately initializes all fields with the relevant references', () => {
    const state = createCalcState(beijing, 'whole');
    const reference = referenceExpenses(beijing, 'whole');
    for (const key of expenseKeys) {
      expect(state.fields[key]).toEqual({ value: reference[key], mode: 'reference' });
    }
    expect(state.fields.rent.value).toBe(beijing.listingRent);
    expect(state.fields.utilities.value).toBeGreaterThan(0);
    expect(Object.keys(state.burdens)).toHaveLength(12);
    expect(burdens.every(({ id }) => !state.burdens[id].active)).toBe(true);
  });

  it('recomputes every reference field on city change and preserves manual values including zero', () => {
    let state = createCalcState(beijing, 'shared');
    state = setExpense(state, 'rent', 0);
    state = setExpense(state, 'daily', 99);
    state = useLocation(state, guangzhou, 'whole');
    const reference = referenceExpenses(guangzhou, 'whole');
    expect(state.fields.rent).toEqual({ value: 0, mode: 'manual' });
    expect(state.fields.daily).toEqual({ value: 99, mode: 'manual' });
    for (const key of ['utilities', 'food', 'transport'] as const) {
      expect(state.fields[key]).toEqual({ value: reference[key], mode: 'reference' });
    }
    const reset = restoreReferences(state, guangzhou);
    expect(reset.fields).toEqual(createCalcState(guangzhou, 'whole').fields);
    expect(useLocation(reset, guangzhou, 'dorm').fields.rent.value).toBe(0);
    expect(useLocation(reset, guangzhou, 'own').fields.rent.value).toBe(0);
    expect(useLocation(reset, guangzhou, 'shared').fields.rent.value).toBeLessThan(reset.fields.rent.value);
    expect(useLocation(reset, guangzhou, 'shared').fields.utilities.value).toBeLessThan(reset.fields.utilities.value);
  });

  it('round-trips a saved session and recovers defaults for corrupt fields', () => {
    let state = createCalcState(chongqing, 'dorm');
    state.income = 9000;
    state = setExpense(state, 'transport', 0);
    state.burdens.pet = { active: true, value: 523 };
    expect(restoreCalcState(JSON.parse(JSON.stringify(state)))).toEqual(state);
    expect(restoreCalcState({ city: 'unknown', housing: 'constructor', income: 'bad', fields: null }))
      .toEqual(createCalcState());
  });

  it('finds all 65 cities by Chinese, full pinyin and initials, including spelling aliases', () => {
    expect(cities).toHaveLength(65);
    expect(new Set(cities.map(({ pinyin }) => pinyin)).size).toBe(65);
    expect([0, 1, 2, 3].map((tier) => cities.filter((city) => city.tier === tier).length)).toEqual([3, 8, 26, 28]);
    for (const city of cities) {
      for (const query of [city.name, city.pinyin, city.initials]) expect(searchCities(query)).toContain(city);
      expect(city.listingRent).toBeGreaterThan(0);
      expect(city.listingSource).toMatch(/^https:\/\/(m|www)\.creprice\.cn\//);
    }
    for (const query of ['chongqing', 'zhongqing', 'cq', 'CHÓNG QÌNG']) expect(searchCities(query)[0]).toBe(chongqing);
    expect(searchCities("xi'an")[0].name).toBe('西安');
    expect(searchCities('jing')).toContain(beijing);
    expect(searchCities('does-not-exist')).toEqual([]);
  });
});

describe('monthly calculations and amount inputs', () => {
  it('calculates expense composition, balance, and the rounded 20% cushion income', () => {
    let state = createCalcState();
    for (const key of expenseKeys) state = setExpense(state, key, 0);
    state = setExpense(state, 'rent', 3000);
    state = setExpense(state, 'food', 1001);
    state.burdens.health = { active: true, value: 700 };
    state.burdens.pet = { active: false, value: 500 };
    state.income = 7000;
    const totals = calculate(state);
    expect(totals).toMatchObject({ total: 4701, balance: 2299, baseline: 5877, rateLabel: '32.8%' });
    expect(totals.segments.map((segment) => segment.amount)).toEqual([3000, 1001, 700]);
    expect(totals.segments.reduce((sum, segment) => sum + segment.proportion, 0)).toBeCloseTo(1);
    for (const total of [0, 1, 800, 4701, 12_345_678]) expect(baselineIncome(total)).toBe(Math.ceil(total / 0.8));
    state.income = totals.baseline;
    expect(calculate(state).cushion).toBe('已留出 20% 安全垫');
    state.income--;
    expect(calculate(state).cushion).toBe('尚未留足 20% 安全垫');
  });

  it('leaves the savings rate blank at zero income and has finite zero-cost proportions', () => {
    let state = createCalcState();
    expect(calculate(state)).toMatchObject({ rateLabel: '—', rate: null, cushion: '待填写收入' });
    for (const key of expenseKeys) state = setExpense(state, key, 0);
    expect(calculate(state).segments.map((segment) => segment.proportion)).toEqual([0, 0, 0]);
  });

  it('expands the sliders to valid manual values beyond their defaults and caps only at the input limit', () => {
    const amount = parseAmount('１，２３４，５６７')!;
    const state = setExpense(createCalcState(), 'rent', amount);
    expect(state.fields.rent).toEqual({ mode: 'manual', value: 1_234_567 });
    const next = useLocation(state, cities[5], 'dorm');
    expect(next.fields.rent.value).toBe(amount);
    const max = sliderMaximum(8000, amount);
    expect(max).toBeGreaterThanOrEqual(amount);
    expect(sliderMaximum(8000, 1, max)).toBe(max);
    expect(sliderMaximum(8000, MAX_AMOUNT)).toBe(MAX_AMOUNT);
    expect(parseAmount('99999999999999')).toBe(MAX_AMOUNT);
    expect(parseAmount('0')).toBe(0);
    for (const draft of ['', ' ', '一', '.', '1e6', '-1', '1.2']) expect(parseAmount(draft)).toBeUndefined();
  });
});
