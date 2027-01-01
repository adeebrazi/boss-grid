// Used only by scripts/prerender.mjs: the public pages as the app first draws them, for visitors and search engines that have not run it yet.
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router';
import { Shell } from './App';
import { PUBLIC_PATHS } from './lib/seo';

const draw = (path: string) => renderToStaticMarkup(<StaticRouter location={path}><Shell /></StaticRouter>);

// File name and text. "detail" is the frame of one account, clan or seller; the Worker fills it in (worker/site.ts).
export const pages = () => [...PUBLIC_PATHS.map((path) => [path === '/' ? 'home' : path.slice(1), draw(path)]), ['detail', draw('/accounts/x')]];
export const gameFont = import.meta.env.VITE_GAME_ART !== 'off'; // as src/main.tsx
