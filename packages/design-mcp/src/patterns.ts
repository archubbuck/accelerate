export const themeAsset = "theme";
export const disclosureAsset = "disclosure";

export const patterns = [
  {
    id: "button", exportName: "Button", marker: "acc-button", tag: "button",
    states: ["primary (default)", "secondary", "disabled", "hover", "focus-visible"],
    guidance: "Use a native button with an accessible name and explicit type. The React default is button. Submit only for production form submission.",
    react: '<Button variant="secondary">Review</Button>',
    html: '<button class="acc-button" type="button" data-variant="secondary">Review</button>',
  },
  {
    id: "form-field", exportName: "FormField", marker: "acc-field", tag: "div",
    states: ["default", "description", "error", "disabled", "focus-visible"],
    guidance: "Use a visible label tied to a unique input ID. Connect help and error text through aria-describedby. Set aria-invalid for the error state.",
    react: '<FormField id="query" label="Search" description="Enter a name" type="search" />',
    html: '<div class="acc-field"><label for="query">Search</label><div class="acc-description" id="query-description">Enter a name</div><input id="query" type="search" class="acc-field-input" aria-describedby="query-description"></div>',
  },
  {
    id: "inline-notice", exportName: "InlineNotice", marker: "acc-notice", tag: "div",
    states: ["info (default)", "success", "warning", "error"],
    guidance: "Use status for routine updates and alert for errors. Mount a live region before updating it.",
    react: '<InlineNotice tone="success">Changes saved.</InlineNotice>',
    html: '<div class="acc-notice" data-tone="success" role="status">Changes saved.</div>',
  },
  {
    id: "page-header", exportName: "PageHeader", marker: "acc-page-header", tag: "header",
    states: ["title", "description", "actions"],
    guidance: "Use a single descriptive h1 and keep actions keyboard accessible.",
    react: '<PageHeader title="Review" description="Review your details." />',
    html: '<header class="acc-page-header"><div><h1>Review</h1><div class="acc-description">Review your details.</div></div></header>',
  },
  {
    id: "section-card", exportName: "SectionCard", marker: "acc-card", tag: "section",
    states: ["default"],
    guidance: "Name sections with a visible heading or aria-labelledby. Use the normal document heading hierarchy.",
    react: '<SectionCard aria-label="Details"><p>Your details go here.</p></SectionCard>',
    html: '<section class="acc-card" aria-label="Details"><p>Your details go here.</p></section>',
  },
] as const;

export const disclosureExample = '<button type="button" class="acc-button" aria-controls="details" aria-expanded="false" data-acc-toggle="details">Show details</button>\n<div id="details" hidden>Additional details.</div>';

// This reviewed asset operates only on buttons and panels verified by the validator.
export const disclosureScript = `for (const button of document.querySelectorAll("button[data-acc-toggle]")) {
  const panel = document.getElementById(button.dataset.accToggle);
  button.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    button.setAttribute("aria-expanded", String(!panel.hidden));
  });
}`;
