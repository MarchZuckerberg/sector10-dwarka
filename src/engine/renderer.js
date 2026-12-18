import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const CinemaGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uWarmth: { value: 0.14 },
    uContrast: { value: 1.07 },
    uSaturation: { value: 1.12 },
    uVignette: { value: 0.22 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uWarmth;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;

      // Subtle filmic contrast around mid-grey
      col = clamp((col - 0.5) * uContrast + 0.5, 0.0, 1.0);

      // Vibrance / saturation lift
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);

      // Warm highlights / cool indigo shadow split-toning
      float shadowMask = 1.0 - smoothstep(0.0, 0.45, luma);
      float highMask = smoothstep(0.45, 0.95, luma);
      col += vec3(-0.014, -0.004, 0.024) * shadowMask;
      col += vec3(0.032, 0.012, -0.022) * highMask * uWarmth * 4.5;

      // Soft cinematic lens vignette
      vec2 centered = vUv - 0.5;
      float vig = 1.0 - dot(centered, centered) * uVignette * 2.1;
      col *= clamp(vig, 0.72, 1.0);

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), tex.a);
    }
  `,
};

/**
 * Sets up the Three.js WebGLRenderer, ACESFilmic tone mapping,
 * soft shadows, UnrealBloom, and cinematic color grading pipeline.
 */
export function createRenderEngine(container, scene, camera) {
  const width = container.clientWidth || window.innerWidth;
  const height = container.clientHeight || window.innerHeight;
  const isMobile =
    window.matchMedia?.('(max-width: 780px)').matches ||
    window.matchMedia?.('(pointer: coarse)').matches;
  const maxPR = isMobile ? 1.5 : 2;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, maxPR);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isMobile || pixelRatio < 1.5,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true, // helpful for reliable screenshot verification
  });
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(width, height);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // Prevent browser pull-to-refresh / pinch bounce on mobile touch
  renderer.domElement.style.touchAction = 'none';
  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    console.warn('[Sector 10 Dwarka] WebGL context lost — awaiting restore.');
  });

  container.appendChild(renderer.domElement);

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(width, height);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomScale = isMobile ? 0.5 : 0.85;
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, Math.floor(width * bloomScale)), Math.max(1, Math.floor(height * bloomScale))),
    0.26, // crisp luminous bloom for lights, signage, sunset horizon
    0.58, // soft halation radius
    0.76  // threshold
  );
  composer.addPass(bloomPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const gradePass = new ShaderPass(CinemaGradeShader);
  composer.addPass(gradePass);

  function applyLighting(state) {
    renderer.toneMappingExposure = state.exposure;
    bloomPass.strength = state.bloomStrength;
    bloomPass.threshold = state.bloomThreshold;
    const isGolden = state.hour >= 16.2 && state.hour <= 18.2;
    const isDawn = state.hour >= 5.5 && state.hour <= 7.8;
    const warmth = isGolden ? 0.22 : isDawn ? 0.16 : state.nightAmount > 0.7 ? 0.04 : 0.06;
    gradePass.uniforms.uWarmth.value = warmth;
    gradePass.uniforms.uSaturation.value = state.nightAmount > 0.7 ? 1.15 : 1.11;
    gradePass.uniforms.uContrast.value = state.nightAmount > 0.7 ? 1.09 : 1.06;
  }

  function resize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    const mobileNow =
      window.matchMedia?.('(max-width: 780px)').matches ||
      window.matchMedia?.('(pointer: coarse)').matches;
    const pr = Math.min(window.devicePixelRatio || 1, mobileNow ? 1.5 : 2);
    const bScale = mobileNow ? 0.5 : 0.85;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    bloomPass.resolution.set(Math.max(1, Math.floor(w * bScale)), Math.max(1, Math.floor(h * bScale)));
  }

  function render() {
    composer.render();
  }

  function dispose() {
    bloomPass.dispose();
    composer.dispose();
    renderer.dispose();
    if (renderer.domElement.parentNode) {
      renderer.domElement.parentNode.removeChild(renderer.domElement);
    }
  }

  return {
    renderer,
    composer,
    bloomPass,
    applyLighting,
    resize,
    render,
    dispose,
  };
}
