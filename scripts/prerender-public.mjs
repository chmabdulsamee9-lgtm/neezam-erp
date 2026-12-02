// After `vite build`: one HTML file per public marketing page (dist/<path>.html, served by Cloudflare Pages at /<path>)
// with its own title, description, canonical, Open Graph, JSON-LD (BreadcrumbList, FAQPage) and the page's text in
// plain HTML, so search engines and AI crawlers that do not run JavaScript still read every page. React replaces the
// #root content on load, so people see exactly the same site as before. Also writes dist/sitemap.xml and dist/llms.txt.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGES, PAGE_ORDER, PAGE_PATH } from '../src/pages/public/landing/pages.js';
import { COMPARE_ORDER } from '../src/pages/public/landing/compare.js';
import { CONTENT, PLANS } from '../src/pages/public/landing/content.js';
import { LEGAL } from '../src/pages/public/legal.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const SITE = 'https://eneezam.com';
const TODAY = new Date().toISOString().slice(0, 10);
const en = PAGES.en;
const C = CONTENT.en;

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
const rs = (n) => `Rs ${Number(n).toLocaleString('en-US')}`;

// search titles / descriptions per product page (English keywords people type in Pakistan)
const SEO = {
  orders: ['Order Management System for COD Brands in Pakistan', 'One order list for Shopify and your own store: WhatsApp confirmation, fake and duplicate order checks, address match and one-click courier booking.'],
  store: ['Online Store Builder with COD Checkout in Pakistan', 'Your own online store on your own domain with a cash on delivery checkout made for Pakistan, themes, Theme Editor and Neezi AI setup.'],
  shopify: ['Shopify Order Management and Courier Booking for Pakistan', 'Connect Shopify: orders, products and fulfilment sync with eNeezam for WhatsApp confirmation, courier booking, returns and profit.'],
  whatsapp: ['WhatsApp Order Confirmation for COD Orders in Pakistan', 'Customers confirm, cancel or fix their address on WhatsApp. Dispatch and delivery updates go out automatically.'],
  courier: ['Courier Booking Software for Pakistan (Bulk Booking and Tracking)', 'Book approved COD orders on your courier in one click, track every parcel and match COD payments, returns and charges.'],
  returns: ['COD Returns Management for Pakistani Online Stores', 'Track returns, reasons and losses per order, product and courier, and cut return rates with confirmation and address checks.'],
  products: ['Inventory and Product Costing Software for Online Sellers in Pakistan', 'Products, SKUs, stock, product costing and dropshipping suppliers in one place.'],
  ads: ['Meta Ads Profit Tracking for COD Brands (Real ROAS)', 'Meta campaigns, ad sets and ads inside eNeezam with spend, orders, delivered orders and real profit per product.'],
  meta: ['Meta Pixel and Conversions API for Pakistani Online Stores', 'Connect Meta to your store for pixel and server-side events, and manage ads with real order data.'],
  neezi: ['Neezi AI: AI Store Builder for Pakistani Brands', 'Neezi AI launches your online store, writes product listings and designs your theme.'],
  finance: ['Profit and Loss, COD Reconciliation and Supplier Ledger', 'Real profit per order and product after cost, courier charges, returns and ads, with supplier ledgers and statements.'],
  analytics: ['E-commerce Analytics for COD Brands in Pakistan', 'Sales, delivery ratio, returns, cities, products and ad performance in one dashboard.'],
  team: ['Team Roles and Staff Access for Order Management', 'Separate logins for every staff member with roles, call status and remarks on every order.'],
  'vs-shopify': ['eNeezam vs Shopify: The Shopify Alternative for Pakistan', 'Compare eNeezam and Shopify for Pakistani COD brands: plans in rupees, COD checkout, WhatsApp confirmation, courier booking and real profit in one system.'],
  'vs-courier-portals': ['eNeezam vs Courier Portals: All Couriers in One Booking Screen', 'Stop juggling courier portals: confirm orders, check addresses, book, track and reconcile COD on all couriers from one system.'],
  'vs-ad-agency': ['eNeezam vs Ad Agency: Real Profit of Every Meta Ad', 'See the real profit of every Meta ad after delivery, returns and product cost, with or without an agency.'],
  'vs-web-developer': ['eNeezam vs Web Developer: Launch Your Online Store Today', 'No developer needed: Neezi AI launches your store, you edit it in the Theme Editor, with a COD checkout and orders in one system.'],
  dropshipping: ['Dropshipping and Reseller Software for Pakistan', 'Sell supplier products with a COD store, order confirmation, courier booking and a separate ledger and profit per supplier.'],
};

const HOME_TITLE = 'eNeezam | Pakistan ke COD Brands ka Order Management System';
const HOME_DESC = 'Orders, WhatsApp confirmation, courier booking, returns, Meta ads aur profit, sab ek system mein. Pakistani COD brands ke liye apna online store bhi.';

function navHtml() {
  const link = (href, t) => `<li><a href="${href}">${esc(t)}</a></li>`;
  return `<nav aria-label="Site"><ul>${link('/', 'Home')}${PAGE_ORDER.map((s) => link(PAGE_PATH[s], en[s].nav)).join('')}${COMPARE_ORDER.map((s) => link(PAGE_PATH[s], en[s].nav)).join('')}${link('/pricing', 'Pricing')}${link('/about', 'About')}${link('/contact', 'Contact')}${link('/faq', 'FAQ')}${link('/blog', 'Blog')}</ul></nav>`;
}

function productBody(p) {
  return `<h1>${esc(p.title)}</h1><p>${esc(p.sub)}</p>`
    + `<h2>${esc(p.problem.t)}</h2><ul>${p.problem.points.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`
    + `<h2>What you get</h2>${p.features.map((f) => `<h3>${esc(f.t)}</h3><p>${esc(f.d)}</p>`).join('')}`
    + `<h2>How it works</h2><ol>${p.steps.map((s) => `<li><strong>${esc(s.t)}</strong>: ${esc(s.d)}</li>`).join('')}</ol>`
    + `<h2>Frequently asked questions</h2>${p.faq.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join('')}`;
}

function plansHtml() {
  return `<h2>${esc(C.pricingTitle)}</h2><ul>${PLANS.map((pl) => `<li><strong>${esc(pl.id[0].toUpperCase() + pl.id.slice(1))}</strong>: ${rs(pl.price)} / month. Staff ${pl.limits.staff}, ads ${pl.limits.ads}, ad budget up to ${rs(pl.limits.budget)}, WhatsApp messages ${pl.limits.wa.toLocaleString('en-US')}. Unlimited orders.</li>`).join('')}</ul>`;
}

function homeBody() {
  return `<h1>eNeezam: ${esc(C.hero.title1)} ${esc(C.hero.title2)}</h1><p>${esc(C.hero.sub)}</p>`
    + `<h2>${esc(C.featuresTitle)}</h2>${C.features.map((f) => `<h3>${esc(f.t)}</h3><p>${esc(f.d)}</p>`).join('')}`
    + plansHtml()
    + `<h2>${esc(C.faqTitle)}</h2>${C.faq.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join('')}`;
}

const crumbs = (items) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${SITE}${path}` })) });
const faqLd = (faq) => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) });

// every public page: path, title, description, body HTML, extra JSON-LD
const routes = [{ path: '/', title: HOME_TITLE, desc: HOME_DESC, body: homeBody(), ld: [] }];
for (const s of [...PAGE_ORDER, ...COMPARE_ORDER]) {
  const p = en[s];
  const [t, d] = SEO[s] || [p.title, p.sub];
  routes.push({ path: PAGE_PATH[s], title: `${t} | eNeezam`, desc: d, body: productBody(p), ld: [crumbs([['Home', '/'], [p.nav, PAGE_PATH[s]]]), faqLd(p.faq)] });
}
routes.push(
  { path: '/pricing', title: 'eNeezam Pricing: Order Management Plans in Rupees (Pakistan)', desc: `Essential ${rs(PLANS[0].price)}, Grow ${rs(PLANS[1].price)} and Advance ${rs(PLANS[2].price)} per month. Unlimited orders on every plan, Shopify connect, courier booking, WhatsApp and online store included.`, body: `<h1>eNeezam pricing</h1><p>${esc(C.pricingSub)}</p>${plansHtml()}`, ld: [crumbs([['Home', '/'], ['Pricing', '/pricing']])] },
  { path: '/about', title: 'About eNeezam | Built in Pakistan for COD Brands', desc: 'eNeezam started as the tools a Pakistani COD brand built for itself: order approval, courier booking, returns and profit. Now one system for the whole business.', body: '<h1>About eNeezam</h1>', ld: [] },
  { path: '/contact', title: 'Contact eNeezam | Demo, Pricing and Setup', desc: `Talk to eNeezam about a demo, pricing or setup. ${LEGAL.contactEmail} · ${LEGAL.phone}.`, body: `<h1>Contact eNeezam</h1><p>Email: ${esc(LEGAL.contactEmail)}. Phone / WhatsApp: ${esc(LEGAL.phone)}. Address: ${esc(LEGAL.address)}.</p>`, ld: [] },
  { path: '/faq', title: 'eNeezam FAQ | Plans, Shopify, WhatsApp and Couriers', desc: 'Answers about eNeezam plans, orders, Shopify connect, WhatsApp messages, couriers, refunds and setup.', body: `<h1>Frequently asked questions</h1>${C.faq.map((f) => `<h2>${esc(f.q)}</h2><p>${esc(f.a)}</p>`).join('')}`, ld: [faqLd(C.faq)] },
  { path: '/privacy', title: 'Privacy Policy | eNeezam', desc: 'How eNeezam collects, uses and protects merchant and customer data.', body: '<h1>Privacy Policy</h1>', ld: [] },
  { path: '/terms', title: 'Terms of Service | eNeezam', desc: 'The terms for using eNeezam.', body: '<h1>Terms of Service</h1>', ld: [] },
  { path: '/refund-policy', title: 'Refund and Return Policy | eNeezam', desc: 'eNeezam plan refunds and returns.', body: '<h1>Refund and Return Policy</h1>', ld: [] },
  { path: '/shipping-policy', title: 'Shipping and Delivery Policy | eNeezam', desc: 'How eNeezam delivers its service and plans.', body: '<h1>Shipping and Delivery Policy</h1>', ld: [] },
);

const template = readFileSync(join(DIST, 'index.html'), 'utf8');

function pageHtml(r) {
  const url = `${SITE}${r.path}`;
  let h = template;
  const swap = (re, val) => { if (!re.test(h)) throw new Error(`prerender: ${re} not found in dist/index.html`); h = h.replace(re, val); };
  swap(/<title>[^<]*<\/title>/, `<title>${esc(r.title)}</title>`);
  swap(/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${esc(r.desc)}" />`);
  swap(/<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${url}" />`);
  swap(/<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${url}" />`);
  swap(/<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${esc(r.title)}" />`);
  swap(/<meta property="og:description" content="[^"]*" \/>/, `<meta property="og:description" content="${esc(r.desc)}" />`);
  swap(/<meta name="twitter:title" content="[^"]*" \/>/, `<meta name="twitter:title" content="${esc(r.title)}" />`);
  swap(/<meta name="twitter:description" content="[^"]*" \/>/, `<meta name="twitter:description" content="${esc(r.desc)}" />`);
  const ld = r.ld.map((d) => `<script type="application/ld+json">${json(d)}</script>`).join('');
  if (ld) h = h.replace('</head>', `    ${ld}\n  </head>`);
  // the page text for crawlers that do not run JavaScript; React replaces #root on load
  const text = `<div class="seo-static" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:normal">${navHtml()}<main>${r.body}</main></div>`;
  swap(/<div id="root">/, `<div id="root">${text}`);
  return h;
}

for (const r of routes) {
  const file = r.path === '/' ? join(DIST, 'index.html') : join(DIST, `${r.path.slice(1)}.html`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, pageHtml(r));
}

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${routes.map((r) => `  <url><loc>${SITE}${r.path}</loc><lastmod>${TODAY}</lastmod><priority>${r.path === '/' ? '1.0' : r.path.startsWith('/compare') || r.path.startsWith('/solutions') || r.path === '/pricing' ? '0.8' : '0.4'}</priority></url>`).join('\n')}\n</urlset>\n`;
writeFileSync(join(DIST, 'sitemap.xml'), sitemap);

// llms.txt (llmstxt.org): a plain summary for AI assistants
const llms = `# eNeezam

> eNeezam (eneezam.com) is an order management system and online store builder for Pakistani cash on delivery (COD) and D2C brands. Orders from Shopify and the eNeezam store, WhatsApp order confirmation, courier booking and tracking, returns, Meta ads with real profit, inventory, dropshipping suppliers and profit and loss, in one system. Built in Pakistan, priced in Pakistani rupees.

Plans (per month, unlimited orders on every plan): ${PLANS.map((p) => `${p.id[0].toUpperCase() + p.id.slice(1)} ${rs(p.price)}`).join(', ')}.
Contact: ${LEGAL.contactEmail}, ${LEGAL.phone}. Address: ${LEGAL.address}.

## Product
${PAGE_ORDER.map((s) => `- [${en[s].nav}](${SITE}${PAGE_PATH[s]}): ${(SEO[s] || [])[1] || en[s].sub}`).join('\n')}

## Compare
${COMPARE_ORDER.map((s) => `- [${en[s].nav}](${SITE}${PAGE_PATH[s]}): ${(SEO[s] || [])[1] || en[s].sub}`).join('\n')}

## Company
- [Pricing](${SITE}/pricing)
- [About](${SITE}/about)
- [Contact](${SITE}/contact)
- [FAQ](${SITE}/faq)
- [Blog: guides for Pakistani online sellers](${SITE}/blog)
`;
writeFileSync(join(DIST, 'llms.txt'), llms);
console.log(`prerender: ${routes.length} pages, sitemap.xml, llms.txt`);
