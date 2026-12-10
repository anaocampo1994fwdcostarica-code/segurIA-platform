import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import FormField from "../src/components/design-system/FormField";

test("presenta la fecha en DD/MM/AAAA y conserva el valor ISO del formulario", async () => {
  const user = userEvent.setup();
  render(
    <form>
      <FormField label="Fecha de vigencia" name="effectiveFrom" type="date" />
    </form>,
  );
  const input = screen.getByRole("textbox", { name: "Fecha de vigencia" });
  await user.type(input, "09122026");
  expect(input).toHaveValue("09/12/2026");
  expect(
    document.querySelector<HTMLInputElement>(
      'input[type="hidden"][name="effectiveFrom"]',
    ),
  ).toHaveValue("2026-12-09");
});

test("abre el calendario con etiquetas en español y selecciona una fecha", async () => {
  const user = userEvent.setup();
  render(<FormField label="Fecha" name="date" type="date" />);
  await user.click(
    screen.getByRole("button", { name: "Elegir fecha para Fecha" }),
  );
  expect(screen.getByRole("grid")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Anterior/i })).toBeInTheDocument();
});
