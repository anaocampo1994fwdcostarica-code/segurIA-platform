import {
  formatDate,
  formatDateTime,
  formatMoney,
  localIsoDate,
} from "../src/utils/format";

// es-CR separa miles y moneda con espacios no separables.
const plain = (text: string) => text.replace(/\s/g, " ");

describe("fechas", () => {
  it("reordena una fecha sin hora sin correrla de día", () => {
    expect(formatDate("2026-01-01")).toBe("01/01/2026");
    expect(formatDateTime("2026-12-31")).toBe("31/12/2026");
  });

  it("muestra DD/MM/AAAA con hora en la zona indicada", () => {
    const options = { timeZone: "America/Costa_Rica" };
    expect(formatDate("2026-12-07T03:30:00Z", options)).toBe("06/12/2026");
    expect(plain(formatDateTime("2026-12-07T03:30:05Z", options))).toBe(
      "06/12/2026 9:30 p. m.",
    );
    expect(
      plain(
        formatDateTime("2026-12-07T03:30:05Z", { ...options, seconds: true }),
      ),
    ).toBe("06/12/2026 9:30:05 p. m.");
  });

  it("no rompe la pantalla con un valor ilegible", () => {
    expect(formatDate("sin fecha")).toBe("sin fecha");
    expect(formatDateTime("")).toBe("");
  });

  it("calcula «hoy» con el calendario local, no con UTC", () => {
    expect(localIsoDate(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});

describe("importes", () => {
  it("distingue colones y dólares con formato de Costa Rica", () => {
    expect(plain(formatMoney("150000.5", "CRC"))).toBe("₡150 000,50");
    expect(plain(formatMoney("1250.00", "USD"))).toBe("USD 1 250,00");
    expect(plain(formatMoney(2500, "CRC"))).toBe("₡2 500,00");
  });

  it("conserva la precisión y los seis decimales del gasto de IA", () => {
    expect(plain(formatMoney("0.000125", "USD"))).toBe("USD 0,000125");
    expect(plain(formatMoney("123456789012345.67", "CRC"))).toBe(
      "₡123 456 789 012 345,67",
    );
  });

  it("no inventa moneda ni cifra cuando faltan", () => {
    expect(plain(formatMoney("1000", null))).toBe("1 000,00");
    expect(formatMoney("no disponible", "CRC")).toBe("CRC no disponible");
  });
});
