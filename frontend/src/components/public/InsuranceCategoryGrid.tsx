import { Card } from "../design-system";
import PublicIcon from "./PublicIcon";
import { insuranceCategories } from "../../data/insuranceCategories";

function InsuranceCategoryGrid() {
  return (
    <div className="insurance-grid">
      {insuranceCategories.map((category) => (
        <Card key={category.slug} className="insurance-card">
          <div className="insurance-card__body">
            <PublicIcon name={category.icon} className="home-category__icon" />
            <h3>Seguro {category.title.toLowerCase()}</h3>
            <p>{category.description}</p>
            <a href={`/seguros/${category.slug}`}>
              Conocer más <span aria-hidden="true">→</span>
            </a>
          </div>
          <img src={category.image} alt={category.alt} loading="lazy" />
        </Card>
      ))}
    </div>
  );
}

export default InsuranceCategoryGrid;
