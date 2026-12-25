import { readFileSync } from "node:fs";
import { join } from "node:path";

// Only the server imports this parser. The static export embeds the public guide.
export function getGuide() {
  const markdown = readFileSync(
    join(process.cwd(), "docs/architecture.md"),
    "utf8",
  )
    .replaceAll("\r\n", "\n")
    .trim();
  const [header, ...parts] = markdown.split(/^## /m);
  const [title, intro] = header.split("\n\n");
  const sections = parts.map((part) => {
    const [heading, ...items] = part.trim().split(/^### /m);
    const [name, intro] = heading.trim().split("\n\n");
    const entries = items.map((item) => {
      const [title, summary, ...body] = item.trim().split("\n\n");
      const [id, label, caption] = title.split(" · ");
      const facts = body.map((line) => {
        const match = /^\*\*([^*]+)\*\*\s+(.+)$/s.exec(line);
        if (!match) throw Error("Invalid architecture field in " + title);
        return { term: match[1], text: match[2].trim() };
      });
      if (!id || !label || !caption || !summary || !facts.length)
        throw Error("Incomplete architecture entry " + title);
      return { id, label, caption, summary, facts };
    });
    if (
      !intro ||
      !entries.length ||
      new Set(entries.map((e) => e.id)).size !== entries.length
    )
      throw Error("Invalid architecture section " + name);
    return { name, intro, entries };
  });
  if (
    !intro ||
    sections.length !== 3 ||
    sections[0].entries.map((e) => e.id).join("") !== "ABCDEFGHI"
  )
    throw Error(
      "Check the architecture headings and module IDs against the diagram.",
    );
  return { title: title.replace(/^# /, ""), intro, sections };
}

export type Guide = ReturnType<typeof getGuide>;
