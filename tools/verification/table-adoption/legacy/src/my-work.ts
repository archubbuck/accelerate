import { Component as Screen } from "@angular/core";

@Screen({ selector: "demo-my-work", template: `
  <table><caption>My Work</caption><thead><tr>
    <th><button type="button">Sort work items</button></th><th>Status</th>
  </tr></thead><tbody></tbody></table>
` })
export class MyWork {}
