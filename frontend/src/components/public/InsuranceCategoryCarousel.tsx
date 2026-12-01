import { useEffect, useRef, useState } from "react";
import { Card } from "../design-system";
import PublicIcon from "./PublicIcon";
import { insuranceCategories } from "../../data/insuranceCategories";

function InsuranceCategoryCarousel() {
  const [paused, setPaused] = useState(false);
  const trackRef = useRef<HTMLDivElement>(null);
  const [reduced, setReduced] = useState(
    () =>
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
  );
  useEffect(() => {
    const m = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!m) return;
    const f = () => setReduced(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  useEffect(() => {
    if (paused || reduced) return;
    const t = window.setInterval(() => {
      const track = trackRef.current;
      if (!track) return;
      track.scrollLeft += 1;
      if (track.scrollLeft >= track.scrollWidth - track.clientWidth)
        track.scrollLeft = 0;
    }, 100);
    return () => window.clearInterval(t);
  }, [paused, reduced]);
  return (
    <div
      className="insurance-carousel"
      onMouseEnter={() => setPaused(true)}
      onFocus={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="insurance-carousel__controls">
        <button
          type="button"
          aria-label={paused ? "Reproducir categorías" : "Pausar categorías"}
          aria-pressed={paused}
          onClick={() => setPaused((value) => !value)}
        >
          {paused ? "▶" : "Ⅱ"}
        </button>
      </div>
      <div ref={trackRef} className="insurance-carousel__track" tabIndex={0}>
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
  );
}
export default InsuranceCategoryCarousel;
