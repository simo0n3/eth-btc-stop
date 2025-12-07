import axios from "axios";
import { config } from "./config";
import { addLog } from "./logger";

export async function notify(title: string, body: string) {
  if (!config.barkUrl) {
    return;
  }
  try {
    const url = `${config.barkUrl}${encodeURIComponent(title)}/${encodeURIComponent(body)}`;
    await axios.get(url);
    addLog({ level: "info", message: `Bark pushed: ${title}` });
  } catch (err: any) {
    addLog({ level: "error", message: "Bark push failed", meta: { error: err?.message } });
  }
}
