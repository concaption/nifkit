// Applies the theme setting before first paint (classic script so it runs synchronously).
chrome.storage.sync.get({ theme: "auto" }).then(({ theme }) => {
  if (theme !== "auto") document.documentElement.dataset.theme = theme;
});
