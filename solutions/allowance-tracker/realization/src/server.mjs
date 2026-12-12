import { createServer } from "node:http";
import { createAllowanceStore } from "./ledger.mjs";

const store = createAllowanceStore({
  streaks: { milestone_length: 3, grace_days: 1, bonus_amount: 2 }
});

const port = Number(process.env.PORT ?? 4173);
const server = createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ status: "ok", service: "allowance-tracker", storeReady: Boolean(store) }));
    return;
  }
  res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
  res.end("Allowance Tracker reference realization is running. Visit /health.\n");
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Allowance Tracker listening at http://127.0.0.1:${port}`);
});
