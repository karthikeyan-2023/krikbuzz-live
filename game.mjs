export const buckets = ["0-5", "6-10", "11+"];
export function points(bucket, runs) {
  return [10, 3, 0][
    Math.abs(buckets.indexOf(bucket) - (runs < 6 ? 0 : runs <= 10 ? 1 : 2))
  ];
}
export function next(s) {
  if (!s || s.end)
    return {
      round: (s?.round || 0) + (s?.innings === 1 ? 0 : 1),
      innings: s?.innings === 1 ? 2 : 1,
      over: 1,
    };
  return {
    round: s.round,
    innings: s.innings,
    over: s.over + Number(s.closed),
  };
}
// Delivery progression and the next unopened betting-free prediction window differ.
export function predictionWindow(s) {
  if (!s || s.end || s.over === 20) return next(s && { ...s, end: true });
  return { round: s.round, innings: s.innings, over: s.over + 1 };
}
export function deliver(s, outcome) {
  const { round, innings, over } = next(s);
  const prev = s && !s.end ? s : null;
  const target = innings === 2 ? (prev?.target ?? s.score + 1) : null;
  const legal = outcome !== "Wd",
    runs = Number(outcome) || Number(!legal);
  const balls = (prev?.balls || 0) + Number(legal),
    score = (prev?.score || 0) + runs;
  const wickets = (prev?.wickets || 0) + Number(outcome === "W");
  const end = balls === 120 || wickets === 10 || (!!target && score >= target);
  const closed = end || (legal && balls % 6 === 0);
  const recent = [...(prev && !prev.closed ? prev.recent : []), outcome];
  const team = innings === 1 ? "India" : "Australia";
  const event =
    {
      W: "Wicket! The batting side loses another.",
      Wd: "Wide. One extra and the ball must be bowled again.",
      0: "Dot ball. No change to the score.",
      4: "Four! A boundary for " + team + ".",
      6: "Six! A big hit for " + team + ".",
    }[outcome] || runs + (runs === 1 ? " run." : " runs.");
  return {
    type: "ball",
    seq: (s?.seq || 0) + 1,
    at: Date.now(),
    round,
    innings,
    team,
    target,
    over,
    score,
    wickets,
    balls,
    overs: Math.floor(balls / 6) + "." + (balls % 6),
    rate: (balls ? (score * 6) / balls : 0).toFixed(2),
    recent,
    outcome,
    runs,
    legal,
    closed,
    end,
    overRuns: (prev && !prev.closed ? prev.overRuns : 0) + runs,
    event,
  };
}
