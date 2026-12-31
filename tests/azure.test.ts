import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildSsml, loadAzureCredentials } from "../tools/audio-build/azure.ts";

let dir = "";
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function envFile(text: string) {
  dir = mkdtempSync(join(tmpdir(), "yan-azure-"));
  const file = join(dir, "azure.env");
  writeFileSync(file, text);
  return file;
}

describe("Azure credentials", () => {
  it("reads the env file (export and quotes allowed); the environment wins", () => {
    const file = envFile('export AZURE_SPEECH_KEY="abc"\nAZURE_SPEECH_REGION=westus2\n');
    expect(loadAzureCredentials({}, file)).toEqual({ key: "abc", region: "westus2" });
    expect(loadAzureCredentials({ AZURE_SPEECH_KEY: "env" }, file).key).toBe("env");
  });

  it("refuses missing values and a region that could redirect the key to another host", () => {
    expect(() => loadAzureCredentials({}, envFile("AZURE_SPEECH_KEY=abc\n"))).toThrow(/Set AZURE/);
    const bad = { AZURE_SPEECH_KEY: "abc", AZURE_SPEECH_REGION: "evil.example/#" };
    expect(() => loadAzureCredentials(bad, "/nonexistent")).toThrow(/westus2/);
  });
});

it("escapes text in SSML so pasted characters cannot alter the request", () => {
  expect(buildSsml('a<b>&"c', "v", "th-TH")).toContain("a&lt;b&gt;&amp;&quot;c</voice>");
});
