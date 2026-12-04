import { describe, expect, it } from "vitest";
import { formFieldAccessibility } from "./components.js";

describe("shared form field accessibility", () => {
  it("keeps external references and appends the rendered help and error IDs", () => {
    expect(formFieldAccessibility("query", {
      hasDescription: true,
      hasError: true,
      describedBy: "external-help",
    })).toEqual({
      descriptionId: "query-description",
      errorId: "query-error",
      describedBy: "external-help query-description query-error",
      invalid: true,
    });
  });

  it("omits ARIA relationships when the referenced content is absent", () => {
    expect(formFieldAccessibility("query", {
      hasDescription: false,
      hasError: false,
    })).toEqual({
      descriptionId: undefined,
      errorId: undefined,
      describedBy: undefined,
      invalid: undefined,
    });
  });
});
