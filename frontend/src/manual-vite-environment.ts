export interface ManualViteEnvironment {
  VITE_API_URL?: string;
  VITE_APP_ENV?: string;
}

export function assertManualViteEnvironment(
  environment: ManualViteEnvironment,
): void {
  if ((environment.VITE_APP_ENV ?? "").trim() !== "manual") {
    throw new Error("El modo manual requiere VITE_APP_ENV=manual.");
  }
  if ((environment.VITE_API_URL ?? "").trim() !== "") {
    throw new Error(
      "El modo manual requiere VITE_API_URL vacía para usar el proxy local.",
    );
  }
}
