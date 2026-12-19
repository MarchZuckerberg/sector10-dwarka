function formatHour(hour) {
  const h = ((hour % 24) + 24) % 24;
  const hh = Math.floor(h);
  const mm = Math.floor((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Pure, refined editorial glassmorphic HUD for Sector 10 Dwarka 1:1 3D Replica.
 * Mobile-optimized with collapsible Lighting drawer & Street View touch pad.
 */
export function createHUD(root, { lighting, cameraController, landmarks = [], onSelectLandmark }) {
  const presetNames = Object.keys(lighting.presets);

  root.innerHTML = `
    <header class="hud-title-pill glass-surface" aria-label="Scene title">
      <span class="hud-title-dot" aria-hidden="true"></span>
      <div class="hud-title-text">
        <div class="hud-title-main">Sector 10, Dwarka</div>
        <div class="hud-title-sub">1:1 3D Replica · New Delhi</div>
      </div>
    </header>

    <aside class="hud-controls" id="hud-controls" aria-label="Lighting and camera controls">
      <button
        type="button"
        id="hud-controls-toggle"
        class="hud-controls-toggle glass-surface"
        aria-expanded="false"
        aria-controls="hud-controls-panel"
      >
        <span class="hud-controls-toggle-dot" aria-hidden="true"></span>
        <span>Lighting</span>
      </button>

      <div class="hud-controls-panel glass-surface" id="hud-controls-panel">
        <div class="hud-presets-row" role="group" aria-label="Time of day presets">
          ${presetNames
            .map(
              (name) =>
                `<button type="button" class="hud-btn" data-preset="${name}">${name}</button>`
            )
            .join('')}
        </div>

        <div class="hud-slider-row">
          <span class="hud-time-readout" id="hud-time-readout">${formatHour(lighting.state.hour)}</span>
          <input
            type="range"
            id="hud-time-slider"
            class="hud-time-slider"
            min="0"
            max="24"
            step="0.05"
            value="${lighting.state.hour.toFixed(2)}"
            aria-label="Time of day"
          />
        </div>

        <div class="hud-actions-row">
          <div class="hud-mode-switch" role="group" aria-label="Camera mode">
            <button type="button" class="hud-mode-btn is-active" data-mode="orbit">Orbit</button>
            <button type="button" class="hud-mode-btn" data-mode="street">Street View</button>
          </div>
          <button type="button" id="hud-haze-btn" class="hud-toggle-btn is-active" title="Toggle Delhi atmospheric haze">
            Haze
          </button>
        </div>
      </div>

      <div id="hud-street-hint" class="hud-street-hint glass-surface">
        <span><span class="hud-kbd">W</span><span class="hud-kbd">A</span><span class="hud-kbd">S</span><span class="hud-kbd">D</span> walk</span>
        <span>·</span>
        <span>Drag to look</span>
        <span>·</span>
        <span><span class="hud-kbd">Shift</span> sprint</span>
      </div>
    </aside>

    <div class="hud-touch-pad" id="hud-touch-pad" aria-label="Touch walk controls">
      <button type="button" class="hud-pad-btn hud-pad-up" data-move="0,1" aria-label="Walk forward">▲</button>
      <div class="hud-pad-mid">
        <button type="button" class="hud-pad-btn" data-move="-1,0" aria-label="Walk left">◀</button>
        <button type="button" class="hud-pad-btn" data-move="1,0" aria-label="Walk right">▶</button>
      </div>
      <button type="button" class="hud-pad-btn hud-pad-down" data-move="0,-1" aria-label="Walk backward">▼</button>
    </div>

    <div class="hud-caption" id="hud-caption">Drag to orbit · Scroll to zoom · Right-drag to pan</div>

    <nav class="hud-landmarks-wrap" aria-label="Landmarks">
      <div class="hud-landmarks-bar glass-surface" id="hud-landmarks-bar"></div>
    </nav>
  `;

  const controlsWrap = root.querySelector('#hud-controls');
  const controlsToggle = root.querySelector('#hud-controls-toggle');
  const touchPad = root.querySelector('#hud-touch-pad');
  const presetBtns = Array.from(root.querySelectorAll('[data-preset]'));
  const modeBtns = Array.from(root.querySelectorAll('[data-mode]'));
  const timeSlider = root.querySelector('#hud-time-slider');
  const timeReadout = root.querySelector('#hud-time-readout');
  const hazeBtn = root.querySelector('#hud-haze-btn');
  const streetHint = root.querySelector('#hud-street-hint');
  const caption = root.querySelector('#hud-caption');
  const landmarksBar = root.querySelector('#hud-landmarks-bar');

  let activeLandmarkIndex = 0;
  let panelOpen = !window.matchMedia?.('(max-width: 780px)').matches;
  controlsWrap.classList.toggle('is-open', panelOpen);
  controlsToggle.setAttribute('aria-expanded', String(panelOpen));

  controlsToggle.addEventListener('click', () => {
    panelOpen = !panelOpen;
    controlsWrap.classList.toggle('is-open', panelOpen);
    controlsToggle.setAttribute('aria-expanded', String(panelOpen));
  });

  if (touchPad && cameraController.setTouchMove) {
    touchPad.querySelectorAll('[data-move]').forEach((btn) => {
      const [r, f] = btn.dataset.move.split(',').map(Number);
      const start = (e) => {
        e.preventDefault();
        btn.classList.add('is-pressed');
        cameraController.setTouchMove(f, r);
      };
      const end = () => {
        btn.classList.remove('is-pressed');
        cameraController.setTouchMove(0, 0);
      };
      btn.addEventListener('pointerdown', start);
      btn.addEventListener('pointerup', end);
      btn.addEventListener('pointerleave', end);
      btn.addEventListener('pointercancel', end);
    });
  }

  function renderLandmarks(list) {
    landmarksBar.innerHTML = '';
    if (!list || list.length === 0) {
      landmarksBar.parentElement.style.display = 'none';
      return;
    }
    landmarksBar.parentElement.style.display = 'flex';
    list.forEach((lm, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hud-landmark-btn' + (idx === activeLandmarkIndex ? ' is-active' : '');
      btn.textContent = lm.name || lm.label || `Point ${idx + 1}`;
      if (lm.description) btn.title = lm.description;
      btn.addEventListener('click', () => {
        setActiveLandmark(idx);
        if (onSelectLandmark) onSelectLandmark(lm, idx);
      });
      landmarksBar.appendChild(btn);
    });
  }

  function setActiveLandmark(index) {
    activeLandmarkIndex = index;
    const btns = landmarksBar.querySelectorAll('.hud-landmark-btn');
    btns.forEach((b, i) => b.classList.toggle('is-active', i === index));
  }

  function syncLightingUI(state) {
    timeReadout.textContent = formatHour(state.hour);
    if (document.activeElement !== timeSlider) {
      timeSlider.value = state.hour.toFixed(2);
    }
    presetBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.preset === state.preset);
    });
    hazeBtn.classList.toggle('is-active', state.hazeEnabled);
  }

  function syncModeUI(mode) {
    modeBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.mode === mode);
    });
    const isStreet = mode === 'street';
    streetHint.classList.toggle('is-visible', isStreet);
    if (touchPad) touchPad.classList.toggle('is-visible', isStreet);
    caption.textContent = isStreet
      ? 'Street View (1.7m eye level) · Scroll to step forward/back'
      : 'Drag to orbit · Scroll to zoom · Right-drag to pan';
  }

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => lighting.setPreset(btn.dataset.preset));
  });
  timeSlider.addEventListener('input', () => lighting.setHour(parseFloat(timeSlider.value), false));
  timeSlider.addEventListener('change', () => lighting.setHour(parseFloat(timeSlider.value), true));
  hazeBtn.addEventListener('click', () => lighting.setHazeEnabled(!lighting.state.hazeEnabled));
  modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => cameraController.setMode(btn.dataset.mode));
  });

  const unsubLight = lighting.onChange((state) => syncLightingUI(state));
  const unsubMode = cameraController.onModeChange((mode) => syncModeUI(mode));

  renderLandmarks(landmarks);
  syncLightingUI(lighting.state);
  syncModeUI(cameraController.getMode());

  return {
    setLandmarks: renderLandmarks,
    setActiveLandmark,
    show: () => root.classList.add('is-visible'),
    dispose: () => {
      unsubLight();
      unsubMode();
    },
  };
}
