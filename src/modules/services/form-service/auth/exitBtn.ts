import { DataService } from '../../dataService.ts';

export function logout(): void {
  DataService.clearSession();
  window.location.hash = '#login';
}

export function exitBtn(): void {
  document.getElementById('exit-btn')?.addEventListener('click', logout);
}
