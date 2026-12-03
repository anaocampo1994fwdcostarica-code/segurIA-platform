import type { PublicIconName } from "../components/public/PublicIcon";
import medicalImage from "../assets/imagenes/img 2 seguro.jpg";
import autoImage from "../assets/imagenes/img seguro auto.png";
import lifeImage from "../assets/imagenes/img vida.jpg";
import travelImage from "../assets/imagenes/img viaje.jpg";
import homeImage from "../assets/imagenes/img hogar.jpg";

export type InsuranceCategory = {
  slug: string;
  title: string;
  icon: PublicIconName;
  image: string;
  alt: string;
  description: string;
  concepts: string[];
};

export const insuranceCategories: InsuranceCategory[] = [
  {
    slug: "medico",
    title: "Médico",
    icon: "medical",
    image: medicalImage,
    alt: "Elementos médicos sobre una mesa",
    description:
      "Comprenda los elementos que suelen aparecer en la información de salud asegurada.",
    concepts: [
      "Coberturas",
      "Deducibles",
      "Copagos",
      "Exclusiones",
      "Red de proveedores",
      "Reembolsos",
    ],
  },
  {
    slug: "automovil",
    title: "Automóvil",
    icon: "car",
    image: autoImage,
    alt: "Automóvil azul en carretera",
    description:
      "Organice la información relevante para sus gestiones de movilidad.",
    concepts: [
      "Coberturas",
      "Deducibles",
      "Responsabilidad civil",
      "Exclusiones",
      "Asistencia",
      "Orientación ante incidentes",
    ],
  },
  {
    slug: "vida",
    title: "Vida",
    icon: "life",
    image: lifeImage,
    alt: "Familia compartiendo al aire libre",
    description: "Consulte conceptos importantes de su protección personal.",
    concepts: [
      "Suma asegurada",
      "Beneficiarios",
      "Vigencia",
      "Exclusiones",
      "Condiciones de protección",
    ],
  },
  {
    slug: "viaje",
    title: "Viaje",
    icon: "travel",
    image: travelImage,
    alt: "Pareja viajera en un aeropuerto",
    description:
      "Encuentre orientación para consultar la información de sus viajes.",
    concepts: [
      "Asistencia durante viajes",
      "Límites territoriales",
      "Vigencia",
      "Exclusiones",
      "Contactos de asistencia",
    ],
  },
  {
    slug: "hogar",
    title: "Hogar",
    icon: "home",
    image: homeImage,
    alt: "Casa moderna al atardecer",
    description:
      "Mantenga organizadas sus referencias de protección patrimonial.",
    concepts: [
      "Bienes asegurados",
      "Coberturas",
      "Deducibles",
      "Exclusiones",
      "Límites de protección",
    ],
  },
];
