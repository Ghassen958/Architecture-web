import { Component } from '@angular/core';
import { WorkspacePage } from '../workspace/workspace-page';
import { Icon } from '../../core/icons';
import { Dialog } from '../../shared/dialog';
@Component({ selector: 'app-profile', imports: [Icon, Dialog], templateUrl: './profile.html' })
export class ProfilePage extends WorkspacePage {}
