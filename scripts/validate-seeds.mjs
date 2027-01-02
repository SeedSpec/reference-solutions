import { spawn } from "node:child_process";
import { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const release = JSON.parse(await readFile(path.join(root, "release.json"), "utf8"));
const solutionsRoot = path.join(root, "solutions");

async function pathKind(target) {
  try {
    const info = await stat(target);
    if (info.isFile()) return "file";
    if (info.isDirectory()) return "dir";
    return "other";
  } catch {
    return null;
  }
}

const targetProtocol = release.target_protocol ?? release.protocol_family;

const siblingCli = path.resolve(root, "../seedspec/packages/cli/bin/seedspec.js");
const envCli = process.env.SEEDSPEC_CLI_BIN;
const localCli = envCli
  ? path.resolve(envCli)
  : process.env.SEEDSPEC_USE_NPM_CLI === "1"
    ? null
    : (await pathKind(siblingCli)) === "file"
      ? siblingCli
      : null;

function runCli(args, { input = null, allowFailure = false } = {}) {
  const command = localCli ? process.execPath : "npx";
  const fullArgs = localCli
    ? [localCli, ...args]
    : ["--yes", release.cli, ...args];

  return new Promise((resolve, reject) => {
    const child = spawn(command, fullArgs, {
      cwd: root,
      stdio: ["pipe", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0 && !allowFailure) {
        reject(
          new Error(
            `CLI failed (${code}): ${command} ${fullArgs.join(" ")}\n${stderr || stdout}`
          )
        );
        return;
      }
      resolve({ code, stdout, stderr });
    });
    if (input !== null) {
      child.stdin.write(input);
    }
    child.stdin.end();
  });
}

function parseFrontmatter(markdown) {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) {
    throw new Error("SPEC.md missing YAML frontmatter");
  }
  return parseYaml(match[1]);
}

const solutionDirs = (await readdir(solutionsRoot, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
  .map((entry) => entry.name)
  .sort();

if (solutionDirs.length === 0) {
  throw new Error("No reference solutions found under solutions/");
}

const packages = [];
const byId = new Map();

for (const name of solutionDirs) {
  const solutionDir = path.join(solutionsRoot, name);
  const singleFile = path.join(solutionDir, "SPEC.md");
  const dirPackage = path.join(solutionDir, "seedspec");

  const hasSingleFile = (await pathKind(singleFile)) === "file";
  const hasDirPackage = (await pathKind(dirPackage)) === "dir";

  if (hasSingleFile === hasDirPackage) {
    throw new Error(
      `${name} must provide either solutions/${name}/SPEC.md or solutions/${name}/seedspec/ (not both or neither)`
    );
  }

  const packagePath = hasSingleFile ? singleFile : dirPackage;
  const specFile = hasSingleFile ? singleFile : path.join(dirPackage, "SPEC.md");
  const frontmatter = parseFrontmatter(await readFile(specFile, "utf8"));

  if (frontmatter.target_protocol !== targetProtocol) {
    throw new Error(
      `${name} target_protocol is ${frontmatter.target_protocol}, expected ${targetProtocol}`
    );
  }

  await runCli(["validate", packagePath]);

  const { stdout: digestOut } = await runCli(["digest", packagePath]);
  const digest = digestOut.trim();
  if (!digest.startsWith("sha256:")) {
    throw new Error(`${name} unexpected digest output: ${digest}`);
  }

  const { stdout: inspectOut } = await runCli(["inspect", packagePath, "--json"]);
  const inspection = JSON.parse(inspectOut);

  const { stdout: checkOut } = await runCli(["check", "--strict", "--json", packagePath]);
  const strictCheck = JSON.parse(checkOut);
  if (strictCheck.status !== "pass") {
    throw new Error(`${name} strict check failed: ${JSON.stringify(strictCheck.issues)}`);
  }
  if (strictCheck.coverage.unanchored_criteria.length > 0) {
    throw new Error(
      `${name} has unanchored criteria: ${strictCheck.coverage.unanchored_criteria.join(", ")}`
    );
  }
  if (strictCheck.coverage.unenforceable_criteria.length > 0) {
    throw new Error(
      `${name} has unenforceable criteria: ${strictCheck.coverage.unenforceable_criteria.join(", ")}`
    );
  }

  // Verify single-file stdin parity
  if (hasSingleFile) {
    const raw = await readFile(singleFile, "utf8");
    const { stdout: stdinDigestOut } = await runCli(["digest", "-"], { input: raw });
    if (stdinDigestOut.trim() !== digest) {
      throw new Error(
        `${name} stdin digest (${stdinDigestOut.trim()}) != file digest (${digest})`
      );
    }
    const { stdout: stdinCheckOut } = await runCli(
      ["check", "--strict", "--json", "-"],
      { input: raw }
    );
    const stdinCheck = JSON.parse(stdinCheckOut);
    if (stdinCheck.status !== "pass") {
      throw new Error(`${name} stdin strict check failed`);
    }
  }

  // Verify bundled child packages with strict checks too
  if (hasDirPackage && Array.isArray(frontmatter.bundled_packages)) {
    for (const bundled of frontmatter.bundled_packages) {
      const childPath = path.resolve(dirPackage, bundled.path);
      const { stdout: childDigestOut } = await runCli(["digest", childPath]);
      const childDigest = childDigestOut.trim();
      if (childDigest !== bundled.digest) {
        throw new Error(
          `${name} bundled package ${bundled.id} digest mismatch: pinned ${bundled.digest}, actual ${childDigest}`
        );
      }
      const { stdout: childCheckOut } = await runCli([
        "check",
        "--strict",
        "--json",
        childPath
      ]);
      const childCheck = JSON.parse(childCheckOut);
      if (childCheck.status !== "pass") {
        throw new Error(`${name} bundled package ${bundled.id} failed strict check`);
      }
    }
  }

  // Verify external-section directory packages flatten cleanly into a standalone SPEC.md
  if (hasDirPackage) {
    const hasExternalSections =
      Array.isArray(frontmatter.configuration?.sections) ||
      Array.isArray(frontmatter.prerequisites?.sections) ||
      Array.isArray(frontmatter.success?.sections) ||
      Array.isArray(frontmatter.tasks?.sections) ||
      Array.isArray(frontmatter.capabilities?.sections);

    if (hasExternalSections && !frontmatter.bundled_packages?.length) {
      const { stdout: flattened } = await runCli(["flatten", packagePath, "--inline"]);
      const { stdout: flatCheckOut } = await runCli(
        ["check", "--strict", "--json", "-"],
        { input: flattened }
      );
      const flatCheck = JSON.parse(flatCheckOut);
      if (flatCheck.status !== "pass") {
        throw new Error(`${name} flattened single-file output failed strict check`);
      }
    }
  }

  // Verify realization/.seedspec/project.yaml digest & portable path
  const realizationDir = path.join(solutionDir, "realization");
  const projectFile = path.join(realizationDir, ".seedspec", "project.yaml");
  if ((await pathKind(projectFile)) === "file") {
    const project = parseYaml(await readFile(projectFile, "utf8"));
    if (project.project_version !== targetProtocol) {
      throw new Error(
        `${name} project.yaml project_version is ${project.project_version}, expected ${targetProtocol}`
      );
    }
    if (path.isAbsolute(project.package?.path ?? "")) {
      throw new Error(`${name} project.yaml package.path must be relative, not absolute`);
    }
    const resolvedTarget = path.resolve(realizationDir, project.package.path);
    if (resolvedTarget !== packagePath) {
      throw new Error(
        `${name} project.yaml package.path resolves to ${resolvedTarget}, expected ${packagePath}`
      );
    }
    if (project.package.digest !== digest) {
      throw new Error(
        `${name} project.yaml digest (${project.package.digest}) != package digest (${digest})`
      );
    }
  }

  // Verify external evaluator against runnable realization
  const evaluatorFile = path.join(solutionDir, "evaluator", "evaluate.mjs");
  let evaluatedCriteria = 0;
  if ((await pathKind(evaluatorFile)) === "file") {
    if ((await pathKind(realizationDir)) !== "dir") {
      throw new Error(`${name} has evaluator/evaluate.mjs without realization/`);
    }
    const { stdout: evalOut } = await runCli([
      "check",
      "--strict",
      "--evaluate",
      evaluatorFile,
      "--workspace",
      realizationDir,
      "--json",
      packagePath
    ]);
    const evalReport = JSON.parse(evalOut);
    if (evalReport.status !== "pass") {
      throw new Error(`${name} evaluator check failed`);
    }
    if (!evalReport.verification?.trusted) {
      throw new Error(`${name} evaluator verification was not marked trusted`);
    }
    if (
      evalReport.verification.passed !== evalReport.verification.required ||
      evalReport.verification.required !== evalReport.coverage.criteria.length
    ) {
      throw new Error(
        `${name} evaluator passed ${evalReport.verification.passed}/${evalReport.verification.required} (expected ${evalReport.coverage.criteria.length})`
      );
    }
    evaluatedCriteria = evalReport.verification.passed;
  }

  const record = {
    name,
    id: frontmatter.id,
    version: frontmatter.version,
    kind: frontmatter.kind,
    digest,
    singleFile: hasSingleFile,
    derivedFrom: frontmatter.metadata?.derived_from ?? null,
    criteriaCount: strictCheck.coverage.criteria.length,
    evaluatedCriteria,
    inspection
  };
  packages.push(record);
  byId.set(record.id, record);
}

// Verify derived_from references to sibling reference packages match exact version + digest
for (const pkg of packages) {
  if (!pkg.derivedFrom) continue;
  const upstream = byId.get(pkg.derivedFrom.id);
  if (!upstream) continue;
  if (pkg.derivedFrom.version !== upstream.version) {
    throw new Error(
      `${pkg.name} derived_from.version (${pkg.derivedFrom.version}) != ${upstream.name} (${upstream.version})`
    );
  }
  if (pkg.derivedFrom.digest !== upstream.digest) {
    throw new Error(
      `${pkg.name} derived_from.digest (${pkg.derivedFrom.digest}) != ${upstream.name} (${upstream.digest})`
    );
  }
}

// Negative sanity check: confirm an evaluator rejects a broken realization
const tempBrokenDir = await mkdtemp(path.join(os.tmpdir(), "seedspec-negative-eval-"));
try {
  await mkdir(path.join(tempBrokenDir, "src"), { recursive: true });
  await writeFile(
    path.join(tempBrokenDir, "src/briefing.mjs"),
    `export function createDailyBriefingService() {
  return {
    async setup() {},
    async deliver() { return { status: "sent", receipt: { reportingDate: "1999-01-01", value: 0, state: "broken" } }; }
  };
}\n`,
    "utf8"
  );
  const negativeResult = await runCli(
    [
      "check",
      "--evaluate",
      path.join(solutionsRoot, "daily-metric-briefing", "evaluator", "evaluate.mjs"),
      "--workspace",
      tempBrokenDir,
      "--json",
      path.join(solutionsRoot, "daily-metric-briefing", "seedspec")
    ],
    { allowFailure: true }
  );
  if (negativeResult.code === 0) {
    throw new Error("Negative evaluator check unexpectedly passed against a broken workspace");
  }
  const negativeReport = JSON.parse(negativeResult.stdout);
  if (negativeReport.status !== "fail") {
    throw new Error(`Expected negative evaluator status 'fail', got '${negativeReport.status}'`);
  }
} finally {
  await rm(tempBrokenDir, { recursive: true, force: true });
}

for (const pkg of packages) {
  const mode = pkg.singleFile ? "single-file" : "directory";
  const evalSuffix =
    pkg.evaluatedCriteria > 0
      ? `, evaluated ${pkg.evaluatedCriteria}/${pkg.criteriaCount} trusted`
      : `, ${pkg.criteriaCount} anchored/enforceable criteria`;
  console.log(`Validated ${pkg.name} (${pkg.id}@${pkg.version}, ${mode}${evalSuffix})`);
}

console.log(
  `Verified ${packages.length} reference packages against SeedSpec ${release.release_version} (including derived_from, flatten, project state, and negative evaluator checks)`
);
