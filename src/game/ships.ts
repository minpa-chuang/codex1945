import type { PlayerShipId } from "./types";

export type PlayerShipDefinition = {
  id: PlayerShipId;
  name: string;
  role: string;
  accent: string;
  secondary: string;
  hull: string;
  glow: string;
  maxHealth: number;
  speed: number;
  hitRadius: number;
  wingScale: number;
};

export const PLAYER_SHIPS: PlayerShipDefinition[] = [
  {
    id: "raptor",
    name: "蒼隼",
    role: "均衡型",
    accent: "#38d8ff",
    secondary: "#8af7ff",
    hull: "#1784b8",
    glow: "#1ed8ff",
    maxHealth: 100,
    speed: 285,
    hitRadius: 8,
    wingScale: 1,
  },
  {
    id: "lancer",
    name: "緋槍",
    role: "突擊型",
    accent: "#ff3dd6",
    secondary: "#ffd166",
    hull: "#9b2f78",
    glow: "#ff5f9e",
    maxHealth: 88,
    speed: 320,
    hitRadius: 7,
    wingScale: 0.92,
  },
  {
    id: "aegis",
    name: "翠盾",
    role: "重裝型",
    accent: "#54ff9f",
    secondary: "#7df9ff",
    hull: "#1f8f67",
    glow: "#54ff9f",
    maxHealth: 118,
    speed: 260,
    hitRadius: 9,
    wingScale: 1.12,
  },
];

export function getPlayerShip(id: PlayerShipId) {
  return PLAYER_SHIPS.find((ship) => ship.id === id) ?? PLAYER_SHIPS[0];
}
