import type { Archetype, StatusBars } from '../data/archetypes';
import { formatArchetypeId, statusLabels } from '../data/archetypes';
import type { calculate } from '../core/calc-engine';
import { encodeQr, paintQr, qrPixelSize } from '../core/qrcode';
import { openModal } from './modals';

type Totals = ReturnType<typeof calculate>;
type Draw = (context: CanvasRenderingContext2D, privateMode: boolean) => void;

const paper = '#F5F5F7';
const white = '#FFFFFF';
const ink = '#1D1D1F';
const subdued = '#6E6E73';
const line = '#E5E5EA';
const green = '#0071E3';
const faces = {
  body: '"SF Pro Text",-apple-system,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif',
  display: '"SF Pro Display",-apple-system,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif',
  numbers: '"SF Pro Display",-apple-system,"PingFang SC",ui-monospace,Menlo,sans-serif',
};
type Face = keyof typeof faces;
const noLineStart = /^[，。！？、：；）】》」』〕〉…％]/u;
const noLineEnd = /[（【《「『〔〈]$/u;
const number = new Intl.NumberFormat('zh-CN');

function canonicalUrl(): string {
  const { origin, protocol, hostname } = location;
  const dev = ['localhost', '0.0.0.0', '[::1]'].includes(hostname) || /^127\./.test(hostname);
  return protocol === 'https:' && !dev && origin.length <= 200 ? `${origin}/` : 'https://shenghuo-yudi.shenghuo-yudi.workers.dev/';
}

function font(size: number, weight = 500, face: Face = 'body'): string {
  return `${weight} ${size}px ${faces[face]}`;
}

function card(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number, fill: string, stroke?: string): void {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, fill = ink, weight = 500, face: Face = 'body'): void {
  ctx.fillStyle = fill;
  ctx.font = font(size, weight, face);
  ctx.fillText(text, x, y);
}

function fitLabel(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, size: number, fill = ink, weight = 500, face: Face = 'body'): void {
  ctx.font = font(size, weight, face);
  while (ctx.measureText(text).width > maxWidth && size > 12) ctx.font = font(--size, weight, face);
  label(ctx, text, x, y, size, fill, weight, face);
}

function breakLines(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const rows: string[] = [];
  let row = '';
  for (const char of text) {
    if (char === '\n') {
      rows.push(row);
      row = '';
      continue;
    }
    if (!row || ctx.measureText(row + char).width <= width) {
      row += char;
      continue;
    }
    if (noLineStart.test(char)) {
      const chars = Array.from(row);
      if (chars.length > 1) {
        row = chars.pop()!;
        while (chars.length > 1 && noLineEnd.test(chars[chars.length - 1])) row = chars.pop()! + row;
        rows.push(chars.join(''));
        row += char;
        continue;
      }
    }
    if (noLineEnd.test(row) && row.length > 1) {
      rows.push(row.slice(0, -1));
      row = row.slice(-1) + char;
    } else {
      rows.push(row);
      row = char;
    }
  }
  if (row) rows.push(row);
  return rows;
}

function paragraph(
  ctx: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, height: number,
  options: { size?: number; fill?: string; weight?: number } = {},
): void {
  let size = options.size ?? 16;
  let rows: string[];
  let leading: number;
  do {
    ctx.font = font(size, options.weight ?? 500);
    rows = breakLines(ctx, text, width);
    leading = Math.ceil(size * 1.47);
    if (rows.length * leading <= height || size <= 8) break;
    size--;
  } while (true);
  ctx.fillStyle = options.fill ?? subdued;
  rows.forEach((row, index) => ctx.fillText(row, x, y + index * leading));
}

function rule(ctx: CanvasRenderingContext2D, y: number): void {
  ctx.fillStyle = line;
  ctx.fillRect(52, y, 456, 1);
}

function paperFrame(ctx: CanvasRenderingContext2D): void {
  ctx.textBaseline = 'middle';
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 560, 840);
  card(ctx, 24, 24, 512, 792, 26, white, line);
  card(ctx, 52, 50, 22, 22, 6, ink);
  ctx.strokeStyle = white;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(57, 64);
  ctx.lineTo(57, 56);
  ctx.lineTo(67, 56);
  ctx.moveTo(61, 67);
  ctx.lineTo(61, 60);
  ctx.lineTo(69, 60);
  ctx.stroke();
  label(ctx, '生活余地', 82, 61, 16, ink, 700);
  rule(ctx, 86);
}

function footer(ctx: CanvasRenderingContext2D): void {
  rule(ctx, 724);
  label(ctx, '生活余地', 52, 759, 19, ink, 700);
  label(ctx, '扫码看看你的生活余地', 52, 783, 13, subdued);
  const qr = encodeQr(canonicalUrl());
  const scale = ctx.getTransform().a;
  const modulePixels = Math.max(1, Math.floor(73 * scale / (qr.size + 8)));
  const size = qrPixelSize(qr, modulePixels);
  const x = Math.round(508 * scale) - size;
  const y = Math.round(771 * ctx.getTransform().d - size / 2);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  paintQr(ctx, qr, x, y, modulePixels);
  ctx.restore();
}

function loadIllustration(path: string): Promise<HTMLImageElement | undefined> {
  return new Promise((resolve) => {
    const image = new Image();
    const finish = (result?: HTMLImageElement) => {
      clearTimeout(timeout);
      image.onload = image.onerror = null;
      resolve(result);
    };
    const timeout = window.setTimeout(() => finish(), 2600);
    image.onload = () => finish(image);
    image.onerror = () => finish();
    image.src = path;
  });
}

function illustration(ctx: CanvasRenderingContext2D, archetype: Archetype, image: HTMLImageElement | undefined): void {
  card(ctx, 52, 217, 456, 178, 16, archetype.quadrant.tint);
  if (image?.naturalWidth && image.naturalHeight) {
    const scale = Math.min(416 / image.naturalWidth, 168 / image.naturalHeight);
    const w = image.naturalWidth * scale;
    const h = image.naturalHeight * scale;
    ctx.drawImage(image, 280 - w / 2, 306 - h / 2, w, h);
  } else {
    ctx.save();
    ctx.translate(280, 306);
    ctx.rotate(-0.16);
    card(ctx, -55, -59, 110, 118, 12, paper, archetype.quadrant.accent);
    ctx.rotate(0.28);
    card(ctx, -36, -44, 92, 91, 10, white, archetype.quadrant.accent);
    ctx.restore();
  }
}

function drawQuiz(ctx: CanvasRenderingContext2D, archetype: Archetype, bars: StatusBars, image: HTMLImageElement | undefined): void {
  const { quadrant, title, subtitle } = archetype;
  const accent = quadrant.accent;
  const badgeY = 109;
  ctx.font = font(13, 650);
  const badge = ctx.measureText(quadrant.label).width + 28;
  card(ctx, 52, badgeY, badge, 26, 13, quadrant.tint);
  label(ctx, quadrant.label, 66, badgeY + 13, 13, accent, 650);
  label(ctx, `#${formatArchetypeId(archetype.id)}`, 478, badgeY + 13, 14, subdued, 500, 'numbers');
  fitLabel(ctx, title, 52, 160, 456, 42, ink, 700, 'display');
  fitLabel(ctx, subtitle, 54, 198, 452, 15, subdued);
  illustration(ctx, archetype, image);

  (Object.keys(statusLabels) as (keyof StatusBars)[]).forEach((key, index) => {
    const x = 52 + index * 156;
    label(ctx, statusLabels[key], x, 423, 14, subdued);
    ctx.textAlign = 'right';
    label(ctx, String(bars[key]), x + 144, 423, 17, ink, 700, 'numbers');
    ctx.textAlign = 'left';
    card(ctx, x, 437, 144, 6, 3, quadrant.tint);
    card(ctx, x, 437, 144 * bars[key] / 100, 6, 3, accent);
  });

  const notes = [
    { title: '手里的支点', body: archetype.support },
    { title: '不容易的地方', body: archetype.tradeoff },
  ];
  notes.forEach((note, index) => {
    const x = 52 + index * 232;
    card(ctx, x, 466, 224, 92, 11, quadrant.tint);
    label(ctx, note.title, x + 14, 485, 14, accent, 700);
    paragraph(ctx, note.body, x + 14, 505, 196, 53, { size: 14, fill: ink });
  });
  paragraph(ctx, archetype.comment, 52, 582, 456, 74, { size: 16, fill: ink });
  card(ctx, 52, 648, 456, 62, 11, paper);
  label(ctx, '留一点余地', 65, 664, 13, accent, 700);
  paragraph(ctx, archetype.reminder, 65, 682, 430, 42, { size: 14 });
}

function amount(value: number): string {
  return `${value < 0 ? '−' : ''}¥${number.format(Math.abs(value))}`;
}

function drawCalc(ctx: CanvasRenderingContext2D, city: string, income: number, totals: Totals, privateMode: boolean): void {
  label(ctx, '生活成本精算', 52, 120, 14, green, 700);
  label(ctx, city, 51, 174, 53, ink, 700, 'display');

  if (privateMode) {
    card(ctx, 52, 226, 456, 228, 18, '#F0F7FF');
    label(ctx, '结余率', 72, 263, 17, green, 600);
    fitLabel(ctx, totals.rateLabel, 70, 332, 415, 58, ink, 700, 'numbers');
    label(ctx, totals.cushion, 72, 413, 19, green, 600);
  } else {
    const metrics = [
      ['每月到手收入', amount(income)], ['每月总支出', amount(totals.total)],
      ['预计月结余', income ? amount(totals.balance) : '—'], ['结余率', totals.rateLabel],
    ];
    metrics.forEach(([title, value], index) => {
      const x = 52 + index % 2 * 232;
      const y = 220 + Math.floor(index / 2) * 94;
      card(ctx, x, y, 224, 82, 14, '#F5F5F7');
      label(ctx, title, x + 15, y + 21, 14, subdued, 500);
      fitLabel(ctx, value, x + 14, y + 54, 196, 28, ink, 700, 'numbers');
    });
    label(ctx, totals.cushion, 52, 424, 17, green, 600);
  }

  label(ctx, '支出构成', 52, 498, 22, ink, 700);
  card(ctx, 52, 530, 456, 18, 9, paper);
  ctx.save();
  ctx.clip();
  let x = 52;
  for (const segment of totals.segments) {
    const width = 456 * segment.proportion;
    ctx.fillStyle = segment.color;
    ctx.fillRect(x, 530, width, 18);
    x += width;
  }
  ctx.restore();

  totals.segments.forEach((segment, index) => {
    const y = 582 + index * 42;
    card(ctx, 52, y - 4, 8, 8, 4, segment.color);
    label(ctx, segment.label, 68, y, 16, subdued);
    ctx.textAlign = 'right';
    label(ctx, privateMode ? `${(100 * segment.proportion).toFixed(1)}%` : amount(segment.amount), 508, y, 17, ink, 650, 'numbers');
    ctx.textAlign = 'left';
  });
}

function rasterize(draw: Draw, privateMode: boolean): string {
  const canvas = document.createElement('canvas');
  for (const [width, height] of [[1120, 1680], [750, 1120]]) {
    try {
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas rendering unavailable');
      context.setTransform(width / 560, 0, 0, height / 840, 0, 0);
      paperFrame(context);
      draw(context, privateMode);
      footer(context);
      const image = canvas.toDataURL('image/png');
      if (image.startsWith('data:image/png;base64,') && image.length > 40) return image;
    } catch {
      // Some webviews have a lower canvas memory limit.
    } finally {
      canvas.width = canvas.height = 1;
    }
  }
  throw new Error('Poster rendering failed');
}

function openPoster(prepare: Promise<Draw>, calculator: boolean, opener: HTMLElement): void {
  const modal = openModal('分享海报', 'poster-modal', { opener });
  const body = document.createElement('div');
  body.className = 'poster-body';
  const privateControl = document.createElement('label');
  privateControl.className = 'poster-privacy';
  const toggle = document.createElement('input');
  toggle.type = 'checkbox';
  toggle.checked = true;
  privateControl.append(toggle, '隐藏具体金额（防社死模式）');
  const placeholder = document.createElement('div');
  placeholder.className = 'poster-stage';
  const image = document.createElement('img');
  image.alt = calculator ? '生活成本测算分享海报' : '生活原型测算分享海报';
  image.hidden = true;
  const status = document.createElement('p');
  status.className = 'poster-status';
  status.setAttribute('role', 'status');
  const prompt = document.createElement('p');
  prompt.className = 'poster-prompt';
  prompt.textContent = '长按图片保存或转发好友';
  const download = document.createElement('a');
  download.className = 'button secondary';
  download.textContent = '下载图片';
  download.download = '生活余地.png';
  download.hidden = true;
  let sequence = 0;
  const wechat = /MicroMessenger/i.test(navigator.userAgent);
  placeholder.append(image, status);
  if (calculator) body.append(privateControl);
  body.append(placeholder, prompt);
  if (!wechat) body.append(download);
  modal.panel.append(body);

  async function render(): Promise<void> {
    const ticket = ++sequence;
    const privateMode = toggle.checked;
    image.hidden = true;
    image.removeAttribute('src');
    download.hidden = true;
    download.removeAttribute('href');
    status.hidden = false;
    status.textContent = '正在生成海报…';
    try {
      const draw = await prepare;
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      if (modal.closed || ticket !== sequence) return;
      const png = rasterize(draw, privateMode);
      image.src = png;
      image.hidden = false;
      status.hidden = true;
      if (!wechat) {
        download.href = png;
        download.hidden = false;
      }
    } catch {
      if (!modal.closed && ticket === sequence) status.textContent = '海报生成失败，请关闭后再试一次。';
    }
  }

  toggle.addEventListener('change', () => void render());
  void render();
}

export function openQuizPoster(archetype: Archetype, bars: StatusBars, opener: HTMLElement): void {
  openPoster(loadIllustration(archetype.image).then((image) => (ctx) => drawQuiz(ctx, archetype, bars, image)), false, opener);
}

export function openCalcPoster(city: string, income: number, totals: Totals, opener: HTMLElement): void {
  openPoster(Promise.resolve((ctx, privateMode) => drawCalc(ctx, city, income, totals, privateMode)), true, opener);
}
