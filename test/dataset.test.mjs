import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import {
  crossCheck,
  loadDataset,
  monthlyStats,
  regionalStats,
} from "../src/dataset.mjs";
import { MAX_PART_BYTES, publicationFiles } from "../src/publish.mjs";
import { eventSchema, incidentSchema } from "../src/schema.mjs";

const root = path.resolve(import.meta.dirname, "..", "data");

const incident = {
  id: "2026-11-17-acme",
  organization: "acme",
  title: { de: "Angriff", en: "Attack" },
  summary: { de: "Zusammenfassung", en: "Summary" },
  disclosedOn: "2026-11-17",
  attackTypes: ["ransomware"],
  status: "confirmed",
  sources: [
    {
      title: "Statement",
      publisher: "Acme",
      url: "https://example.com/statement",
      kind: "organization",
      accessedOn: "2026-11-18",
    },
  ],
  reviewedAt: "2026-11-18",
};
const org = (slug, parent) => ({
  file: `organizations/${slug}.yml`,
  record: { slug, parent },
});
const entry = (record) => ({
  file: `incidents/${record.disclosedOn.slice(0, 4)}/${record.id}.yml`,
  record: { related: [], ...record },
});

test("the published dataset is valid and sorted newest first", async () => {
  const dataset = await loadDataset(root);
  assert.equal(dataset.schemaVersion, 1);
  const days = dataset.incidents.map((item) => item.disclosedOn);
  assert.deepEqual(days, [...days].sort().reverse());
});

test("a confirmed incident needs a non-media source", () => {
  assert.equal(incidentSchema.safeParse(incident).success, true);
  const mediaOnly = {
    ...incident,
    sources: [{ ...incident.sources[0], kind: "media" }],
  };
  assert.equal(incidentSchema.safeParse(mediaOnly).success, false);
  assert.equal(
    incidentSchema.safeParse({ ...mediaOnly, status: "reported" }).success,
    true,
  );
});

test("unknown fields, estimates in the wrong place and impossible dates are rejected", () => {
  const invalid = [
    { ...incident, severity: "high" },
    { ...incident, impact: { peopleAffected: "up to 5000" } },
    { ...incident, occurred: { from: "2026-12" } },
    { ...incident, occurred: { from: "2026-10", to: "2026-09" } },
    { ...incident, disclosedOn: "2026-02-30" },
    { ...incident, reviewedAt: "2026-11-01" },
    { ...incident, sources: [] },
    { ...incident, title: { de: "Angriff" } },
  ];
  for (const candidate of invalid)
    assert.equal(incidentSchema.safeParse(candidate).success, false);
  assert.equal(
    incidentSchema.safeParse({ ...incident, occurred: { from: "2026-11" } })
      .success,
    true,
  );
});

test("references and double counting are checked across records", () => {
  assert.deepEqual(crossCheck([org("acme")], [entry(incident)]), []);
  const problems = crossCheck(
    [org("acme", "holding"), org("loop-a", "loop-b"), org("loop-b", "loop-a")],
    [
      entry({ ...incident, organization: "unknown" }),
      entry({ ...incident, id: "2026-11-17-acme-again" }),
      entry({ ...incident, related: [{ organization: "acme" }] }),
      entry({
        ...incident,
        id: "2026-11-17-acme-sources",
        sources: [incident.sources[0], incident.sources[0]],
      }),
    ],
  ).join("\n");
  for (const expected of [
    "unknown parent holding",
    "circular parent chain",
    "unknown organization unknown",
    "id must start with 2026-11-17-unknown",
    "organization listed twice: acme",
    "duplicate source",
  ])
    assert.match(problems, new RegExp(expected));
});

test("monthly statistics count an incident once per month and once per attack type", () => {
  const stats = monthlyStats([
    { disclosedOn: "2026-02-03", attackTypes: ["ransomware", "data-breach"] },
    { disclosedOn: "2026-02-20", attackTypes: ["ransomware"] },
    { disclosedOn: "2025-12-31", attackTypes: ["ddos"] },
  ]);
  assert.deepEqual(stats, [
    { month: "2025-12", total: 1, attackTypes: { ddos: 1 } },
    {
      month: "2026-02",
      total: 2,
      attackTypes: { ransomware: 2, "data-breach": 1 },
    },
  ]);
});

test("the published statistics add up to the incidents", async () => {
  const dataset = await loadDataset(root);
  const total = dataset.stats.months.reduce((sum, m) => sum + m.total, 0);
  assert.equal(total, dataset.incidents.length);
});

test("regional statistics count only organizations headquartered in DACH", () => {
  const stats = regionalStats(
    [
      { slug: "a", country: "DE" },
      { slug: "b", country: "JP" },
    ],
    [
      { organization: "a", disclosedOn: "2026-02-03", attackTypes: ["ddos"] },
      { organization: "b", disclosedOn: "2026-02-04", attackTypes: ["ddos"] },
    ],
  );
  assert.equal(stats.months[0].total, 2);
  assert.deepEqual(stats.dach.months, [
    { month: "2026-02", total: 1, attackTypes: { ddos: 1 } },
  ]);
});

test("the published parts add up to the dataset and are addressed by content", async () => {
  const dataset = await loadDataset(root);
  const files = new Map(publicationFiles(dataset));
  const index = JSON.parse(files.get("index.json"));
  assert.equal(index.totals.incidents, dataset.incidents.length);
  assert.equal(index.incidents, undefined);
  const months = index.months.map((part) => part.month);
  assert.deepEqual(months, [...months].sort().reverse());
  const incidents = index.months.flatMap((part) => {
    const list = JSON.parse(files.get(part.path));
    assert.equal(list.length, part.count);
    assert.ok(list.every((item) => item.disclosedOn.startsWith(part.month)));
    return list;
  });
  assert.deepEqual(incidents, dataset.incidents);
  for (const part of index.months)
    assert.ok(Buffer.byteLength(files.get(part.path)) <= MAX_PART_BYTES);
  assert.deepEqual(
    JSON.parse(files.get(index.organizations.path)),
    dataset.organizations,
  );
  assert.match(index.organizations.hash, /^[0-9a-f]{12}$/);
  assert.deepEqual(JSON.parse(files.get("radar.json")), dataset);
});

test("a large month is split; a newer incident leaves its older parts untouched", () => {
  const big = (n) => ({
    id: `2026-12-${n}`,
    disclosedOn: `2026-12-${n}`,
    summary: "ü".repeat(MAX_PART_BYTES / 5),
  });
  const small = { id: "2026-11-01", disclosedOn: "2026-11-01" };
  const publish = (incidents) => {
    const files = new Map(publicationFiles({ organizations: [], incidents }));
    return { files, months: JSON.parse(files.get("index.json")).months };
  };
  const incidents = ["14", "13", "12", "11", "10"].map(big).concat(small);
  const { files, months } = publish(incidents);
  assert.deepEqual(
    months.map((part) => [part.path, part.count]),
    [
      ["incidents/2026-12-3.json", 1],
      ["incidents/2026-12-2.json", 2],
      ["incidents/2026-12-1.json", 2],
      ["incidents/2026-11.json", 1],
    ],
  );
  assert.deepEqual(
    months.flatMap((part) => JSON.parse(files.get(part.path))),
    incidents,
  );
  // The whole month stays available at its documented address.
  assert.equal(JSON.parse(files.get("incidents/2026-12.json")).length, 5);
  const later = publish([big("15"), ...incidents]).months;
  assert.deepEqual(later.slice(1), months.slice(1));
});

test("context events need a day, a known kind and a source; they are published oldest first", async () => {
  const event = {
    id: "2025-08-07-example-model",
    date: "2025-08-07",
    kind: "model",
    vendor: "Example",
    name: "Model 1",
    source: {
      title: "Introducing Model 1",
      publisher: "Example",
      url: "https://example.com/release",
      accessedOn: "2026-12-13",
    },
  };
  assert.equal(eventSchema.safeParse(event).success, true);
  assert.equal(eventSchema.safeParse({ ...event, date: "2025-08" }).success, false);
  assert.equal(eventSchema.safeParse({ ...event, kind: "rumour" }).success, false);
  assert.equal(eventSchema.safeParse({ ...event, source: undefined }).success, false);
  const { events } = await loadDataset(root);
  assert.deepEqual(
    events.map((entry) => entry.date),
    events.map((entry) => entry.date).sort(),
  );
  const index = JSON.parse(
    new Map(publicationFiles(await loadDataset(root))).get("index.json"),
  );
  assert.equal(index.events.length, events.length);
});

test("a former id must not collide with a current or another former id", () => {
  const second = {
    ...incident,
    id: "2026-11-17-acme-second",
    formerIds: ["2026-11-16-acme"],
  };
  assert.equal(incidentSchema.safeParse(second).success, true);
  assert.deepEqual(
    crossCheck([org("acme")], [entry(incident), entry(second)]),
    [],
  );
  const problems = crossCheck(
    [org("acme")],
    [
      entry({ ...incident, formerIds: ["2026-11-16-acme"] }),
      entry({ ...second, formerIds: ["2026-11-16-acme", incident.id] }),
    ],
  );
  assert.equal(problems.length, 2);
});
