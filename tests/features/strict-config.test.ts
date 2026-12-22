/**
 * `--strict-config`: a run that leaves out part of what its config asks for
 * fails, for projects that use gale as a gate.
 */

import { afterAll, describe, expect, test } from "bun:test";

import { cleanupProjects, config, makeProject, runGale, type RunOptions } from "./helpers";

afterAll(cleanupProjects);

const CLEAN = "a { color: red; }\n";
const RULES = { "block-no-empty": true };

/** A project with a clean `a.css`, so only the config can fail the run. */
const project = (files: Record<string, string>) => makeProject({ "a.css": CLEAN, ...files });

const lint = (files: Record<string, string>, args: string[] = ["a.css"], opts: RunOptions = {}) => {
  const { dir } = project(files);
  return {
    lax: runGale(args, { cwd: dir, ...opts }),
    strict: runGale([...args, "--strict-config"], { cwd: dir, ...opts }),
  };
};

describe("--strict-config", () => {
  test.each([
    ["a rule gale does not implement", config({ "acme/no-foo": true }), "acme/no-foo"],
    ["a rule Stylelint removed", config({ linebreaks: "unix" }), "linebreaks"],
    ["an unknown plugin", config(RULES, { plugins: ["stylelint-acme"] }), "stylelint-acme"],
    ["an extends that does not resolve", config(RULES, { extends: ["./no.json"] }), "no.json"],
    ["an unknown gale preset", config(RULES, { extends: ["gale:acme"] }), "gale:acme"],
    ["an unknown key", config(RULES, { processors: [] }), "processors"],
    [
      "an unknown key in an override",
      config(RULES, { overrides: [{ files: ["*.css"], processors: [] }] }),
      "processors",
    ],
    [
      "an unknown plugin in an override",
      config(RULES, { overrides: [{ files: ["*.css"], plugins: ["stylelint-acme"] }] }),
      "stylelint-acme",
    ],
    [
      "a custom syntax gale cannot parse",
      config(RULES, { customSyntax: "postcss-acme" }),
      "postcss-acme",
    ],
  ])("fails on %s", (_, rc, named) => {
    const { strict } = lint({ ".stylelintrc.json": rc });
    expect(strict.exitCode).toBe(78);
    expect(strict.stderr).toContain(named);
    expect(strict.stderr).toContain("--strict-config");
    expect(strict.stdout).toBe("");
  });

  test("fails on an unknown key that a run without the flag does not mention", () => {
    const { lax, strict } = lint({ ".stylelintrc.json": config(RULES, { processors: [] }) });
    expect([lax.exitCode, lax.stderr]).toEqual([0, ""]);
    expect(strict.exitCode).toBe(78);
  });

  test.each([
    ["plugin", { plugins: ["stylelint-acme"] }, "stylelint-acme"],
    ["key", { processors: [] }, "processors"],
  ])("fails on an unknown %s of an extended config", (_, extra, named) => {
    const { strict } = lint({
      ".stylelintrc.json": config({}, { extends: ["./base.json"] }),
      "base.json": config(RULES, extra),
    });
    expect(strict.exitCode).toBe(78);
    expect(strict.stderr).toContain(named);
  });

  test("fails on what a nested config asks for", () => {
    const { strict } = lint(
      {
        ".stylelintrc.json": config(RULES),
        "sub/.stylelintrc.json": config(RULES, { plugins: ["stylelint-acme"] }),
        "sub/a.css": CLEAN,
      },
      ["sub/a.css"],
    );
    expect(strict.exitCode).toBe(78);
    expect(strict.stderr).toContain("stylelint-acme");
  });

  test("fails on a nested config that does not load", () => {
    const { strict } = lint(
      { ".stylelintrc.json": config(RULES), "sub/.stylelintrc.json": "{", "sub/a.css": CLEAN },
      ["sub/a.css"],
    );
    expect(strict.exitCode).toBe(78);
  });

  test("fails on a style block it cannot lint", () => {
    const { strict } = lint(
      { ".stylelintrc.json": config(RULES), "a.vue": '<style lang="stylus">\na\n</style>\n' },
      ["a.vue"],
    );
    expect(strict.exitCode).toBe(78);
  });

  test("fails on a JavaScript config value it has to drop", () => {
    const { strict } = lint({
      "stylelint.config.js": `module.exports = { rules: { "block-no-empty": [true, { ignore: () => "x" }] } };`,
    });
    expect(strict.exitCode).toBe(78);
    expect(strict.stderr).toContain("dropped");
  });

  test("fails on stdin", () => {
    const { strict } = lint(
      { ".stylelintrc.json": config(RULES, { plugins: ["stylelint-acme"] }) },
      ["--stdin"],
      { stdin: CLEAN },
    );
    expect(strict.exitCode).toBe(78);
  });

  test("fails when no file matches and empty input is allowed", () => {
    const { strict } = lint(
      { ".stylelintrc.json": config(RULES, { plugins: ["stylelint-acme"] }) },
      ["none/*.css", "--allow-empty-input"],
    );
    expect(strict.exitCode).toBe(78);
  });

  test("leaves the files unfixed", () => {
    const p = project({
      ".stylelintrc.json": config({ "color-hex-length": "short" }, { processors: [] }),
      "b.css": "a { color: #ffffff; }\n",
    });
    expect(runGale(["b.css", "--fix", "--strict-config"], { cwd: p.dir }).exitCode).toBe(78);
    expect(p.read("b.css")).toBe("a { color: #ffffff; }\n");
  });

  test("passes a config gale reads in full", () => {
    const { strict } = lint({
      ".stylelintrc.json": config(RULES, {
        $schema: "https://example.com/stylelintrc.json",
        quietDeprecationWarnings: true,
        plugins: ["stylelint-scss"],
        overrides: [{ name: "css", files: ["*.css"], rules: RULES }],
      }),
    });
    expect(strict.stderr).toBe("");
    expect(strict.exitCode).toBe(0);
  });
});
