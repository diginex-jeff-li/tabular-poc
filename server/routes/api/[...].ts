import { defineHandler, HTTPError } from 'nitro';

// Without this, Nitro answers an unknown /api path with index.html and a 200.
export default defineHandler((event) => {
  throw new HTTPError(
    `No API route ${event.req.method} ${event.url.pathname}`,
    {
      status: 404,
    },
  );
});
