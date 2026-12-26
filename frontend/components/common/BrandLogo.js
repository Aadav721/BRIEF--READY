import Link from "next/link";

export default function BrandLogo({ href = "/", compact = false, size = 28 }) {
  return (
    <Link href={href} className="brand-logo" aria-label="BriefReady Home">
      <span className="brand-logo__mark" style={{ width: size, height: size }} aria-hidden="true">
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
          <rect width="32" height="32" rx="9" fill="url(#brMarkBg)" />
          <rect x="0.75" y="0.75" width="30.5" height="30.5" rx="8.25" stroke="rgba(255,255,255,0.22)" strokeWidth="1.5" />
          <path
            d="M8.5 10.5H20.5M8.5 16H17.5M8.5 21.5H13.5"
            stroke="#FFFFFF"
            strokeWidth="2.3"
            strokeLinecap="round"
          />
          <circle cx="22.5" cy="21" r="3.2" fill="#00D6C9" />
          <circle cx="22.5" cy="21" r="5.2" stroke="#00D6C9" strokeOpacity="0.35" strokeWidth="1.2" />
          <defs>
            <linearGradient id="brMarkBg" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
              <stop stopColor="#7657FF" />
              <stop offset="0.65" stopColor="#398BFF" />
              <stop offset="1" stopColor="#143266" />
            </linearGradient>
          </defs>
        </svg>
      </span>
      {!compact && (
        <span className="brand-logo__text">
          Brief<span className="brand-logo__accent">Ready</span>
        </span>
      )}
    </Link>
  );
}
