import { GROUPS, LEFT_PAY, LEVERS, buildRequest, countCovered, dollars, findFixes, splitHundred } from "./plan.js";
import { createPlanner, majorsAt } from "./gradbuddy.js";
import { EXAMPLE } from "./example.js";

const $ = (id) => document.getElementById(id);
const STATES = "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA PR RI SC SD TN TX UT VT VA WA WV WI WY".split(" ");
const WHO = {
  onTime: (n) => `${n} finished in four years`,
  late: (n) => `${n} took five or six years`,
  left: (n) => `${n} hadn't finished there after six years`,
};
const PAID = { onTime: "after four years", late: "after five years", left: "after leaving early" };
const COUNT = ["no changes", "one change", "two changes"];
const listed = new Intl.ListFormat("en-US");

function describeFix(ids) {
  const text = listed.format(ids.map((id) => LEVERS.find((l) => l.id === id).label.toLowerCase()));
  return text[0].toUpperCase() + text.slice(1);
}

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function cap(group, i = 0) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", group);
  svg.setAttribute("aria-hidden", "true");
  svg.style.setProperty("--i", i);
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `#cap-${group}`);
  svg.append(use);
  return svg;
}

function seat(lawn, split, { animate = false } = {}) {
  const seats = Object.keys(GROUPS).flatMap((g) => Array(split[g]).fill(g));
  lawn.classList.toggle("revealing", animate);
  lawn.replaceChildren(...seats.map(cap));
}

const describe = (split) => Object.keys(GROUPS).map((g) => WHO[g](split[g])).join(", ");

// Colleges

let colleges = new Map(); // label -> college

function labelColleges(list) {
  const seen = new Map();
  for (const c of list) seen.set(`${c.name}|${c.state}`, (seen.get(`${c.name}|${c.state}`) ?? 0) + 1);
  return new Map(list.map((c) => [`${c.name} (${seen.get(`${c.name}|${c.state}`) > 1 ? `${c.city}, ` : ""}${c.state})`, c]));
}

function readCollege(id, { optional = false } = {}) {
  const text = $(id).value.trim();
  const college = colleges.get(text);
  const ok = college || (optional && !text);
  $(`${id}-error`).textContent = ok ? "" : "Pick a college from the list.";
  $(id).setAttribute("aria-invalid", String(!ok));
  return { ok: Boolean(ok), college };
}

// The guess

let revealed = false;

function showGuess() {
  const n = Number($("guess").value);
  $("guess-value").textContent = n;
  if (revealed) return;
  seat($("guess-lawn"), { onTime: n, late: 0, left: 100 - n });
  $("guess-lawn").setAttribute("aria-label", `Your guess: ${n} of 100 caps filled`);
}

function resetGuess() {
  revealed = false;
  $("guess-lawn").classList.add("open");
  $("guess").disabled = false;
  $("reveal").hidden = $("guess-hint").hidden = false;
  $("reveal-text").replaceChildren();
  showGuess();
}

function guessFromPointer(event) {
  if (revealed || !(event.buttons & 1)) return;
  const seatUnder = document.elementFromPoint(event.clientX, event.clientY)?.closest("#guess-lawn > svg");
  if (!seatUnder) return;
  $("guess").value = [...$("guess-lawn").children].indexOf(seatUnder) + 1;
  showGuess();
}

function reveal() {
  const { ok, college } = readCollege("college-a");
  if (!ok) return;
  revealed = true;
  const guess = Number($("guess").value);
  const split = splitHundred(college.onTime, college.sixYears);
  const off = split.onTime - guess;
  seat($("guess-lawn"), split, { animate: true });
  $("guess-lawn").classList.remove("open");
  $("guess-lawn").setAttribute("aria-label", describe(split));
  $("guess").disabled = true;
  $("reveal").hidden = $("guess-hint").hidden = true;
  const again = el("button", { type: "button", textContent: "Guess again" });
  again.addEventListener("click", () => { resetGuess(); $("guess").focus(); });
  $("reveal-text").replaceChildren(
    el("h2", { textContent: `It's ${split.onTime}.` }),
    el("p", { textContent: `${off === 0 ? "You got it exactly." : `You guessed ${guess}, which is ${Math.abs(off)} too ${off > 0 ? "low" : "high"}.`} Another ${split.late} took five or six years, and ${split.left} hadn't finished there after six.` }),
    again,
  );
}

// The plan

let planFor;
let runId = 0;

async function plansFor(student, college, levers = []) {
  const groups = Object.keys(GROUPS);
  const plans = await Promise.all(groups.map((g) => planFor(buildRequest(student, college.id, g, levers))));
  return Object.fromEntries(groups.map((g, i) => [g, plans[i]]));
}

function groupRow(group, n, plan) {
  const answer = el("span", { className: `answer ${plan.works ? "yes" : "no"}`, textContent: plan.works ? "✓ Can afford the payments. " : "✕ Can't afford the payments. " });
  const line = el("p", {}, answer, group === "left" ? plan.text.replace("after you graduate", "after you leave") : plan.text);
  if (plan.link) line.append(" ", el("a", { href: plan.link, target: "_blank", rel: "noopener", textContent: "See the plan on GradBuddy" }));
  return el("li", {}, el("span", { className: "key" }, cap(group)), el("div", {}, el("strong", { textContent: WHO[group](n) }), line));
}

// GradBuddy asked for a clear message when local pay is below a living wage.
function lowPayNotice(plans) {
  const low = Object.keys(GROUPS).filter((g) => plans[g].lowPay);
  if (!low.length) return null;
  const pays = low.map((g) => `${dollars(plans[g].lowPay.pay)} ${PAID[g]}`);
  return el("div", { className: "notice" },
    el("h4", { textContent: "This pay may not cover living costs here" }),
    el("p", { textContent: `GradBuddy estimates that taxes, rent and basics around ${plans[low[0]].lowPay.metro} can use up all of a starting salary of ${new Intl.ListFormat("en-US", { type: "disjunction" }).format(pays)}. That leaves almost nothing for loan payments, even on a small loan.` }),
    el("p", { textContent: "It assumes you live on your own near the college afterward. Your costs could be lower somewhere else or with family, but this page can't check that." }),
  );
}

function collegeCard(student, college) {
  const split = splitHundred(college.onTime, college.sixYears);
  const lawn = el("div", { className: "lawn", role: "img", ariaLabel: describe(split) });
  seat(lawn, split, { animate: true });
  const verdict = el("p", { className: "verdict", textContent: "Working it out…" });
  const key = el("p", { className: "hint", textContent: "Faded seats can't afford the payments.", hidden: true });
  const rows = el("ul", { className: "groups" });
  const notice = el("div");
  const rowsTitle = el("p", { className: "rows-title", textContent: "Each group's plan, before any changes", hidden: true });
  const fixes = el("div", { className: "fixes", hidden: true });
  fixes.setAttribute("aria-live", "polite");
  const card = el("article", { className: "college" }, el("h3", { textContent: college.name }), verdict, lawn, key, notice, fixes, rowsTitle, rows);

  function light(plans) {
    for (const g of Object.keys(GROUPS)) for (const seat of lawn.querySelectorAll(`.${g}`)) seat.classList.toggle("unaffordable", !plans[g].works);
  }

  async function load() {
    const plans = await plansFor(student, college);
    const covered = countCovered(split, plans);
    verdict.textContent = `${covered} of 100 can afford the payments.`;
    light(plans);
    key.hidden = covered === 100;
    rowsTitle.hidden = false;
    notice.replaceChildren(lowPayNotice(plans) ?? "");
    rows.replaceChildren(...Object.keys(GROUPS).filter((g) => split[g]).map((g) => groupRow(g, split[g], plans[g])));
    if (college.home) rows.append(el("li", {}, el("span"), el("p", { className: "hint", textContent: "Most students here live with family, so the plan assumes you do too." })));
    if (covered < 100) offerFixes(covered);
    return Object.values(plans).some((p) => p.saved);
  }

  function offerFixes(covered) {
    const button = el("button", { type: "button", textContent: "Find the smallest fix" });
    fixes.hidden = false;
    fixes.replaceChildren(el("p", { textContent: "Try living at home and working part-time during college, alone and together." }), el("p", {}, button));
    button.addEventListener("click", async () => {
      button.disabled = true;
      button.textContent = "Trying combinations…";
      try {
        const ids = LEVERS.map((l) => l.id).filter((id) => !(id === "home" && college.home));
        const best = await findFixes(ids, async (set) => countCovered(split, await plansFor(student, college, set)));
        showFixes(best, covered);
        if (best.covered > covered) {
          light(await plansFor(student, college, best.sets[0]));
          verdict.textContent = `${covered} of 100 can afford the payments. With ${COUNT[best.sets[0].length]}, ${best.covered} can.`;
          key.textContent = best.covered === 100 ? "With this fix, every seat can afford the payments." : "Seats still faded can't afford the payments, even with this fix.";
        }
      } catch (error) {
        fixes.replaceChildren(el("p", { className: "error", textContent: problem(error) }), el("p", {}, button));
        button.disabled = false;
        button.textContent = "Try again";
      }
    });
  }

  function showFixes({ covered, sets }, before) {
    if (covered <= before) {
      fixes.replaceChildren(el("p", { textContent: "None of these changes helps more students. A college that costs less, or more grant money, would." }));
      return;
    }
    const size = sets[0].length;
    fixes.replaceChildren(
      el("h3", { textContent: `${sets.length > 1 ? "Any one of these" : "This"} would cover ${covered} of 100` }),
      el("ul", {}, ...sets.map((set) => el("li", { textContent: describeFix(set) }))),
      ...(size > 1 ? [el("p", { className: "hint", textContent: "No single change covers as many." })] : []),
      ...(sets.flat().includes("home") ? [el("p", { className: "hint", textContent: "Living at home only works if you can commute to this college." })] : []),
    );
  }

  return { card, load };
}

const problem = (error) => error.status >= 400 && error.status < 500 && error.status !== 429
  ? `GradBuddy couldn't use that answer: ${error.message}`
  : "GradBuddy isn't answering right now. Wait a minute, then try again.";

async function runPlan(event) {
  event.preventDefault();
  const a = readCollege("college-a");
  const b = readCollege("college-b", { optional: true });
  if (!a.ok) { $("college-a").focus(); return; }
  if (!b.ok) { $("college-b").focus(); return; }
  const student = {
    major: $("major").value,
    state: $("state").value,
    income: Number($("income").value),
    familyPays: Number($("family-pays").value),
    leftPay: Number($("left-pay").value),
  };
  const id = ++runId;
  const picks = [...new Set([a.college, b.college].filter(Boolean))];
  const cards = picks.map((c) => collegeCard(student, c));
  $("results").replaceChildren(el("div", { className: "colleges" }, ...cards.map((c) => c.card)));
  $("status").textContent = "Asking GradBuddy for each group's plan…";
  $("run").disabled = true;
  const done = await Promise.allSettled(cards.map((c) => c.load()));
  if (id !== runId) return;
  $("run").disabled = false;
  const failed = done.find((d) => d.status === "rejected");
  if (failed) $("results").replaceChildren();
  $("status").textContent = failed ? problem(failed.reason)
    : done.some((d) => d.value) ? `GradBuddy isn't answering, so these are example results saved on ${savedOn}.` : "";
}

async function loadMajors() {
  const { college } = readCollege("college-a");
  if (!college) return;
  const keep = $("major").value || EXAMPLE.student.major;
  const majors = await majorsAt(college.id).catch(() => []);
  if (readCollege("college-a").college !== college) return; // they picked another one meanwhile
  const names = majors.length ? majors : [EXAMPLE.student.major];
  $("major").replaceChildren(...names.map((m) => el("option", { textContent: m })));
  $("major").value = names.includes(keep) ? keep : names[0];
}

let savedOn = "";

async function start() {
  const [data, sample] = await Promise.all(["data/colleges.json", "data/sample.json"].map((f) => fetch(f).then((r) => {
    if (!r.ok) throw new Error(`${f}: ${r.status}`);
    return r.json();
  })));
  savedOn = new Date(`${sample.saved}T12:00`).toLocaleDateString("en-US", { dateStyle: "long" });
  planFor = createPlanner({ saved: sample.plans });
  colleges = labelColleges(data.colleges);
  const labelById = new Map([...colleges].map(([label, c]) => [c.id, label]));
  $("college-list").replaceChildren(...[...colleges].map(([label, c]) => el("option", { value: label, label: c.alias || "" })));
  $("college-a").value = labelById.get(EXAMPLE.colleges[0]);
  $("college-b").value = labelById.get(EXAMPLE.colleges[1]);
  // Ready before GradBuddy's list arrives, so the form works right away.
  $("major").replaceChildren(el("option", { textContent: EXAMPLE.student.major }));
  $("state").replaceChildren(...STATES.map((s) => el("option", { textContent: s })));
  $("state").value = EXAMPLE.student.state;
  $("income").value = EXAMPLE.student.income;
  $("family-pays").value = EXAMPLE.student.familyPays;
  $("left-pay").value = EXAMPLE.student.leftPay;
  $("left-pay-median").textContent = dollars(LEFT_PAY);
  $("coverage").textContent = `Covers ${colleges.size.toLocaleString("en-US")} colleges.`;

  $("guess").addEventListener("input", showGuess);
  for (const type of ["pointerdown", "pointermove"]) $("guess-lawn").addEventListener(type, guessFromPointer);
  $("reveal").addEventListener("click", reveal);
  $("college-a").addEventListener("change", () => { resetGuess(); loadMajors(); });
  $("plan-form").addEventListener("submit", runPlan);
  resetGuess();
  await loadMajors();
}

start().catch(() => { $("status").textContent = "The college list didn't load. Refresh the page to try again."; });
