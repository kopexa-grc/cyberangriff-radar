import { createHash } from "node:crypto";

const hash = (content) =>
  createHash("sha256").update(content).digest("hex").slice(0, 12);

/**
 * Next.js does not cache responses above 2 MB, counted after base64 encoding,
 * so about 1.5 MB of content. The limit stays clearly below that.
 */
export const MAX_PART_BYTES = 1_000_000;

/**
 * Split a month, newest first, into lists that stay below the limit. They fill
 * up from the oldest incident, so a new one usually changes only the newest
 * list and the others stay cached.
 */
function splitMonth(list) {
  const chunks = [];
  let size = Infinity;
  for (const incident of [...list].reverse()) {
    const bytes = Buffer.byteLength(JSON.stringify(incident)) + 1;
    // Two brackets and the line break surround the list.
    if (size + bytes > MAX_PART_BYTES - 3) {
      chunks.unshift([]);
      size = 0;
    }
    chunks[0].unshift(incident);
    size += bytes;
  }
  return chunks;
}

/**
 * Files to publish for a dataset, as `[path, content]` pairs.
 *
 * `index.json` is the entry point: metadata, statistics and the list of parts.
 * Organizations and incidents are split into parts so no file grows without
 * bound: one file of organizations, one file of incidents per month of
 * disclosure, or several numbered ones for a large month. Each part carries the hash of its content; consumers append it
 * as `?v=<hash>` so a cached part is never combined with a newer index.
 *
 * `radar.json` holds everything in one file and stays for existing consumers,
 * as does the whole month of a split one.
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
      .flatMap(([month, list]) => {
        const chunks = splitMonth(list);
        const whole = `incidents/${month}.json`;
        if (chunks.length > 1)
          files.push([whole, `${JSON.stringify(list)}\n`]);
        return chunks.map((chunk, i) =>
          part(
            chunks.length > 1
              ? `incidents/${month}-${chunks.length - i}.json`
              : whole,
            chunk,
            { month, count: chunk.length },
          ),
        );
      }),
  };
  files.push(["index.json", `${JSON.stringify(index)}\n`]);
  files.push(["radar.json", `${JSON.stringify(dataset)}\n`]);
  return files;
}
