import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { Card } from "../design-system";
import PublicIcon from "./PublicIcon";
import { insuranceCategories } from "../../data/insuranceCategories";

function InsuranceCategoryCarousel() {
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [hovered, setHovered] = useState(false);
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
    if (!playing || hovered || reduced) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible")
        setCurrent((value) => (value + 1) % insuranceCategories.length);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [playing, hovered, reduced]);
  const goTo = (value: number) => {
    setCurrent(
      (value + insuranceCategories.length) % insuranceCategories.length,
    );
    setPlaying(false);
  };
  return (
    <div
      className="insurance-carousel"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setHovered(false);
      }}
    >
      <div className="insurance-carousel__viewport">
        <div
          className="insurance-carousel__track"
          style={{ "--insurance-index": current } as CSSProperties}
        >
          {insuranceCategories.map((category) => (
            <Card key={category.slug} className="insurance-card">
              <img src={category.image} alt={category.alt} loading="lazy" />
              <div className="insurance-card__body">
                <PublicIcon
                  name={category.icon}
                  className="home-category__icon"
                />
                <h3>Seguro {category.title.toLowerCase()}</h3>
                <p>{category.description}</p>
                <a href={`/seguros/${category.slug}`}>
                  Conocer más <span aria-hidden="true">→</span>
                </a>
              </div>
            </Card>
          ))}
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
        <button
          type="button"
          className="insurance-carousel__pause"
          aria-label={playing ? "Pausar categorías" : "Reproducir categorías"}
          aria-pressed={!playing}
          onClick={() => setPlaying((value) => !value)}
        >
          {playing ? "Ⅱ" : "▶"}
        </button>
        <div
          className="insurance-carousel__indicators"
          aria-label="Seleccionar categoría"
        >
          {insuranceCategories.map((category, index) => (
            <button
              key={category.slug}
              type="button"
              className={index === current ? "is-active" : ""}
              aria-label={`Mostrar ${category.title}`}
              aria-current={index === current ? "true" : undefined}
              onClick={() => goTo(index)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
export default InsuranceCategoryCarousel;
