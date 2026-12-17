// Black-box smoke test against a running server: `BASE_URL=http://localhost:3000 pnpm smoke`
const base = process.env.BASE_URL ?? "http://localhost:3000";
const failures = [];

async function check(name, fn) {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (err) {
    failures.push(name);
    console.error(`FAIL ${name}: ${err.message}`);
  }
}

const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

await check("health reports ok", async () => {
  const res = await fetch(`${base}/api/health`);
  const body = await res.json();
  expect(res.status === 200 && body.status === "ok", `status ${res.status} ${JSON.stringify(body)}`);
});

for (const path of ["/", "/entdecken", "/login", "/willkommen"]) {
  await check(`page ${path} renders`, async () => {
    const res = await fetch(`${base}${path}`);
    const html = await res.text();
    expect(res.status === 200, `status ${res.status}`);
    expect(html.includes('lang="de"'), "missing lang attribute");
    expect(html.includes("main-content"), "missing main landmark / skip target");
  });
}

await check("security headers present", async () => {
  const res = await fetch(`${base}/`);
  for (const h of ["x-content-type-options", "x-frame-options", "content-security-policy"]) {
    expect(res.headers.get(h), `missing ${h}`);
  }
});

await check("writes require a session", async () => {
  const res = await fetch(`${base}/api/settings`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  expect(res.status === 401, `expected 401, got ${res.status}`);
});

await check("cross-site writes are rejected", async () => {
  const res = await fetch(`${base}/api/auth/token`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://evil.example", "sec-fetch-site": "cross-site" },
    body: "{}",
  });
  expect(res.status === 403, `expected 403, got ${res.status}`);
});

await check("cron endpoint is protected", async () => {
  const res = await fetch(`${base}/api/cron/tick`, { method: "POST" });
  expect([401, 503].includes(res.status), `expected 401/503, got ${res.status}`);
});

await check("offline page and service worker are served", async () => {
  for (const path of ["/offline.html", "/sw.js"]) {
    const res = await fetch(`${base}${path}`);
    expect(res.status === 200, `${path} -> ${res.status}`);
  }
});

if (failures.length > 0) {
  console.error(`\n${failures.length} smoke check(s) failed`);
  process.exit(1);
}
console.log("\nAll smoke checks passed");
