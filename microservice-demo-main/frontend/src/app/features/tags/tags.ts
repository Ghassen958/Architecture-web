import { Component } from '@angular/core';
import { WorkspacePage } from '../workspace/workspace-page';
import { Icon } from '../../core/icons';
import { Dialog } from '../../shared/dialog';
@Component({ selector: 'app-tags', imports: [Icon, Dialog], templateUrl: './tags.html' })
export class TagsPage extends WorkspacePage {}
