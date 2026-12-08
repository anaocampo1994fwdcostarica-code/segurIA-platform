// Permite que una consulta rechazada con AI_CONSENT_REQUIRED vuelva a mostrar la compuerta.
import { createContext } from "react";

export const ConsentRecheckContext = createContext<() => void>(() => undefined);
