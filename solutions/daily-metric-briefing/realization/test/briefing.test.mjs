import assert from "node:assert/strict";
import test from "node:test";
import { createDailyBriefingService, previousLocalDate, redactSecrets } from "../src/briefing.mjs";

function makeMocks({ initialProperty = null, records = [], link = null, failPost = null } = {}) {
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

test("previousLocalDate handles DST spring-forward and fall-back accurately", () => {
  assert.equal(previousLocalDate("2026-03-09T13:00:00Z", "America/Chicago"), "2026-03-08");
  assert.equal(previousLocalDate("2026-11-02T14:00:00Z", "America/Chicago"), "2026-11-01");
});

test("setup is idempotent and refuses conflicting property types", async () => {
  const mocks = makeMocks();
  const service = createDailyBriefingService({ config: baseConfig, ...mocks });
  const first = await service.setup();
  const second = await service.setup();
  assert.equal(first.propertyCreated, true);
  assert.equal(second.propertyCreated, false);
  assert.equal(mocks.properties.size, 1);

  const conflictMocks = makeMocks({
    initialProperty: { object: "deal", name: "qualified_pipeline_value", type: "string" }
  });
  const conflictService = createDailyBriefingService({ config: baseConfig, ...conflictMocks });
  await assert.rejects(conflictService.setup(), { code: "PROPERTY_CONFLICT" });
});

test("deliver is idempotent, distinguishes missing data from zero, filters unsafe links, and redacts secrets", async () => {
  const mocks = makeMocks({
    records: [
      { timestamp: "2026-03-08T18:00:00Z", qualified_pipeline_value: 0 },
      { timestamp: "2026-03-08T20:00:00Z", qualified_pipeline_value: 0 }
    ],
    link: { url: "http://insecure.example.com/dash", authorized: true }
  });
  const service = createDailyBriefingService({ config: baseConfig, ...mocks });
  const r1 = await service.deliver(new Date("2026-03-09T13:00:00Z"));
  const r2 = await service.deliver(new Date("2026-03-09T13:05:00Z"));
  assert.equal(r1.status, "delivered");
  assert.equal(r1.receipt.value, 0);
  assert.equal(r1.receipt.dashboardUrl, null);
  assert.equal(r2.status, "already-delivered");
  assert.equal(mocks.messages.length, 1);

  assert.equal(redactSecrets("Failed: Bearer abc.123 and xoxb-999-secret"), "Failed: [REDACTED] and [REDACTED]");
});
