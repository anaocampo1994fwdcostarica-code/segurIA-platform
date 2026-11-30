import type { ReactNode } from "react";

export type PublicIconName =
  "medical" | "car" | "life" | "travel" | "home" | "compass";
const paths: Record<PublicIconName, ReactNode> = {
  medical: (
    <path d="M12 20s-7-4.35-7-9.2A3.8 3.8 0 0 1 12 8a3.8 3.8 0 0 1 7 2.8C19 15.65 12 20 12 20Z" />
  ),
  car: (
    <>
      <path d="m3 15 1.5-5h15L21 15" />
      <path d="M4 15h16v4H4zM7 19v1m10-1v1M6 13h2m8 0h2" />
    </>
  ),
  life: (
    <>
      <path d="M12 21s8-4 8-10V5l-8-3-8 3v6c0 6 8 10 8 10Z" />
      <path d="M12 8v6m-3-3h6" />
    </>
  ),
  travel: (
    <>
      <path d="m3 12 18-6-6 18-3-8-9-4Z" />
      <path d="m12 16 4-4" />
    </>
  ),
  home: (
    <>
      <path d="m3 11 9-8 9 8v9H3z" />
      <path d="M9 20v-6h6v6" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="m15 9-2 4-4 2 2-4 4-2Z" />
    </>
  ),
};

function PublicIcon({
  name,
  className,
}: {
  name: PublicIconName;
  className: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name]}
    </svg>
  );
}

export default PublicIcon;
