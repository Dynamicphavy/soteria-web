/**
 * Builds this Next application into a Cloudflare Worker.
 *
 * Deliberately bare. The defaults give an in-Worker incremental cache, which
 * is right here: almost nothing in this application is cacheable. Every
 * staff page is behind a session and reads a database, and the public forms
 * are POSTs. Adding a KV or R2 cache would be machinery serving no traffic.
 */

import { defineCloudflareConfig } from "@opennextjs/cloudflare";

export default defineCloudflareConfig();
