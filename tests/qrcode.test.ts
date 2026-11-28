import { describe, expect, it } from 'vitest';
import jsQR from 'jsqr';
import { encodeQr, paintQr, qrPixelSize } from '../src/core/qrcode';
import type { QrCode } from '../src/core/qrcode';

function rasterize(code: QrCode, modulePixels = 5) {
  const width = qrPixelSize(code, modulePixels);
  const pixels = new Uint8ClampedArray(width * width * 4);
  const surface = {
    fillStyle: '',
    fillRect(x: number, y: number, w: number, h: number) {
      if (![x, y, w, h].every(Number.isInteger)) throw new Error('Non-integer QR drawing operation');
      const shade = this.fillStyle === '#FFFFFF' ? 255 : 0;
      for (let row = y; row < y + h; row++) {
        for (let column = x; column < x + w; column++) {
          const pixel = (row * width + column) * 4;
          pixels[pixel] = pixels[pixel + 1] = pixels[pixel + 2] = shade;
          pixels[pixel + 3] = 255;
        }
      }
    },
  };
  paintQr(surface, code, 0, 0, modulePixels);
  return { pixels, width };
}

function decode(code: QrCode, modulePixels?: number) {
  const { pixels, width } = rasterize(code, modulePixels);
  return jsQR(pixels, width, width, { inversionAttempts: 'dontInvert' });
}

describe('ISO QR Code byte-mode symbols', () => {
  it.each([
    'https://shenghuo-yudi.pages.dev',
    'https://developers.cloudflare.com/workers/static-assets/?mode=spa#configuration',
    'https://www.qrcode.com/en/about/version.html',
    'https://example.org/share/生活余地',
  ])('decodes the painted QR for %s', (url) => {
    expect(decode(encodeQr(url))?.data).toBe(url);
  });

  it('selects every version through 10-M and decodes at the maximum capacity of each', () => {
    const capacities = [14, 26, 42, 62, 84, 106, 122, 152, 180, 213];
    capacities.forEach((length, index) => {
      const prefix = 'https://x.io/';
      const payload = prefix + 'a'.repeat(length - prefix.length);
      const code = encodeQr(payload);
      expect(code.version).toBe(index + 1);
      expect(code.size).toBe(21 + index * 4);
      expect(code.mask).toBeGreaterThanOrEqual(0);
      expect(code.mask).toBeLessThan(8);
      expect(decode(code)?.data).toBe(payload);
    });
    expect(() => encodeQr('a'.repeat(214))).toThrow(RangeError);
  });

  it('selects and decodes all eight data masks across varied payloads', () => {
    const suffixes = [
      '1nf48iy', 'oc1qm', '1f34v5b'.repeat(2), '7fkm1c',
      't7ljy4'.repeat(4), 'dqb0hi'.repeat(4), '1t4av7l'.repeat(2), 'is4sh2'.repeat(5),
    ];
    const observed = suffixes.map((suffix) => {
      const url = `https://example.org/share/${suffix}`;
      const code = encodeQr(url);
      expect(decode(code)?.data).toBe(url);
      return code.mask;
    });
    expect(observed.sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('paints an opaque four-module white quiet zone at whole-pixel coordinates', () => {
    const code = encodeQr('https://x.io/');
    const modulePixels = 3;
    const { pixels, width } = rasterize(code, modulePixels);
    const border = 4 * modulePixels;
    const color = (x: number, y: number) => Array.from(pixels.slice((y * width + x) * 4, (y * width + x) * 4 + 4));
    for (let y = 0; y < width; y++) {
      for (let x = 0; x < width; x++) {
        if (x < border || y < border || x >= width - border || y >= width - border) {
          expect(color(x, y)).toEqual([255, 255, 255, 255]);
        }
      }
    }
    expect(color(border, border)).toEqual([0, 0, 0, 255]);
    expect(decode(code, modulePixels)?.data).toBe('https://x.io/');
  });

  it('recovers the URL with a damaged data module', () => {
    const url = 'https://shenghuo-yudi.pages.dev';
    const code = encodeQr(url);
    const modules = code.modules.map((row) => [...row]);
    modules[code.size - 1][code.size - 1] = !modules[code.size - 1][code.size - 1];
    expect(decode({ ...code, modules })?.data).toBe(url);
  });
});
