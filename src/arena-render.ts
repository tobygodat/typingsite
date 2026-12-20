import { WEAPONS, createRng, factionForSlot } from './arena-sim.js';
import type { ArenaFighter, ArenaLayout, ArenaState, FighterSlot } from './arena-sim.js';

const INK = '#100f25';
const WHITE = '#fff8ea';

export interface RenderArenaOptions {
  reducedMotion?: boolean;
}

const backdropCache = new Map<string, HTMLCanvasElement>();
const MAX_BACKDROP_CACHE = 8;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;

  return [
    Number.parseInt(clean.slice(0, 2), 16) || 0,
    Number.parseInt(clean.slice(2, 4), 16) || 0,
    Number.parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

function blendHex(a: string, b: string, ratio: number): string {
  const r = clamp(ratio, 0, 1);
  const ca = parseHex(a);
  const cb = parseHex(b);
  const cr = Math.round(ca[0] + (cb[0] - ca[0]) * r);
  const cg = Math.round(ca[1] + (cb[1] - ca[1]) * r);
  const cbv = Math.round(ca[2] + (cb[2] - ca[2]) * r);

  return `rgb(${cr},${cg},${cbv})`;
}

function fillRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, size = 1) {
  fillRect(ctx, x, y, size, size, color);
}

function pixelLine(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string, size = 1) {
  const steps = Math.ceil(Math.max(Math.abs(x0 - x1), Math.abs(y0 - y1), 1));
  ctx.fillStyle = color;

  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    ctx.fillRect(Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t), size, size);
  }
}

function disk(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string, squash = 1) {
  ctx.fillStyle = color;
  const maxJ = Math.floor(radius * squash);

  for (let j = -maxJ; j <= maxJ; j += 1) {
    const half = Math.round(Math.sqrt(Math.max(0, radius * radius - (j * j) / (squash * squash))));
    ctx.fillRect(Math.round(x - half), Math.round(y + j), half * 2 + 1, 1);
  }
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string, alpha: number) {
  const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
  grad.addColorStop(0, color);
  grad.addColorStop(1, `${color}00`);
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.fillStyle = grad;
  ctx.fillRect(Math.round(x - radius), Math.round(y - radius), Math.round(radius * 2), Math.round(radius * 2));
  ctx.restore();
}

function buildBackdropCanvas(layout: ArenaLayout): HTMLCanvasElement {
  const key = `${layout.seed}:${layout.width}x${layout.height}`;
  const cached = backdropCache.get(key);

  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext('2d');

  if (!ctx) return canvas;

  const rng = createRng(layout.seedHash ^ 0x51f23);
  const randInt = (min: number, max: number) => Math.floor(min + (max - min) * rng());
  const { width: w, height: h, floorY } = layout;
  const { night, haze, light, stone, green, moss, fire } = layout.biome;

  // Deep cavern vertical haze gradient + off-center atmospheric depth glow.
  for (let y = 0; y < h; y += 1) {
    fillRect(ctx, 0, y, w, 1, blendHex(night, haze, 0.22 + 0.55 * Math.sin((y / h) * Math.PI)));
  }

  glow(ctx, randInt(w * 0.24, w * 0.76), randInt(60, floorY - 28), 165, light, 0.76);

  // Three parallax cavern silhouette layers with stalactites & rock ridges.
  for (let layer = 0; layer < 3; layer += 1) {
    const shade = blendHex(haze, night, 0.42 + layer * 0.22);
    let x = randInt(-70, 20);

    while (x < w) {
      const span = randInt(18, 82);
      const topH = randInt(8, layer ? 86 : 142);
      const lowH = randInt(16, layer ? 96 : 138);

      for (let u = 0; u < span; u += 2) {
        const edge = Math.min(u, span - u);
        const factor = Math.min(1, edge / 13);
        fillRect(ctx, x + u, 0, 2, factor * topH + randInt(0, 7), shade);
        fillRect(ctx, x + u, h - factor * lowH - randInt(0, 7), 2, lowH + 9, shade);
      }

      for (let j = 0; j < 6; j += 1) {
        const sx = x + randInt(0, span);
        const len = randInt(6, 46);

        for (let z = 0; z < len; z += 1) {
          fillRect(ctx, sx + z * 0.14, topH * 0.62 + z, (1 - z / len) * randInt(2, 8), 1, shade);
        }
      }

      x += span + randInt(4, 40);
    }
  }

  // Distant stone pillars.
  for (let i = 0; i < 9; i += 1) {
    const px = randInt(0, w);
    const py = randInt(0, floorY);
    const ph = randInt(6, 48);
    fillRect(ctx, px - 2, py, 5, ph, `${night}77`);
    fillRect(ctx, px - 5, py, 11, 3, `${night}99`);
    fillRect(ctx, px - 5, py + ph, 11, 3, `${night}77`);
  }

  // Organic cavern grain & warm spore lights.
  for (let i = 0; i < 820; i += 1) {
    dot(ctx, randInt(0, w), randInt(0, floorY), rng() > 0.5 ? `${light}26` : `${night}44`, randInt(1, 4));
  }

  for (let i = 0; i < 46; i += 1) {
    const fx = randInt(0, w);
    const fy = randInt(0, floorY);
    glow(ctx, fx, fy, 8, fire, 0.09);
    dot(ctx, fx, fy, `${fire}90`);
  }

  // Render stochastic organic platforms, hanging chains, vines, and glowing flora.
  for (const p of layout.platforms) {
    if (!p.isFloor && rng() < 0.28 && p.y < h * 0.6) {
      for (const cx of [p.x + 7, p.x + p.w - 7]) {
        for (let cy = 0; cy < p.y; cy += 5) {
          fillRect(ctx, cx, cy, 2, 4, night);
          dot(ctx, cx, cy, `${light}75`);
        }
      }
    }

    const wallShelf = p.x === 0 || p.x + p.w === w;
    const baseDepth = wallShelf ? randInt(22, 44) : randInt(10, 24);
    const phase = randInt(0, 50);
    const peak = randInt(p.w * 0.22, p.w * 0.78);

    for (let u = 0; u < p.w; u += 1) {
      const taper = wallShelf
        ? (p.x === 0 ? 1 - u / p.w : u / p.w)
        : Math.min(1, (Math.min(u, p.w - u) + 4) / 14) * (1 - 0.55 * (Math.abs(peak - u) / p.w));

      const depth = p.isFloor
        ? h - p.y
        : Math.max(5, Math.floor((baseDepth + 4 * Math.sin(u * 0.24 + phase) + randInt(-2, 3)) * taper));

      fillRect(ctx, p.x + u, p.y, 1, depth, night);
      fillRect(ctx, p.x + u, p.y, 1, depth * 0.67, stone);
      fillRect(ctx, p.x + u, p.y, 1, randInt(2, 6), green);
      fillRect(ctx, p.x + u, p.y - randInt(0, 3), 1, randInt(2, 4), rng() > 0.55 ? moss : green);

      if (u % 4 === 0 && depth > 4) {
        const crackY = randInt(3, depth);
        fillRect(ctx, p.x + u, p.y + crackY, randInt(1, 5), randInt(1, 4), rng() < 0.5 ? `${light}66` : `${night}ad`);
      }

      if (!p.isFloor && rng() < 0.08) {
        const vineLen = randInt(5, 28);

        for (let z = 0; z < vineLen; z += 1) {
          const vx = p.x + u + Math.sin(z * 0.31) * 1.7;
          dot(ctx, vx, p.y + z, green);

          if (z % 4 === 0) fillRect(ctx, vx - 1, p.y + z, 3, 1, `${moss}95`);
        }
      }
    }

    fillRect(ctx, p.x, p.y, p.w, 1, moss);

    const floraCount = Math.floor(p.w / 28);

    for (let i = 0; i < floraCount; i += 1) {
      const fx = p.x + randInt(4, Math.max(5, p.w - 4));
      const stem = randInt(3, 10);
      pixelLine(ctx, fx, p.y - 1, fx + 1, p.y - stem, green);
      fillRect(ctx, fx - 1, p.y - stem - 1, randInt(3, 6), 2, rng() < 0.55 ? fire : moss);
      dot(ctx, fx, p.y - stem - 2, WHITE);
      glow(ctx, fx, p.y - stem, 11, fire, 0.24);
    }
  }

  // Jagged left and right cavern walls.
  for (let side = 0; side < 2; side += 1) {
    for (let y = 0; y < h; y += 1) {
      const wallW = 4 + Math.sin(0.05 * y + side) * 3 + randInt(0, 5);
      fillRect(ctx, side ? w - wallW : 0, y, wallW, 1, night);
    }
  }

  if (backdropCache.size >= MAX_BACKDROP_CACHE) {
    const oldest = backdropCache.keys().next().value;

    if (oldest !== undefined) backdropCache.delete(oldest);
  }

  backdropCache.set(key, canvas);

  return canvas;
}

function drawCrown(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  fillRect(ctx, x - 6, y - 4, 13, 6, INK);
  fillRect(ctx, x - 5, y - 3, 11, 4, color);

  for (let k = -1; k <= 1; k += 1) {
    const h = k === 0 ? 6 : 4;
    fillRect(ctx, x + k * 5 - 1, y - h - 2, 3, h, INK);
    fillRect(ctx, x + k * 5 - 1, y - h - 1, 3, h - 1, color);
    dot(ctx, x + k * 5, y - h - 1, WHITE);
  }

  fillRect(ctx, x - 4, y, 9, 1, WHITE);
}

function drawFace(ctx: CanvasRenderingContext2D, slot: FighterSlot, color: string, flash = false) {
  const main = flash ? WHITE : color;
  const dark = flash ? WHITE : blendHex(color, INK, 0.48);
  const lit = flash ? WHITE : blendHex(color, WHITE, 0.5);

  fillRect(ctx, -4, -18, 8, 8, INK);
  fillRect(ctx, -3, -19, 6, 2, INK);
  fillRect(ctx, -3, -18, 6, 6, main);
  fillRect(ctx, -2, -18, 4, 1, lit);
  fillRect(ctx, -1, -16, 5, 4, INK);
  fillRect(ctx, 1, -15, 2, 1, WHITE);
  fillRect(ctx, -3, -14, 2, 3, dark);

  if (slot === 1) {
    pixelLine(ctx, -3, -17, -6, -21, main, 2);
    dot(ctx, -6, -21, WHITE);
    fillRect(ctx, -4, -17, 6, 1, lit);
  } else if (slot === 2) {
    fillRect(ctx, -6, -17, 10, 1, WHITE);
    pixelLine(ctx, -4, -17, -7, -15, main);
  } else if (slot === 3) {
    fillRect(ctx, -1, -21, 2, 4, main);
    fillRect(ctx, -4, -16, 8, 1, lit);
  } else {
    fillRect(ctx, -5, -17, 2, 4, main);
    fillRect(ctx, -4, -19, 7, 1, lit);
    fillRect(ctx, 2, -20, 1, 3, main);
  }
}

export function drawFighterPortrait(ctx: CanvasRenderingContext2D, slot: FighterSlot, flip = false) {
  const faction = factionForSlot(slot);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.save();
  ctx.translate(ctx.canvas.width * 0.5, ctx.canvas.height * 1.48);
  const scale = ctx.canvas.width / 15;
  ctx.scale(flip ? -scale : scale, scale);
  drawFace(ctx, slot, faction.primary, false);
  ctx.restore();
}

function drawFighter(ctx: CanvasRenderingContext2D, fighter: ArenaFighter, state: ArenaState, reducedMotion: boolean) {
  const { x, y, slot, vx, dir, faction } = fighter;
  const flash = fighter.hitFlash > 0 && !reducedMotion;
  const color = flash ? WHITE : faction.primary;
  const shade = flash ? WHITE : blendHex(faction.primary, INK, 0.55);
  const trim = flash ? WHITE : blendHex(faction.primary, WHITE, 0.6);
  const isLeader = state.leaderSlot === slot && (state.dominance > 0.16 || state.finisherTriggered);
  const isWinner = state.finisherTriggered && state.winnerSlots.includes(slot);
  const lean = clamp(Math.round((vx * dir) / 136), -2, 3);
  const stride = fighter.floorIndex >= 0 ? Math.round(Math.sin(fighter.run * 0.22) * 2) : 2;
  const clock = reducedMotion ? 0 : state.clock;

  if (isLeader) {
    glow(ctx, x, y - 9, 23, faction.primary, 0.24);
    drawCrown(ctx, Math.round(x), Math.round(y) - 23, faction.primary);
  }

  // Subtle self indicator above local player when 3+ racers share the cavern.
  if (fighter.isSelf && state.fighters.length > 2) {
    const markerY = Math.round(y) - (isLeader ? 33 : 24) + (Math.sin(clock * 4) > 0 ? 0 : 1);
    fillRect(ctx, x - 2, markerY, 5, 1, faction.light);
    fillRect(ctx, x - 1, markerY + 1, 3, 1, faction.light);
    dot(ctx, x, markerY + 2, WHITE);
  }

  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(dir, 1);

  // Legs with running stride or airborne tuck.
  for (const side of [-1, 1]) {
    const lift = side === 1 && fighter.floorIndex < 0 ? -2 : 0;
    pixelLine(ctx, side, -5, side * (2 + stride), lift - 2, INK, 2);
    fillRect(ctx, side * (2 + stride), lift - 2, 3, 2, side > 0 ? trim : shade);
  }

  // 8-segment velocity-reactive flowing Noita cloak/cape.
  for (let j = 0; j < 8; j += 1) {
    const wave = reducedMotion ? 0 : Math.sin(clock * 11 + j * 0.42 + slot) * j * 0.21;
    const u = (1 - j / 8) * lean + wave - j * (0.35 + clamp(vx * dir * 0.002, -0.4, 0.85));
    const v = -12 + j - (Math.min(5, Math.abs(vx) / 85) * j) / 7;
    fillRect(ctx, u - 4, v, 7, 2, INK);
    fillRect(ctx, u - 3, v, 5, 1, j % 3 === 0 ? color : shade);
    dot(ctx, u - 3, v, trim);
  }

  // Torso & tunic belt.
  fillRect(ctx, -3, -11, 7, 8, INK);
  fillRect(ctx, -2, -11, 5, 7, shade);
  fillRect(ctx, 1, -11, 2, 6, color);
  fillRect(ctx, -2, -7, 5, 1, '#ddab6f');

  // Head & scarf collar leaning into movement.
  ctx.save();
  ctx.translate(lean, 0);
  drawFace(ctx, slot, faction.primary, flash);
  fillRect(ctx, -4, -12, 8, 2, color);
  fillRect(ctx, -2, -12, 6, 1, trim);
  ctx.restore();

  // Equipped weapon rendered according to live WPM tier.
  const weapon = WEAPONS[fighter.weaponTier] ?? WEAPONS[0]!;
  const swingRatio = clamp((fighter.swingUntil - clock) / 0.135, 0, 1);
  const fumbled = fighter.fumbleUntil > clock;
  const swapBlink = fighter.swapFlash > 0 && Math.floor(fighter.swapFlash * 28) % 2 === 1;

  if (!swapBlink) {
    ctx.save();
    ctx.translate(2 + lean, -9);
    const localAim = dir > 0 ? fighter.angle : Math.PI - fighter.angle;

    const rot = isWinner
      ? -1.35
      : fumbled
        ? 1.15
        : swingRatio > 0
          ? localAim + (swingRatio - 0.5) * 2.4
          : weapon.kind === 'melee'
            ? -0.75
            : fighter.fireUntil > clock
              ? localAim
              : 0;

    ctx.rotate(rot);

    const len = weapon.length;

    if (weapon.kind === 'melee') {
      fillRect(ctx, 0, -1, len, 3, INK);

      if (weapon.id === 'twig' || weapon.id === 'stick' || weapon.id === 'club') {
        fillRect(ctx, 1, 0, len - 1, 1, '#f6bd73');

        if (weapon.id === 'stick') pixelLine(ctx, 8, 0, 11, -3, '#f6bd73');

        if (weapon.id === 'club') fillRect(ctx, len - 4, -2, 4, 4, '#d99a54');
      } else {
        fillRect(ctx, 1, 0, len - 1, 1, WHITE);
        fillRect(ctx, 4, -2, 1, 5, '#ecb55f');
        fillRect(ctx, 5, -1, Math.max(2, len - 6), 1, color);
      }
    } else {
      fillRect(ctx, 1, -3, len, 5, INK);
      fillRect(ctx, 2, -2, len - 2, 2, weapon.tier >= 7 ? color : '#a2a3bf');
      fillRect(ctx, 2, -2, len - 2, 1, WHITE);
      fillRect(ctx, 3, 0, 2, 3, INK);

      if (weapon.tier >= 7) {
        fillRect(ctx, len - 4, -4, 4, 7, color);
        fillRect(ctx, len - 2, -3, 1, 5, WHITE);
      }

      if (weapon.tier === 9) {
        fillRect(ctx, 3, -5, 7, 2, color);
        dot(ctx, 6, -5, WHITE);
      }
    }

    dot(ctx, 1, 0, trim, 2);
    ctx.restore();
  }

  ctx.restore();

  // Melee slash arc in world space.
  if (swingRatio > 0 && !reducedMotion) {
    const center = fighter.angle + (swingRatio - 0.5) * 2.4;
    const arcRadius = weapon.id === 'knife' ? 14 : weapon.id === 'sword' ? 22 : 18;

    for (let j = -12; j <= 12; j += 1) {
      const a = center + j * 0.065;
      const r = arcRadius - Math.abs(j) * 0.24;
      dot(ctx, x + r * Math.cos(a), y - 9 + r * Math.sin(a), j < 0 ? faction.primary : WHITE, 2);
    }
  }

  // Typo fumble & stall daze feedback cues.
  if (fighter.fumbleUntil > clock && !reducedMotion) {
    fillRect(ctx, x, y - 27, 2, 4, '#ff929f');
    fillRect(ctx, x, y - 22, 2, 2, '#ff929f');
  } else if (fighter.dazed && !reducedMotion) {
    const orbit = clock * 7;
    dot(ctx, x + Math.cos(orbit) * 6, y - 24 + Math.sin(orbit) * 2, WHITE, 2);
    dot(ctx, x - Math.cos(orbit) * 6, y - 24 - Math.sin(orbit) * 2, faction.light, 2);
  }
}

function paintAtmosphereWash(ctx: CanvasRenderingContext2D, color: string, strength: number, w: number, h: number) {
  if (strength <= 0.01) return;
  ctx.save();
  ctx.globalCompositeOperation = 'color';
  ctx.globalAlpha = clamp(strength * 0.34, 0, 0.4);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = clamp(strength * 0.06, 0, 0.08);
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

export function renderArena(ctx: CanvasRenderingContext2D, state: ArenaState, options: RenderArenaOptions = {}) {
  const reducedMotion = Boolean(options.reducedMotion);
  const { layout } = state;
  const { width: w, height: h, floorY } = layout;

  ctx.imageSmoothingEnabled = false;
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  if (!reducedMotion && state.shake > 0.2) {
    const sx = Math.round((Math.sin(state.clock * 79) * 0.5 + Math.cos(state.clock * 113) * 0.5) * state.shake);
    const sy = Math.round(Math.cos(state.clock * 97) * state.shake * 0.65);
    ctx.translate(sx, sy);
  }

  const backdrop = buildBackdropCanvas(layout);
  ctx.drawImage(backdrop, 0, 0);

  const leaderColor = state.leaderSlot ? factionForSlot(state.leaderSlot).primary : layout.biome.moss;
  const hasLeader = state.leaderSlot !== null && state.dominance > 0.08;

  // Whole-arena leader color atmosphere wash + radial tide-turn sweep on lead changes.
  if (state.tideWave && !reducedMotion) {
    const wave = state.tideWave;
    const maxRadius = Math.hypot(w, h);
    const radius = wave.progress * maxRadius;

    if (wave.oldColor && wave.oldStrength > 0.05) {
      paintAtmosphereWash(ctx, wave.oldColor, wave.oldStrength * (1 - wave.progress), w, h);
    }

    ctx.save();
    ctx.beginPath();
    ctx.arc(wave.originX, wave.originY, radius, 0, Math.PI * 2);
    ctx.clip();
    paintAtmosphereWash(ctx, wave.color, Math.max(state.dominance, 0.55), w, h);
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = wave.color;
    ctx.globalAlpha = (1 - wave.progress) * 0.72;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(wave.originX, wave.originY, Math.max(1, radius), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (hasLeader) {
    paintAtmosphereWash(ctx, leaderColor, state.dominance, w, h);
  }

  // Leader-colored rim lighting along every platform edge and corner beacon.
  const rimAlpha = hasLeader ? 0.35 + state.dominance * 0.65 : 0.28;

  for (const p of layout.platforms) {
    ctx.save();
    ctx.globalAlpha = rimAlpha;
    fillRect(ctx, p.x, p.y, p.w, 1, leaderColor);
    fillRect(ctx, p.x, p.y + 1, p.w, 2, `${leaderColor}44`);
    ctx.restore();

    for (const bx of [p.x + 5, p.x + p.w - 6]) {
      dot(ctx, bx, p.y, leaderColor, 2);
      glow(ctx, bx, p.y, 12, leaderColor, 0.28 * rimAlpha);
    }
  }

  // Launch vents rising upward in the leader's color.
  for (const vent of layout.vents) {
    glow(ctx, vent.x, vent.y - 7, 20, leaderColor, 0.36);

    if (!reducedMotion) {
      for (let j = 0; j < 12; j += 1) {
        const rise = (state.clock * 51 + j * 7) % 24;
        fillRect(ctx, vent.x + Math.sin(j * 4 + rise * 0.2) * 6, vent.y - rise, 1, 3, rise > 15 ? `${leaderColor}88` : leaderColor);
      }
    }
  }

  // Ambient drifting cavern embers.
  if (!reducedMotion) {
    const emberColor = `${layout.biome.fire}ac`;

    for (let j = 0; j < 38; j += 1) {
      const ex = (j * 137 + state.clock * 7) % w;
      const ey = (j * 31 + Math.sin(state.clock + j) * 5 + floorY) % floorY;
      dot(ctx, ex, ey, emberColor);
    }
  }

  // High-velocity fighter trails & grounded shadows.
  for (const fighter of state.fighters) {
    if (!fighter.connected || fighter.left || fighter.koHidden) continue;

    if (!reducedMotion && Math.abs(fighter.vx) + Math.abs(fighter.vy) > 165) {
      for (let j = 1; j < fighter.trail.length; j += 1) {
        const prev = fighter.trail[j - 1]!;
        const curr = fighter.trail[j]!;
        ctx.save();
        ctx.globalAlpha = j * 0.042;
        pixelLine(ctx, prev.x, prev.y, curr.x, curr.y, fighter.faction.primary, j > 9 ? 4 : 2);
        ctx.restore();
      }
    }

    if (fighter.floorIndex >= 0) {
      disk(ctx, fighter.x, fighter.y, 6, '#100d21aa', 0.19);
    }
  }

  // Projectiles & piercing railgun beams.
  if (!reducedMotion) {
    for (const beam of state.beams) {
      const ratio = clamp(beam.life / beam.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = ratio * 0.85;
      pixelLine(ctx, beam.x0, beam.y0, beam.x1, beam.y1, beam.color, beam.width);
      pixelLine(ctx, beam.x0, beam.y0, beam.x1, beam.y1, WHITE, 1);
      ctx.restore();
    }

    for (const shot of state.projectiles) {
      glow(ctx, shot.x, shot.y, shot.tier >= 7 ? 17 : 13, shot.color, 0.65);
      pixelLine(ctx, shot.x - shot.vx * 0.029, shot.y - shot.vy * 0.029, shot.x, shot.y, shot.color, shot.tier >= 7 ? 3 : 2);
      disk(ctx, shot.x, shot.y, shot.tier >= 7 ? 2 : 1, WHITE);
    }
  }

  // Draw non-leaders first, leader on top so the crown & cloak always read cleanly.
  for (const fighter of state.fighters) {
    if (!fighter.connected || fighter.left || fighter.koHidden || fighter.slot === state.leaderSlot) continue;
    drawFighter(ctx, fighter, state, reducedMotion);
  }

  if (state.leaderSlot !== null) {
    const leader = state.fighters.find((f) => f.slot === state.leaderSlot);

    if (leader && leader.connected && !leader.left && !leader.koHidden) {
      drawFighter(ctx, leader, state, reducedMotion);
    }
  }

  // Particle sparks & impact flash.
  if (!reducedMotion) {
    for (const spark of state.sparks) {
      ctx.save();
      ctx.globalAlpha = clamp((spark.life / spark.maxLife) * 1.4, 0, 1);
      pixelLine(ctx, spark.x, spark.y, spark.x - spark.vx * 0.02, spark.y - spark.vy * 0.02, spark.color, spark.size);
      ctx.restore();
    }

    if (state.flash > 0) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.save();
      ctx.globalAlpha = Math.min(0.32, state.flash * 2.4);
      ctx.fillStyle = WHITE;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }
}
