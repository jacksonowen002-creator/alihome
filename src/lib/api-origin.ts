/** Where the site's server reaches the API (also used by next.config.ts for the /v1 proxy). */
export const STAGING_API = "https://srv2268952.hstgr.cloud";
export const API_ORIGIN = process.env.API_ORIGIN || (process.env.VERCEL ? STAGING_API : "");
