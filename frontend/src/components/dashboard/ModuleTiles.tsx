import { Link } from "react-router-dom";
import Icon, { type IconName } from "../private/Icon";

export interface ModuleTile {
  to: string;
  label: string;
  icon: IconName;
  description?: string;
}

/** Accesos a módulos existentes. */
export default function ModuleTiles({
  label,
  tiles,
}: {
  label: string;
  tiles: readonly ModuleTile[];
}) {
  return (
    <nav className="module-tiles" aria-label={label}>
      {tiles.map((tile) => (
        <Link key={tile.to} className="module-tile" to={tile.to}>
          <span className="icon-badge">
            <Icon name={tile.icon} />
          </span>
          <span className="module-tile__text">
            <span className="module-tile__label">{tile.label}</span>
            {tile.description && (
              <span className="module-tile__description">
                {tile.description}
              </span>
            )}
          </span>
          <Icon name="arrow" />
        </Link>
      ))}
    </nav>
  );
}
