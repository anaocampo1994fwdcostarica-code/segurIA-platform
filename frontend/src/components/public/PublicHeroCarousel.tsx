import { useEffect, useState } from "react";
import { useOptionalAccessibility } from "../../accessibility/useAccessibility";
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
  const [userPaused, setUserPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const accessibility = useOptionalAccessibility();
  // La preferencia "Detener animaciones" del menú de accesibilidad pausa el carrusel.
  const preferenceReduced = accessibility?.preferences.motion === "reduced";
  const paused = userPaused || preferenceReduced;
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
    if (paused || reducedMotion) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        setCurrent((value) => (value + 1) % slides.length);
      }
    }, 6000);
    return () => window.clearInterval(timer);
  }, [paused, reducedMotion]);

  return (
    <div
      className={`public-carousel${reducedMotion || preferenceReduced ? " public-carousel--reduced" : ""}`}
      aria-label="Historias de protección de SegurIA"
    >
      <div className="public-carousel__image-wrap">
        <img
          key={active.src}
          className={`public-carousel__image public-carousel__image--${current}`}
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
        </div>
      </div>
      {!reducedMotion && (
        <button
          className="public-carousel__pause"
          type="button"
          data-a11y-skip-read=""
          onClick={() => {
            if (preferenceReduced) {
              // Reanudar aquí también desactiva la preferencia global, para no contradecirla.
              accessibility?.update({ motion: "auto" });
              setUserPaused(false);
            } else {
              setUserPaused((value) => !value);
            }
          }}
        >
          {paused ? "Reanudar imágenes" : "Pausar imágenes"}
        </button>
      )}
    </div>
  );
}

export default PublicHeroCarousel;
