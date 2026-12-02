// eneezam.com/blog pages: rendered by the worker (neezam-erp seo-agent.js, /seo/page) from the published posts.
// Only eneezam.com serves them; other hosts of this Pages project (portal., partners.) are sent to eneezam.com and
// *.pages.dev previews are marked noindex.
export async function seoPage(context) {
  const url = new URL(context.request.url);
  const host = url.hostname;
  if (host.endsWith(".eneezam.com") && host !== "www.eneezam.com") return Response.redirect(`https://eneezam.com${url.pathname}`, 301);
  const res = await fetch(`https://api.eneezam.com/seo/page?path=${encodeURIComponent(url.pathname)}`, { cf: { cacheTtl: 300, cacheEverything: true } });
  const headers = new Headers(res.headers);
  if (host.endsWith(".pages.dev")) headers.set("X-Robots-Tag", "noindex, nofollow");
  return new Response(res.body, { status: res.status, headers });
}
