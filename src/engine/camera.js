import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

const EYE_HEIGHT = 1.7;

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Dual-mode camera controller:
 * - 'orbit': damped Aerial OrbitControls with smooth cubic fly-to transitions.
 * - 'street': 1.7m eye-level Street View camera with WASD/arrow walk + drag look.
 */
export function createCameraController(camera, domElement) {
  const controls = new OrbitControls(camera, domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.maxPolarAngle = Math.PI * 0.492; // stay cleanly above ground
  controls.minDistance = 8;
  controls.maxDistance = 1450;
  controls.screenSpacePanning = false;
  controls.panSpeed = 0.85;
  controls.zoomSpeed = 0.9;
  controls.rotateSpeed = 0.65;
  controls.touches = {
    ONE: THREE.TOUCH.ROTATE,
    TWO: THREE.TOUCH.DOLLY_PAN,
  };

  let mode = 'orbit';
  const modeListeners = new Set();

  // Fly-to transition state
  const transition = {
    active: false,
    elapsed: 0,
    duration: 1.5,
    fromPos: new THREE.Vector3(),
    toPos: new THREE.Vector3(),
    fromTarget: new THREE.Vector3(),
    toTarget: new THREE.Vector3(),
  };

  // Street View walk state
  const streetState = {
    yaw: 0,
    pitch: 0.03,
    isDragging: false,
    lastX: 0,
    lastY: 0,
    keys: new Set(),
    touchForward: 0,
    touchRight: 0,
    walkSpeed: 10.5, // m/s comfortable exploration speed
    sprintMultiplier: 2.2,
  };

  const forwardVec = new THREE.Vector3();
  const rightVec = new THREE.Vector3();
  const lookDir = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);

  function cancelTransition() {
    transition.active = false;
  }

  controls.addEventListener('start', () => {
    if (transition.active) cancelTransition();
  });

  function syncStreetAnglesFromCamera() {
    camera.getWorldDirection(lookDir);
    streetState.yaw = Math.atan2(lookDir.x, lookDir.z);
    streetState.pitch = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(lookDir.y, -0.95, 0.95)), -0.75, 0.85);
  }

  function applyStreetOrientation() {
    const cosPitch = Math.cos(streetState.pitch);
    lookDir.set(
      Math.sin(streetState.yaw) * cosPitch,
      Math.sin(streetState.pitch),
      Math.cos(streetState.yaw) * cosPitch
    );
    controls.target.copy(camera.position).addScaledVector(lookDir, 25);
    camera.lookAt(controls.target);
  }

  function setMode(nextMode) {
    if (nextMode !== 'orbit' && nextMode !== 'street') return;
    if (mode === nextMode) return;
    cancelTransition();
    mode = nextMode;

    if (mode === 'street') {
      controls.enabled = false;
      // Drop smoothly near current focus at eye level
      const focusX = controls.target.x;
      const focusZ = controls.target.z;
      const dx = focusX - camera.position.x;
      const dz = focusZ - camera.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 60) {
        // Place slightly back from target so user sees the landmark ahead
        const nx = dx / (dist || 1);
        const nz = dz / (dist || 1);
        camera.position.set(focusX - nx * 28, EYE_HEIGHT, focusZ - nz * 28);
        controls.target.set(focusX, EYE_HEIGHT + 0.5, focusZ);
      } else {
        camera.position.y = EYE_HEIGHT;
      }
      syncStreetAnglesFromCamera();
      applyStreetOrientation();
    } else {
      controls.enabled = true;
      streetState.isDragging = false;
      streetState.keys.clear();
      // Gently lift out of street level so orbit feels natural
      if (camera.position.y < 14) {
        camera.getWorldDirection(lookDir);
        const targetPos = new THREE.Vector3(
          camera.position.x + lookDir.x * 26,
          0,
          camera.position.z + lookDir.z * 26
        );
        controls.target.copy(targetPos);
        camera.position.y = 28;
        camera.lookAt(controls.target);
      }
      controls.update();
    }

    modeListeners.forEach((cb) => cb(mode));
  }

  function setCameraImmediate(x, y, z, tx, ty, tz) {
    cancelTransition();
    camera.position.set(x, y, z);
    controls.target.set(tx, ty, tz);
    if (mode === 'street') {
      camera.lookAt(controls.target);
      syncStreetAnglesFromCamera();
    } else {
      controls.update();
    }
  }

  function flyTo(pos, target, duration = 1.55) {
    if (mode === 'street') {
      setMode('orbit');
    }
    transition.active = true;
    transition.elapsed = 0;
    transition.duration = duration;
    transition.fromPos.copy(camera.position);
    transition.toPos.set(pos[0], pos[1], pos[2]);
    transition.fromTarget.copy(controls.target);
    transition.toTarget.set(target[0], target[1], target[2]);
  }

  function flyToLandmark(landmark) {
    if (!landmark) return;
    if (landmark.camera && landmark.target) {
      flyTo(landmark.camera, landmark.target, landmark.duration || 1.55);
    } else if (landmark.position) {
      const [x, z] = landmark.position;
      const dist = landmark.distance || 140;
      const height = landmark.height || 68;
      flyTo([x + dist * 0.72, height, z + dist * 0.68], [x, landmark.targetY || 8, z], 1.55);
    }
  }

  // Event handlers for Street View
  function onKeyDown(e) {
    if (mode !== 'street') return;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    streetState.keys.add(e.code);
  }

  function onKeyUp(e) {
    streetState.keys.delete(e.code);
  }

  function onPointerDown(e) {
    if (mode !== 'street') return;
    streetState.isDragging = true;
    streetState.lastX = e.clientX;
    streetState.lastY = e.clientY;
  }

  function onPointerMove(e) {
    if (mode !== 'street' || !streetState.isDragging) return;
    const dx = e.clientX - streetState.lastX;
    const dy = e.clientY - streetState.lastY;
    streetState.lastX = e.clientX;
    streetState.lastY = e.clientY;
    const sensitivity = 0.0036;
    streetState.yaw -= dx * sensitivity;
    streetState.pitch = THREE.MathUtils.clamp(streetState.pitch - dy * sensitivity, -0.7, 0.85);
    applyStreetOrientation();
  }

  function onPointerUp() {
    streetState.isDragging = false;
  }

  function onWheel(e) {
    if (mode !== 'street') return;
    // Scroll wheel smoothly steps forward/backward in street view
    camera.getWorldDirection(forwardVec);
    forwardVec.y = 0;
    forwardVec.normalize();
    const step = THREE.MathUtils.clamp(-e.deltaY * 0.04, -6, 6);
    camera.position.addScaledVector(forwardVec, step);
    camera.position.y = EYE_HEIGHT;
    applyStreetOrientation();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  domElement.addEventListener('wheel', onWheel, { passive: true });

  function update(dt) {
    if (mode === 'orbit') {
      if (transition.active) {
        transition.elapsed += dt;
        const rawT = Math.min(transition.elapsed / transition.duration, 1);
        const t = easeOutCubic(rawT);
        camera.position.lerpVectors(transition.fromPos, transition.toPos, t);
        controls.target.lerpVectors(transition.fromTarget, transition.toTarget, t);
        if (rawT >= 1) {
          transition.active = false;
        }
      }
      controls.update();
    } else {
      const k = streetState.keys;
      const moveForward =
        (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) -
        (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) +
        streetState.touchForward;
      const moveRight =
        (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) -
        (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) +
        streetState.touchRight;

      if (moveForward !== 0 || moveRight !== 0) {
        forwardVec.set(Math.sin(streetState.yaw), 0, Math.cos(streetState.yaw)).normalize();
        rightVec.crossVectors(forwardVec, upVec).normalize();
        const speed =
          streetState.walkSpeed *
          (k.has('ShiftLeft') || k.has('ShiftRight') ? streetState.sprintMultiplier : 1);
        camera.position.addScaledVector(forwardVec, THREE.MathUtils.clamp(moveForward, -1, 1) * speed * dt);
        camera.position.addScaledVector(rightVec, THREE.MathUtils.clamp(moveRight, -1, 1) * speed * dt);
        camera.position.y = EYE_HEIGHT;
        applyStreetOrientation();
      }
    }
  }

  function setTouchMove(forward, right) {
    streetState.touchForward = THREE.MathUtils.clamp(forward || 0, -1, 1);
    streetState.touchRight = THREE.MathUtils.clamp(right || 0, -1, 1);
  }

  function onModeChange(cb) {
    modeListeners.add(cb);
    return () => modeListeners.delete(cb);
  }

  function dispose() {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    domElement.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    domElement.removeEventListener('wheel', onWheel);
    controls.dispose();
  }

  return {
    controls,
    getMode: () => mode,
    setMode,
    setCameraImmediate,
    setTouchMove,
    flyTo,
    flyToLandmark,
    update,
    onModeChange,
    dispose,
  };
}
