import { createRequire } from "module";

const require = createRequire(import.meta.url);
const Http = require("../../../../lib/http.js");

export async function POST(request) {
  return Http.handleWebhook(request, "reminders");
}
