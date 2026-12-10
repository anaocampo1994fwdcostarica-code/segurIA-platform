// Mapa de rutas de SegurIA.
// Tarea 1.6: los tres portales exigen sesión (RequireAuth) y rol (RequireRole). Es navegación:
// la autorización real la decide siempre el backend.
import { Suspense, type ComponentType, type ReactElement } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import AccessibilityShell from "../accessibility/AccessibilityShell";
import StopSpeechOnLeave from "../accessibility/StopSpeechOnLeave";
import SystemStatusPage from "../pages/public/SystemStatusPage";
import NotFoundPage from "../pages/public/NotFoundPage";
import HomePage from "../pages/public/HomePage";
import InsuranceInformationPage from "../pages/public/InsuranceInformationPage";
import BusinessSolutionsPage from "../pages/public/BusinessSolutionsPage";
import AuthPreviewPage from "../pages/AuthPreviewPage";
import RegistrationPage from "../pages/public/RegistrationPage";
import EmailVerificationPage from "../pages/public/EmailVerificationPage";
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
import KnowledgePage from "../pages/private/KnowledgePage";
import KnowledgeAdminPage from "../pages/private/KnowledgeAdminPage";
import ClaimsPage from "../pages/private/ClaimsPage";
import CatalogAdminPage from "../pages/private/CatalogAdminPage";
import FinancePage from "../pages/private/FinancePage";
import InsuredDashboardPage from "../pages/private/InsuredDashboardPage";
import AssistancePage from "../pages/private/AssistancePage";
import BusinessDashboardPage from "../pages/private/BusinessDashboardPage";
import PlatformAdminPage from "../pages/private/PlatformAdminPage";
import NotificationsPage from "../pages/private/NotificationsPage";
import ProfilePage from "../pages/private/ProfilePage";
import PolicyBenefitsPage from "../pages/private/PolicyBenefitsPage";
import CostEstimatePage from "../pages/private/CostEstimatePage";
import PreAnalysisPage from "../pages/private/PreAnalysisPage";
import type { UserRole } from "../types/auth";
import { ROLE_ROUTES, type RolePath } from "./roleRoutes";

// Página de cada ruta por rol; TypeScript exige una por cada ruta de roleRoutes.
const ROLE_PAGES: Record<RolePath, ReactElement> = {
  "/asegurado": <InsuredDashboardPage />,
  "/asegurado/asistencia": <AssistancePage />,
  "/asegurado/proveedores": <AssistancePage />,
  "/asegurado/polizas": <PoliciesPage />,
  "/asegurado/beneficios": <PolicyBenefitsPage />,
  "/asegurado/estimar-costos": <CostEstimatePage />,
  "/asegurado/preanalisis": <PreAnalysisPage />,
  "/asegurado/reembolsos": <ClaimsPage />,
  "/asegurado/finanzas": <FinancePage />,
  "/asegurado/polizas/:policyId": <PolicyDetailPage />,
  "/asegurado/polizas/:policyId/analisis": <PolicyAnalysisPage />,
  "/asegurado/copilot": <CopilotPage />,
  "/asegurado/conocimiento": <KnowledgePage />,
  "/asegurado/documentos": <DocumentsPage />,
  "/asegurado/notificaciones": <NotificationsPage />,
  "/asegurado/privacidad": <PrivacyCenterPage />,
  "/asegurado/perfil": <ProfilePage />,
  "/aseguradora": <BusinessDashboardPage />,
  "/aseguradora/proveedores": <AssistancePage />,
  "/aseguradora/productos": <InsuranceProductsPage />,
  "/aseguradora/documentos": <DocumentsPage />,
  "/aseguradora/conocimiento": <KnowledgeAdminPage />,
  "/aseguradora/catalogos": <CatalogAdminPage />,
  "/aseguradora/perfil": <ProfilePage />,
  "/admin": <PlatformAdminPage />,
  "/admin/conocimiento": <KnowledgeAdminPage />,
  "/admin/catalogos": <CatalogAdminPage />,
  "/admin/perfil": <ProfilePage />,
};

export function AppRoutes({
  development = false,
  designSystemPage,
}: {
  development?: boolean;
  designSystemPage?: ComponentType;
}) {
  const DesignSystemPage = designSystemPage;
  return (
    // Un único proveedor y botón de accesibilidad para todas las pantallas.
    <AccessibilityShell>
      <StopSpeechOnLeave />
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
        <Route path="/recuperar-contrasena" element={<RecoverPasswordPage />} />
        <Route path="/restablecer-contrasena" element={<ResetPasswordPage />} />

        <Route path="/cuenta-eliminada" element={<AccountDeletedPage />} />

        {/* Rutas autenticadas: el guardián restaura la sesión y no muestra contenido privado
              hasta confirmarla (la autorización real la decide siempre el backend). */}
        <Route element={<RequireAuth />}>
          <Route path="/inicio" element={<RoleHomeRedirect />} />
          <Route element={<PrivateLayout />}>
            <Route path="/mi-cuenta" element={<MyAccountPage />} />
            <Route path="/cuenta/eliminar" element={<DeleteAccountPage />} />
            {/* «Agentes IA» ya no existe: sus funciones viven en cada módulo. La ruta
                antigua solo se conserva para no romper marcadores. */}
            <Route element={<RequireRole roles={["insured"]} />}>
              <Route
                path="/asegurado/agentes"
                element={<Navigate to="/asegurado/polizas" replace />}
              />
            </Route>
            {(Object.keys(ROLE_ROUTES) as UserRole[]).map((role) => (
              <Route key={role} element={<RequireRole roles={[role]} />}>
                {ROLE_ROUTES[role].map((path) => (
                  <Route key={path} path={path} element={ROLE_PAGES[path]} />
                ))}
              </Route>
            ))}
          </Route>
        </Route>

        {development && DesignSystemPage && (
          <Route
            path="/design-system"
            element={
              <Suspense fallback={<p>Cargando sistema de diseño…</p>}>
                <DesignSystemPage />
              </Suspense>
            }
          />
        )}
        {development && (
          <Route path="/auth-preview" element={<AuthPreviewPage />} />
        )}

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </AccessibilityShell>
  );
}
