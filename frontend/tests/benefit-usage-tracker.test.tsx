// Seguimiento personal de un beneficio: lista, registra, corrige y elimina usos. Lo registrado
// por la persona no es un saldo oficial. Datos sintéticos; el servicio está simulado.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import BenefitUsageTracker from "../src/pages/private/BenefitUsageTracker";
import * as insurance from "../src/services/insuranceService";

const mockAuthHook = jest.fn();
jest.mock("../src/auth/useAuth", () => ({ useAuth: () => mockAuthHook() }));
jest.mock("../src/services/insuranceService");
jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const usage = (overrides: Partial<insurance.BenefitUsage> = {}) =>
  ({
    id: "usage-1",
    benefitId: "benefit-1",
    usedOn: "2026-12-01",
    quantity: "2",
    amountPaid: null,
    currency: null,
    provider: null,
    notes: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  }) as insurance.BenefitUsage;

const renderTracker = (unit: string | null = "sesiones") =>
  render(
    <BenefitUsageTracker
      policyId="policy-1"
      benefit={{ id: "benefit-1", unit }}
    />,
  );
const field = (label: string) => screen.getByLabelText(label);
const alertText = async (text: string) =>
  expect(await screen.findByRole("alert")).toHaveTextContent(text);

beforeEach(() => {
  jest.clearAllMocks();
  mockAuthHook.mockReturnValue({
    authorized: (operation: (token: string) => Promise<unknown>) =>
      operation("synthetic-token"),
  });
  jest.mocked(insurance.listBenefitUsages).mockResolvedValue({ usages: [] });
  jest
    .mocked(insurance.createBenefitUsage)
    .mockResolvedValue({ usage: usage() });
  jest
    .mocked(insurance.updateBenefitUsage)
    .mockResolvedValue({ usage: usage() });
  jest
    .mocked(insurance.deleteBenefitUsage)
    .mockResolvedValue(undefined as never);
  let sequence = 0;
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => `key-${++sequence}`,
  });
});

describe("lectura de usos", () => {
  test("sin usos no confirma consumo ni disponibilidad", async () => {
    renderTracker();
    expect(await screen.findByText(/Consumo no confirmado/)).toHaveTextContent(
      "Disponibilidad no confirmada",
    );
  });

  test("suma lo registrado con la unidad del beneficio y muestra monto y proveedor", async () => {
    jest.mocked(insurance.listBenefitUsages).mockResolvedValue({
      usages: [
        usage({
          quantity: "2",
          amountPaid: "5000",
          currency: "CRC",
          provider: "Clínica Sintética",
        }),
        usage({ id: "usage-2", quantity: "1" }),
      ],
    });
    renderTracker();
    expect(
      await screen.findByText(/3 sesiones registradas/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/5000 CRC · Clínica Sintética/),
    ).toBeInTheDocument();
  });

  test("sin unidad usa «unidades»", async () => {
    jest
      .mocked(insurance.listBenefitUsages)
      .mockResolvedValue({ usages: [usage()] });
    renderTracker(null);
    expect(
      await screen.findByText(/2 unidades registradas/),
    ).toBeInTheDocument();
  });

  test("si no puede cargar los usos avisa", async () => {
    jest
      .mocked(insurance.listBenefitUsages)
      .mockRejectedValue(new Error("synthetic"));
    renderTracker();
    await alertText("No pudimos cargar los usos registrados.");
  });
});

describe("registrar un uso", () => {
  test("envía solo los campos completados y con una clave de idempotencia", async () => {
    renderTracker();
    await screen.findByText(/Consumo no confirmado/);
    fireEvent.change(field("Fecha de utilización"), {
      target: { value: "2026-12-10" },
    });
    fireEvent.change(field("Cantidad utilizada"), { target: { value: "1.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar uso" }));
    await waitFor(() =>
      expect(insurance.createBenefitUsage).toHaveBeenCalledWith(
        "policy-1",
        "benefit-1",
        { usedOn: "2026-12-10", quantity: "1.5", clientKey: "key-1" },
        "synthetic-token",
      ),
    );
  });

  test("con monto muestra la moneda y envía monto, moneda, proveedor y observaciones", async () => {
    renderTracker();
    await screen.findByText(/Consumo no confirmado/);
    expect(screen.queryByLabelText("Moneda")).toBeNull();
    fireEvent.change(field("Monto pagado (opcional)"), {
      target: { value: "20" },
    });
    fireEvent.change(field("Moneda"), { target: { value: "USD" } });
    fireEvent.change(field("Proveedor (opcional)"), {
      target: { value: "Laboratorio" },
    });
    fireEvent.change(field("Observaciones (opcional)"), {
      target: { value: "Control" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Registrar uso" }));
    await waitFor(() =>
      expect(insurance.createBenefitUsage).toHaveBeenCalledWith(
        "policy-1",
        "benefit-1",
        expect.objectContaining({
          amountPaid: "20",
          currency: "USD",
          provider: "Laboratorio",
          notes: "Control",
        }),
        "synthetic-token",
      ),
    );
  });

  test("si falla avisa y reintenta con la misma clave para no duplicar el uso", async () => {
    jest
      .mocked(insurance.createBenefitUsage)
      .mockRejectedValueOnce(new Error("synthetic"));
    renderTracker();
    await screen.findByText(/Consumo no confirmado/);
    fireEvent.click(screen.getByRole("button", { name: "Registrar uso" }));
    await alertText("No pudimos guardar este uso.");
    fireEvent.click(screen.getByRole("button", { name: "Registrar uso" }));
    await waitFor(() =>
      expect(insurance.createBenefitUsage).toHaveBeenCalledTimes(2),
    );
    expect(
      jest.mocked(insurance.createBenefitUsage).mock.calls[0][2].clientKey,
    ).toBe(
      jest.mocked(insurance.createBenefitUsage).mock.calls[1][2].clientKey,
    );
  });
});

describe("corregir y eliminar", () => {
  const existing = usage({
    quantity: "2",
    amountPaid: "5000",
    currency: "USD",
    provider: "Clínica",
    notes: "Nota",
  });
  beforeEach(() => {
    jest
      .mocked(insurance.listBenefitUsages)
      .mockResolvedValue({ usages: [existing] });
  });

  test("corregir carga el uso en el formulario y guarda la corrección", async () => {
    renderTracker();
    fireEvent.click(await screen.findByRole("button", { name: "Corregir" }));
    expect(
      screen.getByRole("heading", { name: "Corregir uso registrado" }),
    ).toBeInTheDocument();
    expect(field("Cantidad utilizada")).toHaveValue(2);
    expect(field("Moneda")).toHaveValue("USD");
    expect(field("Proveedor (opcional)")).toHaveValue("Clínica");
    fireEvent.change(field("Cantidad utilizada"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar corrección" }));
    await waitFor(() =>
      expect(insurance.updateBenefitUsage).toHaveBeenCalledWith(
        "policy-1",
        "benefit-1",
        "usage-1",
        expect.objectContaining({
          quantity: "3",
          amountPaid: "5000",
          currency: "USD",
        }),
        "synthetic-token",
      ),
    );
    expect(insurance.createBenefitUsage).not.toHaveBeenCalled();
    expect(
      await screen.findByRole("heading", { name: "Registrar utilización" }),
    ).toBeInTheDocument();
  });

  test("cancelar vuelve al formulario de registro sin guardar", async () => {
    renderTracker();
    fireEvent.click(await screen.findByRole("button", { name: "Corregir" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(
      screen.getByRole("heading", { name: "Registrar utilización" }),
    ).toBeInTheDocument();
    expect(insurance.updateBenefitUsage).not.toHaveBeenCalled();
  });

  test("eliminar borra el uso, recarga y, si se estaba corrigiendo, limpia el formulario", async () => {
    renderTracker();
    fireEvent.click(await screen.findByRole("button", { name: "Corregir" }));
    fireEvent.click(screen.getByRole("button", { name: "Eliminar" }));
    await waitFor(() =>
      expect(insurance.deleteBenefitUsage).toHaveBeenCalledWith(
        "policy-1",
        "benefit-1",
        "usage-1",
        "synthetic-token",
      ),
    );
    expect(
      await screen.findByRole("heading", { name: "Registrar utilización" }),
    ).toBeInTheDocument();
    expect(insurance.listBenefitUsages).toHaveBeenCalledTimes(2);
  });

  test("si eliminar falla avisa y conserva el uso", async () => {
    jest
      .mocked(insurance.deleteBenefitUsage)
      .mockRejectedValue(new Error("synthetic"));
    renderTracker();
    fireEvent.click(await screen.findByRole("button", { name: "Eliminar" }));
    await alertText("No pudimos eliminar este uso.");
    expect(screen.getByText(/2 sesiones registradas/)).toBeInTheDocument();
  });
});
