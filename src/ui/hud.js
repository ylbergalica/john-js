// In-run HUD: the floor intro, aspect cooldowns and counters, health and adrenaline (bottom left),
// screen-edge effects (hurt, Exalted), the guardian intro's framing, and the pause menu (with
// the loadout, its details on hover, and the settings from it).
// Reads world state each frame and only touches the DOM on change.
import { h, DomWriter } from './dom.js';
import { BUFFS, HUD, GAME } from '../data/config.js';
import { lerpColor, randRange } from '../engine/math.js';
import { iconUrls } from '../render/assets.js';
import { RunMode } from '../game/session.js';
import { BUFF_KINDS } from '../player/buffs.js';
import { keycap, replay, mistFx, assistBadge } from './common.js';
import { AngerSign } from './angerSign.js';
import { SettingsPanel } from './settings.js';
import { AspectTooltip, setTier } from './tooltip.js';
import { actionLabel, assistsOn } from '../meta/settings.js';

const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
const LOW_HEALTH = 0.3; // fraction at which the health bar starts pulsing
const BUFF_ENDING = 2.5; // seconds left at which a buff's glyph starts blinking

// Crimson mist and embers along the adrenaline bar over a pulsing halo; CSS shows them, and
// how, by the bar's state (ready or Exalted).
function adrenalineFx() {
  const fx = mistFx('adr-fx', { puffs: 32, embers: 10, size: [28, 50], dur: [1.6, 2.6] });
  fx.prepend(h('span', { class: 'adr-halo' }));
  return fx;
}

// Starlight sinking into the health bar while a floor heal streams in: pale-blue mist and
// falling star motes over a soft halo, placed over the part of the bar being filled.
function astralFx() {
  const fx = mistFx('astral-fx', { puffs: 14, embers: 18, y: [0.7, 0.95], size: [18, 30], dur: [0.9, 1.5], emberDur: [0.7, 1.2] });
  fx.prepend(h('span', { class: 'astral-halo' }));
  return fx;
}

// Starlight rekindling an aspect icon when it's back (CSS plays it on the icon's ready class):
// a light sweeps across the box as its rim lights up, a glint flares at its corner, and a
// spray of star motes is thrown up off its top edge, fanning outward, to hang and fade.
const READY_MOTES = 16;

function readyFx() {
  const mote = () => {
    const x = randRange(0, 1);
    const el = h('span', { class: 'rf-mote' });
    el.style.cssText = `--x:${x.toFixed(2)};--s:${randRange(6, 12).toFixed(1)}px;--dx:${((x - 0.5) * 70 + randRange(-14, 14)).toFixed(1)}px;--dy:${randRange(-85, -40).toFixed(1)}px;--t:${randRange(0.9, 1.3).toFixed(2)}s;--d:${randRange(0, 0.12).toFixed(2)}s`;
    return el;
  };
  const fx = h('div', { class: 'ready-fx' },
    h('span', { class: 'rf-sheen' }), h('span', { class: 'rf-rim' }), h('span', { class: 'rf-glint' }),
    Array.from({ length: READY_MOTES }, mote));
  fx.style.setProperty('--glint', `url(${iconUrls.glint})`);
  return fx;
}

export class Hud {
  constructor(root, scene) {
    this.scene = scene;
    this.isRun = scene.session.mode === RunMode.Run;
    this.dom = new DomWriter();

    this.floorIntro = h('div', { class: 'floor-intro' });

    // Bottom left: aspects, health, adrenaline.
    this.icons = h('div', { class: 'aspect-icons' });
    this.healthFill = h('div', { class: 'fill' });
    this.healthTrail = h('div', { class: 'trail' });
    this.healIncoming = h('div', { class: 'incoming' }); // the floor heal still to come, ahead of the fill
    this.health = h('div', { class: 'bar health' }, this.healthTrail, this.healIncoming, this.healthFill);
    this.astralFx = astralFx();
    this.healthWrap = h('div', { class: 'hp' }, this.astralFx, this.health);
    this.adrenalineFill = h('div', { class: 'fill' });
    this.adrenaline = h('div', { class: 'bar adrenaline' }, this.adrenalineFill);
    this.adrenalineWrap = h('div', { class: 'adr' }, adrenalineFx(), this.adrenaline);
    // Buffs held: their glyphs above the aspect icons, draining as they run out.
    this.buffPips = BUFF_KINDS.map((kind) => {
      const cd = h('div', { class: 'cd' });
      const el = h('div', { class: 'buff hidden', style: `--c: ${hex(BUFFS[kind].color)}` }, h('img', { src: iconUrls[`buff_${kind}`], alt: '' }), cd);
      return { kind, el, cd, player: null, grants: 0 };
    });
    this.buffList = h('div', { class: 'buffs' }, this.buffPips.map((b) => b.el));

    this.exaltedGlow = h('div', { class: 'exalted-glow' }); // dark-red screen edges while Exalted
    this.hurtFlash = h('div', { class: 'hurt-flash' });
    this.readyThrob = h('div', { class: 'ready-throb' }); // heartbeat of red at the edges when Exalted becomes ready
    // Guardian intro: red-black vignette and letterbox bars (--focus), fade from black (--fade).
    this.cine = h('div', { class: 'cine' },
      h('div', { class: 'cine-vignette' }), h('div', { class: 'cine-bar top' }), h('div', { class: 'cine-bar bottom' }),
      h('div', { class: 'cine-black' }));
    this.warpWash = h('div', { class: 'warp-wash' }); // white wash taking the exit (World.whiteout)
    this.angerSign = new AngerSign(); // an angry guardian's sign, over it or at the screen's edge

    // Leaving mid-run forfeits the unbanked coins, so Main Menu asks first when there are any.
    this.pauseButtons = h('div', { class: 'pause-buttons' },
      h('button', { class: 'word-button primary', text: 'Resume', onclick: () => scene.resume() }),
      h('button', { class: 'word-button', text: 'Settings', onclick: () => this.settings.open() }),
      h('button', { class: 'word-button', text: 'Main Menu', onclick: () => this.askQuit() }),
    );
    this.quitConfirm = h('div', { class: 'pause-confirm hidden' },
      h('p', { class: 'pause-confirm-text', text: 'Run coins will be lost.' }),
      h('div', { class: 'pause-buttons' },
        h('button', { class: 'word-button primary', text: 'Stay', onclick: () => this.showQuitConfirm(false) }),
        h('button', { class: 'word-button', text: 'Leave', onclick: () => scene.quitToMenu() }),
      ),
    );
    this.pausePanel = h('div', { class: 'pause hidden interactive' },
      h('div', { class: 'pause-card' },
        h('h2', { class: 'pause-title title-in', text: 'Paused' }),
        this.pauseAssist = assistBadge('pause-assist hidden', 'Assisted'), // this run has been played with assists, or one is on
        this.pauseLoadout = h('div', { class: 'pause-loadout' }), // filled as it pauses
        this.pauseButtons,
        this.quitConfirm,
      ),
    );

    this.el = h('div', { class: 'hud' },
      this.exaltedGlow, this.hurtFlash, this.readyThrob, this.cine, this.warpWash, this.floorIntro, this.angerSign.el,
      h('div', { class: 'hud-cluster' },
        this.buffList,
        this.icons,
        this.healthWrap,
        this.adrenalineWrap,
      ),
      this.pausePanel,
    );
    this.settings = new SettingsPanel(this.el);
    this.tips = new AspectTooltip();
    this.el.append(this.tips.el);
    root.append(this.el);

    this.iconsFor = null;
    this.iconSlots = [];
    this.introFor = null; // floorStartedAt of the intro on screen
    this.trackedPlayer = null;
    this.lastHealth = 0;
    this.healFor = null; // the world.floorHeal on screen
    this.adrenalineReady = false;
  }

  setPaused(on) {
    this.el.classList.toggle('paused', on); // also freezes the floor intro's animation
    this.pausePanel.classList.toggle('hidden', !on);
    this.showQuitConfirm(false);
    this.tips.hide();
    if (on) this.showLoadout();
    else this.settings.close();
  }

  // The player's aspects, each in its tier's frame with its details on hover (or focus).
  showLoadout() {
    const aspects = this.scene.world.player?.aspects.aspects ?? [];
    this.pauseLoadout.replaceChildren(...aspects.map(({ data }) => {
      const el = h('button', { class: 'pause-slot', 'aria-label': data.displayName }, h('img', { src: iconUrls[data.icon], alt: '' }));
      this.tips.attach(el, () => data);
      return setTier(el, data);
    }));
    this.pauseLoadout.classList.toggle('hidden', aspects.length === 0);
  }

  askQuit() {
    const { session, world } = this.scene;
    if (!this.isRun || world.player?.death || session.pendingCoins <= 0) { this.scene.quitToMenu(); return; }
    this.showQuitConfirm(true);
  }

  showQuitConfirm(on) {
    this.pauseButtons.classList.toggle('hidden', on);
    this.quitConfirm.classList.toggle('hidden', !on);
  }

  setVisible(on) { this.el.classList.toggle('hidden', !on); }

  update() {
    const { world, session } = this.scene;
    const d = this.dom;

    this.updateFloorIntro(world, session);
    this.updateCine(world.intro);
    d.set(this.warpWash, 'opacity', world.whiteout.toFixed(3));
    d.set(this.pauseAssist, 'hidden', !(this.isRun && (session.assisted || assistsOn())));

    const p = world.livePlayer;
    const px = HUD.pixelsPerHealthPoint;
    if (p) {
      const frac = Math.min(1, Math.max(0, p.healthFraction));
      const width = `${Math.max(0, p.health) * px}px`;
      d.set(this.health, 'width', `${Math.max(1, p.maxHealth) * px}px`);
      d.set(this.healthFill, 'width', width);
      d.set(this.healthTrail, 'width', width); // eases down after a delay (CSS), showing the hit
      d.set(this.health, '--c', hex(lerpColor(HUD.lowHealthColor, HUD.healthyColor, frac))); // fill and glow
      d.set(this.health, '.low', frac <= LOW_HEALTH);
    } else {
      d.set(this.healthFill, 'width', '0px');
      d.set(this.healthTrail, 'width', '0px');
      d.set(this.health, '.low', false);
    }
    this.updateFloorHeal(world, p);
    this.updateHurt(world.player, world);
    this.updateBuffs(p);

    // The bar itself grows as tolerance rises.
    const a = world.adrenaline, apx = HUD.pixelsPerAdrenalinePoint;
    d.set(this.adrenaline, 'width', `${a.max * apx}px`);
    d.set(this.adrenalineFill, 'width', `${(a.current * apx).toFixed(1)}px`);
    d.set(this.adrenaline, '.ready', a.canActivate);
    d.set(this.adrenaline, '.exalted', a.isExalted);
    d.set(this.adrenalineWrap, '.ready', a.canActivate);
    d.set(this.adrenalineWrap, '.exalted', a.isExalted);
    d.set(this.adrenalineWrap, '.purging', !!world.player?.death?.purging); // wrung out of the dying player
    if (a.canActivate && !this.adrenalineReady) { // just became available (adrenalineFull plays with this)
      replay(this.adrenalineWrap, 'surge');
      replay(this.readyThrob, 'on');
    }
    this.adrenalineReady = a.canActivate;
    d.set(this.exaltedGlow, 'opacity', a.isExalted ? '1' : '0');
    d.set(this.exaltedGlow, 'animation-play-state', a.isExalted ? 'running' : 'paused');

    this.updateAspectIcons(p, world.time);
    this.angerSign.update(world, this.scene.alpha);
  }

  // The floor heal (World.carryHealth), once play starts: the bar blooms with starlight, the
  // health to come shows ahead of the fill as it streams in, and a flash when it's all in.
  updateFloorHeal(world, p) {
    const d = this.dom, px = HUD.pixelsPerHealthPoint;
    const fh = p && !world.intro ? world.floorHeal : null;
    const health = Math.max(0, p?.health ?? 0);
    d.set(this.healIncoming, 'width', `${(health + (fh ? fh.amount - fh.applied : 0)) * px}px`);
    d.set(this.healthWrap, '.astral', !!fh);
    if (fh && this.healFor !== fh) {
      d.set(this.astralFx, 'left', `${health * px}px`);
      d.set(this.astralFx, 'width', `${fh.amount * px}px`);
      replay(this.healthWrap, 'astral-surge');
    } else if (!fh && this.healFor && p) {
      replay(this.healthWrap, 'astral-done');
    }
    this.healFor = fh;
  }

  // While the camera shows the guardian the HUD steps aside for the framing.
  updateCine(intro) {
    const d = this.dom;
    d.set(this.el, '.cinematic', !!intro);
    d.set(this.cine, 'hidden', !intro);
    if (!intro) return;
    d.set(this.cine, '--focus', intro.focus.toFixed(3));
    d.set(this.cine, '--fade', intro.fade.toFixed(3));
  }

  // "Floor N" title for the first seconds of each floor (after any guardian intro), built
  // fresh per floor so its CSS entrance replays; the HUD's paused class freezes it with the game.
  updateFloorIntro(world, session) {
    const show = this.isRun && !world.intro && world.time < world.floorStartedAt + GAME.floorIntroDuration;
    if (show && this.introFor !== world.floorStartedAt) {
      this.introFor = world.floorStartedAt;
      const fi = h('div', { class: 'fi' },
        h('div', { class: 'rule fi-rule' }, '✦'),
        h('div', { class: 'fi-title title-in', text: `Floor ${session.floor}` }),
      );
      fi.style.setProperty('--dur', `${GAME.floorIntroDuration}s`);
      this.floorIntro.replaceChildren(fi);
    } else if (!show && this.introFor !== null) {
      this.introFor = null;
      this.floorIntro.replaceChildren();
    }
  }

  // Red screen-edge flash whenever the player loses health (including the killing blow), and
  // the bar flaring when they mend outside a floor heal (a mend orb).
  updateHurt(player, world) {
    if (player !== this.trackedPlayer) {
      this.trackedPlayer = player;
    } else if (player && player.health < this.lastHealth) {
      replay(this.hurtFlash, 'on');
    } else if (player && player.health > this.lastHealth && !world.floorHeal) {
      replay(this.healthWrap, 'mended');
    }
    this.lastHealth = player?.health ?? 0;
  }

  // A glyph per buff held, popping as it's taken (again), draining as it runs out and
  // blinking near the end. A ward holds until it breaks.
  updateBuffs(player) {
    const d = this.dom;
    for (const pip of this.buffPips) {
      const left = player ? player.buffs.left(pip.kind) : 0, time = BUFFS[pip.kind].time;
      d.set(pip.el, 'hidden', left <= 0);
      if (!player) continue;
      const grants = player.buffs.grants[pip.kind];
      if (pip.player !== player) { // a new floor's player: carried-over buffs don't pop
        pip.player = player;
        pip.grants = grants;
      } else if (grants !== pip.grants) {
        pip.grants = grants;
        replay(pip.el, 'gained');
      }
      if (!time || left <= 0) continue;
      const pct = Math.round((1 - left / time) * 200) / 2;
      d.set(pip.cd, 'background', `conic-gradient(${HUD.cooldownOverlay} ${pct}%, transparent ${pct}%)`);
      d.set(pip.el, '.ending', left < BUFF_ENDING);
    }
  }

  // Icon per equipped aspect with a radial cooldown overlay, dimmed while it can't fire. The
  // overlay eases down as it fills and snaps back up when it starts over. It rekindles with
  // starlight when it comes back (readyFx), and pops with a ring bursting off it each time it
  // fires.
  updateAspectIcons(player, now) {
    const ease = 1 - Math.exp(-HUD.cooldownEaseRate * Math.max(0, now - (this.iconsAt ?? now)));
    this.iconsAt = now;
    const aspects = player ? player.aspects.aspects : [];
    if (aspects !== this.iconsFor) {
      this.iconsFor = aspects;
      this.iconSlots = aspects.map((aspect) => {
        const overlay = h('div', { class: 'cd' });
        const img = h('img', { src: iconUrls[aspect.data.icon], alt: aspect.data.displayName });
        const count = h('span', { class: 'count' });
        const key = aspect.data.activatable ? keycap('') : null;
        const el = h('div', { class: 'aspect-icon' },
          img,
          overlay,
          readyFx(),
          count,
          key,
        );
        return { el, img, overlay, count, key, action: `slot${aspect.slot + 1}`, counter: null, cooling: false, shown: 0, procs: aspect.procs };
      });
      this.icons.replaceChildren(...this.iconSlots.map((s) => s.el));
    }
    aspects.forEach((aspect, i) => {
      const slot = this.iconSlots[i];
      if (slot.key) this.dom.set(slot.key, 'text', actionLabel(slot.action)); // rebindable from the pause menu
      const frac = Math.min(1, Math.max(0, aspect.cooldownFraction));
      slot.shown = frac >= slot.shown ? frac : slot.shown + (frac - slot.shown) * ease;
      const pct = Math.round(slot.shown * 200) / 2;
      const cooling = frac > 0 || !aspect.available;
      if (cooling !== slot.cooling) {
        slot.cooling = cooling;
        slot.el.classList.toggle('cooling', cooling);
        if (!cooling) replay(slot.el, 'ready');
      }
      if (aspect.procs !== slot.procs) {
        slot.procs = aspect.procs;
        replay(slot.el, 'used');
      }
      // Beating, for an aspect that does (Aspect.iconBeat).
      const beat = aspect.iconBeat ?? 0, B = HUD.iconBeat;
      this.dom.set(slot.img, 'transform', beat > 0.01 ? `scale(${(1 + B.swell * beat).toFixed(3)})` : '');
      this.dom.set(slot.img, 'filter', beat > 0.01 ? `drop-shadow(0 0 ${(B.glow * beat).toFixed(1)}px rgba(${B.color}, ${beat.toFixed(2)}))` : '');
      this.dom.set(slot.overlay, 'background', pct > 0 ? `conic-gradient(${HUD.cooldownOverlay} ${pct}%, transparent ${pct}%)` : 'none');
      // Its counter, popping as it climbs.
      const counter = aspect.counter;
      if (counter !== slot.counter) {
        if (counter !== null && counter > (slot.counter ?? 0)) replay(slot.count, 'bump');
        slot.counter = counter;
        slot.count.textContent = counter ?? '';
      }
    });
  }

  destroy() {
    this.settings.destroy();
    this.tips.hide();
    this.el.remove();
  }
}
