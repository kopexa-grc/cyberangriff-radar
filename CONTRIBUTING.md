# Inclusion and editorial rules

These rules are binding for every record. Fields and allowed values are defined
in `src/schema.mjs` and `src/taxonomy.mjs`.

## What is included

- An attack on a named organization that the organization itself, an authority
  or a court has confirmed (`status: confirmed`), or that established media
  report on the basis of their own research (`status: reported`).
- Claims made only by attackers (`claimed`) and incidents the organization
  disputes (`denied`) are included only when they are widely discussed in
  public. The status must say exactly that.
- Not included: vulnerability reports without a known attack on a named
  organization, outages without an attack, fines without an incident, aggregate
  statistics, and anonymous cases ("a car dealership").
- The focus is Germany, Austria, Switzerland and Europe. International cases
  are included when they affect large organizations or many European customers.

## One attack, one record

- An attack on one organization is counted once. If it runs through a
  supplier, the supplier is the affected organization and the customers are
  listed under `related` with `role: customer`.
- An organization based in Germany, Austria, Switzerland or Liechtenstein
  that has itself confirmed a security incident, for example by notifying its
  customers, gets a record of its own, also when the data was taken at a
  supplier. The record names the supplier and uses `supply-chain` and
  `vector: third-party`.
- Further reports about the same attack extend the existing record.
- Subsidiaries are organizations of their own with `parent`.

## Facts and sources

- Every stated fact must appear in a listed source. Unknown values stay absent.
  Nothing is estimated, inferred from a headline or added from memory.
- Open and read a source before citing it. `accessedOn` is the day it was
  actually checked. A source that cannot be reached is not evidence.
- At least one source, preferably the primary one (statement by the
  organization, an authority, a court document). Set `kind` honestly: a media
  report about a company statement is `media`, and a statement by an affected
  customer, client or partner is `related-party`. Only `organization`,
  `authority` and `court` sources make an incident `confirmed`.
- `disclosedOn` is the day the incident became public. Set `occurred` only when
  a source states a time or period; a month or a year is precise enough.
- Numbers under `impact` only with evidence and in the unit of the source.
  Statements such as "up to" belong in `impact.note`, not in a number field.
- `actor` only when a source attributes the attack. `attributedBy` names who
  does.
- `title` and `summary` are factual and say the same in German and English. No
  judgement, no blame, no speculation about causes.

## Files

- Organization: `data/organizations/{slug}.yml`. Check that it does not exist
  yet. The slug is the common name in lower case.
- Incident: `data/incidents/{year}/{id}.yml` with `id` =
  `{disclosedOn}-{organization-slug}`. For two incidents on the same day append
  a short keyword.
- The id is also the public address of the incident. If it has to change, for
  example because `disclosedOn` was wrong, add the old id to `formerIds` so
  existing links keep working.
- `blog` is the slug of the Kopexa article about the incident, if there is one.
- Update `reviewedAt` whenever the record is checked against its sources.

Run `npm run validate` and `npm test` before opening a pull request.
