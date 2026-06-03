import { getPlayerShip } from "./ships";
import type { BombProjectile, Bullet, Enemy, HudSnapshot, InputState, Particle, PlayerShipId, PowerUp } from "./types";
import { STAGES, enemyStats } from "./waves";

const WIDTH = 420;
const HEIGHT = 720;
const MAX_PARTICLES = 260;
const MAX_RINGS = 14;
const STARTING_INVULNERABLE_SECONDS = 8.0;
const RESPAWN_INVULNERABLE_SECONDS = 4.2;
const OPENING_GRACE_SECONDS = 2.4;
const ENEMY_BULLET_DAMAGE = 34;
const ENEMY_COLLISION_DAMAGE = 100;
const BASE_MAX_POWER = 8;
const BASE_MAX_BOMBS = 3;
const BASE_MAX_BOMB_LEVEL = 4;
const BOMB_THROW_DISTANCE = 112;
const BOMB_COOLDOWN_SECONDS = 0.36;

type Player = {
  x: number;
  y: number;
  radius: number;
  hitRadius: number;
  health: number;
  maxHealth: number;
  angle: number;
  invulnerable: number;
  shootCooldown: number;
};

type StageTransition = {
  mode: "clearExit" | "introEntry";
  timer: number;
  nextStageIndex: number | null;
};

export class GameEngine {
  readonly width = WIDTH;
  readonly height = HEIGHT;

  private playerShipId: PlayerShipId;
  private player: Player = this.createPlayer();
  private enemies: Enemy[] = [];
  private playerBullets: Bullet[] = [];
  private enemyBullets: Bullet[] = [];
  private bombs: BombProjectile[] = [];
  private particles: Particle[] = [];
  private powerUps: PowerUp[] = [];
  private spawned = new Set<number>();
  private nextId = 1;
  private score = 0;
  private lives = 3;
  private power = 1;
  private bombStock = 1;
  private bombLevel = 1;
  private bombCooldown = 0;
  private currentStageIndex = 0;
  private stageTime = 0;
  private phase: HudSnapshot["state"] = "ready";
  private flash = 0;
  private lastPause = false;
  private lastBomb = false;
  private stageTransition: StageTransition | null = null;

  constructor(playerShipId: PlayerShipId = "raptor") {
    this.playerShipId = playerShipId;
    this.player = this.createPlayer();
  }

  setPlayerShip(playerShipId: PlayerShipId) {
    if (this.phase !== "ready") return;
    this.playerShipId = playerShipId;
    this.player = this.createPlayer();
  }

  start() {
    this.reset();
    this.phase = "running";
  }

  reset() {
    this.player = this.createPlayer();
    this.enemies = [];
    this.playerBullets = [];
    this.enemyBullets = [];
    this.bombs = [];
    this.particles = [];
    this.powerUps = [];
    this.spawned.clear();
    this.nextId = 1;
    this.score = 0;
    this.lives = 3;
    this.power = 1;
    this.bombStock = 1;
    this.bombLevel = 1;
    this.bombCooldown = 0;
    this.currentStageIndex = 0;
    this.stageTime = 0;
    this.phase = "ready";
    this.flash = 0;
    this.lastPause = false;
    this.lastBomb = false;
    this.stageTransition = null;
  }

  update(delta: number, input: InputState) {
    if (input.pausePressed && !this.lastPause) {
      if (this.phase === "running") this.phase = "paused";
      else if (this.phase === "paused") this.phase = "running";
    }
    this.lastPause = input.pausePressed;
    const bombTapped = input.bombPressed && !this.lastBomb;
    this.lastBomb = input.bombPressed;

    if (this.phase === "ready" && (input.up || input.down || input.left || input.right)) {
      this.start();
    }

    if (this.phase !== "running") {
      this.updateParticles(delta);
      return;
    }

    this.flash = Math.max(0, this.flash - delta * 2.5);
    if (this.stageTransition) {
      this.updateStageTransition(delta);
      this.updateBullets(delta);
      this.updateBombs(delta);
      this.updateParticles(delta);
      this.cleanup();
      return;
    }

    this.stageTime += delta;
    this.spawnWaves();
    this.updatePlayer(delta, input, bombTapped);
    this.updateEnemies(delta);
    this.updateBullets(delta);
    this.updateBombs(delta);
    this.updatePowerUps(delta);
    this.updateParticles(delta);
    this.resolveCollisions();
    this.cleanup();
    this.checkVictory();
  }

  draw(ctx: CanvasRenderingContext2D) {
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    this.drawBackground(ctx);
    this.drawPowerUps(ctx);
    this.drawBombs(ctx);
    this.drawBullets(ctx);
    this.drawEnemies(ctx);
    this.drawPlayer(ctx);
    this.drawParticles(ctx);
    this.drawVignette(ctx);
  }

  getHud(): HudSnapshot {
    const stage = this.currentStage;
    const boss = this.enemies.find((enemy) => enemy.kind === "boss");
    const ship = getPlayerShip(this.playerShipId);
    return {
      score: this.score,
      lives: this.lives,
      playerHealth: this.player.health,
      playerMaxHealth: this.player.maxHealth,
      stageTime: this.stageTime,
      stageNumber: stage.number,
      stageName: stage.name,
      stageDuration: stage.durationSeconds,
      difficultyRating: stage.difficultyRating,
      power: this.power,
      maxPower: this.maxPowerForStage,
      bombs: this.bombStock,
      maxBombs: this.maxBombsForStage,
      bombLevel: this.bombLevel,
      maxBombLevel: this.maxBombLevelForStage,
      playerShip: ship.id,
      playerShipName: ship.name,
      state: this.phase,
      bossHealth: boss ? (boss.health / boss.maxHealth) * 100 : null,
      waveLabel: boss ? "BOSS CORE" : this.stageTime > stage.finalWaveAt ? "FINAL WAVE" : stage.waveLabel,
    };
  }

  private get currentStage() {
    return STAGES[this.currentStageIndex] ?? STAGES[0];
  }

  private get maxPowerForStage() {
    return BASE_MAX_POWER + Math.max(0, this.currentStage.number - 10);
  }

  private get maxBombsForStage() {
    return BASE_MAX_BOMBS + Math.floor((this.currentStage.number - 1) / 5);
  }

  private get maxBombLevelForStage() {
    return BASE_MAX_BOMB_LEVEL + Math.max(0, this.currentStage.number - 10);
  }

  private createPlayer(): Player {
    const ship = getPlayerShip(this.playerShipId);
    return {
      x: WIDTH / 2,
      y: HEIGHT - 92,
      radius: 24,
      hitRadius: ship.hitRadius,
      health: ship.maxHealth,
      maxHealth: ship.maxHealth,
      angle: 0,
      invulnerable: STARTING_INVULNERABLE_SECONDS,
      shootCooldown: 0,
    };
  }

  private updateStageTransition(delta: number) {
    if (!this.stageTransition) return;

    this.player.invulnerable = Math.max(this.player.invulnerable, 0.3);
    this.player.shootCooldown = Math.max(this.player.shootCooldown, 0.08);
    this.stageTransition.timer += delta;
    const timer = this.stageTransition.timer;

    if (this.stageTransition.mode === "clearExit") {
      this.player.x = WIDTH / 2 + Math.sin(timer * 8.5) * 34;
      this.player.y -= (430 + timer * 160) * delta;
      this.player.angle += delta * 9.5;
      this.spawnMuzzleFlash(this.player.x, this.player.y + 30);

      if (this.player.y < -78 || timer >= 1.55) {
        if (this.stageTransition.nextStageIndex === null) {
          this.stageTransition = null;
          this.player.angle = 0;
          this.phase = "victory";
          return;
        }

        this.startStageIntro(this.stageTransition.nextStageIndex);
      }
      return;
    }

    const progress = Math.min(1, timer / 1.35);
    const ease = 1 - (1 - progress) ** 3;
    this.player.x = WIDTH / 2 + Math.sin(timer * 6) * (1 - ease) * 28;
    this.player.y = -74 + (HEIGHT - 92 + 74) * ease;
    this.player.angle = (1 - ease) * Math.PI * 2;
    this.spawnMuzzleFlash(this.player.x, this.player.y + 30);

    if (progress >= 1) {
      this.stageTransition = null;
      this.player.x = WIDTH / 2;
      this.player.y = HEIGHT - 92;
      this.player.angle = 0;
      this.player.invulnerable = STARTING_INVULNERABLE_SECONDS;
      this.flash = 0.35;
      this.spawnRing(this.player.x, this.player.y, "#54ff9f", 70);
    }
  }

  private spawnWaves() {
    this.currentStage.waves.forEach((spawn, index) => {
      if (this.stageTime >= spawn.at && !this.spawned.has(index)) {
        this.spawned.add(index);
        const stats = enemyStats[spawn.kind];
        const healthScale = this.currentStage.enemyHealthScale * (spawn.healthScale ?? 1);
        const radiusScale = spawn.radiusScale ?? 1;
        const scoreScale = spawn.scoreScale ?? 1;
        this.enemies.push({
          id: this.nextId++,
          kind: spawn.kind,
          x: spawn.x,
          y: spawn.kind === "boss" ? -80 : -30,
          radius: stats.radius * radiusScale,
          health: Math.ceil(stats.health * healthScale),
          maxHealth: Math.ceil(stats.maxHealth * healthScale),
          speed: stats.speed * this.currentStage.enemySpeedScale,
          score: Math.round(stats.score * scoreScale),
          bornAt: this.stageTime,
          shootTimer: (spawn.kind === "boss" ? 0.45 : 0.9) * this.currentStage.fireCooldownScale,
          pattern: spawn.pattern,
          phase: spawn.phase ?? 0,
          bossVariant: spawn.bossVariant,
        });
      }
    });
  }

  private updatePlayer(delta: number, input: InputState, bombTapped: boolean) {
    const dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    const length = Math.hypot(dx, dy) || 1;
    const speed = getPlayerShip(this.playerShipId).speed;

    this.player.x = clamp(this.player.x + (dx / length) * speed * delta, 28, WIDTH - 28);
    this.player.y = clamp(this.player.y + (dy / length) * speed * delta, 92, HEIGHT - 46);
    this.player.invulnerable = Math.max(0, this.player.invulnerable - delta);
    this.player.shootCooldown -= delta;
    this.bombCooldown = Math.max(0, this.bombCooldown - delta);

    if (bombTapped) {
      this.throwBomb();
    }

    if (this.player.shootCooldown <= 0) {
      this.player.shootCooldown = Math.max(0.055, 0.17 - this.power * 0.014);
      this.firePlayerShot();
    }
  }

  private throwBomb() {
    if (this.bombStock <= 0 || this.bombCooldown > 0) return;

    this.bombStock -= 1;
    this.bombCooldown = BOMB_COOLDOWN_SECONDS;
    const level = this.bombLevel;
    this.bombs.push({
      id: this.nextId++,
      x: this.player.x,
      y: this.player.y - 30,
      targetY: Math.max(72, this.player.y - BOMB_THROW_DISTANCE),
      vy: -390,
      radius: 8 + level * 1.4,
      level,
      armed: false,
    });
    this.spawnSpark(this.player.x, this.player.y - 28, "#ffd166", 10);
  }

  private firePlayerShot() {
    const shots: Array<{ offset: number; vx: number; vy: number; radius: number; damage: number; color: string }> = [
      { offset: 0, vx: 0, vy: -585, radius: this.power >= 6 ? 7.2 : 5.5, damage: this.power >= 6 ? 2 : 1, color: this.power >= 6 ? "#f1fbff" : "#38d8ff" },
    ];

    if (this.power >= 2) {
      shots.push(
        { offset: -11, vx: -34, vy: -545, radius: 4.8, damage: 1, color: "#8af7ff" },
        { offset: 11, vx: 34, vy: -545, radius: 4.8, damage: 1, color: "#8af7ff" },
      );
    }
    if (this.power >= 3) {
      shots.push(
        { offset: -22, vx: -125, vy: -505, radius: 4.4, damage: 1, color: "#54ff9f" },
        { offset: 22, vx: 125, vy: -505, radius: 4.4, damage: 1, color: "#54ff9f" },
      );
    }
    if (this.power >= 5) {
      shots.push(
        { offset: -33, vx: -185, vy: -470, radius: 4.1, damage: 1, color: "#ff3dd6" },
        { offset: 33, vx: 185, vy: -470, radius: 4.1, damage: 1, color: "#ff3dd6" },
      );
    }
    if (this.power >= 7) {
      shots.push(
        { offset: -7, vx: 0, vy: -620, radius: 4.6, damage: 2, color: "#ffd166" },
        { offset: 7, vx: 0, vy: -620, radius: 4.6, damage: 2, color: "#ffd166" },
      );
    }
    if (this.power >= 9) {
      shots.push(
        { offset: -40, vx: -245, vy: -455, radius: 4.3, damage: 2, color: "#2fffd2" },
        { offset: 40, vx: 245, vy: -455, radius: 4.3, damage: 2, color: "#2fffd2" },
      );
    }
    if (this.power >= 11) {
      shots.push(
        { offset: -16, vx: -62, vy: -650, radius: 5.1, damage: 2, color: "#b56cff" },
        { offset: 16, vx: 62, vy: -650, radius: 5.1, damage: 2, color: "#b56cff" },
      );
    }
    if (this.power >= 13) {
      shots.push({ offset: 0, vx: 0, vy: -700, radius: 8.4, damage: 3, color: "#ffffff" });
    }

    shots.forEach((shot) => {
      this.playerBullets.push({
        id: this.nextId++,
        owner: "player",
        x: this.player.x + shot.offset,
        y: this.player.y - 28,
        vx: shot.vx,
        vy: shot.vy,
        radius: shot.radius,
        damage: shot.damage,
        color: shot.color,
      });
    });
    this.spawnMuzzleFlash(this.player.x, this.player.y - 32);
    if (this.power >= 6) this.spawnSpark(this.player.x, this.player.y - 40, "#ffd166", 3);
  }

  private updateEnemies(delta: number) {
    this.enemies.forEach((enemy) => {
      const age = this.stageTime - enemy.bornAt;
      if (enemy.pattern === "boss") {
        enemy.y = Math.min(118, enemy.y + enemy.speed * delta);
        const formationX = WIDTH / 2 + enemy.phase * 54;
        enemy.x = clamp(formationX + Math.sin(age * 1.4 + enemy.phase) * 30, enemy.radius + 18, WIDTH - enemy.radius - 18);
      } else if (enemy.pattern === "sine") {
        enemy.y += enemy.speed * delta;
        enemy.x += Math.sin(age * 3 + enemy.phase) * 46 * delta;
      } else {
        enemy.y += enemy.speed * delta;
        enemy.x += enemy.phase * 28 * delta;
      }

      enemy.shootTimer -= delta;
      if (enemy.shootTimer <= 0 && enemy.y > 20 && this.stageTime > OPENING_GRACE_SECONDS) {
        this.fireEnemyShot(enemy);
        enemy.shootTimer = (enemy.kind === "boss" ? 0.42 : enemy.kind === "elite" ? 0.72 : 1.2) * this.currentStage.fireCooldownScale;
      }
    });
  }

  private fireEnemyShot(enemy: Enemy) {
    if (enemy.kind === "boss") {
      const angles = this.getBossShotAngles(enemy);
      angles.forEach((angle) => {
        const isOverlord = enemy.bossVariant === "overlord";
        this.enemyBullets.push({
          id: this.nextId++,
          owner: "enemy",
          x: enemy.x,
          y: enemy.y + 36,
          vx: Math.sin(angle) * (enemy.bossVariant === "weaver" ? 205 : isOverlord ? 188 : 165),
          vy: Math.cos(angle) * (enemy.bossVariant === "bastion" ? 155 : isOverlord ? 198 : 185),
          radius: enemy.bossVariant === "core" || enemy.bossVariant === "overlord" ? 8 : 7,
          damage: 1,
          color: this.getBossAccent(enemy),
        });
      });
      return;
    }

    const dx = this.player.x - enemy.x;
    const dy = this.player.y - enemy.y;
    const length = Math.hypot(dx, dy) || 1;
    this.enemyBullets.push({
      id: this.nextId++,
      owner: "enemy",
      x: enemy.x,
      y: enemy.y + enemy.radius,
      vx: (dx / length) * 145,
      vy: (dy / length) * 145,
      radius: enemy.kind === "elite" ? 7 : 6,
      damage: 1,
      color: enemy.kind === "elite" ? "#ff3dd6" : "#ff8a3d",
    });
  }

  private getBossShotAngles(enemy: Enemy) {
    if (enemy.bossVariant === "weaver") return [-1.05, -0.62, -0.24, 0.24, 0.62, 1.05];
    if (enemy.bossVariant === "sentinel") return [-0.72, -0.24, 0.24, 0.72];
    if (enemy.bossVariant === "bastion") return [-1.12, -0.76, -0.38, 0, 0.38, 0.76, 1.12];
    if (enemy.bossVariant === "core") return [-1.2, -0.86, -0.52, -0.18, 0.18, 0.52, 0.86, 1.2];
    if (enemy.bossVariant === "eclipse") return [-1.28, -0.96, -0.64, -0.32, 0, 0.32, 0.64, 0.96, 1.28];
    if (enemy.bossVariant === "omega") return [-1.36, -1.06, -0.76, -0.46, -0.16, 0.16, 0.46, 0.76, 1.06, 1.36];
    if (enemy.bossVariant === "nova") return [-1.42, -1.14, -0.86, -0.58, -0.3, 0, 0.3, 0.58, 0.86, 1.14, 1.42];
    if (enemy.bossVariant === "void") return [-1.5, -1.22, -0.94, -0.66, -0.38, -0.12, 0.12, 0.38, 0.66, 0.94, 1.22, 1.5];
    if (enemy.bossVariant === "apex") return [-1.52, -1.26, -1, -0.74, -0.48, -0.24, 0, 0.24, 0.48, 0.74, 1, 1.26, 1.52];
    if (enemy.bossVariant === "overlord") return [-1.58, -1.34, -1.1, -0.86, -0.62, -0.38, -0.14, 0.14, 0.38, 0.62, 0.86, 1.1, 1.34, 1.58];
    if (enemy.bossVariant === "quantum") return [-1.62, -1.38, -1.14, -0.9, -0.66, -0.42, -0.18, 0.18, 0.42, 0.66, 0.9, 1.14, 1.38, 1.62];
    if (enemy.bossVariant === "seraph") return [-1.66, -1.42, -1.18, -0.94, -0.7, -0.46, -0.22, 0, 0.22, 0.46, 0.7, 0.94, 1.18, 1.42, 1.66];
    if (enemy.bossVariant === "phantom") return [-1.7, -1.48, -1.26, -1.04, -0.82, -0.6, -0.38, -0.16, 0.16, 0.38, 0.6, 0.82, 1.04, 1.26, 1.48, 1.7];
    if (enemy.bossVariant === "zenith") return [-1.74, -1.52, -1.3, -1.08, -0.86, -0.64, -0.42, -0.2, 0, 0.2, 0.42, 0.64, 0.86, 1.08, 1.3, 1.52, 1.74];
    if (enemy.bossVariant === "genesis") return [-1.78, -1.57, -1.36, -1.15, -0.94, -0.73, -0.52, -0.31, -0.1, 0.1, 0.31, 0.52, 0.73, 0.94, 1.15, 1.36, 1.57, 1.78];
    return [-0.85, -0.42, 0, 0.42, 0.85];
  }

  private getBossAccent(enemy: Enemy) {
    if (enemy.bossVariant === "weaver") return "#a855ff";
    if (enemy.bossVariant === "sentinel") return "#54ff9f";
    if (enemy.bossVariant === "bastion") return "#ff8a3d";
    if (enemy.bossVariant === "core") return "#f9fbff";
    if (enemy.bossVariant === "eclipse") return "#7c3cff";
    if (enemy.bossVariant === "omega") return "#ff2f6d";
    if (enemy.bossVariant === "nova") return "#ffd166";
    if (enemy.bossVariant === "void") return "#7df9ff";
    if (enemy.bossVariant === "apex") return "#ff5f9e";
    if (enemy.bossVariant === "overlord") return "#ffffff";
    if (enemy.bossVariant === "quantum") return "#2fffd2";
    if (enemy.bossVariant === "seraph") return "#ffec8b";
    if (enemy.bossVariant === "phantom") return "#b56cff";
    if (enemy.bossVariant === "zenith") return "#ff4f7b";
    if (enemy.bossVariant === "genesis") return "#ffffff";
    return "#ff3dd6";
  }

  private getEnemyStyle(enemy: Enemy) {
    if (enemy.kind === "boss") {
      const accent = this.getBossAccent(enemy);
      return {
        accent,
        secondary: "#ff8a3d",
        top: "#6b6385",
        mid: hexToRgba(accent, 0.32),
        base: "#11162d",
        width: 1.62,
        height: 1.12,
        wing: 1.2,
        nose: 1,
        tail: 1,
      };
    }

    if (enemy.kind === "elite") {
      return {
        accent: "#ff3dd6",
        secondary: "#ffd166",
        top: "#7c4b88",
        mid: "#69336f",
        base: "#21122d",
        width: 1.5,
        height: 1.08,
        wing: 1.18,
        nose: 1.08,
        tail: 0.95,
      };
    }

    if (enemy.kind === "striker") {
      return {
        accent: "#ff8a3d",
        secondary: "#ff3dd6",
        top: "#7a5a4c",
        mid: "#493246",
        base: "#171426",
        width: 1.7,
        height: 0.95,
        wing: 1.34,
        nose: 0.86,
        tail: 0.9,
      };
    }

    return {
      accent: "#7df9ff",
      secondary: "#54ff9f",
      top: "#4e7180",
      mid: "#263c54",
      base: "#0e1728",
      width: 1.25,
      height: 1.18,
      wing: 0.95,
      nose: 1.16,
      tail: 1.08,
    };
  }

  private updateBullets(delta: number) {
    this.playerBullets.forEach((bullet) => {
      bullet.x += bullet.vx * delta;
      bullet.y += bullet.vy * delta;
    });
    this.enemyBullets.forEach((bullet) => {
      bullet.x += bullet.vx * delta;
      bullet.y += bullet.vy * delta;
    });
  }

  private updateBombs(delta: number) {
    this.bombs.forEach((bomb) => {
      bomb.y += bomb.vy * delta;
      bomb.armed = true;
      if (bomb.y <= bomb.targetY) {
        this.detonateBomb(bomb);
      }
    });
  }

  private updatePowerUps(delta: number) {
    this.powerUps.forEach((powerUp) => {
      powerUp.y += powerUp.vy * delta;
    });
  }

  private updateParticles(delta: number) {
    this.particles.forEach((particle) => {
      particle.x += particle.vx * delta;
      particle.y += particle.vy * delta;
      particle.life -= delta;
      particle.radius *= 0.992;
    });
  }

  private resolveCollisions() {
    this.playerBullets.forEach((bullet) => {
      this.enemies.forEach((enemy) => {
        if (distance(bullet, enemy) < bullet.radius + enemy.radius) {
          bullet.y = -999;
          enemy.health -= bullet.damage;
          this.spawnSpark(bullet.x, bullet.y, "#38d8ff", 6);
          if (enemy.kind === "boss") this.spawnRing(bullet.x, bullet.y, "#ff3dd6", 18);
          if (enemy.health <= 0) {
            this.score += Math.round(enemy.score * this.currentStage.scoreScale);
            this.explode(enemy.x, enemy.y, enemy.kind === "boss" ? 34 : 16);
            if (enemy.kind === "elite" || enemy.kind === "boss") this.dropPowerUp(enemy.x, enemy.y, enemy.kind);
            enemy.y = HEIGHT + 999;
          }
        }
      });
    });

    this.enemyBullets.forEach((bullet) => {
      if (this.player.invulnerable <= 0 && distance(bullet, this.player) < bullet.radius + this.player.hitRadius) {
        bullet.y = HEIGHT + 999;
        this.damagePlayer(ENEMY_BULLET_DAMAGE * bullet.damage);
      }
    });

    this.enemies.forEach((enemy) => {
      if (this.player.invulnerable <= 0 && enemy.kind !== "boss" && distance(enemy, this.player) < enemy.radius + this.player.hitRadius) {
        enemy.health = 0;
        enemy.y = HEIGHT + 999;
        this.damagePlayer(ENEMY_COLLISION_DAMAGE);
        this.explode(enemy.x, enemy.y, 12);
      }
    });

    this.powerUps.forEach((powerUp) => {
      if (distance(powerUp, this.player) < powerUp.radius + this.player.radius) {
        powerUp.y = HEIGHT + 999;
        if (powerUp.kind === "bomb") {
          const evolved = this.bombLevel < this.maxBombLevelForStage;
          this.bombLevel = Math.min(this.maxBombLevelForStage, this.bombLevel + 1);
          this.bombStock = Math.min(this.maxBombsForStage, this.bombStock + 1);
          this.score += evolved ? 640 + this.bombLevel * 120 : 1400;
          this.spawnSpark(this.player.x, this.player.y - 20, evolved ? "#ffd166" : "#f1fbff", evolved ? 26 : 38);
          this.spawnRing(this.player.x, this.player.y, evolved ? "#ffd166" : "#f1fbff", 54 + this.bombLevel * 5);
          return;
        }

        const evolved = this.power < this.maxPowerForStage;
        this.power = Math.min(this.maxPowerForStage, this.power + 1);
        this.score += evolved ? 500 + this.power * 80 : 1200;
        this.spawnSpark(this.player.x, this.player.y - 20, evolved ? "#54ff9f" : "#ffd166", evolved ? 22 : 34);
        this.spawnRing(this.player.x, this.player.y, evolved ? "#54ff9f" : "#ffd166", 48 + this.power * 4);
      }
    });
  }

  private detonateBomb(bomb: BombProjectile) {
    const blastX = bomb.x;
    const blastY = bomb.y;
    bomb.y = -999;
    const blastRadius = this.bombBlastRadius(bomb.level);
    const damage = this.bombDamage(bomb.level);

    this.enemies.forEach((enemy) => {
      if (distance(bomb, enemy) < blastRadius + enemy.radius) {
        enemy.health -= damage;
        this.spawnSpark(enemy.x, enemy.y, "#ffd166", enemy.kind === "boss" ? 14 : 8);
        if (enemy.health <= 0) {
          this.score += Math.round(enemy.score * this.currentStage.scoreScale);
          this.explode(enemy.x, enemy.y, enemy.kind === "boss" ? 34 : 16);
          if (enemy.kind === "elite" || enemy.kind === "boss") this.dropPowerUp(enemy.x, enemy.y, enemy.kind);
          enemy.y = HEIGHT + 999;
        }
      }
    });

    this.enemyBullets.forEach((bullet) => {
      if (distance({ x: blastX, y: blastY }, bullet) < blastRadius + bullet.radius) {
        bullet.y = HEIGHT + 999;
      }
    });
    this.spawnRing(blastX, blastY, "#ffd166", blastRadius);
    this.spawnSpark(blastX, blastY, "#ffd166", 34 + bomb.level * 8);
    this.spawnSpark(blastX, blastY, "#f1fbff", 12 + bomb.level * 4);
    this.flash = Math.max(this.flash, 0.32);
  }

  private bombBlastRadius(level: number) {
    return 64 + level * 14;
  }

  private bombDamage(level: number) {
    return 14 + level * 8;
  }

  private damagePlayer(amount: number) {
    this.player.health = Math.max(0, this.player.health - amount);
    this.flash = 1;
    this.spawnSpark(this.player.x, this.player.y - 14, "#ff3dd6", 12);
    this.spawnRing(this.player.x, this.player.y, "#38d8ff", 38);
    if (this.player.health > 0) {
      this.player.invulnerable = 0.75;
      return;
    }

    this.lives -= 1;
    this.power = Math.max(1, this.power - 1);
    this.explode(this.player.x, this.player.y, 22);
    this.enemyBullets = [];
    this.bombs = [];
    if (this.lives <= 0) {
      this.phase = "gameOver";
      return;
    }

    this.player.x = WIDTH / 2;
    this.player.y = HEIGHT - 92;
    this.player.health = this.player.maxHealth;
    this.player.invulnerable = RESPAWN_INVULNERABLE_SECONDS;
  }

  private dropPowerUp(x: number, y: number, enemyKind: Enemy["kind"] = "elite") {
    const shouldDropBomb = enemyKind === "boss" || (this.nextId + Math.floor(this.stageTime)) % 4 === 0;
    this.powerUps.push({ id: this.nextId++, kind: shouldDropBomb ? "bomb" : "power", x, y, radius: shouldDropBomb ? 14 : 13, vy: 92 });
  }

  private cleanup() {
    this.enemies = this.enemies.filter((enemy) => enemy.y < HEIGHT + 100 && enemy.health > 0);
    this.playerBullets = this.playerBullets.filter((bullet) => bullet.y > -40 && bullet.y < HEIGHT + 60 && bullet.x > -40 && bullet.x < WIDTH + 40);
    this.enemyBullets = this.enemyBullets.filter((bullet) => bullet.y > -40 && bullet.y < HEIGHT + 70 && bullet.x > -50 && bullet.x < WIDTH + 50);
    this.bombs = this.bombs.filter((bomb) => bomb.y > -80 && bomb.y < HEIGHT + 60);
    this.particles = this.particles.filter((particle) => particle.life > 0);
    this.powerUps = this.powerUps.filter((powerUp) => powerUp.y < HEIGHT + 40);
  }

  private checkVictory() {
    const stage = this.currentStage;
    const bossSpawned = this.spawned.has(stage.waves.length - 1);
    const bossAlive = this.enemies.some((enemy) => enemy.kind === "boss");
    if (bossSpawned && !bossAlive && this.stageTime > stage.victoryAfter) {
      this.beginStageClear(this.currentStageIndex < STAGES.length - 1 ? this.currentStageIndex + 1 : null);
    }
  }

  private beginStageClear(nextStageIndex: number | null) {
    this.stageTransition = { mode: "clearExit", timer: 0, nextStageIndex };
    this.enemies = [];
    this.playerBullets = [];
    this.enemyBullets = [];
    this.bombs = [];
    this.powerUps = [];
    this.player.invulnerable = STARTING_INVULNERABLE_SECONDS;
    this.flash = 0.65;
    this.spawnRing(this.player.x, this.player.y, "#54ff9f", 76);
  }

  private startStageIntro(nextStageIndex: number) {
    this.currentStageIndex = nextStageIndex;
    this.stageTime = 0;
    this.spawned.clear();
    this.enemies = [];
    this.playerBullets = [];
    this.enemyBullets = [];
    this.bombs = [];
    this.powerUps = [];
    this.player.x = WIDTH / 2;
    this.player.y = -74;
    this.player.health = this.player.maxHealth;
    this.player.invulnerable = STARTING_INVULNERABLE_SECONDS;
    this.player.angle = Math.PI * 2;
    this.flash = 0.6;
    this.stageTransition = { mode: "introEntry", timer: 0, nextStageIndex };
  }

  private explode(x: number, y: number, count: number) {
    this.spawnRing(x, y, "#ff8a3d", count > 25 ? 78 : 38);
    this.spawnSpark(x, y, "#ff8a3d", count);
    this.spawnSpark(x, y, "#ff3dd6", Math.floor(count * 0.45));
    this.spawnSpark(x, y, "#f9fbff", Math.floor(count * 0.22));
  }

  private spawnSpark(x: number, y: number, color: string, count: number) {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 50 + Math.random() * 230;
      this.addParticle({
        id: this.nextId++,
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: 2 + Math.random() * 5,
        life: 0.35 + Math.random() * 0.55,
        maxLife: 0.9,
        color,
        kind: Math.random() > 0.82 ? "smoke" : "spark",
      });
    }
  }

  private spawnRing(x: number, y: number, color: string, radius: number) {
    let ringCount = 0;
    for (const particle of this.particles) {
      if (particle.kind === "ring") ringCount += 1;
    }
    if (ringCount >= MAX_RINGS) return;

    this.addParticle({
      id: this.nextId++,
      x,
      y,
      vx: 0,
      vy: 0,
      radius,
      life: 0.42,
      maxLife: 0.42,
      color,
      kind: "ring",
    });
  }

  private spawnMuzzleFlash(x: number, y: number) {
    for (let i = 0; i < 4; i += 1) {
      this.addParticle({
        id: this.nextId++,
        x: x + (Math.random() - 0.5) * 18,
        y: y + Math.random() * 10,
        vx: (Math.random() - 0.5) * 28,
        vy: 70 + Math.random() * 70,
        radius: 2.5 + Math.random() * 3,
        life: 0.14 + Math.random() * 0.08,
        maxLife: 0.22,
        color: "#8af7ff",
        kind: "spark",
      });
    }
  }

  private addParticle(particle: Particle) {
    this.particles.push(particle);
    if (this.particles.length > MAX_PARTICLES) {
      this.particles.splice(0, this.particles.length - MAX_PARTICLES);
    }
  }

  private drawBackground(ctx: CanvasRenderingContext2D) {
    const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    sky.addColorStop(0, "#030818");
    sky.addColorStop(0.52, "#071426");
    sky.addColorStop(1, "#02030b");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.save();
    ctx.globalAlpha = 0.55;
    const offset = (this.stageTime * 70) % 90;
    for (let y = -90 + offset; y < HEIGHT; y += 90) {
      ctx.strokeStyle = "rgba(30, 216, 255, 0.2)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(WIDTH * 0.18, y);
      ctx.lineTo(WIDTH * 0.06, y + 92);
      ctx.moveTo(WIDTH * 0.82, y);
      ctx.lineTo(WIDTH * 0.94, y + 92);
      ctx.stroke();

      ctx.fillStyle = "rgba(255, 61, 214, 0.35)";
      ctx.fillRect(WIDTH * 0.49, y + 12, 3, 20);
    }
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = "#1ed8ff";
    for (let i = 0; i < 42; i += 1) {
      const x = (i * 97) % WIDTH;
      const y = (i * 53 + this.stageTime * 18) % HEIGHT;
      ctx.fillRect(x, y, 1.4, 1.4);
    }
    ctx.restore();
  }

  private drawPlayer(ctx: CanvasRenderingContext2D) {
    const blink = this.player.invulnerable > 0 && Math.floor(this.stageTime * 18) % 2 === 0;
    ctx.save();
    ctx.translate(this.player.x, this.player.y);
    ctx.rotate(this.player.angle);
    ctx.globalAlpha = blink ? 0.52 : 1;

    const ship = getPlayerShip(this.playerShipId);
    const enginePulse = 0.75 + Math.sin(this.stageTime * 24) * 0.25;
    const evolution = Math.min(this.maxPowerForStage, this.power);
    const wingBoost = Math.max(0, Math.min(8, evolution) - 3);
    const wingSpan = (42 + wingBoost * 4.2) * ship.wingScale;
    const bodyLength = 36 + Math.max(0, Math.min(10, evolution) - 5) * 2;
    const bodyGradient = ctx.createLinearGradient(0, -34, 0, 34);
    bodyGradient.addColorStop(0, "#f1fbff");
    bodyGradient.addColorStop(0.38, ship.secondary);
    bodyGradient.addColorStop(0.72, evolution >= 6 ? "#54ff9f" : ship.hull);
    bodyGradient.addColorStop(1, evolution >= 8 ? "#ffd166" : ship.hull);

    ctx.shadowColor = ship.glow;
    ctx.shadowBlur = 28;
    ctx.fillStyle = hexToRgba(ship.accent, 0.14);
    ctx.beginPath();
    ctx.ellipse(0, 9, 38, 55, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 20;
    ctx.fillStyle = this.playerShipId === "lancer" ? "#28102e" : this.playerShipId === "aegis" ? "#0b2c2b" : "#0a2142";
    ctx.beginPath();
    ctx.moveTo(0, this.playerShipId === "lancer" ? -34 : -28);
    ctx.lineTo(this.playerShipId === "aegis" ? 38 : 33, 8);
    ctx.lineTo(wingSpan, 26);
    ctx.lineTo(9, 15);
    ctx.lineTo(0, this.playerShipId === "aegis" ? 38 : 32);
    ctx.lineTo(-9, 15);
    ctx.lineTo(-wingSpan, 26);
    ctx.lineTo(this.playerShipId === "aegis" ? -38 : -33, 8);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = bodyGradient;
    ctx.beginPath();
    ctx.moveTo(0, -bodyLength);
    ctx.lineTo(15, 17);
    ctx.lineTo(6, 13);
    ctx.lineTo(0, 34 + Math.max(0, evolution - 6) * 1.6);
    ctx.lineTo(-6, 13);
    ctx.lineTo(-15, 17);
    ctx.closePath();
    ctx.fill();

    if (evolution >= 4) {
      ctx.shadowColor = evolution >= 7 ? "#ffd166" : ship.secondary;
      ctx.shadowBlur = 18;
      ctx.fillStyle = evolution >= 7 ? "#2f2345" : "#0a2d44";
      ctx.beginPath();
      ctx.roundRect(-wingSpan - 4, 3, 13, 31, 6);
      ctx.roundRect(wingSpan - 9, 3, 13, 31, 6);
      ctx.fill();

      ctx.fillStyle = evolution >= 7 ? "#ffd166" : ship.secondary;
      ctx.beginPath();
      ctx.arc(-wingSpan + 2, 2, 3.2, 0, Math.PI * 2);
      ctx.arc(wingSpan - 2, 2, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    if (evolution >= 6) {
      ctx.strokeStyle = evolution >= 8 ? "rgba(255, 209, 102, 0.9)" : "rgba(84, 255, 159, 0.82)";
      ctx.lineWidth = 2.2;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.moveTo(-12, -22);
      ctx.lineTo(-24, 18);
      ctx.moveTo(12, -22);
      ctx.lineTo(24, 18);
      ctx.stroke();
    }

    ctx.shadowBlur = 12;
    ctx.fillStyle = "#071426";
    ctx.beginPath();
    ctx.ellipse(0, -10, 5.5, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#dff7ff";
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.ellipse(0, -15, 2.3, 6.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.strokeStyle = "rgba(223, 247, 255, 0.78)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-21, 11);
    ctx.lineTo(-35, 22);
    ctx.moveTo(21, 11);
    ctx.lineTo(35, 22);
    ctx.moveTo(0, -29);
    ctx.lineTo(0, 25);
    ctx.stroke();

    ctx.shadowColor = ship.glow;
    ctx.shadowBlur = 22;
    ctx.fillStyle = hexToRgba(ship.accent, 0.68 + enginePulse * 0.25);
    ctx.beginPath();
    ctx.ellipse(-12, 32, 4.5, 18 + enginePulse * 5, 0, 0, Math.PI * 2);
    ctx.ellipse(12, 32, 4.5, 18 + enginePulse * 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowColor = ship.secondary;
    ctx.shadowBlur = 12;
    ctx.fillStyle = evolution >= 8 ? "#ffd166" : ship.secondary;
    ctx.beginPath();
    ctx.arc(-34, 19, 2.8, 0, Math.PI * 2);
    ctx.arc(34, 19, 2.8, 0, Math.PI * 2);
    ctx.fill();

    if (evolution >= 8) {
      ctx.strokeStyle = "rgba(255, 209, 102, 0.68)";
      ctx.lineWidth = 2;
      ctx.shadowColor = "#ffd166";
      ctx.shadowBlur = 24;
      ctx.beginPath();
      ctx.ellipse(0, 2, 48, 58, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (evolution >= 11) {
      ctx.strokeStyle = "rgba(181, 108, 255, 0.72)";
      ctx.lineWidth = 2.4;
      ctx.shadowColor = "#b56cff";
      ctx.shadowBlur = 26;
      ctx.beginPath();
      ctx.moveTo(-52, 28);
      ctx.lineTo(-29, -12);
      ctx.moveTo(52, 28);
      ctx.lineTo(29, -12);
      ctx.stroke();
    }
    if (evolution >= 13) {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.8)";
      ctx.lineWidth = 2.8;
      ctx.shadowColor = "#ffffff";
      ctx.shadowBlur = 32;
      ctx.beginPath();
      ctx.ellipse(0, -2, 58, 66, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = "rgba(84, 236, 255, 0.45)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(this.player.x, this.player.y, this.player.hitRadius, 0, Math.PI * 2);
    ctx.stroke();

    if (this.player.invulnerable > 0) {
      const shieldPulse = 1 + Math.sin(this.stageTime * 12) * 0.07;
      ctx.strokeStyle = "rgba(84, 255, 159, 0.55)";
      ctx.lineWidth = 2;
      ctx.shadowColor = "#54ff9f";
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.ellipse(this.player.x, this.player.y + 2, 32 * shieldPulse, 43 * shieldPulse, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawEnemies(ctx: CanvasRenderingContext2D) {
    this.enemies.forEach((enemy) => {
      ctx.save();
      ctx.translate(enemy.x, enemy.y);
      const pulse = 0.5 + Math.sin((this.stageTime - enemy.bornAt) * 7) * 0.5;
      const bossAccent = this.getBossAccent(enemy);
      const enemyStyle = this.getEnemyStyle(enemy);
      ctx.shadowColor = enemy.kind === "boss" ? bossAccent : enemyStyle.accent;
      ctx.shadowBlur = enemy.kind === "boss" ? 28 : 16;

      ctx.fillStyle = hexToRgba(enemyStyle.accent, 0.11);
      ctx.beginPath();
      ctx.ellipse(0, 0, enemy.radius * enemyStyle.width, enemy.radius * enemyStyle.height, 0, 0, Math.PI * 2);
      ctx.fill();

      const enemyGradient = ctx.createLinearGradient(0, -enemy.radius, 0, enemy.radius);
      enemyGradient.addColorStop(0, enemyStyle.top);
      enemyGradient.addColorStop(0.55, enemyStyle.mid);
      enemyGradient.addColorStop(1, enemyStyle.base);
      ctx.fillStyle = enemyGradient;
      ctx.beginPath();
      ctx.moveTo(0, enemy.radius * enemyStyle.tail);
      ctx.lineTo(enemy.radius * enemyStyle.wing, -enemy.radius * 0.1);
      ctx.lineTo(enemy.radius * 0.36, -enemy.radius * enemyStyle.nose);
      ctx.lineTo(0, -enemy.radius * 0.55);
      ctx.lineTo(-enemy.radius * 0.36, -enemy.radius * enemyStyle.nose);
      ctx.lineTo(-enemy.radius * enemyStyle.wing, -enemy.radius * 0.1);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "rgba(255, 255, 255, 0.32)";
      ctx.lineWidth = enemy.kind === "boss" ? 2.2 : 1.4;
      ctx.beginPath();
      ctx.moveTo(-enemy.radius * 0.82, -enemy.radius * 0.08);
      ctx.lineTo(-enemy.radius * 0.22, enemy.radius * 0.25);
      ctx.lineTo(0, -enemy.radius * 0.58);
      ctx.lineTo(enemy.radius * 0.22, enemy.radius * 0.25);
      ctx.lineTo(enemy.radius * 0.82, -enemy.radius * 0.08);
      ctx.stroke();

      ctx.fillStyle = enemy.kind === "boss" ? bossAccent : enemyStyle.accent;
      ctx.shadowBlur = enemy.kind === "boss" ? 26 : 16;
      ctx.beginPath();
      ctx.arc(0, 1, Math.max(4, enemy.radius * (0.22 + pulse * 0.04)), 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = enemyStyle.secondary;
      ctx.beginPath();
      ctx.arc(-enemy.radius * 0.46, enemy.radius * 0.1, Math.max(2.6, enemy.radius * 0.09), 0, Math.PI * 2);
      ctx.arc(enemy.radius * 0.46, enemy.radius * 0.1, Math.max(2.6, enemy.radius * 0.09), 0, Math.PI * 2);
      ctx.fill();

      if (enemy.kind === "boss") {
        ctx.strokeStyle = bossAccent;
        ctx.lineWidth = 3 + pulse * 1.2;
        ctx.beginPath();
        ctx.arc(0, 0, enemy.radius + 8, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = "rgba(56, 216, 255, 0.42)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-enemy.radius * 1.2, enemy.radius * 0.35);
        ctx.lineTo(enemy.radius * 1.2, enemy.radius * 0.35);
        ctx.stroke();
      }
      ctx.restore();
    });
  }

  private drawBullets(ctx: CanvasRenderingContext2D) {
    this.playerBullets.forEach((bullet) => {
      this.drawBullet(ctx, bullet);
    });
    this.enemyBullets.forEach((bullet) => {
      this.drawBullet(ctx, bullet);
    });
  }

  private drawBombs(ctx: CanvasRenderingContext2D) {
    this.bombs.forEach((bomb) => {
      ctx.save();
      ctx.translate(bomb.x, bomb.y);
      ctx.shadowColor = "#ffd166";
      ctx.shadowBlur = 24;
      ctx.fillStyle = "#271a30";
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, bomb.radius * 0.82, bomb.radius * 1.35, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#f1fbff";
      ctx.beginPath();
      ctx.arc(0, -bomb.radius * 0.22, Math.max(2.4, bomb.radius * 0.28), 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "rgba(255, 209, 102, 0.45)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, bomb.radius * 1.2);
      ctx.lineTo(0, bomb.radius * 2.9);
      ctx.stroke();
      ctx.restore();
    });
  }

  private drawBullet(ctx: CanvasRenderingContext2D, bullet: Bullet) {
      ctx.save();
      ctx.shadowColor = bullet.color;
      ctx.shadowBlur = bullet.owner === "player" ? 22 : 18;
      ctx.fillStyle = bullet.color;

      const trail = bullet.owner === "player" ? 42 : 28;
      const tailGradient = ctx.createLinearGradient(bullet.x, bullet.y, bullet.x - bullet.vx * 0.045, bullet.y - bullet.vy * 0.045);
      tailGradient.addColorStop(0, bullet.color);
      tailGradient.addColorStop(1, "rgba(255,255,255,0)");
      ctx.strokeStyle = tailGradient;
      ctx.lineWidth = bullet.owner === "player" ? bullet.radius * 1.55 : bullet.radius * 1.2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(bullet.x, bullet.y);
      ctx.lineTo(bullet.x - (bullet.vx / 520) * trail, bullet.y - (bullet.vy / 520) * trail);
      ctx.stroke();

      ctx.beginPath();
      if (bullet.owner === "enemy") {
        ctx.arc(bullet.x, bullet.y, bullet.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.72)";
        ctx.lineWidth = 1.4;
        ctx.stroke();
      } else {
        ctx.roundRect(bullet.x - bullet.radius * 0.42, bullet.y - bullet.radius * 2.5, bullet.radius * 0.84, bullet.radius * 4.2, bullet.radius);
        ctx.fill();
        ctx.fillStyle = "#f1fbff";
        ctx.globalAlpha = 0.86;
        ctx.fillRect(bullet.x - 1, bullet.y - bullet.radius * 2.1, 2, bullet.radius * 3.2);
      }
      ctx.restore();
  }

  private drawPowerUps(ctx: CanvasRenderingContext2D) {
    this.powerUps.forEach((powerUp) => {
      ctx.save();
      ctx.translate(powerUp.x, powerUp.y);
      const isBomb = powerUp.kind === "bomb";
      const color = isBomb ? "#ffd166" : "#54ff9f";
      ctx.shadowColor = color;
      ctx.shadowBlur = 18;
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, powerUp.radius, 0, Math.PI * 2);
      ctx.stroke();
      if (isBomb) {
        ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-7, -7);
        ctx.lineTo(7, 7);
        ctx.moveTo(7, -7);
        ctx.lineTo(-7, 7);
        ctx.stroke();
      }
      ctx.fillStyle = color;
      ctx.font = "700 14px Orbitron, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(isBomb ? "B" : "P", 0, 1);
      ctx.restore();
    });
  }

  private drawParticles(ctx: CanvasRenderingContext2D) {
    this.particles.forEach((particle) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
      ctx.shadowColor = particle.color;
      ctx.shadowBlur = 16;
      if (particle.kind === "ring") {
        const progress = 1 - particle.life / particle.maxLife;
        ctx.strokeStyle = particle.color;
        ctx.lineWidth = 4 * (1 - progress);
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.radius * (0.25 + progress), 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = particle.kind === "smoke" ? "rgba(112, 128, 148, 0.5)" : particle.color;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });
  }

  private drawVignette(ctx: CanvasRenderingContext2D) {
    const gradient = ctx.createRadialGradient(WIDTH / 2, HEIGHT / 2, 120, WIDTH / 2, HEIGHT / 2, 430);
    gradient.addColorStop(0, "rgba(0,0,0,0)");
    gradient.addColorStop(1, "rgba(0,0,0,0.62)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255, 61, 90, ${this.flash * 0.28})`;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function distance(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function hexToRgba(hex: string, alpha: number) {
  const value = hex.replace("#", "");
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
