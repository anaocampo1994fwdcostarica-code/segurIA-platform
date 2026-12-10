import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { useOptionalAccessibility } from "../../accessibility/useAccessibility";
import { Card } from "../design-system";
import { insuranceCategories } from "../../data/insuranceCategories";
import PublicLink from "./PublicLink";

function InsuranceCategoryCarousel() {
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [transitioning, setTransitioning] = useState(true);
  // "Detener animaciones" del menú de accesibilidad detiene también el avance automático.
  const motionStopped =
    useOptionalAccessibility()?.preferences.motion === "reduced";
  const [reduced, setReduced] = useState(
    () =>
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
  );
  useEffect(() => {
    const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!media) return undefined;
    const update = () => setReduced(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (!playing || hovered || focused || reduced || motionStopped)
      return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible")
        setCurrent((value) => value + 1);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [playing, hovered, focused, reduced, motionStopped]);
  const goTo = (value: number) => {
    setTransitioning(true);
    setCurrent(
      (value + insuranceCategories.length) % insuranceCategories.length,
    );
  };
  return (
    <>
      <div
        className="insurance-carousel"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setFocused(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget))
            setFocused(false);
        }}
      >
        <div className="insurance-carousel__viewport">
          <div
            className="insurance-carousel__track"
            style={{ "--insurance-index": current } as CSSProperties}
            data-resetting={!transitioning}
            onTransitionEnd={() => {
              if (current >= insuranceCategories.length) {
                setTransitioning(false);
                setCurrent(0);
                requestAnimationFrame(() =>
                  requestAnimationFrame(() => setTransitioning(true)),
                );
              }
            }}
          >
            {[...insuranceCategories, ...insuranceCategories.slice(0, 3)].map(
              (category, index) => (
                <Card
                  key={`${category.slug}-${index}`}
                  className="insurance-card"
                  aria-hidden={index >= insuranceCategories.length || undefined}
                >
                  <div className="insurance-card__body">
                    <h3>Seguro {category.title.toLowerCase()}</h3>
                    <p>{category.description}</p>
                    <img
                      src={category.image}
                      alt={category.alt}
                      loading="lazy"
                    />
                    <PublicLink
                      to={`/seguros/${category.slug}`}
                      tabIndex={
                        index >= insuranceCategories.length ? -1 : undefined
                      }
                    >
                      Conocer más <span aria-hidden="true">→</span>
                    </PublicLink>
                  </div>
                </Card>
              ),
            )}
          </div>
        </div>
        <button
          className="insurance-carousel__arrow insurance-carousel__arrow--previous"
          type="button"
          aria-label="Categoría anterior"
          onClick={() => goTo(current - 1)}
        >
          ‹
        </button>
        <button
          className="insurance-carousel__arrow insurance-carousel__arrow--next"
          type="button"
          aria-label="Categoría siguiente"
          onClick={() => goTo(current + 1)}
        >
          ›
        </button>
        <div className="insurance-carousel__navigation">
          <div
            className="insurance-carousel__indicators"
            aria-label="Seleccionar categoría"
          >
            {insuranceCategories.map((category, index) => (
              <button
                key={category.slug}
                type="button"
                className={
                  index === current % insuranceCategories.length
                    ? "is-active"
                    : ""
                }
                aria-label={`Mostrar ${category.title}`}
                aria-current={
                  index === current % insuranceCategories.length
                    ? "true"
                    : undefined
                }
                onClick={() => goTo(index)}
              />
            ))}
          </div>
        </div>
      </div>
      <button
        type="button"
        className="insurance-carousel__pause"
        aria-label={playing ? "Pausar categorías" : "Reproducir categorías"}
        aria-pressed={!playing}
        onClick={() => setPlaying((value) => !value)}
      >
        {playing ? "Pausar categorías" : "Reanudar categorías"}
      </button>
    </>
  );
}
export default InsuranceCategoryCarousel;
