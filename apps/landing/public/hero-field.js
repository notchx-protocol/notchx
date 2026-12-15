// @ts-check
/**
 * The hero's dot field: dots fly in to a ring, the ring collapses and bursts, and a dotted globe
 * settles with two orbits, a moon and sparkles. Reduced motion shows the settled globe only.
 *
 * Adapted from Better Fullstack's hero field
 * (https://github.com/Marve10s/Better-Fullstack, apps/web/src/components/home/hero-field.tsx):
 * a plain-script port with the brand's dot colour and the landing's layout.
 *
 * MIT License
 *
 * Copyright (c) 2025 Better T Stack
 * Copyright (c) 2026 Better Fullstack
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software
 * and associated documentation files (the "Software"), to deal in the Software without
 * restriction, including without limitation the rights to use, copy, modify, merge, publish,
 * distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
 * Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or
 * substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
 * BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 * DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */

/**
 * @typedef {{ x: number, y: number }} Point
 * @typedef {{ angle: number, from: Point, delay: number }} Flyer
 * @typedef {Point & { size: number, alpha: number, trail: Point }} Free
 * @typedef {{
 *   flyers: Flyer[], cols: number, rows: number, globe: Point & { r: number },
 *   ring: Point & { r: number }, orbits: number[], reach: number,
 *   sparkles: { col: number, row: number, seed: number }[]
 * }} Layout
 */

const GRID = 8;
const DOT = GRID * 0.42;
const SETTLED_MS = 4000;
const SPARKLES = 46;
const FLY_DELAY_MS = 450;
const FLY_MS = 600;
/** Dot brightness steps: dots of one step share a path, so a frame takes one fill per step. */
const LEVELS = 32;
/** The width where the hero splits into copy and globe, as in styles.css. */
const SPLIT_QUERY = '(width >= 900px)';

/** @param {number} value */
const clamp01 = (value) => Math.min(Math.max(value, 0), 1);
/** @param {number} from @param {number} to @param {number} t */
const lerp = (from, to, t) => from + (to - from) * t;
/** @param {number} t */
const easeOut = (t) => 1 - (1 - t) ** 3;
/** @param {number} t */
const easeIn = (t) => t ** 3;
/** @param {number} time @param {number} from @param {number} to */
const progress = (time, from, to) => clamp01((time - from) / (to - from));
/** @param {number} edge0 @param {number} edge1 @param {number} value */
function smoothstep(edge0, edge1, value) {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** @param {number} x @param {number} y @param {number} z */
function hash(x, y, z) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43_758.5453;
  return s - Math.floor(s);
}

/** @param {number} x @param {number} y @param {number} z */
function noise(x, y, z) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const u = (x - xi) * (x - xi) * (3 - 2 * (x - xi));
  const v = (y - yi) * (y - yi) * (3 - 2 * (y - yi));
  const w = (z - zi) * (z - zi) * (3 - 2 * (z - zi));
  /** @param {number} dx @param {number} dy @param {number} dz */
  const corner = (dx, dy, dz) => hash(xi + dx, yi + dy, zi + dz);
  const x00 = lerp(corner(0, 0, 0), corner(1, 0, 0), u);
  const x10 = lerp(corner(0, 1, 0), corner(1, 1, 0), u);
  const x01 = lerp(corner(0, 0, 1), corner(1, 0, 1), u);
  const x11 = lerp(corner(0, 1, 1), corner(1, 1, 1), u);
  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
}

/** @param {number} width @param {number} height @param {boolean} split @returns {Layout} */
function buildLayout(width, height, split) {
  const globeR = split
    ? Math.min(width * 0.12, height * 0.24)
    : Math.min(width * 0.13, height * 0.19);
  const globe = split
    ? { x: width * 0.74, y: height * 0.5, r: globeR }
    : { x: width / 2, y: height * 0.6, r: globeR };
  const ringR = split
    ? Math.min(height * 0.4, width * 0.22)
    : Math.min(height * 0.36, width * 0.32);
  const sparkles = Array.from({ length: SPARKLES }, (_, index) => ({
    col: Math.floor(hash(index, 1, 3) * (width / GRID)),
    row: Math.floor((0.15 + hash(index, 2, 5) * 0.7) * (height / GRID)),
    seed: hash(index, 4, 9),
  }));
  const ringCenter = split ? globe : { x: width / 2, y: height * 0.45 };
  const reach = Math.hypot(width, height) * 0.55;
  const flyerCount = Math.max(48, Math.ceil((Math.PI * 2 * ringR) / (GRID * 0.9)));
  const flyers = Array.from({ length: flyerCount }, (_, index) => {
    const angle = (index / flyerCount) * Math.PI * 2;
    const heading = angle + (hash(index, 7, 1) - 0.5) * 0.9;
    const distance = ringR + reach * (0.7 + 0.6 * hash(index, 8, 2));
    return {
      angle,
      from: {
        x: ringCenter.x + Math.cos(heading) * distance,
        y: ringCenter.y + Math.sin(heading) * distance,
      },
      delay: hash(index, 9, 3) * FLY_DELAY_MS,
    };
  });
  return {
    flyers,
    cols: Math.ceil(width / GRID) + 1,
    rows: Math.ceil(height / GRID) + 1,
    globe,
    ring: { x: ringCenter.x, y: ringCenter.y, r: ringR },
    orbits: [globeR * 1.6, globeR * 2.25],
    reach,
    sparkles,
  };
}

/** The brightness of every grid dot in one frame. */
class Field {
  /** @param {number} cols @param {number} rows */
  constructor(cols, rows) {
    this.cols = cols;
    this.rows = rows;
    this.values = new Float32Array(cols * rows);
  }

  /** @param {number} col @param {number} row @param {number} value */
  put(col, row, value) {
    if (col < 0 || row < 0 || col >= this.cols || row >= this.rows || value <= 0) return;
    const index = row * this.cols + col;
    if (value > (this.values[index] ?? 0)) this.values[index] = value;
  }

  /**
   * @param {Point} center @param {number} radius
   * @param {(col: number, row: number, dx: number, dy: number) => void} visit
   */
  box(center, radius, visit) {
    const fromCol = Math.max(0, Math.floor((center.x - radius) / GRID));
    const toCol = Math.min(this.cols - 1, Math.ceil((center.x + radius) / GRID));
    const fromRow = Math.max(0, Math.floor((center.y - radius) / GRID));
    const toRow = Math.min(this.rows - 1, Math.ceil((center.y + radius) / GRID));
    for (let row = fromRow; row <= toRow; row++) {
      for (let col = fromCol; col <= toCol; col++) {
        visit(col, row, col * GRID - center.x, row * GRID - center.y);
      }
    }
  }
}

/**
 * @param {Field} field @param {Point} center @param {number} radius @param {number} strength
 * @param {number} dashed @param {number} [time]
 */
function drawRing(field, center, radius, strength, dashed, time = 0) {
  const steps = Math.max(24, Math.ceil((Math.PI * 2 * radius) / (GRID * 0.5)));
  for (let step = 0; step < steps; step++) {
    const angle = (step / steps) * Math.PI * 2;
    const col = Math.round((center.x + Math.cos(angle) * radius) / GRID);
    const row = Math.round((center.y + Math.sin(angle) * radius) / GRID);
    const sides = 0.3 + 0.7 * Math.abs(Math.cos(angle)) ** 1.2;
    const dash = dashed
      ? lerp(1, smoothstep(0.42, 0.6, noise(angle * 5 + radius, time * 0.00025, 3)), dashed)
      : 1;
    field.put(col, row, strength * sides * dash * (0.65 + 0.35 * hash(col, row, 1)));
  }
}

/**
 * @param {Field} field @param {Point} center @param {number} radius @param {number} strength
 * @param {number} time
 */
function drawCloud(field, center, radius, strength, time) {
  const frame = Math.floor(time / 55);
  field.box(center, radius * 1.3, (col, row, dx, dy) => {
    const distance = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    const edge =
      radius * (0.75 + 0.4 * noise(Math.cos(angle) * 2 + 9, Math.sin(angle) * 2, time * 0.003));
    if (distance > edge) return;
    const falloff = 1 - (distance / edge) ** 4;
    field.put(col, row, strength * falloff * (0.35 + 0.65 * hash(col, row, frame)));
  });
}

/** @param {Field} field @param {Point} center @param {number} radius @param {number} strength */
function drawBurst(field, center, radius, strength) {
  const thickness = radius * 0.55;
  field.box(center, radius + thickness * 0.3, (col, row, dx, dy) => {
    const offset = Math.hypot(dx, dy) - radius;
    if (offset > thickness * 0.3 || offset < -thickness) return;
    const angle = Math.atan2(dy, dx);
    const rays = smoothstep(0.5, 0.72, noise(Math.cos(angle) * 4 + 3, Math.sin(angle) * 4, 1.7));
    const shell = offset > 0 ? 1 - offset / (thickness * 0.3) : 1 + offset / thickness;
    field.put(col, row, strength * rays * shell * (0.5 + 0.5 * hash(col, row, 2)));
  });
}

/**
 * @param {Field} field @param {Layout['globe']} globe @param {number} strength
 * @param {number} time
 */
function drawGlobe(field, globe, strength, time) {
  const spin = 0.6 + time * 0.00011;
  const cosSpin = Math.cos(spin);
  const sinSpin = Math.sin(spin);
  const tilt = 0.38;
  field.box(globe, globe.r, (col, row, dx, dy) => {
    const nx = dx / globe.r;
    const ny = dy / globe.r;
    const q = nx * nx + ny * ny;
    if (q > 1) return;
    const nz = Math.sqrt(1 - q);
    const px = nx * cosSpin + nz * sinSpin;
    const pz = -nx * sinSpin + nz * cosSpin;
    const py = ny * Math.cos(tilt) - pz * Math.sin(tilt);
    const pw = ny * Math.sin(tilt) + pz * Math.cos(tilt);
    const land =
      noise(px * 3 + 5, py * 3, pw * 3) * 0.65 + noise(px * 7.5 + 1, py * 7.5, pw * 7.5) * 0.35;
    const mask = smoothstep(0.52, 0.58, land) * 0.85;
    const light = 0.3 + 0.7 * nz;
    const rim = smoothstep(0.82, 1, Math.sqrt(q)) * 0.22 * (0.5 + 0.5 * hash(col, row, 4));
    const twinkle = 0.82 + 0.18 * Math.sin(time * 0.004 + hash(col, row, 6) * 6.3);
    field.put(col, row, strength * (mask * light * twinkle + rim));
  });
}

/** @param {Field} field @param {Layout} layout @param {number} strength @param {number} time */
function drawSparkles(field, layout, strength, time) {
  for (const sparkle of layout.sparkles) {
    const pulse = Math.max(0, Math.sin(time * 0.0012 + sparkle.seed * 40)) ** 6;
    field.put(sparkle.col, sparkle.row, strength * pulse);
  }
}

/** @param {Field} field @param {Layout} layout @param {number} time @param {Free[]} free */
function flyIn(field, layout, time, free) {
  const { ring } = layout;
  for (const flyer of layout.flyers) {
    const target = {
      x: ring.x + Math.cos(flyer.angle) * ring.r,
      y: ring.y + Math.sin(flyer.angle) * ring.r,
    };
    const travel = progress(time, flyer.delay, flyer.delay + FLY_MS);
    if (travel <= 0) continue;
    if (travel >= 1) {
      const col = Math.round(target.x / GRID);
      const row = Math.round(target.y / GRID);
      const sides = 0.3 + 0.7 * Math.abs(Math.cos(flyer.angle)) ** 1.2;
      field.put(col, row, sides * (0.65 + 0.35 * hash(col, row, 1)));
      continue;
    }
    const eased = easeOut(travel);
    const behind = easeOut(Math.max(0, travel - 0.12));
    free.push({
      x: lerp(flyer.from.x, target.x, eased),
      y: lerp(flyer.from.y, target.y, eased),
      trail: { x: lerp(flyer.from.x, target.x, behind), y: lerp(flyer.from.y, target.y, behind) },
      size: DOT * (0.45 + 0.55 * eased),
      alpha: 0.35 + 0.65 * eased,
    });
  }
}

/** @param {Field} field @param {Layout} layout @param {number} time @param {Free[]} free */
function paintField(field, layout, time, free) {
  const { globe, ring, orbits } = layout;

  if (time < 1060) flyIn(field, layout, time, free);

  const collapse = easeIn(progress(time, 1050, 1280));
  if (time >= 1050 && time < 1300) {
    const center = { x: lerp(ring.x, globe.x, collapse), y: lerp(ring.y, globe.y, collapse) };
    drawRing(field, center, lerp(ring.r, 30, collapse), 1, 0);
  }

  if (time > 1260 && time < 1800) {
    const grow = easeOut(progress(time, 1260, 1480));
    drawCloud(field, globe, lerp(30, globe.r * 1.35, grow), 1 - progress(time, 1520, 1800), time);
  }

  if (time > 1440 && time < 2170) {
    const blast = easeOut(progress(time, 1440, 2170));
    const fade = 1 - easeIn(progress(time, 1440, 2170));
    drawBurst(field, globe, lerp(globe.r * 1.1, layout.reach, blast), fade);
  }

  const settle = easeOut(progress(time, 1550, 2270));
  if (settle <= 0) return;
  drawGlobe(field, globe, settle, time);
  for (const radius of orbits) drawRing(field, globe, radius, settle * 0.62, 1, time);
  const moonAngle = -0.35 + Math.sin(time * 0.00025) * 0.3;
  const moon = {
    x: globe.x + Math.cos(moonAngle) * (orbits[0] ?? 0),
    y: globe.y + Math.sin(moonAngle) * (orbits[0] ?? 0),
  };
  drawRing(field, moon, 15, settle * 0.75, 0);
  drawSparkles(field, layout, settle, time);
}

/** @param {HTMLCanvasElement} canvas */
function start(canvas) {
  const context = canvas.getContext('2d');
  if (!context) return;
  const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
  const splitQuery = matchMedia(SPLIT_QUERY);
  const color = getComputedStyle(canvas).getPropertyValue('--hero-dot').trim() || '#fff';
  const begin = performance.now();
  /** @type {Free[]} */
  const free = [];
  let still = motionQuery.matches;
  let layout = buildLayout(1, 1, false);
  let field = new Field(1, 1);
  let frame = 0;
  let isVisible = true;

  const resize = () => {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const { width, height } = canvas.getBoundingClientRect();
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    layout = buildLayout(width, height, splitQuery.matches);
    field = new Field(layout.cols, layout.rows);
  };

  /** @param {number} now */
  const draw = (now) => {
    const time = still ? SETTLED_MS : now - begin;
    field.values.fill(0);
    free.length = 0;
    paintField(field, layout, time, free);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = color;
    const paths = Array.from({ length: LEVELS + 1 }, () => new Path2D());
    for (const [index, raw] of field.values.entries()) {
      const level = Math.round(Math.min(raw, 1) * LEVELS);
      if (level < 0.06 * LEVELS) continue;
      const x = (index % field.cols) * GRID;
      const y = Math.floor(index / field.cols) * GRID;
      const radius = DOT * (level / LEVELS) ** 0.75;
      paths[level]?.moveTo(x + radius, y);
      paths[level]?.arc(x, y, radius, 0, Math.PI * 2);
    }
    for (const [level, path] of paths.entries()) {
      context.globalAlpha = Math.min(0.3 + level / LEVELS, 1);
      context.fill(path);
    }
    context.strokeStyle = color;
    context.lineCap = 'round';
    for (const dot of free) {
      const trail = new Path2D();
      trail.moveTo(dot.trail.x, dot.trail.y);
      trail.lineTo(dot.x, dot.y);
      const head = new Path2D();
      head.arc(dot.x, dot.y, dot.size, 0, Math.PI * 2);
      context.globalAlpha = dot.alpha * 0.35;
      context.lineWidth = dot.size;
      context.stroke(trail);
      context.globalAlpha = dot.alpha;
      // eslint-disable-next-line unicorn/no-array-fill-with-reference-type -- canvas fill, not Array#fill.
      context.fill(head);
    }
    context.globalAlpha = 1;
  };

  /** @param {number} now */
  const loop = (now) => {
    draw(now);
    if (isVisible && !still) frame = requestAnimationFrame(loop);
  };

  const restart = () => {
    cancelAnimationFrame(frame);
    if (isVisible) frame = requestAnimationFrame(loop);
  };

  new ResizeObserver(() => {
    resize();
    if (still) draw(performance.now());
  }).observe(canvas);
  new IntersectionObserver(([entry]) => {
    isVisible = entry?.isIntersecting ?? true;
    restart();
  }).observe(canvas);
  motionQuery.addEventListener('change', () => {
    still = motionQuery.matches;
    restart();
  });

  resize();
  frame = requestAnimationFrame(loop);
}

const canvas = document.querySelector('.hero__field');
if (canvas instanceof HTMLCanvasElement) start(canvas);
