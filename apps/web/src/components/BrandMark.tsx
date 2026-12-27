export function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="36" height="36" rx="10" fill="#FF5C24" />
      <path
        d="M11 22.5C11 17.8056 14.134 14 18 14C21.866 14 25 17.8056 25 22.5H11Z"
        fill="#FFFFFF"
      />
      <rect x="9.5" y="24" width="17" height="2.4" rx="1.2" fill="#FFFFFF" />
      <circle cx="18" cy="11.5" r="2" fill="#FFE4D9" />
    </svg>
  );
}
