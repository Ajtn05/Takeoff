import './styles/base.css';
import { requiredElement } from './ui/dom';

type PageModule = { mount: (app: HTMLElement) => void | Promise<void> };
const pages: Record<string, () => Promise<PageModule>> = {
  '/': () => import('./pages/simulator'),
  '/menu': () => import('./pages/menu'),
  '/controller': () => import('./pages/controller'),
  '/practice': () => import('./pages/simulator'),
  '/game': () => import('./pages/game'),
};

const app = requiredElement(document, '#app');
const pathname =
  location.pathname.length > 1 && location.pathname.endsWith('/')
    ? location.pathname.slice(0, -1)
    : location.pathname;
const loadPage = pages[pathname] ?? (() => import('./pages/menu'));
loadPage()
  .then((page) => page.mount(app))
  .catch((error: unknown) => {
    console.error(error);
    const detail =
      pathname === '/controller'
        ? 'Could not load the phone controller. Check your connection and reload.'
        : 'This browser needs WebGL 2. Try a current Chrome or Safari browser, then reload.';
    app.innerHTML = `<main class="fatal"><h1>Takeoff could not start</h1><p>${detail}</p><a href="/menu">Back to menu</a></main>`;
  });
