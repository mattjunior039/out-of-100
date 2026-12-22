import { LEFT_PAY } from "./plan.js";

// The made-up student the page opens with. tools/build-sample.mjs saves these plans as a backup.
export const EXAMPLE = {
  colleges: [110583, 110662], // Cal State Long Beach, UCLA
  student: { major: "Economics", state: "CA", income: 60000, familyPays: 0, leftPay: LEFT_PAY },
};
