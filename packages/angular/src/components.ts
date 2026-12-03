import { Directive, input } from "@angular/core";

@Directive({
  selector: "button[accButton]",
  standalone: true,
  host: { class: "acc-button", "[attr.data-variant]": "accVariant()" },
})
export class AccButton {
  readonly accVariant = input<"primary" | "secondary">("primary");
}

@Directive({
  selector: "section[accSectionCard]",
  standalone: true,
  host: { class: "acc-card" },
})
export class AccSectionCard {}

@Directive({
  selector: "[accInlineNotice]",
  standalone: true,
  host: {
    class: "acc-notice",
    "[attr.data-tone]": "accTone()",
    "[attr.role]": "accTone() === 'error' ? 'alert' : 'status'",
  },
})
export class AccInlineNotice {
  readonly accTone = input<"info" | "success" | "warning" | "error">("info");
}
