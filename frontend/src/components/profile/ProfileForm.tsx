import { useState, type FormEvent } from "react";
import { useAction } from "../../hooks/useAction";
import { updateProfile, type Profile } from "../../services/profileService";
import { Alert, Button, FormField } from "../design-system";

/** Solo el nombre es editable (RF-15). */
export default function ProfileForm({
  profile,
  onSaved,
}: {
  profile: Profile;
  onSaved: (profile: Profile) => void;
}) {
  const [fullName, setFullName] = useState(profile.fullName);
  const [invalid, setInvalid] = useState("");
  const [saved, setSaved] = useState(false);
  const action = useAction();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = fullName.trim();
    setSaved(false);
    action.setError(null);
    if (name.length < 2 || name.length > 150) {
      setInvalid("El nombre debe tener entre 2 y 150 caracteres.");
      return;
    }
    setInvalid("");
    await action.run(
      (token) => updateProfile(token, name),
      "No pudimos actualizar su nombre.",
      (result) => {
        setFullName(result.profile.fullName);
        setSaved(true);
        onSaved(result.profile);
      },
    );
  }

  return (
    <form
      className="privacy-center__form profile-form"
      onSubmit={(event) => void submit(event)}
      noValidate
    >
      <FormField
        id="profile-full-name"
        label="Nombre completo"
        autoComplete="name"
        required
        maxLength={150}
        value={fullName}
        error={invalid || undefined}
        onChange={(event) => {
          setFullName(event.target.value);
          setSaved(false);
        }}
      />
      {action.error && <Alert tone="error">{action.error}</Alert>}
      {saved && <Alert tone="success">Su nombre fue actualizado.</Alert>}
      <Button type="submit" loading={action.busy}>
        Guardar cambios
      </Button>
    </form>
  );
}
