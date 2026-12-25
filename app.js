const $ = (s) => document.querySelector(s),
  esc = (x) =>
    String(x)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
let auth = JSON.parse(sessionStorage.auth || "null"),
  balls = JSON.parse(localStorage.balls || "[]"),
  board = [],
  tab = 0,
  signup = false,
  live = false,
  timer;
const last = () => balls.at(-1),
  chip = (x) => '<span class="ball b' + x + '">' + x + "</span>";
function toast(msg) {
  const o = $("output");
  o.hidden = false;
  o.textContent = msg;
  clearTimeout(timer);
  timer = setTimeout(() => (o.hidden = true), 3500);
}
async function post(path, body) {
  const r = await fetch("/api/" + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + auth?.token,
    },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) {
    if (r.status === 401 && auth) {
      logout();
      $("dialog").showModal();
    }
    throw Error(data.error);
  }
  return data;
}
function logout() {
  sessionStorage.clear();
  auth = null;
  render();
}
function signed() {
  if (auth) return true;
  $("dialog").showModal();
  return false;
}
$("#account").onclick = () =>
  auth ? (post("matches/demo/logout", {}).catch(() => {}), logout()) : signed();
$("#close").onclick = () => $("dialog").close();
$("#toggle").onclick = () => {
  signup = !signup;
  const n = $("[name=name]");
  n.hidden = !signup;
  n.required = signup;
  $("#auth h2").textContent = $("#submit").textContent = signup
    ? "Create account"
    : "Sign in";
  $("#toggle").textContent = signup ? "Sign in" : "Create account";
  $("#error").textContent = "";
};
$("#auth").onsubmit = async (e) => {
  e.preventDefault();
  try {
    auth = await post(
      "auth/" + (signup ? "signup" : "login"),
      Object.fromEntries(new FormData(e.target)),
    );
    sessionStorage.auth = JSON.stringify(auth);
    mine();
    e.target.reset();
    $("dialog").close();
    render();
  } catch (err) {
    $("#error").textContent = err.message;
  }
};
for (const id of ["ask", "send"])
  $("#" + id).onsubmit = async (e) => {
    e.preventDefault();
    if (!signed()) return;
    const input = e.target.querySelector("input"),
      ask = id === "ask";
    try {
      if (ask) $("#answer").textContent = "Checking the scorecard…";
      const r = await post(
        "matches/demo/" + (ask ? "ask" : "chat"),
        ask ? { question: input.value } : { text: input.value },
      );
      if (ask)
        $("#answer").textContent = r.answer + " · " + r.source + " #" + r.seq;
      input.value = "";
    } catch (err) {
      if (ask) $("#answer").textContent = err.message;
      else toast(err.message);
    }
  };
document.querySelectorAll("nav button").forEach(
  (btn, i) =>
    (btn.onclick = () => {
      $("nav .active").className = "";
      btn.className = "active";
      tab = i;
      render();
    }),
);
function render() {
  $("#admin").hidden = auth?.user.role !== "admin";
  $("#mine").hidden = !auth;
  $("#account").textContent = auth ? "Sign out" : "Sign in";
  const b = last();
  if (!b) return;
  const result =
    b.end && b.target
      ? b.score >= b.target
        ? "Australia win"
        : b.score === b.target - 1
          ? "Match tied"
          : "India win"
      : b.target
        ? "Target " +
          b.target +
          " · Need " +
          (b.target - b.score) +
          " from " +
          (120 - b.balls)
        : b.end
          ? "Innings complete"
          : "India batting first";
  $("#score").innerHTML =
    "<small>● &nbsp; " +
    (live ? "LIVE" : "SAVED") +
    " &nbsp; / &nbsp; INNINGS " +
    b.innings +
    " &nbsp; / &nbsp; " +
    result +
    '</small><div class="teams"><strong>' +
    b.team +
    "</strong><b>" +
    b.score +
    "/" +
    b.wickets +
    "</b><span>" +
    b.overs +
    " / 20 ov</span><span>CRR " +
    b.rate +
    '</span></div><div class="row"><span>Over ' +
    b.over +
    "</span>" +
    b.recent.map(chip).join("") +
    "<span> · " +
    b.overRuns +
    " runs</span></div>";
  const changeInnings = b.end || b.over === 20,
    over = changeInnings ? 1 : b.over + 1,
    innings = changeInnings ? 3 - b.innings : b.innings,
    round = b.round + Number(changeInnings && b.innings === 2);
  const key = [auth?.user.id, round, innings, over].join("-"),
    pick = sessionStorage[key];
  $("#predict").innerHTML =
    "<small>" +
    (pick ? "PICK LOCKED" : "PREDICT & EARN · 10 PTS") +
    "</small><h2>How many runs in over " +
    over +
    " of innings " +
    innings +
    '?</h2><div class="row">' +
    ["0-5", "6-10", "11+"]
      .map(
        (x) =>
          "<button " +
          (pick || !live ? "disabled" : "") +
          ' class="' +
          (pick === x ? "selected" : "") +
          '">' +
          x +
          "</button>",
      )
      .join("") +
    "</div>";
  $("#predict")
    .querySelectorAll("button")
    .forEach(
      (btn) =>
        (btn.onclick = async () => {
          if (!signed()) return;
          try {
            await post("matches/demo/predictions", {
              round,
              innings,
              over,
              bucket: btn.textContent,
            });
            sessionStorage[key] = btn.textContent;
            render();
            mine();
            toast("Prediction locked");
          } catch (e) {
            toast(e.message);
          }
        }),
    );
  const list = balls.filter((x) => x.round === b.round).reverse();
  const summary = balls.findLast((x) => x.highlights);
  if (summary && tab === 1) {
    $("#feed").innerHTML =
      "<h3>Latest innings · " +
      summary.team +
      "</h3>" +
      summary.highlights.map((h) => "<p>" + esc(h) + "</p>").join("") +
      list
        .filter((x, i) => !i || x.closed)
        .map(
          (x) =>
            '<div class="entry"><b>' +
            x.team +
            "</b>" +
            x.overs +
            " ov · " +
            x.overRuns +
            " this over<span>" +
            x.score +
            "/" +
            x.wickets +
            "</span></div>",
        )
        .join("");
    return;
  }
  $("#feed").innerHTML =
    tab === 2
      ? board
          .map(
            (p, i) =>
              '<div class="entry"><b>#' +
              (i + 1) +
              "</b>" +
              esc(p.name) +
              "<span>" +
              p.points +
              " pts</span></div>",
          )
          .join("") ||
        "<p>Make a prediction to join the standings after the over.</p>"
      : tab === 1
        ? list
            .filter((x, i) => !i || x.closed)
            .map(
              (x) =>
                '<div class="entry"><b>' +
                x.team +
                "</b>" +
                x.overs +
                " ov · " +
                x.overRuns +
                " this over<span>" +
                x.score +
                "/" +
                x.wickets +
                "</span></div>",
            )
            .join("")
        : list
            .slice(0, 40)
            .map(
              (x) =>
                '<div class="entry"><b>' +
                x.overs +
                "</b>" +
                chip(x.outcome) +
                "<div>" +
                x.event +
                "</div><span>" +
                x.score +
                "/" +
                x.wickets +
                "</span></div>",
            )
            .join("");
}
function chat(m) {
  const c = $("#chat");
  if (c.querySelector("p") === null) c.textContent = "";
  c.insertAdjacentHTML(
    "beforeend",
    "<p><b>" + esc(m.name) + "</b> " + esc(m.text) + "</p>",
  );
  if (c.children.length > 50) c.firstChild.remove();
  c.scrollTop = c.scrollHeight;
}

let notifications = false;
const alerts = $("#alerts");
async function pushState() {
  if (!navigator.serviceWorker || !window.PushManager) return;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  alerts.textContent = sub ? "Alerts on ✓" : "Wicket alerts";
}
alerts.onclick = async () => {
  try {
    if (!signed()) return;
    if (!navigator.serviceWorker || !window.PushManager)
      return toast("Push needs HTTPS and a compatible browser");
    if ((await Notification.requestPermission()) !== "granted")
      return toast("Allow notifications first");
    const reg = await navigator.serviceWorker.ready;
    const current = await reg.pushManager.getSubscription();
    if (current) await current.unsubscribe();
    else {
      const { publicKey } = await (await fetch("/api/push/key")).json();
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: publicKey,
      });
      try {
        await post("matches/demo/push", sub.toJSON());
      } catch (e) {
        await sub.unsubscribe();
        throw e;
      }
    }
    await pushState();
  } catch (e) {
    toast(e.message);
  }
};
pushState().catch(() => {});
$("#admin").onclick = () =>
  post("matches/demo/simulate", {}).catch((e) => toast(e.message));
async function mine() {
  if (!auth) return;
  const id = auth.user.id;
  try {
    const { picks } = await post("matches/demo/mine", {});
    if (auth?.user.id !== id) return;
    for (const p of picks)
      sessionStorage[[id, p.round, p.innings, p.over].join("-")] = p.bucket;
    $("#mine div").innerHTML =
      picks
        .map(
          (p) =>
            "<p>Match " +
            p.round +
            " · Innings " +
            p.innings +
            " · Over " +
            p.over +
            " · " +
            p.bucket +
            " runs · " +
            (p.points === null ? "Pending" : p.points + " pts") +
            "</p>",
        )
        .join("") || "<p>No picks yet.</p>";
    render();
  } catch (e) {
    toast(e.message);
  }
}
function connect() {
  const ws = new WebSocket(
    (location.protocol === "https:" ? "wss://" : "ws://") +
      location.host +
      "/ws?matchId=demo&since=" +
      (last()?.seq || 0),
  );
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.type === "ball") {
      if (m.seq <= (last()?.seq || 0)) return;
      if (m.seq !== (last()?.seq || 0) + 1) return ws.close();
      balls.push(m);
      if (balls.length > 400) balls.shift();
      if (!live) return;
      if (m.outcome === "W" && notifications)
        navigator.serviceWorker?.ready.then((r) =>
          r.showNotification(
            "Wicket! " + m.team + " " + m.score + "/" + m.wickets,
          ),
        );
    } else if (m.type === "sync") {
      live = true;
      mine();
      $("#connection").textContent = "● LIVE";
      board = m.board;
      $("#chat").textContent = "Be the first to cheer.";
      m.chat.forEach(chat);
    } else if (m.type === "chat") return chat(m);
    else if (m.type === "board") {
      board = m.board;
      mine();
    } else if (m.type === "comment") {
      const x = balls.find((x) => x.seq === m.seq);
      if (x) x.event = m.event;
    }
    try {
      localStorage.balls = JSON.stringify(balls);
    } catch {}
    render();
  };
  ws.onclose = () => {
    live = false;
    $("#connection").textContent = "Offline";
    render();
    setTimeout(connect, 1500);
  };
}
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
if (Recognition) {
  const mic = document.createElement("button");
  mic.type = "button";
  mic.textContent = "Voice";
  mic.title = "Dictate a match question";
  $("#ask").append(mic);
  mic.onclick = () => {
    if (!signed()) return;
    const voice = new Recognition();
    voice.lang = "en-IN";
    voice.onresult = (e) => {
      $("#ask input").value = e.results[0][0].transcript;
      $("#ask").requestSubmit();
    };
    voice.onerror = () =>
      toast("Voice unavailable. Type your question instead.");
    voice.onend = () => {
      mic.disabled = false;
      mic.textContent = "Voice";
    };
    mic.disabled = true;
    mic.textContent = "Listening…";
    voice.start();
  };
}
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js");
render();
connect();
