import { Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

type AccountAction = 'sign-in' | 'create-account';

@Component({
  standalone: true,
  imports: [RouterLink],
  templateUrl: './landing.html',
  styleUrl: './landing.css'
})
export class Landing {
  readonly accountAction = signal<AccountAction>('sign-in');

  readonly features = [
    { title: 'Practice exams', description: 'Get used to exam conditions with timed practice tests.' },
    { title: 'Instant feedback', description: 'Check your answers as you go in study mode.' },
    { title: 'Track progress', description: 'See how your scores change and find topics to revisit.' },
    { title: 'Answer explanations', description: 'Review the reasoning behind correct answers after an exam.' }
  ];

  openAccount(dialog: HTMLDialogElement, action: AccountAction) {
    this.accountAction.set(action);
    dialog.showModal();
  }
}
