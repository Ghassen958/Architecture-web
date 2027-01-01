import { Injectable, signal } from '@angular/core';
import { Account } from './models';
@Injectable({ providedIn: 'root' })
export class Session {
  readonly account = signal<Account | null>(this.read());
  private read(): Account | null {
    try {
      const account = JSON.parse(sessionStorage.getItem('demo.session') || 'null') as Account | null;
      return account?.token && account.id ? account : null;
    } catch {
      return null;
    }
  }
  set(account: Account) {
    sessionStorage.setItem('demo.session', JSON.stringify(account));
    this.account.set(account);
  }
  clear() {
    sessionStorage.removeItem('demo.session');
    this.account.set(null);
  }
}
