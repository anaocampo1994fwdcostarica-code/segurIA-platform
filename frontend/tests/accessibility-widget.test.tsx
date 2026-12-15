import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AccessibilityProvider } from "../src/accessibility/AccessibilityProvider";
import AccessibilityWidget from "../src/accessibility/AccessibilityWidget";
import { useAccessibility } from "../src/accessibility/useAccessibility";
import { PREFERENCES_STORAGE_KEY } from "../src/accessibility/types";
import HomePage from "../src/pages/public/HomePage";
import { installSpeechMock, makeVoice } from "./helpers/speechMock";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const html = document.documentElement;
const openButton = () =>
  screen.getByRole("button", { name: "Abrir menú de accesibilidad" });

function mockMatchMedia(matching: string[] = []) {
  const listeners = new Map<string, Set<() => void>>();
  const state = new Set(matching);
  window.matchMedia = jest.fn((query: string) => ({
    get matches() {
      return state.has(query);
    },
    media: query,
    addEventListener: (_: string, listener: () => void) => {
      if (!listeners.has(query)) listeners.set(query, new Set());
      listeners.get(query)?.add(listener);
    },
    removeEventListener: (_: string, listener: () => void) =>
      listeners.get(query)?.delete(listener),
  })) as unknown as typeof window.matchMedia;
  return {
    set(query: string, matches: boolean) {
      if (matches) state.add(query);
      else state.delete(query);
      listeners.get(query)?.forEach((listener) => listener());
    },
  };
}

function a11yAttributes(): string[] {
  return Array.from(html.attributes)
    .map((attribute) => attribute.name)
    .filter((name) => name.startsWith("data-a11y"));
}

async function openPanel(user = userEvent.setup()) {
  await user.click(openButton());
  return { user, dialog: screen.getByRole("dialog") };
}

function savedPreferences() {
  return JSON.parse(
    window.localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? "null",
  );
}

beforeEach(() => {
  window.localStorage.clear();
  mockMatchMedia();
});

afterEach(() => {
  Reflect.deleteProperty(window, "speechSynthesis");
  Reflect.deleteProperty(window, "SpeechSynthesisUtterance");
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("regresión de la landing con preferencias por defecto", () => {
  it("no añade atributos data-a11y-* ni estilos en <html>", () => {
    render(<HomePage />);
    expect(a11yAttributes()).toEqual([]);
    expect(html.style.fontSize).toBe("");
    expect(window.localStorage.getItem(PREFERENCES_STORAGE_KEY)).toBeNull();
  });

  it("conserva el enlace de salto y su destino enfocable", () => {
    render(<HomePage />);
    const skip = screen.getByRole("link", {
      name: "Saltar al contenido principal",
    });
    expect(skip).toHaveAttribute("href", "#contenido");
    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "contenido");
    expect(main).toHaveAttribute("tabindex", "-1");
    main.focus();
    expect(main).toHaveFocus();
  });

  it("limpia los atributos al desmontar", () => {
    window.localStorage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({ textSize: 150, theme: "dark" }),
    );
    const { unmount } = render(<HomePage />);
    expect(a11yAttributes().length).toBeGreaterThan(0);
    unmount();
    expect(a11yAttributes()).toEqual([]);
    expect(html.style.fontSize).toBe("");
  });
});

describe("botón y panel", () => {
  it("expone el botón flotante con semántica de diálogo", () => {
    render(<HomePage />);
    expect(openButton()).toHaveAttribute("aria-expanded", "false");
    expect(openButton()).toHaveAttribute("aria-controls");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("abre el panel, mueve el foco, vuelve al botón y cierra con Escape", async () => {
    render(<HomePage />);
    const { user, dialog } = await openPanel();
    expect(openButton()).toHaveAttribute("aria-expanded", "true");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveFocus();
    expect(
      within(dialog).getByRole("heading", { name: "Menú de accesibilidad" }),
    ).toBeInTheDocument();
    expect(document.querySelector(".home-page")).toHaveAttribute("inert");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(openButton()).toHaveFocus();
    expect(openButton()).toHaveAttribute("aria-expanded", "false");
    expect(document.querySelector(".home-page")).not.toHaveAttribute("inert");
  });

  it("cierra con el botón Cerrar y con el fondo", async () => {
    render(<HomePage />);
    const { user, dialog } = await openPanel();
    await user.click(
      within(dialog).getByRole("button", {
        name: "Cerrar menú de accesibilidad",
      }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(openButton()).toHaveFocus();
    await user.click(openButton());
    const backdrop = document.querySelector(".a11y-backdrop") as HTMLElement;
    fireEvent.click(backdrop);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(openButton());
    await user.click(openButton());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("atrapa el foco solo mientras está abierto", async () => {
    render(<HomePage />);
    const { user, dialog } = await openPanel();
    const reset = within(dialog).getByRole("button", {
      name: "Restablecer preferencias",
    });
    const close = within(dialog).getByRole("button", {
      name: "Cerrar menú de accesibilidad",
    });
    reset.focus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab({ shift: true });
    expect(reset).toHaveFocus();
    dialog.focus();
    await user.tab({ shift: true });
    expect(reset).toHaveFocus();
    await user.keyboard("{Escape}");
    // Fuera del panel el Tab vuelve a ser libre.
    await user.tab();
    expect(dialog).not.toContainElement(document.activeElement as HTMLElement);
  });
});

describe("tamaño de texto", () => {
  it("escala <html>, anuncia el valor y persiste", async () => {
    render(<HomePage />);
    const { user, dialog } = await openPanel();
    const bigger = within(dialog).getByRole("button", {
      name: "Aumentar tamaño del texto",
    });
    const smaller = within(dialog).getByRole("button", {
      name: "Reducir tamaño del texto",
    });
    expect(smaller).toBeDisabled();
    await user.click(bigger);
    expect(html.style.fontSize).toBe("125%");
    expect(html).toHaveAttribute("data-a11y-text-size", "125");
    expect(dialog.querySelector("output")).toHaveTextContent(
      "Tamaño de texto: 125 %",
    );
    expect(savedPreferences().textSize).toBe(125);
    for (let i = 0; i < 3; i += 1) await user.click(bigger);
    expect(html.style.fontSize).toBe("200%");
    expect(bigger).toBeDisabled();
    await user.click(smaller);
    expect(html.style.fontSize).toBe("175%");
  });

  it("calcula el ajuste responsivo (data-a11y-fit) con el texto ampliado", async () => {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 1000,
    });
    jest.spyOn(window, "getComputedStyle").mockReturnValue({
      fontSize: "32px",
    } as CSSStyleDeclaration);
    window.localStorage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({ textSize: 200 }),
    );
    render(<HomePage />);
    expect(html.getAttribute("data-a11y-fit")).toBe("lg md sm");
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 1400,
    });
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(html.getAttribute("data-a11y-fit")).toBe("lg md");
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 2400,
    });
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(html).not.toHaveAttribute("data-a11y-fit");
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 1024,
    });
  });
});

describe("tema, contraste, color, enlaces y espaciado", () => {
  it("ofrece solo Claro y Oscuro (con iconos) y no sigue prefers-color-scheme", async () => {
    const media = mockMatchMedia();
    media.set("(prefers-color-scheme: dark)", true);
    render(<HomePage />);
    const { user, dialog } = await openPanel();
    const themeRadios = within(
      within(dialog).getByRole("group", { name: "Tema" }),
    ).getAllByRole("radio");
    expect(
      themeRadios.map((radio) => radio.closest("label")?.textContent),
    ).toEqual([
      expect.stringContaining("Claro"),
      expect.stringContaining("Oscuro"),
    ]);
    expect(within(dialog).queryByRole("radio", { name: /Sistema/ })).toBeNull();
    expect(dialog.textContent).not.toMatch(/Sistema|sigue la preferencia/);
    expect(dialog.querySelectorAll(".a11y-choice__icon")).toHaveLength(2);
    // Claro es el valor por defecto aunque el dispositivo prefiera oscuro.
    expect(html).not.toHaveAttribute("data-a11y-theme");
    expect(within(dialog).getByRole("radio", { name: /Claro/ })).toBeChecked();
    await user.click(within(dialog).getByRole("radio", { name: /Oscuro/ }));
    expect(html).toHaveAttribute("data-a11y-theme", "dark");
    await user.click(within(dialog).getByRole("radio", { name: /Claro/ }));
    expect(html).not.toHaveAttribute("data-a11y-theme");
    act(() => media.set("(prefers-color-scheme: dark)", true));
    expect(html).not.toHaveAttribute("data-a11y-theme");
  });

  it("una preferencia antigua con tema 'system' se recupera como Claro y se reescribe", () => {
    window.localStorage.setItem(
      "seguria:a11y-preferences:v1",
      JSON.stringify({ textSize: 150, theme: "system" }),
    );
    render(<HomePage />);
    expect(html).not.toHaveAttribute("data-a11y-theme");
    expect(html).toHaveAttribute("data-a11y-fit");
    expect(savedPreferences()).toMatchObject({ textSize: 150, theme: "light" });
  });

  it("el alto contraste es independiente y combina con el tema", async () => {
    render(<HomePage />);
    const { user, dialog } = await openPanel();
    const toggle = within(dialog).getByRole("button", {
      name: /Alto contraste/,
    });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(toggle).toHaveTextContent("Desactivado");
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(toggle).toHaveTextContent("✓ Activado");
    expect(html).toHaveAttribute("data-a11y-contrast", "high");
    expect(html).not.toHaveAttribute("data-a11y-theme");
    await user.click(within(dialog).getByRole("radio", { name: /Oscuro/ }));
    expect(html).toHaveAttribute("data-a11y-contrast", "high");
    expect(html).toHaveAttribute("data-a11y-theme", "dark");
    await user.click(toggle);
    expect(html).not.toHaveAttribute("data-a11y-contrast");
  });

  it("aplica cada modo de adaptación de color y avisa de sus límites", async () => {
    render(<HomePage />);
    const { user, dialog } = await openPanel();
    expect(dialog).toHaveTextContent(/No corrige la visión/);
    for (const [name, value] of [
      ["Protanopia", "protanopia"],
      ["Deuteranopia", "deuteranopia"],
      ["Tritanopia", "tritanopia"],
      ["Escala de grises", "grayscale"],
    ] as const) {
      await user.click(within(dialog).getByRole("radio", { name }));
      expect(html).toHaveAttribute("data-a11y-color-vision", value);
    }
    await user.click(within(dialog).getByRole("radio", { name: "Original" }));
    expect(html).not.toHaveAttribute("data-a11y-color-vision");
  });

  it("resalta enlaces y aplica el espaciado de texto", async () => {
    render(<HomePage />);
    const { user, dialog } = await openPanel();
    await user.click(
      within(dialog).getByRole("button", { name: /Resaltar enlaces/ }),
    );
    await user.click(
      within(dialog).getByRole("button", { name: /Espaciado de texto/ }),
    );
    expect(html).toHaveAttribute("data-a11y-links", "highlight");
    expect(html).toHaveAttribute("data-a11y-spacing", "wide");
    await user.click(
      within(dialog).getByRole("button", { name: /Resaltar enlaces/ }),
    );
    expect(html).not.toHaveAttribute("data-a11y-links");
  });
});

describe("detener animaciones y carrusel", () => {
  const heading = () => screen.getByRole("heading", { level: 1 });

  it("sin preferencias el carrusel avanza; con la preferencia se pausa", async () => {
    jest.useFakeTimers();
    render(<HomePage />);
    const first = heading().textContent;
    act(() => {
      jest.advanceTimersByTime(6000);
    });
    expect(heading().textContent).not.toBe(first);
    fireEvent.click(openButton());
    fireEvent.click(
      screen.getByRole("button", { name: /Detener animaciones/ }),
    );
    expect(html).toHaveAttribute("data-a11y-motion", "reduced");
    const paused = heading().textContent;
    act(() => {
      jest.advanceTimersByTime(30000);
    });
    expect(heading().textContent).toBe(paused);
    expect(
      screen.getByRole("button", { name: "Reanudar imágenes" }),
    ).toBeInTheDocument();
  });

  it("el botón propio del carrusel se sincroniza con la preferencia", async () => {
    window.localStorage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({ motion: "reduced" }),
    );
    const user = userEvent.setup();
    render(<HomePage />);
    await user.click(screen.getByRole("button", { name: "Reanudar imágenes" }));
    expect(html).not.toHaveAttribute("data-a11y-motion");
    expect(
      screen.getByRole("button", { name: "Pausar imágenes" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Pausar imágenes" }));
    expect(
      screen.getByRole("button", { name: "Reanudar imágenes" }),
    ).toBeInTheDocument();
    expect(html).not.toHaveAttribute("data-a11y-motion");
  });

  it("respeta prefers-reduced-motion por defecto", () => {
    mockMatchMedia(["(prefers-reduced-motion: reduce)"]);
    render(<HomePage />);
    expect(
      screen.queryByRole("button", { name: /imágenes/ }),
    ).not.toBeInTheDocument();
  });

  it("el carrusel funciona sin proveedor de accesibilidad", async () => {
    const { default: Carousel } =
      await import("../src/components/public/PublicHeroCarousel");
    render(<Carousel />);
    await userEvent.click(
      screen.getByRole("button", { name: "Pausar imágenes" }),
    );
    expect(
      screen.getByRole("button", { name: "Reanudar imágenes" }),
    ).toBeInTheDocument();
  });
});

describe("persistencia y restablecer", () => {
  it("aplica al cargar las preferencias guardadas", () => {
    window.localStorage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({
        textSize: 150,
        theme: "dark",
        highContrast: true,
        colorVision: "tritanopia",
        highlightLinks: true,
        textSpacing: true,
        motion: "reduced",
      }),
    );
    render(<HomePage />);
    expect(html.style.fontSize).toBe("150%");
    expect(a11yAttributes().sort()).toEqual(
      [
        "data-a11y-color-vision",
        "data-a11y-contrast",
        "data-a11y-fit",
        "data-a11y-links",
        "data-a11y-motion",
        "data-a11y-spacing",
        "data-a11y-text-size",
        "data-a11y-theme",
      ].sort(),
    );
  });

  it("ignora almacenamiento inválido o corrupto", () => {
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, "{roto");
    const { unmount } = render(<HomePage />);
    expect(a11yAttributes()).toEqual([]);
    unmount();
    window.localStorage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({ textSize: 5000, theme: "x" }),
    );
    render(<HomePage />);
    expect(a11yAttributes()).toEqual([]);
  });

  it("funciona aunque localStorage no esté disponible", async () => {
    jest.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("bloqueado", "SecurityError");
    });
    render(<HomePage />);
    const { user, dialog } = await openPanel();
    await user.click(
      within(dialog).getByRole("button", { name: "Aumentar tamaño del texto" }),
    );
    expect(html.style.fontSize).toBe("125%");
  });

  it("restablece valores, limpia la persistencia y detiene la voz", async () => {
    const mock = installSpeechMock([makeVoice("Voz CR", "es-CR")]);
    window.localStorage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({ textSize: 175, theme: "dark" }),
    );
    render(<HomePage />);
    const { user, dialog } = await openPanel();
    await user.click(
      within(dialog).getByRole("button", { name: "Reproducir" }),
    );
    expect(mock.spoken.length).toBe(1);
    mock.synth.cancel.mockClear();
    await user.click(
      within(dialog).getByRole("button", { name: "Restablecer preferencias" }),
    );
    expect(mock.synth.cancel).toHaveBeenCalled();
    expect(a11yAttributes()).toEqual([]);
    expect(html.style.fontSize).toBe("");
    expect(window.localStorage.getItem(PREFERENCES_STORAGE_KEY)).toBeNull();
    expect(within(dialog).getByText("Lectura detenida.")).toBeInTheDocument();
  });
});

describe("lectura en voz alta", () => {
  function Page() {
    return (
      <AccessibilityProvider>
        <main>
          <h1>Título de prueba</h1>
          <p>Contenido visible de la página.</p>
          <p aria-hidden="true">Oculto para tecnologías de apoyo</p>
          <form>
            <input
              type="password"
              defaultValue="clave-secreta"
              aria-label="Clave"
            />
          </form>
        </main>
        <AccessibilityWidget />
      </AccessibilityProvider>
    );
  }

  it("reproduce, pausa, continúa y detiene con estado anunciado", async () => {
    const mock = installSpeechMock([
      makeVoice("Voz ES", "es-ES"),
      makeVoice("Voz CR", "es-CR"),
      makeVoice("Remota", "es-CR", false),
    ]);
    const user = userEvent.setup();
    render(<Page />);
    const { dialog } = await openPanel(user);
    const play = within(dialog).getByRole("button", { name: "Reproducir" });
    const pause = within(dialog).getByRole("button", { name: "Pausar" });
    const resume = within(dialog).getByRole("button", { name: "Continuar" });
    const stop = within(dialog).getByRole("button", { name: "Detener" });
    expect(mock.spoken).toHaveLength(0);
    expect(pause).toBeDisabled();
    expect(dialog).toHaveTextContent("Voz: Voz CR (es-CR)");

    await user.click(play);
    expect(mock.spoken).toHaveLength(1);
    expect(mock.spoken[0]?.text).toContain("Título de prueba");
    mock.finishCurrent();
    const allText = mock.spoken.map((u) => u.text).join(" ");
    expect(allText).toContain("Contenido visible");
    expect(allText).not.toContain("clave-secreta");
    expect(allText).not.toContain("Oculto");
    expect(allText).not.toContain("Menú de accesibilidad");
    expect(screen.getByText("Lectura en curso.")).toHaveAttribute(
      "role",
      "status",
    );

    await user.click(pause);
    expect(screen.getByText("Lectura en pausa.")).toBeInTheDocument();
    await user.click(resume);
    expect(screen.getByText("Lectura en curso.")).toBeInTheDocument();
    await user.click(stop);
    expect(screen.getByText("Lectura detenida.")).toBeInTheDocument();
    expect(mock.synth.cancel).toHaveBeenCalled();
  });

  it("aplica la velocidad elegida y la persiste", async () => {
    const mock = installSpeechMock([makeVoice("Voz CR", "es-CR")]);
    const user = userEvent.setup();
    render(<Page />);
    const { dialog } = await openPanel(user);
    await user.click(within(dialog).getByRole("radio", { name: /Rápida/ }));
    await user.click(
      within(dialog).getByRole("button", { name: "Reproducir" }),
    );
    expect(mock.spoken[0]?.rate).toBe(1.25);
    expect(savedPreferences().speechRate).toBe(1.25);
  });

  it("avisa y deshabilita los controles sin soporte de síntesis", async () => {
    render(<Page />);
    const { dialog } = await openPanel();
    expect(
      within(dialog).getByText("Su navegador no ofrece lectura en voz alta."),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Reproducir" }),
    ).toBeDisabled();
    expect(dialog).toHaveTextContent(/no sustituye a un lector de pantalla/);
  });

  it("avisa si no hay voz local en español y reacciona a voiceschanged", async () => {
    const mock = installSpeechMock([makeVoice("Remota", "es-CR", false)]);
    render(<Page />);
    const { dialog } = await openPanel();
    expect(dialog).toHaveTextContent(
      "No hay una voz local en español disponible",
    );
    expect(
      within(dialog).getByRole("button", { name: "Reproducir" }),
    ).toBeDisabled();
    act(() => mock.setVoices([makeVoice("Voz MX", "es-MX")]));
    expect(
      within(dialog).getByRole("button", { name: "Reproducir" }),
    ).toBeEnabled();
  });

  it("cancela la lectura al desmontar y en pagehide/beforeunload", async () => {
    const mock = installSpeechMock([makeVoice("Voz CR", "es-CR")]);
    const user = userEvent.setup();
    const { unmount } = render(<Page />);
    const { dialog } = await openPanel(user);
    await user.click(
      within(dialog).getByRole("button", { name: "Reproducir" }),
    );
    mock.synth.cancel.mockClear();
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(mock.synth.cancel).toHaveBeenCalledTimes(1);
    act(() => {
      window.dispatchEvent(new Event("beforeunload"));
    });
    expect(mock.synth.cancel).toHaveBeenCalledTimes(2);
    unmount();
    expect(mock.synth.cancel).toHaveBeenCalledTimes(3);
    expect(mock.listenerCount()).toBe(0);
  });
});

describe("useAccessibility", () => {
  it("exige un proveedor", () => {
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    function Probe() {
      useAccessibility();
      return null;
    }
    expect(() => render(<Probe />)).toThrow(/AccessibilityProvider/);
    spy.mockRestore();
  });
});
