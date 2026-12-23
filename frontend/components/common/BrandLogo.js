import Link from "next/link";

export default function BrandLogo({ href = "/", compact = false }) {
  return (
    <Link href={href} className="brand-logo" aria-label="BriefReady home">
      <span className="brand-logo__mark" aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
          <rect x="3" y="3" width="18" height="18" rx="5" fill="url(#brLogoGrad)" />
          <path
            d="M7.5 9h9M7.5 12.5h6M7.5 16h4"
            stroke="#ffffff"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="16.5" cy="15.5" r="2" fill="#6ee7b7" />
          <defs>
            <linearGradient id="brLogoGrad" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
              <stop stopColor="#7c3aed" />
              <stop offset="1" stopColor="#2563eb" />
            </linearGradient>
          </defs>
        </svg>
      </span>
      {!compact && <span className="brand-logo__text">BriefReady</span>}
    </Link>
  );
}
