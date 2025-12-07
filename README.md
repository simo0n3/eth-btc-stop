# ETH/BTC Stop Panel (Binance Futures, Real Trading)

无测试网/无 dry-run，直连 Binance USDⓈ-M 实盘。监控 ETHBTC 价格，持仓符号仅 `ETHUSDT` 和 `BTCUSDT`。触发后默认市价 `reduceOnly` 平掉两腿，并通过 Bark 推送。

## 功能
- 行情：直接订阅 `ETHBTC` 价格（不自行换算），同时订阅 `ETHUSDT`/`BTCUSDT` 标记价。
- 仓位：USDT-M `ETHUSDT`、`BTCUSDT` 实时仓位（REST + User Data Stream）。
- 止损：阈值 + 方向（上破/下破），触发一次，市价 `reduceOnly` 平仓；若有残留再尝试二次平仓。
- 通知：Bark 推送触发/错误。
- 面板：Web 实时查看价格、仓位、止损状态、日志；表单可修改/取消止损。

## 环境变量（`.env`）
```
BINANCE_KEY=你的BinanceKey
BINANCE_SECRET=你的BinanceSecret
API_TOKEN=访问面板/API的Bearer口令（自定义强密码）
BARK_URL=https://api.day.app/<你的KEY>/
PORT=3000
```

## 安装与运行
```bash
npm install
cd web && npm install

# 开发（前后端一起，前端端口 5173，代理到 3000）
npm run dev

# 生产构建与运行（静态面板由同进程提供）
npm run build
npm run build:web
npm start    # 监听 PORT，静态服务 web/dist
```

面板地址：`http://<host>:PORT/`（建议配置 HTTPS/Nginx）。首次进入输入你设置的 `API_TOKEN`。

## API（均需 Authorization: Bearer <API_TOKEN>）
- `GET /api/state`：价格、仓位、止损配置、触发状态、日志、WS 状态。
- `POST /api/stop`：启用/更新止损 `{price:number, direction:"below"|"above", action:"close-both"}`。
- `DELETE /api/stop`：取消止损。

WebSocket 推送：`/ws?token=<API_TOKEN>`，推送 `state` 和 `log` 消息。

## 执行逻辑（止损）
1) 行情满足条件即触发：`below`=当前价 ≤ 阈值；`above`=当前价 ≥ 阈值。
2) 读取当前仓位，按绝对值市价 `reduceOnly` 平 `ETHUSDT` 和 `BTCUSDT`。数量按交易所 `stepSize` 格式化；若格式化为 0，则使用最小步长尝试。
3) 触发后再查一次仓位，如仍有剩余（大于步长一半）再尝试第二次平仓。结果记录在日志并通过 Bark 推送。
4) 防重复：同一配置只触发一次，更新/取消止损会重置状态。

## 稳定性
- 行情/标记价/User Data WS 自动重连（指数退避）。
- listenKey 每 30 分钟续期。
- 内存日志保留约 200 条。

## 安全
- `API_TOKEN` 保护 REST/WS；Binance key/secret 仅后端 `.env` 使用，前端不暴露。
- 建议部署 HTTPS，并可加 IP 白名单/反向代理。

## 注意
- 仅支持单向模式净仓位。如果你的账户是双向持仓（同时多空），当前逻辑只按净仓处理；需要双向模式请修改。
- 本项目默认实盘下单，请务必确认配置与账户风险。
