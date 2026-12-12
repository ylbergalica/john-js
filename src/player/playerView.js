// Player visuals: the wobbling blob body, trailing tail followers, swing and parry
// sprites, the hurt flash/blink (derived from the time of the last hit), the dash's stretch,
// afterimages and trails (DashView), the Exalted state's fire and wings (ExaltedView), and
// the body trembling, buckling and caving in as the player dies (PlayerDeath.posed).
import { AlphaFilter, BlurFilter, Container, MeshSimple, Sprite, Texture } from 'pixi.js';
import { EXALTED_FX, FIXED_DT, FX, PLAYER, PARTICLES } from '../data/config.js';
import { lerp, lerpColor, smoothDamp, smoothStep01, TAU } from '../engine/math.js';
import { anims, tex } from '../render/assets.js';
import { PARRY_PAD } from '../render/sprites/combat.js';
import { FrameAnim } from '../render/fx.js';
import { DashView } from './dashView.js';
import { ExaltedView, exaltedRed } from './exaltedView.js';

const B = PLAYER.blob, T = PLAYER.tail, A = PLAYER.attack, P = PLAYER.parry, HF = PLAYER.hitFeedback;
const SWINGS = ['first_swing', 'second_swing', 'third_swing', 'fourth_swing'];
const TRAIL_STRIDE = Math.max(1, Math.ceil(T.delayPerFollower / FIXED_DT)); // samples between followers

export class PlayerView {
  constructor(player) {
    this.player = player;
    const layers = player.world.layers;
    const { x, y } = player.body.pos;

    // Tail followers trail recorded physics positions, each a bit smaller and laggier.
    this.trail = Array.from({ length: TRAIL_STRIDE * T.followerCount + 1 }, () => ({ x, y }));
    this.followers = Array.from({ length: T.followerCount }, (_, i) => {
      const sprite = new Sprite(tex.tail);
      const size = Math.max(0.1, T.firstFollowerScale - T.scaleStep * i);
      sprite.anchor.set(0.5);
      sprite.width = sprite.height = size;
      const alpha = Math.max(0, Math.min(1, T.firstFollowerAlpha - T.alphaStep * i));
      sprite.alpha = alpha;
      sprite.position.set(x, y);
      sprite.zIndex = T.followerCount - i; // nearer followers draw over farther ones
      layers.playerBack.addChild(sprite);
      return { sprite, size, alpha, x, y, vx: { v: 0 }, vy: { v: 0 }, smoothTime: T.baseSmoothTime + T.smoothTimeStep * i };
    });

    this.body = new Container();
    this.tailSource = new Sprite(tex.tail);
    this.tailSource.anchor.set(0.5);
    this.tailSource.width = this.tailSource.height = T.sourceScale;
    this.blob = new BlobMesh(Math.max(3, B.resolution));
    this.body.addChild(this.tailSource, this.blob.outline, this.blob.fill);
    layers.player.addChild(this.body);
    this.fade = new AlphaFilter(); // fades the body as one piece (Player.bodyAlpha), so the tail doesn't show through
    this.faded = false;
    this.waveTime = 0;
    this.breathingTime = 0;
    this.flashing = false;

    // Swing sprites ride on the attack point, the parry's on its own, each turned the way it
    // was aimed as it started (Player.attackFacing, parryFacing), not with the live aim.
    this.attackPoint = new Container();
    layers.player.addChild(this.attackPoint);
    this.swings = SWINGS.map((name) => {
      const sprite = new Sprite(anims[name][0]);
      sprite.anchor.set(0.5);
      sprite.width = sprite.height = A.visualSize;
      sprite.visible = false;
      this.attackPoint.addChild(sprite);
      return new FrameAnim(sprite, anims[name]);
    });
    this.swingIndex = 0;
    // Scaled `P.size` about the player's centre, as the parry's hitbox is.
    const parry = new Sprite(anims.parry[0]);
    parry.anchor.set(0.5);
    parry.position.set(P.look.forward * P.size - A.attackRange, 0);
    parry.width = P.look.width * P.size * (1 + 2 * PARRY_PAD);
    parry.height = P.look.height * P.size * (1 + 2 * PARRY_PAD);
    parry.visible = false;
    this.parryPoint = new Container();
    layers.player.addChild(this.parryPoint);
    this.parryPoint.addChild(parry);
    this.parryAnim = new FrameAnim(parry, anims.parry, { fps: anims.parry.length / P.clipLength });
    this.parryFade = null; // seconds into fading out, once the parry has run out (see fadeParry)
    // Soft glows under the swings and parry, the same frames blurred and added, shown only
    // when an aspect gives them one (its identity's glow).
    this.glowBlur = new BlurFilter({ strength: 5, quality: 3 });
    const glowUnder = (s) => {
      const g = new Sprite(s.texture);
      g.anchor.set(0.5);
      g.blendMode = 'add';
      g.filters = [this.glowBlur];
      g.visible = false;
      s.parent.addChildAt(g, 0);
      return [s, g];
    };
    this.glows = [...this.swings.map((a) => glowUnder(a.sprite)), glowUnder(parry)];

    this.dash = new DashView(player);
    this.exalted = new ExaltedView(player);
    this.tint = 0xffffff; // white, warming to EXALTED_FX.tint while Exalted
    this.swingTint = 0xffffff; // the swings' and parry's: white, or an aspect's (AspectController.identity), warming the same way
  }

  playSwing() {
    this.hideSwing();
    const anim = this.swings[this.swingIndex];
    this.swingIndex = (this.swingIndex + 1) % this.swings.length;
    anim.sprite.visible = true;
    anim.play(FX.swingAnimSpeed);
  }

  hideSwing() {
    for (const a of this.swings) { a.sprite.visible = false; a.stop(); }
  }

  playDash(dir) {
    this.dash.start(dir);
  }

  playParry() {
    this.parryFade = null;
    this.parryAnim.frames = anims[this.player.aspects.parryLook ?? 'parry']; // an aspect's own, as long and laid out the same
    this.parryAnim.sprite.alpha = 1;
    this.parryAnim.sprite.visible = true;
    this.parryAnim.play(P.clipLength / (this.player.parryDuration + P.fadeTime)); // still sweeping as it fades
  }

  hideParry() {
    this.parryFade = null;
    this.parryAnim.sprite.visible = false;
    this.parryAnim.stop();
  }

  // The parry's window ran out: its look fades away over P.fadeTime rather than vanishing.
  fadeParry() { this.parryFade = 0; }

  // `level` is the parry streak beyond the first (0 … comboMax - 1); each one grows the flash
  // and sparks and warms their colour, and the top of the streak adds a backward flash and a nova.
  playParryConnect(pos, level = 0) {
    const f = this.player.parryFacing;
    const fx = this.player.world.effects;
    const angle = Math.atan2(f.y, f.x);
    const g = 1 + FX.parryComboGrowth * level, warmth = level / (P.comboMax - 1);
    const grow = (o) => ({
      ...o, count: Math.round(o.count * g), speed: o.speed * g, size: o.size * g,
      color: lerpColor(o.color, FX.parryComboColor, warmth),
    });
    fx.playOnce(anims.parry_connect, pos.x, pos.y, angle, FX.parryConnectSize * g, this.swingTint);
    fx.burst(pos.x, pos.y, angle, grow(PARTICLES.parryConnect));
    fx.burst(pos.x, pos.y, angle, grow(PARTICLES.parryConnectRing));
    if (level < P.comboMax - 1) return;
    fx.playOnce(anims.parry_connect, pos.x, pos.y, angle + Math.PI, FX.parryConnectSize * g * 0.6, this.swingTint);
    fx.burst(pos.x, pos.y, angle, PARTICLES.parryComboNova);
  }

  playHitImpact(pos) {
    const f = this.player.swingFacing;
    const angle = Math.atan2(f.y, f.x) + (Math.random() * 2 - 1) * FX.hitImpactJitter;
    this.player.world.effects.playOnce(anims.hit_impact, pos.x, pos.y, angle, FX.hitImpactSize);
  }

  // Called every simulation step with the post-physics position.
  recordTrail() {
    const last = this.trail.pop();
    last.x = this.player.body.pos.x;
    last.y = this.player.body.pos.y;
    this.trail.unshift(last);
  }

  render(alpha, dt) {
    const player = this.player, death = player.death;
    const pose = death?.posed(player.now - (1 - alpha) * FIXED_DT); // dying: trembling, writhing, caving in
    const writhe = pose?.writhe ?? 0;
    this.waveTime += dt * B.waveSpeed * (1 + writhe * 40);
    this.breathingTime += dt;
    this.blob.update(this.waveTime, this.breathingTime, writhe);

    const p = player.body.lerpPos(alpha);
    this.body.position.set(p.x + (pose?.x ?? 0), p.y + (pose?.y ?? 0));
    this.exalted.throes = pose?.throes ?? 0;
    this.exalted.render(p, dt);
    death?.render(dt);
    const identity = player.aspects?.identity, red = exaltedRed(EXALTED_FX.tint, identity);
    this.dash.render(p, dt, this.exalted.glow, red);
    this.dash.shape(this.body, PLAYER.scale * player.sizeScale * player.bodyScale * (pose?.scale ?? 1));
    this.tint = lerpColor(0xffffff, red, this.exalted.glow);
    this.swingTint = lerpColor(identity?.swing ?? 0xffffff, red, this.exalted.glow);
    const outline = lerpColor(B.outlineColor, red, this.exalted.glow);
    this.blob.outline.tint = death ? death.outline(outline) : outline;
    for (const a of this.swings) a.sprite.tint = this.swingTint;
    this.parryAnim.sprite.tint = this.swingTint;

    for (const [point, f] of [[this.attackPoint, player.attackFacing], [this.parryPoint, player.parryFacing]]) {
      point.position.set(p.x + f.x * A.attackRange, p.y + f.y * A.attackRange);
      point.rotation = Math.atan2(f.y, f.x);
      point.scale.set(player.sizeScale);
    }
    for (const a of this.swings) a.update(dt);
    this.parryAnim.update(dt);
    if (this.parryFade !== null) {
      this.parryFade += dt;
      const k = this.parryFade / P.fadeTime;
      if (k >= 1) this.hideParry();
      else this.parryAnim.sprite.alpha = 1 - smoothStep01(k);
    }
    // The glows follow their swing or parry frame for frame, fading as Exalted warms it.
    const G = identity?.glow, ga = G ? G.alpha * (1 - this.exalted.glow) : 0;
    if (G) this.glowBlur.strength = G.blur;
    for (const [s, g] of this.glows) {
      g.visible = s.visible && ga > 0.005;
      if (!g.visible) continue;
      g.texture = s.texture;
      g.position.copyFrom(s.position);
      g.scale.copyFrom(s.scale);
      g.rotation = s.rotation;
      g.tint = G.color;
      g.alpha = s.alpha * ga;
    }

    // Dying, the followers are drawn into the body and shrink with it as it caves in.
    const pull = pose?.pull ?? 0, shrink = (pose?.scale ?? 1) * (1 - 0.5 * pull) * player.bodyScale;
    this.followers.forEach((fl, i) => {
      // Turned to mist, the tail is held in the body, so it grows back out of it.
      if (player.shrouded) { fl.x = p.x; fl.y = p.y; fl.vx.v = fl.vy.v = 0; }
      const target = this.trail[Math.min(this.trail.length - 1, (i + 1) * TRAIL_STRIDE)];
      fl.x = smoothDamp(fl.x, target.x, fl.vx, fl.smoothTime, dt);
      fl.y = smoothDamp(fl.y, target.y, fl.vy, fl.smoothTime, dt);
      fl.sprite.position.set(lerp(fl.x, this.body.x, pull), lerp(fl.y, this.body.y, pull));
      fl.sprite.width = fl.sprite.height = fl.size * shrink;
    });

    // Hurt feedback: solid white flash, then blink until invincibility ends.
    const since = player.now - player.lastHitAt;
    const flashing = since < HF.flashDuration;
    const blinking = !flashing && !death && since < PLAYER.health.invincibilityDuration;
    const visible = !player.hidden && !player.shrouded && (!blinking || Math.floor((since - HF.flashDuration) / Math.max(0.01, HF.blinkInterval)) % 2 === 1);
    this.setFlash(flashing || player.alight || !!pose?.white);
    this.body.visible = visible;
    // The tail's ring warms with the outline (and, dying, flushes and heats with it), but
    // the hurt flash stays white.
    const tailTint = this.flashing ? 0xffffff : death ? this.blob.outline.tint : this.tint;
    this.tailSource.tint = tailTint;
    for (const fl of this.followers) { fl.sprite.visible = visible; fl.sprite.tint = tailTint; fl.sprite.alpha = fl.alpha * player.bodyAlpha; }
    this.fade.alpha = player.bodyAlpha;
    const faded = player.bodyAlpha < 1;
    if (faded !== this.faded) this.body.filters = (this.faded = faded) ? [this.fade] : null;
  }

  setFlash(on) {
    if (on === this.flashing) return;
    this.flashing = on;
    const tail = on ? tex.tail_white : tex.tail;
    this.tailSource.texture = tail;
    for (const fl of this.followers) fl.sprite.texture = tail;
    this.blob.fill.tint = on ? 0xffffff : B.fillColor;
  }

  destroy() {
    this.body.destroy({ children: true });
    this.fade.destroy();
    this.attackPoint.destroy({ children: true });
    this.parryPoint.destroy({ children: true });
    this.exalted.destroy();
    this.dash.destroy();
    for (const fl of this.followers) fl.sprite.destroy();
  }
}

// Wobbling, breathing circle drawn as two meshes (outline band + fill) whose vertex
// buffers are rewritten each frame — no re-triangulation.
export class BlobMesh {
  constructor(n) {
    this.n = n;
    const fanIdx = [], bandIdx = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      fanIdx.push(0, i + 1, j + 1);
      bandIdx.push(i, j, n + i, j, n + j, n + i); // outer ring 0..n-1, inner ring n..2n-1
    }
    this.fill = new MeshSimple({
      texture: Texture.WHITE,
      vertices: new Float32Array((n + 1) * 2),
      uvs: new Float32Array((n + 1) * 2),
      indices: new Uint32Array(fanIdx),
    });
    this.fill.tint = B.fillColor;
    this.outline = new MeshSimple({
      texture: Texture.WHITE,
      vertices: new Float32Array(n * 4),
      uvs: new Float32Array(n * 4),
      indices: new Uint32Array(bandIdx),
    });
    this.outline.tint = B.outlineColor;
  }

  // `writhe`: extra, lumpier wobble (world units), the outline buckling as the player dies.
  update(waveTime, breathingTime, writhe = 0) {
    const maxA = Math.max(0, B.waveAmplitude);
    const minA = Math.min(Math.max(B.breathingCycleLowerBound, 0), maxA);
    const amp = B.breathingCycleDuration > 0
      ? lerp(minA, maxA, 0.5 - 0.5 * Math.cos((breathingTime * TAU) / B.breathingCycleDuration))
      : maxA;
    const n = this.n;
    const fv = this.fill.vertices, ov = this.outline.vertices;
    const thickness = Math.max(0, B.outlineThickness);
    for (let i = 0; i < n; i++) {
      const a = (TAU * i) / n;
      const c = Math.cos(a), s = Math.sin(a);
      let r = B.radius + amp * Math.sin(B.waveCount * a + waveTime);
      if (writhe) r += writhe * (0.6 * Math.sin(4 * a + waveTime * 3.1) + 0.4 * Math.sin(7 * a - waveTime * 4.3));
      const ri = Math.max(0.0001, r - thickness);
      ov[i * 2] = c * r; ov[i * 2 + 1] = s * r;
      ov[(n + i) * 2] = c * ri; ov[(n + i) * 2 + 1] = s * ri;
      fv[(i + 1) * 2] = c * ri; fv[(i + 1) * 2 + 1] = s * ri;
    }
  }
}
