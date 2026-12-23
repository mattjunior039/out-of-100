import test from "node:test";
import assert from "node:assert/strict";
import { splitHundred, buildRequest, readPlan, countCovered, leverSetsBySize, findFixes, LEFT_PAY } from "../src/plan.js";
import { createPlanner } from "../src/gradbuddy.js";

const student = { major: "Economics", state: "CA", income: 60000, familyPays: 0, leftPay: LEFT_PAY };

test("split matches Cal State Long Beach and always adds to 100", () => {
  assert.deepEqual(splitHundred(0.392, 0.7033), { onTime: 39, late: 31, left: 30 });
  assert.deepEqual(splitHundred(0, 0), { onTime: 0, late: 0, left: 100 });
  assert.deepEqual(splitHundred(1, 1), { onTime: 100, late: 0, left: 0 });
  for (let a = 0; a <= 1; a += 0.0137) for (let b = a; b <= 1; b += 0.0173) {
    const s = splitHundred(a, b);
    assert.equal(s.onTime + s.late + s.left, 100);
    assert.ok(Math.min(...Object.values(s)) >= 0);
  }
});

test("each group asks for its own years and pay", () => {
  assert.equal(buildRequest(student, 1, "onTime").person.graduation_time, 4);
  assert.equal(buildRequest(student, 1, "late").person.graduation_time, 5);
  const left = buildRequest(student, 1, "left").person;
  assert.equal(left.graduation_time, 2);
  assert.equal(left.starting_income, LEFT_PAY);
  assert.ok(!("starting_income" in buildRequest(student, 1, "onTime").person));
  assert.equal(buildRequest({ ...student, leftPay: 28000 }, 1, "left").person.starting_income, 28000);
  // Without this, GradBuddy would fill in a graduate's salary.
  assert.equal(buildRequest({ ...student, leftPay: 0 }, 1, "left").person.starting_income, 0);
});

test("changes reach the request", () => {
  const none = buildRequest(student, 1, "onTime");
  assert.ok(!("housing" in none.person));
  const all = buildRequest(student, 1, "onTime", ["home", "work"]);
  assert.equal(all.person.housing, "off_campus_with_family");
  assert.equal(all.person.student_employment_contribution, 6000);
  // GradBuddy advises against turning off its living-cost check.
  assert.ok(!("limit_payments_practical" in all));
});

test("flags pay that living costs use up, only when the plan fails", () => {
  const answer = (kind, share) => ({
    outcome: { kind }, explanation: { title: "t" }, person: { starting_income: 50201 },
    payment_limit: { practical_share: share, living_metro: "Los Angeles" },
  });
  assert.deepEqual(readPlan(answer("no-plan", -0.103)).lowPay, { pay: 50201, metro: "Los Angeles" });
  assert.deepEqual(readPlan(answer("no-plan", 0)).lowPay, { pay: 50201, metro: "Los Angeles" });
  assert.equal(readPlan(answer("no-plan", 0.12)).lowPay, null);
  assert.equal(readPlan(answer("no-plan", null)).lowPay, null);
  assert.equal(readPlan(answer("plan", -0.103)).lowPay, null);
});

test("reads a plan, a no-plan and no loans needed", () => {
  const plan = readPlan({ outcome: { kind: "plan" }, result: { total_borrowed: 42460.98 }, explanation: { title: "Borrow $42,461." }, link: { url: "u" } });
  assert.deepEqual(plan, { works: true, borrowed: 42460.98, text: "Borrow $42,461.", link: "u", lowPay: null });
  const over = readPlan({ outcome: { kind: "no-plan", borrowed_if_funded: { borrowed: 70029 } }, result: {}, explanation: { title: "t", gap: { kind: "monthly", need: 980, budget: 21 } } });
  assert.equal(over.works, false);
  assert.match(over.text, /Borrow \$70,029\. Payments need \$980 a month.*\$21/);
  const other = readPlan({ outcome: { kind: "no-plan" }, explanation: { title: "t", lead: "why" } });
  assert.equal(other.text, "why");
  const free = readPlan({ outcome: { kind: "plan" }, explanation: { title: "No loans needed" } });
  assert.deepEqual([free.works, free.borrowed], [true, 0]);
});

test("counts students whose plan works", () => {
  const split = { onTime: 86, late: 7, left: 7 };
  assert.equal(countCovered(split, { onTime: { works: true }, late: { works: true }, left: { works: false } }), 93);
});

test("fix search finds the smallest set, reports ties and stops early", async () => {
  assert.deepEqual(leverSetsBySize(["a", "b", "c"]).map((s) => s.length), [1, 3, 3, 1]);
  const tried = [];
  const count = async (s) => { tried.push(s.join("+")); return s.includes("home") && s.length === 2 ? 100 : 0; };
  const best = await findFixes(["home", "work", "other"], count);
  assert.deepEqual(best, { covered: 100, sets: [["home", "work"], ["home", "other"]] });
  assert.ok(!tried.includes("home+work+other"));
  assert.deepEqual(await findFixes(["a"], async () => 40), { covered: 40, sets: [[]] });
});

const answer = (status, body, headers = {}) => ({ ok: status < 400, status, headers: new Headers(headers), json: async () => body });
const good = { outcome: { kind: "plan" }, result: { total_borrowed: 1 }, explanation: { title: "ok" } };

test("planner runs two at a time and asks once per request", async () => {
  let now = 0, most = 0, calls = 0;
  const plan = createPlanner({ fetch: async () => { calls++; most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 5)); now--; return answer(200, good); } });
  await Promise.all([1, 2, 3, 4, 5, 5].map((n) => plan({ n })));
  assert.equal(most, 2);
  assert.equal(calls, 5);
});

test("planner waits and retries once when busy", async () => {
  const waits = []; let calls = 0;
  const plan = createPlanner({ wait: async (s) => waits.push(s), fetch: async () => (++calls === 1 ? answer(429, {}, { "retry-after": "3" }) : answer(200, good)) });
  assert.equal((await plan({})).works, true);
  assert.deepEqual(waits, [3]);
});

test("planner uses a saved plan only when GradBuddy is down", async () => {
  const saved = { "{}": { works: true, text: "saved" } };
  const down = createPlanner({ saved, fetch: async () => { throw new TypeError("offline"); } });
  assert.equal((await down({})).saved, true);
  await assert.rejects(down({ other: 1 }), /offline/);
  const bad = createPlanner({ saved, fetch: async () => answer(400, { error: "unknown major" }) });
  await assert.rejects(bad({}), /unknown major/);
});
