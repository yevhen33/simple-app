import { qs, setHeaderSignedIn } from '../helper/utils/dom.ts';
import { DataService } from '../services/dataService.ts';
import { confirmBanner } from '../views/templates/confirmEmail.ts';
import {
  startNotifications,
  stopNotifications
} from '../services/notifications/notificationCenter.ts';
import { notFound, routes, type Route } from './routs.ts';

export interface Location {
  path: string;
  params: string;
}

/** "#comments:123" -> { path: "comments", params: "123" }; "" and "#/" -> { path: "/" } */
export function parseHash(hash: string): Location {
  const [path = '', ...rest] = hash.replace(/^#/, '').split(':');
  return { path: path === '' ? '/' : path, params: rest.join(':') };
}

export function resolveRoute(path: string): Route {
  return routes.get(path) ?? notFound;
}

let activeRoute: Route | null = null;
let renderId = 0;

export async function locationHandler(): Promise<void> {
  const { path, params } = parseHash(window.location.hash);
  const route = resolveRoute(path);

  if (!route.accessCheck()) {
    window.location.hash = '#login';
    return;
  }

  activeRoute?.template.destroy?.();
  activeRoute = route;
  const current = ++renderId;

  document.title = route.title;
  document.querySelector('meta[name="description"]')?.setAttribute('content', route.description);

  let page: HTMLElement;
  try {
    page = await route.template.render(params);
  } catch (err) {
    console.error(`Rendering "${path}" failed`, err);
    page = await notFound.template.render(params);
  }
  // A newer navigation started while this page was loading
  if (current !== renderId) return;
  const user = DataService.getCurrent();
  qs(document, '#root').replaceChildren(...confirmBanner(user), page);
  const moderationLink = document.querySelector<HTMLElement>('#nav-moderation');
  if (moderationLink) moderationLink.hidden = !user?.isModerator;
  setHeaderSignedIn(Boolean(user));
  if (user) startNotifications();
  else stopNotifications();
}
