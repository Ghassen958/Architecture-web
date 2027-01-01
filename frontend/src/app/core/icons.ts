import { Component, input } from '@angular/core';
const paths: Record<string, string> = {
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  folder: 'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  task: 'M9 6h12 M9 12h12 M9 18h12 M3 6l1 1 3-3 M3 12l1 1 3-3 M3 18l1 1 3-3',
  board: 'M3 4h18v16H3z M9 4v16 M15 4v16',
  users:
    'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M20 21v-2a4 4 0 0 0-3-3.9 M16 3.2a4 4 0 0 1 0 7.6',
  tag: 'M3 4h8l10 10-7 7L3 10z M8 8h.01',
  user: 'M20 21v-2a7 7 0 0 0-14 0v2 M13 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  plus: 'M12 5v14 M5 12h14',
  edit: 'M12 20h9 M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z',
  trash: 'M3 6h18 M8 6V4h8v2 M6 6l1 14h10l1-14 M10 10v6 M14 10v6',
  grip: 'M9 5h.01 M15 5h.01 M9 12h.01 M15 12h.01 M9 19h.01 M15 19h.01',
  filter: 'M3 5h18 M6 12h12 M9 19h6',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14 M16 16l5 5',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  eyeOff: 'M3 3l18 18 M10.6 5.1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4 M6.1 6.4A18 18 0 0 0 2 12s3.5 7 10 7c1.7 0 3.2-.5 4.5-1.2 M9.9 9.9a3 3 0 0 0 4.2 4.2',
  chevron: 'M9 18l6-6-6-6',
  down: 'M6 9l6 6 6-6',
  logout: 'M10 4H4v16h6 M14 8l4 4-4 4 M8 12h10',
  menu: 'M3 6h18 M3 12h18 M3 18h18',
  close: 'M6 6l12 12 M18 6L6 18',
  chart: 'M4 20V10 M10 20V4 M16 20v-7 M22 20H2',
  layers: 'M12 3l9 5-9 5-9-5z M3 12l9 5 9-5 M3 16l9 5 9-5',
  arrow: 'M4 12h15 M14 7l5 5-5 5',
  check: 'M4 12l5 5L20 6',
  refresh: 'M20 7v5h-5 M4 17v-5h5 M5 9a8 8 0 0 1 14-2 M19 15a8 8 0 0 1-14 2',
  table: 'M3 4h18v16H3z M3 9h18 M10 9v11',
  cards: 'M3 4h8v7H3z M14 4h7v7h-7z M3 14h8v6H3z M14 14h7v6h-7z',
};
@Component({
  selector: 'app-icon',
  template: `<svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.7"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path [attr.d]="path()" />
  </svg>`,
  styles: [
    ':host{display:inline-flex;width:20px;height:20px;flex-shrink:0}svg{width:100%;height:100%}',
  ],
})
export class Icon {
  name = input.required<string>();
  path() {
    return paths[this.name()] || '';
  }
}
