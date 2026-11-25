import { readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..", "solutions");
const variants = [
  path.join(root, "college-football-dashboard-plain", "seedspec"),
  path.join(root, "college-football-dashboard-andromeda", "seedspec"),
  path.join(root, "college-football-dashboard-linked", "seedspec")
];
const sharedPaths = [
  "SPEC.md",
  path.join("context-modules", "acceptance", "EVAL.md"),
  path.join("context-modules", "capability-college-football-tracking", "BEHAVIOR.md"),
  path.join("context-modules", "configuration", "REFERENCE.md"),
  path.join("context-modules", "context7-current-docs", "context7.md")
];

for (const sharedPath of sharedPaths) {
  const contents = await Promise.all(
    variants.map((variant) => readFile(path.join(variant, sharedPath)))
  );
  for (const bytes of contents.slice(1)) {
    if (!contents[0].equals(bytes)) {
      throw new Error(`Dashboard comparison bytes differ: ${sharedPath}`);
    }
  }
}

console.log(
  "College-football dashboard shared intent and Context7 guidance are byte-identical across plain, linked, and bundled variants"
);
