import { z } from "zod";
import {
  ATTACK_TYPES,
  ORGANIZATION_KINDS,
  RELATED_ROLES,
  SECTORS,
  SOURCE_KINDS,
  STATUSES,
  VECTORS,
} from "./taxonomy.mjs";

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const localized = z.strictObject({
  de: z.string().trim().min(1),
  en: z.string().trim().min(1),
});

const isCalendarDate = (value) => {
  const date = new Date(`${value}T12:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
};
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(isCalendarDate, "Expected a valid calendar date");
/** A day, a month or a year: sources often give no more than that. */
const partialDate = z
  .string()
  .regex(/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/)
  .refine(
    (value) =>
      isCalendarDate(
        value.length === 4
          ? `${value}-01-01`
          : value.length === 7
            ? `${value}-01`
            : value,
      ),
    "Expected a valid year, month or day",
  );
const count = z.number().int().nonnegative();
const httpUrl = z.url({ protocol: /^https?$/ });

/** One entity per real-world organization, so incidents can be counted per victim. */
export const organizationSchema = z.strictObject({
  slug,
  name: z.string().trim().min(1),
  kind: z.enum(ORGANIZATION_KINDS),
  sector: z.enum(SECTORS),
  /** ISO 3166-1 alpha-2 of the headquarters. */
  country: z.string().regex(/^[A-Z]{2}$/),
  /** Slug of the parent organization; enables optional group totals. */
  parent: slug.optional(),
  website: httpUrl.optional(),
});

/**
 * One record per attack. Every stated fact must be backed by a listed source;
 * unknown values stay absent and are never estimated.
 */
export const incidentSchema = z
  .strictObject({
    id: slug,
    /** Earlier ids of this record; their public addresses redirect here. */
    formerIds: z.array(slug).optional(),
    /** The organization whose systems were attacked. */
    organization: slug,
    title: localized,
    summary: localized,
    /** Day the incident became public. Drives sorting and the year. */
    disclosedOn: day,
    /** When the attack happened, as far as sources state it. */
    occurred: z
      .strictObject({ from: partialDate, to: partialDate.optional() })
      .optional(),
    /** Primary type first. */
    attackTypes: z.array(z.enum(ATTACK_TYPES)).min(1),
    vector: z.enum(VECTORS).optional(),
    status: z.enum(STATUSES),
    impact: z
      .strictObject({
        peopleAffected: count.optional(),
        recordsAffected: count.optional(),
        downtimeDays: z.number().nonnegative().optional(),
        financialLossEur: count.optional(),
        dataExfiltrated: z.boolean().optional(),
        operationsDisrupted: z.boolean().optional(),
        ransomPaid: z.boolean().optional(),
        note: localized.optional(),
      })
      .optional(),
    /** Only when a listed source attributes the attack. */
    actor: z
      .strictObject({
        name: z.string().trim().min(1),
        attributedBy: z.string().trim().min(1),
      })
      .optional(),
    related: z
      .array(
        z.strictObject({ organization: slug, role: z.enum(RELATED_ROLES) }),
      )
      .default([]),
    sources: z
      .array(
        z.strictObject({
          title: z.string().trim().min(1),
          publisher: z.string().trim().min(1),
          url: httpUrl,
          kind: z.enum(SOURCE_KINDS),
          publishedOn: day.optional(),
          accessedOn: day,
        }),
      )
      .min(1),
    /** Slug of the Kopexa article about the incident. */
    blog: slug.optional(),
    /** Last day the record was checked against its sources. */
    reviewedAt: day,
  })
  .refine(
    (incident) =>
      incident.status !== "confirmed" ||
      incident.sources.some((source) =>
        ["organization", "authority", "court"].includes(source.kind),
      ),
    "A confirmed incident needs a source from the organization, an authority or a court",
  )
  .refine(
    (incident) =>
      !incident.occurred ||
      incident.occurred.from <= incident.disclosedOn.slice(0, incident.occurred.from.length),
    "An incident cannot be disclosed before it started",
  )
  .refine(
    (incident) =>
      !incident.occurred?.to || incident.occurred.from <= incident.occurred.to,
    "The attack cannot end before it started",
  )
  .refine(
    (incident) =>
      incident.sources.every(
        (source) =>
          source.accessedOn <= incident.reviewedAt &&
          (!source.publishedOn || source.publishedOn <= source.accessedOn),
      ),
    "Source dates must not lie after the access or review date",
  );

/** What an event marks on the timeline; more categories may follow. */
export const EVENT_KINDS = ["model", "agent"];

/**
 * A dated event shown next to the incident counts for context, such as the
 * release of an AI model. Events are not incidents and are never counted.
 */
export const eventSchema = z.strictObject({
  id: slug,
  /** Day of the public release or announcement, as the source states it. */
  date: day,
  kind: z.enum(EVENT_KINDS),
  vendor: z.string().trim().min(1),
  name: z.string().trim().min(1),
  source: z.strictObject({
    title: z.string().trim().min(1),
    publisher: z.string().trim().min(1),
    url: httpUrl,
    accessedOn: day,
  }),
});
