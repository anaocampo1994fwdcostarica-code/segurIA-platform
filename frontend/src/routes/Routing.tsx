import { BrowserRouter } from "react-router-dom";
import { lazy } from "react";
import { AuthProvider } from "../auth/AuthContext";
import { AppRoutes } from "./AppRoutes";

const DesignSystemPage = import.meta.env.DEV
  ? lazy(() => import("../pages/DesignSystemPage"))
  : null;

function Routing() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes
          development={import.meta.env.DEV}
          designSystemPage={DesignSystemPage ?? undefined}
        />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default Routing;
