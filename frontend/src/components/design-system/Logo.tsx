import logo from "../../assets/brand/seguria-principal.png";
import logoInverse from "../../assets/brand/seguria-blanco.png";
import isotipo from "../../assets/brand/seguria-isotipo.png";

function Logo({
  compact = false,
  decorative = false,
  inverse = false,
}: {
  compact?: boolean;
  /** Úselo cuando el nombre ya aparece como texto junto al logotipo. */
  decorative?: boolean;
  /** Versión blanca oficial, para fondos oscuros. */
  inverse?: boolean;
}) {
  const full = inverse ? logoInverse : logo;
  return (
    <img
      className={compact ? "ds-logo ds-logo--compact" : "ds-logo"}
      src={compact ? isotipo : full}
      alt={decorative ? "" : "SegurIA"}
    />
  );
}
export default Logo;
