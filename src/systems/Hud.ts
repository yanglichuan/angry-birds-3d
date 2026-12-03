import { BIRD_SPECS, type BirdType, type HudSnapshot } from '../game/types';

export interface HudCallbacks {
  onStartLevel(levelIndex: number): void;
  onRestart(): void;
  onNextLevel(): void;
  onToggleMute(): void;
  onToggleOverview(): void;
  onTriggerAbility(): void;
}

const BIRD_INITIALS: Record<BirdType, string> = {
  red: 'R',
  chuck: 'C',
  bomb: 'B',
  blues: '3',
};

export class Hud {
  private readonly hudEl: HTMLElement;
  private readonly bottomBarEl: HTMLElement;
  private readonly levelBadgeEl: HTMLElement;
  private readonly levelNameEl: HTMLElement;
  private readonly pigsEl: HTMLElement;
  private readonly scoreEl: HTMLElement;
  private readonly starFillEl: HTMLElement;
  private readonly starPips: HTMLElement[];
  private readonly flockEl: HTMLElement;
  private readonly abilityPillEl: HTMLButtonElement;
  private readonly abilityTextEl: HTMLElement;
  private readonly aimHintEl: HTMLElement;
  private readonly btnOverview: HTMLButtonElement;
  private readonly btnRestart: HTMLButtonElement;
  private readonly btnMute: HTMLButtonElement;
  private readonly titleOverlay: HTMLElement;
  private readonly resultOverlay: HTMLElement;
  private readonly resultEyebrow: HTMLElement;
  private readonly resultTitle: HTMLElement;
  private readonly resultScore: HTMLElement;
  private readonly resultSubnote: HTMLElement;
  private readonly resultStars: HTMLElement[];
  private readonly btnResultNext: HTMLButtonElement;
  private readonly btnResultRetry: HTMLButtonElement;
  private readonly levelChips: HTMLButtonElement[];

  private selectedTitleLevel = 0;
  private lastFlockKey = '';
  private lastScore = -1;

  constructor(private readonly callbacks: HudCallbacks) {
    this.hudEl = this.require('#hud');
    this.bottomBarEl = this.require('#bottom-bar');
    this.levelBadgeEl = this.require('#hud-level-badge');
    this.levelNameEl = this.require('#hud-level-name');
    this.pigsEl = this.require('#hud-pigs');
    this.scoreEl = this.require('#hud-score');
    this.starFillEl = this.require('#hud-star-fill');
    this.starPips = Array.from(document.querySelectorAll<HTMLElement>('#hud-stars .star-pip'));
    this.flockEl = this.require('#hud-flock');
    this.abilityPillEl = this.require('#ability-pill') as HTMLButtonElement;
    this.abilityTextEl = this.require('#ability-text');
    this.aimHintEl = this.require('#aim-hint');
    this.btnOverview = this.require('#btn-overview') as HTMLButtonElement;
    this.btnRestart = this.require('#btn-restart') as HTMLButtonElement;
    this.btnMute = this.require('#btn-mute') as HTMLButtonElement;
    this.titleOverlay = this.require('#overlay-title');
    this.resultOverlay = this.require('#overlay-result');
    this.resultEyebrow = this.require('#result-eyebrow');
    this.resultTitle = this.require('#result-title');
    this.resultScore = this.require('#result-score');
    this.resultSubnote = this.require('#result-subnote');
    this.resultStars = Array.from(document.querySelectorAll<HTMLElement>('#result-stars .big-star'));
    this.btnResultNext = this.require('#btn-result-next') as HTMLButtonElement;
    this.btnResultRetry = this.require('#btn-result-retry') as HTMLButtonElement;
    this.levelChips = Array.from(document.querySelectorAll<HTMLButtonElement>('#title-level-picker .level-chip'));

    this.bindEvents();
  }

  render(snapshot: HudSnapshot): void {
    const isTitle = snapshot.phase === 'title';
    const isResult = snapshot.phase === 'victory' || snapshot.phase === 'defeat';

    this.hudEl.classList.toggle('hidden', isTitle);
    this.bottomBarEl.classList.toggle('hidden', isTitle || isResult);
    this.titleOverlay.classList.toggle('hidden', !isTitle);
    this.resultOverlay.classList.toggle('hidden', !isResult);

    this.levelBadgeEl.textContent = `LV ${snapshot.levelIndex + 1}`;
    this.levelNameEl.textContent = snapshot.levelName;
    this.pigsEl.textContent = String(snapshot.pigsRemaining);

    if (snapshot.score !== this.lastScore) {
      this.scoreEl.textContent = snapshot.score.toLocaleString();
      if (this.lastScore >= 0 && snapshot.score > this.lastScore) {
        this.scoreEl.animate([{ transform: 'scale(1.18)' }, { transform: 'scale(1)' }], {
          duration: 130,
          easing: 'ease-out',
        });
      }
      this.lastScore = snapshot.score;
    }

    const maxStarScore = snapshot.starThresholds[2];
    const progressPct = Math.min(100, (snapshot.score / Math.max(1, maxStarScore)) * 100);
    this.starFillEl.style.width = `${progressPct.toFixed(1)}%`;

    this.starPips.forEach((pip, idx) => {
      pip.classList.toggle('earned', idx < snapshot.starsEarned);
    });

    this.btnMute.textContent = snapshot.isMuted ? '🔇' : '🔊';
    this.btnOverview.classList.toggle('active', snapshot.isOverviewMode);

    this.renderFlock(snapshot.activeBird, snapshot.birdQueue);

    if (snapshot.canTriggerAbility && snapshot.activeBird) {
      const spec = BIRD_SPECS[snapshot.activeBird];
      this.abilityTextEl.textContent = `Tap / Space: ${spec.abilityName}`;
      this.abilityPillEl.classList.remove('hidden');
      this.aimHintEl.classList.add('hidden');
    } else {
      this.abilityPillEl.classList.add('hidden');
      this.aimHintEl.classList.toggle('hidden', snapshot.phase !== 'aiming');
    }

    if (isResult) {
      this.renderResult(snapshot);
    }
  }

  private renderFlock(activeBird: BirdType | null, queue: readonly BirdType[]): void {
    const flockKey = `${activeBird ?? 'none'}|${queue.join(',')}`;
    if (flockKey === this.lastFlockKey) return;
    this.lastFlockKey = flockKey;

    this.flockEl.innerHTML = '';
    const allBirds: Array<{ type: BirdType; isActive: boolean }> = [];
    if (activeBird) allBirds.push({ type: activeBird, isActive: true });
    for (const queued of queue) allBirds.push({ type: queued, isActive: false });

    for (const item of allBirds) {
      const chip = document.createElement('span');
      chip.className = `bird-chip${item.isActive ? ' active' : ''}`;
      chip.dataset.bird = item.type;
      chip.textContent = BIRD_INITIALS[item.type];
      chip.title = `${BIRD_SPECS[item.type].label} — ${BIRD_SPECS[item.type].abilityName}`;
      this.flockEl.appendChild(chip);
    }
  }

  private renderResult(snapshot: HudSnapshot): void {
    const isVictory = snapshot.phase === 'victory';
    this.resultEyebrow.textContent = isVictory ? 'FORTRESS TOPPLED' : 'OUT OF BIRDS';
    this.resultTitle.textContent = isVictory ? `${snapshot.levelName} Cleared!` : 'Pigs Survived!';
    this.resultScore.textContent = snapshot.score.toLocaleString();
    this.resultSubnote.textContent = isVictory
      ? `Unused birds bonus included · High score: ${snapshot.highScore.toLocaleString()}`
      : `${snapshot.pigsRemaining} pig${snapshot.pigsRemaining === 1 ? '' : 's'} remaining — aim for TNT or timber pillars!`;

    this.resultStars.forEach((el, idx) => {
      el.classList.toggle('earned', isVictory && idx < snapshot.starsEarned);
    });

    const hasNext = snapshot.levelIndex + 1 < snapshot.levelCount;
    this.btnResultNext.classList.toggle('hidden', !isVictory);
    this.btnResultNext.textContent = hasNext ? 'Next Level' : 'Play Again from LV 1';
  }

  private bindEvents(): void {
    const playBtn = this.require('#btn-play');
    playBtn.addEventListener('click', () => this.callbacks.onStartLevel(this.selectedTitleLevel));

    this.levelChips.forEach((chip) => {
      chip.addEventListener('click', () => {
        const idx = Number(chip.dataset.level ?? '0');
        this.selectedTitleLevel = idx;
        this.levelChips.forEach((c) => c.classList.toggle('active', c === chip));
      });
    });

    this.btnRestart.addEventListener('click', () => this.callbacks.onRestart());
    this.btnMute.addEventListener('click', () => this.callbacks.onToggleMute());
    this.btnOverview.addEventListener('click', () => this.callbacks.onToggleOverview());
    this.abilityPillEl.addEventListener('click', () => this.callbacks.onTriggerAbility());
    this.btnResultRetry.addEventListener('click', () => this.callbacks.onRestart());
    this.btnResultNext.addEventListener('click', () => this.callbacks.onNextLevel());
  }

  private require(selector: string): HTMLElement {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) throw new Error(`Missing required HUD element: ${selector}`);
    return el;
  }
}
