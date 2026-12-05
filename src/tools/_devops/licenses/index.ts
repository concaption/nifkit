// License index (metadata from github/choosealicense.com). Generated, do not edit.
export type LicenseMeta = { id: string; title: string; spdx: string; permissions: string[]; conditions: string[]; limitations: string[]; placeholders: boolean };
export const LICENSES: LicenseMeta[] = [
 {
  "id": "mit",
  "title": "MIT License",
  "spdx": "MIT",
  "permissions": [
   "commercial-use",
   "modifications",
   "distribution",
   "private-use"
  ],
  "conditions": [
   "include-copyright"
  ],
  "limitations": [
   "liability",
   "warranty"
  ],
  "placeholders": true
 },
 {
  "id": "apache-2.0",
  "title": "Apache License 2.0",
  "spdx": "Apache-2.0",
  "permissions": [
   "commercial-use",
   "modifications",
   "distribution",
   "patent-use",
   "private-use"
  ],
  "conditions": [
   "include-copyright",
   "document-changes"
  ],
  "limitations": [
   "trademark-use",
   "liability",
   "warranty"
  ],
  "placeholders": false
 },
 {
  "id": "gpl-3.0",
  "title": "GNU General Public License v3.0",
  "spdx": "GPL-3.0",
  "permissions": [
   "commercial-use",
   "modifications",
   "distribution",
   "patent-use",
   "private-use"
  ],
  "conditions": [
   "include-copyright",
   "document-changes",
   "disclose-source",
   "same-license"
  ],
  "limitations": [
   "liability",
   "warranty"
  ],
  "placeholders": false
 },
 {
  "id": "bsd-3-clause",
  "title": "BSD 3-Clause \"New\" or \"Revised\" License",
  "spdx": "BSD-3-Clause",
  "permissions": [
   "commercial-use",
   "modifications",
   "distribution",
   "private-use"
  ],
  "conditions": [
   "include-copyright"
  ],
  "limitations": [
   "liability",
   "warranty"
  ],
  "placeholders": true
 },
 {
  "id": "bsd-2-clause",
  "title": "BSD 2-Clause \"Simplified\" License",
  "spdx": "BSD-2-Clause",
  "permissions": [
   "commercial-use",
   "modifications",
   "distribution",
   "private-use"
  ],
  "conditions": [
   "include-copyright"
  ],
  "limitations": [
   "liability",
   "warranty"
  ],
  "placeholders": true
 },
 {
  "id": "isc",
  "title": "ISC License",
  "spdx": "ISC",
  "permissions": [
   "commercial-use",
   "distribution",
   "modifications",
   "private-use"
  ],
  "conditions": [
   "include-copyright"
  ],
  "limitations": [
   "liability",
   "warranty"
  ],
  "placeholders": true
 },
 {
  "id": "mpl-2.0",
  "title": "Mozilla Public License 2.0",
  "spdx": "MPL-2.0",
  "permissions": [
   "commercial-use",
   "modifications",
   "distribution",
   "patent-use",
   "private-use"
  ],
  "conditions": [
   "disclose-source",
   "include-copyright",
   "same-license--file"
  ],
  "limitations": [
   "liability",
   "trademark-use",
   "warranty"
  ],
  "placeholders": false
 },
 {
  "id": "lgpl-3.0",
  "title": "GNU Lesser General Public License v3.0",
  "spdx": "LGPL-3.0",
  "permissions": [
   "commercial-use",
   "modifications",
   "distribution",
   "patent-use",
   "private-use"
  ],
  "conditions": [
   "include-copyright",
   "disclose-source",
   "document-changes",
   "same-license--library"
  ],
  "limitations": [
   "liability",
   "warranty"
  ],
  "placeholders": false
 },
 {
  "id": "agpl-3.0",
  "title": "GNU Affero General Public License v3.0",
  "spdx": "AGPL-3.0",
  "permissions": [
   "commercial-use",
   "modifications",
   "distribution",
   "patent-use",
   "private-use"
  ],
  "conditions": [
   "include-copyright",
   "document-changes",
   "disclose-source",
   "network-use-disclose",
   "same-license"
  ],
  "limitations": [
   "liability",
   "warranty"
  ],
  "placeholders": false
 },
 {
  "id": "gpl-2.0",
  "title": "GNU General Public License v2.0",
  "spdx": "GPL-2.0",
  "permissions": [
   "commercial-use",
   "modifications",
   "distribution",
   "private-use"
  ],
  "conditions": [
   "include-copyright",
   "document-changes",
   "disclose-source",
   "same-license"
  ],
  "limitations": [
   "liability",
   "warranty"
  ],
  "placeholders": false
 },
 {
  "id": "unlicense",
  "title": "The Unlicense",
  "spdx": "Unlicense",
  "permissions": [
   "private-use",
   "commercial-use",
   "modifications",
   "distribution"
  ],
  "conditions": [],
  "limitations": [
   "liability",
   "warranty"
  ],
  "placeholders": false
 },
 {
  "id": "0bsd",
  "title": "BSD Zero Clause License",
  "spdx": "0BSD",
  "permissions": [
   "commercial-use",
   "distribution",
   "modifications",
   "private-use"
  ],
  "conditions": [],
  "limitations": [
   "liability",
   "warranty"
  ],
  "placeholders": true
 },
 {
  "id": "bsl-1.0",
  "title": "Boost Software License 1.0",
  "spdx": "BSL-1.0",
  "permissions": [
   "commercial-use",
   "modifications",
   "distribution",
   "private-use"
  ],
  "conditions": [
   "include-copyright--source"
  ],
  "limitations": [
   "liability",
   "warranty"
  ],
  "placeholders": false
 }
];

export const LOADERS: Record<string, () => Promise<{ default: string }>> = {
  "mit": () => import("./mit"),
  "apache-2.0": () => import("./apache-2.0"),
  "gpl-3.0": () => import("./gpl-3.0"),
  "bsd-3-clause": () => import("./bsd-3-clause"),
  "bsd-2-clause": () => import("./bsd-2-clause"),
  "isc": () => import("./isc"),
  "mpl-2.0": () => import("./mpl-2.0"),
  "lgpl-3.0": () => import("./lgpl-3.0"),
  "agpl-3.0": () => import("./agpl-3.0"),
  "gpl-2.0": () => import("./gpl-2.0"),
  "unlicense": () => import("./unlicense"),
  "0bsd": () => import("./0bsd"),
  "bsl-1.0": () => import("./bsl-1.0"),
};
