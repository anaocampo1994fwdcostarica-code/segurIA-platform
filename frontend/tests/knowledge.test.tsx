// M10 Knowledge: lectura del asegurado y gestión simple (listar, crear, publicar).
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import KnowledgePage from "../src/pages/private/KnowledgePage";
import KnowledgeAdminPage from "../src/pages/private/KnowledgeAdminPage";
import * as knowledge from "../src/services/knowledgeService";
import { ApiError } from "../src/services/api";

const mockAuthHook = jest.fn();
jest.mock("../src/auth/useAuth", () => ({ useAuth: () => mockAuthHook() }));
jest.mock("../src/services/knowledgeService");
jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const article: knowledge.KnowledgeArticle = {
  id: "article-1",
  seriesId: "series-1",
  versionNumber: 1,
  title: "Qué es un deducible",
  content: "<script>alert(1)</script> Contenido sintético del artículo.",
  articleType: "guide",
  visibility: "platform",
  policyType: null,
  status: "published",
  verifiedAt: "2026-12-01T12:00:00.000Z",
  source: {
    name: "Fuente sintética",
    publisher: "Editor",
    referenceUrl: "https://example.test/ref",
    verifiedAt: null,
  },
};
const draft: knowledge.KnowledgeArticle = {
  ...article,
  id: "article-2",
  title: "Borrador sintético",
  status: "draft",
  policyType: "auto",
  verifiedAt: null,
  source: { ...article.source!, referenceUrl: "javascript:alert(1)" },
};

function as(role: string) {
  mockAuthHook.mockReturnValue({
    user: { id: "u-1", fullName: "Persona", role },
    authorized: (operation: (token: string) => Promise<unknown>) =>
      operation("token"),
  });
}

beforeEach(() => {
  jest.resetAllMocks();
  as("insured");
});

it("lista el contenido como texto, filtra por tipo y muestra vacío", async () => {
  const user = userEvent.setup();
  jest
    .mocked(knowledge.listKnowledge)
    .mockResolvedValueOnce({ articles: [article] })
    .mockResolvedValue({ articles: [] });
  const view = render(<KnowledgePage />);
  expect(
    await screen.findByRole("heading", { name: article.title }),
  ).toBeInTheDocument();
  expect(screen.getByText(article.content)).toBeInTheDocument();
  expect(view.container.querySelector("script")).toBeNull();
  expect(screen.getByRole("link", { name: /Abrir fuente/ })).toHaveAttribute(
    "rel",
    "noopener noreferrer",
  );
  await user.selectOptions(screen.getByLabelText("Tipo de seguro"), "auto");
  expect(
    await screen.findByText(/Aún no hay contenido publicado/),
  ).toBeInTheDocument();
  expect(knowledge.listKnowledge).toHaveBeenLastCalledWith("token", "auto");
});

it("permite reintentar tras un error de carga", async () => {
  const user = userEvent.setup();
  jest
    .mocked(knowledge.listKnowledge)
    .mockRejectedValueOnce(new Error("sin red"))
    .mockResolvedValue({ articles: [] });
  render(<KnowledgePage />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No pudimos cargar el contenido.",
  );
  await user.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(
    await screen.findByText(/Aún no hay contenido publicado/),
  ).toBeInTheDocument();
});

it("el gestor valida, crea un borrador de organización, publica y versiona", async () => {
  const user = userEvent.setup();
  as("insurer_manager");
  jest
    .mocked(knowledge.listManagedArticles)
    .mockResolvedValue({ articles: [article, draft] });
  jest.mocked(knowledge.createArticle).mockResolvedValue({ article: draft });
  jest.mocked(knowledge.publishArticle).mockResolvedValue({ article: draft });
  render(<KnowledgeAdminPage />);
  await screen.findByRole("heading", { name: draft.title });
  // Un enlace que no sea https nunca se renderiza.
  expect(screen.getAllByRole("link", { name: /Abrir fuente/ })).toHaveLength(1);

  const save = () =>
    user.click(screen.getByRole("button", { name: "Guardar borrador" }));
  await save();
  expect(screen.getByRole("alert")).toHaveTextContent("El título");
  await user.type(screen.getByLabelText("Título"), "Guía nueva");
  await save();
  expect(screen.getByRole("alert")).toHaveTextContent("El contenido");
  await user.type(
    screen.getByLabelText("Contenido"),
    "Contenido suficientemente largo para guardar.",
  );
  await save();
  expect(screen.getByRole("alert")).toHaveTextContent("nombre de la fuente");
  await user.type(screen.getByLabelText("Nombre de la fuente"), "Manual");
  await save();
  expect(screen.getByRole("alert")).toHaveTextContent("quién publica");
  await user.type(screen.getByLabelText("Entidad que publica"), "Editor");
  const url = screen.getByLabelText(/Enlace de referencia/);
  await user.type(url, "http://example.test");
  await save();
  expect(screen.getByRole("alert")).toHaveTextContent("https://");
  await user.clear(url);
  await save();
  expect(knowledge.createArticle).toHaveBeenCalledWith(
    "token",
    "organization",
    {
      title: "Guía nueva",
      content: "Contenido suficientemente largo para guardar.",
      articleType: "article",
      visibility: "organization_public",
      policyType: null,
      source: { name: "Manual", publisher: "Editor", referenceUrl: null },
    },
  );
  expect(await screen.findByText(/Borrador guardado/)).toBeInTheDocument();

  await user.click(
    screen.getByRole("button", { name: `Publicar ${draft.title}` }),
  );
  expect(knowledge.publishArticle).toHaveBeenCalledWith(
    "token",
    "organization",
    draft.id,
  );
  expect(await screen.findByText(/Se publicó/)).toBeInTheDocument();

  await user.click(
    screen.getByRole("button", {
      name: `Crear nueva versión de ${article.title}`,
    }),
  );
  expect(screen.getByLabelText("Título")).toHaveValue(article.title);
  await user.selectOptions(
    screen.getByLabelText("Visibilidad"),
    "organization_restricted",
  );
  await save();
  await waitFor(() =>
    expect(knowledge.createArticle).toHaveBeenLastCalledWith(
      "token",
      "organization",
      expect.objectContaining({
        seriesId: "series-1",
        visibility: "organization_restricted",
      }),
    ),
  );
});

it("el administrador solo publica para la plataforma e informa errores", async () => {
  const user = userEvent.setup();
  as("platform_admin");
  jest
    .mocked(knowledge.listManagedArticles)
    .mockResolvedValue({ articles: [draft] });
  jest.mocked(knowledge.publishArticle).mockRejectedValue(
    new ApiError("http", "x", {
      status: 409,
      code: "INVALID_ARTICLE_TRANSITION",
    }),
  );
  render(<KnowledgeAdminPage />);
  await screen.findByRole("heading", { name: draft.title });
  expect(knowledge.listManagedArticles).toHaveBeenCalledWith(
    "token",
    "platform",
  );
  const visibility = screen.getByLabelText("Visibilidad");
  expect(visibility).toHaveValue("platform");
  expect(visibility.querySelectorAll("option")).toHaveLength(1);
  await user.click(
    screen.getByRole("button", { name: `Publicar ${draft.title}` }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "ya no es un borrador",
  );
});
