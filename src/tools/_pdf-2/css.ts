// Print stylesheet shared by Markdown to PDF and Word to PDF.
export type Theme = "clean" | "serif" | "github" | "compact";

const FONTS: Record<Theme, string> = {
  clean: `system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",Arial,sans-serif`,
  serif: `Georgia,"Iowan Old Style","Times New Roman","Noto Serif",serif`,
  github: `-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif`,
  compact: `system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",Arial,sans-serif`,
};

export function markdownCss(theme: Theme, size: number, page: string) {
  const lh = theme === "compact" ? 1.4 : 1.6;
  const gh = theme === "github";
  return `${page}
*{box-sizing:border-box}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font-family:${FONTS[theme]};font-size:${size}pt;line-height:${lh};color:#1f2328;background:#fff;overflow-wrap:break-word}
h1,h2,h3,h4,h5,h6{line-height:1.25;margin:1.4em 0 .5em;break-after:avoid;font-weight:${theme === "serif" ? 700 : 600}}
h1{font-size:2em${gh ? ";padding-bottom:.3em;border-bottom:1px solid #d1d9e0" : ""}}h2{font-size:1.5em${gh ? ";padding-bottom:.3em;border-bottom:1px solid #d1d9e0" : ""}}h3{font-size:1.25em}h4{font-size:1em}
h1:first-child,h2:first-child{margin-top:0}
p,ul,ol,blockquote,pre,table{margin:0 0 ${theme === "compact" ? ".6em" : "1em"}}
ul,ol{padding-inline-start:1.6em}li+li{margin-top:.2em}
a{color:#0969da;text-decoration:none}
img{max-width:100%;height:auto}
blockquote{margin-inline:0;padding:0 1em;color:#59636e;border-inline-start:.25em solid #d1d9e0}
code,kbd,samp{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;font-size:.88em}
:not(pre)>code{padding:.15em .35em;border-radius:4px;background:#f0f2f4}
pre{padding:12px 14px;border-radius:6px;background:#f6f8fa;overflow:hidden;white-space:pre-wrap;break-inside:avoid;line-height:1.45}
pre code{background:none;padding:0}
table{border-collapse:collapse;width:auto;max-width:100%;break-inside:auto}
th,td{border:1px solid #d1d9e0;padding:5px 10px;text-align:start;vertical-align:top}
th{background:#f6f8fa;font-weight:600}
tr{break-inside:avoid}
hr{border:0;border-top:1px solid #d1d9e0;margin:1.5em 0}
input[type=checkbox]{margin-inline-end:.4em}
.page-break{break-after:page}
@media screen{body{max-width:52rem;margin:0 auto;padding:32px 24px}}`;
}
