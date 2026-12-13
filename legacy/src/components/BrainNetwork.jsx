import { useEffect, useRef } from "react";

/*
 * Animated "brain network": dots inside a brain shape, joined by thin lines.
 * Purple signals travel from dot to dot, lighting up the lines they pass.
 * People who turn on "reduce motion" see a still picture.
 */

// Side view of a human brain, front (forehead) facing right, drawn in a 100 x 100 box.
// Traced from a 3D brain model: bumpy top (the gyri), frontal lobe at the front, a large temporal
// lobe hanging below it, the cerebellum tucked under the back, and the brainstem going down.
const BRAIN_SHAPE = "M45.5 93.1 C45.3 90.7 44.9 83 44.4 78.8 C44 74.7 44 70.8 42.9 68.3 C41.9 65.7 40.3 64.5 38.1 63.5 C35.9 62.5 32.4 63 29.8 62.2 C27.1 61.4 24.2 60.2 22.3 59 C20.4 57.7 19.1 55.9 18.4 54.5 C17.7 53.2 17.7 51.8 18.1 50.9 C18.5 49.9 21.5 49.7 20.8 48.8 C20.1 47.9 15.8 46.5 13.9 45.6 C12 44.7 10.4 44.2 9.3 43.4 C8.2 42.6 8.3 41.8 7.5 40.8 C6.8 39.9 5.2 38.8 4.8 37.7 C4.4 36.7 5 35.8 4.9 34.6 C4.8 33.3 4.1 31.6 4.3 30.2 C4.6 28.7 5.9 27.6 6.5 26.1 C7.2 24.7 7.3 22.8 8.3 21.4 C9.4 20 11.5 18.9 12.8 17.6 C14.1 16.3 14.8 14.6 16.4 13.4 C18 12.3 20.5 11.7 22.3 10.8 C24.1 9.9 25.3 8.7 27.2 8.2 C29.2 7.6 31.9 8 34 7.7 C36.1 7.3 37.7 6.1 39.8 6 C41.9 5.9 44.4 6.9 46.6 6.9 C48.8 6.9 50.8 5.9 53 6.2 C55.1 6.4 57 7.8 59.2 8.2 C61.4 8.6 64.1 8.2 66.2 8.8 C68.3 9.4 69.9 11 71.9 11.9 C73.9 12.7 76.5 12.9 78.2 13.8 C80 14.8 80.9 16.4 82.5 17.6 C84 18.8 86.2 19.5 87.4 20.7 C88.6 22 88.8 23.7 89.8 25.1 C90.8 26.4 92.6 27.6 93.3 29 C94 30.4 93.6 32 94 33.5 C94.5 34.9 95.8 36.3 96 37.7 C96.1 39.1 95.1 40.4 95.1 41.9 C95.1 43.4 96.1 45.4 95.9 47 C95.7 48.6 94.2 49.8 94 51.4 C93.8 53 94.8 55 94.6 56.5 C94.3 58 92.9 58.9 92.6 60.5 C92.3 62.1 93.2 64.6 92.9 66.3 C92.6 67.9 91.6 68.7 90.9 70.4 C90.2 72.2 89.7 75 88.6 76.7 C87.6 78.5 85.8 79.7 84.5 81 C83.2 82.3 82.4 83.9 81 84.8 C79.6 85.7 77.5 85.7 76.1 86.2 C74.6 86.7 73.8 87.7 72.4 87.8 C71 87.8 69.1 86.9 67.7 86.7 C66.2 86.5 65.2 87 63.8 86.5 C62.4 86 60.9 85 59.2 83.6 C57.6 82.1 54.9 79.8 53.9 77.8 C53 75.7 53.7 70.9 53.4 71.3 C53.1 71.6 52.2 76.3 51.9 79.9 C51.5 83.6 51.4 90.9 51.4 93.1";
const BRAIN = new Path2D(BRAIN_SHAPE + " Z");

// The folds and inner arcs of the brain, drawn as fainter lines inside the outline
const FOLDS = [
  "M67.2 47.5 C66.5 45.5 65.4 38.8 62.9 35.6 C60.4 32.5 56.1 29.8 52.1 28.6 C48.1 27.4 43.1 27.8 39.1 28.6 C35.2 29.4 31 31.4 28.3 33.5 C25.6 35.5 23.5 39.1 22.9 41 C22.4 43 24.7 44.6 25.1 45.4", // cingulate arc
  "M61.8 47.5 C61 46 59.3 40.6 57 38.3 C54.6 36.1 51.1 34.6 47.8 34 C44.5 33.5 39.9 33.9 37 35.1 C34.1 36.3 31.6 40 30.5 41", // corpus callosum
  "M88.8 54 C87.9 54.3 85.5 56.2 83 55.7 C80.5 55.3 77.1 52.2 73.7 51.3 C70.4 50.4 66.1 50.7 62.9 50.2 C59.7 49.8 55.7 48.9 54.3 48.6", // lateral fissure
  "M46.7 7.9 C47.3 9.4 50.3 14.1 50.5 17.3 C50.7 20.5 48.2 25.4 47.8 27", // central sulcus
  "M78 15.7 C77.4 17 73.9 21 74.2 23.8 C74.6 26.5 78.7 29 80.2 32.4 C81.6 35.8 82.4 42.3 82.9 44.3", // frontal fold
  "M89.9 64.8 C88.1 65.1 82.9 66.3 79.1 66.4 C75.3 66.5 70.8 66.1 67.2 65.3 C63.6 64.5 59.1 62.2 57.5 61.6", // upper temporal fold
  "M85.6 76.7 C83.8 77.1 78.6 79.3 74.8 79.4 C71 79.5 64.9 77.6 62.9 77.2", // lower temporal fold
  "M28.3 10.3 C29 11.9 32.5 16.8 32.1 20 C31.8 23.1 27.2 27.6 26.2 29.2", // parietal fold
  "M9.4 25.9 C10.4 26.8 14.6 29.2 15.4 31.3 C16.2 33.5 14.5 37.6 14.3 38.9", // occipital fold
  "M20.8 48.8 C22.4 49.6 26.8 51.7 30.5 53.5 C34.2 55.2 40.9 58.4 42.9 59.4", // top of the cerebellum
  "M19.2 54 C20.9 54.7 25.8 57.1 29.4 58.3 C33 59.6 38.9 61 40.8 61.6", // cerebellum fold
];
const FOLD_PATHS = FOLDS.map((shape) => new Path2D(shape));

const LINK_DISTANCE = 12; // dots closer than this get a line
const DOT_COUNT = 90; // dots inside the brain
const LINE_GAP = 3.6; // space between the dots on the outline and the folds

// Same "random" numbers every time, so the shape never jumps
function seeded(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

// The brain is always the same, so the dots are worked out once and reused on every page
let cachedDots = null;

function makeDots(ctx) {
  if (cachedDots) return cachedDots;
  const random = seeded(7);
  const dots = [];
  while (dots.length < DOT_COUNT) {
    const x = 4 + random() * 92;
    const y = 5 + random() * 89;
    if (ctx.isPointInPath(BRAIN, x, y)) dots.push({ x, y, phase: random() * Math.PI * 2 });
  }
  // Dots evenly spaced along the outline and each fold
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  [BRAIN_SHAPE, ...FOLDS].forEach((shape) => {
    path.setAttribute("d", shape);
    const length = path.getTotalLength();
    const count = Math.round(length / LINE_GAP) + 1;
    for (let i = 0; i < count; i++) {
      const point = path.getPointAtLength((length * i) / (count - 1));
      dots.push({ x: point.x, y: point.y, phase: random() * Math.PI * 2 });
    }
  });
  // Each dot remembers its close neighbours (the lines it can send a signal along)
  dots.forEach((a, i) => {
    a.links = dots
      .map((b, j) => ({ j, d: Math.hypot(a.x - b.x, a.y - b.y) }))
      .filter(({ j, d }) => j !== i && d < LINK_DISTANCE)
      .map(({ j }) => j);
  });
  cachedDots = dots;
  return dots;
}

// color: "r, g, b" — indigo by default; use a light colour on dark backgrounds
export default function BrainNetwork({ className = "", color = "88, 64, 230" }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const dots = makeDots(ctx);
    // Every line once (i < j), worked out a single time
    const lines = dots.flatMap((d, i) => d.links.filter((j) => j > i).map((j) => [i, j]));
    const glow = new Array(dots.length).fill(0); // how bright each dot is (0–1)
    let signals = []; // { from, to, progress }
    let frame = null;
    let lastSpark = 0;
    let onScreen = false;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // clientWidth ignores CSS transforms (e.g. a scale animation on a parent)
    const resize = () => {
      const ratio = Math.min(devicePixelRatio, 2);
      canvas.width = canvas.clientWidth * ratio;
      canvas.height = canvas.clientHeight * ratio;
      if (!frame) draw(performance.now()); // redraw once when the size changes (the animation redraws itself)
    };

    const draw = (time) => {
      const size = Math.min(canvas.width, canvas.height);
      const scale = size / 100;
      const offsetX = (canvas.width - size) / 2;
      const offsetY = (canvas.height - size) / 2;
      // Dots float gently
      const pos = dots.map((d) => [
        offsetX + (d.x + Math.sin(time / 1400 + d.phase) * 0.6) * scale,
        offsetY + (d.y + Math.cos(time / 1700 + d.phase) * 0.6) * scale,
      ]);

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Brain outline and folds, drawn as smooth curves (so the bumps of the gyri show)
      ctx.save();
      ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY); // the shapes are in the 100 x 100 box
      ctx.lineJoin = ctx.lineCap = "round";
      ctx.strokeStyle = `rgba(${color}, 0.22)`;
      ctx.lineWidth = 0.18;
      FOLD_PATHS.forEach((fold) => ctx.stroke(fold));
      // The outline glows softly, like a neon line
      ctx.strokeStyle = `rgba(${color}, 0.55)`;
      ctx.lineWidth = 0.3;
      ctx.shadowColor = `rgba(${color}, 0.9)`;
      ctx.shadowBlur = scale * 1.6;
      ctx.stroke(BRAIN);
      ctx.restore();

      // All faint lines in ONE stroke (much faster than one stroke per line)
      ctx.strokeStyle = `rgba(${color}, 0.07)`;
      ctx.lineWidth = scale * 0.12;
      ctx.beginPath();
      for (const [i, j] of lines) {
        ctx.moveTo(...pos[i]);
        ctx.lineTo(...pos[j]);
      }
      ctx.stroke();

      // Only the few lit lines are drawn one by one
      for (const [i, j] of lines) {
        const light = Math.max(glow[i], glow[j]);
        if (light < 0.05) continue;
        ctx.strokeStyle = `rgba(${color}, ${light * 0.6})`;
        ctx.beginPath();
        ctx.moveTo(...pos[i]);
        ctx.lineTo(...pos[j]);
        ctx.stroke();
      }

      // All plain dots in ONE fill
      ctx.fillStyle = `rgba(${color}, 0.25)`;
      ctx.beginPath();
      dots.forEach((_, i) => {
        if (glow[i] >= 0.05) return;
        ctx.moveTo(pos[i][0] + scale * 0.45, pos[i][1]);
        ctx.arc(pos[i][0], pos[i][1], scale * 0.45, 0, Math.PI * 2);
      });
      ctx.fill();

      // Lit dots + travelling signals
      dots.forEach((_, i) => {
        if (glow[i] < 0.05) return;
        ctx.fillStyle = `rgba(${color}, ${0.25 + glow[i] * 0.75})`;
        ctx.beginPath();
        ctx.arc(pos[i][0], pos[i][1], scale * (0.45 + glow[i] * 0.55), 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.fillStyle = `rgba(${color}, 1)`;
      for (const s of signals) {
        const [ax, ay] = pos[s.from];
        const [bx, by] = pos[s.to];
        ctx.beginPath();
        ctx.arc(ax + (bx - ax) * s.progress, ay + (by - ay) * s.progress, scale * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const tick = (time) => {
      // Start a new signal about every 0.7 seconds
      if (time - lastSpark > 700) {
        lastSpark = time;
        const from = Math.floor(Math.random() * dots.length);
        const to = dots[from].links[Math.floor(Math.random() * dots[from].links.length)];
        if (to !== undefined) signals.push({ from, to, progress: 0, hops: 6 });
        glow[from] = 1;
      }

      // Move signals; when one arrives, light the dot and pass it on
      signals = signals.flatMap((s) => {
        s.progress += 0.03;
        if (s.progress < 1) return [s];
        glow[s.to] = 1;
        const next = dots[s.to].links.filter((j) => j !== s.from);
        if (s.hops === 0 || next.length === 0) return [];
        return [{ from: s.to, to: next[Math.floor(Math.random() * next.length)], progress: 0, hops: s.hops - 1 }];
      });

      // Lit dots fade slowly
      glow.forEach((g, i) => (glow[i] = Math.max(0, g - 0.012)));

      draw(time);
      frame = requestAnimationFrame(tick);
    };

    // Only animate while the brain is on screen and the tab is open — saves the processor
    const start = () => {
      if (!still && !frame && onScreen && !document.hidden) frame = requestAnimationFrame(tick);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = null;
    };
    const watch = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      onScreen ? start() : stop();
    });
    const onTab = () => (document.hidden ? stop() : start());

    const sizeWatch = new ResizeObserver(resize); // also runs once at the start
    sizeWatch.observe(canvas);
    watch.observe(canvas);
    document.addEventListener("visibilitychange", onTab);

    return () => {
      stop();
      sizeWatch.disconnect();
      watch.disconnect();
      document.removeEventListener("visibilitychange", onTab);
    };
  }, [color]);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
}
