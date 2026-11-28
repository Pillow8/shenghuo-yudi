/** Model 2 QR Code, versions 1–10, error correction level M. */
export interface QrCode {
  version: number;
  size: number;
  mask: number;
  modules: readonly (readonly boolean[])[];
}

const totalCodewords = [26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
const eccPerBlock = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const blockCounts = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const alignmentPositions = [
  [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
  [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
];

function dataCapacity(version: number): number {
  const index = version - 1;
  return totalCodewords[index] - eccPerBlock[index] * blockCounts[index];
}

function dataCodewords(bytes: Uint8Array, version: number, utf8: boolean): number[] {
  const limit = dataCapacity(version) * 8;
  const bits: number[] = [];
  const append = (value: number, count: number) => {
    for (let shift = count - 1; shift >= 0; shift--) bits.push((value >>> shift) & 1);
  };
  if (utf8) {
    append(0b0111, 4); // Extended Channel Interpretation, assignment 26 (UTF-8).
    append(26, 8);
  }
  append(0b0100, 4); // Byte mode.
  append(bytes.length, version < 10 ? 8 : 16);
  for (const byte of bytes) append(byte, 8);
  append(0, Math.min(4, limit - bits.length));
  append(0, (8 - bits.length % 8) % 8);

  const words: number[] = [];
  for (let index = 0; index < bits.length; index += 8) {
    let word = 0;
    for (let bit = 0; bit < 8; bit++) word = (word << 1) | bits[index + bit];
    words.push(word);
  }
  for (let pad = 0; words.length < limit / 8; pad++) words.push(pad % 2 ? 0x11 : 0xec);
  return words;
}

function multiply(a: number, b: number): number {
  let product = 0;
  while (b) {
    if (b & 1) product ^= a;
    a = (a << 1) ^ ((a & 0x80) ? 0x11d : 0);
    b >>>= 1;
  }
  return product;
}

function generatorPolynomial(degree: number): number[] {
  let polynomial = [1];
  let root = 1;
  for (let index = 0; index < degree; index++) {
    const next = Array<number>(polynomial.length + 1).fill(0);
    polynomial.forEach((coefficient, position) => {
      next[position] ^= coefficient;
      next[position + 1] ^= multiply(coefficient, root);
    });
    polynomial = next;
    root = multiply(root, 2);
  }
  return polynomial;
}

function reedSolomon(data: number[], generator: number[]): number[] {
  const degree = generator.length - 1;
  const remainder = data.concat(Array<number>(degree).fill(0));
  for (let index = 0; index < data.length; index++) {
    const factor = remainder[index];
    for (let offset = 1; offset <= degree; offset++) {
      remainder[index + offset] ^= multiply(generator[offset], factor);
    }
  }
  return remainder.slice(data.length);
}

function interleave(data: number[], version: number): number[] {
  const count = blockCounts[version - 1];
  const degree = eccPerBlock[version - 1];
  const shortLength = Math.floor(data.length / count);
  const shortCount = count - data.length % count;
  const generator = generatorPolynomial(degree);
  const blocks: { data: number[]; ecc: number[] }[] = [];
  let offset = 0;
  for (let index = 0; index < count; index++) {
    const length = shortLength + (index < shortCount ? 0 : 1);
    const payload = data.slice(offset, offset + length);
    blocks.push({ data: payload, ecc: reedSolomon(payload, generator) });
    offset += length;
  }
  const result: number[] = [];
  for (let column = 0; column < blocks[count - 1].data.length; column++) {
    for (const block of blocks) if (column < block.data.length) result.push(block.data[column]);
  }
  for (let column = 0; column < degree; column++) {
    for (const block of blocks) result.push(block.ecc[column]);
  }
  return result;
}

const masks: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => x * y % 2 + x * y % 3 === 0,
  (x, y) => (x * y % 2 + x * y % 3) % 2 === 0,
  (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0,
];

function penaltyForLine(line: boolean[]): number {
  const runs: { dark: boolean; length: number }[] = [];
  for (const dark of line) {
    const previous = runs[runs.length - 1];
    if (previous?.dark === dark) previous.length++;
    else runs.push({ dark, length: 1 });
  }
  let penalty = runs.reduce((sum, { length }) => sum + (length >= 5 ? length - 2 : 0), 0);
  // The light field outside the symbol can complete either flank of a finder-like pattern.
  for (let index = 0; index + 4 < runs.length; index++) {
    const center = runs[index + 2].length;
    const ratio = runs[index].length;
    if (!runs[index].dark || center !== 3 * ratio || runs[index + 1].length !== ratio
      || runs[index + 3].length !== ratio || runs[index + 4].length !== ratio) continue;
    const before = (runs[index - 1]?.length ?? 0) + (index <= 1 ? line.length : 0);
    const after = (runs[index + 5]?.length ?? 0) + (index + 6 >= runs.length ? line.length : 0);
    if (before >= 4 * ratio && after >= ratio) penalty += 40;
    if (after >= 4 * ratio && before >= ratio) penalty += 40;
  }
  return penalty;
}

function penaltyScore(matrix: boolean[][]): number {
  const size = matrix.length;
  let penalty = 0;
  let darkCount = 0;
  for (let y = 0; y < size; y++) {
    penalty += penaltyForLine(matrix[y]) + penaltyForLine(matrix.map((row) => row[y]));
    for (let x = 0; x < size; x++) {
      const dark = matrix[y][x];
      if (dark) darkCount++;
      if (x && y && dark === matrix[y][x - 1] && dark === matrix[y - 1][x] && dark === matrix[y - 1][x - 1]) {
        penalty += 3;
      }
    }
  }
  const area = size ** 2;
  return penalty + Math.max(0, Math.ceil(Math.abs(20 * darkCount - 10 * area) / area) - 1) * 10;
}

function bch(value: number, degree: number, generator: number): number {
  let remainder = value;
  for (let index = 0; index < degree; index++) {
    remainder = (remainder << 1) ^ ((remainder >>> (degree - 1)) * generator);
  }
  return (value << degree) | remainder;
}

export function encodeQr(text: string): QrCode {
  const bytes = new TextEncoder().encode(text);
  const utf8 = bytes.some((byte) => byte >= 128);
  let version = 1;
  for (; version <= 10; version++) {
    const countBits = version < 10 ? 8 : 16;
    if (4 + countBits + bytes.length * 8 + (utf8 ? 12 : 0) <= dataCapacity(version) * 8) break;
  }
  if (version > 10) throw new RangeError('QR payload exceeds version 10-M byte capacity');

  const size = 17 + 4 * version;
  const matrix = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const reserved = matrix.map((row) => row.slice());
  const functionModule = (x: number, y: number, dark: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    reserved[y][x] = true;
    matrix[y][x] = dark;
  };

  for (let i = 0; i < size; i++) {
    functionModule(6, i, i % 2 === 0);
    functionModule(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const ring = Math.max(Math.abs(dx), Math.abs(dy));
        functionModule(cx + dx, cy + dy, ring !== 2 && ring !== 4);
      }
    }
  }
  const positions = alignmentPositions[version - 1];
  const last = positions.length - 1;
  positions.forEach((cy, row) => positions.forEach((cx, column) => {
    if ((row === 0 && (column === 0 || column === last)) || (row === last && column === 0)) return;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        functionModule(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
  }));

  const writeFormat = (mask: number) => {
    // Level M uses format bits 00.
    const format = bch(mask, 10, 0x537) ^ 0x5412;
    const dark = (i: number) => ((format >>> i) & 1) !== 0;
    for (let i = 0; i < 6; i++) functionModule(8, i, dark(i));
    functionModule(8, 7, dark(6));
    functionModule(8, 8, dark(7));
    functionModule(7, 8, dark(8));
    for (let i = 9; i < 15; i++) functionModule(14 - i, 8, dark(i));
    for (let i = 0; i < 8; i++) functionModule(size - 1 - i, 8, dark(i));
    for (let i = 8; i < 15; i++) functionModule(8, size - 15 + i, dark(i));
    functionModule(8, size - 8, true);
  };
  writeFormat(0);

  if (version >= 7) {
    const encoded = bch(version, 12, 0x1f25);
    for (let bit = 0; bit < 18; bit++) {
      const a = size - 11 + bit % 3;
      const b = Math.floor(bit / 3);
      const dark = ((encoded >>> bit) & 1) !== 0;
      functionModule(a, b, dark);
      functionModule(b, a, dark);
    }
  }

  const words = interleave(dataCodewords(bytes, version, utf8), version);
  let bit = 0;
  let upward = true;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right--;
    for (let offset = 0; offset < size; offset++) {
      const y = upward ? size - 1 - offset : offset;
      for (let x = right; x >= right - 1; x--) {
        if (reserved[y][x] || bit >= words.length * 8) continue;
        matrix[y][x] = ((words[bit >>> 3] >>> (7 - (bit & 7))) & 1) !== 0;
        bit++;
      }
    }
    upward = !upward;
  }

  const applyMask = (mask: number) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (!reserved[y][x] && masks[mask](x, y)) matrix[y][x] = !matrix[y][x];
      }
    }
  };
  let bestMask = 0;
  let bestPenalty = Infinity;
  for (let mask = 0; mask < masks.length; mask++) {
    applyMask(mask);
    writeFormat(mask);
    const penalty = penaltyScore(matrix);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = mask;
    }
    applyMask(mask);
  }
  applyMask(bestMask);
  writeFormat(bestMask);
  return { version, size, mask: bestMask, modules: matrix };
}

const quietZone = 4;

type QrSurface = Pick<CanvasRenderingContext2D, 'fillStyle' | 'fillRect'>;

export function qrPixelSize(code: QrCode, modulePixels: number): number {
  return (code.size + quietZone * 2) * modulePixels;
}

export function paintQr(surface: QrSurface, code: QrCode, x: number, y: number, modulePixels: number): void {
  if (![x, y, modulePixels].every(Number.isInteger) || modulePixels < 1) {
    throw new RangeError('QR coordinates and module size must use whole pixels');
  }
  const width = qrPixelSize(code, modulePixels);
  surface.fillStyle = '#FFFFFF';
  surface.fillRect(x, y, width, width);
  surface.fillStyle = '#000000';
  code.modules.forEach((row, yi) => row.forEach((dark, xi) => {
    if (dark) surface.fillRect(x + (quietZone + xi) * modulePixels, y + (quietZone + yi) * modulePixels, modulePixels, modulePixels);
  }));
}
