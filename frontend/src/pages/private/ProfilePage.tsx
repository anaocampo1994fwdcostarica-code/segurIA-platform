// RF-15: perfil propio de cualquier rol. Correo y rol son de solo lectura.
import { Link } from "react-router-dom";
import { useAuth } from "../../auth/useAuth";
import { ROLE_LABELS } from "../../auth/roleHome";
import { SECURITY_SECTION_PATH } from "../../components/auth/securitySection";
import { Card, ScreenHeader } from "../../components/design-system";
import Icon from "../../components/private/Icon";
import LoadState from "../../components/intelligence/LoadState";
import ProfileForm from "../../components/profile/ProfileForm";
import { useResource } from "../../hooks/useResource";
import { getProfile } from "../../services/profileService";
import EmailPreferences from "../../components/notifications/EmailPreferences";

export default function ProfilePage() {
  const { updateUserName } = useAuth();
  const resource = useResource(getProfile, "No pudimos cargar su perfil.");
  const profile = resource.data?.profile;
  return (
    <div className="private-portal">
      <ScreenHeader
        title="Mi cuenta"
        description="Actualice su nombre y sus preferencias de correo."
        icon={<Icon name="profile" />}
      />
      <Card>
        <p>
          Puede actualizar su nombre y las preferencias de correo disponibles.
          El correo y el rol no se modifican desde esta página.
        </p>
        {!profile ? (
          <LoadState
            error={resource.error}
            label="Cargando su perfil"
            onRetry={() => void resource.reload()}
          />
        ) : (
          <>
            <dl className="privacy-center__data">
              <dt>Correo electrónico</dt>
              <dd>{profile.email}</dd>
              <dt>Rol</dt>
              <dd>{ROLE_LABELS[profile.role] ?? "No identificado"}</dd>
            </dl>
            <ProfileForm
              profile={profile}
              onSaved={(next) => {
                resource.setData({ profile: next });
                updateUserName(next.fullName);
              }}
            />
          </>
        )}
      </Card>
      {profile?.role === "insured" && <EmailPreferences />}
      <Card>
        <h2>Seguridad y privacidad</h2>
        <p>Las opciones de privacidad y de su cuenta están en Mi cuenta.</p>
        <Link
          className="ds-button ds-button--secondary ds-button--md profile-security-link"
          to={SECURITY_SECTION_PATH}
        >
          Ir a Seguridad y privacidad
        </Link>
      </Card>
    </div>
  );
}
