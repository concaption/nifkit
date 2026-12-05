// A redirect, not an iframe: an iframe would get partitioned storage, so bookmarks and settings would differ
// from the real site. nifkit.com/ reads "New tab (with the Nifkit extension)" in Settings > Start and picks the page.
location.replace("https://nifkit.com/?src=newtab");
