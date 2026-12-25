import { createRequire } from "module";

const require = createRequire(import.meta.url);
const Http = require("../lib/http.js");

export async function GET(request) {
  return Http.handleStateGet(request);
}

export async function PUT(request) {
  return Http.handleStatePut(request);
}

export async function POST(request) {
  return Http.handleStatePut(request);
}
