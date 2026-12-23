# Out of 100

**Does your college loan plan still work if college takes longer than four years?**

**Try it: https://mattjunior039.github.io/out-of-100/**

Cosmo Hacks 2026, Middle/High School division, and the GradBuddy track. Made by Matthew Flowerhill.

## The problem

A college loan plan usually assumes you finish in four years. At California State University, Long Beach, 39 of 100 students do. Another 31 take five or six years, and 30 haven't finished there after six. Families rarely see what those paths do to their loans before they sign.

## What it does

1. You guess how many of 100 students finish in four years, then see the real number.
2. You enter a major, home state and family income. Each group of students gets its own loan plan: finished in four years, took five or six, or left.
3. The page counts how many of the 100 could afford their payments.
4. It searches for the smallest set of changes that covers the most students: living at home and earning $6,000 a year during college.
5. If local living costs would use up all of a student's pay, it says so. The GradBuddy team suggested this message.

For the example student (Economics, California, $60,000 family income), Long Beach goes from 0 of 100 to 100 of 100 with two changes. UCLA goes from 93 to 100 with one. Results from December 23, 2026.

## Run it

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. There is nothing to install. Run the tests with `npm test` (Node 20 or newer).

## How it's built

Plain HTML, CSS and JavaScript, with no packages.

| File | Job |
|---|---|
| `src/plan.js` | The logic: turning rates into 100 students, building requests, reading plans, searching for fixes |
| `src/gradbuddy.js` | Calls the GradBuddy API two at a time, remembers answers, and retries once if it's busy |
| `src/app.js` | The page |
| `tools/build-data.py` | Builds `data/colleges.json` |
| `tools/build-sample.mjs` | Saves the example student's plans as a backup if GradBuddy is down. The page says when it uses them. |

**The fix search** tries single changes first, then pairs, then all three. It stops as soon as one size covers all 100, because a bigger set can't be a smaller answer.

## Data

- **Graduation rates:** [College Scorecard](https://collegescorecard.ed.gov/data/), U.S. Department of Education, for full-time, first-time students.
- **Costs, aid, pay and loan plans:** [GradBuddy Plan API](https://uat.gradbuddy.io/developers).
- **Pay for students who leave:** you can change it. It starts at $45,230, the 2022 median for full-time workers aged 25 to 34 with some college and no degree ([NCES table 502.30](https://nces.ed.gov/programs/digest/d23/tables/dt23_502.30.asp)).

## Limits

- The rates describe a whole college. They don't predict what one student will do.
- "Hadn't finished there after six years" includes students who transferred and may have finished elsewhere.
- The five-or-six-year group is priced at five years. The last group is priced as leaving after two.
- GradBuddy's estimate continues grants into a fifth year. Many grants end after four, so a fifth year may cost more.
- Colleges that mostly award bachelor's degrees are covered. `data/colleges.json` is still being filled in: run `python3 tools/build-data.py` to add the rest.
- These are estimates, not financial advice.

## How AI was used

Claude Code (Anthropic) helped research the idea, wrote most of the code and tests, and drafted this README. Matthew chose the project and approved the design. The page itself doesn't use AI.
