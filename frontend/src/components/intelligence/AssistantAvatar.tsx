// Identidad del asistente: escudo institucional (decorativo; el nombre lo da el texto).
export default function AssistantAvatar({
  large = false,
}: {
  large?: boolean;
}) {
  return (
    <span
      className={`assistant-avatar${large ? " assistant-avatar--large" : ""}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        focusable="false"
      >
        <path d="M12 3 4.5 6v5c0 4.8 3.2 8.4 7.5 10 4.3-1.6 7.5-5.2 7.5-10V6zM8.8 12l2.3 2.3 4.2-4.3" />
      </svg>
    </span>
  );
}
