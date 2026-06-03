import { describe, expect, it } from "vitest";
import { GameEngine } from "./engine";
import type { InputState } from "./types";
import { STAGES } from "./waves";

const idleInput: InputState = {
  up: false,
  down: false,
  left: false,
  right: false,
  bombPressed: false,
  pausePressed: false,
};

const HEIGHT_FOR_TEST = 720;

function step(engine: GameEngine, seconds: number) {
  const delta = 1 / 60;
  for (let elapsed = 0; elapsed < seconds; elapsed += delta) {
    engine.update(delta, idleInput);
  }
}

function triggerStageClear(engine: GameEngine) {
  const internal = engine as unknown as {
    spawned: Set<number>;
    enemies: unknown[];
    stageTime: number;
    currentStage: { waves: { kind: string }[]; victoryAfter: number };
  };

  internal.currentStage.waves.forEach((_, index) => internal.spawned.add(index));
  internal.enemies = [];
  internal.stageTime = internal.currentStage.victoryAfter + 0.1;
  engine.update(1 / 60, idleInput);
}

function forceStageCompletion(engine: GameEngine) {
  triggerStageClear(engine);
  step(engine, 3.2);
}

describe("GameEngine feel tuning", () => {
  it("defines the planned stages in order", () => {
    expect(STAGES.map((stage) => stage.name)).toEqual([
      "Night Harbor",
      "Neon Canyon",
      "Orbital Gate",
      "Solar Bastion",
      "Astra Core",
      "Eclipse Forge",
      "Omega Rift",
      "Nova Citadel",
      "Void Basilica",
      "Singularity Throne",
      "Quantum Labyrinth",
      "Seraph Dominion",
      "Phantom Expanse",
      "Zenith Maelstrom",
      "Genesis Crucible",
      "Celestial Arsenal",
      "Prism Graveyard",
      "Hyperion Spiral",
      "Event Horizon",
      "Neon Ragnarok",
    ]);
  });

  it("ramps duration and difficulty from stage to stage", () => {
    for (let index = 1; index < STAGES.length; index += 1) {
      const previous = STAGES[index - 1];
      const current = STAGES[index];

      expect(current.durationSeconds).toBeGreaterThan(previous.durationSeconds);
      expect(current.difficultyRating).toBeGreaterThan(previous.difficultyRating);
      expect(current.enemyHealthScale).toBeGreaterThan(previous.enemyHealthScale);
      expect(current.enemySpeedScale).toBeGreaterThan(previous.enemySpeedScale);
      expect(current.fireCooldownScale).toBeLessThan(previous.fireCooldownScale);
      expect(current.scoreScale).toBeGreaterThan(previous.scoreScale);
    }
  });

  it("gives every stage a distinct enemy mix and boss setup", () => {
    const enemyCounts = STAGES.map((stage) => stage.waves.length);
    const enemyMixes = STAGES.map((stage) => {
      const counts = stage.waves.reduce<Record<string, number>>((result, wave) => {
        result[wave.kind] = (result[wave.kind] ?? 0) + 1;
        return result;
      }, {});
      return Object.entries(counts)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([kind, count]) => `${kind}:${count}`)
        .join(",");
    });
    const bossProfiles = STAGES.map((stage) => {
      const bosses = stage.waves.filter((wave) => wave.kind === "boss");
      const variants = [...new Set(bosses.map((boss) => boss.bossVariant))].join("+");
      return `${variants}:${bosses.length}`;
    });

    expect(new Set(enemyCounts).size).toBe(STAGES.length);
    expect(new Set(enemyMixes).size).toBeGreaterThan(1);
    expect(bossProfiles).toEqual([
      "vanguard:1",
      "weaver:1",
      "sentinel:2",
      "bastion:2",
      "core:3",
      "eclipse:3",
      "omega:4",
      "nova:4",
      "void:5",
      "apex+overlord:4",
      "quantum:5",
      "seraph:6",
      "phantom+overlord:7",
      "zenith:8",
      "genesis+overlord:9",
      "quantum+seraph:10",
      "seraph+phantom:11",
      "zenith+overlord:12",
      "genesis+void:13",
      "genesis+overlord:14",
    ]);
  });

  it("continues escalating late-stage boss lead-in, duration, and boss count", () => {
    const lateStages = STAGES.filter((stage) => stage.number >= 11);

    lateStages.forEach((stage, index) => {
      const previous = STAGES[STAGES.indexOf(stage) - 1];
      const firstBossAt = Math.min(
        ...stage.waves
          .filter((wave) => wave.kind === "boss")
          .map((wave) => wave.at),
      );
      const previousFirstBossAt = Math.min(
        ...previous.waves
          .filter((wave) => wave.kind === "boss")
          .map((wave) => wave.at),
      );

      expect(firstBossAt - stage.finalWaveAt).toBeGreaterThan(previousFirstBossAt - previous.finalWaveAt);
      expect(stage.durationSeconds).toBeGreaterThan(previous.durationSeconds);
      expect(stage.enemyHealthScale).toBeGreaterThan(previous.enemyHealthScale);
      expect(stage.fireCooldownScale).toBeLessThan(previous.fireCooldownScale);
      expect(stage.waves.filter((wave) => wave.kind === "boss")).toHaveLength(5 + index);
    });
  });

  it("extends the boss lead-in from stage six onward", () => {
    STAGES.filter((stage) => stage.number >= 6).forEach((stage) => {
      const firstBossAt = Math.min(
        ...stage.waves
          .filter((wave) => wave.kind === "boss")
          .map((wave) => wave.at),
      );

      expect(firstBossAt - stage.finalWaveAt).toBeGreaterThanOrEqual(20);
      expect(stage.enemyHealthScale).toBeGreaterThan(2);
      expect(stage.fireCooldownScale).toBeLessThan(0.55);
    });
  });

  it("adds an extra big boss encounter to stage ten", () => {
    const stageTen = STAGES.find((stage) => stage.number === 10);
    expect(stageTen).toBeDefined();

    const bosses = stageTen!.waves.filter((wave) => wave.kind === "boss");
    const bigBosses = bosses.filter((boss) => boss.bossVariant === "overlord");
    const firstBossAt = Math.min(...bosses.map((boss) => boss.at));
    const bigBossAt = Math.min(...bigBosses.map((boss) => boss.at));

    expect(bigBosses).toHaveLength(1);
    expect(bigBossAt - firstBossAt).toBeGreaterThanOrEqual(18);
    expect(bigBosses[0].healthScale).toBeGreaterThan(2);
    expect(bigBosses[0].radiusScale).toBeGreaterThan(1.4);
  });

  it("reports the active stage metadata through the HUD", () => {
    const engine = new GameEngine();

    engine.start();

    expect(engine.getHud()).toMatchObject({
      stageNumber: 1,
      stageName: "Night Harbor",
    });
  });

  it("uses selectable starting ship stats in the HUD", () => {
    const engine = new GameEngine("aegis");

    engine.start();

    expect(engine.getHud()).toMatchObject({
      playerShip: "aegis",
      playerShipName: "翠盾",
      playerHealth: 118,
      playerMaxHealth: 118,
    });
  });

  it("can switch the ready ship before launch", () => {
    const engine = new GameEngine();

    engine.setPlayerShip("lancer");

    expect(engine.getHud()).toMatchObject({
      playerShip: "lancer",
      playerShipName: "緋槍",
      playerMaxHealth: 88,
    });
  });

  it("reports player health and absorbs a hit before losing a life", () => {
    const engine = new GameEngine();
    const internal = engine as unknown as {
      player: { x: number; y: number; invulnerable: number };
      enemyBullets: { id: number; owner: "enemy"; x: number; y: number; vx: number; vy: number; radius: number; damage: number; color: string }[];
    };

    engine.start();
    internal.player.invulnerable = 0;
    internal.enemyBullets.push({
      id: 999,
      owner: "enemy",
      x: internal.player.x,
      y: internal.player.y,
      vx: 0,
      vy: 0,
      radius: 8,
      damage: 1,
      color: "#ff3dd6",
    });
    engine.update(1 / 60, idleInput);

    expect(engine.getHud()).toMatchObject({
      lives: 3,
      playerHealth: 66,
      playerMaxHealth: 100,
    });
  });

  it("keeps evolving the player ship and weapon past the early power cap", () => {
    const engine = new GameEngine();
    const internal = engine as unknown as {
      player: { x: number; y: number; shootCooldown: number };
      powerUps: { id: number; x: number; y: number; radius: number; vy: number }[];
      playerBullets: { damage: number; color: string }[];
    };

    engine.start();
    for (let index = 0; index < 5; index += 1) {
      internal.powerUps.push({
        id: 900 + index,
        x: internal.player.x,
        y: internal.player.y,
        radius: 13,
        vy: 0,
      });
      engine.update(1 / 60, idleInput);
    }

    internal.playerBullets = [];
    internal.player.shootCooldown = 0;
    engine.update(1 / 60, idleInput);

    expect(engine.getHud().power).toBe(6);
    expect(internal.playerBullets.length).toBeGreaterThanOrEqual(5);
    expect(internal.playerBullets.some((bullet) => bullet.damage > 1)).toBe(true);
  });

  it("raises the power evolution ceiling in late stages", () => {
    const engine = new GameEngine();
    const internal = engine as unknown as {
      currentStageIndex: number;
      player: { x: number; y: number; shootCooldown: number };
      powerUps: { id: number; x: number; y: number; radius: number; vy: number }[];
      playerBullets: { damage: number; color: string }[];
    };

    engine.start();
    internal.currentStageIndex = 19;
    for (let index = 0; index < 17; index += 1) {
      internal.powerUps.push({
        id: 1200 + index,
        x: internal.player.x,
        y: internal.player.y,
        radius: 13,
        vy: 0,
      });
      engine.update(1 / 60, idleInput);
    }

    internal.playerBullets = [];
    internal.player.shootCooldown = 0;
    engine.update(1 / 60, idleInput);

    expect(engine.getHud()).toMatchObject({
      stageNumber: 20,
      power: 18,
      maxPower: 18,
    });
    expect(internal.playerBullets.length).toBeGreaterThanOrEqual(12);
    expect(internal.playerBullets.some((bullet) => bullet.damage >= 3)).toBe(true);
  });

  it("collects bomb treasures to increase bomb stock and evolve bomb level", () => {
    const engine = new GameEngine();
    const internal = engine as unknown as {
      player: { x: number; y: number };
      powerUps: { id: number; kind: "bomb"; x: number; y: number; radius: number; vy: number }[];
    };

    engine.start();
    internal.powerUps.push({
      id: 1400,
      kind: "bomb",
      x: internal.player.x,
      y: internal.player.y,
      radius: 14,
      vy: 0,
    });
    engine.update(1 / 60, idleInput);

    expect(engine.getHud()).toMatchObject({
      bombs: 2,
      maxBombs: 3,
      bombLevel: 2,
      maxBombLevel: 4,
    });
  });

  it("throws a bomb with B and detonates it about two ship lengths ahead", () => {
    const engine = new GameEngine();
    const internal = engine as unknown as {
      player: { x: number; y: number };
      enemies: {
        id: number;
        kind: "scout";
        x: number;
        y: number;
        radius: number;
        health: number;
        maxHealth: number;
        speed: number;
        score: number;
        bornAt: number;
        shootTimer: number;
        pattern: "drift";
        phase: number;
      }[];
      enemyBullets: { id: number; owner: "enemy"; x: number; y: number; vx: number; vy: number; radius: number; damage: number; color: string }[];
      bombs: unknown[];
    };

    engine.start();
    internal.enemies.push({
      id: 1500,
      kind: "scout",
      x: internal.player.x,
      y: internal.player.y - 112,
      radius: 16,
      health: 60,
      maxHealth: 60,
      speed: 0,
      score: 120,
      bornAt: 0,
      shootTimer: 999,
      pattern: "drift",
      phase: 0,
    });
    internal.enemyBullets.push({
      id: 1501,
      owner: "enemy",
      x: internal.player.x,
      y: internal.player.y - 112,
      vx: 0,
      vy: 0,
      radius: 7,
      damage: 1,
      color: "#ff3dd6",
    });

    engine.update(1 / 60, { ...idleInput, bombPressed: true });
    expect(engine.getHud().bombs).toBe(0);
    expect(internal.bombs).toHaveLength(1);

    step(engine, 0.35);

    expect(internal.enemies[0].health).toBeLessThan(60);
    expect(internal.enemyBullets).toHaveLength(0);
    expect(internal.bombs).toHaveLength(0);
  });

  it("does not punish a new player with game over during the first idle seconds", () => {
    const engine = new GameEngine();

    engine.start();
    step(engine, 15);

    const hud = engine.getHud();
    expect(hud.state).toBe("running");
    expect(hud.lives).toBeGreaterThan(0);
  });

  it("advances from stage one to stage two instead of ending the game", () => {
    const engine = new GameEngine();

    engine.start();
    forceStageCompletion(engine);

    expect(engine.getHud()).toMatchObject({
      state: "running",
      stageNumber: 2,
      stageName: "Neon Canyon",
      stageTime: expect.any(Number),
    });
    expect(engine.getHud().stageTime).toBeLessThan(1);
  });

  it("plays a clear exit and next-stage entry animation between stages", () => {
    const engine = new GameEngine();
    const internal = engine as unknown as {
      player: { y: number; angle: number };
      stageTransition: { mode: "clearExit" | "introEntry"; timer: number } | null;
    };

    engine.start();
    triggerStageClear(engine);

    expect(engine.getHud()).toMatchObject({
      state: "running",
      stageNumber: 1,
      stageName: "Night Harbor",
    });
    expect(internal.stageTransition?.mode).toBe("clearExit");

    step(engine, 0.7);
    expect(internal.player.y).toBeLessThan(HEIGHT_FOR_TEST - 92);
    expect(Math.abs(internal.player.angle)).toBeGreaterThan(1);

    step(engine, 2.5);
    expect(engine.getHud()).toMatchObject({
      state: "running",
      stageNumber: 2,
      stageName: "Neon Canyon",
    });
    expect(internal.stageTransition).toBeNull();
    expect(internal.player.y).toBe(HEIGHT_FOR_TEST - 92);
    expect(engine.getHud().stageTime).toBeLessThan(1);
  });

  it("keeps advancing through expanded stages and only wins after the final stage", () => {
    const engine = new GameEngine();

    engine.start();
    for (let index = 1; index < STAGES.length; index += 1) {
      forceStageCompletion(engine);
    }

    expect(engine.getHud()).toMatchObject({
      state: "running",
      stageNumber: 20,
      stageName: "Neon Ragnarok",
    });

    forceStageCompletion(engine);
    expect(engine.getHud().state).toBe("victory");
  });
});
