interface SpinnerProps {
  label?: string;
}
function Spinner({ label = "Cargando" }: SpinnerProps) {
  return <span className="ds-spinner" role="status" aria-label={label} />;
}
export default Spinner;
