import { useId, type KeyboardEvent, type Ref } from "react";
import AccessibilityIcon, { MoonIcon, SunIcon } from "./AccessibilityIcon";
import {
  ChoiceGroup,
  ToggleRow,
  type ChoiceOption,
} from "./AccessibilityControls";
import { useAccessibility } from "./useAccessibility";
import {
  TEXT_SIZES,
  type ColorVisionMode,
  type SpeechRate,
  type ThemePreference,
} from "./types";

const THEME_OPTIONS: readonly ChoiceOption<ThemePreference>[] = [
  { value: "light", label: "Claro", icon: <SunIcon /> },
  { value: "dark", label: "Oscuro", icon: <MoonIcon /> },
];

const COLOR_VISION_OPTIONS: readonly ChoiceOption<ColorVisionMode>[] = [
  { value: "none", label: "Original" },
  { value: "protanopia", label: "Protanopia" },
  { value: "deuteranopia", label: "Deuteranopia" },
  { value: "tritanopia", label: "Tritanopia" },
  { value: "grayscale", label: "Escala de grises" },
];

const RATE_OPTIONS: readonly ChoiceOption<SpeechRate>[] = [
  { value: 0.75, label: "Lenta (0,75×)" },
  { value: 1, label: "Normal (1×)" },
  { value: 1.25, label: "Rápida (1,25×)" },
];

const STATUS_TEXT = {
  idle: "Lectura detenida.",
  playing: "Lectura en curso.",
  paused: "Lectura en pausa.",
} as const;

interface AccessibilityPanelProps {
  id: string;
  open: boolean;
  onClose: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  panelRef: Ref<HTMLElement>;
}

/** Contenido del menú de accesibilidad (diálogo modal; el foco lo gestiona AccessibilityWidget). */
function AccessibilityPanel({
  id,
  open,
  onClose,
  onKeyDown,
  panelRef,
}: AccessibilityPanelProps) {
  const { preferences, update, reset, speech } = useAccessibility();
  const titleId = useId();
  const size = preferences.textSize;
  const sizeIndex = TEXT_SIZES.indexOf(size);
  const smaller = TEXT_SIZES[sizeIndex - 1];
  const larger = TEXT_SIZES[sizeIndex + 1];
  const speechDisabled = !speech.supported || !speech.hasVoice;
  const playing = speech.status === "playing";
  const paused = speech.status === "paused";

  return (
    <section
      id={id}
      ref={panelRef}
      className="a11y-panel"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
      hidden={!open}
      onKeyDown={onKeyDown}
    >
      <header className="a11y-panel__header">
        <AccessibilityIcon size={28} />
        <h2 id={titleId}>Menú de accesibilidad</h2>
        <button
          type="button"
          className="a11y-close"
          aria-label="Cerrar menú de accesibilidad"
          onClick={onClose}
        >
          <span aria-hidden="true">×</span>
        </button>
      </header>

      <div className="a11y-panel__body">
        <p className="a11y-hint">
          Sus preferencias se guardan solo en este dispositivo.
        </p>

        <section className="a11y-group" aria-labelledby={`${titleId}-size`}>
          <h3 id={`${titleId}-size`}>Tamaño del texto</h3>
          <div className="a11y-size">
            <button
              type="button"
              className="a11y-step"
              aria-label="Reducir tamaño del texto"
              disabled={smaller === undefined}
              onClick={() =>
                smaller !== undefined && update({ textSize: smaller })
              }
            >
              A−
            </button>
            <output className="a11y-size__value" aria-live="polite">
              <span className="a11y-sr-only">Tamaño de texto: </span>
              {size} %
            </output>
            <button
              type="button"
              className="a11y-step"
              aria-label="Aumentar tamaño del texto"
              disabled={larger === undefined}
              onClick={() =>
                larger !== undefined && update({ textSize: larger })
              }
            >
              A+
            </button>
          </div>
        </section>

        <ChoiceGroup
          legend="Tema"
          name={`${titleId}-theme`}
          options={THEME_OPTIONS}
          value={preferences.theme}
          onChange={(theme) => update({ theme })}
          columns={2}
        />

        <ToggleRow
          label="Alto contraste"
          hint="Combina con el tema claro u oscuro."
          pressed={preferences.highContrast}
          onChange={(highContrast) => update({ highContrast })}
        />

        <ChoiceGroup
          legend="Adaptación de color"
          name={`${titleId}-vision`}
          options={COLOR_VISION_OPTIONS}
          value={preferences.colorVision}
          onChange={(colorVision) => update({ colorVision })}
          hint="Adapta la paleta de estados y acentos de la interfaz. No corrige la visión, no simula su condición y no sustituye otras ayudas."
        />

        <ToggleRow
          label="Resaltar enlaces"
          pressed={preferences.highlightLinks}
          onChange={(highlightLinks) => update({ highlightLinks })}
        />
        <ToggleRow
          label="Espaciado de texto"
          hint="Más espacio entre líneas, párrafos, letras y palabras."
          pressed={preferences.textSpacing}
          onChange={(textSpacing) => update({ textSpacing })}
        />
        <ToggleRow
          label="Detener animaciones"
          hint="También pausa las imágenes del carrusel."
          pressed={preferences.motion === "reduced"}
          onChange={(value) => update({ motion: value ? "reduced" : "auto" })}
        />

        <section className="a11y-group" aria-labelledby={`${titleId}-voice`}>
          <h3 id={`${titleId}-voice`}>Lectura en voz alta</h3>
          <div className="a11y-actions">
            <button
              type="button"
              className="a11y-action"
              disabled={speechDisabled}
              onClick={speech.play}
            >
              {playing || paused ? "Reiniciar" : "Reproducir"}
            </button>
            <button
              type="button"
              className="a11y-action"
              disabled={speechDisabled || !playing}
              onClick={speech.pause}
            >
              Pausar
            </button>
            <button
              type="button"
              className="a11y-action"
              disabled={speechDisabled || !paused}
              onClick={speech.resume}
            >
              Continuar
            </button>
            <button
              type="button"
              className="a11y-action"
              disabled={speechDisabled || speech.status === "idle"}
              onClick={speech.stop}
            >
              Detener
            </button>
          </div>
          <ChoiceGroup
            legend="Velocidad de lectura"
            name={`${titleId}-rate`}
            options={RATE_OPTIONS}
            value={preferences.speechRate}
            onChange={(speechRate) => update({ speechRate })}
          />
          <p className="a11y-hint" role="status">
            {!speech.supported
              ? "Su navegador no ofrece lectura en voz alta."
              : !speech.hasVoice
                ? "No hay una voz local en español disponible en este dispositivo."
                : STATUS_TEXT[speech.status]}
          </p>
          <p className="a11y-hint">
            Es una ayuda de lectura del contenido de esta página; no sustituye a
            un lector de pantalla como NVDA o VoiceOver.
            {speech.voiceLabel && ` Voz: ${speech.voiceLabel}.`}
          </p>
        </section>

        <button type="button" className="a11y-reset" onClick={reset}>
          Restablecer preferencias
        </button>
      </div>
    </section>
  );
}

export default AccessibilityPanel;
