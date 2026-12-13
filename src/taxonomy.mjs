/**
 * Fixed vocabularies. Keys are stable identifiers used in data files, in the
 * published JSON and in URLs of the website. Never rename or reuse a key:
 * counts across years would stop being comparable. Add new keys instead.
 */
export const ATTACK_TYPES = [
  "ransomware",
  "data-breach",
  "supply-chain",
  "ddos",
  "account-takeover",
  "unauthorized-access",
  "espionage",
  "malware",
  "fraud",
  "other",
];

export const VECTORS = [
  "phishing",
  "social-engineering",
  "vulnerability",
  "stolen-credentials",
  "third-party",
  "malicious-package",
  "misconfiguration",
  "insider",
];

export const ORGANIZATION_KINDS = [
  "company",
  "public-authority",
  "non-profit",
  "education-research",
  "international-organization",
];

export const SECTORS = [
  "software-it",
  "energy",
  "finance",
  "healthcare",
  "public-administration",
  "retail",
  "logistics-transport",
  "manufacturing",
  "telecom",
  "media",
  "education",
  "professional-services",
  "food-agriculture",
  "defense-security",
  "construction",
  "utilities",
  "travel-hospitality",
  "politics-associations",
  "other",
];

/**
 * confirmed: the organization, an authority or a court states the incident.
 * reported: established media report it; the organization has not confirmed.
 * claimed: only the attacker claims it. denied: the organization disputes it.
 */
export const STATUSES = ["confirmed", "reported", "claimed", "denied"];

/** related-party: a customer, client or partner of the attacked organization. */
export const SOURCE_KINDS = [
  "organization",
  "related-party",
  "authority",
  "court",
  "media",
  "researcher",
];

export const RELATED_ROLES = ["supplier", "customer", "subsidiary", "partner"];
