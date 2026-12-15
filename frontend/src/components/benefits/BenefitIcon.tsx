// Ícono decorativo según el tipo de beneficio. Solo depende del nombre: no afirma nada del contrato.
import type { ReactNode } from "react";

const plain = (value: string) =>
  value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const ICONS: Array<[RegExp, ReactNode]> = [
  [
    /psicolog|mental|psiquiatr/,
    <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" />,
  ],
  [
    /fisio|rehabilit/,
    <>
      <path d="M3 12h4l2.5-6 4 12 2.5-6H21" />
    </>,
  ],
  [
    /medicament|vacun|farmac|receta/,
    <>
      <rect
        x="3.5"
        y="9"
        width="17"
        height="6"
        rx="3"
        transform="rotate(-35 12 12)"
      />
      <path d="m9.4 9.4 5.2 5.2" />
    </>,
  ],
  [
    /consulta|chequeo|emergenc|urgenc|hospital|ambulanc|cirug|orientacion|opinion/,
    <>
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <path d="M12 8v8M8 12h8" />
    </>,
  ],
];

const FALLBACK = (
  <path d="M12 3 5 6v5c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3Z" />
);

export default function BenefitIcon({ name }: { name: string }) {
  const found = ICONS.find(([pattern]) => pattern.test(plain(name)));
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {found ? found[1] : FALLBACK}
    </svg>
  );
}
