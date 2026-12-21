import { loadCaps } from '../caps';
import { applyPricing, type PricingOverride } from '../data/pricing';
import { createRoot } from 'react-dom/client';

// /v2 is the Clear glass landing page (boards 10); / keeps the page it has. Each loads only its own styles.
const glass = /^\/v2(\/|$)/.test(location.pathname);
if (glass) document.documentElement.classList.add('s2glass');
const page = glass
  ? Promise.all([import('../tokens.css'), import('./glass/glass.css'), import('./glass/GlassLanding')]).then(([, , m]) => m.GlassLanding)
  : Promise.all([import('./landing.css'), import('./Landing')]).then(([, m]) => m.Landing);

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
