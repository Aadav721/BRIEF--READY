/**
 * Illustrative sample preview data strictly for demonstrating BriefReady's UI
 * layout before the Phase 3 AI analysis engine is integrated.
 *
 * IMPORTANT: Never display this data as live AI output or as the analysis of
 * a user's actual request without an explicit "Sample Preview" banner.
 */

export const EXAMPLE_REQUEST_TEXT =
  "Build a modern website quickly with login and payment features.";

export const SAMPLE_PREVIEW_SOURCE_LABEL =
  "Illustrative Sample Preview — Not Live AI Output";

export const SAMPLE_CONFIRMED_REQUIREMENTS = [
  {
    id: "sample-c-1",
    title: "Website deliverable",
    category: "scope",
    sourceExcerpt: "Build a modern website",
    description:
      "The client explicitly asked for a website to be built as the primary product.",
  },
  {
    id: "sample-c-2",
    title: "User login capability",
    category: "authentication",
    sourceExcerpt: "with login",
    description:
      "The client explicitly mentioned user login functionality as part of the request.",
  },
  {
    id: "sample-c-3",
    title: "Payment capability",
    category: "payments",
    sourceExcerpt: "and payment features",
    description:
      "The client explicitly requested payment functionality on the website.",
  },
];

export const SAMPLE_UNCLEAR_REQUIREMENTS = [
  {
    id: "sample-u-1",
    title: "Visual & design direction (“modern”)",
    category: "design",
    sourceExcerpt: "modern website",
    description:
      "“Modern” is subjective and does not specify brand style, layout references, or design system expectations.",
    uncertaintyReason:
      "No brand guidelines, reference sites, dark/light preference, or device priority have been confirmed.",
  },
  {
    id: "sample-u-2",
    title: "Delivery pace (“quickly”)",
    category: "timeline",
    sourceExcerpt: "quickly",
    description:
      "No target launch date, MVP cutline, or delivery schedule is attached to “quickly.”",
    uncertaintyReason:
      "Needs a concrete deadline or phased launch schedule to assess feasibility and staffing.",
  },
  {
    id: "sample-u-3",
    title: "Authentication scope (“login”)",
    category: "authentication",
    sourceExcerpt: "login",
    description:
      "Login could mean email/password, magic links, Google/OAuth, SSO, roles, or an admin portal.",
    uncertaintyReason:
      "Security model, user roles, password reset, and account signup rules are unspecified.",
  },
  {
    id: "sample-u-4",
    title: "Payment model (“payment features”)",
    category: "payments",
    sourceExcerpt: "payment features",
    description:
      "Does not clarify one-time checkout, recurring subscriptions, invoicing, refunds, or multi-currency needs.",
    uncertaintyReason:
      "Payment gateway choice, pricing tiers, tax handling, and compliance requirements are undefined.",
  },
];

export const SAMPLE_MISSING_INFORMATION = [
  {
    id: "sample-m-1",
    title: "Expected delivery deadline",
    category: "timeline",
    description: "No calendar date, launch window, or delivery breakdown was provided.",
  },
  {
    id: "sample-m-2",
    title: "Specific pages and user flows",
    category: "deliverables",
    description:
      "Core pages (home, pricing, account dashboard, checkout, legal pages) are not listed.",
  },
  {
    id: "sample-m-3",
    title: "Client vs. developer responsibilities",
    category: "ownership",
    description:
      "Unclear who supplies copywriting, images, domain/hosting accounts, legal terms, and QA approval.",
  },
  {
    id: "sample-m-4",
    title: "Payment provider & supported methods",
    category: "payments",
    description:
      "No mention of Stripe, Razorpay, PayPal, cards, UPI, wallets, or currency support.",
  },
  {
    id: "sample-m-5",
    title: "Budget & maintenance expectations",
    category: "commercial",
    description:
      "No budget range, revision limit, or post-launch support scope was stated.",
  },
];

export const SAMPLE_CLARIFICATION_QUESTIONS = [
  {
    id: "sample-q-1",
    priority: "HIGH",
    question: "What specific pages should the website contain?",
    relatedRequirement: "Specific pages and user flows",
    rationale: "Defines total frontend scope, navigation, and content dependencies.",
  },
  {
    id: "sample-q-2",
    priority: "HIGH",
    question: "What payment methods should be supported?",
    relatedRequirement: "Payment provider & supported methods",
    rationale: "Determines payment gateway selection, regional compliance, and checkout complexity.",
  },
  {
    id: "sample-q-3",
    priority: "HIGH",
    question: "What is the expected delivery deadline?",
    relatedRequirement: "Expected delivery deadline",
    rationale: "Clarifies what “quickly” means so delivery tasks and MVP scope can be agreed.",
  },
  {
    id: "sample-q-4",
    priority: "MEDIUM",
    question: "Will payments be one-time purchases, subscriptions, or both?",
    relatedRequirement: "Payment model",
    rationale: "Recurring billing adds webhook, plan management, and cancellation flows.",
  },
  {
    id: "sample-q-5",
    priority: "MEDIUM",
    question: "Which login methods and user roles are needed (e.g., email/password, Google OAuth, admin)?",
    relatedRequirement: "Authentication scope",
    rationale: "Scopes authentication setup, role permissions, and session security requirements.",
  },
  {
    id: "sample-q-6",
    priority: "LOW",
    question: "Do you have brand guidelines or reference websites for the visual direction?",
    relatedRequirement: "Visual & design direction",
    rationale: "Reduces design revision cycles and aligns expectations for “modern.”",
  },
  {
    id: "sample-q-7",
    priority: "LOW",
    question: "Who will provide copywriting, media assets, domain setup, and ongoing maintenance?",
    relatedRequirement: "Client vs. developer responsibilities",
    rationale: "Prevents handoff delays and post-launch ownership confusion.",
  },
];

export const SAMPLE_DELIVERABLES = [
  {
    id: "sample-d-1",
    text: "Responsive marketing & landing pages (exact page list to be confirmed)",
    completed: false,
    origin: "sample",
  },
  {
    id: "sample-d-2",
    text: "User login & session flow (authentication method to be confirmed)",
    completed: false,
    origin: "sample",
  },
  {
    id: "sample-d-3",
    text: "Payment integration (provider & billing model to be confirmed)",
    completed: false,
    origin: "sample",
  },
];
