export const heroImagePath = '/images/hero.png';

export function initIllustration(container: HTMLElement, path: string): void {
  const image = container.querySelector<HTMLImageElement>('img');
  if (!image) return;
  image.addEventListener('error', () => {
    image.hidden = true;
    container.classList.add('art-missing');
  }, { once: true });
  image.src = path;
}
