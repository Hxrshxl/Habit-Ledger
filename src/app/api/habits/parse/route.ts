import { NextRequest, NextResponse } from "next/server";
import { z } from "zod/v4";
import { AiError, aiEnabled, generateObject, userInput } from "@/lib/ai";

export const dynamic = "force-dynamic";

const ParsedHabitSchema = z.object({
  name: z.string(),
  category: z.enum(["Health", "Learning", "Career", "Finance", "Personal", "Routine", "Other"]),
  frequency_type: z.enum(["daily", "weekdays", "weekly", "interval"]),
  interval_days: z.number().int(),
  weekdays: z.string().describe("Comma-separated weekday codes, Sun=0 … Sat=6, e.g. \"1,3,5\"; empty unless frequency_type is weekdays"),
  times_per_week: z.number().int(),
  quantity_target: z.number(),
  quantity_unit: z.string(),
  why: z.string(),
});
type ParsedHabit = z.infer<typeof ParsedHabitSchema>;

export async function POST(req: NextRequest) {
  if (!aiEnabled()) return NextResponse.json({ error: "AI parsing is off. Set ANTHROPIC_API_KEY to enable it." }, { status: 503 });

  const b = await req.json().catch(() => null);
  const text = String(b?.text ?? "").trim();
  if (!text) return NextResponse.json({ error: "text is required." }, { status: 400 });

  const prompt = `Turn this plain-English habit description into a structured habit.

User input: ${userInput(text, 500)}

name: short action-oriented habit name, starting with a verb, at most 60 characters.
why: one sentence on why this habit matters.

Rules for frequency_type:
- "daily" → every single day (e.g. "meditate daily", "drink water every day")
- "weekdays" → specific named days (e.g. "every Saturday and Sunday" → weekdays="0,6"; "every Monday Wednesday Friday" → weekdays="1,3,5"; "weekdays only" → weekdays="1,2,3,4,5")
  - Weekday codes: Sun=0, Mon=1, Tue=2, Wed=3, Thu=4, Fri=5, Sat=6
  - weekdays field = comma-separated codes, e.g. "1,3,5"
- "weekly" → X times per week without specific days (e.g. "3 times a week", "twice weekly")
  - times_per_week = the number (1-7)
- "interval" → every N days/weeks/months (e.g. "every 2 weeks", "once a month", "twice a month")
  - interval_days = number of days between occurrences
  - "twice a month" or "2 times a month" → interval_days=15
  - "once a month" or "monthly" → interval_days=30
  - "every 2 weeks" or "biweekly" or "fortnightly" → interval_days=14
  - "every week" → interval_days=7
  - "every 3 months" or "quarterly" → interval_days=90
  - "every 10 days" → interval_days=10

Rules for quantity:
- If the user mentions a measurable amount (pages, km, minutes, problems, glasses, reps), set quantity_target > 0 and quantity_unit to the unit
- "read 30 pages" → quantity_target=30, quantity_unit="pages"
- "run 5km" → quantity_target=5, quantity_unit="km"
- "drink 8 glasses of water" → quantity_target=8, quantity_unit="glasses"
- Otherwise quantity_target=0, quantity_unit=""

Category inference:
- Health: exercise, diet, sleep, grooming, medical
- Learning: reading, courses, studying, coding practice
- Career: job search, networking, work tasks, portfolio
- Finance: savings, budgeting, expenses
- Routine: daily chores, maintenance tasks
- Personal: relationships, hobbies, mental health`;

  let parsed: ParsedHabit;
  try {
    parsed = await generateObject(prompt, ParsedHabitSchema, { effort: "low", maxTokens: 4000 });
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError("Parsing failed. Try rephrasing.");
    return NextResponse.json({ error: err.message }, { status: err.status });
  }

  const FREQ = ["daily", "weekdays", "weekly", "interval"];
  const result: ParsedHabit = {
    name:           String(parsed.name ?? "").slice(0, 80),
    category:       ["Health","Learning","Career","Finance","Personal","Routine","Other"].includes(parsed.category) ? parsed.category : "Health",
    frequency_type: FREQ.includes(parsed.frequency_type) ? parsed.frequency_type as ParsedHabit["frequency_type"] : "daily",
    interval_days:  Math.max(1, Math.min(365, Number(parsed.interval_days) || 7)),
    weekdays:       String(parsed.weekdays ?? ""),
    times_per_week: Math.max(1, Math.min(7, Number(parsed.times_per_week) || 1)),
    quantity_target: Math.max(0, Number(parsed.quantity_target) || 0),
    quantity_unit:  String(parsed.quantity_unit ?? "").slice(0, 20),
    why:            String(parsed.why ?? "").slice(0, 120),
  };

  return NextResponse.json(result);
}
