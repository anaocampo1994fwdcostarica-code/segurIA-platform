import {
  SpeechReader,
  collectReadableText,
  isSpeechSupported,
  selectVoice,
  splitIntoChunks,
  type SpeechStatus,
} from "../src/accessibility/speech";
import { installSpeechMock, makeVoice } from "./helpers/speechMock";

describe("selectVoice", () => {
  it("prioriza es-CR, luego es-419/es-MX y luego cualquier es-*", () => {
    const es = makeVoice("España", "es-ES");
    const mx = makeVoice("México", "es_MX");
    const cr = makeVoice("Costa Rica", "es-CR");
    const latam = makeVoice("Latam", "es-419");
    expect(selectVoice([es, mx, cr])?.name).toBe("Costa Rica");
    expect(selectVoice([es, mx, latam])?.name).toBe("Latam");
    expect(selectVoice([es, mx])?.name).toBe("México");
    expect(selectVoice([es])?.name).toBe("España");
  });

  it("excluye voces remotas y de otros idiomas", () => {
    const remote = makeVoice("Remota", "es-CR", false);
    const english = makeVoice("Inglés", "en-US");
    expect(selectVoice([remote, english])).toBeNull();
    expect(selectVoice([])).toBeNull();
  });
});

describe("splitIntoChunks", () => {
  it("agrupa frases cortas y divide las largas sin perder texto", () => {
    expect(splitIntoChunks("Hola. Adiós.")).toEqual(["Hola. Adiós."]);
    const long = Array.from({ length: 80 }, (_, i) => `palabra${i}`).join(" ");
    const chunks = splitIntoChunks(long, 100);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.length <= 100)).toBe(true);
    expect(chunks.join(" ")).toBe(long);
    const sentences = splitIntoChunks("Uno dos tres. Cuatro cinco seis.", 15);
    expect(sentences).toEqual(["Uno dos tres.", "Cuatro cinco", "seis."]);
  });
});

describe("collectReadableText", () => {
  it("excluye lo oculto, decorativo, formularios, contraseñas y duplicados", () => {
    document.body.innerHTML = `
      <main>
        <h1>Título principal</h1>
        <p>Párrafo visible con <strong>énfasis</strong>.</p>
        <p hidden>Texto hidden</p>
        <p aria-hidden="true">Texto aria-hidden</p>
        <p style="display:none">Texto display none</p>
        <p data-a11y-skip-read="">Texto omitido</p>
        <svg><text>Dibujo decorativo</text></svg>
        <img src="x.png" alt="" />
        <img src="y.png" alt="Descripción de imagen" />
        <form><label>Clave</label><input type="password" value="secreto123" /></form>
        <input type="text" value="dato personal" />
        <textarea>nota privada</textarea>
        <p>Párrafo repetido</p>
        <p>Párrafo repetido</p>
        <div class="a11y-widget">Menú propio</div>
      </main>`;
    const widget = document.querySelector(".a11y-widget");
    const blocks = collectReadableText(
      Array.from(document.querySelectorAll("main")),
      widget,
    );
    expect(blocks).toEqual([
      "Título principal",
      "Párrafo visible con énfasis.",
      "Descripción de imagen",
      "Párrafo repetido",
    ]);
    const joined = blocks.join(" ");
    for (const forbidden of ["secreto123", "dato personal", "nota privada"]) {
      expect(joined).not.toContain(forbidden);
    }
  });
});

describe("SpeechReader", () => {
  let mock: ReturnType<typeof installSpeechMock>;
  let statuses: SpeechStatus[];
  let reader: SpeechReader;

  beforeEach(() => {
    mock = installSpeechMock([makeVoice("Voz CR", "es-CR")]);
    statuses = [];
    reader = new SpeechReader({
      onStatusChange: (status) => statuses.push(status),
    });
    reader.setVoice(selectVoice(window.speechSynthesis.getVoices()));
  });
  afterEach(() => mock.restore());

  it("detecta si la API existe", () => {
    expect(isSpeechSupported()).toBe(true);
    mock.restore();
    expect(isSpeechSupported()).toBe(false);
  });

  it("reproduce fragmentos en cola con la voz, el idioma y la velocidad elegidos", () => {
    reader.setRate(1.25);
    reader.play(["Uno.", "Dos."]);
    expect(mock.spoken).toHaveLength(1);
    expect(mock.spoken[0]).toMatchObject({ text: "Uno.", rate: 1.25 });
    expect(mock.spoken[0]?.voice?.name).toBe("Voz CR");
    expect(mock.spoken[0]?.lang).toBe("es-CR");
    mock.finishCurrent();
    expect(mock.spoken.map((u) => u.text)).toEqual(["Uno.", "Dos."]);
    mock.finishCurrent();
    expect(reader.getStatus()).toBe("idle");
    expect(statuses).toEqual(["playing", "idle"]);
  });

  it("pausa, continúa y detiene", () => {
    reader.pause();
    expect(mock.synth.pause).not.toHaveBeenCalled();
    reader.play(["Uno.", "Dos."]);
    reader.pause();
    expect(reader.getStatus()).toBe("paused");
    expect(mock.synth.pause).toHaveBeenCalled();
    reader.resume();
    expect(reader.getStatus()).toBe("playing");
    expect(mock.synth.resume).toHaveBeenCalled();
    reader.stop();
    expect(reader.getStatus()).toBe("idle");
    expect(mock.synth.cancel).toHaveBeenCalled();
    mock.finishCurrent();
    expect(mock.spoken).toHaveLength(1);
    reader.resume();
    expect(reader.getStatus()).toBe("idle");
  });

  it("reinicia o detiene desde la pausa sin dejar el motor pausado", () => {
    reader.play(["Uno."]);
    reader.pause();
    expect(window.speechSynthesis.paused).toBe(true);
    reader.play(["Dos."]);
    expect(window.speechSynthesis.paused).toBe(false);
    expect(mock.spoken[mock.spoken.length - 1]?.text).toBe("Dos.");
    reader.pause();
    reader.stop();
    expect(window.speechSynthesis.paused).toBe(false);
  });

  it("vuelve a reposo ante un error de síntesis", () => {
    reader.play(["Uno.", "Dos."]);
    mock.failCurrent();
    expect(reader.getStatus()).toBe("idle");
    expect(mock.spoken).toHaveLength(1);
  });

  it("ignora eventos de un fragmento cancelado", () => {
    reader.play(["Uno.", "Dos."]);
    const first = mock.spoken[0];
    reader.play(["Tres."]);
    first?.onend?.(new Event("end") as SpeechSynthesisEvent);
    expect(mock.spoken.map((u) => u.text)).toEqual(["Uno.", "Tres."]);
  });

  it("no reproduce sin voz o sin texto", () => {
    reader.play([]);
    expect(reader.getStatus()).toBe("idle");
    reader.setVoice(null);
    reader.play(["Hola."]);
    expect(mock.spoken).toHaveLength(0);
  });
});
