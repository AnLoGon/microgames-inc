/* ============================================================
   MICROGAMES INC. — pixel.js
   Editor de píxeles para las 4 celdas de animación.
   Incluye zoom y cuadrícula conmutable.
   ============================================================ */
(function () {
  'use strict';
  const MI = window.MI;
  const U = MI.util;
  const el = MI.el;

  const P = MI.pixelEditor = {};

  /* ----------------------------- utilidades de color ----------------------------- */
  function hexToRgb(hex) {
    const h = String(hex || '').replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function rgbToHex(r, g, b) {
    const c = v => U.clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
    return '#' + c(r) + c(g) + c(b);
  }
  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const d = max - min;
    let h = 0;
    if (d) {
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return { h, s: max ? d / max : 0, v: max };
  }
  function hsvToRgb(h, s, v) {
    const c = v * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = v - c;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
  }

  P.open = function (obj, animIndex, frameIndex, onClose) {
    if (!obj) return;
    const animations = MI.objectAnimations(obj);
    let animIdx = U.clamp(animIndex | 0, 0, 3);
    const frameSeed = U.clamp(frameIndex | 0, 0, 3);
    const paletteColors = MI.normalizePalette(obj.palette);
    obj.palette = paletteColors;
    const state = {
      anim: animIdx,
      frame: frameSeed,
      tool: 'pencil',
      color: 1,
      // Color de dibujo activo. Se guarda aparte de la paleta para no
      // recolorear los píxeles ya dibujados al cambiar de color.
      hex: paletteColors[1] || '#10131f',
      transparent: false,
      fillShape: false,
      changed: false,
      down: false,
      last: null,
      hover: null,
      shapeStart: null,
      shapeEnd: null,
      history: [],
      hIndex: -1,
      zoom: 24,
      showGrid: true
    };

    function anim() { return animations[animIdx] || animations[0]; }
    function frames() { return anim().frames; }
    function frameData(i) {
      const f = frames();
      return f[i] || (f[0] || MI.sprites.empty());
    }

    let grid = MI.sprites.gridFrom(frameData(state.frame));

    function currentData() {
      return MI.sprites.fromGrid(grid);
    }

    function applyGrid() {
      frames()[state.frame] = currentData();
      // La entrada superior del historial se creó antes del cambio; se
      // actualiza con el resultado para que «Rehacer» recupere el dibujo.
      if (state.hIndex >= 0 && state.history[state.hIndex]) {
        state.history[state.hIndex] = {
          anim: animIdx, frame: state.frame, data: frames()[state.frame]
        };
      }
      state.changed = true;
      redraw();
    }

    function pushHistory(allFrames) {
      state.history = state.history.slice(0, state.hIndex + 1);
      const entry = { anim: animIdx, frame: state.frame, data: frameData(state.frame) };
      // Las acciones que afectan a las 4 celdas guardan también el resto.
      if (allFrames) entry.frames = frames().slice();
      state.history.push(entry);
      if (state.history.length > 50) state.history.shift();
      state.hIndex = state.history.length - 1;
    }

    function restore(entry) {
      animIdx = entry.anim;
      state.anim = entry.anim;
      state.frame = entry.frame;
      if (entry.frames) {
        const f = frames();
        for (let i = 0; i < 4; i++) f[i] = entry.frames[i];
      } else {
        frames()[state.frame] = entry.data;
      }
      grid = MI.sprites.gridFrom(frames()[state.frame]);
      state.changed = true;
      syncAnims();
      syncFrames();
      redraw();
      updateThumbs();
    }

    function undo() {
      if (state.hIndex <= 0) return;
      const entry = state.history[state.hIndex];
      state.hIndex--;
      restore(state.history[state.hIndex]);
      MI.audio.sfx('tick');
    }
    function redo() {
      if (state.hIndex >= state.history.length - 1) return;
      state.hIndex++;
      restore(state.history[state.hIndex]);
      MI.audio.sfx('tick');
    }

    /* ----------------------------- DOM ----------------------------- */
    const canvas = el('canvas', { width: 16 * state.zoom, height: 16 * state.zoom, id: 'pixel-canvas' });
    const ctx = canvas.getContext('2d');

    const tools = [
      { id: 'pencil', icon: '✏️', name: 'Lápiz' },
      { id: 'eraser', icon: '🧽', name: 'Borrador' },
      { id: 'fill', icon: '🪣', name: 'Relleno' },
      { id: 'rect', icon: '▭', name: 'Cuadrado' },
      { id: 'ellipse', icon: '◯', name: 'Círculo' },
      { id: 'picker', icon: '💧', name: 'Cuentagotas' }
    ];
    const toolsWrap = el('div', { class: 'pixel-tools' });
    const toolBtns = {};
    tools.forEach(t => {
      const b = el('button', { class: 'pixel-tool' + (state.tool === t.id ? ' active' : ''), type: 'button', title: t.name, text: t.icon + ' ' + t.name });
      b.addEventListener('click', () => {
        state.tool = t.id;
        Object.keys(toolBtns).forEach(k => toolBtns[k].classList.toggle('active', k === t.id));
        canvas.style.cursor = t.id === 'picker' ? 'copy' : (t.id === 'fill' ? 'cell' : 'crosshair');
      });
      toolBtns[t.id] = b;
      toolsWrap.appendChild(b);
    });

    const fillShapeToggle = el('input', { type: 'checkbox', checked: state.fillShape });
    const fillShapeLabel = el('label', { class: 'pixel-grid-toggle', title: 'Dibujar el cuadrado o el círculo relleno' }, [
      fillShapeToggle,
      el('span', { text: 'Rellenar forma' })
    ]);
    fillShapeToggle.addEventListener('change', () => {
      state.fillShape = fillShapeToggle.checked;
      if (state.shapeStart && state.shapeEnd) redraw();
    });
    toolsWrap.appendChild(fillShapeLabel);

    // Solo se muestra la casilla transparente. Los colores se eligen con la
    // rueda/HEX y se asignan a casillas libres al dibujar, de modo que cambiar
    // de color nunca recolorea los píxeles que ya existen.
    const palette = el('div', { class: 'palette palette-transparent' });
    const transparentBtn = el('button', {
      type: 'button',
      class: 'transparent',
      title: 'Color transparente: borra el píxel'
    });
    transparentBtn.addEventListener('click', () => selectColor(0));
    palette.appendChild(transparentBtn);
    palette.appendChild(el('span', { class: 'palette-hint', text: 'Transparente' }));

    function refreshPalette() {
      transparentBtn.classList.toggle('active', !!state.transparent);
    }

    /* Rueda de color cuadrangular + selector HEX para el color activo. */
    const wheelCanvas = el('canvas', { width: 156, height: 112, class: 'pixel-wheel-canvas' });
    const wheelCtx = wheelCanvas.getContext('2d');
    const hueRange = el('input', {
      type: 'range', min: 0, max: 359, step: 1, value: '0',
      class: 'pixel-hue-range', title: 'Tono del color'
    });
    const hexInput = el('input', {
      type: 'text', class: 'input pixel-hex', maxlength: '7', spellcheck: 'false',
      value: paletteColors[1] || '#ffffff', title: 'Código HEX del color'
    });
    const colorPreview = el('span', { class: 'pixel-color-preview' });
    const wheelState = { h: 0, s: 1, v: 1 };
    let wheelDragging = false;

    function drawWheel() {
      const w = wheelCanvas.width, h = wheelCanvas.height;
      const img = wheelCtx.createImageData(w, h);
      for (let y = 0; y < h; y++) {
        const v = 1 - y / (h - 1);
        for (let x = 0; x < w; x++) {
          const s = x / (w - 1);
          const rgb = hsvToRgb(wheelState.h, s, v);
          const i = (y * w + x) * 4;
          img.data[i] = rgb[0];
          img.data[i + 1] = rgb[1];
          img.data[i + 2] = rgb[2];
          img.data[i + 3] = 255;
        }
      }
      wheelCtx.putImageData(img, 0, 0);
      const mx = wheelState.s * (w - 1);
      const my = (1 - wheelState.v) * (h - 1);
      wheelCtx.strokeStyle = '#10131f';
      wheelCtx.lineWidth = 3;
      wheelCtx.beginPath(); wheelCtx.arc(mx, my, 6, 0, Math.PI * 2); wheelCtx.stroke();
      wheelCtx.strokeStyle = '#ffffff';
      wheelCtx.lineWidth = 2;
      wheelCtx.beginPath(); wheelCtx.arc(mx, my, 6, 0, Math.PI * 2); wheelCtx.stroke();
    }

    function setDrawingHex(hex) {
      state.hex = hex;
      state.transparent = false;
      hexInput.value = hex;
      colorPreview.style.background = hex;
      refreshPalette();
    }

    function applyWheelColor() {
      const rgb = hsvToRgb(wheelState.h, wheelState.s, wheelState.v);
      const hex = rgbToHex(rgb[0], rgb[1], rgb[2]);
      setDrawingHex(hex);
      drawWheel();
      redraw();
    }

    function syncWheelToColor() {
      const hex = state.hex || paletteColors[1] || '#ffffff';
      const rgb = hexToRgb(hex) || [255, 255, 255];
      const hsv = rgbToHsv(rgb[0], rgb[1], rgb[2]);
      wheelState.h = hsv.h;
      wheelState.s = hsv.s;
      wheelState.v = hsv.v;
      hueRange.value = String(Math.round(hsv.h));
      hexInput.value = hex;
      colorPreview.style.background = hex;
      drawWheel();
    }

    /* Casillas (1-15) que ya usan alguna celda de cualquier animación. */
    function usedSlots() {
      const used = new Set();
      animations.forEach(a => {
        (a.frames || []).forEach(data => {
          const s = String(data || '');
          for (let i = 0; i < s.length; i++) {
            const v = parseInt(s[i], 16);
            if (v) used.add(v);
          }
        });
      });
      return used;
    }

    /* Devuelve la casilla del color indicado (reutiliza una libre si hace
       falta). Las casillas ocupadas nunca se modifican, así que cambiar de
       color no recolorea los píxeles ya dibujados. */
    function ensureSlotForColor(hex) {
      const target = String(hex || '').toLowerCase();
      for (let i = 1; i < 16; i++) {
        if ((paletteColors[i] || '').toLowerCase() === target) return i;
      }
      const used = usedSlots();
      for (let i = 15; i >= 1; i--) {
        if (!used.has(i)) {
          paletteColors[i] = target;
          obj.palette = paletteColors;
          state.changed = true;
          return i;
        }
      }
      return null;
    }

    function resolvePaint() {
      if (state.transparent) return 0;
      return ensureSlotForColor(state.hex);
    }

    function selectColor(idx) {
      idx = U.clamp(idx | 0, 0, 15);
      if (idx === 0 || !paletteColors[idx]) {
        state.transparent = true;
        state.color = 0;
      } else {
        state.transparent = false;
        state.color = idx;
        state.hex = paletteColors[idx];
        if (state.tool === 'eraser') {
          state.tool = 'pencil';
          Object.keys(toolBtns).forEach(k => toolBtns[k].classList.toggle('active', k === 'pencil'));
        }
      }
      refreshPalette();
      syncWheelToColor();
    }

    function pickWheelAt(e) {
      const r = wheelCanvas.getBoundingClientRect();
      const x = U.clamp((e.clientX - r.left) / r.width, 0, 1);
      const y = U.clamp((e.clientY - r.top) / r.height, 0, 1);
      wheelState.s = x;
      wheelState.v = 1 - y;
      applyWheelColor();
    }

    wheelCanvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      wheelDragging = true;
      try { wheelCanvas.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
      pickWheelAt(e);
    });
    wheelCanvas.addEventListener('pointermove', (e) => {
      if (!wheelDragging) return;
      e.preventDefault();
      pickWheelAt(e);
    });
    function stopWheel(e) {
      wheelDragging = false;
      try { wheelCanvas.releasePointerCapture(e.pointerId); } catch (err) { /* noop */ }
    }
    wheelCanvas.addEventListener('pointerup', stopWheel);
    wheelCanvas.addEventListener('pointercancel', stopWheel);
    wheelCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

    hueRange.addEventListener('input', () => {
      wheelState.h = Number(hueRange.value) || 0;
      applyWheelColor();
    });

    hexInput.addEventListener('input', () => {
      const v = hexInput.value.trim();
      if (!/^#?[0-9a-fA-F]{6}$/.test(v)) return;
      const hex = '#' + v.replace('#', '').toLowerCase();
      setDrawingHex(hex);
      const rgb = hexToRgb(hex);
      const hsv = rgbToHsv(rgb[0], rgb[1], rgb[2]);
      wheelState.h = hsv.h;
      wheelState.s = hsv.s;
      wheelState.v = hsv.v;
      hueRange.value = String(Math.round(hsv.h));
      drawWheel();
      redraw();
    });
    hexInput.addEventListener('change', syncWheelToColor);
    hexInput.addEventListener('blur', syncWheelToColor);

    const wheelWrap = el('div', { class: 'pixel-color-wheel' }, [
      wheelCanvas,
      hueRange,
      el('div', { class: 'pixel-hex-row' }, [colorPreview, hexInput]),
      el('p', { class: 'field-note', style: { margin: 0, fontSize: '9px', textAlign: 'center' }, text: 'Elige un color con la rueda o escribe un HEX. Se usará al pintar sin cambiar los píxeles ya dibujados.' })
    ]);

    const framesWrap = el('div', { class: 'pixel-frames' });
    const frameBtns = [];
    const frameCanvases = [];
    for (let i = 0; i < 4; i++) {
      const b = el('button', { class: 'pf' + (i === state.frame ? ' active' : ''), type: 'button', title: 'Celda ' + (i + 1) });
      const c = el('canvas', { width: 16, height: 16 });
      b.appendChild(c);
      b.addEventListener('click', () => {
        state.frame = i;
        grid = MI.sprites.gridFrom(frameData(i));
        syncFrames();
        redraw();
        updateThumbs();
      });
      frameBtns.push(b);
      frameCanvases.push(c);
      framesWrap.appendChild(b);
    }

    const animsWrap = el('div', { class: 'pixel-anims' });
    const animBtns = [];
    animations.forEach((a, i) => {
      const b = el('button', { class: 'pf anim-name' + (i === animIdx ? ' active' : ''), type: 'button', title: a.name, text: a.name });
      b.addEventListener('click', () => {
        animIdx = i;
        state.anim = i;
        state.frame = 0;
        grid = MI.sprites.gridFrom(frameData(0));
        syncAnims();
        syncFrames();
        redraw();
        updateThumbs();
      });
      animBtns.push(b);
      animsWrap.appendChild(b);
    });
    const framesLabel = el('div', { class: 'micro-label', text: 'Celdas de «' + anim().name + '»' });

    const shapesWrap = el('div', { class: 'shape-list' });
    MI.sprites.keys().forEach(key => {
      const b = el('button', { type: 'button', title: MI.sprites.DISPLAY_NAMES[key] || key });
      const c = el('canvas', { width: 16, height: 16 });
      MI.sprites.thumb(c, MI.sprites.preset(key), paletteColors);
      b.appendChild(c);
      b.addEventListener('click', () => {
        pushHistory();
        grid = MI.sprites.gridFrom(MI.sprites.preset(key));
        applyGrid();
        updateThumbs();
      });
      shapesWrap.appendChild(b);
    });

    const undoBtn = el('button', { class: 'pixel-tool', type: 'button', text: '↶ Deshacer' });
    undoBtn.addEventListener('click', undo);
    const redoBtn = el('button', { class: 'pixel-tool', type: 'button', text: '↷ Rehacer' });
    redoBtn.addEventListener('click', redo);

    const nudgeWrap = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '4px' } });
    [
      ['', '↑', ''],
      ['←', '', '→'],
      ['', '↓', '']
    ].forEach(row => row.forEach(dir => {
      if (!dir) { nudgeWrap.appendChild(el('span')); return; }
      const b = el('button', { class: 'pixel-tool', type: 'button', text: dir, title: 'Mover el dibujo ' + dir });
      b.addEventListener('click', () => {
        pushHistory();
        const dx = dir === '←' ? -1 : (dir === '→' ? 1 : 0);
        const dy = dir === '↑' ? -1 : (dir === '↓' ? 1 : 0);
        const next = new Uint8Array(256);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
          const v = grid[y * 16 + x];
          if (!v) continue;
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && nx < 16 && ny >= 0 && ny < 16) next[ny * 16 + nx] = v;
        }
        grid = next;
        applyGrid();
        updateThumbs();
      });
      nudgeWrap.appendChild(b);
    }));

    /* ----------------------------- zoom / cuadrícula ----------------------------- */
    const zoomLabel = el('span', { class: 'pixel-zoom-label', text: state.zoom + ' px' });
    const zoomOut = el('button', { class: 'pixel-tool', type: 'button', text: '－', title: 'Reducir zoom' });
    const zoomIn = el('button', { class: 'pixel-tool', type: 'button', text: '＋', title: 'Aumentar zoom' });
    const zoomRange = el('input', {
      type: 'range', min: 8, max: 32, step: 2, value: String(state.zoom),
      class: 'pixel-zoom-range', title: 'Zoom del lienzo'
    });
    const gridToggle = el('input', { type: 'checkbox', checked: state.showGrid });
    const gridLabel = el('label', { class: 'pixel-grid-toggle' }, [
      gridToggle,
      el('span', { text: 'Cuadrícula' })
    ]);

    function setZoom(z) {
      state.zoom = U.clamp(Math.round(z / 2) * 2, 8, 32);
      zoomRange.value = String(state.zoom);
      zoomLabel.textContent = state.zoom + ' px';
      canvas.width = 16 * state.zoom;
      canvas.height = 16 * state.zoom;
      canvas.style.width = (16 * state.zoom) + 'px';
      canvas.style.height = (16 * state.zoom) + 'px';
      redraw();
    }
    zoomOut.addEventListener('click', () => setZoom(state.zoom - 2));
    zoomIn.addEventListener('click', () => setZoom(state.zoom + 2));
    zoomRange.addEventListener('input', () => setZoom(Number(zoomRange.value)));
    gridToggle.addEventListener('change', () => { state.showGrid = gridToggle.checked; redraw(); });

    const zoomWrap = el('div', { class: 'pixel-zoom-bar' }, [
      el('span', { class: 'micro-label', style: { margin: 0 }, text: 'Zoom' }),
      zoomOut,
      zoomRange,
      zoomIn,
      zoomLabel,
      gridLabel
    ]);

    const side = el('div', { class: 'pixel-side' }, [
      el('div', {}, [
        el('div', { class: 'micro-label', text: 'Animación' }),
        animsWrap
      ]),
      el('div', {}, [
        framesLabel,
        framesWrap
      ]),
      el('div', {}, [
        el('div', { class: 'micro-label', text: 'Rueda de color' }),
        wheelWrap
      ]),
      el('div', {}, [
        el('div', { class: 'micro-label', text: 'Color transparente' }),
        palette
      ]),
      el('div', {}, [
        el('div', { class: 'micro-label', text: 'Deshacer' }),
        el('div', { class: 'pixel-tools' }, [undoBtn, redoBtn])
      ]),
      el('div', {}, [
        el('div', { class: 'micro-label', text: 'Mover dibujo' }),
        nudgeWrap
      ]),
      el('div', {}, [
        el('div', { class: 'micro-label', text: 'Insertar sprite' }),
        shapesWrap
      ])
    ]);

    const left = el('div', { class: 'pixel-canvas-wrap' }, [
      el('div', { class: 'pixel-canvas-shell' }, canvas),
      zoomWrap,
      toolsWrap,
      el('p', { class: 'field-note', style: { textAlign: 'center', margin: 0 }, text: 'Lienzo de 16×16. Usa el zoom para editar con precisión y desactiva la cuadrícula si prefieres ver el dibujo limpio.' })
    ]);

    const body = el('div', { class: 'pixel-editor' }, [left, side]);

    MI.modal.open({
      title: 'Editor de píxeles · ' + obj.name + ' · ' + anim().name,
      wide: true,
      dismissible: true,
      body,
      footer: [
        {
          label: 'Copiar a las 4', className: 'btn-paper', close: false,
          onClick: () => {
            pushHistory(true);
            const data = frameData(state.frame);
            const f = frames();
            for (let i = 0; i < 4; i++) f[i] = data;
            // «Copiar a las 4» afecta a todas las celdas: se guarda el estado
            // posterior como una entrada nueva para poder deshacerlo entero.
            state.history.push({ anim: animIdx, frame: state.frame, data, frames: f.slice() });
            state.hIndex = state.history.length - 1;
            state.changed = true;
            syncFrames();
            redraw();
            updateThumbs();
            MI.toast('Celda copiada a las 4 posiciones', 'ok');
          }
        },
        {
          label: 'Limpiar celda', className: 'btn-danger', close: false,
          onClick: () => {
            pushHistory();
            grid = new Uint8Array(256);
            applyGrid();
            updateThumbs();
          }
        },
        { label: 'Hecho ✓', className: 'btn-lime', onClick: () => {} }
      ],
      onClose: () => {
        if (onClose) onClose(state.changed);
      }
    });

    function syncAnims() {
      animBtns.forEach((b, i) => b.classList.toggle('active', i === animIdx));
      framesLabel.textContent = 'Celdas de «' + anim().name + '»';
    }

    function syncFrames() {
      frameBtns.forEach((b, i) => b.classList.toggle('active', i === state.frame));
    }

    function updateThumbs() {
      for (let i = 0; i < 4; i++) {
        MI.sprites.thumb(frameCanvases[i], frameData(i), paletteColors);
      }
    }

    function isShapeTool() {
      return state.tool === 'rect' || state.tool === 'ellipse';
    }

    function shapeCells(start, end, type, fill) {
      const x0 = Math.min(start.x, end.x), x1 = Math.max(start.x, end.x);
      const y0 = Math.min(start.y, end.y), y1 = Math.max(start.y, end.y);
      const cells = [];
      if (type === 'rect') {
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            if (fill || x === x0 || x === x1 || y === y0 || y === y1) cells.push([x, y]);
          }
        }
        return cells;
      }
      // Elipse inscrita en el rectángulo que forma el arrastre.
      const cx = (x0 + x1 + 1) / 2;
      const cy = (y0 + y1 + 1) / 2;
      const rx = (x1 - x0 + 1) / 2;
      const ry = (y1 - y0 + 1) / 2;
      if (rx < 1 || ry < 1) {
        // Arrastres muy finos: se dibujan como una línea o un punto.
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) cells.push([x, y]);
        return cells;
      }
      const inside = (x, y) => {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        return dx * dx + dy * dy <= 1.0001;
      };
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (!inside(x, y)) continue;
          if (fill) { cells.push([x, y]); continue; }
          if (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) {
            cells.push([x, y]);
          }
        }
      }
      return cells;
    }

    function drawShapePreview(PX) {
      if (!state.down || !state.shapeStart || !state.shapeEnd) return;
      const cells = shapeCells(state.shapeStart, state.shapeEnd, state.tool, state.fillShape);
      ctx.fillStyle = state.color === 0
        ? 'rgba(255,255,255,.22)'
        : (paletteColors[state.color] || state.hex || '#ffffff');
      cells.forEach(([x, y]) => ctx.fillRect(x * PX, y * PX, PX, PX));
      const x0 = Math.min(state.shapeStart.x, state.shapeEnd.x);
      const x1 = Math.max(state.shapeStart.x, state.shapeEnd.x);
      const y0 = Math.min(state.shapeStart.y, state.shapeEnd.y);
      const y1 = Math.max(state.shapeStart.y, state.shapeEnd.y);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,.9)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(x0 * PX + 1, y0 * PX + 1, (x1 - x0 + 1) * PX - 2, (y1 - y0 + 1) * PX - 2);
      ctx.setLineDash([]);
      ctx.restore();
    }

    function redraw() {
      const PX = state.zoom;
      const SIZE = 16 * PX;
      if (canvas.width !== SIZE) {
        canvas.width = SIZE;
        canvas.height = SIZE;
        canvas.style.width = SIZE + 'px';
        canvas.style.height = SIZE + 'px';
      }
      ctx.clearRect(0, 0, SIZE, SIZE);

      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          ctx.fillStyle = state.showGrid
            ? (((x + y) % 2 === 0) ? '#232c4a' : '#1b2440')
            : '#1b2440';
          ctx.fillRect(x * PX, y * PX, PX, PX);
        }
      }
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const v = grid[y * 16 + x];
          if (!v) continue;
          ctx.fillStyle = paletteColors[v] || '#ffffff';
          ctx.fillRect(x * PX, y * PX, PX, PX);
        }
      }
      drawShapePreview(PX);
      if (state.showGrid) {
        ctx.strokeStyle = 'rgba(255,255,255,.09)';
        ctx.lineWidth = 1;
        for (let i = 0; i <= 16; i++) {
          ctx.beginPath(); ctx.moveTo(i * PX + 0.5, 0); ctx.lineTo(i * PX + 0.5, SIZE); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, i * PX + 0.5); ctx.lineTo(SIZE, i * PX + 0.5); ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(79,209,255,.26)';
        for (let i = 0; i <= 16; i += 4) {
          ctx.beginPath(); ctx.moveTo(i * PX + 0.5, 0); ctx.lineTo(i * PX + 0.5, SIZE); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, i * PX + 0.5); ctx.lineTo(SIZE, i * PX + 0.5); ctx.stroke();
        }
      }
      if (state.hover) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.strokeRect(state.hover.x * PX + 1, state.hover.y * PX + 1, PX - 2, PX - 2);
      }
    }

    function cellAt(e) {
      const r = canvas.getBoundingClientRect();
      const x = Math.floor((e.clientX - r.left) / r.width * 16);
      const y = Math.floor((e.clientY - r.top) / r.height * 16);
      if (x < 0 || x > 15 || y < 0 || y > 15) return null;
      return { x, y };
    }

    function putCell(x, y, v) {
      const i = y * 16 + x;
      if (grid[i] === v) return false;
      grid[i] = v;
      return true;
    }

    function lineTo(cx, cy) {
      if (!state.last) return putCell(cx, cy, state.tool === 'eraser' ? 0 : state.color);
      let x0 = state.last.x, y0 = state.last.y;
      const x1 = cx, y1 = cy;
      const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
      const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
      let err = dx + dy;
      for (let guard = 0; guard < 40; guard++) {
        putCell(x0, y0, state.tool === 'eraser' ? 0 : state.color);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
      }
      state.last = { x: cx, y: cy };
      return true;
    }

    function floodFill(sx, sy, value) {
      const target = grid[sy * 16 + sx];
      if (target === value) return false;
      const stack = [[sx, sy]];
      let touched = false;
      while (stack.length) {
        const [x, y] = stack.pop();
        if (x < 0 || x > 15 || y < 0 || y > 15) continue;
        if (grid[y * 16 + x] !== target) continue;
        grid[y * 16 + x] = value;
        touched = true;
        stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
      }
      return touched;
    }

    canvas.addEventListener('pointerdown', (e) => {
      if (e.button != null && e.button !== 0) return;
      e.preventDefault();
      const c = cellAt(e);
      if (!c) return;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignora */ }

      if (state.tool === 'picker') {
        const v = grid[c.y * 16 + c.x];
        selectColor(v);
        state.tool = 'pencil';
        Object.keys(toolBtns).forEach(k => toolBtns[k].classList.toggle('active', k === 'pencil'));
        return;
      }

      // Resuelve la casilla de color del trazo; si no hay ninguna libre,
      // se avisa en lugar de recolorear píxeles existentes.
      if (state.tool === 'eraser') {
        state.color = 0;
      } else {
        const value = resolvePaint();
        if (value == null) {
          MI.toast('Este objeto ya usa 15 colores. Borra algunos píxeles para poder usar otro color.', 'err');
          return;
        }
        state.color = value;
      }

      pushHistory();
      state.down = true;
      state.last = null;
      if (state.tool === 'fill') {
        const val = state.color;
        if (floodFill(c.x, c.y, val)) applyGrid();
        else historyNoop();
      } else if (isShapeTool()) {
        state.shapeStart = { x: c.x, y: c.y };
        state.shapeEnd = { x: c.x, y: c.y };
        redraw();
      } else {
        lineTo(c.x, c.y);
        state.last = { x: c.x, y: c.y };
        applyGrid();
      }
      updateThumbs();
    });

    function historyNoop() {
      state.history.pop();
      state.hIndex = state.history.length - 1;
    }

    function commitShape() {
      if (!state.shapeStart || !state.shapeEnd) {
        state.shapeStart = null;
        state.shapeEnd = null;
        return;
      }
      const cells = shapeCells(state.shapeStart, state.shapeEnd, state.tool, state.fillShape);
      let touched = false;
      for (const [x, y] of cells) {
        if (putCell(x, y, state.color)) touched = true;
      }
      state.shapeStart = null;
      state.shapeEnd = null;
      if (touched) applyGrid();
      else historyNoop();
      updateThumbs();
      redraw();
    }

    canvas.addEventListener('pointermove', (e) => {
      const c = cellAt(e);
      if (!c) { if (state.hover) { state.hover = null; redraw(); } return; }
      state.hover = c;
      if (state.down && isShapeTool()) {
        state.shapeEnd = c;
        redraw();
      } else if (state.down && (state.tool === 'pencil' || state.tool === 'eraser')) {
        lineTo(c.x, c.y);
        applyGrid();
      } else {
        redraw();
      }
    });

    function stopPaint(e, commit) {
      if (state.down && isShapeTool()) {
        if (commit) commitShape();
        else {
          state.shapeStart = null;
          state.shapeEnd = null;
          historyNoop();
          redraw();
        }
      }
      state.down = false;
      state.last = null;
      try { canvas.releasePointerCapture(e.pointerId); } catch (err) { /* noop */ }
      updateThumbs();
    }
    canvas.addEventListener('pointerup', (e) => stopPaint(e, true));
    canvas.addEventListener('pointercancel', (e) => stopPaint(e, false));
    canvas.addEventListener('pointerleave', () => {
      state.hover = null;
      redraw();
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // pintar con clic derecho = borrar
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button === 2) {
        const c = cellAt(e);
        if (!c) return;
        pushHistory();
        grid[c.y * 16 + c.x] = 0;
        applyGrid();
        updateThumbs();
      }
    });

    pushHistory();
    syncAnims();
    syncFrames();
    updateThumbs();
    syncWheelToColor();
    setZoom(state.zoom);
  };

  /* ============================================================
     Editor de fondo dibujado. Reutiliza las mismas herramientas que el
     editor de píxeles, pero sobre un único lienzo 32×18 (16:9).
     ============================================================ */
  P.createBackgroundEditor = function (bg, opts) {
    opts = opts || {};
    bg = bg || {};
    const src = bg && bg.pixel;
    const W = src && Number.isFinite(Number(src.w)) ? U.clamp(Math.round(src.w), 8, 64) : 32;
    const H = src && Number.isFinite(Number(src.h)) ? U.clamp(Math.round(src.h), 8, 64) : 18;
    const paletteColors = MI.normalizePalette(src && src.palette);
    const grid = new Uint8Array(W * H);
    if (src && typeof src.data === 'string' && src.data.length === W * H) {
      for (let i = 0; i < W * H; i++) {
        const v = parseInt(src.data[i] || '0', 16);
        grid[i] = v >= 0 && v < 16 ? v : 0;
      }
    }

    const state = {
      tool: 'pencil',
      color: 1,
      hex: paletteColors[1] || '#10131f',
      transparent: false,
      fillShape: false,
      changed: false,
      down: false,
      last: null,
      hover: null,
      shapeStart: null,
      shapeEnd: null,
      history: [],
      hIndex: -1,
      zoom: W > 24 ? 14 : 20,
      showGrid: true
    };

    function serialize() {
      let s = '';
      for (let i = 0; i < grid.length; i++) s += (grid[i] & 15).toString(16);
      return s;
    }

    function syncBg() {
      state.changed = true;
      bg.pixel = { w: W, h: H, data: serialize(), palette: paletteColors.slice() };
      // El historial guarda primero el estado anterior al cambio; ahora que el
      // cambio ya está aplicado, actualiza esa misma entrada con el resultado
      // para que «Rehacer» recupere el dibujo y no el estado previo.
      if (state.hIndex >= 0 && state.history[state.hIndex]) {
        state.history[state.hIndex] = { data: bg.pixel.data, palette: bg.pixel.palette.slice() };
      }
      if (opts.onChange) opts.onChange(state.changed);
    }

    function commitBg() {
      if (opts.onCommit) opts.onCommit();
    }

    function pushHistory() {
      state.history = state.history.slice(0, state.hIndex + 1);
      state.history.push({ data: serialize(), palette: paletteColors.slice() });
      if (state.history.length > 50) state.history.shift();
      state.hIndex = state.history.length - 1;
      updateUndoButtons();
    }

    function restore(entry) {
      for (let i = 0; i < grid.length; i++) grid[i] = parseInt(entry.data[i] || '0', 16) || 0;
      for (let i = 0; i < 16; i++) paletteColors[i] = entry.palette[i];
      syncBg();
      redraw();
      refreshPalette();
      syncWheelToColor();
    }

    function undo() {
      if (state.hIndex <= 0) return;
      state.hIndex--;
      restore(state.history[state.hIndex]);
      updateUndoButtons();
      commitBg();
      MI.audio.sfx('tick');
    }
    function redo() {
      if (state.hIndex >= state.history.length - 1) return;
      state.hIndex++;
      restore(state.history[state.hIndex]);
      updateUndoButtons();
      commitBg();
      MI.audio.sfx('tick');
    }
    function historyNoop() {
      state.history.pop();
      state.hIndex = state.history.length - 1;
      updateUndoButtons();
    }

    /* ----------------------------- DOM ----------------------------- */
    const canvas = el('canvas', {
      width: W * state.zoom,
      height: H * state.zoom,
      class: 'bg-pixel-canvas'
    });
    const ctx = canvas.getContext('2d');

    const tools = [
      { id: 'pencil', icon: '✏️', name: 'Lápiz' },
      { id: 'eraser', icon: '🧽', name: 'Borrador' },
      { id: 'fill', icon: '🪣', name: 'Relleno' },
      { id: 'rect', icon: '▭', name: 'Cuadrado' },
      { id: 'ellipse', icon: '◯', name: 'Círculo' },
      { id: 'picker', icon: '💧', name: 'Cuentagotas' }
    ];
    const toolsWrap = el('div', { class: 'pixel-tools' });
    const toolBtns = {};
    tools.forEach(t => {
      const b = el('button', { class: 'pixel-tool' + (state.tool === t.id ? ' active' : ''), type: 'button', title: t.name, text: t.icon + ' ' + t.name });
      b.addEventListener('click', () => {
        state.tool = t.id;
        Object.keys(toolBtns).forEach(k => toolBtns[k].classList.toggle('active', k === t.id));
        canvas.style.cursor = t.id === 'picker' ? 'copy' : (t.id === 'fill' ? 'cell' : 'crosshair');
      });
      toolBtns[t.id] = b;
      toolsWrap.appendChild(b);
    });

    const fillShapeToggle = el('input', { type: 'checkbox', checked: state.fillShape });
    const fillShapeLabel = el('label', { class: 'pixel-grid-toggle', title: 'Dibujar el cuadrado o el círculo relleno' }, [
      fillShapeToggle,
      el('span', { text: 'Rellenar forma' })
    ]);
    fillShapeToggle.addEventListener('change', () => {
      state.fillShape = fillShapeToggle.checked;
      if (state.shapeStart && state.shapeEnd) redraw();
    });
    toolsWrap.appendChild(fillShapeLabel);

    const palette = el('div', { class: 'palette palette-transparent' });
    const transparentBtn = el('button', {
      type: 'button',
      class: 'transparent',
      title: 'Color transparente: deja ver el color base del fondo'
    });
    transparentBtn.addEventListener('click', () => selectColor(0));
    palette.appendChild(transparentBtn);
    palette.appendChild(el('span', { class: 'palette-hint', text: 'Transparente' }));

    function refreshPalette() {
      transparentBtn.classList.toggle('active', !!state.transparent);
    }

    /* Rueda de color + HEX, igual que en el editor de píxeles. */
    const wheelCanvas = el('canvas', { width: 156, height: 112, class: 'pixel-wheel-canvas' });
    const wheelCtx = wheelCanvas.getContext('2d');
    const hueRange = el('input', {
      type: 'range', min: 0, max: 359, step: 1, value: '0',
      class: 'pixel-hue-range', title: 'Tono del color'
    });
    const hexInput = el('input', {
      type: 'text', class: 'input pixel-hex', maxlength: '7', spellcheck: 'false',
      value: paletteColors[1] || '#ffffff', title: 'Código HEX del color'
    });
    const colorPreview = el('span', { class: 'pixel-color-preview' });
    const wheelState = { h: 0, s: 1, v: 1 };
    let wheelDragging = false;

    function drawWheel() {
      const w = wheelCanvas.width, h = wheelCanvas.height;
      const img = wheelCtx.createImageData(w, h);
      for (let y = 0; y < h; y++) {
        const v = 1 - y / (h - 1);
        for (let x = 0; x < w; x++) {
          const s = x / (w - 1);
          const rgb = hsvToRgb(wheelState.h, s, v);
          const i = (y * w + x) * 4;
          img.data[i] = rgb[0];
          img.data[i + 1] = rgb[1];
          img.data[i + 2] = rgb[2];
          img.data[i + 3] = 255;
        }
      }
      wheelCtx.putImageData(img, 0, 0);
      const mx = wheelState.s * (w - 1);
      const my = (1 - wheelState.v) * (h - 1);
      wheelCtx.strokeStyle = '#10131f';
      wheelCtx.lineWidth = 3;
      wheelCtx.beginPath(); wheelCtx.arc(mx, my, 6, 0, Math.PI * 2); wheelCtx.stroke();
      wheelCtx.strokeStyle = '#ffffff';
      wheelCtx.lineWidth = 2;
      wheelCtx.beginPath(); wheelCtx.arc(mx, my, 6, 0, Math.PI * 2); wheelCtx.stroke();
    }

    function setDrawingHex(hex) {
      state.hex = hex;
      state.transparent = false;
      hexInput.value = hex;
      colorPreview.style.background = hex;
      refreshPalette();
    }

    function applyWheelColor() {
      const rgb = hsvToRgb(wheelState.h, wheelState.s, wheelState.v);
      const hex = rgbToHex(rgb[0], rgb[1], rgb[2]);
      setDrawingHex(hex);
      drawWheel();
      redraw();
    }

    function syncWheelToColor() {
      const hex = state.hex || paletteColors[1] || '#ffffff';
      const rgb = hexToRgb(hex) || [255, 255, 255];
      const hsv = rgbToHsv(rgb[0], rgb[1], rgb[2]);
      wheelState.h = hsv.h;
      wheelState.s = hsv.s;
      wheelState.v = hsv.v;
      hueRange.value = String(Math.round(hsv.h));
      hexInput.value = hex;
      colorPreview.style.background = hex;
      drawWheel();
    }

    function usedSlots() {
      const used = new Set();
      for (let i = 0; i < grid.length; i++) if (grid[i]) used.add(grid[i]);
      return used;
    }

    function ensureSlotForColor(hex) {
      const target = String(hex || '').toLowerCase();
      for (let i = 1; i < 16; i++) {
        if ((paletteColors[i] || '').toLowerCase() === target) return i;
      }
      const used = usedSlots();
      for (let i = 15; i >= 1; i--) {
        if (!used.has(i)) {
          paletteColors[i] = target;
          state.changed = true;
          return i;
        }
      }
      return null;
    }

    function resolvePaint() {
      if (state.transparent) return 0;
      return ensureSlotForColor(state.hex);
    }

    function selectColor(idx) {
      idx = U.clamp(idx | 0, 0, 15);
      if (idx === 0 || !paletteColors[idx]) {
        state.transparent = true;
        state.color = 0;
      } else {
        state.transparent = false;
        state.color = idx;
        state.hex = paletteColors[idx];
        if (state.tool === 'eraser') {
          state.tool = 'pencil';
          Object.keys(toolBtns).forEach(k => toolBtns[k].classList.toggle('active', k === 'pencil'));
        }
      }
      refreshPalette();
      syncWheelToColor();
    }

    function pickWheelAt(e) {
      const r = wheelCanvas.getBoundingClientRect();
      const x = U.clamp((e.clientX - r.left) / r.width, 0, 1);
      const y = U.clamp((e.clientY - r.top) / r.height, 0, 1);
      wheelState.s = x;
      wheelState.v = 1 - y;
      applyWheelColor();
    }

    wheelCanvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      wheelDragging = true;
      try { wheelCanvas.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
      pickWheelAt(e);
    });
    wheelCanvas.addEventListener('pointermove', (e) => {
      if (!wheelDragging) return;
      e.preventDefault();
      pickWheelAt(e);
    });
    function stopWheel(e) {
      wheelDragging = false;
      try { wheelCanvas.releasePointerCapture(e.pointerId); } catch (err) { /* noop */ }
    }
    wheelCanvas.addEventListener('pointerup', stopWheel);
    wheelCanvas.addEventListener('pointercancel', stopWheel);
    wheelCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

    hueRange.addEventListener('input', () => {
      wheelState.h = Number(hueRange.value) || 0;
      applyWheelColor();
    });

    hexInput.addEventListener('input', () => {
      const v = hexInput.value.trim();
      if (!/^#?[0-9a-fA-F]{6}$/.test(v)) return;
      const hex = '#' + v.replace('#', '').toLowerCase();
      setDrawingHex(hex);
      const rgb = hexToRgb(hex);
      const hsv = rgbToHsv(rgb[0], rgb[1], rgb[2]);
      wheelState.h = hsv.h;
      wheelState.s = hsv.s;
      wheelState.v = hsv.v;
      hueRange.value = String(Math.round(hsv.h));
      drawWheel();
      redraw();
    });
    hexInput.addEventListener('change', syncWheelToColor);
    hexInput.addEventListener('blur', syncWheelToColor);

    const wheelWrap = el('div', { class: 'pixel-color-wheel' }, [
      wheelCanvas,
      hueRange,
      el('div', { class: 'pixel-hex-row' }, [colorPreview, hexInput]),
      el('p', { class: 'field-note', style: { margin: 0, fontSize: '9px', textAlign: 'center' }, text: 'Elige un color con la rueda o escribe un HEX. Se asigna a una casilla libre sin cambiar los píxeles ya dibujados.' })
    ]);

    const undoBtn = el('button', { class: 'pixel-tool', type: 'button', text: '↶ Deshacer' });
    undoBtn.addEventListener('click', undo);
    const redoBtn = el('button', { class: 'pixel-tool', type: 'button', text: '↷ Rehacer' });
    redoBtn.addEventListener('click', redo);

    const nudgeWrap = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '4px' } });
    [
      ['', '↑', ''],
      ['←', '', '→'],
      ['', '↓', '']
    ].forEach(row => row.forEach(dir => {
      if (!dir) { nudgeWrap.appendChild(el('span')); return; }
      const b = el('button', { class: 'pixel-tool', type: 'button', text: dir, title: 'Mover el dibujo ' + dir });
      b.addEventListener('click', () => {
        pushHistory();
        const dx = dir === '←' ? -1 : (dir === '→' ? 1 : 0);
        const dy = dir === '↑' ? -1 : (dir === '↓' ? 1 : 0);
        const next = new Uint8Array(W * H);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const v = grid[y * W + x];
          if (!v) continue;
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && nx < W && ny >= 0 && ny < H) next[ny * W + nx] = v;
        }
        grid.set(next);
        syncBg();
        redraw();
        commitBg();
      });
      nudgeWrap.appendChild(b);
    }));

    /* ----------------------------- zoom / cuadrícula ----------------------------- */
    const zoomLabel = el('span', { class: 'pixel-zoom-label', text: state.zoom + ' px' });
    const zoomOut = el('button', { class: 'pixel-tool', type: 'button', text: '－', title: 'Reducir zoom' });
    const zoomIn = el('button', { class: 'pixel-tool', type: 'button', text: '＋', title: 'Aumentar zoom' });
    const zoomRange = el('input', {
      type: 'range', min: 6, max: 24, step: 2, value: String(state.zoom),
      class: 'pixel-zoom-range', title: 'Zoom del lienzo'
    });
    const gridToggle = el('input', { type: 'checkbox', checked: state.showGrid });
    const gridLabel = el('label', { class: 'pixel-grid-toggle' }, [
      gridToggle,
      el('span', { text: 'Cuadrícula' })
    ]);

    function setZoom(z) {
      state.zoom = U.clamp(Math.round(z / 2) * 2, 6, 24);
      zoomRange.value = String(state.zoom);
      zoomLabel.textContent = state.zoom + ' px';
      canvas.width = W * state.zoom;
      canvas.height = H * state.zoom;
      canvas.style.width = (W * state.zoom) + 'px';
      canvas.style.height = 'auto';
      redraw();
    }
    zoomOut.addEventListener('click', () => setZoom(state.zoom - 2));
    zoomIn.addEventListener('click', () => setZoom(state.zoom + 2));
    zoomRange.addEventListener('input', () => setZoom(Number(zoomRange.value)));
    gridToggle.addEventListener('change', () => { state.showGrid = gridToggle.checked; redraw(); });

    const zoomWrap = el('div', { class: 'pixel-zoom-bar' }, [
      el('span', { class: 'micro-label', style: { margin: 0 }, text: 'Zoom' }),
      zoomOut,
      zoomRange,
      zoomIn,
      zoomLabel,
      gridLabel
    ]);

    /* ----------------------------- dibujo ----------------------------- */
    function isShapeTool() {
      return state.tool === 'rect' || state.tool === 'ellipse';
    }

    function shapeCells(start, end, type, fill) {
      const x0 = Math.min(start.x, end.x), x1 = Math.max(start.x, end.x);
      const y0 = Math.min(start.y, end.y), y1 = Math.max(start.y, end.y);
      const cells = [];
      if (type === 'rect') {
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            if (fill || x === x0 || x === x1 || y === y0 || y === y1) cells.push([x, y]);
          }
        }
        return cells;
      }
      const cx = (x0 + x1 + 1) / 2;
      const cy = (y0 + y1 + 1) / 2;
      const rx = (x1 - x0 + 1) / 2;
      const ry = (y1 - y0 + 1) / 2;
      if (rx < 1 || ry < 1) {
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) cells.push([x, y]);
        return cells;
      }
      const inside = (x, y) => {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        return dx * dx + dy * dy <= 1.0001;
      };
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (!inside(x, y)) continue;
          if (fill) { cells.push([x, y]); continue; }
          if (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) {
            cells.push([x, y]);
          }
        }
      }
      return cells;
    }

    function drawShapePreview(PX) {
      if (!state.down || !state.shapeStart || !state.shapeEnd) return;
      const cells = shapeCells(state.shapeStart, state.shapeEnd, state.tool, state.fillShape);
      ctx.fillStyle = state.color === 0
        ? 'rgba(255,255,255,.22)'
        : (paletteColors[state.color] || state.hex || '#ffffff');
      cells.forEach(([x, y]) => ctx.fillRect(x * PX, y * PX, PX, PX));
      const x0 = Math.min(state.shapeStart.x, state.shapeEnd.x);
      const x1 = Math.max(state.shapeStart.x, state.shapeEnd.x);
      const y0 = Math.min(state.shapeStart.y, state.shapeEnd.y);
      const y1 = Math.max(state.shapeStart.y, state.shapeEnd.y);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,.9)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(x0 * PX + 1, y0 * PX + 1, (x1 - x0 + 1) * PX - 2, (y1 - y0 + 1) * PX - 2);
      ctx.setLineDash([]);
      ctx.restore();
    }

    function redraw() {
      const PX = state.zoom;
      const SW = W * PX, SH = H * PX;
      if (canvas.width !== SW || canvas.height !== SH) {
        canvas.width = SW;
        canvas.height = SH;
        canvas.style.width = SW + 'px';
        canvas.style.height = SH + 'px';
      }
      ctx.clearRect(0, 0, SW, SH);
      ctx.fillStyle = (bg && /^#[0-9a-fA-F]{6}$/.test(bg.color || '')) ? bg.color : '#101a36';
      ctx.fillRect(0, 0, SW, SH);

      // Damero tenue para distinguir los píxeles transparentes del color base.
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if ((x + y) % 2 === 0) {
            ctx.fillStyle = 'rgba(255,255,255,.055)';
            ctx.fillRect(x * PX, y * PX, PX, PX);
          }
        }
      }
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const v = grid[y * W + x];
          if (!v) continue;
          ctx.fillStyle = paletteColors[v] || '#ffffff';
          ctx.fillRect(x * PX, y * PX, PX, PX);
        }
      }
      drawShapePreview(PX);
      if (state.showGrid) {
        ctx.strokeStyle = 'rgba(255,255,255,.10)';
        ctx.lineWidth = 1;
        for (let i = 0; i <= W; i++) {
          ctx.beginPath(); ctx.moveTo(i * PX + 0.5, 0); ctx.lineTo(i * PX + 0.5, SH); ctx.stroke();
        }
        for (let i = 0; i <= H; i++) {
          ctx.beginPath(); ctx.moveTo(0, i * PX + 0.5); ctx.lineTo(SW, i * PX + 0.5); ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(79,209,255,.30)';
        for (let i = 0; i <= W; i += 4) {
          ctx.beginPath(); ctx.moveTo(i * PX + 0.5, 0); ctx.lineTo(i * PX + 0.5, SH); ctx.stroke();
        }
        for (let i = 0; i <= H; i += 3) {
          ctx.beginPath(); ctx.moveTo(0, i * PX + 0.5); ctx.lineTo(SW, i * PX + 0.5); ctx.stroke();
        }
      }
      if (state.hover) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.strokeRect(state.hover.x * PX + 1, state.hover.y * PX + 1, PX - 2, PX - 2);
      }
    }

    function cellAt(e) {
      const r = canvas.getBoundingClientRect();
      const x = Math.floor((e.clientX - r.left) / r.width * W);
      const y = Math.floor((e.clientY - r.top) / r.height * H);
      if (x < 0 || x >= W || y < 0 || y >= H) return null;
      return { x, y };
    }

    function putCell(x, y, v) {
      const i = y * W + x;
      if (grid[i] === v) return false;
      grid[i] = v;
      return true;
    }

    function lineTo(cx, cy) {
      const value = state.tool === 'eraser' ? 0 : state.color;
      if (!state.last) return putCell(cx, cy, value);
      let x0 = state.last.x, y0 = state.last.y;
      const x1 = cx, y1 = cy;
      const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
      const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
      let err = dx + dy;
      for (let guard = 0; guard < 80; guard++) {
        putCell(x0, y0, value);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
      }
      state.last = { x: cx, y: cy };
      return true;
    }

    function floodFill(sx, sy, value) {
      const target = grid[sy * W + sx];
      if (target === value) return false;
      const stack = [[sx, sy]];
      let touched = false;
      while (stack.length) {
        const [x, y] = stack.pop();
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        if (grid[y * W + x] !== target) continue;
        grid[y * W + x] = value;
        touched = true;
        stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
      }
      return touched;
    }

    canvas.addEventListener('pointerdown', (e) => {
      if (e.button != null && e.button !== 0) return;
      e.preventDefault();
      const c = cellAt(e);
      if (!c) return;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignora */ }

      if (state.tool === 'picker') {
        const v = grid[c.y * W + c.x];
        selectColor(v);
        state.tool = 'pencil';
        Object.keys(toolBtns).forEach(k => toolBtns[k].classList.toggle('active', k === 'pencil'));
        return;
      }

      if (state.tool === 'eraser') {
        state.color = 0;
      } else {
        const value = resolvePaint();
        if (value == null) {
          MI.toast('El fondo ya usa 15 colores. Borra algunos píxeles para poder usar otro color.', 'err');
          return;
        }
        state.color = value;
      }

      pushHistory();
      state.down = true;
      state.last = null;
      if (state.tool === 'fill') {
        if (floodFill(c.x, c.y, state.color)) syncBg();
        else historyNoop();
      } else if (isShapeTool()) {
        state.shapeStart = { x: c.x, y: c.y };
        state.shapeEnd = { x: c.x, y: c.y };
        redraw();
      } else {
        lineTo(c.x, c.y);
        state.last = { x: c.x, y: c.y };
        syncBg();
      }
      redraw();
    });

    function commitShape() {
      if (!state.shapeStart || !state.shapeEnd) {
        state.shapeStart = null;
        state.shapeEnd = null;
        return;
      }
      const cells = shapeCells(state.shapeStart, state.shapeEnd, state.tool, state.fillShape);
      let touched = false;
      for (const [x, y] of cells) {
        if (putCell(x, y, state.color)) touched = true;
      }
      state.shapeStart = null;
      state.shapeEnd = null;
      if (touched) syncBg();
      else historyNoop();
      redraw();
    }

    canvas.addEventListener('pointermove', (e) => {
      const c = cellAt(e);
      if (!c) { if (state.hover) { state.hover = null; redraw(); } return; }
      state.hover = c;
      if (state.down && isShapeTool()) {
        state.shapeEnd = c;
        redraw();
      } else if (state.down && (state.tool === 'pencil' || state.tool === 'eraser')) {
        lineTo(c.x, c.y);
        syncBg();
        redraw();
      } else {
        redraw();
      }
    });

    function stopPaint(e, commit) {
      const wasDown = state.down;
      if (state.down && isShapeTool()) {
        if (commit) commitShape();
        else {
          state.shapeStart = null;
          state.shapeEnd = null;
          historyNoop();
          redraw();
        }
      }
      state.down = false;
      state.last = null;
      try { canvas.releasePointerCapture(e.pointerId); } catch (err) { /* noop */ }
      if (wasDown) commitBg();
    }
    canvas.addEventListener('pointerup', (e) => stopPaint(e, true));
    canvas.addEventListener('pointercancel', (e) => stopPaint(e, false));
    canvas.addEventListener('pointerleave', () => {
      state.hover = null;
      redraw();
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // Clic derecho = borrar el píxel.
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button === 2) {
        const c = cellAt(e);
        if (!c) return;
        pushHistory();
        grid[c.y * W + c.x] = 0;
        syncBg();
        redraw();
        commitBg();
      }
    });

    const clearBtn = el('button', { class: 'pixel-tool', type: 'button', text: '🗑 Borrar todo' });
    clearBtn.addEventListener('click', () => {
      pushHistory();
      grid.fill(0);
      syncBg();
      redraw();
      commitBg();
    });

    const left = el('div', { class: 'pixel-canvas-wrap' }, [
      el('div', { class: 'pixel-canvas-shell' }, canvas),
      zoomWrap,
      toolsWrap,
      el('p', { class: 'field-note', style: { textAlign: 'center', margin: 0 }, text: 'Lienzo de ' + W + '×' + H + ' píxeles. El dibujo se estira para ocupar todo el escenario 1280×720.' })
    ]);

    const side = el('div', { class: 'pixel-side' }, [
      el('div', {}, [
        el('div', { class: 'micro-label', text: 'Rueda de color' }),
        wheelWrap
      ]),
      el('div', {}, [
        el('div', { class: 'micro-label', text: 'Color transparente' }),
        palette
      ]),
      el('div', {}, [
        el('div', { class: 'micro-label', text: 'Deshacer' }),
        el('div', { class: 'pixel-tools' }, [undoBtn, redoBtn])
      ]),
      el('div', {}, [
        el('div', { class: 'micro-label', text: 'Mover dibujo' }),
        nudgeWrap
      ]),
      el('div', {}, [
        el('div', { class: 'micro-label', text: 'Lienzo' }),
        el('div', { class: 'pixel-tools' }, [clearBtn])
      ])
    ]);

    const node = el('div', { class: 'pixel-editor bg-pixel-editor' }, [left, side]);

    pushHistory();
    setToolCursor();
    updateUndoButtons();
    syncWheelToColor();
    setZoom(state.zoom);

    function setToolCursor() {
      const t = tools.find(x => x.id === state.tool) || tools[0];
      canvas.style.cursor = t.id === 'picker' ? 'copy' : (t.id === 'fill' ? 'cell' : 'crosshair');
    }

    function updateUndoButtons() {
      undoBtn.disabled = state.hIndex <= 0;
      redoBtn.disabled = state.hIndex >= state.history.length - 1;
    }

    return {
      node,
      hasChanges() { return state.changed; },
      redraw
    };
  };

})();
