import { useEffect, useState } from "react";
import { Card } from "../design-system";
import PublicIcon from "./PublicIcon";
import { insuranceCategories } from "../../data/insuranceCategories";

function InsuranceCategoryCarousel() {
  const [paused, setPaused] = useState(false);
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
    const t = window.setInterval(
      () =>
        document
          .querySelector<HTMLElement>(".insurance-carousel__track")
          ?.scrollBy({ left: 320, behavior: "smooth" }),
      7000,
    );
    return () => window.clearInterval(t);
  }, [paused, reduced]);
  const move = (amount: number) =>
    document
      .querySelector<HTMLElement>(".insurance-carousel__track")
      ?.scrollBy?.({ left: amount, behavior: reduced ? "auto" : "smooth" });
  return (
    <div
      className="insurance-carousel"
      onMouseEnter={() => setPaused(true)}
      onFocus={() => setPaused(true)}
    >
      <div className="insurance-carousel__controls">
        <button
          type="button"
          aria-label="Categoría anterior"
          onClick={() => move(-320)}
        >
          ‹
        </button>
        <button
          type="button"
          aria-label={paused ? "Reproducir categorías" : "Pausar categorías"}
          aria-pressed={paused}
          onClick={() => setPaused((v) => !v)}
        >
          {paused ? "▶" : "Ⅱ"}
        </button>
        <button
          type="button"
          aria-label="Categoría siguiente"
          onClick={() => move(320)}
        >
          ›
        </button>
      </div>
      <div className="insurance-carousel__track" tabIndex={0}>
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
