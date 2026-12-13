# Fimo project

This is a Fimo project. Fimo connects content, media, forms, analytics, editing, environments, and hosting to this Next.js application.

## Load the Fimo skills before doing Fimo work

Before writing schema-driven code, running CLI/deploy workflows, or migrating content, load only the
skill relevant to the task. During onboarding, preserve the exact CLI invocation prefix from the
initiating prompt for every operational command; otherwise default to `npx fimo@latest`:

```bash
pnpm exec fimo skills get fimo-code   # match the lockfile; code + framework APIs come from this project runtime
npx fimo@latest skills get fimo-cli   # default prefix; keep the onboarding prefix when one was supplied
```

Use `npm exec fimo`, `yarn fimo`, or `bunx --no-install fimo` instead of `pnpm exec fimo` when that
matches the project lockfile. Add `--ref <doc>` for one reference at a time. Do not load `fimo-cli` for
a code-only task, or use `npx fimo@latest` for project-local code generation and validation.

## Never hardcode editable values

- **Content**: declare a schema, push it, use its generated client, and render with `fimo-next` or `fimo-next/client`.
- **Strings**: use labels and `t('key')`.
- **Media**: use the active framework adapter's `Image` / `Video` primitives. Image and video files go to the media library with `fimo assets upload`, never into `public/` (favicons and the scaffold's own logos excepted).
- **Forms**: use the generated Zod schema and submit helper.

While the homepage says "Welcome to your new Fimo site!", it is the starter's placeholder: replace it on the first real generation. Keep any other homepage, which is the site's own, unless the user asks to replace it.

## Development loop

1. Start the application with the project package manager (`pnpm dev`, `npm run dev`, `yarn dev`, or `bun dev`).
2. Build and verify against the local server.
3. When a unit of work is done, **offer** to deploy: `fimo deploy` for a hosted preview / shareable link, or `fimo deploy --publish` to go live. Deploy on the developer's request or confirmation. The one exception: new-project onboarding creates a single first hosted preview automatically unless the developer said not to deploy. Never publish without an explicit request.

## Project rules

- **Deploy is on-demand**, not a save step. Batch related edits into one deploy.
- Use the selected package manager's committed build-script policy. pnpm projects pin `pnpm@10.26.0` and approve `esbuild` and `fimo` through `pnpm-workspace.yaml#allowBuilds`; Bun projects trust the same packages through `package.json#trustedDependencies`. Run a plain install with the selected manager so local installation matches Preview and production publishing. Review new dependencies before extending the policy; all three paths stop on unreviewed scripts.
- Treat the user's language request as part of setup. The first explicitly requested locale is the primary locale. Load `fimo skills get fimo-cli --ref locales` and use `fimo locales` to configure the exact locale set and default. Never edit `i18n.defaultLocale` or `i18n.locales` directly. If no language is requested, keep `en` and state that choice. `src/locales.ts` reads the synchronized config, so the served language and `<html lang>` follow. Locale configuration does not create locale URLs; implement a URL strategy only when the product asks for one. Never introduce a default-locale environment variable.
- Next's `app` tree is the router and stays authoritative: the default shell is one ordinary root layout plus `/` as the homepage, and unknown paths get Next's native 404. When a product requires locale URLs, implement the framework-native strategy (`[locale]` segments, middleware, cookies, domains, or an i18n library), pass the resolved locale into Fimo server reads and `FimoProvider`, and load `fimo skills get fimo-code --ref frameworks/next/locales` first. Do not impose locale-prefixed URLs on a default-only project.
- `FimoProvider` owns the optional Studio preview runtime. Do not add a preview bridge component, read Fimo preview environment variables, or inject Fimo scripts in application code.
- Keep `.fimo/config.json#routes` as Studio metadata, not as the Next.js router. Describe only URLs the application actually serves; add a `:locale` segment to a route's metadata only after the application implements that locale routing. There, `params.locale.optional: true` means omit the configured default locale from the URL; use `optional: false` only when every locale, including the default, must be prefixed.
- The application owns SEO policy. Keep the root's global SEO wiring and the homepage's explicit route wiring. When creating or adding a page, load `fimo skills get fimo-code --ref frameworks/next/seo` and reuse the established route pattern. Resolve the real pathname and content in that route module; add route viewport wiring only for route-specific theme color. Preserve app-owned metadata and file-based images; Next replaces nested metadata objects rather than merging their fields.
- Keep the robots policy and the sitemap in `src/app/robots.ts` and `src/app/sitemap.ts`. Do not add `public/robots.txt` or `public/sitemap.xml`: the published site ignores them and `next dev` answers 500.
- Keep the sitemap current as pages are added: `src/app/sitemap.ts` lists every route declared in `.fimo/config.json#routes`. Add the pages it cannot list, and give content pages a `lastModified` (the `lastmod` tag) from the content's own update date, never the build date.
- Do not add a second deployment platform.
- Never edit `.fimo/project.json`; it links this directory to the remote project.
- Keep `.fimo/config.json#runtime` true to the code: framework, `dev`/`build`/`install` commands, output directory. Update it when you rename a package script, move the build output, or change framework; the reference is `fimo skills get fimo-code --ref frameworks/hosting`.
- Keep secrets in the Fimo dashboard, not in committed environment files.
- Pass flags to interactive Fimo commands when scripting them.
