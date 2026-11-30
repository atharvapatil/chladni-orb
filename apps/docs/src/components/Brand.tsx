export function BrandMark({ size = 24 }: { size?: number }) {
  return (
    <svg
      className="brand-mark"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      role="img"
      aria-label="Chladni Orb logo"
    >
      <circle cx="16" cy="16" r="13.5" fill="none" stroke="currentColor" strokeWidth="1.55" />
      <path
        d="M16 2.2v4M16 25.8v4M2.2 16h4M25.8 16h4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="square"
      />
      <path
        d="M16 7.4v17.2M7.4 16h17.2"
        fill="none"
        stroke="currentColor"
        strokeWidth="0.8"
        opacity="0.2"
      />
      <path
        d="M7.2 18.6c4.7-5.7 12.9-5.7 17.6 0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      <path
        d="M9 11.5c4.4 3.8 9.6 3.8 14 0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinecap="round"
        opacity="0.72"
      />
      <circle cx="11" cy="18.9" r="1.1" fill="var(--accent)" />
      <circle cx="16" cy="16.4" r="1.1" fill="var(--accent)" opacity="0.86" />
      <circle cx="21" cy="18.9" r="1.1" fill="var(--accent)" opacity="0.72" />
    </svg>
  );
}

export function BrandLockup({ size = 24 }: { size?: number }) {
  return (
    <span className="brand-lockup">
      <BrandMark size={size} />
      <span className="brand-word">chladni orb</span>
    </span>
  );
}
