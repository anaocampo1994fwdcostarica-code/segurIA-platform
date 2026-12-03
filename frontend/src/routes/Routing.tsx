// Mapa de rutas de SegurIA.
// Los tres portales están preparados pero bloqueados: no son módulos implementados.
import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import PrivateRoutes from "./PrivateRoutes";
import SystemStatusPage from "../pages/public/SystemStatusPage";
import NotFoundPage from "../pages/public/NotFoundPage";
import HomePage from "../pages/public/HomePage";
import InsuranceInformationPage from "../pages/public/InsuranceInformationPage";
import BusinessSolutionsPage from "../pages/public/BusinessSolutionsPage";
import AuthPreviewPage from "../pages/AuthPreviewPage";
import RegistrationPage from "../pages/public/RegistrationPage";
import EmailVerificationPage from "../pages/public/EmailVerificationPage";

const DesignSystemPage = import.meta.env.DEV
  ? lazy(() => import("../pages/DesignSystemPage"))
  : null;

function Routing() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Área pública. Temporal: diagnóstico técnico (no es la página de inicio definitiva). */}
        <Route path="/" element={<HomePage />} />
        <Route path="/system-status" element={<SystemStatusPage />} />
        <Route path="/seguros/:slug" element={<InsuranceInformationPage />} />
        <Route
          path="/soluciones-empresariales"
          element={<BusinessSolutionsPage />}
        />
        <Route path="/registro" element={<RegistrationPage />} />
        <Route path="/verificar-correo" element={<EmailVerificationPage />} />

        {import.meta.env.DEV && DesignSystemPage && (
          <Route
            path="/design-system"
            element={
              <Suspense fallback={<p>Cargando sistema de diseño…</p>}>
                <DesignSystemPage />
              </Suspense>
            }
          />
        )}
        {import.meta.env.DEV && (
          <Route path="/auth-preview" element={<AuthPreviewPage />} />
        )}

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
