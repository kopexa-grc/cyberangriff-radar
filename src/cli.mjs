import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { parse } from "yaml";
import { z } from "zod";
import { loadDataset, SCHEMA_VERSION } from "./dataset.mjs";
import { publicationFiles } from "./publish.mjs";
import { incidentSchema, organizationSchema } from "./schema.mjs";

const root = path.resolve(import.meta.dirname, "..");
const command = process.argv[2];

/** Check single files against the schema, without loading the whole dataset. */
if (command === "check") {
  for (const file of process.argv.slice(3)) {
    const schema = file.includes("organizations")
      ? organizationSchema
      : incidentSchema;
    try {
      const result = schema.safeParse(parse(await readFile(file, "utf8")));
      if (result.success) console.log(`${file}: OK`);
      else {
        console.error(`${file}:\n${z.prettifyError(result.error)}`);
        process.exitCode = 1;
      }
    } catch (error) {
      console.error(`${file}: ${error.message}`);
      process.exitCode = 1;
    }
  }
  process.exit();
}

try {
  const dataset = await loadDataset(path.join(root, "data"));
  if (command === "build") {
    const directory = path.join(root, "dist", `v${SCHEMA_VERSION}`);
    for (const [file, content] of publicationFiles(dataset)) {
      const target = path.join(directory, file);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, content);
    }
  } else if (command !== "validate") {
    throw new Error("Usage: node src/cli.mjs <validate|build|check file...>");
  }
  console.log(
    `${dataset.incidents.length} incidents, ${dataset.organizations.length} organizations: OK`,
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
