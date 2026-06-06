import { app } from "./app";
import { env } from "./env";

const server = Bun.serve({
  port: env.PORT,
  fetch: app.fetch,
});

console.log(`Ohonik API listening on http://localhost:${server.port}`);

setInterval(() => {}, 1_000_000_000);
