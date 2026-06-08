import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { readConfig } from "./config";
import { generateKnowledgePack } from "./generateKnowledgePack";
import { runCppSpike } from "./languages/cpp/analyzer";
import { renderKnowledgePack } from "./renderers/renderKnowledgePack";
import { validateRenderedPack } from "./validators/validateRenderedPack";

function argValue(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

async function generate(args: string[]): Promise<void> {
  const configPath = argValue(args, "--config");
  if (!configPath) throw new Error("Missing --config");
  const config = readConfig(configPath);
  const pack = await generateKnowledgePack(config);
  await renderKnowledgePack(pack, config.output.root);
  const report = await validateRenderedPack(config.output.root);
  if (!report.passed) process.exitCode = 1;
}

async function spike(args: string[]): Promise<void> {
  const configPath = argValue(args, "--config");
  if (!configPath) throw new Error("Missing --config");
  const config = readConfig(configPath);
  const result = runCppSpike(config);
  const outPath = join("spike-notes", `${config.entry.symbol}.json`);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result, null, 2));
}

async function validate(args: string[]): Promise<void> {
  const out = argValue(args, "--out");
  if (!out) throw new Error("Missing --out");
  const report = await validateRenderedPack(out);
  if (!report.passed) process.exitCode = 1;
}

const [command, ...args] = process.argv.slice(2);
if (command === "generate") await generate(args);
else if (command === "spike") await spike(args);
else if (command === "validate") await validate(args);
else throw new Error(`Unknown command: ${command ?? ""}`);
