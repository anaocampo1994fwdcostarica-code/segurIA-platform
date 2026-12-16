// Vínculo explícito de la póliza con la aseguradora: consentimiento visible y revocación (datos sintéticos).
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PolicyInsurerLink from "../src/components/policies/PolicyInsurerLink";
import * as insurance from "../src/services/insuranceService";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/auth/useAuth", () => ({
  useAuth: () => ({
    authorized: (work: (token: string) => unknown) => work("token"),
  }),
}));
jest.mock("../src/services/insuranceService");

const api = jest.mocked(insurance);
const product = {
  id: "prod-1",
  organizationId: "org-1",
  organizationName: "Aseguradora Sintética",
  policyType: "medical",
  name: "Plan Sintético",
  isActive: true,
};
const unlinked = {
  id: "pol-1",
  policyType: "medical" as const,
  insurerName: null,
  insurerOrganizationId: null,
  productName: null,
};

beforeEach(() => {
  jest.clearAllMocks();
  api.listInsuranceProducts.mockResolvedValue({
    products: [
      product,
      { ...product, id: "prod-2", isActive: false },
      { ...product, id: "prod-3", policyType: "auto" },
    ],
  } as never);
  api.linkPolicyInsurer.mockResolvedValue({ policy: {} } as never);
  api.unlinkPolicyInsurer.mockResolvedValue({ policy: {} } as never);
});

test("muestra qué se comparte y no vincula sin elegir ni consentir", async () => {
  const user = userEvent.setup();
  const onChanged = jest.fn();
  render(<PolicyInsurerLink policy={unlinked} onChanged={onChanged} />);
  await user.click(
    screen.getByRole("button", { name: "Vincular con mi aseguradora" }),
  );
  expect(screen.getByText(/no recibe/i)).toBeInTheDocument();
  const confirm = screen.getByRole("button", { name: "Confirmar vínculo" });
  expect(confirm).toBeDisabled();
  await user.selectOptions(
    await screen.findByLabelText("Aseguradora y producto"),
    "prod-1",
  );
  expect(confirm).toBeDisabled();
  await user.click(screen.getByRole("checkbox"));
  expect(confirm).toBeEnabled();
  expect(screen.queryByRole("option", { name: /prod-2|inactiv/i })).toBeNull();
  expect(screen.getAllByRole("option")).toHaveLength(2);
  await user.click(confirm);
  await waitFor(() =>
    expect(api.linkPolicyInsurer).toHaveBeenCalledWith(
      "pol-1",
      { insurerOrganizationId: "org-1", insuranceProductId: "prod-1" },
      "token",
    ),
  );
  expect(onChanged).toHaveBeenCalled();
});

test("una póliza vinculada se puede desvincular", async () => {
  const user = userEvent.setup();
  const onChanged = jest.fn();
  render(
    <PolicyInsurerLink
      policy={{
        ...unlinked,
        insurerName: "Aseguradora Sintética",
        insurerOrganizationId: "org-1",
      }}
      onChanged={onChanged}
    />,
  );
  expect(screen.getByText(/Aseguradora Sintética/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Desvincular" }));
  await waitFor(() =>
    expect(api.unlinkPolicyInsurer).toHaveBeenCalledWith("pol-1", "token"),
  );
  expect(onChanged).toHaveBeenCalled();
  expect(api.listInsuranceProducts).not.toHaveBeenCalled();
});
