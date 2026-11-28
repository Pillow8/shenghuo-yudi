import '../styles/calc.css';
import { cities, cityGroups, searchCities } from '../data/cities';
import type { City } from '../data/cities';
import { burdens } from '../data/burdens';
import {
  MAX_AMOUNT, calculate, expenseKeys, fieldLabels, housingLabels, parseAmount, referenceExpenses,
  restoreCalcState, restoreReferences, setExpense, sliderMaximum, useLocation,
} from '../core/calc-engine';
import type { Housing } from '../core/calc-engine';
import { loadSession, saveSession } from '../core/storage';
import { openModal } from './modals';

const currency = new Intl.NumberFormat('zh-CN');
const expenseMaximums = { rent: 8000, utilities: 1200, food: 4500, transport: 2000, daily: 2500 };
type Totals = ReturnType<typeof calculate>;

function yuan(value: number): string {
  return `${value < 0 ? '−' : ''}¥${currency.format(Math.abs(value))}`;
}

function breakdown(totals: Totals): string {
  return `
    <div class="expense-stack" aria-hidden="true">
      ${totals.segments.map(({ proportion, color }) => `<span style="width:${proportion * 100}%;background:${color}"></span>`).join('')}
    </div>
    <dl class="expense-legend">
      ${totals.segments.map(({ label, amount, color }) => `<div><dt><span style="background:${color}"></span>${label}</dt><dd>${yuan(amount)}</dd></div>`).join('')}
    </dl>`;
}

function numericInput(id: string, label?: string): string {
  return `<div class="money-input"><span aria-hidden="true">¥</span><input id="${id}" type="text" inputmode="numeric" autocomplete="off" spellcheck="false"${label ? ` aria-label="${label}"` : ''}></div>`;
}

function connectAmount(input: HTMLInputElement, read: () => number, commit: (value: number) => void) {
  let composing = false;
  const handleInput = () => {
    if (composing) return;
    const value = parseAmount(input.value);
    if (value === undefined) return;
    commit(value);
    if (value === MAX_AMOUNT && !/^9999999$/.test(input.value)) input.value = String(value);
  };
  const sync = () => { input.value = String(read()); };
  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => { composing = false; handleInput(); });
  input.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) handleInput();
  });
  input.addEventListener('blur', () => {
    if (composing) return;
    sync();
  });
  return sync;
}

function protectVerticalScroll(slider: HTMLInputElement, setAmount: (amount: number) => void): void {
  let pointer: { id: number; x: number; y: number; horizontal: boolean } | undefined;
  slider.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    event.preventDefault();
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, horizontal: false };
    slider.setPointerCapture(event.pointerId);
  });
  const setFromPosition = (clientX: number) => {
    const rect = slider.getBoundingClientRect();
    const thumbRadius = 9;
    const fraction = (clientX - rect.left - thumbRadius) / Math.max(1, rect.width - 2 * thumbRadius);
    setAmount(Math.round(Math.max(0, Math.min(1, fraction)) * Number(slider.max)));
  };
  slider.addEventListener('pointermove', (event) => {
    if (pointer?.id !== event.pointerId) return;
    const dx = Math.abs(event.clientX - pointer.x);
    const dy = Math.abs(event.clientY - pointer.y);
    if (dy > 8 && dy > dx && !pointer.horizontal) {
      pointer = undefined;
      return;
    }
    if (dx > 8 && dx > dy) pointer.horizontal = true;
    if (pointer.horizontal) setFromPosition(event.clientX);
  });
  slider.addEventListener('pointerup', (event) => {
    if (pointer?.id !== event.pointerId) return;
    const tap = Math.abs(event.clientY - pointer.y) < 8 && Math.abs(event.clientX - pointer.x) < 8;
    if (pointer.horizontal || tap) {
      slider.focus({ preventScroll: true });
      setFromPosition(event.clientX);
    }
    pointer = undefined;
  });
  slider.addEventListener('pointercancel', () => { pointer = undefined; });
  slider.addEventListener('lostpointercapture', () => { pointer = undefined; });
}

function chooseCity(current: City, opener: HTMLElement, selection: (city: City) => void): void {
  const modal = openModal('选择城市', 'city-modal sheet-modal', { opener });
  const search = document.createElement('div');
  search.className = 'city-search';
  search.innerHTML = '<label class="sr-only" for="city-search-input">搜索城市</label><span class="search-icon" aria-hidden="true"></span><input id="city-search-input" type="search" autocomplete="off" placeholder="城市名、拼音或首字母">';
  const list = document.createElement('div');
  list.className = 'city-list';
  const input = search.querySelector('input')!;
  modal.panel.append(search, list);

  function renderList(): void {
    const matches = searchCities(input.value);
    if (matches.length === 0) {
      list.innerHTML = '<p class="empty-state" role="status">没找到这座城市，换个名字或拼音试试。</p>';
      return;
    }
    list.replaceChildren();
    cityGroups.forEach((name, tier) => {
      const group = matches.filter((city) => city.tier === tier);
      if (!group.length) return;
      const section = document.createElement('section');
      const title = document.createElement('h3');
      title.textContent = name;
      const options = document.createElement('div');
      options.className = 'city-options';
      for (const city of group) {
        const option = document.createElement('button');
        option.type = 'button';
        option.className = 'city-option';
        option.setAttribute('aria-pressed', String(city === current));
        option.textContent = city.name;
        option.addEventListener('click', () => {
          selection(city);
          modal.close();
        });
        options.append(option);
      }
      section.append(title, options);
      list.append(section);
    });
  }

  input.addEventListener('input', renderList);
  renderList();
}

export function mountCalculator(root: HTMLElement): () => void {
  let state = restoreCalcState(loadSession('calculator'));
  let city = cities.find(({ pinyin }) => pinyin === state.city)!;
  let mounted = true;
  let posterLoading = false;
  const housingKeys = Object.keys(housingLabels) as Housing[];

  root.innerHTML = `
    <section class="calc-heading">
      <p class="eyebrow"><span class="eyebrow-dot"></span>每月预算</p>
      <h1>65城生活成本精算器</h1>
      <p>填下收入和日常花销，看看每个月还能留出多少余地。</p>
    </section>
    <div class="calc-layout">
      <div class="calc-form">
        <section class="calc-card">
          <div class="card-heading"><h2>在哪里生活</h2><span>城市与住法</span></div>
          <button type="button" id="select-city" class="city-trigger" aria-haspopup="dialog">
            <span><strong id="city-name"></strong><small id="listing-reference"></small></span><span>更换城市 <b class="chevron" aria-hidden="true"></b></span>
          </button>
          <div class="housing-pills" role="group" aria-label="居住方式">
            ${housingKeys.map((key) => `<button type="button" data-housing="${key}" aria-pressed="false">${housingLabels[key]}</button>`).join('')}
          </div>
        </section>
        <section class="calc-card">
          <div class="card-heading"><h2>每月到手收入</h2><span>元 / 月</span></div>
          <div class="income-edit">
            ${numericInput('monthly-income', '每月到手收入')}
            <button type="button" class="button secondary" id="set-baseline">一键设为当前基准线</button>
          </div>
          <p class="field-note" id="income-hint"></p>
        </section>
        <section class="calc-card">
          <div class="card-heading expense-heading"><h2>基本开销</h2><button type="button" id="reset-references" class="text-button">恢复本城参考值</button></div>
          ${expenseKeys.map((key) => `
            <div class="expense-field">
              <div class="expense-field-head"><label for="amount-${key}">${fieldLabels[key]}</label>${numericInput(`amount-${key}`)}</div>
              <input class="expense-slider" id="range-${key}" type="range" min="0" aria-label="调整${fieldLabels[key]}">
              <p class="field-note field-reference" id="reference-${key}"></p>
            </div>`).join('')}
        </section>
        <section class="calc-card">
          <div class="card-heading"><h2>专项负担</h2><span>按需添加</span></div>
          <div class="burden-grid">
            ${burdens.map(({ id, label }) => `
              <div class="burden">
                <label class="burden-toggle"><input id="burden-${id}" type="checkbox" aria-controls="burden-value-${id}"><span class="check-box" aria-hidden="true"></span><span>${label}</span></label>
                <div id="burden-value-${id}" hidden>${numericInput(`burden-amount-${id}`, `${label}每月金额`)}</div>
              </div>`).join('')}
          </div>
        </section>
        <section class="calc-card method-card">
          <div class="card-heading"><h2>参考值怎么来的</h2></div>
          <details>
            <summary>为何用挂牌租金作跨城参照尺 <b class="chevron" aria-hidden="true"></b></summary>
            <p>用同一口径比较各地住房成本。整租以住宅挂牌月租单价折算约 45 平方米，其他住法按比例或零租金估算。实际租金随地段、房型和租约变化，可改成你自己的开销。 <a id="listing-source" target="_blank" rel="noreferrer"></a></p>
          </details>
          <details>
            <summary>为什么广州单列到次一档 <b class="chevron" aria-hidden="true"></b></summary>
            <p>同一期挂牌样本里，广州的单位租金更接近杭州，低于北京、上海和深圳。这一分组用于设置生活成本参考值。</p>
          </details>
        </section>
      </div>
      <aside class="calc-summary calc-card" aria-labelledby="summary-heading">
        <div class="card-heading"><h2 id="summary-heading">每月还有多少余地</h2></div>
        <p class="summary-label">预计月结余</p>
        <strong id="monthly-balance" class="summary-balance"></strong>
        <div id="cushion-status" class="cushion-pill"></div>
        <dl class="summary-metrics">
          <div><dt>每月总支出</dt><dd id="total-expenses"></dd></div>
          <div><dt>结余率</dt><dd id="savings-rate"></dd></div>
          <div><dt>20% 安全垫收入线</dt><dd id="baseline-income"></dd></div>
        </dl>
        <div id="desktop-breakdown"></div>
        <button class="button primary" id="calc-poster">生成分享海报 <span aria-hidden="true">→</span></button>
        <p class="action-status" role="status"></p>
      </aside>
    </div>
    <div class="mobile-summary">
      <button type="button" id="open-breakdown" aria-haspopup="dialog" aria-expanded="false">
        <span>每月总支出<strong id="mobile-total"></strong></span>
        <span>结余率<strong id="mobile-rate"></strong></span>
        <span>支出明细 <b class="chevron" aria-hidden="true"></b></span>
      </button>
    </div>`;

  function element<T extends HTMLElement = HTMLElement>(id: string): T {
    return root.querySelector<T>(`#${id}`)!;
  }

  const text = (id: string, content: string) => { element(id).textContent = content; };
  const save = () => saveSession('calculator', state);

  function refreshTotals(): void {
    const totals = calculate(state);
    text('monthly-balance', state.income === 0 ? '—' : yuan(totals.balance));
    text('cushion-status', totals.cushion);
    element('cushion-status').dataset.level = totals.rate === null ? 'unknown'
      : state.income >= totals.baseline ? 'enough' : 'below';
    text('total-expenses', yuan(totals.total));
    text('savings-rate', totals.rateLabel);
    text('baseline-income', yuan(totals.baseline));
    text('mobile-total', yuan(totals.total));
    text('mobile-rate', totals.rateLabel);
    element('desktop-breakdown').innerHTML = breakdown(totals);
    element<HTMLButtonElement>('set-baseline').disabled = totals.baseline > MAX_AMOUNT;
    text('income-hint', totals.baseline > MAX_AMOUNT
      ? '当前基准线超过可填写的收入上限。'
      : '按当前支出反推，至少留出 20% 的月收入。');
  }

  function changed(): void {
    save();
    refreshTotals();
  }

  const syncIncome = connectAmount(element('monthly-income'), () => state.income, (value) => {
    state.income = value;
    changed();
  });
  syncIncome();

  element('set-baseline').addEventListener('click', () => {
    const { baseline } = calculate(state);
    if (baseline > MAX_AMOUNT) return;
    state.income = baseline;
    syncIncome();
    changed();
  });

  const refreshFields = expenseKeys.map((key) => {
    const slider = element<HTMLInputElement>(`range-${key}`);
    const input = element<HTMLInputElement>(`amount-${key}`);

    function updateField(preserveMax = false): void {
      const field = state.fields[key];
      const reference = referenceExpenses(city, state.housing)[key];
      const max = sliderMaximum(expenseMaximums[key], field.value, reference, preserveMax ? Number(slider.max) : 0);
      slider.max = String(max);
      slider.value = String(field.value);
      slider.style.setProperty('--range-fill', `${field.value / max * 100}%`);
      const hint = element(`reference-${key}`);
      hint.textContent = field.mode === 'manual' ? `已手动调整 · 本城参考 ${yuan(reference)}` : `本城参考 ${yuan(reference)}`;
      hint.dataset.mode = field.mode;
    }

    function edit(value: number): void {
      state = setExpense(state, key, value);
      updateField(true);
      changed();
    }

    const sync = connectAmount(input, () => state.fields[key].value, edit);
    const setFromSlider = (value: number) => {
      edit(value);
      sync();
    };
    slider.addEventListener('input', () => setFromSlider(slider.valueAsNumber));
    protectVerticalScroll(slider, setFromSlider);

    return () => {
      sync();
      updateField(state.fields[key].mode === 'manual');
    };
  });

  function refreshLocation(): void {
    text('city-name', city.name);
    text('listing-reference', `挂牌租金参考 ${yuan(city.listingRent)} / 月 · 约 45 ㎡`);
    element<HTMLAnchorElement>('listing-source').href = city.listingSource;
    text('listing-source', `中国房价行情 · ${city.listingMonth}样本`);
    for (const button of root.querySelectorAll<HTMLButtonElement>('[data-housing]')) {
      button.setAttribute('aria-pressed', String(button.dataset.housing === state.housing));
    }
    refreshFields.forEach((refresh) => refresh());
    changed();
  }

  const cityButton = element<HTMLButtonElement>('select-city');
  cityButton.addEventListener('click', () => {
    chooseCity(city, cityButton, (selected) => {
      city = selected;
      state = useLocation(state, city, state.housing);
      refreshLocation();
    });
  });

  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-housing]')) {
    button.addEventListener('click', () => {
      state = useLocation(state, city, button.dataset.housing as Housing);
      refreshLocation();
    });
  }

  element('reset-references').addEventListener('click', () => {
    state = restoreReferences(state, city);
    refreshLocation();
  });

  for (const { id } of burdens) {
    const toggle = element<HTMLInputElement>(`burden-${id}`);
    const amount = element(`burden-value-${id}`);
    const entry = state.burdens[id];
    const sync = connectAmount(element(`burden-amount-${id}`), () => entry.value, (value) => {
      entry.value = value;
      changed();
    });
    toggle.checked = entry.active;
    amount.hidden = !entry.active;
    sync();
    toggle.addEventListener('change', () => {
      entry.active = toggle.checked;
      amount.hidden = !entry.active;
      changed();
    });
  }

  const summary = element('open-breakdown');
  let closeBreakdown: (() => void) | undefined;
  summary.addEventListener('click', () => {
    if (closeBreakdown) {
      closeBreakdown();
      return;
    }
    summary.setAttribute('aria-expanded', 'true');
    const modal = openModal('支出明细', 'breakdown-modal sheet-modal', {
      opener: summary,
      onClose: () => {
        closeBreakdown = undefined;
        summary.setAttribute('aria-expanded', 'false');
      },
    });
    closeBreakdown = modal.close;
    const totals = calculate(state);
    const content = document.createElement('div');
    content.className = 'breakdown-content';
    content.innerHTML = `<p class="summary-label">每月总支出</p><strong class="summary-balance">${yuan(totals.total)}</strong>${breakdown(totals)}`;
    modal.panel.append(content);
  });

  const posterButton = element<HTMLButtonElement>('calc-poster');
  posterButton.addEventListener('click', () => {
    if (posterLoading) return;
    const status = root.querySelector('.action-status')!;
    posterLoading = true;
    status.textContent = '正在准备海报…';
    void import('./poster').then(({ openCalcPoster }) => {
      if (mounted) openCalcPoster(city.name, state.income, calculate(state), posterButton);
    }).catch(() => {
      status.textContent = '海报加载失败，请再试一次。';
    }).finally(() => {
      if (status.textContent === '正在准备海报…') status.textContent = '';
      posterLoading = false;
    });
  });

  refreshLocation();
  return () => { mounted = false; };
}
