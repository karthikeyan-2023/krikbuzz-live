import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
test(
  "durable account, messages, replay, VAPID keys and offline assets",
  { timeout: 45000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "krikbuzz-"));
    let child, base;
    async function boot() {
      child = spawn(process.execPath, ["server.mjs"], {
        env: {
          ...process.env,
          PORT: "0",
          HOST: "127.0.0.1",
          DB: join(dir, "db"),
          REDIS_URL: "",
          REPLICA: "0",
          OPENAI_API_KEY: "",
        },
        stdio: ["ignore", "pipe", "inherit"],
      });
      base =
        "http://127.0.0.1:" +
        String((await once(child.stdout, "data"))[0])
          .trim()
          .split(" ")
          .at(-1);
    }
    async function stop() {
      if (child && child.exitCode === null && !child.killed) {
        const done = once(child, "exit");
        child.kill();
        await done;
      }
    }
    t.after(async () => {
      await stop();
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    });
    const request = async (path, body, token) => {
      const r = await fetch(
        base + "/api/" + path,
        body
          ? {
              method: "POST",
              headers: {
                Authorization: "Bearer " + token,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(body),
            }
          : {},
      );
      assert.equal(r.status, 200, path);
      return r.json();
    };
    await boot();
    const credentials = {
      email: "local@example.org",
      password: "local-test",
      name: "Tester",
    };
    const { token } = await request("auth/signup", credentials);
    await request("matches/demo/chat", { text: "Replay me" }, token);
    const key = await request("push/key"),
      b = (await request("matches")).matches[0];
    await stop();
    await boot();
    assert.deepEqual(await request("push/key"), key);
    assert.equal(
      (await request("auth/login", credentials)).user.name,
      "Tester",
    );
    assert.equal(
      (await request("matches/demo/chat")).messages[0].text,
      "Replay me",
    );
    assert.equal(
      (await request("matches/demo/balls?since=" + (b.seq - 1))).balls[0].seq,
      b.seq,
    );
    for (const path of [
      "/",
      "/style.css",
      "/app.js",
      "/manifest.webmanifest",
      "/icon.svg",
      "/sw.js",
    ])
      assert.equal((await fetch(base + path)).status, 200);
  },
);
