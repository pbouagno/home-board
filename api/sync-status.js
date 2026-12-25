import { createRequire } from "module";

const require = createRequire(import.meta.url);
const Http = require("../lib/http.js");

export async function GET(request) {
  return Http.handleStatus(request);
}
