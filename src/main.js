import './style.css';
import * as THREE from 'three';
import { createRenderEngine } from './engine/renderer.js';
import { createLightingSystem } from './engine/lighting.js';
import { createSkySystem } from './engine/sky.js';
import { createCameraController } from './engine/camera.js';
import { createHUD } from './ui/hud.js';

const dataModules = import.meta.glob('./data/*.json');
const worldModules = import.meta.glob('./world/*.js');

const DEFAULT_LANDMARKS = [
  {
    name: 'Sec-10 Metro & Parking',
    description: 'Dwarka Sector 10 Metro Station (Blue Line)',
    camera: [-118, 34, 498],
    target: [-18.9, 10.5, 362.2],
  },
];

function setProgress(pct, message) {
  const fill = document.getElementById('loading-bar-fill');
  const status = document.getElementById('loading-status');
  if (fill) fill.style.width = `${Math.min(100, Math.max(0, pct))}%`;
  if (status && message) status.textContent = message;
}

function hideLoadingScreen() {
  const screen = document.getElementById('loading-screen');
  if (screen) screen.classList.add('is-hidden');
}

async function loadJsonModule(path) {
  const loader = dataModules[path];
  if (!loader) return null;
  try {
    const mod = await loader();
    return mod.default ?? mod;
  } catch (err) {
    console.warn(`[dwarka] Could not load ${path}:`, err);
    return null;
  }
}

async function loadWorldBuilder(path, exportName, osmData, ctx) {
  const loader = worldModules[path];
  if (!loader) {
    const group = new THREE.Group();
    group.name = `Stub_${exportName}`;
    return { name: exportName, group, loaded: false, update() {} };
  }
  try {
    const mod = await loader();
    const fn = mod[exportName] || mod.default;
    if (typeof fn !== 'function') {
      throw new Error(`Module ${path} does not export ${exportName}(osmData, ctx)`);
    }
    const result = await fn(osmData, ctx);
    const group = result?.group || (result instanceof THREE.Object3D ? result : new THREE.Group());
    const update = typeof result?.update === 'function' ? result.update : () => {};
    return { name: exportName, group, loaded: true, update };
  } catch (err) {
    console.error(`[dwarka] Error building ${path}:`, err);
    const group = new THREE.Group();
    group.name = `Error_${exportName}`;
    return { name: exportName, group, loaded: false, update() {} };
  }
}

function createBaseGround(osmData) {
  const spanX = osmData?.bounds?.width || 2400;
  const spanZ = osmData?.bounds?.height || 2400;
  const size = Math.max(spanX, spanZ, 2600) * 1.8;

  const geo = new THREE.PlaneGeometry(size, size);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({
    name: 'BaseGroundMaterial',
    color: '#4e5d3e',
    roughness: 0.96,
    metalness: 0.0,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'BaseGroundPlane';
  mesh.position.y = -0.18;
  mesh.receiveShadow = true;
  return mesh;
}

async function init() {
  const container = document.getElementById('canvas-container');
  const hudRoot = document.getElementById('hud-root');

  setProgress(10, 'Initializing WebGL renderer & Delhi atmosphere');

  const scene = new THREE.Scene();
  scene.name = 'Sector10DwarkaScene';

  const camera = new THREE.PerspectiveCamera(
    45,
    (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
    0.5,
    6000
  );
  camera.position.set(-118, 34, 498);

  const renderEngine = createRenderEngine(container, scene, camera);
  const lighting = createLightingSystem(scene);
  const sky = createSkySystem(scene, renderEngine.renderer);
  const cameraController = createCameraController(camera, renderEngine.renderer.domElement);

  function syncVisualState(state, forceEnvBake = false) {
    sky.applyState(state, forceEnvBake);
    renderEngine.applyLighting(state);
  }
  lighting.onChange(syncVisualState);
  syncVisualState(lighting.state, true);

  setProgress(24, 'Loading Sector 10 GIS & satellite-digitized footprints');
  const [osmDataRaw, landmarksRaw, curatedRaw] = await Promise.all([
    loadJsonModule('./data/osm_data.json'),
    loadJsonModule('./data/landmarks.json'),
    loadJsonModule('./data/curated_footprints.json'),
  ]);

  const osmData = osmDataRaw || {
    bounds: { width: 1600, height: 1680 },
    roads: [],
    buildings: [],
    parks: [],
    metro: { tracks: [], stations: [] },
  };
  const curated = curatedRaw || {};

  const landmarks =
    Array.isArray(landmarksRaw) && landmarksRaw.length > 0
      ? landmarksRaw
      : Array.isArray(landmarksRaw?.landmarks) && landmarksRaw.landmarks.length > 0
        ? landmarksRaw.landmarks
        : DEFAULT_LANDMARKS;

  const baseGround = createBaseGround(osmData);
  scene.add(baseGround);

  const worldRoot = new THREE.Group();
  worldRoot.name = 'Sector10WorldRoot';
  scene.add(worldRoot);

  const ctx = {
    scene,
    camera,
    renderer: renderEngine.renderer,
    lighting,
    sky,
    curated,
    getLightingState: () => lighting.state,
  };

  setProgress(38, 'Building avenues, medians & streetscape');
  const roadsModule = await loadWorldBuilder('./world/roads.js', 'buildRoads', osmData, ctx);
  worldRoot.add(roadsModule.group);

  setProgress(52, 'Constructing Dwarka Sec-10 Metro Station & parking');
  const metroModule = await loadWorldBuilder('./world/metro.js', 'buildMetro', osmData, ctx);
  worldRoot.add(metroModule.group);

  setProgress(66, 'Sculpting District Court, Welcomhotel, PNB HQ & Dussehra Mela');
  const heroModule = await loadWorldBuilder('./world/heroLandmarks.js', 'buildHeroLandmarks', osmData, ctx);
  worldRoot.add(heroModule.group);

  setProgress(76, 'Building Central Market arched sandstone arcades');
  const marketModule = await loadWorldBuilder('./world/centralMarket.js', 'buildCentralMarket', osmData, ctx);
  worldRoot.add(marketModule.group);

  setProgress(86, 'Crafting Hero CGHS society & Sector 10 skyline');
  const buildingsModule = await loadWorldBuilder('./world/buildings.js', 'buildBuildings', osmData, ctx);
  worldRoot.add(buildingsModule.group);

  setProgress(94, 'Planting Delhi Neem, Ashoka & Gulmohar avenues');
  const natureModule = await loadWorldBuilder('./world/nature.js', 'buildNature', osmData, ctx);
  worldRoot.add(natureModule.group);

  const worldModulesList = [
    roadsModule,
    metroModule,
    heroModule,
    marketModule,
    buildingsModule,
    natureModule,
  ];

  // Position initial camera at first landmark
  if (landmarks[0]) {
    const lm0 = landmarks[0];
    if (lm0.camera && lm0.target) {
      cameraController.setCameraImmediate(
        lm0.camera[0],
        lm0.camera[1],
        lm0.camera[2],
        lm0.target[0],
        lm0.target[1],
        lm0.target[2]
      );
    }
  }

  // Mount minimal editorial HUD (pure exploration: Orbit + Street View + Lighting + Landmarks)
  const hud = createHUD(hudRoot, {
    lighting,
    cameraController,
    landmarks,
    onSelectLandmark: (lm) => cameraController.flyToLandmark(lm),
  });

  // Deterministic inspection hook for automated visual self-critique
  window.__DWARKA_DEBUG__ = {
    setCamera(x, y, z, tx, ty, tz) {
      cameraController.setCameraImmediate(x, y, z, tx, ty, tz);
      lighting.updateShadowTarget(cameraController.controls.target);
      renderEngine.render();
    },
    setHour(h) {
      lighting.setHour(h, true);
      renderEngine.render();
    },
    setPreset(name) {
      const ok = lighting.setPreset(name);
      renderEngine.render();
      return ok;
    },
    setMode(mode) {
      cameraController.setMode(mode);
      renderEngine.render();
    },
    setHaze(enabled) {
      lighting.setHazeEnabled(enabled);
      renderEngine.render();
    },
    flyTo(index, instant = false) {
      const lm = landmarks[index];
      if (!lm) return false;
      hud.setActiveLandmark(index);
      if (instant && lm.camera && lm.target) {
        cameraController.setCameraImmediate(
          lm.camera[0], lm.camera[1], lm.camera[2],
          lm.target[0], lm.target[1], lm.target[2]
        );
        lighting.updateShadowTarget(cameraController.controls.target);
        renderEngine.render();
      } else {
        cameraController.flyToLandmark(lm);
      }
      return true;
    },
    getInfo() {
      return {
        hour: lighting.state.hour,
        preset: lighting.state.preset,
        nightAmount: lighting.state.nightAmount,
        hazeEnabled: lighting.state.hazeEnabled,
        mode: cameraController.getMode(),
        camera: camera.position.toArray(),
        target: cameraController.controls.target.toArray(),
        landmarks: landmarks.map((l) => l.name),
        loadedModules: worldModulesList.filter((m) => m.loaded).map((m) => m.name),
        drawCalls: renderEngine.renderer.info.render.calls,
        triangles: renderEngine.renderer.info.render.triangles,
      };
    },
    scene,
    camera,
    lighting,
  };

  window.addEventListener('resize', () => renderEngine.resize());

  const clock = new THREE.Clock();
  let elapsed = 0;

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    elapsed += dt;

    cameraController.update(dt);
    lighting.updateShadowTarget(cameraController.controls.target);
    sky.update(elapsed, camera.position);

    const ls = lighting.state;
    for (let i = 0; i < worldModulesList.length; i++) {
      worldModulesList[i].update(dt, elapsed, ls);
    }

    renderEngine.render();
  }

  setProgress(100, 'Ready');
  requestAnimationFrame(() => {
    animate();
    hud.show();
    setTimeout(hideLoadingScreen, 260);
  });
}

init().catch((err) => {
  console.error('[dwarka] Fatal initialization error:', err);
  setProgress(100, `Error: ${err.message}`);
});
