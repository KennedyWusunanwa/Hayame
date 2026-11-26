/**
 * Who has checked Hayame's security from the outside, and which international
 * standards the platforms under it are audited against. One place for the
 * home page's logo wall and the /security page.
 *
 * Every result here is a dated fact with a public report behind it. When a
 * score changes, change it here and the date with it.
 *
 * Two rules for the wording:
 *  - Hayame itself holds no ISO, SOC 2 or PCI certificate. The platforms it
 *    runs on do, so always say "built on" or "runs on".
 *  - Only Paystack is named. The business does not list its other suppliers
 *    in public.
 */

/** The day the results below were last read from the reports. */
export const CHECKED_ON = "26 November 2026";

export type TrustLogoName =
  | "trustedsite"
  | "immuniweb"
  | "scorifya"
  | "fortifynet"
  | "paystack";

/**
 * The one-colour logo files in /public/trust (made by
 * design/trust-logos/make-trust-logos.swift), all 120 px high.
 * `scale` evens out how large each one looks beside the others; `wordmark` is
 * set where the file is only the company's mark and its name is plain text.
 */
export const TRUST_LOGOS: Record<
  TrustLogoName,
  { label: string; width: number; scale: number; wordmark?: string }
> = {
  trustedsite: { label: "TrustedSite Certified Secure", width: 355, scale: 1.34 },
  immuniweb: { label: "ImmuniWeb", width: 567, scale: 1.04 },
  scorifya: { label: "Scorifya", width: 113, scale: 1.12, wordmark: "Scorifya" },
  fortifynet: { label: "FortifyNet", width: 103, scale: 1.12, wordmark: "FortifyNet" },
  paystack: { label: "Paystack", width: 681, scale: 0.7 },
};

export type SecurityCheck = {
  logo: TrustLogoName;
  name: string;
  /** The result in a word or a number, set large. */
  result: string;
  resultNote?: string;
  title: string;
  text: string;
  link: { href: string; label: string };
};

export const SECURITY_CHECKS: SecurityCheck[] = [
  {
    logo: "trustedsite",
    name: "TrustedSite",
    result: "Certified",
    title: "Free of malware and phishing",
    text: "TrustedSite scans hayamegh.com every week for malware, phishing and unsafe links. A site that fails a scan loses its certificate.",
    link: {
      href: "https://www.trustedsite.com/verify?host=hayamegh.com",
      label: "See the certificate",
    },
  },
  {
    logo: "immuniweb",
    name: "ImmuniWeb",
    result: "A",
    resultNote: "grade",
    title: "Grade A for website security",
    text: "ImmuniWeb, a Swiss security company, tests how well a website protects the people who use it: the software behind it, its privacy settings and the protections it gives your browser.",
    link: {
      href: "https://www.immuniweb.com/websec/www.hayamegh.com/",
      label: "See the test",
    },
  },
  {
    logo: "scorifya",
    name: "Scorifya",
    result: "91",
    resultNote: "out of 100",
    title: "Stronger than most websites",
    text: "Scorifya scores how well a website is locked down against attack. It puts the average website at 77 out of 100, and rates Hayame Strong.",
    link: {
      href: "https://www.scorifya.com/scan/www.hayamegh.com",
      label: "See the report",
    },
  },
  {
    logo: "fortifynet",
    name: "FortifyNet",
    result: "Clean",
    title: "Nothing on the dark web",
    text: "FortifyNet searched the dark web for leaked Hayame data and tested the encryption that protects your connection. Both came back with no issues found.",
    link: {
      href: "https://fortifynet.com/ShareGrade?domain=www.hayamegh.com",
      label: "See the report",
    },
  },
];

export type Standard = { name: string; short: string; text: string };

/**
 * The standards the platforms under Hayame are independently audited against
 * (payments, hosting and data storage). Not Hayame's own certificates.
 */
export const STANDARDS: Standard[] = [
  {
    name: "ISO 27001",
    short: "Keeping information safe",
    text: "The international standard for how a company protects the information it holds. An outside auditor checks it and comes back every year.",
  },
  {
    name: "SOC 2 Type 2",
    short: "Security, audited every year",
    text: "An independent audit, over months and not a single day, of how well a company keeps its systems secure and available.",
  },
  {
    name: "PCI DSS Level 1",
    short: "Protecting card payments",
    text: "The card industry's own security standard, at its highest level. It is the one that covers every payment made on Hayame.",
  },
];

export const PAYSTACK_COMPLIANCE_URL = "https://paystack.com/compliance";

const SCORIFYA_BADGE = "https://www.scorifya.com/badge/www.hayamegh.com.svg";

/**
 * Scorifya's current score for the site, read on the server about once an
 * hour from its public badge. Null when it cannot be read.
 */
export async function loadScorifyaScore(): Promise<number | null> {
  try {
    const response = await fetch(SCORIFYA_BADGE, { next: { revalidate: 3600 } });
    if (!response.ok) return null;
    const svg = await response.text();
    if (svg.length > 20000) return null;
    const score = Number(svg.match(/score (\d{1,3}) out of 100/)?.[1]);
    return Number.isFinite(score) && score >= 0 && score <= 100 ? score : null;
  } catch {
    return null;
  }
}
