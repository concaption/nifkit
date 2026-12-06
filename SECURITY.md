# Security and privacy

Nifkit's promise is that files and text stay on the user's device. A tool that leaks data, loads code from an unexpected place, or can be made to run untrusted code is a serious bug.

## Reporting

Please report security or privacy problems privately through GitHub: on this repository, open the **Security** tab and choose **Report a vulnerability**. Include the tool's URL, steps to reproduce, and what is exposed.

Please do not open a public issue for these until a fix is live.

## In scope

- Any tool sending file contents, typed text or other personal data off the device.
- Cross-site scripting, for example through a file, a pasted value or a shared link.
- Third-party code loaded from an unpinned or unexpected source.
- The service worker serving stale or wrong content in a way that could be abused.
