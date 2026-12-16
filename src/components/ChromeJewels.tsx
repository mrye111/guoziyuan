import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { usePrefersReducedMotion } from '../hooks/useReveal';
import { compactGraphics } from '../utils/graphics';

type Kind = 'heart' | 'star';
const size = compactGraphics ? 192 : 320;
const slices = compactGraphics ? 48 : 72;
const segments = compactGraphics ? 72 : 112;

// 每一圈都是金属曲面的横截面。沿两个切向取差分，让镜面反射跟随实际轮廓。
const vertexShader = `#version 300 es
  uniform bool heart;
  uniform vec2 angles;
  out vec3 surfaceNormal;

  vec3 shape(float u, float v) {
    float x = sin(u), radius = cos(u);
    float y = radius * sin(v), z = radius * cos(v);
    vec2 xy = vec2(x, y);
    if (!heart) {
      vec2 squared = xy * xy;
      vec2 star = xy * (.355 + .645 * squared * squared * squared);
      return vec3(star.x, 1.035 * star.y, .34 * z);
    }
    float upper = .675 - .34 * exp(-6. * x*x) - .165 * exp(-65. * x*x);
    float lower = 1.295 - .58 * (sqrt(x*x + .01) - .1);
    float center = .355 + .5 * radius * (upper - lower);
    float height = center + .5 * (upper + lower) * y - (center - .07) * z*z;
    return vec3(x, height + .04, z * (.57 - .012 * exp(-12. * x*x)));
  }

  vec3 rotatePoint(vec3 p) {
    vec2 s = sin(angles), c = cos(angles);
    p.xz = mat2(c.x, -s.x, s.x, c.x) * p.xz;
    p.yz = mat2(c.y, s.y, -s.y, c.y) * p.yz;
    return p;
  }

  void main() {
    float u = (float(gl_VertexID / ${segments}) / ${slices}. - .5) * 3.14159265;
    float v = float(gl_VertexID % ${segments}) * (6.28318531 / ${segments}.);
    vec3 point = rotatePoint(shape(u, v));
    // 在两极稍向内采样，避免切向量退化成零向量。
    float t = clamp(u, -1.569, 1.569);
    vec3 tangent = shape(t + .001, v) - shape(t - .001, v);
    vec3 bitangent = shape(t, v + .001) - shape(t, v - .001);
    surfaceNormal = rotatePoint(normalize(cross(tangent, bitangent)));
    gl_Position = vec4(point.xy * (heart ? .902 : .888), -point.z, 1.);
  }`;

// 反射向量在虚拟摄影棚中采样明暗带、柔光箱和边缘灯。
const fragmentShader = `#version 300 es
  precision highp float;
  uniform bool heart;
  in vec3 surfaceNormal;
  out vec4 color;

  void main() {
    vec3 n = normalize(surfaceNormal);
    vec3 r = reflect(vec3(0., 0., -1.), n);
    float x = r.x, y = r.y, z = r.z;
    float h = y + .26*x + .16*z - .37*x*z;
    float light = .05 + .84*smoothstep(-.055, .24, h) - .37*smoothstep(.29, .98, h);
    light += .86*smoothstep(.18, .54, -h) - .7*smoothstep(.61, 1.02, -h);
    light *= 1. - .9*smoothstep(.68, .99, abs(x+.24*y))*(1.-smoothstep(.15, .86, abs(y)));
    float ribbon = abs(y + .65*x - .3*z + .11);
    float arc = abs(y - .44*x + .36*z + .25);
    float box = abs(x - .58*y - .34*z);
    float spec = (1.-smoothstep(.102,.145,ribbon))*smoothstep(-.33,.06,z)*(1.-smoothstep(.63,.78,abs(x)))
      + (1.-smoothstep(.038,.075,arc))*smoothstep(.02,.32,x)
      + (1.-smoothstep(.125,.159,box))*smoothstep(.14,.24,y)
      + (1.-smoothstep(.019,.045,abs(box-.24)))*smoothstep(.1,.35,y)
      + (1.-smoothstep(.045,.073,abs(y+.78*x-.38*z-.01)))*smoothstep(.27,.58,-z)
      + (1.-smoothstep(.11,.155,abs(x+.55*y-.25*z+.71)))*smoothstep(.33,.68,-z)
      + (1.-smoothstep(.018,.04,abs(y+.68+.44*x)))*smoothstep(-.28,.08,-z);
    float glint = clamp(spec + .94*pow(1.-clamp(n.z,0.,1.), 4.), 0., 1.);
    float blush = smoothstep(.35,.99,x)*smoothstep(.15,.6,-y);
    vec3 silver = light * vec3(.96,.975,.98) + vec3(.04+.24*blush,.022,.06);
    vec3 rose = vec3(.38,.01,.125) + light*vec3(.76,.36,.45) + light*light*light*vec3(0.,.27,.14);
    color = vec4(mix(heart ? rose : silver, vec3(1.), glint), 1.);
  }`;

function createMesh(gl: WebGL2RenderingContext) {
  const program = gl.createProgram();
  if (!program) return;
  const attach = (type: number, source: string) => {
    const shader = gl.createShader(type);
    if (!shader) return;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  };
  attach(gl.VERTEX_SHADER, vertexShader);
  attach(gl.FRAGMENT_SHADER, fragmentShader);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return;
  }
  const indices = new Uint16Array(slices * segments * 6);
  for (let i = 0; i < slices * segments; i++) {
    const next = (i + 1) % segments ? i + 1 : i + 1 - segments;
    indices.set([i, i + segments, next + segments, i, next + segments, next], i * 6);
  }
  const buffer = gl.createBuffer();
  if (!buffer) {
    gl.deleteProgram(program);
    return;
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  const heart = gl.getUniformLocation(program, 'heart');
  const angles = gl.getUniformLocation(program, 'angles');
  return {
    draw(kind: Kind, x: number, y: number) {
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1i(heart, Number(kind === 'heart'));
      gl.uniform2f(angles, (kind === 'heart' ? -.28 : .3) + .28*x, (kind === 'heart' ? .12 : -.2) + .21*y);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
    },
    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
  };
}

// 所有挂件共享一块离屏画布。指针停止后保留最后一帧，不再持续重绘。
interface Target {
  context: CanvasRenderingContext2D;
  ready?: () => void;
}
const visible: Record<Kind, Set<Target>> = { heart: new Set(), star: new Set() };
let users = 0;
let studio: ReturnType<typeof createStudio> | undefined;

function createStudio() {
  const surface = document.createElement('canvas');
  surface.width = surface.height = size;
  const gl = surface.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' });
  if (!gl) return null;
  let mesh = createMesh(gl);
  if (!mesh) return null;
  let frame = 0;
  let x = 0, y = 0, targetX = 0, targetY = 0;

  function requestDraw() {
    if (frame || document.hidden || !mesh) return;
    if (visible.heart.size || visible.star.size) frame = requestAnimationFrame(draw);
  }
  function draw() {
    frame = 0;
    if (!mesh || document.hidden) return;
    x += (targetX - x) * .15;
    y += (targetY - y) * .15;
    for (const kind of ['heart', 'star'] as const) {
      if (!visible[kind].size) continue;
      mesh.draw(kind, x, y);
      for (const target of visible[kind]) {
        target.context.clearRect(0, 0, size, size);
        target.context.drawImage(surface, 0, 0);
        target.ready?.();
        target.ready = undefined;
      }
    }
    if (Math.abs(targetX - x) + Math.abs(targetY - y) > .002) requestDraw();
  }
  function move(event: PointerEvent) {
    if (event.pointerType === 'touch' && !(event.target instanceof Element && event.target.closest('.photocard'))) return;
    targetX = 2 * event.clientX / window.innerWidth - 1;
    targetY = 2 * event.clientY / window.innerHeight - 1;
    requestDraw();
  }
  function lost(event: Event) {
    event.preventDefault();
    mesh = undefined;
  }
  const restore = () => {
    mesh = createMesh(gl);
    requestDraw();
  };
  window.addEventListener('pointermove', move, { passive: true });
  document.addEventListener('visibilitychange', requestDraw);
  surface.addEventListener('webglcontextlost', lost);
  surface.addEventListener('webglcontextrestored', restore);
  return {
    requestDraw,
    dispose() {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      document.removeEventListener('visibilitychange', requestDraw);
      surface.removeEventListener('webglcontextlost', lost);
      surface.removeEventListener('webglcontextrestored', restore);
      mesh?.dispose();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

function StillJewel({ kind }: { kind: Kind }) {
  const id = useId().replace(/[^a-z0-9]/gi, '');
  const heart = kind === 'heart';
  const colors = heart
    ? ['#ffd9e3', '#ee577c', '#ff98b0', '#a40838', '#690022', '#ff82a3', '#b21744', '#ffe9ef']
    : ['#f8f8ff', '#858598', '#f4f4ff', '#404052', '#1c1a29', '#ececff', '#565666', '#fff'];
  return (
    <svg aria-hidden="true" viewBox="0 0 100 100" width="100%" height="100%" style={{ position: 'absolute', inset: 0 }}>
      <defs>
        <linearGradient id={id} x1=".39" y1="0" x2=".55" y2="1">
          {colors.map((color, i) => <stop key={i} offset={[0,.13,.34,.49,.54,.73,.91,1][i]} stopColor={color}/>)}
        </linearGradient>
      </defs>
      <path fill={`url(#${id})`} d={heart
        ? 'M50 23C29 -8 3 14 6 37C10 60 43 90 52 91C62 92 93 55 94 34C95 12 72 -7 50 23Z'
        : 'M48 8Q50 0 52 8C57 39 59 43 91 49Q97 51 91 53C59 57 56 62 52 93Q50 99 48 93C43 61 41 57 9 51Q3 49 9 47C40 42 44 38 48 8Z'}/>
      <path fill="white" d={heart
        ? 'M10 28Q34 45 57 40Q78 34 85 12Q78 37 67 40Q76 44 74 51Q62 42 56 44Q22 49 10 28M24 9Q39 8 44 27Q35 11 24 9M10 48Q16 64 42 84Q17 60 10 48'
        : 'M48 12Q49 43 55 48Q74 52 91 51Q61 50 56 54Q51 63 51 91Q48 61 51 54Q43 48 12 49Q41 44 52 51Q46 39 48 12'}/>
    </svg>
  );
}

export function ChromeJewel({ kind, visibleWithin }: { kind: Kind; visibleWithin?: RefObject<HTMLElement | null> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = usePrefersReducedMotion();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(false);
    if (reduced) return;
    const canvas = ref.current!;
    const context = canvas.getContext('2d');
    if (!context) return;
    users++;
    const target: Target = { context, ready: () => setReady(true) };
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) {
        visible[kind].delete(target);
        return;
      }
      if (studio === undefined) studio = createStudio();
      visible[kind].add(target);
      studio?.requestDraw();
    });
    // 银星离开封面后沿用最后一帧，避免浏览正文时继续进行 WebGL 绘制。
    observer.observe(visibleWithin?.current ?? canvas);
    return () => {
      observer.disconnect();
      visible[kind].delete(target);
      users--;
      if (!users) {
        studio?.dispose();
        studio = undefined;
      }
    };
  }, [kind, reduced, visibleWithin]);
  return (
    <span aria-hidden="true" style={{ display: 'block', position: 'relative', width: '100%', height: '100%', pointerEvents: 'none' }}>
      {(!ready || reduced) && <StillJewel kind={kind}/>}
      <canvas ref={ref} width={size} height={size} style={{ width: '100%', height: '100%', display: 'block', opacity: ready && !reduced ? 1 : 0 }}/>
    </span>
  );
}
