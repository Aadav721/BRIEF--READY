/**
 * Minimal, consistent inline SVG icon library so the frontend needs zero
 * third-party icon packages.
 */

function IconBase({ size = 18, className = "", children }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const CheckCircleIcon = (props) => (
  <IconBase {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="m8.5 12.5 2.3 2.3 4.7-5.1" />
  </IconBase>
);

export const AlertTriangleIcon = (props) => (
  <IconBase {...props}>
    <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
    <path d="M12 9v4" />
    <path d="M12 17h.01" />
  </IconBase>
);

export const HelpCircleIcon = (props) => (
  <IconBase {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.5 9a2.5 2.5 0 0 1 4.9.8c0 1.7-2.4 2.1-2.4 3.7" />
    <path d="M12 17h.01" />
  </IconBase>
);

export const SparklesIcon = (props) => (
  <IconBase {...props}>
    <path d="m12 3-1.9 5.3L4.8 10l5.3 1.9L12 17.2l1.9-5.3L19.2 10l-5.3-1.7L12 3Z" />
    <path d="M5 19l.8-2.2L8 16l-2.2-.8L5 13l-.8 2.2L2 16l2.2.8L5 19Z" />
  </IconBase>
);

export const FileTextIcon = (props) => (
  <IconBase {...props}>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
    <path d="M14 2v6h6" />
    <path d="M8 13h8" />
    <path d="M8 17h6" />
  </IconBase>
);

export const ListChecksIcon = (props) => (
  <IconBase {...props}>
    <path d="m3 6 1.5 1.5L7 5" />
    <path d="m3 12 1.5 1.5L7 11" />
    <path d="m3 18 1.5 1.5L7 17" />
    <path d="M11 6h10" />
    <path d="M11 12h10" />
    <path d="M11 18h10" />
  </IconBase>
);

export const MessageSquareIcon = (props) => (
  <IconBase {...props}>
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z" />
  </IconBase>
);

export const EditIcon = (props) => (
  <IconBase {...props}>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </IconBase>
);

export const LayoutGridIcon = (props) => (
  <IconBase {...props}>
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="14" width="7" height="7" rx="1.5" />
    <rect x="3" y="14" width="7" height="7" rx="1.5" />
  </IconBase>
);

export const PlusCircleIcon = (props) => (
  <IconBase {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v8" />
    <path d="M8 12h8" />
  </IconBase>
);

export const SearchCheckIcon = (props) => (
  <IconBase {...props}>
    <circle cx="11" cy="11" r="7" />
    <path d="m21 21-4.35-4.35" />
    <path d="m8.5 11 1.7 1.7 3.3-3.4" />
  </IconBase>
);

export const CopyIcon = (props) => (
  <IconBase {...props}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </IconBase>
);

export const CheckIcon = (props) => (
  <IconBase {...props}>
    <path d="m5 12 4.5 4.5L19 7" />
  </IconBase>
);

export const TrashIcon = (props) => (
  <IconBase {...props}>
    <path d="M3 6h18" />
    <path d="M8 6V4h8v2" />
    <path d="M19 6l-1 14H6L5 6" />
  </IconBase>
);

export const MenuIcon = (props) => (
  <IconBase {...props}>
    <path d="M4 6h16" />
    <path d="M4 12h16" />
    <path d="M4 18h16" />
  </IconBase>
);

export const XIcon = (props) => (
  <IconBase {...props}>
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </IconBase>
);

export const ArrowRightIcon = (props) => (
  <IconBase {...props}>
    <path d="M5 12h14" />
    <path d="m13 5 7 7-7 7" />
  </IconBase>
);

export const LayersIcon = (props) => (
  <IconBase {...props}>
    <path d="m12 2 9 5-9 5-9-5 9-5Z" />
    <path d="m3 12 9 5 9-5" />
    <path d="m3 17 9 5 9-5" />
  </IconBase>
);

export const ShieldCheckIcon = (props) => (
  <IconBase {...props}>
    <path d="M12 2 4 5v6c0 5.5 3.4 9.7 8 11 4.6-1.3 8-5.5 8-11V5l-8-3Z" />
    <path d="m9 12 2 2 4-4" />
  </IconBase>
);

export const RefreshIcon = (props) => (
  <IconBase {...props}>
    <path d="M21 12a9 9 0 1 1-2.64-6.36" />
    <path d="M21 3v6h-6" />
  </IconBase>
);

export const ChevronRightIcon = (props) => (
  <IconBase {...props}>
    <path d="m9 6 6 6-6 6" />
  </IconBase>
);

export const LockIcon = (props) => (
  <IconBase {...props}>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </IconBase>
);

export const EyeIcon = (props) => (
  <IconBase {...props}>
    <path d="M2.06 12.35a1 1 0 0 1 0-.7C3.42 7.6 7.36 5 12 5s8.58 2.6 9.94 6.65a1 1 0 0 1 0 .7C20.58 16.4 16.64 19 12 19s-8.58-2.6-9.94-6.65Z" />
    <circle cx="12" cy="12" r="3" />
  </IconBase>
);

export const EyeOffIcon = (props) => (
  <IconBase {...props}>
    <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c4.64 0 8.58 2.6 9.94 6.65a1 1 0 0 1 0 .7 10.97 10.97 0 0 1-1.95 3.31" />
    <path d="M6.61 6.61A11 11 0 0 0 2.06 11.65a1 1 0 0 0 0 .7C3.42 16.4 7.36 19 12 19a10.4 10.4 0 0 0 5.39-1.61" />
    <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
    <path d="m2 2 20 20" />
  </IconBase>
);
