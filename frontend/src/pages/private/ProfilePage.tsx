// RF-15: perfil propio de cualquier rol. Correo y rol son de solo lectura.
import { useAuth } from "../../auth/useAuth";
import { ROLE_LABELS } from "../../auth/roleHome";
import { Card } from "../../components/design-system";
import LoadState from "../../components/intelligence/LoadState";
import ProfileForm from "../../components/profile/ProfileForm";
import { useResource } from "../../hooks/useResource";
import { getProfile } from "../../services/profileService";

export default function ProfilePage() {
  const { updateUserName } = useAuth();
  const resource = useResource(getProfile, "No pudimos cargar su perfil.");
  const profile = resource.data?.profile;
  return (
    <div className="private-portal">
      <Card>
        <h1>Mi perfil</h1>
        <p>
          Puede actualizar su nombre. El correo y el rol no se modifican desde
          esta página.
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
    </div>
  );
}
