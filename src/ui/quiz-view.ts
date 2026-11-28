import { questions } from '../data/questions';
import { archetypes, formatArchetypeId, statusLabels } from '../data/archetypes';
import type { Archetype, StatusBars } from '../data/archetypes';
import { getQuestionBars, getQuizResult, getStatusBars, isAnswer } from '../core/quiz-engine';
import { loadSession, saveSession } from '../core/storage';
import { heroImagePath, initIllustration } from './illustrations';
import { openModal } from './modals';

type Screen = 'home' | 'questions' | 'result';

function barMarkup(bars: StatusBars): string {
  return (Object.keys(statusLabels) as (keyof StatusBars)[]).map((key) => `
    <div class="status-stat" data-status="${key}">
      <span class="status-label">${statusLabels[key]}</span>
      <span class="status-number">${bars[key]}</span>
      <div class="status-track" role="meter" aria-label="${statusLabels[key]}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${bars[key]}"><span style="width:${bars[key]}%"></span></div>
    </div>`).join('');
}

export function mountQuiz(root: HTMLElement): () => void {
  const saved = loadSession('quiz');
  const restored = saved && typeof saved === 'object' ? saved as Record<string, unknown> : {};
  let answers: number[] = Array.isArray(restored.answers) && restored.answers.every(isAnswer)
    ? restored.answers.slice(0, questions.length) : [];
  let ownResult = getQuizResult(answers);
  let step = typeof restored.step === 'number' && Number.isInteger(restored.step)
    ? Math.max(0, Math.min(restored.step, answers.length, questions.length - 1)) : 0;
  let screen: Screen = restored.screen === 'result' && ownResult ? 'result'
    : restored.screen === 'questions' ? 'questions' : 'home';
  let preview: Archetype | undefined;
  let isTransitioning = false;
  let switchTimer: number | undefined;
  let unlockTimer: number | undefined;
  let mounted = true;
  let posterLoading = false;

  function persist(): void {
    saveSession('quiz', { answers, step, screen });
  }

  function bind(id: string, action: (event: MouseEvent) => void): void {
    root.querySelector<HTMLButtonElement>(`#${id}`)?.addEventListener('click', action);
  }

  function focusHeading(): void {
    root.querySelector<HTMLElement>('[data-view-heading]')?.focus({ preventScroll: true });
  }

  function openAtlas(event: MouseEvent): void {
    const modal = openModal('生活原型图鉴', 'atlas-modal', { opener: event.currentTarget as HTMLButtonElement });
    const intro = document.createElement('p');
    intro.className = 'modal-intro';
    intro.textContent = '选一个原型，看看另一种生活状态。';
    const grid = document.createElement('div');
    grid.className = 'atlas-grid';
    for (const quadrant of [0, 1, 2, 3]) {
      const collection = archetypes.slice(quadrant * 4, quadrant * 4 + 4);
      const section = document.createElement('section');
      section.className = 'atlas-group';
      section.style.setProperty('--accent', collection[0].quadrant.accent);
      section.style.setProperty('--tint', collection[0].quadrant.tint);
      const heading = document.createElement('h3');
      heading.textContent = collection[0].quadrant.label;
      section.append(heading);
      for (const archetype of collection) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'atlas-entry';
        button.innerHTML = `<span>#${formatArchetypeId(archetype.id)}</span><strong>${archetype.title}</strong>`;
        button.addEventListener('click', () => {
          modal.close(false);
          preview = archetype;
          show();
          window.scrollTo(0, 0);
          focusHeading();
        });
        section.append(button);
      }
      grid.append(section);
    }
    modal.panel.append(intro, grid);
  }

  function home(): void {
    root.innerHTML = `
      <section class="hero">
        <div class="hero-copy">
          <p class="eyebrow"><span class="eyebrow-dot"></span>30秒生存状态快测</p>
          <h1 tabindex="-1" data-view-heading>日子很满，<br>给自己留点<span>余地。</span></h1>
          <p class="hero-description">钱够不够用，时间还剩多少，心里有没有底。<br class="hero-break">用 8 道生活小题，看看你最近过得怎么样。</p>
          <div class="hero-actions">
            <button class="button primary" id="start-quiz">开始快测 <span aria-hidden="true">→</span></button>
            <button class="text-button" id="open-atlas">查看生活图鉴 <span aria-hidden="true">→</span></button>
          </div>
        </div>
        <figure class="hero-visual art" aria-hidden="true">
          <div class="art-placeholder"><span></span><span></span><span></span></div>
          <img alt="" fetchpriority="high" decoding="async">
        </figure>
      </section>
      <section class="landing-calc">
        <div class="landing-icon" aria-hidden="true"><i></i><i></i><i></i></div>
        <div><h2>65城生活成本精算器</h2><p>换座城市，换种住法，看看每月能留多少。</p></div>
        <a class="button secondary" href="#calculator">算算生活成本 <span aria-hidden="true">→</span></a>
      </section>`;
    initIllustration(root.querySelector('.hero-visual')!, heroImagePath);
    bind('start-quiz', () => {
      screen = 'questions';
      persist();
      show();
      window.scrollTo(0, 0);
      focusHeading();
    });
    bind('open-atlas', openAtlas);
  }

  function updateHud(bars: StatusBars): void {
    for (const key of Object.keys(statusLabels) as (keyof StatusBars)[]) {
      const stat = root.querySelector(`[data-status="${key}"]`)!;
      stat.querySelector('.status-number')!.textContent = String(bars[key]);
      stat.querySelector('[role=meter]')!.setAttribute('aria-valuenow', String(bars[key]));
      stat.querySelector<HTMLElement>('.status-track span')!.style.width = `${bars[key]}%`;
    }
  }

  function questionMarkup(animate = false): void {
    const stage = root.querySelector<HTMLElement>('.question-stage')!;
    const question = questions[step];
    updateHud(getQuestionBars(answers, step));
    const progress = root.querySelector<HTMLElement>('.quiz-progress')!;
    progress.textContent = `${String(step + 1).padStart(2, '0')} / ${String(questions.length).padStart(2, '0')}`;
    root.querySelectorAll('.progress-ticks span').forEach((tick, index) => {
      tick.classList.toggle('reached', index <= step);
    });
    stage.innerHTML = `
      <section class="question-card${animate ? ' question-entering' : ''}" aria-labelledby="question-title">
        <h1 id="question-title" tabindex="-1" data-view-heading>${question.title}</h1>
        <p class="question-detail">${question.detail}</p>
        <div class="answers">
          ${question.options.map(([label, detail], index) => `
            <button class="answer" data-answer="${index}" aria-pressed="${answers[step] === index}">
              <span class="answer-mark" aria-hidden="true"></span>
              <span><strong>${label}</strong><small>${detail}</small></span>
              <span class="answer-arrow" aria-hidden="true">→</span>
            </button>`).join('')}
        </div>
        <div class="question-actions"><button id="quiz-back" class="text-button"><span aria-hidden="true">←</span> ${step ? '上一题' : '返回首页'}</button>${step === questions.length - 1 ? '<span>最后一题</span>' : ''}</div>
      </section>`;
    stage.querySelectorAll<HTMLButtonElement>('[data-answer]').forEach((button) => {
      button.addEventListener('click', () => {
        if (isTransitioning) return;
        button.setAttribute('aria-pressed', 'true');
        stage.querySelectorAll('.answer[aria-pressed=true]').forEach((option) => {
          if (option !== button) option.setAttribute('aria-pressed', 'false');
        });
        move(() => {
          answers = [...answers.slice(0, step), Number(button.dataset.answer)];
          if (step === questions.length - 1) {
            ownResult = getQuizResult(answers);
            screen = 'result';
          } else step++;
        });
      });
    });
    bind('quiz-back', () => move(() => {
      if (step === 0) screen = 'home';
      else step--;
    }));
  }

  function move(update: () => void): void {
    if (isTransitioning) return;
    isTransitioning = true;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    update();
    persist();
    const swap = () => {
      if (screen === 'questions') questionMarkup(!reduced);
      else show();
      window.scrollTo(0, 0);
      focusHeading();
      unlockTimer = window.setTimeout(() => { isTransitioning = false; }, 190);
    };
    if (reduced) swap();
    else {
      root.querySelector('.question-card')?.classList.add('question-leaving');
      switchTimer = window.setTimeout(swap, 145);
    }
  }

  function quiz(): void {
    root.innerHTML = `
      <div class="quiz-flow">
        <div class="quiz-hud">
          <div class="quiz-hud-top"><span>状态快测</span><span class="quiz-progress"></span></div>
          <div class="progress-ticks" aria-hidden="true">${'<span></span>'.repeat(questions.length)}</div>
          <div class="status-grid">${barMarkup(getQuestionBars(answers, step))}</div>
        </div>
        <div class="question-stage"></div>
      </div>`;
    questionMarkup();
  }

  function result(archetype: Archetype, isPreview: boolean): void {
    const bars = isPreview ? archetype.bars : getStatusBars(answers);
    root.innerHTML = `
      <section class="result-flow" style="--accent:${archetype.quadrant.accent};--tint:${archetype.quadrant.tint}">
        <div class="result-context"><span class="eyebrow"><span class="eyebrow-dot"></span>${isPreview ? '图鉴预览' : '我的测算结果'}</span>
          <button id="open-atlas" class="text-button">${isPreview ? '查看其他原型' : '查看生活图鉴'} <span aria-hidden="true">→</span></button>
        </div>
        <article class="result-card">
          <div class="result-main">
            <div class="result-title">
              <div class="result-meta"><span class="quadrant-pill">${archetype.quadrant.label}</span><span>#${formatArchetypeId(archetype.id)}</span></div>
              <h1 tabindex="-1" data-view-heading>${archetype.title}</h1>
              <p>${archetype.subtitle}</p>
              <div class="status-grid">${barMarkup(bars)}</div>
            </div>
            <figure class="result-art art" aria-hidden="true"><div class="art-placeholder"><span></span><span></span><span></span></div><img alt="" decoding="async"></figure>
          </div>
          <div class="result-notes">
            <div class="tradeoffs">
              <div><h2>手里的支点</h2><p>${archetype.support}</p></div>
              <div><h2>不容易的地方</h2><p>${archetype.tradeoff}</p></div>
            </div>
            <p class="result-comment">${archetype.comment}</p>
            <div class="result-reminder"><h2>留一点余地</h2><p>${archetype.reminder}</p></div>
          </div>
        </article>
        <div class="result-actions">
          ${isPreview
            ? `<button class="button primary" id="leave-preview">${ownResult ? '返回我的测算结果' : '返回状态快测'}</button>`
            : '<button class="button primary" id="quiz-poster">生成分享海报 <span aria-hidden="true">→</span></button><a class="button secondary" href="#calculator">算算生活成本 <span aria-hidden="true">→</span></a><button class="text-button" id="restart-quiz">再测一次</button>'}
        </div>
        <p class="action-status" role="status"></p>
      </section>`;
    initIllustration(root.querySelector('.result-art')!, archetype.image);
    bind('open-atlas', openAtlas);
    bind('leave-preview', () => {
      preview = undefined;
      if (ownResult) screen = 'result';
      show();
      window.scrollTo(0, 0);
      focusHeading();
    });
    bind('restart-quiz', () => {
      answers = [];
      ownResult = undefined;
      step = 0;
      screen = 'questions';
      persist();
      show();
      window.scrollTo(0, 0);
      focusHeading();
    });
    bind('quiz-poster', (event) => {
      if (posterLoading) return;
      const trigger = event.currentTarget as HTMLButtonElement;
      const status = root.querySelector('.action-status')!;
      posterLoading = true;
      status.textContent = '正在准备海报…';
      void import('./poster').then(({ openQuizPoster }) => {
        if (mounted && trigger.isConnected) openQuizPoster(archetype, bars, trigger);
      }).catch(() => {
        status.textContent = '海报加载失败，请再试一次。';
      }).finally(() => {
        if (status.textContent === '正在准备海报…') status.textContent = '';
        posterLoading = false;
      });
    });
  }

  function show(): void {
    if (preview) result(preview, true);
    else if (screen === 'result' && ownResult) result(ownResult, false);
    else if (screen === 'questions') quiz();
    else home();
  }

  show();
  return () => {
    mounted = false;
    window.clearTimeout(switchTimer);
    window.clearTimeout(unlockTimer);
  };
}
