// MEASURE: the site's own contact and event API answers a real request the way
// the pages use it — a valid message is stored, an invalid one is refused with
// a plain status code, a wrong-method request gets a human page, and the
// analytics event route stores its row.
import { readFileSync } from "fs";

const URL_ = process.env.SHIPSITE_URL || "http://127.0.0.1:4317";
const checks = [];
function measure(name, ok, value, detail) {
  checks.push(ok);
  console.log(`MEASURE ${JSON.stringify({ name, ok, value, detail })}`);
}

const post = async (body) =>
  fetch(`${URL_}/api/_site/contact`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const good = await post({ email: "measure-probe@example.com", message: "measure script probe — ignore" });
measure(
  "contact valid message stored",
  good.status === 201,
  good.status,
  "POST /api/_site/contact with a valid email and message"
);

const bad = await post({ email: "not-an-email", message: "measure probe" });
measure(
  "contact invalid email refused",
  bad.status === 400,
  bad.status,
  "invalid email must answer 400, not store a message"
);

const get = await fetch(`${URL_}/api/_site/contact`);
const getType = get.headers.get("content-type") || "";
measure(
  "contact GET is a human page",
  get.status === 405 && getType.includes("text/html"),
  `${get.status} ${getType.split(";")[0]}`,
  "a visitor opening the API address must get a page, never raw JSON"
);

const ev = await fetch(`${URL_}/api/_site/events`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ name: "measure_probe", path: "/" }),
});
measure("event route stores", ev.status === 201, ev.status, "POST /api/_site/events");

process.exit(checks.every(Boolean) ? 0 : 1);
