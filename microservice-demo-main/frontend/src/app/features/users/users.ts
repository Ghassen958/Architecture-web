import { Component } from '@angular/core';
import { WorkspacePage } from '../workspace/workspace-page';
import { Icon } from '../../core/icons';
import { Dialog } from '../../shared/dialog';
@Component({ selector: 'app-users', imports: [Icon, Dialog], templateUrl: './users.html' })
export class UsersPage extends WorkspacePage {}
