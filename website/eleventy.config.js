import { HtmlBasePlugin } from "@11ty/eleventy";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export default function (eleventyConfig) {
  // Write site URLs as "/assets/x.webp"; the plugin adds the path prefix when the site is built into a subfolder
  // (e.g. `npx eleventy --pathprefix=/ascent-film/website/` for the GitHub Pages review link).
  eleventyConfig.addPlugin(HtmlBasePlugin);

  ["assets", "css", "style.css", "site.js", "favicon.svg", "apple-touch-icon.png", "og-image.jpg", "_redirects"]
    .forEach((p) => eleventyConfig.addPassthroughCopy(`src/${p}`));

  // "/style.css" -> "/style.css?v=1a2b3c4d": the version changes whenever the file does, so nobody gets a stale copy
  eleventyConfig.addFilter("v", (path) => `${path}?v=${createHash("md5").update(readFileSync(`src${path}`)).digest("hex").slice(0, 8)}`);
  eleventyConfig.addFilter("pad2", (n) => String(n).padStart(2, "0"));
  eleventyConfig.addFilter("featured", (projects) => projects.filter((p) => p.data.featured));
  eleventyConfig.addFilter("byTag", (projects, tag) => projects.filter((p) => p.data.tag === tag));
  // case-study footer: same category first, then the portfolio order; never the project itself
  eleventyConfig.addFilter("similar", (projects, url) => {
    const cur = projects.find((p) => p.url === url);
    return projects.filter((p) => p.url !== url)
      .sort((a, b) => (b.data.tag === cur.data.tag) - (a.data.tag === cur.data.tag))
      .slice(0, 3);
  });
  eleventyConfig.addShortcode("year", () => String(new Date().getFullYear()));

  eleventyConfig.addCollection("projects", (api) =>
    api.getFilteredByGlob("src/projects/*.md").sort((a, b) => a.data.order - b.data.order));

  return {
    dir: { input: "src", includes: "_includes", data: "_data" },
    templateFormats: ["njk", "md"],
    markdownTemplateEngine: "njk",
    htmlTemplateEngine: "njk",
  };
}
