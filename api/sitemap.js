import { generateSitemapResponse, renderUrlSetXml } from '../server/services/sitemapService.js';
import { STATIC_SITEMAP_PATHS, buildCanonicalUrl } from '../src/utils/seoUtils.js';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ success: false, error: 'Method not allowed' }));
    return;
  }

  try {
    const part = req.query?.part || null;
    const page = req.query?.page || 1;
    const { xml } = await generateSitemapResponse({ part, page });

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(req.method === 'HEAD' ? '' : xml);
  } catch (err) {
    console.error('[Sitemap Endpoint Notice]:', err?.message || err);
    // Graceful degradation: always return valid 200 XML for static canonical routes rather than failing
    const fallbackEntries = STATIC_SITEMAP_PATHS.map((p) => ({ loc: buildCanonicalUrl(p) }));
    const fallbackXml = renderUrlSetXml(fallbackEntries);

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=120');
    res.end(req.method === 'HEAD' ? '' : fallbackXml);
  }
}
