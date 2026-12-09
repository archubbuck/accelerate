import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { FieldDefinition } from './work-item-types';

@Component({
  selector: 'app-custom-field-control',
  template: `
    @switch (field().kind) {
      @case ('multiline') {
        <textarea class="acc-field-input" [id]="controlId()" rows="3" maxlength="3000"
          [required]="required()" [disabled]="disabled()" [attr.aria-invalid]="invalid() ? 'true' : null"
          [attr.aria-describedby]="describedBy()" [value]="value()" (input)="update($event)"></textarea>
      }
      @case ('picklist') {
        <select class="acc-field-input" [id]="controlId()" [required]="required()" [disabled]="disabled()"
          [attr.aria-invalid]="invalid() ? 'true' : null" [attr.aria-describedby]="describedBy()"
          (change)="update($event)">
          <option value="" [selected]="!value()">Choose an option</option>
          @for (option of field().options; track $index) {
            <option [value]="option" [selected]="value() === option">{{ option }}</option>
          }
        </select>
      }
      @case ('boolean') {
        <select class="acc-field-input" [id]="controlId()" [required]="required()" [disabled]="disabled()"
          [attr.aria-invalid]="invalid() ? 'true' : null" [attr.aria-describedby]="describedBy()"
          (change)="update($event)">
          <option value="" [selected]="!value()">Choose Yes or No</option>
          <option value="true" [selected]="value() === 'true'">Yes</option>
          <option value="false" [selected]="value() === 'false'">No</option>
        </select>
      }
      @default {
        <input class="acc-field-input" [id]="controlId()" [type]="field().kind === 'date' ? 'date' : 'text'"
          [attr.inputmode]="field().kind === 'number' ? 'decimal' : null" maxlength="240"
          [required]="required()" [disabled]="disabled()" [attr.aria-invalid]="invalid() ? 'true' : null"
          [attr.aria-describedby]="describedBy()" [value]="value()" (input)="update($event)">
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomFieldControlComponent {
  readonly controlId = input.required<string>();
  readonly field = input.required<FieldDefinition>();
  readonly value = input.required<string>();
  readonly required = input(false);
  readonly disabled = input(false);
  readonly invalid = input(false);
  readonly describedBy = input<string>();
  readonly valueChange = output<string>();

  update(event: Event): void {
    this.valueChange.emit((event.target as HTMLInputElement).value);
  }
}
