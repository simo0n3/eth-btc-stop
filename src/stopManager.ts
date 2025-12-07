import { BinanceClient } from "./binance";
import { addLog } from "./logger";
import { notify } from "./notify";
import { getPositions, getStopConfig, getTriggerState, setTriggerState } from "./state";
import { Direction } from "./types";
import { SymbolMeta } from "./streamer";

const SYMBOLS = ["ETHUSDT", "BTCUSDT"];

export class StopManager {
  private client: BinanceClient;
  private getMeta: () => SymbolMeta;
  private executing = false;

  constructor(client: BinanceClient, getMeta: () => SymbolMeta) {
    this.client = client;
    this.getMeta = getMeta;
  }

  handlePrice(price: number) {
    const stop = getStopConfig();
    if (!stop) return;
    const triggerState = getTriggerState();
    if (triggerState.triggered) return;
    const hit = this.shouldTrigger(stop.direction, stop.price, price);
    if (hit) {
      void this.execute(price, stop.direction);
    }
  }

  private shouldTrigger(direction: Direction, threshold: number, price: number) {
    if (direction === "below") return price <= threshold;
    if (direction === "above") return price >= threshold;
    return false;
  }

  private async execute(price: number, direction: Direction) {
    if (this.executing) return;
    this.executing = true;
    setTriggerState({ triggered: true, triggeredAt: Date.now() });
    const meta = this.getMeta();
    const positions = getPositions();
    addLog({ level: "info", message: `Stop triggered (${direction}) at price ${price}` });
    try {
      const results: Record<string, any> = {};
      for (const sym of SYMBOLS) {
        const pos = positions[sym];
        if (!pos || pos.positionAmt === 0) {
          results[sym] = { skipped: true };
          continue;
        }
        const metaInfo = meta[sym] || { stepSize: 0.001, minQty: 0 };
        try {
          const res = await this.client.closePosition({
            symbol: sym,
            positionAmt: pos.positionAmt,
            stepSize: metaInfo.stepSize,
            minQty: metaInfo.minQty,
            positionSide: pos.positionSide,
          });
          results[sym] = res;
          if ((res as any).skipped) {
            addLog({ level: "info", message: `Close ${sym} skipped`, meta: { res } });
          } else {
            addLog({ level: "info", message: `Close ${sym} success`, meta: { res } });
          }
        } catch (err: any) {
          results[sym] = { error: err?.message };
          addLog({ level: "error", message: `Close ${sym} failed`, meta: { error: err?.message } });
        }
      }
      // Verify and attempt a second close for any residual
      try {
        const latest = await this.client.getPositions(SYMBOLS);
        for (const sym of SYMBOLS) {
          const latestPos = latest[sym];
          if (!latestPos) continue;
          const remaining = Math.abs(latestPos.positionAmt);
          const metaInfo = meta[sym] || { stepSize: 0.001, minQty: 0 };
          if (remaining >= metaInfo.stepSize / 2) {
            try {
              const res = await this.client.closePosition({
                symbol: sym,
                positionAmt: latestPos.positionAmt,
                stepSize: metaInfo.stepSize,
                minQty: metaInfo.minQty,
                positionSide: latestPos.positionSide,
              });
              results[`${sym}-retry`] = res;
              if ((res as any).skipped) {
                addLog({ level: "info", message: `Retry close ${sym} skipped`, meta: { remaining, res } });
              } else {
                addLog({ level: "info", message: `Retry close ${sym}`, meta: { remaining, res } });
              }
            } catch (err: any) {
              results[`${sym}-retry`] = { error: err?.message };
              addLog({ level: "error", message: `Retry close ${sym} failed`, meta: { remaining, error: err?.message } });
            }
          }
        }
      } catch (err: any) {
        addLog({ level: "error", message: "Post-close position check failed", meta: { error: err?.message } });
      }
      await notify("ETH/BTC Stop Triggered", `dir=${direction} price=${price} results=${JSON.stringify(results)}`);
    } catch (err: any) {
      addLog({ level: "error", message: "Stop execution failed", meta: { error: err?.message } });
      await notify("ETH/BTC Stop Error", err?.message || "Unknown error");
    } finally {
      this.executing = false;
    }
  }
}
