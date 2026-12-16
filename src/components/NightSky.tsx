import { useEffect, useRef } from 'react';
import { compactGraphics } from '../utils/graphics';

// 在天空球前生成远处的星带与近处的星尘，用透视投影产生纵深和视差。
export function NightSky({ reduced }: { reduced: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let width = 0, height = 0, frame = 0, last = 0;
    let cameraX = 0, cameraY = 0, targetX = 0, targetY = 0;
    let visible = false;
    let dust: { x: number; y: number; z: number; phase: number; size: number }[] = [];
    const rand = Math.random;
    function refresh() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const dpr = Math.min(window.devicePixelRatio, compactGraphics ? 1.2 : 1.6);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      dust = Array.from({ length: Math.min(compactGraphics ? 680 : 2100, Math.round(width * height / 460)) }, (_, i) => {
        const x = rand() * 1.25 - .625;
        const y = i % 3 ? rand() * 1.3 - .65 : (rand() + rand() - 1) * .24 - x * .45;
        const z = .6 + rand() * 2;
        return { x: x * z * width, y: y * z * height, z, phase: rand() * Math.PI * 2, size: .5 + .8 * rand() };
      });
      if (reduced && visible) draw(0);
    }

    function draw(now: number) {
      if (!visible || !ctx) return;
      if (!reduced) frame = requestAnimationFrame(draw);
      if (now && now - last < 32) return;
      last = now;
      cameraX += (targetX - cameraX) * .065;
      cameraY += (targetY - cameraY) * .065;
      const t = now / 1000;
      const xShift = cameraX + 9 * Math.sin(t * .22);
      const yShift = cameraY + 6 * Math.cos(t * .31);
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#e6f0ff';
      for (const p of dust) {
        const scale = 1 / (p.z + .035 * Math.sin(t * .3));
        const x = width / 2 + (p.x - xShift) * scale;
        const y = height / 2 + (p.y - yShift) * scale;
        const r = Math.min(2, p.size * scale);
        ctx.globalAlpha = .46 + .35 * Math.cos(p.phase + t * .95 * scale);
        ctx.fillRect(x, y, r, r);
      }
      const drift = (t % 13) / 1.5;
      if (!reduced && drift < 1) {
        const x = width * (.92 - .65 * drift);
        const y = height * (.08 + .6 * drift);
        const trail = ctx.createLinearGradient(x, y, x + 138, y - 68);
        trail.addColorStop(0, '#fff');
        trail.addColorStop(1, '#b2cfff00');
        ctx.globalAlpha = .75 * Math.sin(drift * Math.PI);
        ctx.strokeStyle = trail;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 138, y - 68);
        ctx.stroke();
      }
    }

    function move(event: PointerEvent) {
      const rect = canvas.getBoundingClientRect();
      targetX = ((event.clientX - rect.left) / width - .5) * 48;
      targetY = ((event.clientY - rect.top) / height - .5) * 30;
    }
    const section = canvas.parentElement!;
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      cancelAnimationFrame(frame);
      if (visible) draw(reduced ? 0 : performance.now());
    });
    const resize = new ResizeObserver(refresh);
    resize.observe(canvas);
    observer.observe(canvas);
    if (!reduced) section.addEventListener('pointermove', move);
    return () => {
      visible = false;
      resize.disconnect();
      observer.disconnect();
      cancelAnimationFrame(frame);
      section.removeEventListener('pointermove', move);
    };
  }, [reduced]);
  return <canvas className="night-canvas" ref={ref} aria-hidden="true" />;
}
