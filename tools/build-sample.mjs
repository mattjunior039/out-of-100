// Saves GradBuddy's plans for the example student, used only if GradBuddy can't be reached.
// Run: node tools/build-sample.mjs
import { writeFile } from "node:fs/promises";
import { EXAMPLE } from "../src/example.js";
import { GROUPS, LEVERS, buildRequest, leverSetsBySize } from "../src/plan.js";
import { createPlanner } from "../src/gradbuddy.js";

const plan = createPlanner();
const sets = leverSetsBySize(LEVERS.map((l) => l.id)).flat();
const requests = EXAMPLE.colleges.flatMap((id) => sets.flatMap((set) =>
  Object.keys(GROUPS).map((group) => buildRequest(EXAMPLE.student, id, group, set))));
const entries = await Promise.all(requests.map(async (r) => [JSON.stringify(r), await plan(r)]));
const saved = new Date().toLocaleDateString("en-CA");
await writeFile(new URL("../data/sample.json", import.meta.url), JSON.stringify({ saved, plans: Object.fromEntries(entries) }));
console.log(`${entries.length} plans saved`);
