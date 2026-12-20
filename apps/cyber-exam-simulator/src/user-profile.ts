import { Component, computed, effect, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { loadProductionAuth, type ProductionCatalog } from './production-auth';
import { loadSimulatorCatalog, simulatorRequest } from './simulator-api';

interface ProfileDetails {
  name: string;
  email: string | null;
  phone: string;
  militaryStatus: string;
  city: string;
  state: string;
  postalCode: string;
  marketingOptOut: boolean;
}

interface Profile {
  membership: { grants: string[]; accessThrough: string | null; subscriberAccess: boolean } | null;
  profile: ProfileDetails | null;
}

@Component({
  standalone: true,
  imports: [RouterLink, DatePipe],
  templateUrl: './user-profile.html',
  styleUrl: './user-profile.css'
})
export class UserProfile {
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.paramMap, { requireSync: true });
  private readonly publishableKey = signal<string | undefined>(undefined);
  readonly tenant = computed(() => this.params().get('tenant') ?? '');
  readonly data = signal<Profile | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly notice = signal('');

  constructor() {
    effect(onCleanup => {
      const tenant = this.tenant();
      const request = new AbortController();
      onCleanup(() => request.abort());
      this.data.set(null);
      this.publishableKey.set(undefined);
      this.notice.set('');
      this.saving.set(false);
      void this.load(tenant, request.signal);
    });
  }

  retry() { void this.load(this.tenant()); }

  private async load(tenant: string, signal?: AbortSignal) {
    this.loading.set(true);
    this.error.set('');
    try {
      const catalog = await loadSimulatorCatalog<ProductionCatalog & {
        signedIn: boolean; staffPermissions: string[];
      }>(tenant, signal);
      if (this.tenant() !== tenant || signal?.aborted) return;
      if (!catalog.signedIn && !catalog.staffPermissions.length) {
        this.error.set('Sign in to view your profile in this organization.');
        return;
      }
      const result = await simulatorRequest<Profile>(tenant, 'profile', { signal });
      if (this.tenant() !== tenant || signal?.aborted) return;
      this.publishableKey.set(catalog.publishableKey);
      this.data.set(result);
    } catch (error) {
      if (this.tenant() === tenant && !signal?.aborted) this.error.set(
        error instanceof Error ? error.message : 'Could not load your profile.');
    } finally {
      if (this.tenant() === tenant && !signal?.aborted) this.loading.set(false);
    }
  }

  saveDetails(event: Event, form: HTMLFormElement) {
    event.preventDefault();
    if (this.saving() || !form.reportValidity()) return;
    const details = new FormData(form);
    return this.save({
      operation: 'details',
      name: details.get('name'),
      phone: details.get('phone'),
      militaryStatus: details.get('militaryStatus'),
      city: details.get('city'),
      state: details.get('state'),
      postalCode: details.get('postalCode')
    }, 'Profile saved.');
  }

  savePreference(input: HTMLInputElement) {
    return this.save({ operation: 'preferences', marketingOptOut: input.checked }, 'Communication preference saved.')
      .finally(() => { input.checked = this.data()?.profile?.marketingOptOut ?? false; });
  }

  private async save(body: object, notice: string) {
    if (this.saving()) return;
    const tenant = this.tenant();
    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      const result = await simulatorRequest<Profile>(tenant, 'profile', { body });
      if (this.tenant() !== tenant) return;
      this.data.set(result);
      this.notice.set(notice);
    } catch (error) {
      if (this.tenant() === tenant) this.error.set(error instanceof Error ? error.message : 'Could not save your changes.');
    } finally {
      if (this.tenant() === tenant) this.saving.set(false);
    }
  }

  async openAccountSettings() {
    this.error.set('');
    const key = this.publishableKey();
    if (!key) return;
    try {
      const clerk = await loadProductionAuth(key);
      if (!clerk.user) throw new Error();
      clerk.openUserProfile();
    } catch {
      this.error.set('Could not open account settings. Try again.');
    }
  }
}
