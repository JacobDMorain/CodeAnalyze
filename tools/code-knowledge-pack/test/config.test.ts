import { describe, expect, it } from "vitest";
import { normalizeConfig } from "../src/config";

describe("normalizeConfig", () => {
  it("auto-includes entry source and normalizes generated paths to POSIX relative paths", () => {
    const config = normalizeConfig({
      repoRoot: "D:/OrcaSlicer",
      language: "cpp",
      entry: {
        symbol: "entry",
        source: "src\\entry.cpp",
      },
      includeSources: ["src\\helper.hpp"],
      output: {
        root: "docs\\knowledge\\entry",
        formats: ["obsidian", "notebooklm"],
      },
    });

    expect(config.entry.source).toBe("src/entry.cpp");
    expect(config.includeSources).toEqual(["src/helper.hpp"]);
    expect(config.analysisSources).toEqual(["src/entry.cpp", "src/helper.hpp"]);
    expect(config.output.root).toBe("docs/knowledge/entry");
    expect(config.output.pathStyle).toBe("posix-relative");
  });

  it("rejects missing entry symbols", () => {
    expect(() =>
      normalizeConfig({
        repoRoot: ".",
        language: "cpp",
        entry: {
          symbol: "",
          source: "entry.cpp",
        },
        output: {
          root: "out",
          formats: ["obsidian"],
        },
      }),
    ).toThrow(/entry.symbol/);
  });
});
