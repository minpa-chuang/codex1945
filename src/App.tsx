import { useMemo, useState } from "react";
import { GameCanvas } from "./components/GameCanvas";
import { PLAYER_SHIPS } from "./game/ships";
import type { HudSnapshot, PlayerShipId } from "./game/types";

const defaultHud: HudSnapshot = {
  score: 0,
  lives: 3,
  playerHealth: 100,
  playerMaxHealth: 100,
  stageTime: 0,
  stageNumber: 1,
  stageName: "Night Harbor",
  stageDuration: 35,
  difficultyRating: 1,
  power: 1,
  maxPower: 8,
  bombs: 1,
  maxBombs: 3,
  bombLevel: 1,
  maxBombLevel: 4,
  playerShip: "raptor",
  playerShipName: "蒼隼",
  state: "ready",
  bossHealth: null,
  waveLabel: "STAGE 01",
};

const stageNamesZh: Record<string, string> = {
  "Night Harbor": "夜港突襲",
  "Neon Canyon": "霓虹峽谷",
  "Orbital Gate": "軌道之門",
  "Solar Bastion": "日冕堡壘",
  "Astra Core": "星核深域",
  "Eclipse Forge": "蝕影鍛爐",
  "Omega Rift": "奧米加裂隙",
  "Nova Citadel": "新星城塞",
  "Void Basilica": "虛空聖殿",
  "Singularity Throne": "奇點王座",
  "Quantum Labyrinth": "量子迷宮",
  "Seraph Dominion": "熾天領域",
  "Phantom Expanse": "幻影星野",
  "Zenith Maelstrom": "天頂漩渦",
  "Genesis Crucible": "創世熔爐",
  "Celestial Arsenal": "天穹兵工廠",
  "Prism Graveyard": "稜鏡殘骸帶",
  "Hyperion Spiral": "亥伯龍螺旋",
  "Event Horizon": "事件視界",
  "Neon Ragnarok": "霓虹終局",
};

function formatWaveLabel(hud: HudSnapshot) {
  if (hud.bossHealth !== null) return "魔王核心";
  if (hud.waveLabel === "FINAL WAVE") return "最終攻勢";
  return `第 ${hud.stageNumber.toString().padStart(2, "0")} 關`;
}

function getWeaponMode(power: number) {
  if (power >= 13) return "創世核心";
  if (power >= 11) return "幻影陣列";
  if (power >= 9) return "量子翼炮";
  if (power >= 8) return "終階變身";
  if (power >= 6) return "光束翼炮";
  if (power >= 4) return "翼炮展開";
  if (power >= 2) return "雙聯火線";
  return "基礎雷射";
}

export default function App() {
  const [hud, setHud] = useState<HudSnapshot>(defaultHud);
  const [launchSignal, setLaunchSignal] = useState(0);
  const [selectedShip, setSelectedShip] = useState<PlayerShipId>("raptor");
  const stageName = stageNamesZh[hud.stageName] ?? hud.stageName;
  const waveLabel = formatWaveLabel(hud);
  const playerHealthPercent = Math.max(0, Math.min(100, (hud.playerHealth / hud.playerMaxHealth) * 100));
  const powerPercent = Math.min(100, (hud.power / hud.maxPower) * 100);
  const weaponMode = getWeaponMode(hud.power);

  const statusTitle = useMemo(() => {
    if (hud.state === "ready") return "霓虹空戰";
    if (hud.state === "paused") return "任務暫停";
    if (hud.state === "gameOver") return "任務失敗";
    if (hud.state === "victory") return "戰區突破";
    return null;
  }, [hud.state]);

  return (
    <main className="app-shell">
      <section className="side-panel left-panel" aria-label="任務狀態">
        <div className="panel-block radar-block">
          <span className="panel-label">雷達</span>
          <div className="radar">
            <span className="radar-player" />
            <span className="radar-dot dot-a" />
            <span className="radar-dot dot-b" />
            <span className="radar-dot dot-c" />
            <span className="radar-dot dot-d" />
          </div>
        </div>
      </section>

      <section className="game-column" aria-label="霓虹空戰遊戲">
        <div className="top-strip">
          <span className="stage-status">{waveLabel} - {stageName}</span>
          <span className="top-hud" aria-label="分數與生命狀態">
            <span className="top-score">分數 <b>{hud.score.toLocaleString("zh-TW").padStart(7, "0")}</b></span>
            <span className="top-lives" aria-label={`剩餘生命 ${hud.lives}`}>
              {Array.from({ length: 3 }).map((_, index) => (
                <span key={index} className={index < hud.lives ? "life active" : "life"} />
              ))}
            </span>
            <span className="top-health" aria-label={`我方飛機生命值 ${Math.ceil(playerHealthPercent)}%`}>
              <span className="top-health-label">耐久</span>
              <span className="top-health-meter">
                <span style={{ width: `${playerHealthPercent}%` }} />
              </span>
              <b>{Math.ceil(playerHealthPercent)}%</b>
            </span>
          </span>
          <span className="time-status">{Math.floor(hud.stageTime).toString().padStart(3, "0")} / {hud.stageDuration} 秒</span>
          <span className="control-status">WASD / 方向鍵 / B 炸彈</span>
        </div>
        <div className="canvas-frame">
          <GameCanvas launchSignal={launchSignal} playerShip={selectedShip} onHudChange={setHud} />
          {statusTitle && (
            <div className="overlay">
              <p className="overlay-kicker">原創網頁街機</p>
              <h1>{statusTitle}</h1>
              <p>
                {hud.state === "ready"
                  ? "閃避霓虹彈幕、清除敵機波次，擊破魔王核心。"
                  : hud.state === "paused"
                    ? "按 P 繼續出擊。"
                    : hud.state === "victory"
                      ? "夜航走廊已打開。再挑戰一次，刷新更高分。"
                      : "戰機墜落，但跑道仍然亮著。"}
              </p>
              {hud.state === "ready" && (
                <div className="ship-select" aria-label="選擇出戰初始飛機">
                  {PLAYER_SHIPS.map((ship) => (
                    <button
                      key={ship.id}
                      type="button"
                      className={selectedShip === ship.id ? "ship-option active" : "ship-option"}
                      onClick={() => setSelectedShip(ship.id)}
                    >
                      <span className="ship-swatch" style={{ "--ship-accent": ship.accent, "--ship-secondary": ship.secondary } as React.CSSProperties} />
                      <span>
                        <b>{ship.name}</b>
                        <small>{ship.role}</small>
                      </span>
                    </button>
                  ))}
                </div>
              )}
              <button type="button" onClick={() => setLaunchSignal((value) => value + 1)}>
                {hud.state === "ready" ? "開始任務" : "重新開始"}
              </button>
            </div>
          )}
        </div>
      </section>

      <section className="side-panel right-panel" aria-label="武器系統">
        <div className="panel-block power-block">
          <span className="panel-label">火力</span>
          <div className="power-ring" style={{ "--power": `${powerPercent}%` } as React.CSSProperties}>
            <strong>{hud.power}</strong>
            <small>/ {hud.maxPower}</small>
          </div>
        </div>
        <div className="panel-block">
          <span className="panel-label">武裝</span>
          <div className="weapon-row active"><span>機型</span><b>{hud.playerShipName}</b></div>
          <div className="weapon-row active"><span>{weaponMode}</span><b>{hud.power}</b></div>
          <div className="weapon-row active"><span>炸彈</span><b>{hud.bombs}/{hud.maxBombs}</b></div>
          <div className="weapon-row"><span>炸彈等級</span><b>{hud.bombLevel}/{hud.maxBombLevel}</b></div>
          <div className="weapon-row"><span>寶物成長</span><b>{hud.power < hud.maxPower ? "ON" : "MAX"}</b></div>
          <div className="weapon-row"><span>威脅</span><b>{hud.difficultyRating}</b></div>
          <div className="weapon-row"><span>護盾</span><b>--</b></div>
        </div>
        {hud.bossHealth !== null && (
          <div className="panel-block boss-block">
            <span className="panel-label">魔王核心</span>
            <div className="boss-meter">
              <span style={{ width: `${Math.max(0, hud.bossHealth)}%` }} />
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
