import { useEffect, useMemo, useRef, useState } from "react";
import "./App.css";

type Direction = "below" | "above";

interface StopConfig {
  price: number;
  direction: Direction;
  action: string;
}

interface Position {
  symbol: string;
  positionAmt: number;
  entryPrice: number;
  unRealizedProfit: number;
  leverage: number;
  marginType: string;
}

interface PriceState {
  ethbtc?: number;
  ethusdt?: number;
  btcusdt?: number;
  updatedAt?: number;
}

interface TriggerState {
  triggered: boolean;
  triggeredAt?: number;
}

interface WsStatus {
  price: string;
  mark: string;
  userData: string;
}

interface StateSnapshot {
  prices: PriceState;
  positions: Record<string, Position>;
  stopConfig?: StopConfig;
  triggerState: TriggerState;
  logs: { ts: number; level: string; message: string }[];
  wsStatus: WsStatus;
}

const defaultState: StateSnapshot = {
  prices: {},
  positions: {},
  triggerState: { triggered: false },
  logs: [],
  wsStatus: { price: "connecting", mark: "connecting", userData: "connecting" },
};

const formatTs = (ts?: number) => (ts ? new Date(ts).toLocaleString() : "-");

function App() {
  const [token, setToken] = useState(localStorage.getItem("apiToken") || "");
  const [inputToken, setInputToken] = useState(token);
  const [state, setState] = useState<StateSnapshot>(defaultState);
  const [priceInput, setPriceInput] = useState<string>("");
  const [direction, setDirection] = useState<Direction>("below");
  const [loading, setLoading] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);

  const wsUrl = useMemo(() => {
    if (!token) return "";
    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    return `${protocol}://${window.location.host}/ws?token=${encodeURIComponent(token)}`;
  }, [token]);

  useEffect(() => {
    if (!token) return;
    localStorage.setItem("apiToken", token);
    fetchState();
    connectWs();
    return () => wsRef.current?.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const connectWs = () => {
    if (!token || !wsUrl) return;
    wsRef.current?.close();
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "state") {
          setState(msg.data);
        }
        if (msg.type === "log") {
          setState((prev) => ({ ...prev, logs: [...prev.logs.slice(-199), msg.data] }));
        }
      } catch (err) {
        console.error("WS parse error", err);
      }
    };
    ws.onerror = (ev) => console.error("WS error", ev);
    ws.onclose = () => {
      setTimeout(() => connectWs(), 3000);
    };
  };

  const fetchState = async () => {
    if (!token) return;
    try {
      const res = await fetch("/api/state", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      setState(data);
      if (data.stopConfig) setPriceInput(String(data.stopConfig.price));
      if (data.stopConfig?.direction) setDirection(data.stopConfig.direction);
    } catch (err) {
      console.error(err);
      alert("获取状态失败，检查 token 或服务");
    }
  };

  const updateStop = async () => {
    if (!token) return alert("请先输入 token");
    const priceNum = Number(priceInput);
    if (!priceNum || priceNum <= 0) return alert("请输入有效的止损价");
    setLoading(true);
    try {
      const res = await fetch("/api/stop", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ price: priceNum, direction, action: "close-both" }),
      });
      if (!res.ok) throw new Error(await res.text());
      await fetchState();
    } catch (err: any) {
      alert(`更新失败：${err?.message || err}`);
    } finally {
      setLoading(false);
    }
  };

  const cancelStop = async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch("/api/stop", {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (!res.ok) throw new Error(await res.text());
      await fetchState();
    } catch (err: any) {
      alert(`取消失败：${err?.message || err}`);
    } finally {
      setLoading(false);
    }
  };

  const applyToken = () => {
    if (!inputToken) return alert("请输入 token");
    setToken(inputToken.trim());
  };

  const positions = Object.values(state.positions || {});

  return (
    <div className="page">
      <header className="top">
        <div>
          <div className="label">Token</div>
          <div className="token-bar">
            <input value={inputToken} onChange={(e) => setInputToken(e.target.value)} placeholder="Bearer token" />
            <button onClick={applyToken}>使用</button>
          </div>
        </div>
        <div className="price-block">
          <div className="price">{state.prices.ethbtc?.toFixed(8) ?? "--"}</div>
          <div className="sub">
            ETHUSDT {state.prices.ethusdt?.toFixed(2) ?? "--"} · BTCUSDT {state.prices.btcusdt?.toFixed(2) ?? "--"}
          </div>
        </div>
        <div className="status">
          <div>WS: price {state.wsStatus.price} | mark {state.wsStatus.mark} | user {state.wsStatus.userData}</div>
          <div>更新: {formatTs(state.prices.updatedAt)}</div>
        </div>
      </header>

      <section className="grid">
        <div className="card">
          <div className="card-title">仓位</div>
          {positions.length === 0 && <div className="muted">暂无仓位</div>}
          {positions.map((p) => (
            <div key={p.symbol} className="row">
              <div className="strong">{p.symbol}</div>
              <div>{p.positionAmt}</div>
              <div>开仓 {p.entryPrice}</div>
              <div>未结盈亏 {p.unRealizedProfit}</div>
              <div>{p.marginType} {p.leverage}x</div>
            </div>
          ))}
        </div>

        <div className="card">
          <div className="card-title">止损设置</div>
          <div className="form">
            <label>止损价 (ETH/BTC)</label>
            <input type="number" step="0.00000001" value={priceInput} onChange={(e) => setPriceInput(e.target.value)} />
            <label>方向</label>
            <div className="radio">
              <label>
                <input type="radio" checked={direction === "below"} onChange={() => setDirection("below")} /> 下破触发
              </label>
              <label>
                <input type="radio" checked={direction === "above"} onChange={() => setDirection("above")} /> 上破触发
              </label>
            </div>
            <div className="actions">
              <button onClick={updateStop} disabled={loading}>启用/更新</button>
              <button onClick={cancelStop} className="secondary" disabled={loading}>取消</button>
            </div>
            <div className="muted">
              当前：{state.stopConfig ? `${state.stopConfig.direction} ${state.stopConfig.price}` : "未设置"}
              {state.triggerState.triggered && ` | 已触发 @ ${formatTs(state.triggerState.triggeredAt)}`}
            </div>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-title">日志</div>
        <div className="log-list">
          {state.logs
            .slice()
            .reverse()
            .map((l) => (
              <div key={l.ts + l.message} className={`log ${l.level}`}>
                <span className="time">{formatTs(l.ts)}</span>
                <span className="level">{l.level}</span>
                <span>{l.message}</span>
              </div>
            ))}
        </div>
      </section>
    </div>
  );
}

export default App;
