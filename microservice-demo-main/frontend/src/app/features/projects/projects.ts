import { Component } from '@angular/core';
import { WorkspacePage } from '../workspace/workspace-page';
import { Icon } from '../../core/icons';
import { Dialog } from '../../shared/dialog';
@Component({ selector: 'app-projects', imports: [Icon, Dialog], templateUrl: './projects.html' })
export class ProjectsPage extends WorkspacePage {}
