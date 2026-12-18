import './style.css';
import * as THREE from 'three';
import { createRenderEngine } from './engine/renderer.js';
import { createLightingSystem } from './engine/lighting.js';
import { createSkySystem } from './engine/sky.js';
import { createCameraController } from './engine/camera.js';
import { createHUD } from './ui/hud.js';
import { createVehicleSystem } from './game/vehicle.js';
import { createZombieGame } from './game/zombies.js';

// Safe Vite glob imports so the app compiles cleanly before Wave 2 data/world files land
const dataModules = import.meta.glob('./data/*.json');
const worldModules = import.meta.glob('./world/*.js');

const DEFAULT_LANDMARKS = [
  {
    name: 'Aerial Overview',
    description: 'Elevated overview of Sector 10, Dwarka',
    camera: [290, 220, 340],
    target: [0, 8, 0],
  },
  {
    name: 'Metro Station',
    description: 'Dwarka Sector 10 Metro Station (Blue Line)',
    camera: [140, 62, 165],
    target: [0, 12, 0],
  },
  {
    name: 'Central Market',
    description: 'Sector 10 Main Market commercial blocks',
    camera: [-110, 48, 115],
    target: [-30, 8, 10],
  },
  {
    name: 'Ramlila Ground',
    description: 'Open ground and surrounding avenue',
    camera: [185, 58, -145],
    target: [80, 4, -70],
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
    return {
      name: exportName,
      group,
      loaded: false,
      update() {},
    };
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
    return {
      name: exportName,
      group,
      loaded: true,
      update,
    };
  } catch (err) {
    console.error(`[dwarka] Error building ${path}:`, err);
    const group = new THREE.Group();
    group.name = `Error_${exportName}`;
    return {
      name: exportName,
      group,
      loaded: false,
      update() {},
    };
  }
}

/**
 * Clean fallback ground plane so the scene always looks grounded and crisp
 * even before the detailed roads/terrain module is present.
 */
function createBaseGround(osmData) {
  const spanX = osmData?.bounds?.width || 2200;
  const spanZ = osmData?.bounds?.height || 2200;
  const size = Math.max(spanX, spanZ, 2400) * 1.65;

  const geo = new THREE.PlaneGeometry(size, size);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({
    name: 'BaseGroundMaterial',
    color: '#6e6a61',
    roughness: 0.94,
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

  setProgress(12, 'Initializing WebGL renderer & atmosphere');

  const scene = new THREE.Scene();
  scene.name = 'Sector10DwarkaScene';

  const camera = new THREE.PerspectiveCamera(
    48,
    (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
    0.5,
    6000
  );
  camera.position.set(290, 220, 340);

  const renderEngine = createRenderEngine(container, scene, camera);
  const lighting = createLightingSystem(scene);
  const sky = createSkySystem(scene, renderEngine.renderer);
  const cameraController = createCameraController(camera, renderEngine.renderer.domElement);

  // Sync sky + renderer exposure/bloom whenever time-of-day updates
  function syncVisualState(state, forceEnvBake = false) {
    sky.applyState(state, forceEnvBake);
    renderEngine.applyLighting(state);
  }
  lighting.onChange(syncVisualState);
  syncVisualState(lighting.state, true);

  setProgress(28, 'Loading OpenStreetMap geometry');
  const [osmDataRaw, landmarksRaw] = await Promise.all([
    loadJsonModule('./data/osm_data.json'),
    loadJsonModule('./data/landmarks.json'),
  ]);

  const osmData = osmDataRaw || {
    bounds: { width: 1200, height: 1200 },
    roads: [],
    buildings: [],
    parks: [],
    metro: [],
  };

  const landmarks =
    Array.isArray(landmarksRaw) && landmarksRaw.length > 0
      ? landmarksRaw
      : Array.isArray(landmarksRaw?.landmarks) && landmarksRaw.landmarks.length > 0
        ? landmarksRaw.landmarks
        : DEFAULT_LANDMARKS;

  // Base terrain plane (sits slightly below road/curb meshes)
  const baseGround = createBaseGround(osmData);
  scene.add(baseGround);

  // Shared context passed to all world builder modules
  const worldRoot = new THREE.Group();
  worldRoot.name = 'Sector10WorldRoot';
  scene.add(worldRoot);

  const ctx = {
    scene,
    camera,
    renderer: renderEngine.renderer,
    lighting,
    sky,
    getLightingState: () => lighting.state,
  };

  setProgress(48, 'Building roads & urban corridors');
  const roadsModule = await loadWorldBuilder('./world/roads.js', 'buildRoads', osmData, ctx);
  worldRoot.add(roadsModule.group);

  setProgress(64, 'Constructing Blue Line metro viaduct');
  const metroModule = await loadWorldBuilder('./world/metro.js', 'buildMetro', osmData, ctx);
  worldRoot.add(metroModule.group);

  setProgress(78, 'Extruding markets, mall & CGHS blocks');
  const buildingsModule = await loadWorldBuilder('./world/buildings.js', 'buildBuildings', osmData, ctx);
  worldRoot.add(buildingsModule.group);

  setProgress(90, 'Planting avenues & park canopies');
  const natureModule = await loadWorldBuilder('./world/nature.js', 'buildNature', osmData, ctx);
  worldRoot.add(natureModule.group);

  const worldModulesList = [roadsModule, metroModule, buildingsModule, natureModule];

  // Instantiate drivable car & Black Ops zombie survival game
  const vehicle = createVehicleSystem(scene, osmData, ctx);
  const zombieGame = createZombieGame(scene, osmData, ctx);

  let experienceMode = 'explore'; // 'explore' | 'drive' | 'zombies'
  const experienceListeners = new Set();

  function setExperienceMode(nextMode) {
    if (!['explore', 'drive', 'zombies'].includes(nextMode)) return;
    if (experienceMode === nextMode) return;
    const prev = experienceMode;
    experienceMode = nextMode;

    if (prev === 'zombies' && nextMode !== 'zombies') {
      zombieGame.stop();
      if (document.pointerLockElement) document.exitPointerLock?.();
    }

    if (nextMode === 'explore') {
      if (vehicle.isDriving()) vehicle.exit();
      cameraController.controls.enabled = cameraController.getMode() === 'orbit';
      if (landmarks[0]) cameraController.flyToLandmark(landmarks[0]);
    } else if (nextMode === 'drive') {
      cameraController.controls.enabled = false;
      vehicle.enter();
    } else if (nextMode === 'zombies') {
      if (vehicle.isDriving()) vehicle.exit();
      cameraController.controls.enabled = false;
      // Place car conveniently nearby on the Metro Avenue so player can hop in with F anytime!
      vehicle.resetNear(12, 405, -2.41);
      zombieGame.start({ x: -10, y: 1.7, z: 396 });
    }

    experienceListeners.forEach((cb) => cb(experienceMode));
  }

  function toggleCar() {
    if (experienceMode === 'drive') {
      const exitPos = vehicle.exit();
      experienceMode = 'explore';
      cameraController.setMode('street');
      cameraController.setCameraImmediate(exitPos.x, 1.7, exitPos.z, exitPos.x + 10, 1.7, exitPos.z - 10);
      experienceListeners.forEach((cb) => cb(experienceMode));
      return;
    }
    if (experienceMode === 'zombies') {
      if (vehicle.isDriving()) {
        const exitPos = vehicle.exit();
        camera.position.set(exitPos.x, 1.7, exitPos.z);
      } else {
        const dist = camera.position.distanceTo(vehicle.getPosition());
        if (dist > 18) {
          // Bring car close to player if far away so it's always fun & frictionless
          const dir = new THREE.Vector3();
          camera.getWorldDirection(dir);
          dir.y = 0;
          if (dir.lengthSq() > 0.001) dir.normalize();
          else dir.set(0, 0, -1);
          vehicle.resetNear(camera.position.x + dir.x * 6, camera.position.z + dir.z * 6, Math.atan2(dir.x, dir.z));
        }
        if (document.pointerLockElement) document.exitPointerLock?.();
        vehicle.enter();
      }
      return;
    }
    // Explore mode -> jump straight into Drive mode
    setExperienceMode('drive');
  }

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.code === 'KeyF' && !e.repeat) {
      toggleCar();
    }
  });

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
    } else if (lm0.position) {
      const [x, z] = lm0.position;
      const dist = lm0.distance || 240;
      const height = lm0.height || 140;
      cameraController.setCameraImmediate(x + dist * 0.72, height, z + dist * 0.68, x, 8, z);
    }
  } else {
    cameraController.setCameraImmediate(102, 42, 482, -18.9, 11, 362.2);
  }

  // Mount minimal editorial HUD + Drive & Zombie game overlays
  const hud = createHUD(hudRoot, {
    lighting,
    cameraController,
    landmarks,
    vehicle,
    zombieGame,
    getExperienceMode: () => experienceMode,
    setExperienceMode,
    toggleCar,
    onExperienceModeChange: (cb) => {
      experienceListeners.add(cb);
      return () => experienceListeners.delete(cb);
    },
    onSelectLandmark: (lm) => {
      if (experienceMode !== 'explore') setExperienceMode('explore');
      cameraController.flyToLandmark(lm);
    },
  });

  // Expose deterministic debug/verification hook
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
    setExperienceMode,
    setHaze(enabled) {
      lighting.setHazeEnabled(enabled);
      renderEngine.render();
    },
    flyTo(index) {
      const lm = landmarks[index];
      if (!lm) return false;
      if (experienceMode !== 'explore') setExperienceMode('explore');
      hud.setActiveLandmark(index);
      cameraController.flyToLandmark(lm);
      return true;
    },
    getInfo() {
      return {
        hour: lighting.state.hour,
        preset: lighting.state.preset,
        nightAmount: lighting.state.nightAmount,
        hazeEnabled: lighting.state.hazeEnabled,
        mode: cameraController.getMode(),
        experienceMode,
        driving: vehicle.isDriving(),
        zombiesActive: zombieGame.isActive(),
        camera: camera.position.toArray(),
        target: cameraController.controls.target.toArray(),
        landmarksCount: landmarks.length,
        hasOsmData: Boolean(osmDataRaw),
        loadedModules: worldModulesList.filter((m) => m.loaded).map((m) => m.name),
        drawCalls: renderEngine.renderer.info.render.calls,
        triangles: renderEngine.renderer.info.render.triangles,
      };
    },
    scene,
    camera,
    lighting,
    vehicle,
    zombieGame,
  };

  window.addEventListener('resize', () => renderEngine.resize());

  // Animation loop
  const clock = new THREE.Clock();
  let elapsed = 0;

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    elapsed += dt;

    const ls = lighting.state;

    // Update active camera/gameplay controller
    if (experienceMode === 'explore' && !vehicle.isDriving()) {
      cameraController.update(dt);
      lighting.updateShadowTarget(cameraController.controls.target);
    }

    vehicle.update(dt, elapsed, ls, camera);
    if (vehicle.isDriving()) {
      lighting.updateShadowTarget(vehicle.getPosition());
    }

    zombieGame.update(dt, elapsed, ls, camera, vehicle);
    if (zombieGame.isActive() && !vehicle.isDriving()) {
      lighting.updateShadowTarget(camera.position);
    }

    sky.update(elapsed, camera.position);

    for (let i = 0; i < worldModulesList.length; i++) {
      worldModulesList[i].update(dt, elapsed, ls);
    }

    if (hud.updateFrame) hud.updateFrame(dt);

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
