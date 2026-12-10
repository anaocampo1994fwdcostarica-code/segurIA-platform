import {
  filterProviders,
  provinceOf,
} from "../src/components/private/providerDirectory";
import type { AssistanceProvider } from "../src/services/assistanceService";

const first = {
  id: "p1",
  organizationId: "org1",
  organizationName: "Aseguradora Altura",
  name: "Clínica Horizonte",
  category: "Clínica",
  specialty: "Medicina general",
  location: "San José",
  serviceArea: "San José",
  services: ["Consulta general"],
} as AssistanceProvider;
const second = {
  ...first,
  id: "p2",
  organizationId: "org2",
  organizationName: "Aseguradora Brisanova",
  name: "Taller Ruta Clara",
  category: "Taller",
  specialty: "Mecánica",
  location: "Limón",
  services: ["Reparación"],
};
const catalog = ["San José", "Limón"];
const empty = {
  name: "",
  organization: "",
  province: "",
  category: "",
  specialty: "",
  service: "",
};

test.each([
  { name: "horizonte" },
  { organization: "org1" },
  { province: "San José" },
  { category: "Clínica" },
  { specialty: "Medicina general" },
  { service: "Consulta general" },
])("filtra los registros autorizados por %o", (filter) => {
  expect(
    filterProviders([first, second], { ...empty, ...filter }, catalog),
  ).toEqual([first]);
});
test("combina los seis filtros, admite vacíos y no inventa coincidencias", () => {
  expect(
    filterProviders(
      [first, second],
      {
        name: "horizonte",
        organization: "org1",
        province: "San José",
        category: "Clínica",
        specialty: "Medicina general",
        service: "Consulta general",
      },
      catalog,
    ),
  ).toEqual([first]);
  expect(filterProviders([first], { ...empty, organization: "org2" })).toEqual(
    [],
  );
  expect(filterProviders([], empty)).toEqual([]);
  expect(
    provinceOf({ ...first, location: "Ubicación pendiente" }, catalog),
  ).toBe("");
  expect(provinceOf(first, [])).toBe("");
});
