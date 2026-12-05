<?xml version="1.0" encoding="UTF-8"?>
<!-- Renders /sitemap.xml and /sitemaps/*.xml as a readable page in browsers. Crawlers read the raw XML and ignore this. -->
<xsl:stylesheet version="1.0"
  xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
  xmlns:sm="http://www.sitemaps.org/schemas/sitemap/0.9"
  xmlns:xhtml="http://www.w3.org/1999/xhtml"
  xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"
  exclude-result-prefixes="sm xhtml image">
  <xsl:output method="html" encoding="UTF-8" indent="no" doctype-system="about:legacy-compat"/>

  <xsl:template match="/">
    <html lang="en">
      <head>
        <meta charset="utf-8"/>
        <meta name="viewport" content="width=device-width, initial-scale=1"/>
        <meta name="robots" content="noindex"/>
        <title>
          <xsl:choose>
            <xsl:when test="sm:sitemapindex">Sitemap index · Nifkit</xsl:when>
            <xsl:otherwise>Sitemap · Nifkit</xsl:otherwise>
          </xsl:choose>
        </title>
        <style>
          :root { color-scheme: light dark; --bg: #fafaf9; --card: #fff; --text: #1c1917; --muted: #78716c; --line: #e7e5e4; --brand: #ea580c; --chip: #f5f5f4; }
          @media (prefers-color-scheme: dark) { :root { --bg: #0c0a09; --card: #1c1917; --text: #f5f5f4; --muted: #a8a29e; --line: #292524; --brand: #fb923c; --chip: #292524; } }
          * { box-sizing: border-box; }
          body { margin: 0; background: var(--bg); color: var(--text); font: 14px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
          main { max-width: 1100px; margin: 0 auto; padding: 32px 16px 64px; }
          header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px 16px; margin-bottom: 20px; }
          h1 { font-size: 22px; margin: 0; letter-spacing: -0.01em; }
          .muted { color: var(--muted); }
          a { color: var(--brand); text-decoration: none; }
          a:hover { text-decoration: underline; }
          .note { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; margin-bottom: 16px; color: var(--muted); }
          .card { background: var(--card); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; }
          table { width: 100%; border-collapse: collapse; }
          th, td { text-align: start; padding: 9px 14px; border-bottom: 1px solid var(--line); vertical-align: top; }
          th { font-size: 12px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; background: var(--chip); position: sticky; top: 0; }
          tr:last-child td { border-bottom: 0; }
          td.url { word-break: break-all; }
          td.num, th.num { text-align: end; white-space: nowrap; font-variant-numeric: tabular-nums; }
          .chip { display: inline-block; padding: 1px 8px; border-radius: 999px; background: var(--chip); color: var(--muted); font-size: 12px; }
          @media (max-width: 640px) { .hide-sm { display: none; } th, td { padding: 8px 10px; } }
        </style>
      </head>
      <body>
        <main>
          <xsl:apply-templates/>
        </main>
      </body>
    </html>
  </xsl:template>

  <xsl:template match="sm:sitemapindex">
    <header>
      <h1>Nifkit sitemap index</h1>
      <span class="muted"><xsl:value-of select="count(sm:sitemap)"/> sitemaps</span>
      <a href="/">nifkit.com</a>
    </header>
    <p class="note">This is the XML sitemap search engines read. Each language has a pages file (home, categories, tags) and a tools file. People may prefer the <a href="/en/sitemap/">HTML sitemap</a>.</p>
    <div class="card">
      <table>
        <thead><tr><th>Sitemap</th><th class="num">Last modified</th></tr></thead>
        <tbody>
          <xsl:for-each select="sm:sitemap">
            <tr>
              <td class="url"><a href="{sm:loc}"><xsl:value-of select="sm:loc"/></a></td>
              <td class="num"><xsl:value-of select="substring(sm:lastmod, 1, 10)"/></td>
            </tr>
          </xsl:for-each>
        </tbody>
      </table>
    </div>
  </xsl:template>

  <xsl:template match="sm:urlset">
    <header>
      <h1>Nifkit sitemap</h1>
      <span class="muted"><xsl:value-of select="count(sm:url)"/> URLs</span>
      <a href="/sitemap.xml">All sitemaps</a>
    </header>
    <div class="card">
      <table>
        <thead><tr><th>URL</th><th class="num hide-sm">Languages</th><th class="num hide-sm">Image</th><th class="num">Last modified</th></tr></thead>
        <tbody>
          <xsl:for-each select="sm:url">
            <tr>
              <td class="url"><a href="{sm:loc}"><xsl:value-of select="sm:loc"/></a></td>
              <td class="num hide-sm"><span class="chip"><xsl:value-of select="count(xhtml:link)"/></span></td>
              <td class="num hide-sm">
                <xsl:if test="image:image"><a href="{image:image/image:loc}">view</a></xsl:if>
              </td>
              <td class="num"><xsl:value-of select="substring(sm:lastmod, 1, 10)"/></td>
            </tr>
          </xsl:for-each>
        </tbody>
      </table>
    </div>
  </xsl:template>
</xsl:stylesheet>
