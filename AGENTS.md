## Development

When starting the dev server, use background mode:

```
astro dev --background
```

Manage the background server with `astro dev stop`, `astro dev status`, and `astro dev logs`.

Use `npm run dev:all` to start Astro in background mode and the Python tools backend together; Ctrl-C stops the processes it started. The Python tools backend is a uv project in `backend/`. Start it in a separate terminal with `npm run backend` when needed; Astro proxies `/api` to `http://127.0.0.1:8001` in dev. Run backend tests with `uv run --directory backend pytest -q`. Benchmark local rembg models with `uv run --directory backend python benchmarks/run.py`. The first background removal or benchmark run downloads model weights to `~/.u2net`.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)
