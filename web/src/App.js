"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const jsx_runtime_1 = require("react/jsx-runtime");
const react_1 = require("react");
require("./App.css");
const defaultState = {
    prices: {},
    positions: {},
    triggerState: { triggered: false },
    logs: [],
    wsStatus: { price: "connecting", mark: "connecting", userData: "connecting" },
};
const formatTs = (ts) => (ts ? new Date(ts).toLocaleString() : "-");
function App() {
    const [token, setToken] = (0, react_1.useState)(localStorage.getItem("apiToken") || "");
    const [inputToken, setInputToken] = (0, react_1.useState)(token);
    const [state, setState] = (0, react_1.useState)(defaultState);
    const [priceInput, setPriceInput] = (0, react_1.useState)("");
    const [direction, setDirection] = (0, react_1.useState)("below");
    const [loading, setLoading] = (0, react_1.useState)(false);
    const wsRef = (0, react_1.useRef)(null);
    const wsUrl = (0, react_1.useMemo)(() => {
        if (!token)
            return "";
        const protocol = window.location.protocol === "https:" ? "wss" : "ws";
        return `${protocol}://${window.location.host}/ws?token=${encodeURIComponent(token)}`;
    }, [token]);
    (0, react_1.useEffect)(() => {
        if (!token)
            return;
        localStorage.setItem("apiToken", token);
        fetchState();
        connectWs();
        return () => wsRef.current?.close();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [token]);
    const connectWs = () => {
        if (!token || !wsUrl)
            return;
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
            }
            catch (err) {
                console.error("WS parse error", err);
            }
        };
        ws.onerror = (ev) => console.error("WS error", ev);
        ws.onclose = () => {
            setTimeout(() => connectWs(), 3000);
        };
    };
    const fetchState = async () => {
        if (!token)
            return;
        try {
            const res = await fetch("/api/state", {
                headers: { Authorization: `Bearer ${token}` },
            });
            if (!res.ok)
                throw new Error(await res.text());
            const data = await res.json();
            setState(data);
            if (data.stopConfig)
                setPriceInput(String(data.stopConfig.price));
            if (data.stopConfig?.direction)
                setDirection(data.stopConfig.direction);
        }
        catch (err) {
            console.error(err);
            alert("获取状态失败，检查 token 或服务");
        }
    };
    const updateStop = async () => {
        if (!token)
            return alert("请先输入 token");
        const priceNum = Number(priceInput);
        if (!priceNum || priceNum <= 0)
            return alert("请输入有效的止损价");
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
            if (!res.ok)
                throw new Error(await res.text());
            await fetchState();
        }
        catch (err) {
            alert(`更新失败：${err?.message || err}`);
        }
        finally {
            setLoading(false);
        }
    };
    const cancelStop = async () => {
        if (!token)
            return;
        setLoading(true);
        try {
            const res = await fetch("/api/stop", {
                method: "DELETE",
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            if (!res.ok)
                throw new Error(await res.text());
            await fetchState();
        }
        catch (err) {
            alert(`取消失败：${err?.message || err}`);
        }
        finally {
            setLoading(false);
        }
    };
    const applyToken = () => {
        if (!inputToken)
            return alert("请输入 token");
        setToken(inputToken.trim());
    };
    const positions = Object.values(state.positions || {});
    return ((0, jsx_runtime_1.jsxs)("div", { className: "page", children: [(0, jsx_runtime_1.jsxs)("header", { className: "top", children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("div", { className: "label", children: "Token" }), (0, jsx_runtime_1.jsxs)("div", { className: "token-bar", children: [(0, jsx_runtime_1.jsx)("input", { value: inputToken, onChange: (e) => setInputToken(e.target.value), placeholder: "Bearer token" }), (0, jsx_runtime_1.jsx)("button", { onClick: applyToken, children: "\u4F7F\u7528" })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "price-block", children: [(0, jsx_runtime_1.jsx)("div", { className: "price", children: state.prices.ethbtc?.toFixed(8) ?? "--" }), (0, jsx_runtime_1.jsxs)("div", { className: "sub", children: ["ETHUSDT ", state.prices.ethusdt?.toFixed(2) ?? "--", " \u00B7 BTCUSDT ", state.prices.btcusdt?.toFixed(2) ?? "--"] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "status", children: [(0, jsx_runtime_1.jsxs)("div", { children: ["WS: price ", state.wsStatus.price, " | mark ", state.wsStatus.mark, " | user ", state.wsStatus.userData] }), (0, jsx_runtime_1.jsxs)("div", { children: ["\u66F4\u65B0: ", formatTs(state.prices.updatedAt)] })] })] }), (0, jsx_runtime_1.jsxs)("section", { className: "grid", children: [(0, jsx_runtime_1.jsxs)("div", { className: "card", children: [(0, jsx_runtime_1.jsx)("div", { className: "card-title", children: "\u4ED3\u4F4D" }), positions.length === 0 && (0, jsx_runtime_1.jsx)("div", { className: "muted", children: "\u6682\u65E0\u4ED3\u4F4D" }), positions.map((p) => ((0, jsx_runtime_1.jsxs)("div", { className: "row", children: [(0, jsx_runtime_1.jsx)("div", { className: "strong", children: p.symbol }), (0, jsx_runtime_1.jsx)("div", { children: p.positionAmt }), (0, jsx_runtime_1.jsxs)("div", { children: ["\u5F00\u4ED3 ", p.entryPrice] }), (0, jsx_runtime_1.jsxs)("div", { children: ["\u672A\u7ED3\u76C8\u4E8F ", p.unRealizedProfit] }), (0, jsx_runtime_1.jsxs)("div", { children: [p.marginType, " ", p.leverage, "x"] })] }, p.symbol)))] }), (0, jsx_runtime_1.jsxs)("div", { className: "card", children: [(0, jsx_runtime_1.jsx)("div", { className: "card-title", children: "\u6B62\u635F\u8BBE\u7F6E" }), (0, jsx_runtime_1.jsxs)("div", { className: "form", children: [(0, jsx_runtime_1.jsx)("label", { children: "\u6B62\u635F\u4EF7 (ETH/BTC)" }), (0, jsx_runtime_1.jsx)("input", { type: "number", step: "0.00000001", value: priceInput, onChange: (e) => setPriceInput(e.target.value) }), (0, jsx_runtime_1.jsx)("label", { children: "\u65B9\u5411" }), (0, jsx_runtime_1.jsxs)("div", { className: "radio", children: [(0, jsx_runtime_1.jsxs)("label", { children: [(0, jsx_runtime_1.jsx)("input", { type: "radio", checked: direction === "below", onChange: () => setDirection("below") }), " \u4E0B\u7834\u89E6\u53D1"] }), (0, jsx_runtime_1.jsxs)("label", { children: [(0, jsx_runtime_1.jsx)("input", { type: "radio", checked: direction === "above", onChange: () => setDirection("above") }), " \u4E0A\u7834\u89E6\u53D1"] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "actions", children: [(0, jsx_runtime_1.jsx)("button", { onClick: updateStop, disabled: loading, children: "\u542F\u7528/\u66F4\u65B0" }), (0, jsx_runtime_1.jsx)("button", { onClick: cancelStop, className: "secondary", disabled: loading, children: "\u53D6\u6D88" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "muted", children: ["\u5F53\u524D\uFF1A", state.stopConfig ? `${state.stopConfig.direction} ${state.stopConfig.price}` : "未设置", state.triggerState.triggered && ` | 已触发 @ ${formatTs(state.triggerState.triggeredAt)}`] })] })] })] }), (0, jsx_runtime_1.jsxs)("section", { className: "card", children: [(0, jsx_runtime_1.jsx)("div", { className: "card-title", children: "\u65E5\u5FD7" }), (0, jsx_runtime_1.jsx)("div", { className: "log-list", children: state.logs
                            .slice()
                            .reverse()
                            .map((l) => ((0, jsx_runtime_1.jsxs)("div", { className: `log ${l.level}`, children: [(0, jsx_runtime_1.jsx)("span", { className: "time", children: formatTs(l.ts) }), (0, jsx_runtime_1.jsx)("span", { className: "level", children: l.level }), (0, jsx_runtime_1.jsx)("span", { children: l.message })] }, l.ts + l.message))) })] })] }));
}
exports.default = App;
//# sourceMappingURL=App.js.map