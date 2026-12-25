import * as webpush from "web-push";
export async function extras(db, relay) {
  const env = process.env;
  db.exec(
    "PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS subscriptions(endpoint TEXT PRIMARY KEY,data TEXT); CREATE TABLE IF NOT EXISTS config(key TEXT PRIMARY KEY,value TEXT)",
  );
  const keys = webpush.generateVAPIDKeys();
  db.prepare("INSERT OR IGNORE INTO config VALUES('vapid',?)").run(
    JSON.stringify(keys),
  );
  const pair = JSON.parse(
    db.prepare("SELECT value FROM config WHERE key='vapid'").get().value,
  );
  webpush.setVapidDetails(
    env.VAPID_CONTACT || "https://localhost:3000/",
    pair.publicKey,
    pair.privateKey,
  );
  let bus;
  if (env.REDIS_URL) {
    const { createClient } = await import("redis");
    bus = createClient({ url: env.REDIS_URL });
    bus.on("error", (e) => console.warn("Redis", e.message));
    await bus.connect();
    if (env.REPLICA === "1")
      await bus.subscribe("krikbuzz:demo", (msg) => relay(JSON.parse(msg)));
  } else if (env.REPLICA === "1") throw Error("Replica requires REDIS_URL");
  return {
    publicKey: pair.publicKey,
    subscribe(sub) {
      try {
        const url = new URL(sub.endpoint);
        if (
          url.protocol !== "https:" ||
          url.port ||
          url.username ||
          url.password ||
          !/^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)$/.test(
            url.hostname,
          )
        )
          return false;
        webpush.generateRequestDetails(sub, "test");
        db.prepare("INSERT OR REPLACE INTO subscriptions VALUES(?,?)").run(
          sub.endpoint,
          JSON.stringify(sub),
        );
        return true;
      } catch {
        return false;
      }
    },
    publish(data) {
      if (bus?.isReady && env.REPLICA !== "1")
        bus.publish("krikbuzz:demo", JSON.stringify(data)).catch(console.error);
      if (data.type === "ball" && data.outcome === "W" && env.REPLICA !== "1")
        for (const row of db.prepare("SELECT * FROM subscriptions").all()) {
          webpush
            .sendNotification(
              JSON.parse(row.data),
              JSON.stringify({
                title:
                  "Wicket! " +
                  data.team +
                  " " +
                  data.score +
                  "/" +
                  data.wickets,
                seq: data.seq,
              }),
              { TTL: 30 },
            )
            .catch((e) => {
              if ([404, 410].includes(e.statusCode))
                db.prepare("DELETE FROM subscriptions WHERE endpoint=?").run(
                  row.endpoint,
                );
            });
        }
    },
  };
}
