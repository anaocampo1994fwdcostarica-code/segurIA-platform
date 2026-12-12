import { useAuth } from "../../auth/useAuth";
import InsuredDocumentLibrary from "../../components/documents/InsuredDocumentLibrary";
import InstitutionalDocuments from "../../components/documents/InstitutionalDocuments";

/**
 * Elige la vista por rol. Los hooks de la biblioteca personal viven solo en
 * InsuredDocumentLibrary: la aseguradora nunca los ejecuta (el servidor respondería 403).
 */
export default function DocumentsPage() {
  const { user } = useAuth();
  if (user?.role === "insurer_manager") return <InstitutionalDocuments />;
  return user?.role === "insured" ? <InsuredDocumentLibrary /> : null;
}
