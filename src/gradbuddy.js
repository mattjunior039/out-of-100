// Talks to GradBuddy's Plan API: https://uat.gradbuddy.io/developers
import { readPlan } from "./plan.js";

const API = "https://plan.gradbuddy.io/v1";
const AT_ONCE = 2; // the service runs two solvers
const MAX_WAIT = 10;

const pause = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000));

export function createPlanner({ fetch = globalThis.fetch.bind(globalThis), saved = {}, wait = pause } = {}) {
  const cache = new Map();
  const waiting = [];
  let running = 0;

  function next() {
    while (running < AT_ONCE && waiting.length) {
      running += 1;
      waiting.shift()().finally(() => { running -= 1; next(); });
    }
  }

  async function ask(body, retry = true) {
    const res = await fetch(`${API}/plan`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      signal: AbortSignal.timeout(30000),
    });
    if (retry && (res.status === 429 || res.status === 503)) {
      await wait(Math.min(Number(res.headers.get("retry-after")) || 2, MAX_WAIT));
      return ask(body, false);
    }
    const answer = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(answer.error ?? `GradBuddy answered ${res.status}`), { status: res.status });
    return readPlan(answer);
  }

  // Resolves to a plan. `saved: true` marks one we stored earlier because GradBuddy couldn't be reached.
  return function plan(request) {
    const body = JSON.stringify(request);
    if (!cache.has(body)) {
      const result = new Promise((resolve, reject) => {
        waiting.push(() => ask(body).then(resolve, (error) => {
          const badRequest = error.status >= 400 && error.status < 500 && error.status !== 429;
          if (saved[body] && !badRequest) resolve({ ...saved[body], saved: true });
          else reject(error);
        }));
      });
      result.catch(() => cache.delete(body)); // let the student try again
      cache.set(body, result);
      next();
    }
    return cache.get(body);
  };
}

export async function majorsAt(collegeId) {
  const res = await fetch(`${API}/colleges/${collegeId}/majors?degree_type=bachelors`, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`GradBuddy answered ${res.status}`);
  const { majors } = await res.json();
  return majors.filter((m) => m.at_school).map((m) => m.name);
}
