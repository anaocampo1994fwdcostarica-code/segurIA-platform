// Mapa de rutas de SegurIA.
// Tarea 1.6: los tres portales exigen sesión (RequireAuth) y rol (RequireRole). Es navegación:
// la autorización real la decide siempre el backend.
import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import SystemStatusPage from "../pages/public/SystemStatusPage";
import NotFoundPage from "../pages/public/NotFoundPage";
import HomePage from "../pages/public/HomePage";
import InsuranceInformationPage from "../pages/public/InsuranceInformationPage";
import BusinessSolutionsPage from "../pages/public/BusinessSolutionsPage";
import AuthPreviewPage from "../pages/AuthPreviewPage";
import RegistrationPage from "../pages/public/RegistrationPage";
import EmailVerificationPage from "../pages/public/EmailVerificationPage";
import { AuthProvider } from "../auth/AuthContext";
import RequireAuth from "../auth/RequireAuth";
import RequireRole, { RoleHomeRedirect } from "../auth/RequireRole";
import PrivateLayout from "../components/private/PrivateLayout";
import LoginPage from "../pages/auth/LoginPage";
import RecoverPasswordPage from "../pages/auth/RecoverPasswordPage";
import ResetPasswordPage from "../pages/auth/ResetPasswordPage";
import MyAccountPage from "../pages/auth/MyAccountPage";
import DeleteAccountPage from "../pages/private/DeleteAccountPage";
import AccountDeletedPage from "../pages/public/AccountDeletedPage";
import PrivacyCenterPage from "../pages/private/PrivacyCenterPage";
import { PoliciesPage, PolicyDetailPage } from "../pages/private/PoliciesPage";
import DocumentsPage from "../pages/private/DocumentsPage";
import InsuranceProductsPage from "../pages/private/InsuranceProductsPage";
import PolicyAnalysisPage from "../pages/private/PolicyAnalysisPage";
import CopilotPage from "../pages/private/CopilotPage";
import AgentsPage from "../pages/private/AgentsPage";
import KnowledgePage from "../pages/private/KnowledgePage";
import KnowledgeAdminPage from "../pages/private/KnowledgeAdminPage";
import ClaimsPage from "../pages/private/ClaimsPage";
import FinancePage from "../pages/private/FinancePage";
import InsuredDashboardPage from "../pages/private/InsuredDashboardPage";
import AssistancePage from "../pages/private/AssistancePage";
import BusinessDashboardPage from "../pages/private/BusinessDashboardPage";
import PlatformAdminPage from "../pages/private/PlatformAdminPage";
import NotificationsPage from "../pages/private/NotificationsPage";

const DesignSystemPage = import.meta.env.DEV
  ? lazy(() => import("../pages/DesignSystemPage"))
  : null;

function Routing() {
  return (
    <BrowserRouter>
      <AuthProvider>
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
          <Route path="/iniciar-sesion" element={<LoginPage />} />
          <Route
            path="/recuperar-contrasena"
            element={<RecoverPasswordPage />}
          />
          <Route
            path="/restablecer-contrasena"
            element={<ResetPasswordPage />}
          />

          <Route path="/cuenta-eliminada" element={<AccountDeletedPage />} />

          {/* Rutas autenticadas: el guardián restaura la sesión y no muestra contenido privado
            hasta confirmarla (la autorización real la decide siempre el backend). */}
          <Route element={<RequireAuth />}>
            <Route path="/mi-cuenta" element={<MyAccountPage />} />
            <Route path="/inicio" element={<RoleHomeRedirect />} />
            <Route element={<PrivateLayout />}>
              <Route path="/cuenta/eliminar" element={<DeleteAccountPage />} />
              <Route element={<RequireRole roles={["insured"]} />}>
                <Route path="/asegurado" element={<InsuredDashboardPage />} />
                <Route
                  path="/asegurado/asistencia"
                  element={<AssistancePage />}
                />
                <Route
                  path="/asegurado/proveedores"
                  element={<AssistancePage />}
                />
                <Route path="/asegurado/polizas" element={<PoliciesPage />} />
                <Route path="/asegurado/reembolsos" element={<ClaimsPage />} />
                <Route path="/asegurado/finanzas" element={<FinancePage />} />
                <Route
                  path="/asegurado/polizas/:policyId"
                  element={<PolicyDetailPage />}
                />
                <Route
                  path="/asegurado/polizas/:policyId/analisis"
                  element={<PolicyAnalysisPage />}
                />
                <Route path="/asegurado/copilot" element={<CopilotPage />} />
                <Route path="/asegurado/agentes" element={<AgentsPage />} />
                <Route
                  path="/asegurado/conocimiento"
                  element={<KnowledgePage />}
                />
                <Route
                  path="/asegurado/documentos"
                  element={<DocumentsPage />}
                />
                <Route
                  path="/asegurado/notificaciones"
                  element={<NotificationsPage />}
                />
                <Route
                  path="/asegurado/privacidad"
                  element={<PrivacyCenterPage />}
                />
              </Route>
              <Route element={<RequireRole roles={["insurer_manager"]} />}>
                <Route
                  path="/aseguradora"
                  element={<BusinessDashboardPage />}
                />
                <Route
                  path="/aseguradora/proveedores"
                  element={<AssistancePage />}
                />
                <Route
                  path="/aseguradora/productos"
                  element={<InsuranceProductsPage />}
                />
                <Route
                  path="/aseguradora/documentos"
                  element={<DocumentsPage />}
                />
                <Route
                  path="/aseguradora/conocimiento"
                  element={<KnowledgeAdminPage />}
                />
              </Route>
              <Route element={<RequireRole roles={["platform_admin"]} />}>
                <Route path="/admin" element={<PlatformAdminPage />} />
                <Route
                  path="/admin/conocimiento"
                  element={<KnowledgeAdminPage />}
                />
              </Route>
            </Route>
          </Route>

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

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default Routing;
