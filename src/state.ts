import { PriceState, Position, StopConfig, TriggerState, WsStatus } from "./types";
import { getLogs } from "./logger";

const prices: PriceState = {};
const positions: Record<string, Position> = {};
let stopConfig: StopConfig | undefined;
let triggerState: TriggerState = { triggered: false };
let wsStatus: WsStatus = {
  price: "connecting",
  mark: "connecting",
  userData: "connecting",
};

export function setPrice(key: keyof PriceState, value: number | undefined) {
  prices[key] = value;
  prices.updatedAt = Date.now();
}

export function getPrices() {
  return { ...prices };
}

export function setPosition(symbol: string, position: Position) {
  positions[symbol] = position;
}

export function getPositions() {
  return { ...positions };
}

export function setStopConfig(config?: StopConfig) {
  stopConfig = config;
  if (!config) {
    triggerState = { triggered: false };
  }
}

export function getStopConfig() {
  return stopConfig;
}

export function setTriggerState(state: TriggerState) {
  triggerState = state;
}

export function getTriggerState() {
  return triggerState;
}

export function setWsStatus(partial: Partial<WsStatus>) {
  wsStatus = { ...wsStatus, ...partial };
}

export function getWsStatus() {
  return wsStatus;
}

export function snapshot() {
  return {
    prices: getPrices(),
    positions: getPositions(),
    stopConfig: getStopConfig(),
    triggerState: getTriggerState(),
    wsStatus: getWsStatus(),
    logs: getLogs(),
  };
}
