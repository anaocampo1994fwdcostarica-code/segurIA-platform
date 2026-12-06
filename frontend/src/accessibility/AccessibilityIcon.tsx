/** Símbolo universal de accesibilidad: figura humana con brazos extendidos dentro de un círculo. */
function AccessibilityIcon({ size = 32 }: { size?: number }) {
  return (
    <svg
      className="a11y-icon"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="16" cy="16" r="13" />
      <circle cx="16" cy="8.6" r="1.6" fill="currentColor" stroke="none" />
      <path d="M8.5 12.4 16 13.6l7.5-1.2" />
      <path d="M16 13.6v5.2m0 0-2.8 5.6m2.8-5.6 2.8 5.6" />
    </svg>
  );
}

/** Sol (tema claro): decorativo, hereda el color del texto. */
export function SunIcon({ size = 20 }: { size?: number }) {
  return (
    <svg
      className="a11y-choice__icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" />
    </svg>
  );
}

/** Luna (tema oscuro): decorativo, hereda el color del texto. */
export function MoonIcon({ size = 20 }: { size?: number }) {
  return (
    <svg
      className="a11y-choice__icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7Z" />
    </svg>
  );
}

export default AccessibilityIcon;
