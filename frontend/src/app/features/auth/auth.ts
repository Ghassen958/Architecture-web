import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthApi, errorMessage } from '../../core/api';
import { Session } from '../../core/session';
import { Icon } from '../../core/icons';
@Component({
  selector: 'app-auth',
  imports: [ReactiveFormsModule, Icon],
  templateUrl: './auth.html',
})
export class AuthPage {
  private fb = inject(FormBuilder);
  private api = inject(AuthApi);
  private session = inject(Session);
  private router = inject(Router);
  register = signal(false);
  showPassword = signal(false);
  busy = signal(false);
  error = signal('');
  form = this.fb.nonNullable.group({
    name: [''],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });
  toggle() {
    this.register.update((v) => !v);
    this.showPassword.set(false);
    this.form.controls.password.setValidators(
      this.register() ? [Validators.required, Validators.minLength(6)] : [Validators.required],
    );
    this.form.controls.password.updateValueAndValidity();
    this.error.set('');
  }
  submit() {
    this.form.markAllAsTouched();
    const v = this.form.getRawValue();
    if (this.form.invalid || (this.register() && !v.name.trim())) return;
    this.busy.set(true);
    this.error.set('');
    const request = this.register()
      ? this.api.register(v.name.trim(), v.email, v.password)
      : this.api.login(v.email, v.password);
    request.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: (account) => {
        if (!account.token || !account.id) {
          this.error.set('Réponse de connexion incomplète.');
          return;
        }
        this.session.set(account);
        void this.router.navigate(['/dashboard']);
      },
      error: (e) => this.error.set(errorMessage(e)),
    });
  }
}
