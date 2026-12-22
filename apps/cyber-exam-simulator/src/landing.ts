import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { loadProductionAuth } from './production-auth';
import { loadAccountConfiguration } from './account-api';

@Component({
  standalone: true,
  imports: [RouterLink],
  templateUrl: './landing.html',
  styleUrl: './landing.css'
})
export class Landing {
  private readonly router = inject(Router);
  readonly busy = signal(false);
  readonly error = signal('');

  readonly features = [
    { title: 'Practice exams', description: 'Get used to exam conditions with timed practice tests.' },
    { title: 'Instant feedback', description: 'Check your answers as you go in study mode.' },
    { title: 'Track progress', description: 'See how your scores change and find topics to revisit.' },
    { title: 'Answer explanations', description: 'Review the reasoning behind correct answers after an exam.' }
  ];

  async signIn(dialog?: HTMLDialogElement) {
    if (this.busy()) return;
    dialog?.close();
    this.busy.set(true);
    this.error.set('');
    try {
      const config = await loadAccountConfiguration();
      if ('publishableKey' in config) {
        const clerk = await loadProductionAuth(config.publishableKey);
        if (!clerk.session) {
          clerk.openSignIn({ forceRedirectUrl: '/organizations' });
          return;
        }
      }
      await this.router.navigateByUrl('/organizations');
    } catch {
      this.error.set('Could not contact the sign-in service. Try again.');
    } finally {
      this.busy.set(false);
    }
  }
}
