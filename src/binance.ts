import axios, { AxiosInstance } from "axios";
import crypto from "crypto";
import { config } from "./config";
import { addLog } from "./logger";
import { Position, PositionSide } from "./types";

const FUTURES_BASE = "https://fapi.binance.com";
const SPOT_BASE = "https://api.binance.com";
const STREAM_BASE = "wss://fstream.binance.com";
const SPOT_STREAM_BASE = "wss://stream.binance.com:9443";

export class BinanceClient {
  private futures: AxiosInstance;
  private spot: AxiosInstance;

  constructor() {
    this.futures = axios.create({
      baseURL: FUTURES_BASE,
      headers: { "X-MBX-APIKEY": config.binanceApiKey },
      timeout: 8000,
    });
    this.spot = axios.create({
      baseURL: SPOT_BASE,
      headers: { "X-MBX-APIKEY": config.binanceApiKey },
      timeout: 8000,
    });
  }

  private sign(params: Record<string, any>) {
    const query = new URLSearchParams(params).toString();
    const signature = crypto.createHmac("sha256", config.binanceApiSecret).update(query).digest("hex");
    return `${query}&signature=${signature}`;
  }

  private signedRequest<T>(instance: AxiosInstance, method: "GET" | "POST" | "DELETE", path: string, params: Record<string, any> = {}) {
    const payload = {
      timestamp: Date.now(),
      recvWindow: config.recvWindow,
      ...params,
    };
    const qs = this.sign(payload);
    const url = `${path}?${qs}`;
    return instance.request<T>({ method, url });
  }

  async getExchangeInfoSpot(symbol: string) {
    const res = await this.spot.get<{ symbols: any[] }>(`/api/v3/exchangeInfo`, { params: { symbol } });
    return res.data.symbols[0];
  }

  async getExchangeInfoFutures(symbols: string[]) {
    const res = await this.futures.get<{ symbols: any[] }>(`/fapi/v1/exchangeInfo`);
    const map: Record<string, any> = {};
    for (const s of res.data.symbols) {
      if (symbols.includes(s.symbol)) {
        map[s.symbol] = s;
      }
    }
    return map;
  }

  async getSpotPrice(symbol: string) {
    const res = await this.spot.get<{ price: string }>(`/api/v3/ticker/price`, { params: { symbol } });
    return parseFloat(res.data.price);
  }

  async getMarkPrice(symbol: string) {
    const res = await this.futures.get<{ markPrice: string }>(`/fapi/v1/premiumIndex`, { params: { symbol } });
    return parseFloat(res.data.markPrice);
  }

  async getPositions(symbols: string[]): Promise<Record<string, Position>> {
    const res = await this.signedRequest<any[]>(this.futures, "GET", "/fapi/v2/positionRisk");
    const out: Record<string, Position> = {};
    for (const p of res.data) {
      if (!symbols.includes(p.symbol)) continue;
      out[p.symbol] = {
        symbol: p.symbol,
        positionAmt: parseFloat(p.positionAmt),
        entryPrice: parseFloat(p.entryPrice),
        unRealizedProfit: parseFloat(p.unRealizedProfit),
        leverage: parseFloat(p.leverage),
        marginType: p.marginType,
        positionSide: (p.positionSide || p.ps) as PositionSide | undefined,
      };
    }
    return out;
  }

  async createListenKey(): Promise<string> {
    const res = await this.futures.post<{ listenKey: string }>(`/fapi/v1/listenKey`);
    return res.data.listenKey;
  }

  async keepAliveListenKey(listenKey: string) {
    await this.futures.put(`/fapi/v1/listenKey`, null, { params: { listenKey } });
  }

  async closePosition(params: {
    symbol: string;
    positionAmt: number;
    stepSize: number;
    minQty: number;
    positionSide?: PositionSide;
  }) {
    const { symbol, positionAmt, stepSize, minQty, positionSide } = params;
    if (positionAmt === 0) return { skipped: true, reason: "position_zero" };
    const absAmt = Math.abs(positionAmt);
    const quantity = this.buildCloseQuantity(absAmt, stepSize, minQty);
    if (!quantity) {
      return { skipped: true, reason: "qty_below_limits", absAmt, stepSize, minQty };
    }
    const side = positionAmt > 0 ? "SELL" : "BUY";
    const orderParams: Record<string, any> = {
      symbol,
      side,
      type: "MARKET",
      quantity,
      reduceOnly: true,
    };
    if (positionSide) {
      orderParams.positionSide = positionSide;
    }
    const res = await this.signedRequest<any>(this.futures, "POST", "/fapi/v1/order", orderParams);
    return res.data;
  }

  private formatQty(qty: number, stepSize: number) {
    if (!stepSize) return qty;
    const precision = this.stepToPrecision(stepSize);
    const factor = 10 ** precision;
    return Math.floor(qty * factor) / factor;
  }

  private buildCloseQuantity(absPosition: number, stepSize: number, minQty: number) {
    const rounded = this.formatQty(absPosition, stepSize);
    if (rounded <= 0) return 0;
    if (minQty && rounded < minQty) return 0;
    return rounded;
  }

  private stepToPrecision(step: number) {
    const s = step.toString();
    if (s.indexOf(".") === -1) return 0;
    return s.length - s.indexOf(".") - 1;
  }
}

export const wsEndpoints = {
  priceStream: `${SPOT_STREAM_BASE}/ws/ethbtc@miniTicker`,
  markStream: `${STREAM_BASE}/stream?streams=ethusdt@markPrice@1s/btcusdt@markPrice@1s`,
  userData: (listenKey: string) => `${STREAM_BASE}/ws/${listenKey}`,
};

export function validateSymbols(info: { spotEthBtc: any; futuresMap: Record<string, any> }) {
  if (!info.spotEthBtc) {
    throw new Error("ETHBTC symbol not available on spot exchange info");
  }
  for (const sym of ["ETHUSDT", "BTCUSDT"]) {
    if (!info.futuresMap[sym]) {
      throw new Error(`Futures symbol missing: ${sym}`);
    }
  }
  addLog({ level: "info", message: "Symbol validation passed" });
}
