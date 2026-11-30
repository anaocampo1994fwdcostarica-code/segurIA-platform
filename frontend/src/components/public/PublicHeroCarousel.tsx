import { useEffect, useMemo, useState } from "react";
import PublicIcon from "./PublicIcon";
import familyImage from "../../assets/imagenes/confianza img.png";
import homeImage from "../../assets/imagenes/img hogar.jpg";
import travelImage from "../../assets/imagenes/img viaje 1.png";
import autoImage from "../../assets/imagenes/img seguro auto.png";

type Slide = { title: string; text: string; src: string; alt: string };

const slides: Slide[] = [
  {
    title: "Información clara",
    text: "Orientación responsable",
    src: familyImage,
    alt: "Familia caminando en un parque",
  },
  {
    title: "Su hogar, siempre presente",
    text: "Encuentre sus referencias con una visión ordenada y responsable.",
    src: homeImage,
    alt: "Casa moderna al atardecer",
  },
  {
    title: "Viaje con más tranquilidad",
    text: "Orientación accesible para consultar la información que necesita.",
    src: travelImage,
    alt: "Pareja viajera en un aeropuerto",
  },
  {
    title: "Muévase con confianza",
    text: "Información comprensible para sus decisiones de movilidad.",
    src: autoImage,
    alt: "Vehículo azul en una carretera",
  },
];

function PublicHeroCarousel() {
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const active = slides[current] ?? slides[0]!;
  const status = useMemo(() => `${current + 1} de ${slides.length}`, [current]);

  useEffect(() => {
    const media = window.matchMedia?.("(prefers-reduced-motion: reduce)") ?? {
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    };
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!playing || reducedMotion) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        setCurrent((value) => (value + 1) % slides.length);
      }
    }, 7000);
    return () => window.clearInterval(timer);
  }, [playing, reducedMotion]);

  const goTo = (index: number) => {
    setCurrent((index + slides.length) % slides.length);
    setPlaying(false);
  };

  return (
    <div
      className={`public-carousel${reducedMotion ? " public-carousel--reduced" : ""}`}
      aria-label="Historias de protección de SegurIA"
      onFocus={() => setPlaying(false)}
      onMouseEnter={() => setPlaying(false)}
    >
      <div className="public-carousel__image-wrap">
        <img
          className="public-carousel__image"
          src={active.src}
          alt={active.alt}
        />
        <div className="public-carousel__caption">
          <span>{status}</span>
          <span>{active.title}</span>
          <PublicIcon name="compass" className="public-carousel__icon" />
          <strong>{active.text}</strong>
        </div>
      </div>
      <div className="public-carousel__controls">
        <button
          type="button"
          onClick={() => goTo(current - 1)}
          aria-label="Imagen anterior"
        >
          ‹
        </button>
        <button
          type="button"
          onClick={() => setPlaying((value) => !value)}
          aria-pressed={!playing}
          aria-label={playing ? "Pausar carrusel" : "Reproducir carrusel"}
        >
          {playing ? "Pausa" : "Reproducir"}
        </button>
        <button
          type="button"
          onClick={() => goTo(current + 1)}
          aria-label="Imagen siguiente"
        >
          ›
        </button>
        <div
          className="public-carousel__indicators"
          aria-label="Seleccionar imagen"
        >
          {slides.map((slide, index) => (
            <button
              key={slide.title}
              type="button"
              className={index === current ? "is-active" : ""}
              onClick={() => goTo(index)}
              aria-label={`Mostrar imagen ${index + 1}`}
              aria-current={index === current ? "true" : undefined}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export default PublicHeroCarousel;
