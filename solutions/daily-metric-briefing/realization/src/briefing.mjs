const SECRET_PATTERNS = [
  /Bearer\s+[A-Za-z0-9._~+/=-]+/giu,
  /\b(?:xox[baprs]|pat|ghp|sk)_[A-Za-z0-9_-]+/gu,
  /\b(?:xox[baprs]|pat)-[A-Za-z0-9-]+/gu,
  /([?&](?:token|key|secret|auth|password)=)[^&\s]+/giu
];

export function redactSecrets(input) {
  let output = String(input ?? "");
  for (const pattern of SECRET_PATTERNS) {
    output = output.replace(pattern, (match, prefix) => (
      typeof prefix === "string" && prefix.startsWith("?") || typeof prefix === "string" && prefix.startsWith("&")
        ? `${prefix}[REDACTED]`
        : "[REDACTED]"
    ));
  }
  return output;
}

export function localDateString(dateInput, timeZone) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const lookup = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${lookup.year}-${lookup.month}-${lookup.day}`;
}

export function previousLocalDate(nowInput, timeZone) {
  const today = localDateString(nowInput, timeZone);
  const [year, month, day] = today.split("-").map(Number);
  const previous = new Date(Date.UTC(year, month - 1, day - 1, 12, 0, 0));
  return previous.toISOString().slice(0, 10);
}

function isSafeDashboardLink(link) {
  if (!link || link.authorized !== true || typeof link.url !== "string") return false;
  try {
    const parsed = new URL(link.url);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function aggregateValues(values, aggregation) {
  if (aggregation === "count") return values.length;
  const total = values.reduce((sum, value) => sum + value, 0);
  if (aggregation === "sum") return Number(total.toFixed(4));
  return Number((total / values.length).toFixed(4));
}

export function createDailyBriefingService({ config, crm, messaging, dashboard = null, receipts = new Map() }) {
  const metric = config.metric;
  const schedule = config.schedule;
  const channel = config["delivery-channel"];
  const emptyDayBehavior = config["empty-day-behavior"] ?? "send-no-data";

  return {
    async setup() {
      const existing = await crm.getProperty(metric.object, metric.property_name);
      let propertyCreated = false;
      if (existing) {
        if (existing.type !== "number" || (existing.owner && existing.owner !== "seedspec-daily-briefing")) {
          const error = new Error(
            `Conflict: existing property ${metric.object}.${metric.property_name} has incompatible type "${existing.type}"`
          );
          error.code = "PROPERTY_CONFLICT";
          throw error;
        }
      } else {
        await crm.createProperty({
          object: metric.object,
          name: metric.property_name,
          label: metric.label,
          type: "number",
          owner: "seedspec-daily-briefing"
        });
        propertyCreated = true;
      }

      let dashboardCreated = false;
      if (dashboard) {
        const existingDashboard = await dashboard.getDashboard(metric.property_name);
        if (!existingDashboard) {
          await dashboard.createDashboard({
            key: metric.property_name,
            title: `${metric.label} Daily Briefing`,
            metric
          });
          dashboardCreated = true;
        }
      }

      return {
        status: "ready",
        propertyCreated,
        dashboardCreated
      };
    },

    async deliver(now = new Date()) {
      const reportingDate = previousLocalDate(now, schedule.timezone);
      const receiptKey = `${metric.property_name}:${reportingDate}:${channel}`;
      if (receipts.has(receiptKey)) {
        return {
          status: "already-delivered",
          receipt: receipts.get(receiptKey)
        };
      }

      try {
        const records = await crm.listRecords(metric.object);
        const qualifyingValues = records
          .filter((record) => (
            record.timestamp
            && localDateString(record.timestamp, schedule.timezone) === reportingDate
            && typeof record[metric.property_name] === "number"
            && Number.isFinite(record[metric.property_name])
          ))
          .map((record) => record[metric.property_name]);

        if (qualifyingValues.length === 0) {
          if (emptyDayBehavior === "skip-with-record") {
            const receipt = {
              key: receiptKey,
              reportingDate,
              timezone: schedule.timezone,
              channel,
              state: "skipped-no-data",
              sampleCount: 0,
              posted: false
            };
            receipts.set(receiptKey, receipt);
            return { status: "skipped", receipt };
          }

          const message = `${metric.label} (${reportingDate}, ${schedule.timezone}): No qualifying records found for this reporting day.`;
          await messaging.postMessage({ channel, text: message });
          const receipt = {
            key: receiptKey,
            reportingDate,
            timezone: schedule.timezone,
            channel,
            state: "no-data",
            sampleCount: 0,
            posted: true,
            text: message
          };
          receipts.set(receiptKey, receipt);
          return { status: "delivered", receipt };
        }

        const value = aggregateValues(qualifyingValues, metric.aggregation);
        const link = dashboard ? await dashboard.getLink(metric.property_name, channel) : null;
        const safeUrl = isSafeDashboardLink(link) ? link.url : null;
        const lines = [
          `${metric.label} (${reportingDate}, ${schedule.timezone}): ${value} (${metric.aggregation} across ${qualifyingValues.length} record${qualifyingValues.length === 1 ? "" : "s"})`
        ];
        if (safeUrl) lines.push(`Dashboard: ${safeUrl}`);
        const text = lines.join("\n");

        await messaging.postMessage({ channel, text });
        const receipt = {
          key: receiptKey,
          reportingDate,
          timezone: schedule.timezone,
          channel,
          state: "observed",
          sampleCount: qualifyingValues.length,
          value,
          dashboardUrl: safeUrl,
          posted: true,
          text
        };
        receipts.set(receiptKey, receipt);
        return { status: "delivered", receipt };
      } catch (error) {
        return {
          status: "failed",
          retryable: true,
          reportingDate,
          error: redactSecrets(error instanceof Error ? error.message : String(error))
        };
      }
    }
  };
}
