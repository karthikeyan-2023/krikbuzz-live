import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { deliver, points, next, predictionWindow } from "./game.mjs";
test("first wide locks the over and the final over opens the next innings", () => {
  const first = deliver(null, "Wd");
  assert.equal(predictionWindow(first).over, 2);
  assert.equal(predictionWindow({...first,closed:true}).over, 2);
  assert.deepEqual(predictionWindow({...first,over:20}), {round:1,innings:2,over:1});
  assert.deepEqual(predictionWindow({...first,innings:2,end:true}), {round:2,innings:1,over:1});
});
test("wide, over rollover, chase and scoring", () => {
  let s = deliver(null, "Wd");
  assert.equal(s.balls, 0);
  assert.equal(s.score, 1);
  for (let i = 0; i < 6; i++) s = deliver(s, 1);
  assert.equal(s.overRuns, 7);
  assert.equal(next(s).over, 2);
  for (let i = 0; i < 10; i++) s = deliver(s, "W");
  assert.equal(deliver(s, 4).target, 8);
  assert.equal(deliver(deliver(s, 4), 4).end, true);
  assert.deepEqual(
    [5, 6, 10, 11].map((r) => points("0-5", r)),
    [10, 3, 3, 0],
  );
});
test(
  "API, access, picks, moderation and ordered WebSocket replay",
  { timeout: 20000 },
  async (t) => {
    const child = spawn(process.execPath, ["server.mjs"], {
      env: {
        ...process.env,
        PORT: "0",
        HOST: "127.0.0.1",
        REDIS_URL: "",
        REPLICA: "0",
        DB: ":memory:",
        OPENAI_API_KEY: "",
        ADMIN_SECRET: "local-test",
      },
      stdio: ["ignore", "pipe", "inherit"],
    });
    t.after(() => child.kill());
    const port = String((await once(child.stdout, "data"))[0])
      .trim()
      .split(" ")
      .at(-1);
    const base = "http://127.0.0.1:" + port,
      match = "matches/demo/";
    async function api(path, body, token, status = 200) {
      const r = await fetch(base + "/api/" + path, {
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify(body),
      });
      assert.equal(r.status, status, path);
      return r.json();
    }
    assert.deepEqual(await api("health"), { status: "ok" });
    const cred = {
      name: "Fan",
      email: "fan@example.org",
      password: "test-only",
      role: "admin",
    };
    const fan = await api("auth/signup", cred);
    assert.equal(fan.user.role, "fan");
    const { token } = await api("auth/login", cred);
    const admin = (
      await api("auth/signup", {
        ...cred,
        email: "admin@example.org",
        adminSecret: "local-test",
      })
    ).token;
    await api(match + "simulate", {}, token, 403);
    await api(match + "chat", { text: "test" }, undefined, 401);
    await api(match + "chat", { text: "idiot" }, token, 422);
    for (let i = 0; i < 4; i++)
      await api(
        match + "chat",
        { text: "Go team" },
        token,
        i === 3 ? 429 : 200,
      );
    assert.match(
      (await api(match + "ask", { question: "score?" }, token)).answer,
      /after/,
    );
    const b = (await api("matches")).matches[0],
      pick = { ...predictionWindow(b), bucket: "6-10" };
    await api(match + "predictions", { ...pick, round:b.round, innings:b.innings, over:b.over }, token, 409);
    await api(match + "predictions", pick, token);
    await api(match + "predictions", pick, token, 409);
    const { balls } = await api(match + "balls?since=" + (b.seq - 3));
    assert.deepEqual(
      balls.slice(0, 3).map((x) => x.seq),
      [b.seq - 2, b.seq - 1, b.seq],
    );
    const sockets = [],
      latency = [];
    t.after(() => sockets.forEach((c) => c.close()));
    let count = 0,
      done;
    const all = new Promise((resolve) => (done = resolve));
    await Promise.all(
      Array.from(
        { length: 50 },
        () =>
          new Promise((resolve, reject) => {
            const c = new WebSocket(
              base.replace("http", "ws") +
                "/ws?matchId=demo&since=" +
                (b.seq - 3),
            );
            sockets.push(c);
            let seq = b.seq - 3,
              n = 0;
            c.onerror = reject;
            c.onmessage = (e) => {
              const m = JSON.parse(e.data);
              if (m.type === "sync") {
                assert.ok(seq >= b.seq);
                resolve();
              }
              if (m.type === "ball") {
                assert.equal(m.seq, ++seq);
                if (seq > b.seq && ++n <= 12) {
                  latency.push(Date.now() - m.at);
                  if (++count === 600) done();
                }
              }
            };
          }),
      ),
    );
    for (let i = 0; i < 14; i++) await api(match + "simulate", {}, admin);
    await all;
    console.log("600 deliveries, worst latency (ms)", Math.max(...latency));
    assert.ok(Math.max(...latency) < 1000);
    await api(match + "predictions", pick, token, 409);
    assert.ok((await api(match + "leaderboard")).leaderboard.length);
    assert.equal(
      (await api(match + "mine", {}, token)).picks[0].bucket,
      pick.bucket,
    );
    assert.ok((await api("push/key")).publicKey.length > 60);
    await api(match + "push", { endpoint: "http://localhost" }, token, 400);
    await api(match + "logout", {}, token);
    await api(match + "mine", {}, token, 401);
  },
);
