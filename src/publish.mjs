import { createHash } from "node:crypto";

const hash = (content) =>
  createHash("sha256").update(content).digest("hex").slice(0, 12);

/**
 * Files to publish for a dataset, as `[path, content]` pairs.
 *
 * `index.json` is the entry point: metadata, statistics and the list of parts.
 * Organizations and incidents are split into parts so no file grows without
 * bound: one file of organizations, one file of incidents per month of
 * disclosure. Each part carries the hash of its content; consumers append it
 * as `?v=<hash>` so a cached part is never combined with a newer index.
 *
 * `radar.json` holds everything in one file and stays for existing consumers.
 */
export function publicationFiles(dataset) {
  const { organizations, incidents, ...meta } = dataset;
  const parts = new Map();
  for (const incident of incidents) {
    const month = incident.disclosedOn.slice(0, 7);
    parts.set(month, [...(parts.get(month) ?? []), incident]);
  }
  const files = [];
  const part = (path, value, extra = {}) => {
    const content = `${JSON.stringify(value)}\n`;
    files.push([path, content]);
    return { path, hash: hash(content), ...extra };
  };
  const index = {
    ...meta,
    totals: {
      incidents: incidents.length,
      organizations: organizations.length,
    },
    organizations: part("organizations.json", organizations),
    // Newest month first, like the incidents inside each part.
    months: [...parts]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([month, list]) =>
        part(`incidents/${month}.json`, list, { month, count: list.length }),
      ),
  };
  files.push(["index.json", `${JSON.stringify(index)}\n`]);
  files.push(["radar.json", `${JSON.stringify(dataset)}\n`]);
  return files;
}
