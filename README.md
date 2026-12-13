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

## Published file

Every push to `main` validates all records and publishes one JSON file:

```
https://kopexa-grc.github.io/cyberangriff-radar/v1/radar.json
```

It contains `schemaVersion`, `generatedAt`, the vocabularies, all organizations
all incidents (newest disclosure first) and `stats.months`, the precomputed
number of incidents per month of disclosure and attack type. `stats.dach.months`
holds the same for organizations headquartered in Germany, Austria, Switzerland
or Liechtenstein. The website reads this file and
refreshes itself; adding a record needs no website deployment. Breaking changes
to the format get a new version folder.

## Working on the data

```bash
npm ci
npm run validate
npm test
```

`npm run build` writes `dist/v1/radar.json` locally.

## Counting rules

- One attack is one record, however many reports exist.
- An attack through a supplier is recorded for the supplier; affected customers
  are listed under `related`.
- Subsidiaries are separate organizations with a `parent`, so counts stay
  separate and can still be totalled per group.
- The year of an incident is the year it became public (`disclosedOn`).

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
