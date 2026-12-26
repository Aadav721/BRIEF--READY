/**
 * Dedicated thin-stroke icon library strictly for the authenticated BriefReady workspace.
 * Kept separate from components/common/Icons.js so public & auth pages stay untouched.
 */

function WsIcon({ size = 17, className = "", strokeWidth = 1.65, children }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const WsGridIcon = (p) => (
  <WsIcon {...p}>
    <rect x="3" y="3" width="7.5" height="7.5" rx="1.2" />
    <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.2" />
    <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.2" />
    <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.2" />
  </WsIcon>
);

export const WsPlusIcon = (p) => (
  <WsIcon {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8.2v7.6M8.2 12h7.6" />
  </WsIcon>
);

export const WsScanIcon = (p) => (
  <WsIcon {...p}>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="m20 20-4.2-4.2" />
    <path d="m8 10.6 1.7 1.7 3.2-3.4" />
  </WsIcon>
);

export const WsDocIcon = (p) => (
  <WsIcon {...p}>
    <path d="M14 2.5H6.5A1.5 1.5 0 0 0 5 4v16a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 20V7.5L14 2.5Z" />
    <path d="M14 2.5v5h5M8.5 13h7M8.5 16.5h4.5" />
  </WsIcon>
);

export const WsLayersIcon = (p) => (
  <WsIcon {...p}>
    <path d="m12 3 8.5 4.5L12 12 3.5 7.5 12 3Z" />
    <path d="m3.5 12 8.5 4.5 8.5-4.5" />
    <path d="m3.5 16.5 8.5 4.5 8.5-4.5" />
  </WsIcon>
);

export const WsCheckSquareIcon = (p) => (
  <WsIcon {...p}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="2" />
    <path d="m8.2 12.2 2.4 2.4 5.2-5.2" />
  </WsIcon>
);

export const WsDollarIcon = (p) => (
  <WsIcon {...p}>
    <path d="M12 2.5v19" />
    <path d="M16.5 6H9.8a3.2 3.2 0 0 0 0 6.4h4.4a3.2 3.2 0 0 1 0 6.4H6.8" />
  </WsIcon>
);

export const WsSparkIcon = (p) => (
  <WsIcon {...p}>
    <path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z" />
  </WsIcon>
);

export const WsUsersIcon = (p) => (
  <WsIcon {...p}>
    <circle cx="9.2" cy="8" r="3.4" />
    <path d="M3.2 19.5a6.2 6.2 0 0 1 12 0" />
    <path d="M16.5 4.8a3.2 3.2 0 0 1 0 6.2M20.8 19.5a5.2 5.2 0 0 0-3.2-4.8" />
  </WsIcon>
);

export const WsMessageIcon = (p) => (
  <WsIcon {...p}>
    <path d="M20.5 14.5a2 2 0 0 1-2 2H7.5l-4 3.5V5.5a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v9Z" />
  </WsIcon>
);

export const WsCalendarIcon = (p) => (
  <WsIcon {...p}>
    <rect x="3.5" y="4.5" width="17" height="16" rx="2" />
    <path d="M8 2.5v4M16 2.5v4M3.5 9.5h17" />
  </WsIcon>
);

export const WsBellIcon = (p) => (
  <WsIcon {...p}>
    <path d="M6.2 9a5.8 5.8 0 0 1 11.6 0c0 6.2 2.7 8 2.7 8H3.5s2.7-1.8 2.7-8" />
    <path d="M10.2 20.5a2 2 0 0 0 3.6 0" />
  </WsIcon>
);

export const WsStarIcon = (p) => (
  <WsIcon {...p}>
    <path d="m12 3.2 2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.5l-5.3 2.9 1.1-5.9-4.3-4.1 5.9-.8L12 3.2Z" />
  </WsIcon>
);

export const WsScaleIcon = (p) => (
  <WsIcon {...p}>
    <path d="M12 3v18M4.5 7h15M8 21h8" />
    <path d="m4.5 7-2.5 6.5h5L4.5 7ZM19.5 7 17 13.5h5L19.5 7Z" />
  </WsIcon>
);

export const WsHistoryIcon = (p) => (
  <WsIcon {...p}>
    <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6L3.5 8.5" />
    <path d="M3.5 3.5v5h5M12 7.5v4.8l3 1.8" />
  </WsIcon>
);

export const WsUserIcon = (p) => (
  <WsIcon {...p}>
    <circle cx="12" cy="8.2" r="3.6" />
    <path d="M4.5 19.8a7.8 7.8 0 0 1 15 0" />
  </WsIcon>
);

export const WsAwardIcon = (p) => (
  <WsIcon {...p}>
    <circle cx="12" cy="8.5" r="5.5" />
    <path d="m8.8 13.2-1 7.8L12 18.6l4.2 2.4-1-7.8" />
  </WsIcon>
);

export const WsFolderIcon = (p) => (
  <WsIcon {...p}>
    <path d="M3.5 19.5h17V8H12l-2-2.5H3.5v14Z" />
  </WsIcon>
);

export const WsTrendIcon = (p) => (
  <WsIcon {...p}>
    <path d="m20.5 7-7.2 7.2-4.2-4.2L3.5 16" />
    <path d="M15.5 7h5v5" />
  </WsIcon>
);

export const WsShieldIcon = (p) => (
  <WsIcon {...p}>
    <path d="M12 2.8 4.5 5.6v5.7c0 5 3.1 8.8 7.5 10.1 4.4-1.3 7.5-5.1 7.5-10.1V5.6L12 2.8Z" />
    <path d="m9 12 2 2 4-4" />
  </WsIcon>
);

export const WsPanelIcon = (p) => (
  <WsIcon {...p}>
    <rect x="3" y="3.5" width="18" height="17" rx="2" />
    <path d="M9 3.5v17" />
  </WsIcon>
);

export const WsLogOutIcon = (p) => (
  <WsIcon {...p}>
    <path d="M9.5 20.5h-4a1.5 1.5 0 0 1-1.5-1.5V5a1.5 1.5 0 0 1 1.5-1.5h4" />
    <path d="m16 16.5 4.5-4.5L16 7.5M20.5 12H9" />
  </WsIcon>
);

export const WsMenuIcon = (p) => (
  <WsIcon {...p}>
    <path d="M4 6.5h16M4 12h16M4 17.5h16" />
  </WsIcon>
);

export const WsCloseIcon = (p) => (
  <WsIcon {...p}>
    <path d="M18 6 6 18M6 6l12 12" />
  </WsIcon>
);

export const WsChevronRightIcon = (p) => (
  <WsIcon {...p}>
    <path d="m9.5 6 6 6-6 6" />
  </WsIcon>
);

export const WsArrowRightIcon = (p) => (
  <WsIcon {...p}>
    <path d="M4.5 12h15M13.5 6l6 6-6 6" />
  </WsIcon>
);

export const WsArrowUpRightIcon = (p) => (
  <WsIcon {...p}>
    <path d="M7 17 17 7M8.5 7H17v8.5" />
  </WsIcon>
);

export const WsLockIcon = (p) => (
  <WsIcon {...p}>
    <rect x="5" y="10.8" width="14" height="9.7" rx="1.8" />
    <path d="M8.2 10.8V7.6a3.8 3.8 0 0 1 7.6 0v3.2" />
  </WsIcon>
);
