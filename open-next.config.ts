import { defineCloudflareConfig } from "@opennextjs/cloudflare";

export default {
  ...defineCloudflareConfig(),
  // `npm run build` runs OpenNext (so Cloudflare's default build command
  // produces .open-next/worker.js); OpenNext itself runs plain `next build`.
  buildCommand: "npm run build:next",
};
