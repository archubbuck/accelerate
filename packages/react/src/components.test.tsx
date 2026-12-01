import { Children, isValidElement } from "react";
import { describe, expect, it } from "vitest";
import { Button, FormField, InlineNotice } from "./components.js";

describe("sample app components", () => {
  it("requires an explicit submit button", () => {
    expect(Button({ children: "Cancel" }).props.type).toBe("button");
    expect(Button({ type: "submit", children: "Save" }).props.type).toBe("submit");
  });

  it("associates input descriptions and validation errors", () => {
    const field = FormField({
      id: "query", label: "Search", description: "Enter a name",
      error: "Required", "aria-describedby": "existing-help",
    });
    const input = Children.toArray(field.props.children).find(
      child => isValidElement(child) && child.type === "input",
    );
    expect(input).toMatchObject({ props: {
      id: "query",
      "aria-invalid": true,
      "aria-describedby": "existing-help query-description query-error",
    } });
  });

  it("uses a status for routine notices and an alert for errors", () => {
    expect(InlineNotice({ tone: "success" }).props.role).toBe("status");
    expect(InlineNotice({ tone: "error" }).props.role).toBe("alert");
  });
});
