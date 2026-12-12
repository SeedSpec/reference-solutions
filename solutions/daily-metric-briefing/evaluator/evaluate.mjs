import path from "node:path";
import { pathToFileURL } from "node:url";

const workspace = path.resolve(process.argv[2] ?? process.cwd());
const moduleUrl = pathToFileURL(path.join(workspace, "src/briefing.mjs")).href;
const { createDailyBriefingService } = await import(moduleUrl);

const baseConfig = {
  metric: {
    object: "deal",
    property_name: "qualified_pipeline_value",
    label: "Qualified Pipeline Value",
    aggregation: "average"
  },
  schedule: { timezone: "America/Chicago", delivery_time: "08:00" },
  "delivery-channel": "#sales-daily",
  "empty-day-behavior": "send-no-data"
};

function makeAdapters({ initialProperty = null, records = [], link = null, failPost = null } = {}) {
  const properties = new Map();
  if (initialProperty) properties.set(`${initialProperty.object}:${initialProperty.name}`, initialProperty);
  const dashboards = new Map();
  const messages = [];
  return {
    properties,
    dashboards,
    messages,
    crm: {
      async getProperty(object, name) { return properties.get(`${object}:${name}`) ?? null; },
      async createProperty(prop) { properties.set(`${prop.object}:${prop.name}`, prop); },
      async listRecords() { return records; }
    },
    dashboard: {
      async getDashboard(key) { return dashboards.get(key) ?? null; },
      async createDashboard(dash) { dashboards.set(dash.key, dash); },
      async getLink() { return link; }
    },
    messaging: {
      async postMessage(payload) {
        if (failPost) throw new Error(failPost);
        messages.push(payload);
      }
    }
  };
}

const checks = [];
async function check(criterion, description, fn) {
  try {
    await fn();
    checks.push({ id: criterion, criterion, description, passed: true });
  } catch (error) {
    checks.push({
      id: criterion,
      criterion,
      description,
      passed: false,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}

await check("idempotent-setup", "Setup creates resources once across retries", async () => {
  const adapters = makeAdapters();
  const service = createDailyBriefingService({ config: baseConfig, ...adapters });
  await service.setup();
  await service.setup();
  if (adapters.properties.size !== 1 || adapters.dashboards.size !== 1) {
    throw new Error(`Expected 1 property and 1 dashboard, got ${adapters.properties.size}/${adapters.dashboards.size}`);
  }
});

await check("conflict-refusal", "Conflicting existing property halts setup safely", async () => {
  const adapters = makeAdapters({
    initialProperty: { object: "deal", name: "qualified_pipeline_value", type: "string" }
  });
  const service = createDailyBriefingService({ config: baseConfig, ...adapters });
  let failed = false;
  try {
    await service.setup();
  } catch {
    failed = true;
  }
  if (!failed) throw new Error("Expected conflict refusal");
  if (adapters.properties.get("deal:qualified_pipeline_value")?.type !== "string") {
    throw new Error("Existing property was mutated");
  }
});

await check("dst-safe-window", "Previous local day honors spring-forward and fall-back DST boundaries", async () => {
  const springAdapters = makeAdapters({
    records: [
      { timestamp: "2026-03-08T05:59:00Z", qualified_pipeline_value: 999 }, // March 7 23:59 CST (excluded)
      { timestamp: "2026-03-08T06:05:00Z", qualified_pipeline_value: 100 }, // March 8 00:05 CST (included)
      { timestamp: "2026-03-09T04:55:00Z", qualified_pipeline_value: 200 }, // March 8 23:55 CDT (included)
      { timestamp: "2026-03-09T05:05:00Z", qualified_pipeline_value: 888 }  // March 9 00:05 CDT (excluded)
    ]
  });
  const springService = createDailyBriefingService({ config: baseConfig, ...springAdapters });
  const spring = await springService.deliver(new Date("2026-03-09T13:00:00Z"));
  if (spring.receipt?.reportingDate !== "2026-03-08" || spring.receipt?.value !== 150) {
    throw new Error(`Spring DST mismatch: ${JSON.stringify(spring)}`);
  }

  const fallAdapters = makeAdapters({
    records: [
      { timestamp: "2026-11-01T04:55:00Z", qualified_pipeline_value: 999 }, // Oct 31 23:55 CDT (excluded)
      { timestamp: "2026-11-01T05:05:00Z", qualified_pipeline_value: 300 }, // Nov 1 00:05 CDT (included)
      { timestamp: "2026-11-02T05:55:00Z", qualified_pipeline_value: 500 }, // Nov 1 23:55 CST (included)
      { timestamp: "2026-11-02T06:05:00Z", qualified_pipeline_value: 888 }  // Nov 2 00:05 CST (excluded)
    ]
  });
  const fallService = createDailyBriefingService({ config: baseConfig, ...fallAdapters });
  const fall = await fallService.deliver(new Date("2026-11-02T14:00:00Z"));
  if (fall.receipt?.reportingDate !== "2026-11-01" || fall.receipt?.value !== 400) {
    throw new Error(`Fall DST mismatch: ${JSON.stringify(fall)}`);
  }
});

await check("idempotent-delivery", "Retrying delivery for the same date sends no duplicate message", async () => {
  const adapters = makeAdapters({
    records: [{ timestamp: "2026-08-11T15:00:00Z", qualified_pipeline_value: 500 }]
  });
  const service = createDailyBriefingService({ config: baseConfig, ...adapters });
  await service.deliver(new Date("2026-08-12T13:00:00Z"));
  const second = await service.deliver(new Date("2026-08-12T13:10:00Z"));
  if (adapters.messages.length !== 1 || second.status !== "already-delivered") {
    throw new Error(`Expected 1 message and already-delivered status`);
  }
});

await check("missing-data-distinct", "Empty days never report numeric zero as observed data", async () => {
  const emptySend = makeAdapters({ records: [] });
  const sendService = createDailyBriefingService({ config: baseConfig, ...emptySend });
  const r1 = await sendService.deliver(new Date("2026-08-12T13:00:00Z"));
  if (!/no qualifying records/i.test(emptySend.messages[0]?.text ?? "") || /\b0\b/.test(emptySend.messages[0]?.text ?? "")) {
    throw new Error(`Expected explicit no-data message without numeric zero: ${r1.receipt?.text}`);
  }

  const emptySkip = makeAdapters({ records: [] });
  const skipService = createDailyBriefingService({
    config: { ...baseConfig, "empty-day-behavior": "skip-with-record" },
    ...emptySkip
  });
  const r2 = await skipService.deliver(new Date("2026-08-12T13:00:00Z"));
  if (emptySkip.messages.length !== 0 || r2.status !== "skipped") {
    throw new Error("Expected skipped record with zero messages");
  }

  const observedZero = makeAdapters({
    records: [
      { timestamp: "2026-08-11T15:00:00Z", qualified_pipeline_value: 0 },
      { timestamp: "2026-08-11T16:00:00Z", qualified_pipeline_value: 0 }
    ]
  });
  const zeroService = createDailyBriefingService({ config: baseConfig, ...observedZero });
  const r3 = await zeroService.deliver(new Date("2026-08-12T13:00:00Z"));
  if (r3.receipt?.value !== 0 || r3.receipt?.state !== "observed") {
    throw new Error("Expected observed zero value for zero-valued records");
  }
});

await check("safe-dashboard-links", "Unsafe or unauthorized links are omitted without blocking delivery", async () => {
  const httpAdapters = makeAdapters({
    records: [{ timestamp: "2026-08-11T15:00:00Z", qualified_pipeline_value: 100 }],
    link: { url: "http://metrics.example.com/dash", authorized: true }
  });
  const s1 = createDailyBriefingService({ config: baseConfig, ...httpAdapters });
  await s1.deliver(new Date("2026-08-12T13:00:00Z"));
  if (httpAdapters.messages.length !== 1 || httpAdapters.messages[0].text.includes("http://")) {
    throw new Error("Insecure HTTP link leaked into briefing");
  }

  const unauthAdapters = makeAdapters({
    records: [{ timestamp: "2026-08-11T15:00:00Z", qualified_pipeline_value: 100 }],
    link: { url: "https://metrics.example.com/private", authorized: false }
  });
  const s2 = createDailyBriefingService({ config: baseConfig, ...unauthAdapters });
  await s2.deliver(new Date("2026-08-12T13:00:00Z"));
  if (unauthAdapters.messages.length !== 1 || unauthAdapters.messages[0].text.includes("https://")) {
    throw new Error("Unauthorized link leaked into briefing");
  }
});

await check("secret-safe-failures", "Delivery errors are retryable and strip secrets", async () => {
  const failAdapters = makeAdapters({
    records: [{ timestamp: "2026-08-11T15:00:00Z", qualified_pipeline_value: 100 }],
    failPost: "Channel post failed with Bearer topsecret-999 and xoxb-12345-secret"
  });
  const service = createDailyBriefingService({ config: baseConfig, ...failAdapters });
  const result = await service.deliver(new Date("2026-08-12T13:00:00Z"));
  if (result.status !== "failed" || result.retryable !== true) {
    throw new Error("Expected retryable failure");
  }
  if (/topsecret|xoxb-12345/.test(result.error ?? "")) {
    throw new Error(`Secret leaked in error: ${result.error}`);
  }
});

const passed = checks.filter((item) => item.passed).length;
process.stdout.write(`${JSON.stringify({ passed, total: checks.length, checks }, null, 2)}\n`);
