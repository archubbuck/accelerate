import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import type { WorkItem } from './board';
import { TYPE_ICONS } from './icons';
import type { WorkItemType } from './work-item-types';

@Component({
  selector: '[appNodeCard]',
  imports: [LucideDynamicIcon],
  host: { class: 'node-card' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (hasParent() && showPorts()) { <span class="port input-port" aria-hidden="true"></span> }
    <span class="node-meta">
      <span class="node-type" [title]="typeName()">
        <svg [lucideIcon]="typeIcons[workItemType()?.icon ?? 'Task']" [size]="14" aria-hidden="true" />
        <span>{{ typeName() }}</span>
      </span>
      <span class="node-id">{{ itemLabel() }}</span>
    </span>
    <span class="node-title" [title]="title()">{{ title() }}</span>
    <span class="node-status" [attr.data-status]="status()"><span></span>{{ status() }}</span>
    @if (showPorts()) { <span class="port output-port" aria-hidden="true"></span> }
  `,
})
export class NodeCardComponent {
  readonly title = input.required<string>();
  readonly itemLabel = input.required<string>();
  readonly typeName = input.required<string>();
  readonly workItemType = input<WorkItemType>();
  readonly status = input.required<WorkItem['status']>();
  readonly hasParent = input(false);
  readonly showPorts = input(true);
  readonly typeIcons = TYPE_ICONS;
}
