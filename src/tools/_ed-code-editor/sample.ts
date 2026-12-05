// A tiny sample project so the editor shows something real on "Try a sample".

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Sample page</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <main class="card">
    <h1>Hello from the code editor</h1>
    <p>Open <strong>View &gt; Preview</strong> to see this page rendered next to the code.</p>
    <ul>
      <li>Multiple files in tabs</li>
      <li>Search and replace with regular expressions</li>
      <li>Format document</li>
    </ul>
  </main>
</body>
</html>
`;

const css = `body{font-family:system-ui,sans-serif;background:#f6f7f9;margin:0;padding:2rem}
.card{max-width:36rem;margin:auto;background:#fff;border-radius:12px;padding:1.5rem;box-shadow:0 2px 12px rgba(0,0,0,.08)}
h1{margin-top:0;color:#ea580c}
`;

const js = `// Try: select "count" and press Ctrl+D to add the next match to the selection.
export function wordCount(text) {
  const words = text.trim().split(/\\s+/).filter(Boolean);
  let count = 0;
  for (const word of words) {
    if (word.length > 2) count++;
  }
  return count;
}

const sentence = "The quick brown fox jumps over the lazy dog";
console.log(wordCount(sentence));
`;

const json = `{"name":"sample-project","version":"1.0.0","private":true,"scripts":{"start":"serve .","test":"node test.js"},"keywords":["demo","editor"],"settings":{"tabSize":2,"wrap":false}}
`;

const md = `# Sample project

This folder shows what the editor can do.

- **index.html** with a live preview
- **style.css** that *Format document* can tidy
- **data.json** on one line: press Shift+Alt+F to format it
- **app.js** with folding and bracket matching

| Shortcut | Action |
| --- | --- |
| Ctrl+F | Find and replace |
| Ctrl+G | Go to line |
| Ctrl+D | Select next match |
`;

export function sampleFiles(): File[] {
  const mk = (name: string, text: string, type: string) => new File([text], name, { type, lastModified: Date.now() });
  return [mk("README.md", md, "text/markdown"), mk("index.html", html, "text/html"), mk("style.css", css, "text/css"), mk("app.js", js, "text/javascript"), mk("data.json", json, "application/json")];
}
