import * as THREE from 'three';

const PORTRAIT_URL = new URL('../assets/portrait-host-small.webp', import.meta.url).href;

const PORTRAIT_VERT = `
  attribute float aSize;
  attribute float aSeed;
  attribute float aSide;
  uniform float uTime;
  uniform float uReveal;
  uniform float uDissolve;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = color;
    float threshold = mix(0.16, 0.84, aSide) + (aSeed - 0.5) * 0.18;
    float scatter = smoothstep(threshold - 0.14, threshold + 0.2, uDissolve);
    vec3 p = position;
    float phase = aSeed * 31.7 + uTime * (0.9 + aSeed * 0.8);
    p.x += sin(phase * 1.7) * scatter * (0.2 + aSeed * 1.6);
    p.y += cos(phase * 1.35) * scatter * (0.16 + aSeed * 1.15);
    p.z += sin(phase * 1.13) * scatter * (0.3 + aSeed * 2.4);
    p.x += aSide * scatter * scatter * 1.8;

    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = (2.2 + aSize * 3.4) * min(uPixelRatio, 1.5);

    float dissolveFade = 1.0 - smoothstep(threshold - 0.02, threshold + 0.24, uDissolve);
    float twinkle = 0.82 + 0.18 * sin(phase * 2.1);
    vAlpha = uReveal * dissolveFade * twinkle;
  }
`;

const PORTRAIT_FRAG = `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p) * 2.0;
    float soft = 1.0 - smoothstep(0.35, 1.0, d);
    float core = 1.0 - smoothstep(0.0, 0.55, d);
    float alpha = vAlpha * soft;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(vColor * (0.88 + core * 0.42), alpha);
  }
`;

function makeSeededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

export function createPortraitParticles(scene, { pixelRatio = 1, mobile = false } = {}) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  const geometry = new THREE.BufferGeometry();
  const material = new THREE.ShaderMaterial({
    vertexShader: PORTRAIT_VERT,
    fragmentShader: PORTRAIT_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uReveal: { value: 0 },
      uDissolve: { value: 0 },
      uPixelRatio: { value: pixelRatio },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    vertexColors: true,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  group.add(points);

  let ready = false;
  let failed = false;
  let imageWidth = 0;
  let imageHeight = 0;

  const image = new Image();
  image.decoding = 'async';
  image.fetchPriority = 'high';
  image.onload = () => {
    const sampleWidth = mobile ? 82 : 128;
    const sampleHeight = Math.max(1, Math.round(sampleWidth * image.naturalHeight / image.naturalWidth));
    const canvas = document.createElement('canvas');
    canvas.width = sampleWidth;
    canvas.height = sampleHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      failed = true;
      return;
    }
    ctx.drawImage(image, 0, 0, sampleWidth, sampleHeight);
    const pixels = ctx.getImageData(0, 0, sampleWidth, sampleHeight).data;
    const random = makeSeededRandom(0x9e3779b9);
    const count = sampleWidth * sampleHeight;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const seeds = new Float32Array(count);
    const sides = new Float32Array(count);
    const portraitHeight = mobile ? 11.7 : 14.2;
    const portraitWidth = portraitHeight * image.naturalWidth / image.naturalHeight;

    for (let y = 0; y < sampleHeight; y++) {
      for (let x = 0; x < sampleWidth; x++) {
        const i = y * sampleWidth + x;
        const p = i * 4;
        const i3 = i * 3;
        const u = (x + 0.5) / sampleWidth;
        const v = (y + 0.5) / sampleHeight;
        const jitter = (random() - 0.5) * 0.022;
        positions[i3] = (u - 0.5) * portraitWidth + jitter;
        positions[i3 + 1] = (0.5 - v) * portraitHeight + 2.4 + jitter;
        positions[i3 + 2] = (random() - 0.5) * 0.05;
        colors[i3] = pixels[p] / 255;
        colors[i3 + 1] = pixels[p + 1] / 255;
        colors[i3 + 2] = pixels[p + 2] / 255;
        sizes[i] = 0.65 + random() * 0.85;
        seeds[i] = random();
        sides[i] = u;
      }
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geometry.setAttribute('aSide', new THREE.BufferAttribute(sides, 1));
    imageWidth = image.naturalWidth;
    imageHeight = image.naturalHeight;
    ready = true;
  };
  image.onerror = () => { failed = true; };
  image.src = PORTRAIT_URL;

  function update(time, dissolveProgress) {
    if (!ready) return;
    group.visible = dissolveProgress < 1;
    material.uniforms.uTime.value = time;
    material.uniforms.uDissolve.value = THREE.MathUtils.clamp(dissolveProgress, 0, 1);
    material.uniforms.uReveal.value = THREE.MathUtils.smoothstep(time, 0.15, 0.9);
    const breathe = 1 + Math.sin(time * 1.2) * 0.008;
    group.scale.setScalar(breathe);
    group.position.z = 0;
  }

  return {
    update,
    get ready() { return ready; },
    get failed() { return failed; },
    get imageWidth() { return imageWidth; },
    get imageHeight() { return imageHeight; },
    dispose() {
      geometry.dispose();
      material.dispose();
      scene.remove(group);
    },
  };
}
