import type { KnowledgeDocument } from "../model";

function yamlValue(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => JSON.stringify(item)).join(", ")}]`;
  if (typeof value === "string") return JSON.stringify(value);
  return String(value);
}

export function renderDocument(document: KnowledgeDocument): string {
  const frontmatter = Object.entries(document.frontmatter)
    .map(([key, value]) => `${key}: ${yamlValue(value)}`)
    .join("\n");
  const sections = document.sections.map((section) => `## ${section.title}\n\n${section.body}`).join("\n\n");
  return `---\n${frontmatter}\n---\n\n# ${document.title}\n\n${sections}\n`;
}
