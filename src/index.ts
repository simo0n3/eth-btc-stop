import express from "express";
import http from "http";
import cors from "cors";
import path from "path";
import { config, requireEnv } from "./config";
import { addLog, onLog } from "./logger";
import { initBroadcaster, broadcastState } from "./broadcaster";
import { BinanceClient } from "./binance";
import { Streamer } from "./streamer";
import { StopManager } from "./stopManager";
import { snapshot, setStopConfig, setTriggerState, setWsStatus } from "./state";
import { z } from "zod";

requireEnv();

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
initBroadcaster(server);

const client = new BinanceClient();
const stopManager = new StopManager(client, () => streamer.symbolMeta);
const streamer = new Streamer(client, (price) => stopManager.handlePrice(price));

onLog((entry) => {
  broadcastState();
});

const stopSchema = z.object({
  price: z.number().positive(),
  direction: z.enum(["below", "above"]),
  action: z.literal("close-both").default("close-both"),
});

// API auth
app.use("/api", (req, res, next) => {
  const auth = req.headers.authorization || "";
  const token = auth.replace("Bearer ", "");
  if (token !== config.apiToken) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  next();
});

app.get("/api/state", (_req, res) => {
  res.json(snapshot());
});

app.post("/api/stop", (req, res) => {
  const parsed = stopSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }
  setStopConfig(parsed.data);
  setTriggerState({ triggered: false });
  addLog({ level: "info", message: `Stop updated`, meta: parsed.data });
  broadcastState();
  res.json({ ok: true, stop: parsed.data });
});

app.delete("/api/stop", (_req, res) => {
  setStopConfig(undefined);
  setTriggerState({ triggered: false });
  addLog({ level: "info", message: "Stop cancelled" });
  broadcastState();
  res.json({ ok: true });
});

// Static web (if built)
const webPath = path.join(__dirname, "..", "web", "dist");
const indexPath = path.join(webPath, "index.html");
app.use(express.static(webPath));
// Fallback for SPA: any non-API route returns index.html
app.use((req, res, next) => {
  if (req.path.startsWith("/api") || req.path.startsWith("/ws")) return next();
  res.sendFile(indexPath, (err) => {
    if (err) next();
  });
});

async function start() {
  server.listen(config.port, () => {
    addLog({ level: "info", message: `Server listening on port ${config.port}` });
  });
}

async function startStreamerWithRetry(attempt = 1) {
  try {
    await streamer.init();
    addLog({ level: "info", message: `Streamer init succeeded (attempt ${attempt})` });
  } catch (err: any) {
    const delay = Math.min(30000, 1000 * 2 ** (attempt - 1));
    addLog({ level: "error", message: `Streamer init failed, retrying in ${delay}ms`, meta: { attempt, error: err?.message } });
    setWsStatus({ price: "disconnected", mark: "disconnected", userData: "disconnected" });
    broadcastState();
    setTimeout(() => void startStreamerWithRetry(attempt + 1), delay);
  }
}

start();
void startStreamerWithRetry();
