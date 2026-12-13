import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadDataset, SCHEMA_VERSION } from "./dataset.mjs";

const root = path.resolve(import.meta.dirname, "..");
const command = process.argv[2];

try {
  const dataset = await loadDataset(path.join(root, "data"));
  if (command === "build") {
    const directory = path.join(root, "dist", `v${SCHEMA_VERSION}`);
    await mkdir(directory, { recursive: true });
    await writeFile(
      path.join(directory, "radar.json"),
      `${JSON.stringify(dataset)}\n`,
    );
  } else if (command !== "validate") {
    throw new Error("Usage: node src/cli.mjs <validate|build>");
  }
  console.log(
    `${dataset.incidents.length} incidents, ${dataset.organizations.length} organizations: OK`,
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
