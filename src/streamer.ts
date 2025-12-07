import WebSocket from "ws";
import { BinanceClient, wsEndpoints, validateSymbols } from "./binance";
import { addLog } from "./logger";
import { broadcastState } from "./broadcaster";
import { setPrice, setPosition, setWsStatus } from "./state";
import { Position } from "./types";

const SYMBOLS = ["ETHUSDT", "BTCUSDT"];

export interface SymbolMeta {
  [symbol: string]: {
    stepSize: number;
    minQty: number;
  };
}

export class Streamer {
  private client: BinanceClient;
  private priceWs?: WebSocket;
  private markWs?: WebSocket;
  private userWs?: WebSocket;
  private listenKey?: string;
  private keepAliveTimer?: NodeJS.Timeout;
  private reconnectAttempts = { price: 0, mark: 0, user: 0 };
  public symbolMeta: SymbolMeta = {};

  private onEthBtcPrice?: (price: number) => void;

  constructor(client: BinanceClient, onEthBtcPrice?: (price: number) => void) {
    this.client = client;
    this.onEthBtcPrice = onEthBtcPrice;
  }

  async init() {
    const spotInfo = await this.client.getExchangeInfoSpot("ETHBTC");
    const futuresMap = await this.client.getExchangeInfoFutures(SYMBOLS);
    validateSymbols({ spotEthBtc: spotInfo, futuresMap });
    for (const sym of SYMBOLS) {
      const filters = futuresMap[sym]?.filters || [];
      const lotFilter = filters.find((f: any) => f.filterType === "LOT_SIZE");
      this.symbolMeta[sym] = {
        stepSize: lotFilter ? parseFloat(lotFilter.stepSize) : 0.001,
        minQty: lotFilter ? parseFloat(lotFilter.minQty) : 0.001,
      };
    }
    await this.bootstrapInitialState();
    this.startPriceWs();
    this.startMarkWs();
    await this.startUserDataWs();
  }

  private async bootstrapInitialState() {
    try {
      const [ethbtc, ethusdt, btcusdt, pos] = await Promise.all([
        this.client.getSpotPrice("ETHBTC"),
        this.client.getMarkPrice("ETHUSDT"),
        this.client.getMarkPrice("BTCUSDT"),
        this.client.getPositions(SYMBOLS),
      ]);
      setPrice("ethbtc", ethbtc);
      setPrice("ethusdt", ethusdt);
      setPrice("btcusdt", btcusdt);
      Object.values(pos).forEach((p) => setPosition(p.symbol, p));
      addLog({ level: "info", message: "Initial state loaded" });
      broadcastState();
    } catch (err: any) {
      addLog({ level: "error", message: "Initial state load failed", meta: { error: err?.message } });
    }
  }

  private startPriceWs() {
    setWsStatus({ price: "connecting" });
    this.priceWs = new WebSocket(wsEndpoints.priceStream);
    this.priceWs.on("open", () => {
      this.reconnectAttempts.price = 0;
      setWsStatus({ price: "connected" });
      addLog({ level: "info", message: "ETHBTC price stream connected" });
      broadcastState();
    });
    this.priceWs.on("message", (data) => {
      try {
        const msg = JSON.parse(data.toString());
        const price = parseFloat(msg.c || msg.lastPrice);
        if (!isNaN(price)) {
          setPrice("ethbtc", price);
          if (this.onEthBtcPrice) this.onEthBtcPrice(price);
          broadcastState();
        }
      } catch (err: any) {
        addLog({ level: "error", message: "Price stream parse error", meta: { error: err?.message } });
      }
    });
    this.priceWs.on("close", () => {
      setWsStatus({ price: "disconnected" });
      this.scheduleReconnect("price");
    });
    this.priceWs.on("error", (err) => {
      addLog({ level: "error", message: "Price stream error", meta: { error: (err as any).message } });
    });
  }

  private startMarkWs() {
    setWsStatus({ mark: "connecting" });
    this.markWs = new WebSocket(wsEndpoints.markStream);
    this.markWs.on("open", () => {
      this.reconnectAttempts.mark = 0;
      setWsStatus({ mark: "connected" });
      addLog({ level: "info", message: "Mark price stream connected" });
      broadcastState();
    });
    this.markWs.on("message", (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.data && msg.data.s && msg.data.p) {
          const symbol = msg.data.s as string;
          const price = parseFloat(msg.data.p);
          if (symbol.toUpperCase() === "ETHUSDT") setPrice("ethusdt", price);
          if (symbol.toUpperCase() === "BTCUSDT") setPrice("btcusdt", price);
          broadcastState();
        }
      } catch (err: any) {
        addLog({ level: "error", message: "Mark stream parse error", meta: { error: err?.message } });
      }
    });
    this.markWs.on("close", () => {
      setWsStatus({ mark: "disconnected" });
      this.scheduleReconnect("mark");
    });
    this.markWs.on("error", (err) => {
      addLog({ level: "error", message: "Mark stream error", meta: { error: (err as any).message } });
    });
  }

  private async startUserDataWs() {
    setWsStatus({ userData: "connecting" });
    try {
      this.listenKey = await this.client.createListenKey();
      this.scheduleKeepAlive();
    } catch (err: any) {
      addLog({ level: "error", message: "Failed to create listenKey", meta: { error: err?.message } });
      setWsStatus({ userData: "disconnected" });
      this.scheduleReconnect("user");
      return;
    }
    const url = wsEndpoints.userData(this.listenKey);
    this.userWs = new WebSocket(url);
    this.userWs.on("open", () => {
      this.reconnectAttempts.user = 0;
      setWsStatus({ userData: "connected" });
      addLog({ level: "info", message: "User data stream connected" });
      broadcastState();
    });
    this.userWs.on("message", (data) => {
      this.handleUserData(data.toString());
    });
    this.userWs.on("close", () => {
      setWsStatus({ userData: "disconnected" });
      this.scheduleReconnect("user");
    });
    this.userWs.on("error", (err) => {
      addLog({ level: "error", message: "User data stream error", meta: { error: (err as any).message } });
    });
  }

  private handleUserData(raw: string) {
    try {
      const msg = JSON.parse(raw);
      if (msg.e === "ACCOUNT_UPDATE" && msg.a && Array.isArray(msg.a.P)) {
        for (const p of msg.a.P) {
          if (!SYMBOLS.includes(p.s)) continue;
          const position: Position = {
            symbol: p.s,
            positionAmt: parseFloat(p.pa),
            entryPrice: parseFloat(p.ep),
            unRealizedProfit: parseFloat(p.up),
            leverage: parseFloat(p.l),
            marginType: p.mt,
            positionSide: p.ps,
          };
          setPosition(position.symbol, position);
        }
        broadcastState();
      }
      if (msg.e === "ORDER_TRADE_UPDATE") {
        addLog({ level: "info", message: `Order update ${msg.o?.s} ${msg.o?.X}`, meta: { data: msg.o } });
      }
    } catch (err: any) {
      addLog({ level: "error", message: "User data parse error", meta: { error: err?.message, raw } });
    }
  }

  private scheduleReconnect(kind: "price" | "mark" | "user") {
    this.reconnectAttempts[kind] += 1;
    const delay = Math.min(30000, 1000 * 2 ** this.reconnectAttempts[kind]);
    addLog({ level: "info", message: `${kind} stream reconnecting in ${delay}ms` });
    setTimeout(() => {
      if (kind === "price") this.startPriceWs();
      if (kind === "mark") this.startMarkWs();
      if (kind === "user") this.startUserDataWs();
    }, delay);
  }

  private scheduleKeepAlive() {
    if (this.keepAliveTimer) clearInterval(this.keepAliveTimer);
    this.keepAliveTimer = setInterval(async () => {
      if (!this.listenKey) return;
      try {
        await this.client.keepAliveListenKey(this.listenKey);
      } catch (err: any) {
        addLog({ level: "error", message: "ListenKey keepalive failed", meta: { error: err?.message } });
      }
    }, 30 * 60 * 1000); // every 30 minutes
  }
}
