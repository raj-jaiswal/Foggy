'use client';

import { useEffect, useRef } from 'react';
import {
  cellAt,
  drawSnowFrame,
  rasterizeSnowObstacles,
  type SnowState,
  spawnFlake,
  stepSnowPhysics,
} from '@/components/winter/snowEngine';

export interface SnowfallCanvasProps {
  className?: string;
  /** Initial simulation ticks to pre-settle snow on ledges & text. */
  warmupTicks?: number;
}

const FRAME_MS = 1000 / 60;

/**
 * Pixel-art snowfall canvas inspired by wemakedevs.org/aws/winter.
 * Snow settles onto [data-snow-text] letters and [data-snow-ledge] elements,
 * forms a wavy pixel snowbank along the floor, and scatters on pointer hover.
 */
export function SnowfallCanvas({ className = '', warmupTicks = 240 }: SnowfallCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !parent || !ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let state: SnowState | null = null;
    let rafId = 0;
    let lastTime = 0;
    let accum = 0;
    let visible = true;
    let disposed = false;

    const rebuild = () => {
      const rect = parent.getBoundingClientRect();
      const cell = rect.width < 640 ? 3 : 4;
      const cols = Math.ceil(rect.width / cell);
      const rows = Math.ceil(rect.height / cell);
      if (cols < 1 || rows < 1) return;

      canvas.width = cols;
      canvas.height = rows;
      const grid = new Uint8Array(cols * rows);
      const imgData = ctx.createImageData(cols, rows);
      rasterizeSnowObstacles(parent, rect, cell, cols, rows, grid);

      const floorFront = new Int16Array(cols);
      const floorBack = new Int16Array(cols);
      for (let x = 0; x < cols; x++) {
        const frontH = Math.round(5 + 3 * Math.sin(x / 21) + 1.5 * Math.sin(x / 7.3 + 1.7));
        const backH = Math.round(9 + 3.5 * Math.sin(x / 29 + 2.4) + 2 * Math.sin(x / 11));
        floorFront[x] = Math.max(0, rows - frontH);
        floorBack[x] = Math.max(0, rows - backH);
        for (let y = floorFront[x]; y < rows; y++) {
          grid[y * cols + x] = 3;
        }
      }

      const count = Math.max(24, Math.round(cols * 0.7));
      const flakes = Array.from({ length: count }, () => spawnFlake(cols, rows, true));
      state = { cell, cols, rows, grid, imgData, flakes, floorFront, floorBack, tick: 0 };
      for (let i = 0; i < warmupTicks; i++) {
        stepSnowPhysics(state);
      }
      drawSnowFrame(ctx, state);
    };

    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop);
      if (!visible || !state) {
        lastTime = now;
        return;
      }
      accum = Math.min(accum + (now - (lastTime || now)), FRAME_MS * 4);
      lastTime = now;
      while (accum >= FRAME_MS) {
        stepSnowPhysics(state);
        accum -= FRAME_MS;
      }
      drawSnowFrame(ctx, state);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (reducedMotion || !state || state.cols < 1 || state.rows < 1) return;
      const rect = parent.getBoundingClientRect();
      const px = Math.floor((event.clientX - rect.left) / state.cell);
      const py = Math.floor((event.clientY - rect.top) / state.cell);
      for (let x = px - 5; x <= px + 5; x++) {
        if (x < 0 || x >= state.cols) continue;
        for (let y = Math.min(state.rows - 1, py + 5); y >= 0; y--) {
          if (state.grid[y * state.cols + x] !== 2) continue;
          const inRadius = (x - px) ** 2 + (y - py) ** 2 <= 25;
          if (inRadius || cellAt(state, x, y + 1) === 0) {
            state.grid[y * state.cols + x] = 0;
            if (state.flakes.length < state.cols * 2) {
              state.flakes.push({
                x: x + 0.5 + (inRadius ? (x - px) * 0.25 : 0),
                y,
                vy: 0.45 + Math.random() * 0.5,
                phase: Math.random() * Math.PI * 2,
                depth: 1,
                debris: true,
              });
            }
          }
        }
      }
    };

    const resizeObserver = new ResizeObserver(rebuild);
    const intersectionObserver = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
    });

    document.fonts.ready.then(() => {
      if (disposed) return;
      rebuild();
      resizeObserver.observe(parent);
      for (const ledge of parent.querySelectorAll('[data-snow-ledge]')) {
        resizeObserver.observe(ledge);
      }
      intersectionObserver.observe(parent);
      if (!reducedMotion) {
        parent.addEventListener('pointermove', onPointerMove);
        rafId = requestAnimationFrame(loop);
      }
    });

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      parent.removeEventListener('pointermove', onPointerMove);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
    };
  }, [warmupTicks]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      tabIndex={-1}
      className={`pointer-events-none absolute inset-0 z-10 size-full [image-rendering:pixelated] ${className}`}
    />
  );
}
