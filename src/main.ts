import './styles/tokens.css';
import './styles/base.css';
import './styles/quiz.css';
import './styles/modals.css';
import { closeActiveModal } from './ui/modals';
import { mountQuiz } from './ui/quiz-view';

const app = document.querySelector<HTMLElement>('#app')!;
let unmount: (() => void) | undefined;
let currentRoute: string | undefined;
let sequence = 0;

async function renderRoute(): Promise<void> {
  const route = location.hash === '#calculator' ? 'calculator' : 'quiz';
  if (route === currentRoute) return;
  const changing = currentRoute !== undefined;
  currentRoute = route;
  const token = ++sequence;
  closeActiveModal();
  unmount?.();
  unmount = undefined;
  app.dataset.mode = route;
  document.querySelectorAll<HTMLElement>('[data-route]').forEach((link) => {
    if (link.dataset.route === route) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  if (changing) window.scrollTo(0, 0);
  if (route === 'calculator') {
    app.innerHTML = '<p class="route-status" role="status">正在打开生活成本精算器…</p>';
    try {
      const { mountCalculator } = await import('./ui/calc-view');
      if (token !== sequence) return;
      unmount = mountCalculator(app);
    } catch {
      if (token !== sequence) return;
      app.innerHTML = '<p class="route-status">精算器加载失败。</p><button class="button secondary" id="retry-route">重试</button>';
      app.querySelector('#retry-route')?.addEventListener('click', () => location.reload());
    }
  } else unmount = mountQuiz(app);
  if (changing) app.focus({ preventScroll: true });
}

window.addEventListener('hashchange', () => void renderRoute());
void renderRoute();
