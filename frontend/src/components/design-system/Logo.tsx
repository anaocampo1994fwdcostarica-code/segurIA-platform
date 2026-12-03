import logo from "../../assets/brand/seguria-principal.png";
import isotipo from "../../assets/brand/seguria-isotipo.png";

function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <img
      className={compact ? "ds-logo ds-logo--compact" : "ds-logo"}
      src={compact ? isotipo : logo}
      alt="SegurIA"
    />
  );
}
export default Logo;
