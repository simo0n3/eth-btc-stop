import { WebSocketServer, WebSocket } from "ws";
import { snapshot } from "./state";
import { addLog } from "./logger";
import { config } from "./config";
import url from "url";

let wss: WebSocketServer | undefined;

export function initBroadcaster(server: any) {
  wss = new WebSocketServer({ server, path: "/ws" });
  wss.on("connection", (ws, req) => {
    const parsed = url.parse(req.url || "", true);
    const token = parsed.query?.token;
    if (config.apiToken && token !== config.apiToken) {
      ws.close(1008, "Unauthorized");
      return;
    }
    ws.send(JSON.stringify({ type: "state", data: snapshot() }));
  });
  addLog({ level: "info", message: "WebSocket broadcaster ready at /ws" });
}

export function broadcastState() {
  if (!wss) return;
  const data = JSON.stringify({ type: "state", data: snapshot() });
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  }
}

export function broadcastLog(entry: { level: string; message: string }) {
  if (!wss) return;
  const data = JSON.stringify({ type: "log", data: entry });
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  }
}
