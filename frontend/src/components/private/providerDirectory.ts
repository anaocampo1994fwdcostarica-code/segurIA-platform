import type { AssistanceProvider } from "../../services/assistanceService";

/** Las provincias vienen siempre del catálogo; sin catálogo no se deduce ninguna. */
export function provinceOf(
  provider: AssistanceProvider,
  provinces: readonly string[],
) {
  const location = provider.location?.trim() ?? "";
  return (
    provinces.find(
      (province) =>
        location === province ||
        location.startsWith(`${province},`) ||
        location.startsWith(`${province} · `),
    ) ?? ""
  );
}
export interface DirectoryFilters {
  name: string;
  category: string;
  organization: string;
  province: string;
  specialty: string;
  service: string;
}
export function filterProviders(
  providers: AssistanceProvider[],
  filters: DirectoryFilters,
  provinces: readonly string[] = [],
) {
  const query = filters.name.trim().toLocaleLowerCase("es-CR");
  return providers.filter((provider) => {
    const searchable =
      `${provider.name} ${provider.specialty ?? ""} ${provider.location ?? ""} ${provider.serviceArea ?? ""} ${provider.services.join(" ")}`.toLocaleLowerCase(
        "es-CR",
      );
    return (
      (!query || searchable.includes(query)) &&
      (!filters.category || provider.category === filters.category) &&
      (!filters.organization ||
        provider.organizationId === filters.organization) &&
      (!filters.province ||
        provinceOf(provider, provinces) === filters.province) &&
      (!filters.specialty || provider.specialty === filters.specialty) &&
      (!filters.service || provider.services.includes(filters.service))
    );
  });
}
