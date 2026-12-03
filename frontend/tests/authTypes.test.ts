import {
  isRegistrationLegalDocument,
  isVerificationToken,
  parseRegistrationDocuments,
} from "../src/types/auth";

const document = {
  id: "version",
  documentType: "terms_and_conditions",
  slug: "terms",
  version: "1.0",
  content: "Contenido sintético",
  contentHash: "a".repeat(64),
  effectiveFrom: "2026-01-01T00:00:00.000Z",
  effectiveTo: null,
  required: true,
  purpose: "terms_and_conditions",
};

test("valida el formato de token y documentos legales", () => {
  expect(isVerificationToken("A".repeat(43))).toBe(true);
  expect(isVerificationToken("invalid")).toBe(false);
  expect(isRegistrationLegalDocument(document)).toBe(true);
  expect(isRegistrationLegalDocument({})).toBe(false);
  expect(parseRegistrationDocuments({ documents: [document] })).toEqual([
    document,
  ]);
  expect(() => parseRegistrationDocuments({ documents: [{}] })).toThrow();
  expect(() => parseRegistrationDocuments(null)).toThrow();
});
