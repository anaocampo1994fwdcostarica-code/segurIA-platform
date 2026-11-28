// Mapa de rutas de SegurIA.
// Los tres portales están preparados pero bloqueados: no son módulos implementados.
import { BrowserRouter, Route, Routes } from "react-router-dom";
import PrivateRoutes from "./PrivateRoutes";
import SystemStatusPage from "../pages/public/SystemStatusPage";
import NotFoundPage from "../pages/public/NotFoundPage";

function Routing() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Área pública. Temporal: diagnóstico técnico (no es la página de inicio definitiva). */}
        <Route path="/" element={<SystemStatusPage />} />

        {/* Portales privados (bloqueados hasta implementar autenticación). */}
        <Route
          path="/asegurado/*"
          element={<PrivateRoutes roles={["insured"]} />}
        />
        <Route
          path="/aseguradora/*"
          element={<PrivateRoutes roles={["insurer_manager"]} />}
        />
        <Route
          path="/admin/*"
          element={<PrivateRoutes roles={["platform_admin"]} />}
        />

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}

export default Routing;
