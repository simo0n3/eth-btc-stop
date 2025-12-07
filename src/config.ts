import dotenv from "dotenv";

dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || "3000", 10),
  binanceApiKey: process.env.BINANCE_KEY || "",
  binanceApiSecret: process.env.BINANCE_SECRET || "",
  apiToken: process.env.API_TOKEN || "",
  barkUrl: process.env.BARK_URL || "",
  logRetention: 200,
  recvWindow: 5000,
};

export function requireEnv() {
  if (!config.binanceApiKey || !config.binanceApiSecret) {
    throw new Error("BINANCE_KEY and BINANCE_SECRET are required");
  }
  if (!config.apiToken) {
    throw new Error("API_TOKEN is required for protecting the panel/API");
  }
  if (!config.barkUrl) {
    console.warn("BARK_URL not set; notifications will be skipped.");
  }
}
