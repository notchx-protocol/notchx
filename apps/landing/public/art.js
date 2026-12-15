// @ts-check
/**
 * Moves the art cards' glass shapes, as on morpho.org: a small sphere rolls inside a large one, a
 * diamond floats on a square, two spheres drift apart and back. Under the pointer the shapes ease
 * toward it and a light follows it (--nx and --ny, from -0.5 to 0.5). Reduced motion keeps them
 * still. Positions go in through CSSOM writes, which the CSP allows, unlike style attributes.
 */

/** How far a shape closes on its target each frame. */
const EASE = 0.08;

/**
 * @typedef {{ x: number, y: number, scale: number, turn: number }} Pose
 * @typedef {(time: number, pointer: { x: number, y: number } | null, size: number) => Pose[]}
 *   Motion
 */

/** @param {number} x @param {number} y @param {number} limit */
function clamp(x, y, limit) {
  const length = Math.hypot(x, y);
  return length <= limit ? { x, y } : { x: (x / length) * limit, y: (y / length) * limit };
}

/** @type {Record<string, Motion>} */
const MOTIONS = {
  // The small sphere rolls along the inside of the large one, once every ten seconds.
  orbit(time, pointer, size) {
    const reach = size * ((0.56 - 0.15) / 2);
    const angle = (time / 10) * Math.PI * 2 - Math.PI / 2;
    const target = pointer
      ? clamp(pointer.x, pointer.y, reach)
      : { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach };
    return [
      { x: 0, y: 0, scale: 1, turn: 0 },
      { ...target, scale: 1, turn: 0 },
    ];
  },
  // The square grows under the pointer and the diamond follows it inside.
  squares(time, pointer, size) {
    const drift = Math.sin(time * 0.8) * size * 0.02;
    const diamond = pointer
      ? clamp(pointer.x, pointer.y, size * 0.18)
      : { x: drift, y: Math.cos(time * 0.6) * size * 0.02 };
    return [
      { x: 0, y: 0, scale: pointer ? 2.2 : 1, turn: 0 },
      { ...diamond, scale: 1, turn: 45 + Math.sin(time * 0.5) * 10 },
    ];
  },
  // Two spheres breathe apart and back, and lean toward the pointer.
  pair(time, pointer, size) {
    const gap = size * (0.1 + Math.sin(time * 0.9) * 0.025);
    const lean = pointer ? clamp(pointer.x * 0.35, pointer.y * 0.2, size * 0.08) : { x: 0, y: 0 };
    return [
      { x: lean.x, y: -gap + lean.y, scale: 1, turn: 0 },
      { x: -lean.x, y: gap - lean.y, scale: 1, turn: 0 },
    ];
  },
};

/** @param {HTMLElement} art @param {Motion} motion */
function start(art, motion) {
  const shapes = /** @type {HTMLElement[]} */ ([...art.querySelectorAll('[data-shape]')]);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** @type {{ x: number, y: number } | null} */
  let pointer = null;
  let size = art.clientWidth;
  /** @type {Pose[]} */
  let poses = motion(0, null, size);
  let frame = 0;

  /** @param {Pose[]} next */
  const paint = (next) => {
    for (const [index, shape] of shapes.entries()) {
      const pose = next[index];
      if (!pose) continue;
      shape.style.translate = `${pose.x.toFixed(1)}px ${pose.y.toFixed(1)}px`;
      shape.style.scale = pose.scale.toFixed(3);
      shape.style.rotate = `${pose.turn.toFixed(1)}deg`;
    }
  };

  /** @param {number} now */
  const loop = (now) => {
    const targets = motion(now / 1000, pointer, size);
    poses = poses.map((pose, index) => {
      const target = targets[index] ?? pose;
      return {
        x: pose.x + (target.x - pose.x) * EASE,
        y: pose.y + (target.y - pose.y) * EASE,
        scale: pose.scale + (target.scale - pose.scale) * EASE,
        turn: pose.turn + (target.turn - pose.turn) * EASE,
      };
    });
    paint(poses);
    frame = requestAnimationFrame(loop);
  };

  paint(poses);
  if (still) return;
  new ResizeObserver(() => {
    size = art.clientWidth;
  }).observe(art);
  new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(frame);
    if (entry?.isIntersecting) frame = requestAnimationFrame(loop);
  }).observe(art);
  if (!matchMedia('(pointer: fine)').matches) return;
  art.addEventListener('pointermove', (event) => {
    const box = art.getBoundingClientRect();
    const nx = (event.clientX - box.left) / box.width - 0.5;
    const ny = (event.clientY - box.top) / box.height - 0.5;
    pointer = { x: nx * box.width, y: ny * box.height };
    art.style.setProperty('--nx', String(nx));
    art.style.setProperty('--ny', String(ny));
  });
  art.addEventListener('pointerleave', () => {
    pointer = null;
  });
}

for (const art of document.querySelectorAll('[data-art]')) {
  if (!(art instanceof HTMLElement)) continue;
  const motion = MOTIONS[art.dataset.art ?? ''];
  if (motion) start(art, motion);
}
