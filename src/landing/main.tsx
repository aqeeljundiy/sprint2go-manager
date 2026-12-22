import { loadCaps } from '../caps';
import { applyPricing, type PricingOverride } from '../data/pricing';
import { createRoot } from 'react-dom/client';

// The Clear glass landing page (boards 10), the main one since 22 Dec 2026. An old /v2 link shows the same page at /.
if (/^\/v2(\/|$)/.test(location.pathname)) history.replaceState(history.state, '', `${location.pathname.slice(3) || '/'}${location.search}${location.hash}`);
document.documentElement.classList.add('s2glass');
const page = Promise.all([import('../tokens.css'), import('./glass/glass.css'), import('./glass/GlassLanding')]).then(([, , m]) => m.GlassLanding);

// Prices set in the operator backend: wait briefly for them, never long.
// What the server can do (the desktop download shows only when there's a real release to download).
Promise.race([
  Promise.all([
    fetch('/api/pricing')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { pricing?: PricingOverride } | null) => applyPricing(d?.pricing)),
    loadCaps(),
  ]),
  new Promise((ok) => setTimeout(ok, 700)),
])
  .catch(() => {})
  .finally(() =>
    void page.then((Page) => createRoot(document.getElementById('landing')!).render(<Page />)),
  );
