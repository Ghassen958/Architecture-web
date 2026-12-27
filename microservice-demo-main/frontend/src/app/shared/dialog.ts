import { Component, input, output, OnChanges, inject } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Icon } from '../core/icons';
export interface Field {
  key: string;
  label: string;
  value?: string;
  required?: boolean;
  options?: { value: string; label: string; group?: string }[];
  dependsOn?: string;
  placeholder?: string;
}
@Component({
  selector: 'app-dialog',
  imports: [ReactiveFormsModule, Icon],
  template: `<div class="modal-backdrop" (click)="closed.emit()">
    <section
      class="dialog card"
      role="dialog"
      aria-modal="true"
      [attr.aria-label]="title()"
      (click)="$event.stopPropagation()"
    >
      <div class="panel-heading">
        <h2>{{ title() }}</h2>
        <button class="icon-btn" aria-label="Fermer" (click)="closed.emit()">
          <app-icon name="close" />
        </button>
      </div>
      <form [formGroup]="form" (ngSubmit)="submit()">
        @if (description()) { <p class="muted">{{ description() }}</p> }
        @for (f of fields(); track f.key) {
          <label
            >{{ f.label }}
            @if (f.options) {
              <select [formControlName]="f.key" (change)="changed(f.key)">
                @for (o of optionsFor(f); track o.value) {
                  <option [value]="o.value">{{ o.label }}</option>
                }
              </select>
            } @else {
              <input [formControlName]="f.key" [placeholder]="f.placeholder || ''" />
            }
          </label>
          @if (form.get(f.key)?.touched && form.get(f.key)?.invalid) {
            <small class="field-error">Ce champ est requis.</small>
          }
        }
        @if (error()) {
          <div class="alert" role="alert">{{ error() }}</div>
        }
        <div class="dialog-actions">
          <button type="button" class="secondary" (click)="closed.emit()">Annuler</button
          ><button class="primary" [disabled]="busy()">
            {{ busy() ? 'Chargement…' : confirmLabel() }}
          </button>
        </div>
      </form>
    </section>
  </div>`,
})
export class Dialog implements OnChanges {
  title = input.required<string>();
  fields = input.required<Field[]>();
  busy = input(false);
  error = input('');
  description = input('');
  confirmLabel = input('Valider');
  closed = output<void>();
  saved = output<Record<string, string>>();
  private fb = inject(FormBuilder);
  form: FormGroup = this.fb.group({});
  ngOnChanges() {
    if (this.fields()) {
      const controls: Record<string, unknown> = {};
      for (const f of this.fields())
        controls[f.key] = [f.value || '', f.required ? Validators.required : []];
      this.form = this.fb.group(controls);
    }
  }
  optionsFor(f: Field) {
    return (f.options || []).filter(
      (o) => !f.dependsOn || !o.group || o.group === this.form.get(f.dependsOn)?.value,
    );
  }
  changed(key: string) {
    for (const f of this.fields()) if (f.dependsOn === key) this.form.get(f.key)?.setValue('');
  }
  submit() {
    this.form.markAllAsTouched();
    if (this.form.valid && !this.busy())
      this.saved.emit(this.form.getRawValue() as Record<string, string>);
  }
}
