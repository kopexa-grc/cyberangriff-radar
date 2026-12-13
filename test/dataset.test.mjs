import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import {
  crossCheck,
  loadDataset,
  monthlyStats,
  regionalStats,
} from "../src/dataset.mjs";
import { publicationFiles } from "../src/publish.mjs";
import { incidentSchema } from "../src/schema.mjs";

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
  assert.deepEqual(
    JSON.parse(files.get(index.organizations.path)),
    dataset.organizations,
  );
  assert.match(index.organizations.hash, /^[0-9a-f]{12}$/);
  assert.deepEqual(JSON.parse(files.get("radar.json")), dataset);
});
