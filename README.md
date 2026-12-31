# Kopexa Cyberangriff-Radar

Source data of the [Kopexa Cyberangriff-Radar](https://kopexa.com/de/cyberangriff-radar):
a register of publicly documented cyberattacks on named organizations, with a
focus on Germany, Austria, Switzerland and the rest of Europe.

Every record is one attack, backed by at least one source that was opened and
read on the stated day. The register is built as a data collection: a missing
record is a smaller problem than a wrong one.

> The data is **not open data**. You may read it and quote individual records
> with attribution; reuse of the dataset requires permission. See
> [LICENSE.md](LICENSE.md).

## Layout

| Path | Content |
| --- | --- |
| `data/organizations/{slug}.yml` | One file per organization |
| `data/incidents/{year}/{id}.yml` | One file per attack, in the folder of its disclosure year |
| `src/schema.mjs`, `src/taxonomy.mjs` | Fields and fixed vocabularies |
| `src/dataset.mjs` | Validation across records and assembly of the published file |
| `CONTRIBUTING.md` | Inclusion and editorial rules |
| `SOURCES.md` | Where to look for new incidents, by country, with access |

## Published files

Every push to `main` validates all records and publishes them under

```
https://kopexa-grc.github.io/cyberangriff-radar/v1/
```

| File | Content |
| --- | --- |
| `index.json` | Entry point: `schemaVersion`, `generatedAt`, the vocabularies, totals, statistics and the list of parts |
| `organizations.json` | All organizations |
| `incidents/<YYYY-MM>.json` | The incidents disclosed in that month, newest first |
| `incidents/<YYYY-MM>-<n>.json` | The same month in several parts, once it exceeds 1 MB; the highest number is the newest |
| `radar.json` | Everything in one file, for consumers that want a single download |

`index.json` lists each part with its `path`, a `hash` of its content and, for
incidents, the `month` and the `count`. A large month has several entries; read
the paths from the index instead of building them. Append the hash as `?v=<hash>` when fetching a part, so a
cached part is never combined with a newer index. `stats.months` is the
precomputed number of incidents per month of disclosure and attack type;
`stats.dach.months` holds the same for organizations headquartered in Germany,
Austria, Switzerland or Liechtenstein.

The website reads the index and the parts and refreshes itself; adding a record
needs no website deployment. Breaking changes to the format get a new version
folder.

## Working on the data

```bash
npm ci
npm run validate
npm test
```

`npm run build` writes the published files to `dist/v1/` locally.

## Counting rules

- One attack is one record, however many reports exist.
- An attack through a supplier is a supply chain attack: the supplier has a
  record, and affected customers in Germany, Austria, Switzerland and
  Liechtenstein usually have their own. Customers elsewhere are mostly listed
  under `related`.
- Subsidiaries are separate organizations with a `parent`, so counts stay
  separate and can still be totalled per group.
- The year of an incident is the year it became public (`disclosedOn`).

## Context events

`data/events/` holds dated events that are shown next to the incident counts, such as releases of AI models and agents. Each file is a list; every entry needs the day of the release and the source that states it. Events are never counted as incidents. They are published in `index.json` and `radar.json` under `events`, oldest first.

## Daily research

`.github/workflows/research.yml` runs once a day (and on demand). An agent
follows `automation/daily-research.md`, searches for newly disclosed incidents
and writes records. A second job applies its changes to `data/` only, validates
the whole dataset and opens a pull request. Nothing is published before a
person merges it. The workflow stores no API key: it signs in to Anthropic
through workload identity federation as a service account. It needs the
repository variables `ANTHROPIC_ORGANIZATION_ID`, `ANTHROPIC_FEDERATION_RULE_ID`
and `ANTHROPIC_SERVICE_ACCOUNT_ID`, and a federation rule limited to the subject
`repo:kopexa-grc/cyberangriff-radar:ref:refs/heads/main`.
