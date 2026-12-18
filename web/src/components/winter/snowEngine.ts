export interface Flake {
  x: number;
  y: number;
  vy: number;
  phase: number;
  depth: 0 | 1 | 2;
  debris: boolean;
}

export interface SnowState {
  cell: number;
  cols: number;
  rows: number;
  grid: Uint8Array;
  imgData: ImageData;
  flakes: Flake[];
  floorFront: Int16Array;
  floorBack: Int16Array;
  tick: number;
}

export function spawnFlake(cols: number, rows: number, randomY: boolean): Flake {
  const r = Math.random();
  const depth: 0 | 1 | 2 = r < 0.25 ? 0 : r < 0.88 ? 1 : 2;
  const baseVy = depth === 0 ? 0.12 : depth === 1 ? 0.24 : 0.55;
  const randVy = depth === 0 ? 0.1 : depth === 1 ? 0.35 : 0.3;
  return {
    x: Math.random() * Math.max(1, cols),
    y: randomY ? Math.random() * Math.max(1, rows) : -2,
    vy: baseVy + Math.random() * randVy,
    phase: Math.random() * Math.PI * 2,
    depth,
    debris: false,
  };
}

export function cellAt(state: SnowState, x: number, y: number): number {
  if (x < 0 || x >= state.cols || y >= state.rows) return 1;
  if (y < 0) return 0;
  return state.grid[y * state.cols + x];
}

function settledDepthBelow(state: SnowState, x: number, y: number): number {
  let count = 0;
  while (cellAt(state, x, y + 1 + count) === 2 && count < 6) {
    count++;
  }
  return count;
}

export function stepSnowPhysics(state: SnowState): void {
  state.tick++;
  const { cols, rows, grid, flakes } = state;
  for (let i = flakes.length - 1; i >= 0; i--) {
    const f = flakes[i];
    f.y += f.vy;
    f.x += 0.12 * Math.sin(f.phase + 0.02 * state.tick);
    const gx = Math.floor(f.x);
    const gy = Math.floor(f.y);

    if (f.depth !== 1) {
      if (gy >= rows) {
        if (f.debris) flakes.splice(i, 1);
        else flakes[i] = spawnFlake(cols, rows, false);
      }
      continue;
    }

    const blocked = gy >= rows || gx < 0 || gx >= cols || cellAt(state, gx, gy) !== 0;
    if (!blocked && cellAt(state, gx, gy + 1) !== 0) {
      const dir = Math.random() < 0.5 ? -1 : 1;
      if (cellAt(state, gx + dir, gy + 1) === 0 && cellAt(state, gx + dir, gy) === 0) {
        f.x += dir;
      } else if (cellAt(state, gx - dir, gy + 1) === 0 && cellAt(state, gx - dir, gy) === 0) {
        f.x -= dir;
      } else {
        if (gy >= 0 && settledDepthBelow(state, gx, gy) < 5) {
          grid[gy * cols + gx] = 2;
        }
        if (f.debris) flakes.splice(i, 1);
        else flakes[i] = spawnFlake(cols, rows, false);
        continue;
      }
    }

    if (blocked) {
      if (f.debris) flakes.splice(i, 1);
      else flakes[i] = spawnFlake(cols, rows, false);
    }
  }
}

export function drawSnowFrame(ctx: CanvasRenderingContext2D, state: SnowState): void {
  const { cols, rows, grid, imgData, flakes, floorFront, floorBack } = state;
  const buf = imgData.data;
  buf.fill(0);

  const put = (x: number, y: number, r: number, g: number, b: number, a = 255) => {
    if (x < 0 || x >= cols || y < 0 || y >= rows) return;
    const idx = (y * cols + x) * 4;
    buf[idx] = r;
    buf[idx + 1] = g;
    buf[idx + 2] = b;
    buf[idx + 3] = a;
  };

  for (const f of flakes) {
    if (f.depth !== 0) continue;
    const gx = Math.floor(f.x);
    const gy = Math.floor(f.y);
    if (cellAt(state, gx, gy) === 0) put(gx, gy, 255, 255, 255, 165);
  }

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const v = grid[y * cols + x];
      if (v === 0 && y >= floorBack[x]) {
        put(x, y, y === floorBack[x] ? 240 : 214, y === floorBack[x] ? 248 : 233, y === floorBack[x] ? 255 : 251, 230);
      } else if (v === 3) {
        if (y - floorFront[x] === 4 && Math.sin(x / 6) > -0.2) put(x, y, 208, 229, 250, 255);
        else put(x, y, 255, 255, 255, 255);
      } else if (v === 2) {
        if (cellAt(state, x, y + 1) < 2 && cellAt(state, x, y - 1) >= 2) put(x, y, 186, 215, 246, 255);
        else put(x, y, 255, 255, 255, 255);
      }
    }
  }

  for (const f of flakes) {
    if (f.depth === 0) continue;
    const gx = Math.floor(f.x);
    const gy = Math.floor(f.y);
    put(gx, gy, 255, 255, 255, 255);
    if (f.depth === 2) {
      put(gx + 1, gy, 255, 255, 255, 240);
      put(gx, gy + 1, 255, 255, 255, 240);
      put(gx + 1, gy + 1, 255, 255, 255, 210);
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

export function rasterizeSnowObstacles(
  parent: HTMLElement,
  rect: DOMRect,
  cell: number,
  cols: number,
  rows: number,
  grid: Uint8Array,
): void {
  const off = document.createElement('canvas');
  off.width = Math.ceil(rect.width);
  off.height = Math.ceil(rect.height);
  const offCtx = off.getContext('2d', { willReadFrequently: true });
  if (!offCtx) return;

  for (const el of parent.querySelectorAll<HTMLElement>('[data-snow-text]')) {
    const style = getComputedStyle(el);
    offCtx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    offCtx.textBaseline = 'alphabetic';
    for (const line of Array.from(el.children)) {
      const baseline = line.querySelector<HTMLElement>('[data-snow-baseline]');
      if (!baseline) continue;
      const y = baseline.getBoundingClientRect().bottom - rect.top;
      for (const ch of Array.from(line.children)) {
        if (ch === baseline) continue;
        offCtx.fillText(ch.textContent ?? '', ch.getBoundingClientRect().left - rect.left, y);
      }
    }
  }
  for (const ledge of parent.querySelectorAll<HTMLElement>('[data-snow-ledge]')) {
    const r = ledge.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      offCtx.fillRect(r.left - rect.left, r.top - rect.top, r.width, Math.min(r.height, 12));
    }
  }
  const px = offCtx.getImageData(0, 0, off.width, off.height).data;
  for (let y = 0; y < rows; y++) {
    const sy = Math.min(off.height - 1, Math.floor((y + 0.5) * cell));
    for (let x = 0; x < cols; x++) {
      const sx = Math.min(off.width - 1, Math.floor((x + 0.5) * cell));
      if (px[(sy * off.width + sx) * 4 + 3] > 127) {
        grid[y * cols + x] = 1;
      }
    }
  }
}
