import { config } from "./config";
import { LogEntry, LogLevel } from "./types";

const logs: LogEntry[] = [];
let broadcastHook: ((entry: LogEntry) => void) | undefined;

export function addLog(entry: Omit<LogEntry, "ts"> & { ts?: number }) {
  const payload: LogEntry = { ts: entry.ts ?? Date.now(), level: entry.level, message: entry.message, meta: entry.meta };
  logs.push(payload);
  if (logs.length > config.logRetention) {
    logs.shift();
  }
  if (payload.level === "error") {
    console.error(`[${new Date(payload.ts).toISOString()}] ${payload.level.toUpperCase()} ${payload.message}`, payload.meta || "");
  } else {
    console.log(`[${new Date(payload.ts).toISOString()}] ${payload.level.toUpperCase()} ${payload.message}`, payload.meta || "");
  }
  if (broadcastHook) {
    broadcastHook(payload);
  }
}

export function getLogs() {
  return [...logs];
}

export function onLog(listener: (entry: LogEntry) => void) {
  broadcastHook = listener;
}
