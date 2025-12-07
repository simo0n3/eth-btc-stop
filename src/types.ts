export type Direction = "below" | "above";

export interface StopConfig {
  price: number;
  direction: Direction;
  action: "close-both";
}

export interface TriggerState {
  triggered: boolean;
  triggeredAt?: number;
}

export interface Position {
  symbol: string;
  positionAmt: number;
  entryPrice: number;
  unRealizedProfit: number;
  leverage: number;
  marginType: string;
  positionSide?: PositionSide;
}

export interface PriceState {
  ethbtc?: number;
  ethusdt?: number;
  btcusdt?: number;
  updatedAt?: number;
}

export interface WsStatus {
  price: "connected" | "connecting" | "disconnected";
  mark: "connected" | "connecting" | "disconnected";
  userData: "connected" | "connecting" | "disconnected";
}

export type PositionSide = "BOTH" | "LONG" | "SHORT";

export interface StateSnapshot {
  prices: PriceState;
  positions: Record<string, Position>;
  stopConfig?: StopConfig;
  triggerState: TriggerState;
  logs: LogEntry[];
  wsStatus: WsStatus;
}

export interface LogEntry {
  ts: number;
  level: LogLevel;
  message: string;
  meta?: Record<string, unknown>;
}

export type LogLevel = "info" | "error";
