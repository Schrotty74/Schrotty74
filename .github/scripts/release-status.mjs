// Updates the status lines (version, downloads) in README.md and README.de.md.
// Only the text between "<!-- release-status:REPO:start -->" and
// "<!-- release-status:REPO:end -->" changes. To add a project, add these two
// comments with any line between them. Collections ("Status: Collection") stay as they are.
import { readFileSync, writeFileSync } from "node:fs";

const OWNER = "Schrotty74";
const TEXT = {
  "README.md": { dev: "Development", dmg: "Download DMG", zip: "Download ZIP", ipk: "Download IPK" },
  "README.de.md": { dev: "Entwicklung", dmg: "DMG herunterladen", zip: "ZIP herunterladen", ipk: "IPK herunterladen" }
};
const IPK_LABEL = { TunerAtlas: "Homebrew Catalog Browser Mod (TV-IPK)" };
const BLOCK = /(<!-- release-status:([\w.-]+):start -->\r?\n)([\s\S]*?)(\r?\n<!-- release-status:\2:end -->)/g;
const COLLECTION = /\*\*Status:\*\* (Collection|Sammlung)/;

const time = release => Date.parse(release.published_at || release.created_at) || 0;

async function releases(repo) {
  const response = await fetch(`https://api.github.com/repos/${OWNER}/${repo}/releases?per_page=100`, {
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(process.env.GH_TOKEN ? { Authorization: `Bearer ${process.env.GH_TOKEN}` } : {})
    }
  });
  if (!response.ok) throw new Error(`${repo}: GitHub answered ${response.status}`);
  return (await response.json()).filter(release => !release.draft).sort((a, b) => time(b) - time(a));
}

function statusLine(repo, list, text) {
  const beta = list.find(release => release.prerelease);
  const final = list.find(release => !release.prerelease);
  if (!list.length) return `**Status:** ${text.dev}`;
  const link = release => `[${release.tag_name}](https://github.com/${OWNER}/${repo}/releases/tag/${release.tag_name})`;
  const parts = [];
  if (beta) parts.push(`Beta ${link(beta)}`);
  if (final) parts.push(`Final ${link(final)}`);
  // Downloads come from the newest release, whether beta or final.
  for (const type of ["dmg", "zip", "ipk"]) {
    const file = list[0].assets.find(asset => asset.name.toLowerCase().endsWith(`.${type}`));
    if (file) parts.push(`[${(type === "ipk" && IPK_LABEL[repo]) || text[type]}](${file.browser_download_url})`);
  }
  return `**Status:** ${parts.join(" · ")}`;
}

const pages = Object.keys(TEXT).map(name => [name, readFileSync(name, "utf8")]);
const repos = new Set(pages.flatMap(([, page]) =>
  [...page.matchAll(BLOCK)].filter(block => !COLLECTION.test(block[3])).map(block => block[2])));
if (!repos.size) throw new Error("No status blocks found");

// Read everything first: if one request fails, nothing is written.
const data = Object.fromEntries(await Promise.all([...repos].map(async repo => [repo, await releases(repo)])));
for (const [name, page] of pages) {
  const updated = page.replace(BLOCK, (all, start, repo, line, end) =>
    data[repo] ? start + statusLine(repo, data[repo], TEXT[name]) + end : all);
  if (updated !== page) writeFileSync(name, updated);
  console.log(`${name}: ${updated === page ? "already up to date" : "updated"} (${repos.size} projects)`);
}
