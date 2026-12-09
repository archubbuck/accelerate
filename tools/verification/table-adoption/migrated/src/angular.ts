import "@angular/compiler";
import "zone.js";
import { Component } from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";
import { WorkItemsTable } from "./angular-table.js";

@Component({
  selector: "demo-root", standalone: true, imports: [WorkItemsTable],
  template: `<work-items-table view="my-work" />`,
})
class MyWork {}

@Component({
  selector: "demo-root", standalone: true, imports: [WorkItemsTable],
  template: `<work-items-table view="team-queue" />`,
})
class TeamQueue {}

void bootstrapApplication(location.pathname.endsWith("/team-queue") ? TeamQueue : MyWork);
