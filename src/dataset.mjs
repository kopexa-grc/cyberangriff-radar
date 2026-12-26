import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import {
  eventSchema,
  incidentSchema,
  organizationSchema,
} from "./schema.mjs";
import * as taxonomy from "./taxonomy.mjs";

export const SCHEMA_VERSION = 1;

async function yamlFiles(directory) {
  const entries = await readdir(directory, {
    recursive: true,
    withFileTypes: true,
  });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".yml"))
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort();
}

async function readRecords(directory, schema, problems) {
  const records = [];
  for (const file of await yamlFiles(directory)) {
    let raw;
    try {
      raw = parse(await readFile(file, "utf8"));
    } catch (error) {
      problems.push(`${file}: invalid YAML (${error.message})`);
      continue;
    }
    const result = schema.safeParse(raw);
    if (result.success) records.push({ file, record: result.data });
    else problems.push(`${file}:\n${z.prettifyError(result.error)}`);
  }
  return records;
}

/**
 * Context events: every file under `events/` holds a list. The folder is
 * optional, so a dataset without events stays valid.
 */
async function readEvents(directory, problems) {
  let files;
  try {
    files = await yamlFiles(directory);
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
  const events = [];
  const ids = new Set();
  for (const file of files) {
    let raw;
    try {
      raw = parse(await readFile(file, "utf8"));
    } catch (error) {
      problems.push(`${file}: invalid YAML (${error.message})`);
      continue;
    }
    const result = z.array(eventSchema).safeParse(raw);
    if (!result.success) {
      problems.push(`${file}:\n${z.prettifyError(result.error)}`);
      continue;
    }
    for (const event of result.data) {
      if (ids.has(event.id)) problems.push(`${file}: duplicate id ${event.id}`);
      ids.add(event.id);
      events.push({ file, record: event });
    }
  }
  return events;
}

/** Cross-record rules: dangling references and double-counted attacks. */
export function crossCheck(organizations, incidents) {
  const problems = [];
  const slugs = new Set();
  for (const { file, record } of organizations) {
    if (slugs.has(record.slug))
      problems.push(`${file}: duplicate organization ${record.slug}`);
    slugs.add(record.slug);
    if (path.basename(file, ".yml") !== record.slug)
      problems.push(`${file}: file name must equal the slug ${record.slug}`);
  }
  const parents = new Map(
    organizations.map(({ record }) => [record.slug, record.parent]),
  );
  for (const { file, record } of organizations) {
    const seen = new Set([record.slug]);
    for (let next = record.parent; next; next = parents.get(next)) {
      if (!slugs.has(next)) {
        problems.push(`${file}: unknown parent ${next}`);
        break;
      }
      if (seen.has(next)) {
        problems.push(`${file}: circular parent chain at ${next}`);
        break;
      }
      seen.add(next);
    }
  }
  const ids = new Set();
  for (const { file, record } of incidents) {
    if (ids.has(record.id)) problems.push(`${file}: duplicate id ${record.id}`);
    ids.add(record.id);
    if (path.basename(file, ".yml") !== record.id)
      problems.push(`${file}: file name must equal the id ${record.id}`);
    if (!record.id.startsWith(`${record.disclosedOn}-${record.organization}`))
      problems.push(
        `${file}: id must start with ${record.disclosedOn}-${record.organization}`,
      );
    if (path.basename(path.dirname(file)) !== record.disclosedOn.slice(0, 4))
      problems.push(`${file}: must live in the folder of its disclosure year`);
    if (!slugs.has(record.organization))
      problems.push(`${file}: unknown organization ${record.organization}`);
    const related = new Set();
    for (const { organization } of record.related) {
      if (!slugs.has(organization))
        problems.push(`${file}: unknown related organization ${organization}`);
      if (organization === record.organization || related.has(organization))
        problems.push(`${file}: organization listed twice: ${organization}`);
      related.add(organization);
    }
    const urls = new Set();
    for (const { url } of record.sources) {
      if (urls.has(url)) problems.push(`${file}: duplicate source ${url}`);
      urls.add(url);
    }
  }
  const former = new Set();
  for (const { file, record } of incidents)
    for (const id of record.formerIds ?? []) {
      if (ids.has(id) || former.has(id))
        problems.push(`${file}: former id is already in use: ${id}`);
      former.add(id);
    }
  return problems;
}

/**
 * Incidents per month of disclosure, oldest first, with the count per attack
 * type. An incident with several attack types counts once in `total` and once
 * under each type. Precomputed so consumers need not derive it.
 */
export function monthlyStats(incidents) {
  const months = new Map();
  for (const incident of incidents) {
    const month = incident.disclosedOn.slice(0, 7);
    const entry = months.get(month) ?? { month, total: 0, attackTypes: {} };
    entry.total += 1;
    for (const type of incident.attackTypes)
      entry.attackTypes[type] = (entry.attackTypes[type] ?? 0) + 1;
    months.set(month, entry);
  }
  return [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
}

/** Headquarters countries that make up the DACH region. */
export const DACH = ["DE", "AT", "CH", "LI"];

/**
 * Monthly statistics for all incidents and, under `dach`, for those whose
 * organization is headquartered in the DACH region.
 */
export function regionalStats(organizations, incidents) {
  const country = new Map(organizations.map((o) => [o.slug, o.country]));
  return {
    months: monthlyStats(incidents),
    dach: {
      months: monthlyStats(
        incidents.filter((i) => DACH.includes(country.get(i.organization))),
      ),
    },
  };
}

/** Load, validate and assemble the whole dataset. Throws with every problem found. */
export async function loadDataset(root, now = new Date()) {
  const problems = [];
  const organizations = await readRecords(
    path.join(root, "organizations"),
    organizationSchema,
    problems,
  );
  const incidents = await readRecords(
    path.join(root, "incidents"),
    incidentSchema,
    problems,
  );
  const events = await readEvents(path.join(root, "events"), problems);
  problems.push(...crossCheck(organizations, incidents));
  const today = now.toISOString().slice(0, 10);
  for (const { file, record } of events)
    if (record.date > today || record.source.accessedOn > today)
      problems.push(`${file}: ${record.id}: dates must not lie in the future`);
  for (const { file, record } of incidents)
    if (record.disclosedOn > today || record.reviewedAt > today)
      problems.push(`${file}: dates must not lie in the future`);
  if (problems.length)
    throw new Error(
      `${problems.length} problem(s) in the dataset:\n\n${problems.join("\n\n")}`,
    );
  return {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: now.toISOString(),
    license:
      "© Kopexa GmbH. All rights reserved. See https://github.com/kopexa-grc/cyberangriff-radar/blob/main/LICENSE.md",
    taxonomy: {
      attackTypes: taxonomy.ATTACK_TYPES,
      vectors: taxonomy.VECTORS,
      organizationKinds: taxonomy.ORGANIZATION_KINDS,
      sectors: taxonomy.SECTORS,
      statuses: taxonomy.STATUSES,
      sourceKinds: taxonomy.SOURCE_KINDS,
      relatedRoles: taxonomy.RELATED_ROLES,
    },
    stats: regionalStats(
      organizations.map(({ record }) => record),
      incidents.map(({ record }) => record),
    ),
    events: events
      .map(({ record }) => record)
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)),
    organizations: organizations
      .map(({ record }) => record)
      .sort((a, b) => a.slug.localeCompare(b.slug)),
    incidents: incidents
      .map(({ record }) => record)
      .sort(
        (a, b) =>
          b.disclosedOn.localeCompare(a.disclosedOn) ||
          a.id.localeCompare(b.id),
      ),
  };
}
