import { LOCALES } from "@/lib/i18n";
import { SITE } from "@/lib/site";

export const metadata = { title: SITE.name, robots: { index: false } };

// Static export has no server, so pick the language (and the launch page) in the browser.
// - Language: the last one used on Nifkit ("nifkit:lang"), else the browser's languages, else English.
// - Launch page: Settings > Start ("nifkit:start" open/openTool; with ?src=newtab, from the New Tab extension,
//   newtab/newtabTool, default the Start page). With no saved setting it is today's behaviour: the home page.
// Only this root page redirects; /<locale>/ always shows Home. Any error falls back to the plain language pick.
const script = `(function(){var s=${JSON.stringify(LOCALES.map((l) => l.code))},L="en",p;function g(k){try{return localStorage.getItem(k)}catch(e){return null}}var w=g("nifkit:lang");if(w&&s.indexOf(w)>-1)L=w;else{var l=navigator.languages||[navigator.language||"en"];for(var i=0;i<l.length;i++){var c=String(l[i]).toLowerCase().split("-")[0];if(s.indexOf(c)>-1){L=c;break}}}p="/"+L+"/";try{var n=/[?&]src=newtab(&|$)/.test(location.search),c=JSON.parse(g("nifkit:start")||"{}")||{},t=n?c.newtab||"start":c.open,o=n?c.newtabTool:c.openTool;if(t==="start"||t==="bookmarks")p+=t+"/";else if(t==="favourites")p+="#favourites";else if(t==="tool"&&/^[a-z0-9-]+$/.test(o||""))p+=o+"/";else if(t==="last"){var x=g("nifkit:last");var m=x&&/^\\/([a-z]{2,3})\\/[a-z0-9\\/-]*$/.exec(x);if(m&&s.indexOf(m[1])>-1)p=x}}catch(e){}location.replace(p)})()`;

export default function Root() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: script }} />
      <noscript>
        <meta httpEquiv="refresh" content="0; url=/en/" />
      </noscript>
      <main className="mx-auto max-w-xl p-8">
        <h1 className="mb-4 text-lg font-semibold">{SITE.name}</h1>
        <ul className="grid grid-cols-2 gap-1">
          {LOCALES.map((l) => (
            <li key={l.code}>
              <a className="text-brand-primary hover:underline" href={`/${l.code}/`} hrefLang={l.code}>
                {l.name}
              </a>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
