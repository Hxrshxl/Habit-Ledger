import { NextResponse } from "next/server";
import { AiError, aiEnabled, generateText } from "@/lib/ai";
import { listHabits, entriesForRange, listContext } from "@/lib/db";
import {
  addDays, fmt, localToday, parseDate, buildEntryMap, computeStreak, statForRange,
} from "@/lib/core";

export const dynamic = "force-dynamic";

export async function POST() {
  if (!aiEnabled())
    return NextResponse.json(
      { error: "AI coach is off. Set ANTHROPIC_API_KEY in your environment and restart to enable it." },
      { status: 503 }
    );

  const today = localToday();
  const from = fmt(addDays(parseDate(today), -30));
  const habits = await listHabits();
  const emap = buildEntryMap(await entriesForRange(from, today));

  const lines = habits.map((h) => {
    const s = statForRange(h, emap, from, today);
    const st = computeStreak(h, emap, today);
    return `${h.name} [${h.category}]: ${s.done} done / ${s.skipped} skipped over 30d, streak ${st.current} ${st.unit}`;
  });
  const ctx = await listContext(from, today);
  const avg = (xs: number[]) => (xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : "n/a");
  lines.push(
    `Context: avg sleep ${avg(ctx.map((c) => c.sleep_hours!).filter((x) => x != null))}h, ` +
    `avg mood ${avg(ctx.map((c) => c.mood!).filter((x) => x != null))}/5`
  );

  const prompt =
    `You are a pragmatic habit coach. My last 30 days:\n\n${lines.join("\n")}\n\n` +
    `Reply in under 130 words, plain text: 1) the biggest pattern, 2) weakest habit + one concrete fix, 3) one thing to keep doing.`;

  try {
    const advice = await generateText(prompt, { effort: "low" });
    return NextResponse.json({ advice });
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError("Coach request failed.");
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
}
