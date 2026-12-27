import { inject, Injectable } from '@angular/core';
import { Workspace } from './workspace';
@Injectable({ providedIn: 'root' })
export class UsersDirectory {
  readonly entries = inject(Workspace).users;
}
@Injectable({ providedIn: 'root' })
export class TagsDirectory {
  readonly entries = inject(Workspace).tags;
}
