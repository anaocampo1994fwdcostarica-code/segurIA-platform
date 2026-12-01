import { useEffect, useState } from "react";
import familyImage from "../../assets/imagenes/confianza img.png";
import homeImage from "../../assets/imagenes/img hogar.jpg";
import travelImage from "../../assets/imagenes/img viaje 1.png";
import autoImage from "../../assets/imagenes/img seguro auto.png";

type Slide = { title: string; text: string; src: string; alt: string };

const slides: Slide[] = [
  {
    title: "Tu guía inteligente en seguros.",
    text: "SegurIA le ayuda a comprender, organizar y consultar la información de sus seguros con claridad, responsabilidad y tecnología.",
    src: familyImage,
    alt: "Familia caminando en un parque",
  },
  {
    title: "La tranquilidad comienza en casa.",
    text: "Mantenga organizada la información de su seguro de hogar y comprenda mejor sus condiciones.",
    src: homeImage,
    alt: "Casa moderna al atardecer",
  },
  {
    title: "Viaje con mayor tranquilidad.",
    text: "Consulte información relevante y orientación relacionada con su seguro de viaje.",
    src: travelImage,
    alt: "Pareja viajera en un aeropuerto",
  },
  {
    title: "Muévase con confianza.",
    text: "Comprenda la información de su seguro de automóvil y encuentre orientación para sus gestiones.",
    src: autoImage,
    alt: "Vehículo azul en una carretera",
  },
];

function PublicHeroCarousel() {
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [userPaused, setUserPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const active = slides[current] ?? slides[0]!;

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
    }, 5000);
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
      onFocus={() => {
        if (!userPaused) setPlaying(false);
      }}
      onMouseEnter={() => {
        if (!userPaused) setPlaying(false);
      }}
      onMouseLeave={() => {
        if (!userPaused && !reducedMotion) setPlaying(true);
      }}
    >
      <div className="public-carousel__image-wrap">
        <img
          className="public-carousel__image"
          src={active.src}
          alt={active.alt}
        />
        <div className="public-carousel__content">
          <span className="home-eyebrow home-eyebrow--light">
            Inteligencia que genera confianza
          </span>
          <h1 id="home-title">{active.title}</h1>
          <p>{active.text}</p>
          <div className="home-actions">
            <a className="ds-button ds-button--primary" href="#como-funciona">
              Conozca cómo funciona
            </a>
            <a className="ds-button ds-button--secondary" href="#capacidades">
              Ver capacidades
            </a>
          </div>
          <p className="home-disclaimer">
            Información orientativa. Confirme las decisiones de cobertura con su
            aseguradora.
          </p>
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
          onClick={() => {
            setUserPaused((value) => !value);
            setPlaying((value) => !value);
          }}
          aria-pressed={!playing}
          aria-label={playing ? "Pausar carrusel" : "Reproducir carrusel"}
        >
          {playing ? "Ⅱ" : "▶"}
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
