// Texto de una respuesta con formato mínimo y seguro: párrafos, viñetas («- » o «• ») y
// **negritas**. Nunca interpreta HTML: todo se entrega a React como texto.
import { Fragment, type ReactNode } from "react";

function inline(text: string): ReactNode[] {
  return text
    .split(/(\*\*[^*\n]+\*\*)/g)
    .map((part, index) =>
      part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
        <strong key={index}>{part.slice(2, -2)}</strong>
      ) : (
        <Fragment key={index}>{part}</Fragment>
      ),
    );
}

const BULLET = /^\s*(?:[-•*]\s+)(.*)$/;

export default function RichText({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let bullets: string[] = [];
  const flush = () => {
    if (bullets.length === 0) return;
    const items = bullets;
    bullets = [];
    blocks.push(
      <ul key={`ul-${blocks.length}`}>
        {items.map((item, index) => (
          <li key={index}>{inline(item)}</li>
        ))}
      </ul>,
    );
  };
  for (const line of text.split(/\r?\n/)) {
    const bullet = BULLET.exec(line);
    if (bullet) bullets.push(bullet[1] ?? "");
    else {
      flush();
      if (line.trim())
        blocks.push(<p key={`p-${blocks.length}`}>{inline(line.trim())}</p>);
    }
  }
  flush();
  return <div className="assistant-rich">{blocks}</div>;
}
