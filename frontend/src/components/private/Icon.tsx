// Iconografía propia de los portales (Libro de Marca, p. 27): trazo uniforme de 2 px,
// esquinas suaves y cuadrícula de 24 px. Siempre decorativa: el nombre lo da el texto.
const PATHS = {
  home: "M3 11 12 3l9 8M5 9.5V21h5v-6h4v6h5V9.5",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4",
  policy:
    "M12 3 4.5 6v5c0 4.8 3.2 8.4 7.5 10 4.3-1.6 7.5-5.2 7.5-10V6zM8.8 12l2.3 2.3 4.2-4.3",
  folder: "M3 6.5h6l2 2.5h10V19H3z",
  document: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  calculator:
    "M6 3h12v18H6zM9 7h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01",
  refund: "M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6",
  finance: "M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6",
  assistance:
    "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M5.7 5.7l3.8 3.8M14.5 14.5l3.8 3.8M18.3 5.7l-3.8 3.8M9.5 14.5l-3.8 3.8",
  providers:
    "M12 21s7-6.1 7-11.5a7 7 0 0 0-14 0C5 14.9 12 21 12 21M12 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5",
  copilot: "M4 5h16v11H9l-5 4zM8 10.5h.01M12 10.5h.01M16 10.5h.01",
  agents:
    "M6 9h12v10H6zM12 9V5M12 5h.01M9.5 13h.01M14.5 13h.01M9.5 16h5M3 13v3M21 13v3",
  knowledge:
    "M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5M12 6.5v13",
  privacy: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 14.5v2",
  product: "M12 3 4 7v10l8 4 8-4V7zM4 7l8 4 8-4M12 11v10",
  building: "M5 21V4h10v17M15 10h4v11M3 21h18M8 8h4M8 12h4M8 16h4",
  users:
    "M9 5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M3 20c0-3.5 2.7-5.5 6-5.5s6 2 6 5.5M16 5.5a3 3 0 0 1 0 6M17.5 15c2.2.6 3.5 2.4 3.5 5",
  profile:
    "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4.5 20c0-3.9 3.4-6 7.5-6s7.5 2.1 7.5 6",
  account:
    "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6M6.5 18.5c1-2.2 3-3.5 5.5-3.5s4.5 1.3 5.5 3.5",
  globe:
    "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9S14.5 18.5 12 21c-2.5-2.5-3.5-5.5-3.5-9S9.5 5.5 12 3",
  logout: "M14 4H5v16h9M11 12h10M17 8l4 4-4 4",
  menu: "M4 6h16M4 12h16M4 18h16",
  close: "M6 6l12 12M18 6 6 18",
  minimize: "M5 12h14",
  collapse: "M12 6l-6 6 6 6M19 6l-6 6 6 6",
  expand: "M5 6l6 6-6 6M12 6l6 6-6 6",
  arrow: "M5 12h14M13 6l6 6-6 6",
  check: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M8 12.5l2.7 2.7L16 9.8",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3.5 2",
  info: "M12 11v5M12 8h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18",
  health:
    "M12 20s-8-4.7-8-10.5C4 6.5 6 5 8.2 5c1.7 0 3 .9 3.8 2.2C12.8 5.9 14.1 5 15.8 5 18 5 20 6.5 20 9.5 20 15.3 12 20 12 20M6 12h3l1.5-2.5 2.5 5 1.5-2.5H18",
  car: "M5 11l2-5h10l2 5M3 11h18v6H3zM6 17v2M18 17v2M7 14h.01M17 14h.01",
} as const;

export type IconName = keyof typeof PATHS;

export default function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className="ui-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
