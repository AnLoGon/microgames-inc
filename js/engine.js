/* ============================================================
   MICROGAMES INC. — engine.js
   Motor de microjuegos: objetos, reglas, movimiento y efectos
   ============================================================ */
(function () {
  'use strict';
  const MI = window.MI;
  const U = MI.util;

  const NS = MI.W;
  const NM = MI.H;
  const PX = NS / 320; // factor de escala respecto al diseño original

  function rect(o) { return { x: o.x, y: o.y, w: o.w, h: o.h }; }

  class Game {
    constructor(def, opts) {
      opts = opts || {};
      this.def = JSON.parse(JSON.stringify(def));
      this.speed = opts.speed || 1;
      this.duration = this.def.duration || 0;
      this.onSound = opts.onSound || null;
      this.onFinish = opts.onFinish || null;
      this.onWin = opts.onWin || null;
      this.reset();
    }

    reset() {
      this.t = 0;
      this.ended = false;
      this.won = false;
      this.lost = false;
      this.winThisFrame = false;
      this.loseThisFrame = false;
      this.finishReason = '';
      this.taps = [];
      this.ruleState = {};
      this.effects = {
        flash: 0, flashMax: 0, shake: 0, shakeMax: 0, freeze: 0, freezeMax: 0,
        particles: [], ripples: [], winFlash: 0, loseFlash: 0
      };
      this.objects = this.def.objects.map(o => {
        let x = o.x, y = o.y;
        if (o.placement === 'zone' && o.zone) {
          x = o.zone.x + Math.random() * Math.max(0, o.zone.w - o.w);
          y = o.zone.y + Math.random() * Math.max(0, o.zone.h - o.h);
        }
        return {
          id: o.id, def: o, name: o.name,
          x, y, w: o.w, h: o.h,
          vx: 0, vy: 0, motion: null,
          rotation: 0, flipX: false, flipY: false, pendingTurns: [], scaleX: 1, scaleY: 1,
          switch: false, turnedOn: false, turnedOff: false,
          visible: o.visible !== false,
          anim: 0, frame: 0, animTime: 0, animating: true, lastLoop: false, frameChanged: false,
          alpha: 1, flashSwitch: 0
        };
      });
      this.zones = (this.def.zones || []).slice();
      this.stageTexts = (this.def.texts || []).map(t => Object.assign({}, t));
      this.dynamicTexts = [];
    }

    getObject(id) {
      if (!id) return null;
      return this.objects.find(o => o.id === id) || null;
    }
    getZone(id) {
      if (!id) return null;
      return this.zones.find(z => z.id === id) || null;
    }

    /* --------------------- píxeles visibles y transformaciones --------------------- */
    frameData(o) {
      const animations = MI.objectAnimations(o.def);
      const anim = animations[o.anim] || animations[0];
      const frames = (anim && anim.frames) || [];
      return frames[o.frame] || frames[0] || null;
    }

    // Comprueba si el punto toca un píxel con color del objeto. Tiene en cuenta
    // el giro y los volteos para que los píxeles transparentes no cuenten.
    opaqueAt(o, x, y, data, tolPx) {
      data = data || this.frameData(o);
      if (!data || data.length !== 256 || o.w <= 0 || o.h <= 0) return false;
      const w = o.w, h = o.h;
      const cellW = w / 16, cellH = h / 16;
      const rad = (Number(o.rotation) || 0) * Math.PI / 180;
      const cos = Math.cos(rad), sin = Math.sin(rad);
      const cx = o.x + w / 2, cy = o.y + h / 2;
      const test = (px, py) => {
        const dx = px - cx, dy = py - cy;
        let lx = dx * cos + dy * sin + w / 2;
        let ly = -dx * sin + dy * cos + h / 2;
        if (o.flipX) lx = w - lx;
        if (o.flipY) ly = h - ly;
        if (lx < 0 || lx >= w || ly < 0 || ly >= h) return false;
        const col = Math.floor(lx / cellW), row = Math.floor(ly / cellH);
        const ch = data[row * 16 + col] || '0';
        return ch !== '0';
      };
      if (test(x, y)) return true;
      const tol = Number(tolPx) || 0;
      if (tol <= 0) return false;
      const step = Math.max(3, Math.min(cellW, cellH));
      for (let oy = -tol; oy <= tol; oy += step) {
        for (let ox = -tol; ox <= tol; ox += step) {
          if ((ox || oy) && test(x + ox, y + oy)) return true;
        }
      }
      return false;
    }

    cellCenter(o, col, row) {
      let lx = (col + 0.5) * (o.w / 16);
      let ly = (row + 0.5) * (o.h / 16);
      if (o.flipX) lx = o.w - lx;
      if (o.flipY) ly = o.h - ly;
      const u = lx - o.w / 2, v = ly - o.h / 2;
      const rad = (Number(o.rotation) || 0) * Math.PI / 180;
      const cos = Math.cos(rad), sin = Math.sin(rad);
      return {
        x: o.x + o.w / 2 + u * cos - v * sin,
        y: o.y + o.h / 2 + u * sin + v * cos
      };
    }

    // Fracción del objeto con menos píxeles visibles que se superpone a los
    // píxeles visibles del otro. Los huecos transparentes no cuentan.
    pixelOverlapRatio(a, b) {
      const dx = (a.x + a.w / 2) - (b.x + b.w / 2);
      const dy = (a.y + a.h / 2) - (b.y + b.h / 2);
      const reach = (Math.hypot(a.w, a.h) + Math.hypot(b.w, b.h)) / 2;
      if (Math.hypot(dx, dy) >= reach) return 0;
      const dataA = this.frameData(a), dataB = this.frameData(b);
      if (!dataA || !dataB) return 0;
      const count = (data) => {
        let n = 0;
        for (let i = 0; i < 256; i++) if ((data[i] || '0') !== '0') n++;
        return n;
      };
      const ca = count(dataA), cb = count(dataB);
      if (!ca || !cb) return 0;
      const aFirst = a.w * a.h <= b.w * b.h;
      const src = aFirst ? a : b, dst = aFirst ? b : a;
      const srcData = aFirst ? dataA : dataB, dstData = aFirst ? dataB : dataA;
      let hits = 0, total = 0;
      for (let row = 0; row < 16; row++) {
        for (let col = 0; col < 16; col++) {
          if ((srcData[row * 16 + col] || '0') === '0') continue;
          total++;
          const p = this.cellCenter(src, col, row);
          if (this.opaqueAt(dst, p.x, p.y, dstData, 0)) hits++;
        }
      }
      return total ? hits / total : 0;
    }

    // Contacto entre dos objetos usando solo sus píxeles visibles.
    pixelTouch(a, b, tol) {
      const t = tol == null ? 8 : tol;
      const dx = (a.x + a.w / 2) - (b.x + b.w / 2);
      const dy = (a.y + a.h / 2) - (b.y + b.h / 2);
      const reach = (Math.hypot(a.w, a.h) + Math.hypot(b.w, b.h)) / 2 + t;
      if (Math.hypot(dx, dy) >= reach) return false;
      const dataA = this.frameData(a), dataB = this.frameData(b);
      if (!dataA || !dataB) return false;
      const count = (data) => {
        let n = 0;
        for (let i = 0; i < 256; i++) if ((data[i] || '0') !== '0') n++;
        return n;
      };
      const ca = count(dataA), cb = count(dataB);
      if (!ca || !cb) return false;
      const aFirst = a.w * a.h <= b.w * b.h;
      const src = aFirst ? a : b, dst = aFirst ? b : a;
      const srcData = aFirst ? dataA : dataB, dstData = aFirst ? dataB : dataA;
      const margin = t + Math.max(src.w / 32, src.h / 32) + Math.max(dst.w / 32, dst.h / 32);
      for (let row = 0; row < 16; row++) {
        for (let col = 0; col < 16; col++) {
          if ((srcData[row * 16 + col] || '0') === '0') continue;
          const p = this.cellCenter(src, col, row);
          if (this.opaqueAt(dst, p.x, p.y, dstData, margin)) return true;
        }
      }
      return false;
    }

    applyTurn(o, turn) {
      if (!turn) return;
      if (turn.mode === 'flipH') o.flipX = !o.flipX;
      else if (turn.mode === 'flipV') o.flipY = !o.flipY;
      else {
        const angle = [90, 180, 270, 360].indexOf(Number(turn.angle)) >= 0 ? Number(turn.angle) : 90;
        o.rotation = ((Number(o.rotation) || 0) + angle) % 360;
      }
    }

    // Giros y volteos programados. Con duración 0 se aplican al instante; con
    // duración mayor, el giro se anima durante ese tiempo y el volteo se pliega
    // como una tarjeta, en lugar de esperar y cambiar de golpe.
    updateTurns(o, dt) {
      if (!o.pendingTurns || !o.pendingTurns.length) return;
      const t = o.pendingTurns[0];
      const duration = Math.max(0, Number(t.duration != null ? t.duration : t.remaining) || 0);
      if (duration <= 0) {
        this.applyTurn(o, t);
        o.pendingTurns.shift();
        return;
      }
      if (t.fromRotation == null) {
        t.elapsed = 0;
        t.duration = duration;
        t.fromRotation = Number(o.rotation) || 0;
        t.flipped = false;
      }
      t.elapsed += dt;
      const p = Math.min(1, t.elapsed / t.duration);
      if (t.mode === 'rotate') {
        o.rotation = t.fromRotation + t.angle * p;
      } else {
        // 1 → 0 → 1: el objeto se estrecha hasta desaparecer y vuelve a
        // aparecer ya invertido.
        const fold = Math.max(0, Math.abs(1 - 2 * p));
        if (t.mode === 'flipH') o.scaleX = fold;
        else o.scaleY = fold;
        if (p >= 0.5 && !t.flipped) {
          t.flipped = true;
          if (t.mode === 'flipH') o.flipX = !o.flipX;
          else o.flipY = !o.flipY;
        }
      }
      if (p >= 1) {
        if (t.mode === 'rotate') o.rotation = ((t.fromRotation + t.angle) % 360 + 360) % 360;
        o.scaleX = 1;
        o.scaleY = 1;
        if (!t.flipped) {
          if (t.mode === 'flipH') o.flipX = !o.flipX;
          else if (t.mode === 'flipV') o.flipY = !o.flipY;
        }
        o.pendingTurns.shift();
      }
    }

    // Comprueba si algún píxel con color del objeto toca o entra en la zona.
    // Los píxeles transparentes no cuentan, tampoco en los bordes de la zona.
    pixelTouchZone(o, z, tol) {
      const data = this.frameData(o);
      if (!data || !z) return false;
      const half = Math.max(o.w / 32, o.h / 32);
      const limit = (tol == null ? 8 : tol) + half;
      const limit2 = limit * limit;
      for (let row = 0; row < 16; row++) {
        for (let col = 0; col < 16; col++) {
          if ((data[row * 16 + col] || '0') === '0') continue;
          const p = this.cellCenter(o, col, row);
          const dx = Math.max(z.x - p.x, 0, p.x - (z.x + z.w));
          const dy = Math.max(z.y - p.y, 0, p.y - (z.y + z.h));
          if (dx * dx + dy * dy <= limit2) return true;
        }
      }
      return false;
    }

    // Fracción de píxeles visibles del objeto que están dentro de la zona.
    pixelOverlapZone(o, z) {
      const data = this.frameData(o);
      if (!data || !z) return 0;
      let total = 0, inside = 0;
      for (let row = 0; row < 16; row++) {
        for (let col = 0; col < 16; col++) {
          if ((data[row * 16 + col] || '0') === '0') continue;
          total++;
          const p = this.cellCenter(o, col, row);
          if (p.x >= z.x && p.x <= z.x + z.w && p.y >= z.y && p.y <= z.y + z.h) inside++;
        }
      }
      return total ? inside / total : 0;
    }

    // Márgenes entre la caja del objeto y sus píxeles visibles. Sirven para
    // que los huecos transparentes no choquen con los bordes de una zona.
    visibleMargins(o, data) {
      data = data || this.frameData(o);
      const none = { left: 0, top: 0, right: 0, bottom: 0 };
      if (!data) return none;
      const halfW = o.w / 32, halfH = o.h / 32;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      let any = false;
      for (let row = 0; row < 16; row++) {
        for (let col = 0; col < 16; col++) {
          if ((data[row * 16 + col] || '0') === '0') continue;
          const p = this.cellCenter(o, col, row);
          any = true;
          minX = Math.min(minX, p.x - halfW);
          maxX = Math.max(maxX, p.x + halfW);
          minY = Math.min(minY, p.y - halfH);
          maxY = Math.max(maxY, p.y + halfH);
        }
      }
      if (!any) return none;
      return {
        left: minX - o.x,
        top: minY - o.y,
        right: (o.x + o.w) - maxX,
        bottom: (o.y + o.h) - maxY
      };
    }

    zoneLimits(o, z) {
      const m = this.visibleMargins(o);
      return {
        left: z.x - m.left,
        right: z.x + z.w - o.w + m.right,
        top: z.y - m.top,
        bottom: z.y + z.h - o.h + m.bottom
      };
    }

    /* ------------------------------ entrada ------------------------------ */
    pointerDown(x, y) {
      if (this.ended) return;
      // El efecto «Congelar» bloquea cualquier toque hasta que termine.
      if (this.effects.freeze > 0) return;
      let hit = null;
      for (let i = this.objects.length - 1; i >= 0; i--) {
        const o = this.objects[i];
        if (!o.visible) continue;
        if (this.opaqueAt(o, x, y)) { hit = o; break; }
      }
      this.taps.push({ x, y, id: hit ? hit.id : null, obj: hit });
      this.effects.ripples.push({ x, y, life: 380, max: 380 });
      if (this.onSound) this.onSound('tick');
      else MI.audio.sfx('tick');
    }

    /* ------------------------------ ciclo ------------------------------ */
    update(realDt) {
      if (this.ended) return;
      const real = Math.min(realDt || 16, 80);
      const dt = real * this.speed;
      const frozen = this.effects.freeze > 0;
      // El efecto «congelar» detiene objetos y animaciones, pero el reloj sigue
      // corriendo: el tiempo del microjuego no se pausa.
      this.t += dt;
      this.winThisFrame = false;
      this.loseThisFrame = false;

      for (const o of this.objects) {
        o.turnedOn = false;
        o.turnedOff = false;
        o.lastLoop = false;
        o.frameChanged = false;
      }

      if (!frozen) {
        for (const o of this.objects) this.updateObject(o, dt);
        for (let i = this.dynamicTexts.length - 1; i >= 0; i--) {
          const tx = this.dynamicTexts[i];
          if (tx.life > 0) {
            tx.life -= dt;
            if (tx.life <= 0) this.dynamicTexts.splice(i, 1);
          }
        }
      }
      this.updateEffects(dt);

      this.checkGoal();
      this.evalRules(dt);
      this.checkGoal();

      if (this.duration > 0 && this.t >= this.duration) {
        // Si el efecto «Congelar» sigue activo al agotarse el tiempo, la
        // partida termina en derrota aunque el objetivo fuese sobrevivir.
        if (this.effects.freeze > 0 && !this.won) this.lose();
        this.finish();
      }
      this.taps.length = 0;
    }

    updateObject(o, dt) {
      if (!o.visible) return;
      // Giros y volteos programados: se animan durante su duración.
      if (o.pendingTurns && o.pendingTurns.length) this.updateTurns(o, dt);
      // animación de la animación activa (0-3)
      const def = o.def;
      const animations = MI.objectAnimations(def);
      const anim = animations[o.anim] || animations[0];
      const frames = (anim && anim.frames) || [];
      const frameMs = 1000 / Math.max(1, MI.animFps(anim && anim.speed));
      if (o.animating && frames.length) {
        o.animTime += dt;
        while (o.animTime >= frameMs) {
          o.animTime -= frameMs;
          const prev = o.frame;
          o.frame = (o.frame + 1) % frames.length;
          o.frameChanged = o.frame !== prev;
          if (o.frame === 0 && o.frameChanged) o.lastLoop = true;
        }
      }
      // movimiento
      if (!o.motion) {
        if (o.vx || o.vy) {
          o.x += o.vx * dt / 1000;
          o.y += o.vy * dt / 1000;
        }
        return;
      }
      const m = o.motion;
      const sec = dt / 1000;
      switch (m.type) {
        case 'straight': {
          o.x += o.vx * sec;
          o.y += o.vy * sec;
          if (m.target) {
            const dx = m.target.x - o.x, dy = m.target.y - o.y;
            if (Math.abs(dx) <= 6 && Math.abs(dy) <= 6) { o.vx = 0; o.vy = 0; o.motion = null; }
          }
          break;
        }
        case 'seek': {
          const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
          const dx = m.x - cx, dy = m.y - cy;
          const dist = Math.hypot(dx, dy);
          if (dist < 8) { o.vx = 0; o.vy = 0; o.motion = null; break; }
          o.vx = (dx / dist) * m.speed;
          o.vy = (dy / dist) * m.speed;
          o.x += o.vx * sec; o.y += o.vy * sec;
          break;
        }
        case 'approach': {
          const other = this.getObject(m.objectId);
          if (!other) { o.motion = null; break; }
          const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
          const tx = other.x + other.w / 2, ty = other.y + other.h / 2;
          const dx = tx - cx, dy = ty - cy;
          const dist = Math.hypot(dx, dy);
          if (dist <= m.distance + 6) { o.vx = 0; o.vy = 0; o.motion = null; break; }
          o.vx = (dx / dist) * m.speed;
          o.vy = (dy / dist) * m.speed;
          o.x += o.vx * sec; o.y += o.vy * sec;
          break;
        }
        case 'wobble': {
          const z = this.getZone(m.zoneId);
          if (!z) { o.motion = null; break; }
          m.timer -= dt;
          if (!m.tx || m.timer <= 0) {
            const p = this.pickPointInZone(z, o, m.avoid, m.avoid ? this.objects : null);
            m.tx = p.x; m.ty = p.y;
            m.timer = U.rand(420, 800);
          }
          const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
          const dx = m.tx - cx, dy = m.ty - cy;
          const dist = Math.hypot(dx, dy) || 1;
          o.vx = (dx / dist) * m.speed;
          o.vy = (dy / dist) * m.speed + Math.sin(this.t / 110 + (o.x + o.y) * 0.02) * 12 * PX;
          o.x += o.vx * sec; o.y += o.vy * sec;
          this.keepInZone(o, z, true);
          break;
        }
        case 'billiard': {
          const z = this.getZone(m.zoneId);
          if (!z) { o.motion = null; break; }
          o.x += o.vx * sec;
          o.y += o.vy * sec;
          this.bounceInZone(o, z);
          break;
        }
        case 'fly': {
          const z = this.getZone(m.zoneId);
          if (!z) { o.motion = null; break; }
          m.timer -= dt;
          if (m.timer <= 0) {
            const a = Math.random() * Math.PI * 2;
            o.vx = Math.cos(a) * m.speed;
            o.vy = Math.sin(a) * m.speed;
            m.timer = U.rand(110, 260);
          }
          o.x += o.vx * sec;
          o.y += o.vy * sec;
          this.bounceInZone(o, z);
          break;
        }
        case 'ball': {
          const z = this.getZone(m.zoneId);
          if (!z) { o.motion = null; break; }
          const g = 900 * PX;
          const lim = this.zoneLimits(o, z);
          const left = lim.left, right = lim.right, top = lim.top, bottom = lim.bottom;
          // La altura máxima del rebote es el borde superior de la zona.
          const travel = Math.max(0, bottom - top);
          const apex = travel;
          const bounceVy = Math.sqrt(2 * g * apex);
          o.vy += g * sec;
          o.x += o.vx * sec;
          o.y += o.vy * sec;
          if (o.x < left) { o.x = left; o.vx = Math.abs(o.vx); }
          if (o.x > right) { o.x = Math.max(left, right); o.vx = -Math.abs(o.vx); }
          if (o.y < top) { o.y = top; o.vy = Math.abs(o.vy); }
          if (o.y > bottom) {
            o.y = Math.max(top, bottom);
            o.vy = bounceVy > 0 ? -bounceVy : 0;
          }
          break;
        }
      }
    }

    keepInZone(o, z, soft) {
      const lim = this.zoneLimits(o, z);
      if (o.x < lim.left) { o.x = lim.left; if (soft) o.vx = Math.abs(o.vx); }
      if (o.x > lim.right) { o.x = Math.max(lim.left, lim.right); if (soft) o.vx = -Math.abs(o.vx); }
      if (o.y < lim.top) { o.y = lim.top; if (soft) o.vy = Math.abs(o.vy); }
      if (o.y > lim.bottom) { o.y = Math.max(lim.top, lim.bottom); if (soft) o.vy = -Math.abs(o.vy); }
    }
    bounceInZone(o, z) {
      const lim = this.zoneLimits(o, z);
      if (o.x < lim.left) { o.x = lim.left; o.vx = Math.abs(o.vx); }
      else if (o.x > lim.right) { o.x = Math.max(lim.left, lim.right); o.vx = -Math.abs(o.vx); }
      if (o.y < lim.top) { o.y = lim.top; o.vy = Math.abs(o.vy); }
      else if (o.y > lim.bottom) { o.y = Math.max(lim.top, lim.bottom); o.vy = -Math.abs(o.vy); }
    }

    pickPointInZone(zone, obj, avoid, others) {
      const maxX = zone.x + Math.max(0, zone.w - obj.w);
      const maxY = zone.y + Math.max(0, zone.h - obj.h);
      let best = { x: U.rand(zone.x, maxX), y: U.rand(zone.y, maxY) };
      if (!avoid || !others) return best;
      for (let i = 0; i < 18; i++) {
        const p = { x: U.rand(zone.x, maxX), y: U.rand(zone.y, maxY) };
        const r = { x: p.x, y: p.y, w: obj.w, h: obj.h };
        let overlap = false;
        for (const other of others) {
          if (other === obj || !other.visible) continue;
          if (U.rectsOverlap(r, rect(other))) { overlap = true; break; }
        }
        if (!overlap) return p;
        best = p;
      }
      return best;
    }

    /* ------------------------------ objetivo ------------------------------ */
    checkGoal() {
      if (!this.def.goal) return;
      const g = this.def.goal;
      if (g.type === 'switches') {
        // Cada grupo es una condición AND de interruptores; los grupos se
        // combinan con OR: basta con que uno esté completo para ganar.
        const groups = Array.isArray(g.groups) ? g.groups : [];
        for (const group of groups) {
          if (!Array.isArray(group) || !group.length) continue;
          if (group.every(id => {
            const o = this.getObject(id);
            return !!(o && o.switch);
          })) {
            this.win('switches');
            break;
          }
        }
      } else if (g.type === 'switch' && g.objectId) {
        const o = this.getObject(g.objectId);
        if (o && o.switch) this.win('switch');
      } else if (g.type === 'touch' && g.objectId) {
        for (const tap of this.taps) {
          if (tap.id === g.objectId) { this.win('touch'); break; }
        }
      } else if (g.type === 'reach' && g.objectId && g.zoneId) {
        const o = this.getObject(g.objectId);
        const z = this.getZone(g.zoneId);
        if (o && z && this.pixelOverlapZone(o, z) > 0.25) this.win('reach');
      }
    }

    win(reason) {
      if (this.won || this.lost) return;
      this.won = true;
      this.winThisFrame = true;
      this.finishReason = reason || 'goal';
      this.effects.winFlash = 600;
      if (this.onWin) this.onWin(this);
    }
    lose() {
      if (this.lost || this.won) return;
      this.lost = true;
      this.loseThisFrame = true;
      this.effects.loseFlash = 600;
    }

    finish() {
      if (this.ended) return;
      const g = this.def.goal || { type: 'survive' };
      // Sin condiciones de interruptores configuradas, el microjuego se gana
      // sobreviviendo hasta el final (comportamiento seguro por defecto).
      const noSwitchGroups = g.type === 'switches' &&
        (!Array.isArray(g.groups) || !g.groups.some(gr => Array.isArray(gr) && gr.length));
      if (!this.lost && !this.won && (g.type === 'survive' || noSwitchGroups)) {
        this.won = true;
        this.winThisFrame = true;
        this.finishReason = 'survive';
      }
      if (!this.won) this.lost = true;
      this.ended = true;
      this.result = {
        won: this.won,
        lost: this.lost,
        reason: this.winReasonText(),
        time: this.t
      };
      if (this.onFinish) this.onFinish(this.result);
    }

    winReasonText() {
      if (!this.won) return 'No conseguiste el objetivo a tiempo.';
      switch (this.def.goal && this.def.goal.type) {
        case 'switches': return '¡Interruptores activados!';
        case 'switch': return '¡Interruptor activado!';
        case 'touch': return '¡Has tocado el objetivo!';
        case 'reach': return '¡Objetivo alcanzado!';
        default: return '¡Has sobrevivido hasta el final!';
      }
    }

    /* ------------------------------ reglas ------------------------------ */
    evalRules(dt) {
      for (const rule of this.def.rules || []) {
        if (!rule.enabled) continue;
        const cond = this.triggerState(rule);
        const st = this.ruleState[rule.id] || (this.ruleState[rule.id] = { fired: false });
        if (cond && (!st.fired || rule.repeat)) {
          st.fired = true;
          for (const action of rule.actions || []) {
            try { this.runAction(action, rule); } catch (e) { console.warn('Acción con error', action, e); }
          }
        }
        if (!cond) st.fired = false;
      }
    }

    triggerState(rule) {
      let result = this.triggerStateOne(rule, rule.trigger);
      // Cadena de activadores: se evalúa de izquierda a derecha con el
      // conector Y/O indicado en cada activador adicional.
      for (const extra of rule.extraTriggers || []) {
        if (!extra || !extra.trigger) continue;
        const value = this.triggerStateOne(rule, extra.trigger);
        result = extra.logic === 'or' ? (result || value) : (result && value);
      }
      return result;
    }

    triggerStateOne(rule, trig) {
      if (!trig) return false;
      const subject = this.getObject(rule.subject);
      // Un objeto invisible no puede tocarse, ni solaparse, ni activar reglas
      // de contacto o animación. Su interruptor sí sigue existiendo.
      if (subject && !subject.visible &&
          ['tap', 'touch', 'overlap', 'anim'].indexOf(trig.type) >= 0) return false;
      switch (trig.type) {
        case 'tap': {
          if (trig.where === 'stage') return this.taps.length > 0;
          if (!subject) return false;
          return this.taps.some(t => t.id === subject.id);
        }
        case 'touch': {
          if (!subject) return false;
          const other = trig.mode === 'zone' ? this.getZone(trig.zoneId) : this.getObject(trig.objectId);
          if (!other) return false;
          if (other.visible === false) return false;
          if (trig.mode === 'zone') return this.pixelTouchZone(subject, other, 8);
          return this.pixelTouch(subject, other, 8);
        }
        case 'overlap': {
          if (!subject) return false;
          const other = trig.mode === 'zone' ? this.getZone(trig.zoneId) : this.getObject(trig.objectId);
          if (!other || other.visible === false) return false;
          if (trig.mode === 'zone') return this.pixelOverlapZone(subject, other) >= 0.45;
          return this.pixelOverlapRatio(subject, other) >= 0.45;
        }
        case 'anim': {
          if (!subject) return false;
          if (trig.mode === 'end') return !!subject.lastLoop;
          if (trig.animation != null && subject.anim !== trig.animation) return false;
          if (trig.frame != null && subject.frame !== trig.frame) return false;
          return true;
        }
        case 'time': {
          if (trig.mode === 'interval') return this.t >= trig.from && this.t < trig.to;
          return this.t >= trig.at;
        }
        case 'switch': {
          const obj = trig.objectId === 'self' ? subject : this.getObject(trig.objectId);
          if (!obj) return false;
          if (trig.mode === 'turnOn') return obj.turnedOn;
          if (trig.mode === 'turnOff') return obj.turnedOff;
          if (trig.mode === 'isOn') return obj.switch;
          return !obj.switch;
        }
        case 'result': {
          switch (trig.mode) {
            case 'win': return this.winThisFrame;
            case 'afterWin': return this.won;
            case 'beforeWin': return !this.won;
            case 'lose': return this.loseThisFrame;
            case 'afterLose': return this.lost;
            case 'beforeLose': return !this.lost;
          }
          return false;
        }
      }
      return false;
    }

    actorFor(action, rule) {
      if (action.target && action.target !== 'self') return this.getObject(action.target);
      return this.getObject(rule.subject);
    }

    runAction(action, rule) {
      const actor = this.actorFor(action, rule);
      // Las reglas no modifican objetos invisibles: no se pueden mover, saltar,
      // cambiar de animación, etc. Se exceptúan el interruptor (que se conserva),
      // la propia visibilidad y los efectos globales/sonidos.
      const hiddenOk = ['switch', 'invisible', 'lose', 'sound', 'effect', 'text'];
      if (actor && actor.visible === false && hiddenOk.indexOf(action.type) < 0) return;
      switch (action.type) {
        case 'moveDir': {
          if (!actor) break;
          const a = (action.dir % 8) * Math.PI / 4;
          actor.motion = { type: 'straight' };
          actor.vx = Math.cos(a) * action.speed;
          actor.vy = Math.sin(a) * action.speed;
          break;
        }
        case 'moveRandom': {
          if (!actor) break;
          // Solo 8 direcciones: N, NE, E, SE, S, SO, O y NO.
          const a = U.randInt(0, 7) * Math.PI / 4;
          actor.motion = { type: 'straight' };
          actor.vx = Math.cos(a) * action.speed;
          actor.vy = Math.sin(a) * action.speed;
          break;
        }
        case 'moveTo': {
          if (!actor) break;
          actor.motion = { type: 'seek', x: action.x, y: action.y, speed: action.speed };
          break;
        }
        case 'moveFrom': {
          if (!actor) break;
          let sx, sy;
          if (action.fromMode === 'object') {
            const from = this.getObject(action.fromObjectId);
            if (!from) break;
            sx = from.x + from.w / 2; sy = from.y + from.h / 2;
          } else {
            sx = action.x; sy = action.y;
          }
          const ox = actor.x + actor.w / 2, oy = actor.y + actor.h / 2;
          actor.x = sx - actor.w / 2;
          actor.y = sy - actor.h / 2;
          const dx = ox - sx, dy = oy - sy;
          const dist = Math.hypot(dx, dy);
          if (dist < 1) {
            actor.motion = null; actor.vx = 0; actor.vy = 0;
          } else {
            actor.motion = { type: 'straight' };
            actor.vx = (dx / dist) * action.speed;
            actor.vy = (dy / dist) * action.speed;
          }
          break;
        }
        case 'jumpPoint': {
          if (!actor) break;
          actor.motion = null; actor.vx = 0; actor.vy = 0;
          actor.x = action.x - actor.w / 2;
          actor.y = action.y - actor.h / 2;
          break;
        }
        case 'jumpZone': {
          if (!actor) break;
          const z = this.getZone(action.zoneId);
          if (!z) break;
          const p = this.pickPointInZone(z, actor, action.avoid, this.objects);
          actor.motion = null; actor.vx = 0; actor.vy = 0;
          actor.x = p.x; actor.y = p.y;
          break;
        }
        case 'jumpObject': {
          if (!actor) break;
          const dest = this.getObject(action.objectId);
          if (!dest) break;
          actor.motion = null; actor.vx = 0; actor.vy = 0;
          actor.x = dest.x + dest.w / 2 - actor.w / 2;
          actor.y = dest.y + dest.h / 2 - actor.h / 2;
          break;
        }
        case 'wander': {
          if (!actor) break;
          const z = this.getZone(action.zoneId);
          if (!z) break;
          const mode = action.mode === 'billiard' ? 'billiard' : (action.mode === 'fly' ? 'fly' : (action.mode === 'ball' ? 'ball' : 'wobble'));
          const prevMotion = actor.motion;
          // Un balón ya activo no se reinicia: así conserva su dirección y su
          // rebote aunque la regla se vuelva a disparar.
          if (mode === 'ball' && prevMotion && prevMotion.type === 'ball') {
            actor.motion.zoneId = action.zoneId;
            actor.motion.speed = action.speed;
            actor.motion.avoid = !!action.avoid;
            actor.x = U.clamp(actor.x, z.x, z.x + Math.max(0, z.w - actor.w));
            actor.y = U.clamp(actor.y, z.y, z.y + Math.max(0, z.h - actor.h));
            break;
          }
          actor.motion = {
            type: mode,
            zoneId: action.zoneId, speed: action.speed, avoid: !!action.avoid,
            timer: 0, tx: 0, ty: 0
          };
          actor.x = U.clamp(actor.x, z.x, z.x + Math.max(0, z.w - actor.w));
          actor.y = U.clamp(actor.y, z.y, z.y + Math.max(0, z.h - actor.h));
          if (mode === 'billiard') {
            const a = Math.random() * Math.PI * 2;
            actor.vx = Math.cos(a) * action.speed;
            actor.vy = Math.sin(a) * action.speed;
          } else if (mode === 'ball') {
            // Conserva la fuerza y la dirección del movimiento anterior
            // (horizontal, vertical o diagonal). Si no había movimiento,
            // elige un sentido con la velocidad configurada.
            if (prevMotion) {
              actor.vx = Number(actor.vx) || 0;
              actor.vy = Number(actor.vy) || 0;
            } else {
              actor.vx = (Math.random() < 0.5 ? -1 : 1) * Math.max(30, Number(action.speed) || 60);
              actor.vy = 0;
            }
          } else {
            actor.vx = U.rand(-action.speed, action.speed);
            actor.vy = U.rand(-action.speed, action.speed);
          }
          break;
        }
        case 'stop': {
          if (!actor) break;
          actor.motion = null; actor.vx = 0; actor.vy = 0;
          break;
        }
        case 'swap': {
          if (!actor) break;
          const other = this.getObject(action.objectId);
          if (!other || other === actor) break;
          const ax = actor.x, ay = actor.y;
          actor.x = other.x; actor.y = other.y;
          other.x = ax; other.y = ay;
          actor.motion = null; other.motion = null;
          actor.vx = actor.vy = 0;
          other.vx = other.vy = 0;
          break;
        }
        case 'approach': {
          if (!actor) break;
          const other = this.getObject(action.objectId);
          if (!other || other === actor) break;
          actor.motion = { type: 'approach', objectId: action.objectId, distance: action.distance, speed: action.speed };
          break;
        }
        case 'lose':
          this.lose();
          break;
        case 'sound': {
          if (this.onSound) this.onSound(action.soundId);
          else MI.audio.sfx(action.soundId);
          break;
        }
        case 'switch': {
          const obj = action.objectId === 'self' ? actor : (this.getObject(action.objectId) || actor);
          if (!obj) break;
          if (action.value && !obj.switch) { obj.switch = true; obj.turnedOn = true; obj.flashSwitch = 400; }
          if (!action.value && obj.switch) { obj.switch = false; obj.turnedOff = true; obj.flashSwitch = 400; }
          break;
        }
        case 'invisible': {
          if (!actor) break;
          if (action.value) {
            actor.visible = false;
            actor.motion = null;
            actor.vx = 0;
            actor.vy = 0;
          } else {
            actor.visible = true;
          }
          break;
        }
        case 'text': {
          this.dynamicTexts.push({
            text: action.text,
            x: action.x,
            y: action.y,
            size: action.size,
            font: action.font,
            align: action.align,
            color: action.color,
            life: action.duration || 0,
            max: action.duration || 0
          });
          break;
        }
        case 'anim': {
          const obj = action.target === 'self' ? actor : (this.getObject(action.target) || actor);
          if (!obj) break;
          if (action.mode === 'stop') obj.animating = false;
          else {
            if (action.animation != null) obj.anim = U.clamp(action.animation | 0, 0, 3);
            obj.frame = action.frame != null ? U.clamp(action.frame | 0, 0, 3) : 0;
            obj.animTime = 0;
            obj.animating = true;
          }
          break;
        }
        case 'turn': {
          if (!actor) break;
          const turn = {
            mode: action.mode === 'flipH' ? 'flipH' : (action.mode === 'flipV' ? 'flipV' : 'rotate'),
            angle: [90, 180, 270, 360].indexOf(Number(action.angle)) >= 0 ? Number(action.angle) : 90,
            duration: Math.max(0, Number(action.delay) || 0),
            elapsed: 0
          };
          if (turn.duration <= 0 && (!actor.pendingTurns || !actor.pendingTurns.length)) this.applyTurn(actor, turn);
          else {
            if (!actor.pendingTurns) actor.pendingTurns = [];
            actor.pendingTurns.push(turn);
          }
          break;
        }
        case 'effect':
          this.addEffect(action.effect, action.duration);
          break;
      }
    }

    addEffect(effect, duration) {
      const d = duration || 500;
      switch (effect) {
        case 'flash':
          this.effects.flash = d;
          this.effects.flashMax = d;
          break;
        case 'shake':
          this.effects.shake = d;
          this.effects.shakeMax = d;
          break;
        case 'freeze':
          // Congelar permanente: se mantiene hasta que termine el tiempo del microjuego.
          this.effects.freeze = Infinity;
          this.effects.freezeMax = Infinity;
          MI.audio.sfx('lose'); // Suena «Derrota» automáticamente al activar
          break;
        case 'confetti': {
          const colors = ['#ffd23f', '#ff4d5e', '#4fd1ff', '#8bd450', '#ff86c8', '#a45cff', '#ff8a3d'];
          for (let i = 0; i < 90; i++) {
            this.effects.particles.push({
              x: U.rand(40, NS - 40), y: U.rand(-60, NM * 0.4),
              vx: U.rand(-300, 300), vy: U.rand(-720, -140),
              life: U.rand(900, 1900), max: 1900,
              color: U.choice(colors), size: U.rand(6, 12), spin: U.rand(-8, 8), rot: 0
            });
          }
          break;
        }
      }
    }

    updateEffects(dt) {
      if (this.effects.flash > 0) this.effects.flash = Math.max(0, this.effects.flash - dt);
      if (this.effects.shake > 0) this.effects.shake = Math.max(0, this.effects.shake - dt);
      if (this.effects.winFlash > 0) this.effects.winFlash = Math.max(0, this.effects.winFlash - dt);
      if (this.effects.loseFlash > 0) this.effects.loseFlash = Math.max(0, this.effects.loseFlash - dt);
      const sec = dt / 1000;
      const ps = this.effects.particles;
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i];
        p.life -= dt;
        if (p.life <= 0) { ps.splice(i, 1); continue; }
        p.vy += 420 * sec;
        p.x += p.vx * sec;
        p.y += p.vy * sec;
        p.rot += p.spin * sec;
        if (p.y > NM + 20) ps.splice(i, 1);
      }
      const rs = this.effects.ripples;
      for (let i = rs.length - 1; i >= 0; i--) {
        rs[i].life -= dt;
        if (rs[i].life <= 0) rs.splice(i, 1);
      }
    }

    /* ------------------------------ render ------------------------------ */
    drawText(ctx, t, alpha) {
      if (!t || !t.text) return;
      const a = alpha == null ? 1 : alpha;
      if (a <= 0) return;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = '900 ' + Math.max(10, t.size || 48) + 'px ' + MI.fontCss(t.font);
      ctx.textAlign = t.align === 'left' ? 'left' : (t.align === 'right' ? 'right' : 'center');
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(3, (t.size || 48) * 0.14);
      ctx.strokeStyle = 'rgba(16,19,31,.92)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color || '#fff8e8';
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }

    render(ctx) {
      const fx = this.effects;
      let shakeX = 0, shakeY = 0;
      if (fx.shake > 0) {
        const amp = 18 * (fx.shake / Math.max(1, fx.shakeMax));
        shakeX = U.rand(-amp, amp);
        shakeY = U.rand(-amp, amp);
      }
      ctx.save();
      ctx.clearRect(0, 0, NS, NM);
      MI.sprites.background(ctx, this.def.bg, NS, NM);
      // Textos fijos del escenario (debajo de los objetos).
      for (const t of this.stageTexts) this.drawText(ctx, t, 1);
      ctx.translate(shakeX, shakeY);
      ctx.imageSmoothingEnabled = false;
      for (const o of this.objects) {
        if (!o.visible) continue;
        const animations = MI.objectAnimations(o.def);
        const anim = animations[o.anim] || animations[0];
        const data = (anim && anim.frames[o.frame]) || (anim && anim.frames[0]);
        if (o.flashSwitch > 0) o.flashSwitch = Math.max(0, o.flashSwitch - 16);
        MI.sprites.draw(ctx, data, o.x, o.y, o.w, o.h, o.def.palette, {
          rotation: o.rotation, flipX: o.flipX, flipY: o.flipY,
          scaleX: o.scaleX, scaleY: o.scaleY
        });
      }
      // Textos creados por la acción «Añadir texto» (encima de los objetos).
      for (const t of this.dynamicTexts) {
        let a = 1;
        if (t.life > 0 && t.max > 0) a = U.clamp(t.life / Math.min(320, t.max), 0, 1);
        this.drawText(ctx, t, a);
      }
      // ondas de toque
      for (const r of fx.ripples) {
        const k = 1 - r.life / r.max;
        ctx.globalAlpha = (1 - k) * 0.6;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(r.x, r.y, 12 + k * 52, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      // confeti
      for (const p of fx.particles) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, p.life / 400);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 1.4);
        ctx.restore();
      }
      ctx.restore();

      // Congelar: invierte los colores de todo lo dibujado (fondo, textos y
      // objetos) usando la composición «diferencia» con blanco.
      if (fx.freeze > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'difference';
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, NS, NM);
        ctx.restore();
      }

      if (fx.flash > 0) {
        ctx.fillStyle = 'rgba(255,255,255,' + (0.75 * fx.flash / Math.max(1, fx.flashMax)) + ')';
        ctx.fillRect(0, 0, NS, NM);
      }
      if (fx.freeze > 0) {
        ctx.strokeStyle = 'rgba(200,245,255,0.85)';
        ctx.lineWidth = 6;
        ctx.strokeRect(6, 6, NS - 12, NM - 12);
      }
      if (fx.winFlash > 0) {
        ctx.fillStyle = 'rgba(139,212,80,' + (0.3 * fx.winFlash / 600) + ')';
        ctx.fillRect(0, 0, NS, NM);
      }
      if (fx.loseFlash > 0) {
        ctx.fillStyle = 'rgba(255,77,94,' + (0.35 * fx.loseFlash / 600) + ')';
        ctx.fillRect(0, 0, NS, NM);
      }
    }

    renderTo(canvas) {
      const ctx = canvas.getContext('2d');
      this.render(ctx);
    }
  }

  MI.Game = Game;
  MI.engine = { W: NS, H: NM };

})();
