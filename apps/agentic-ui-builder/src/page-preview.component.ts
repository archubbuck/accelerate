import { ChangeDetectionStrategy, Component, effect, input, signal } from '@angular/core';
import type { Page } from '../shared/page.ts';

@Component({
  selector: 'app-page-preview',
  templateUrl: './page-preview.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PagePreviewComponent {
  readonly page = input.required<Page>();
  readonly submitted = signal<string[]>([]);

  constructor() {
    effect(() => {
      this.page();
      this.submitted.set([]);
    });
  }

  submitPreview(event: SubmitEvent, id: string): void {
    event.preventDefault();
    this.submitted.update(ids => ids.includes(id) ? ids : [...ids, id]);
  }
}
