export type GamePhase = "ready" | "running" | "paused" | "gameOver" | "victory";

export type HudSnapshot = {
  score: number;
  lives: number;
  playerHealth: number;
  playerMaxHealth: number;
  stageTime: number;
  stageNumber: number;
  stageName: string;
  stageDuration: number;
  difficultyRating: number;
  power: number;
  maxPower: number;
  bombs: number;
  maxBombs: number;
  bombLevel: number;
  maxBombLevel: number;
  playerShip: PlayerShipId;
  playerShipName: string;
  state: GamePhase;
  bossHealth: number | null;
  waveLabel: string;
};

export type InputState = {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  bombPressed: boolean;
  pausePressed: boolean;
};

export type EntityKind = "scout" | "striker" | "elite" | "boss";
export type PlayerShipId = "raptor" | "lancer" | "aegis";
export type BossVariant =
  | "vanguard"
  | "weaver"
  | "sentinel"
  | "bastion"
  | "core"
  | "eclipse"
  | "omega"
  | "nova"
  | "void"
  | "apex"
  | "overlord"
  | "quantum"
  | "seraph"
  | "phantom"
  | "zenith"
  | "genesis";

export type Enemy = {
  id: number;
  kind: EntityKind;
  x: number;
  y: number;
  radius: number;
  health: number;
  maxHealth: number;
  speed: number;
  score: number;
  bornAt: number;
  shootTimer: number;
  pattern: "drift" | "sine" | "boss";
  phase: number;
  bossVariant?: BossVariant;
};

export type Bullet = {
  id: number;
  owner: "player" | "enemy";
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  color: string;
};

export type Particle = {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
  color: string;
  kind?: "spark" | "ring" | "smoke";
};

export type PowerUp = {
  id: number;
  kind?: "power" | "bomb";
  x: number;
  y: number;
  radius: number;
  vy: number;
};

export type BombProjectile = {
  id: number;
  x: number;
  y: number;
  targetY: number;
  vy: number;
  radius: number;
  level: number;
  armed: boolean;
};
