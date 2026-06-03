import { useEffect, useRef } from "react";
import { GameEngine } from "../game/engine";
import type { HudSnapshot, InputState, PlayerShipId } from "../game/types";

type GameCanvasProps = {
  launchSignal: number;
  playerShip: PlayerShipId;
  onHudChange: (hud: HudSnapshot) => void;
};

const keyMap: Record<string, keyof Omit<InputState, "pausePressed">> = {
  ArrowUp: "up",
  KeyW: "up",
  ArrowDown: "down",
  KeyS: "down",
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
};

export function GameCanvas({ launchSignal, playerShip, onHudChange }: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const inputRef = useRef<InputState>({
    up: false,
    down: false,
    left: false,
    right: false,
    bombPressed: false,
    pausePressed: false,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const engine = new GameEngine(playerShip);
    engineRef.current = engine;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;

    const pixelRatio = window.devicePixelRatio || 1;
    canvas.width = engine.width * pixelRatio;
    canvas.height = engine.height * pixelRatio;
    canvas.style.width = `${engine.width}px`;
    canvas.style.height = `${engine.height}px`;
    ctx.scale(pixelRatio, pixelRatio);

    let frame = 0;
    let lastTime = performance.now();
    let lastHudPush = 0;
    let lastHudState = engine.getHud().state;

    const animate = (time: number) => {
      const delta = Math.min(0.033, (time - lastTime) / 1000);
      lastTime = time;
      engine.update(delta, inputRef.current);
      engine.draw(ctx);
      const hud = engine.getHud();
      if (time - lastHudPush > 100 || hud.state !== lastHudState) {
        onHudChange(hud);
        lastHudPush = time;
        lastHudState = hud.state;
      }
      frame = requestAnimationFrame(animate);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const mapped = keyMap[event.code];
      if (mapped) {
        inputRef.current[mapped] = true;
        event.preventDefault();
      }
      if (event.code === "Space" || event.code === "Enter") {
        const hud = engine.getHud();
        if (hud.state === "ready" || hud.state === "gameOver" || hud.state === "victory") {
          engine.start();
          event.preventDefault();
        }
      }
      if (event.code === "KeyP" || event.code === "Escape") {
        inputRef.current.pausePressed = true;
        event.preventDefault();
      }
      if (event.code === "KeyB") {
        inputRef.current.bombPressed = true;
        event.preventDefault();
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      const mapped = keyMap[event.code];
      if (mapped) {
        inputRef.current[mapped] = false;
        event.preventDefault();
      }
      if (event.code === "KeyP" || event.code === "Escape") {
        inputRef.current.pausePressed = false;
      }
      if (event.code === "KeyB") {
        inputRef.current.bombPressed = false;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    frame = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [onHudChange, playerShip]);

  useEffect(() => {
    engineRef.current?.setPlayerShip(playerShip);
  }, [playerShip]);

  useEffect(() => {
    if (launchSignal > 0) {
      engineRef.current?.start();
    }
  }, [launchSignal]);

  return <canvas ref={canvasRef} className="game-canvas" aria-label="霓虹空戰遊戲區" />;
}
