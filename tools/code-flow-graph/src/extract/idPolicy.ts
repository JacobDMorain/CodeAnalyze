export interface ExpansionIdInput {
  parentGraphId: string;
  expandedSymbol: string;
}

export interface ExpansionIds {
  callNodeId: string;
  childGraphId: string;
  childNodePrefix: string;
  edgePrefix: string;
}

export function slugSymbol(value: string): string {
  const leaf = value.split("::").at(-1) ?? value;
  return leaf
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_+/g, "_");
}

export function graphNamespace(parentGraphId: string): string {
  const match = parentGraphId.match(/^([a-z0-9_]+)\.graph\./i);
  return match?.[1] ? slugSymbol(match[1]) : "gsa";
}

export function parentGraphSlug(parentGraphId: string): string {
  const match = parentGraphId.match(/^[a-z0-9_]+\.graph\.(.+)$/i);
  return match?.[1] ? slugSymbol(match[1]) : slugSymbol(parentGraphId);
}

export function expansionIds(input: ExpansionIdInput): ExpansionIds {
  const namespace = graphNamespace(input.parentGraphId);
  const parentSlug = parentGraphSlug(input.parentGraphId);
  const calleeSlug = slugSymbol(input.expandedSymbol);
  return {
    callNodeId: `${namespace}.${parentSlug}.${calleeSlug}`,
    childGraphId: `${namespace}.graph.${calleeSlug}`,
    childNodePrefix: `${namespace}.${calleeSlug}`,
    edgePrefix: `${namespace}.${calleeSlug}`,
  };
}
