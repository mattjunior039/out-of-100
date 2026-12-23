// The logic behind Out of 100. No page or network code in here.

// Median pay, full-time workers aged 25-34 with some college and no degree, 2022.
// NCES Digest of Education Statistics, table 502.30.
export const LEFT_PAY = 45230;
export const WORK_PAY = 6000;

export const GROUPS = {
  onTime: { years: 4 },
  late: { years: 5 },
  left: { years: 2 },
};

export const LEVERS = [
  { id: "home", label: "Live at home during college" },
  { id: "work", label: `Earn $${WORK_PAY.toLocaleString("en-US")} a year during college` },
];

// Turns two graduation rates into whole students that always add up to 100.
export function splitHundred(onTimeRate, sixYearRate) {
  const shares = { onTime: onTimeRate * 100, late: (sixYearRate - onTimeRate) * 100, left: (1 - sixYearRate) * 100 };
  const split = Object.fromEntries(Object.entries(shares).map(([k, v]) => [k, Math.floor(v + 1e-9)]));
  const byRemainder = Object.keys(shares).sort((a, b) => (shares[b] - split[b]) - (shares[a] - split[a]));
  const missing = 100 - split.onTime - split.late - split.left;
  for (const k of byRemainder.slice(0, missing)) split[k] += 1;
  return split;
}

export function buildRequest(student, collegeId, group, levers = []) {
  const person = {
    college: collegeId,
    major: student.major,
    degree_type: "bachelors",
    state: student.state,
    family_income: student.income,
    parent_contribution: student.familyPays,
    student_employment_contribution: levers.includes("work") ? WORK_PAY : 0,
    graduation_time: GROUPS[group].years,
  };
  if (group === "left") person.starting_income = student.leftPay;
  if (levers.includes("home")) person.housing = "off_campus_with_family";
  return { partner: "out-of-100", person };
}

export const dollars = (n) => `$${Math.round(n).toLocaleString("en-US")}`;

export function readPlan(answer) {
  const { outcome, explanation, result, link, person, payment_limit: limit } = answer;
  const works = outcome.kind === "plan";
  const borrowed = (works ? result?.total_borrowed : outcome.borrowed_if_funded?.borrowed) ?? 0;
  const gap = explanation.gap;
  let text = explanation.title;
  if (!works) {
    text = gap?.kind === "monthly"
      ? `Borrow ${dollars(borrowed)}. Payments need ${dollars(gap.need)} a month, but the budget has room for ${dollars(gap.budget)}.`
      : explanation.lead ?? explanation.title;
  }
  // Taxes and basics near the college use up all the pay. The share is null when GradBuddy didn't check.
  const share = limit?.practical_share ?? null;
  const lowPay = !works && share !== null && share <= 0 ? { pay: person.starting_income, metro: limit.living_metro } : null;
  return { works, borrowed, text, link: link?.url ?? null, lowPay };
}

export function countCovered(split, plans) {
  return Object.keys(split).reduce((sum, group) => sum + (plans[group].works ? split[group] : 0), 0);
}

// Every combination of changes, smallest first, grouped by size.
export function leverSetsBySize(ids) {
  const sets = [...Array(2 ** ids.length).keys()].map((bits) => ids.filter((_, i) => bits & (1 << i)));
  return Array.from({ length: ids.length + 1 }, (_, size) => sets.filter((s) => s.length === size));
}

// Finds the fewest changes that cover the most students. `count(set)` says how many a set covers.
// Stops early once a size covers all 100, since a bigger set can't be a smaller answer.
export async function findFixes(ids, count) {
  let best = { covered: -1, sets: [] };
  for (const sets of leverSetsBySize(ids)) {
    const counts = await Promise.all(sets.map(count));
    const top = Math.max(...counts);
    if (top > best.covered) best = { covered: top, sets: sets.filter((_, i) => counts[i] === top) };
    if (best.covered === 100) break;
  }
  return best;
}
