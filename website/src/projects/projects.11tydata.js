// Every file in src/projects/ becomes a case study at /work/<file-name>/ and appears in the portfolio.
export default {
  layout: "layouts/project.njk",
  css: "project",
  permalink: (data) => `/work/${data.page.fileSlug}/`,
  eleventyComputed: {
    metaTitle: (data) => `${data.title} — case study · Ascent Films`,
    metaDescription: (data) => data.description || data.summary,
  },
};
