# Ascent Films website

The production site, built with [Eleventy](https://www.11ty.dev/). Templates hold the layout; all content lives in plain files, so editing text, projects or people never means touching HTML.

## Run it locally

```bash
cd website
npm install
npm start          # http://localhost:8792, rebuilds on every save
npm run build      # writes the finished site to website/_site/
```

## Where the content lives

| What | File | Shows on |
| --- | --- | --- |
| Email, Calendly, address, socials, headline stats, form options, analytics | `src/_data/settings.json` | Every page |
| Page titles, search descriptions, hero and intro text | `src/_data/pages.json` | Home, Portfolio, About |
| Projects (one file each) | `src/projects/*.md` | Home carousel, Portfolio, `/work/<file-name>/` |
| Services | `src/_data/services.json` | Home |
| How we work steps | `src/_data/process.json` | Home, About |
| Testimonials | `src/_data/testimonials.json` | Home |
| Team | `src/_data/team.json` | About |
| Client logos | `src/_data/clients.json` | Home |
| FAQ | `src/_data/faq.json` | Home |
| Images and videos | `src/assets/` | Referenced as `/assets/...` |

### Projects

- The file name becomes the address: `src/projects/high-fly.md` → `/work/high-fly/`.
- `order` sets the position in the portfolio; `featured: true` adds it to the Home carousel.
- `tag` picks the portfolio filter (`promo`, `social`, `brand`, `tvc`, `event`). Filter labels are in `settings.json` → `categories`; keep the keys in step with the Pages CMS select in `/.pages.yml`.
- Only `title`, `client`, `category`, `type`, `tag`, `year`, `order`, `thumbnail` and `summary` are required. Each case-study section (goal and concept, challenges and lessons, palette, behind the scenes, results, credits) appears only when its fields are filled in. `skydive-australia.md` shows every field in use.
- "More like this" is automatic: same filter first, then portfolio order.

### Videos

Cloudflare Pages won't publish a single file over 25 MB. Keep hover clips and hero loops short (720p, under ~10 MB). Host full-length films on Vimeo or YouTube and put the link in `full_film`.

## Editing in the browser (Pages CMS)

`/.pages.yml` at the repo root configures [Pages CMS](https://pagescms.org): sign in at app.pagescms.org with GitHub, open the repository, and every content file above gets a form, with image upload into `src/assets/`. Saving makes a commit; the host rebuilds the site in about a minute. Paths in `.pages.yml` start with `website/`; drop that prefix if the site moves to its own repository.

## Enquiry form

The form on every page posts to `/api/enquiry`, a Cloudflare Pages Function in `functions/api/enquiry.js`. It checks the fields, the honeypot and Cloudflare Turnstile, then at the same time emails the team, adds a card to Notion and sends the visitor an auto-reply. The enquiry counts as received if the team email **or** the Notion card works; if both fail, the visitor is told to email instead. Failures are logged in Cloudflare (Pages project → Functions → Logs).

It only runs on Cloudflare, so on the GitHub Pages review link and in `npm start` the form shows "That didn't send". `npm test` checks the function with fake services.

### Setup

1. **Turnstile:** Cloudflare dashboard → Turnstile → add a widget for the domain (mode: Managed). Put the **site key** in `settings.json` → `form.turnstile_site_key` (or Pages CMS → Site settings) and the **secret key** in `TURNSTILE_SECRET`. The form refuses everything until both are set.
2. **Email (Resend):** create an account, add and verify the domain `send.ascent.film` (its DNS records go in Cloudflare), create an API key.
3. **Notion:** create an internal integration at notion.so/profile/integrations, then share the Enquiries database with it (database ⋯ → Connections). The database ID is the 32-character code in its URL.
4. Add the variables below in Cloudflare → Pages project → Settings → Variables and secrets (as **Secrets**), then redeploy.
5. Optional: Cloudflare → Security → WAF → rate limiting rule on `/api/enquiry` (e.g. 5 requests a minute per IP).

| Variable | Value | Needed for |
| --- | --- | --- |
| `TURNSTILE_SECRET` | Turnstile secret key | Always |
| `RESEND_API_KEY` | Resend API key | Team email and auto-reply |
| `FROM_EMAIL` | `Ascent Films <hello@send.ascent.film>` | Team email and auto-reply |
| `TEAM_EMAIL` | Optional; defaults to `email` in `settings.json` | Where enquiries go |
| `NOTION_TOKEN` | The integration's secret | Notion card |
| `NOTION_DB_ID` | Enquiries database ID | Notion card |

Email and Notion each switch on once their variables are set, so the form can launch with email only.

### Notion "Enquiries" database

The function fills these properties, so the names and types must match exactly: **Name** (title), **Email** (email), **Project type** (select), **Budget** (select), **Message** (text), **Page** (URL), **Status** (status, with an option called `New`). Add anything the team needs on top, for example Owner (person), Next action (date), Notes (text).

For local testing with the real services, Turnstile's test keys always pass: site key `1x00000000000000000000AA`, secret `1x0000000000000000000000000000000AA`.

## Templates and styles

- `src/_includes/layouts/base.njk`: shared page shell (head and SEO tags, nav, CTA, contact form, footer)
- `src/_includes/layouts/project.njk`: the case-study page
- `src/_includes/partials/`: nav, CTA, contact form, footer, project card, How we work timeline
- `src/index.njk`, `work.njk`, `about.njk`, `404.njk`: the pages
- `src/style.css` and `src/site.js` are shared by every page; `src/css/<page>.css` holds page-only styles
- CSS/JS links get a `?v=` fingerprint from the file's contents automatically, so visitors never get a stale copy

## Deploying (Cloudflare Pages)

| Setting | Value |
| --- | --- |
| Root directory | `website` |
| Build command | `npm run build` |
| Output directory | `_site` |
| Node version | 18 or newer (`NODE_VERSION=22` environment variable) |

`src/_redirects` sends the old `.html` addresses (`/work.html`, `/about.html`, `/project.html`) to the new ones.

To publish a copy in a subfolder (for example a GitHub Pages review link), build with a path prefix and every link is adjusted: `npx @11ty/eleventy --pathprefix=/ascent-film/website/`.
