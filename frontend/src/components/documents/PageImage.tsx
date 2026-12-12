import { useEffect, useRef, useState } from "react";
import type { PdfRenderJob, PdfSession } from "../pdf/pdfEngine";

export type PageSource =
  { kind: "pdf"; session: PdfSession } | { kind: "image"; url: string };

function useInView() {
  const ref = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(
    () => typeof IntersectionObserver === "undefined",
  );
  useEffect(() => {
    const node = ref.current;
    if (seen || !node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setSeen(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [seen]);
  return { ref, seen };
}

/**
 * Dibuja una página (canvas de PDF.js o imagen) dentro de un cuadro cuadrado; la rotación es solo
 * visual (CSS) y refleja lo que irá en el manifiesto. Las miniaturas se dibujan al aparecer.
 */
export default function PageImage({
  source,
  page,
  target,
  rotation,
  alt,
}: {
  source: PageSource;
  page: number;
  target: number;
  rotation: number;
  alt: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  // El fallo se recuerda por página y origen: no arrastra a las demás páginas ni a un reintento.
  const [failedAt, setFailedAt] = useState<{
    source: PageSource;
    page: number;
  } | null>(null);
  const failed = failedAt?.source === source && failedAt.page === page;
  const { ref, seen } = useInView();

  useEffect(() => {
    if (source.kind !== "pdf" || !seen || failed || !canvas.current) return;
    const element = canvas.current;
    const { session } = source;
    let cancelled = false;
    let job: PdfRenderJob | null = null;
    void (async () => {
      try {
        const size = await session.getPageSize(page);
        if (cancelled) return;
        const scale = target / Math.max(size.width, size.height);
        job = session.render(
          page,
          element,
          scale,
          Math.min(window.devicePixelRatio || 1, 2),
        );
        await job.promise;
      } catch {
        if (!cancelled) setFailedAt({ source, page });
      }
    })();
    return () => {
      cancelled = true;
      job?.cancel();
    };
  }, [source, seen, failed, page, target]);

  return (
    <span className="dl-page-box" ref={ref}>
      <span
        className="dl-page-rot"
        style={{ transform: `rotate(${rotation}deg)` }}
      >
        {failed ? (
          <span className="dl-page-fail">Sin vista previa</span>
        ) : source.kind === "pdf" ? (
          <canvas ref={canvas} role="img" aria-label={alt} />
        ) : (
          <img src={source.url} alt={alt} />
        )}
      </span>
    </span>
  );
}
