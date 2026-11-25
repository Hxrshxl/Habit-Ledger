import { NextRequest, NextResponse } from "next/server";
import { z } from "zod/v4";
import { AiError, aiEnabled, generateObject, userInput } from "@/lib/ai";

export const dynamic = "force-dynamic";

const PlanSchema = z.object({
  milestones: z.array(
    z.object({
      title: z.string().describe("Concise, action-oriented"),
      explanation: z.string().describe("Why this milestone matters and what achieving it unlocks"),
      estimated_duration: z.string().describe("e.g. '3 weeks' or '2 months'"),
      order_index: z.number().int(),
      dependencies: z.array(z.number().int()).describe("order_index values this milestone depends on"),
      success_criteria: z.string().describe("Specific, measurable definition of done"),
      target_date: z.string().nullable().describe("YYYY-MM-DD, or null when the goal has no target date"),
      habits: z.array(
        z.object({
          title: z.string().describe("Starts with a verb, specific"),
          frequency: z.enum(["daily", "weekdays", "weekly"]),
          times_per_week: z.number().int(),
          target: z.number(),
          unit: z.string(),
          why: z.string().describe("One sentence: how this habit drives the milestone"),
        }),
      ),
    }),
  ),
});
type GeneratedMilestone = z.infer<typeof PlanSchema>["milestones"][number];

export async function POST(req: NextRequest) {
  if (!aiEnabled()) {
    return NextResponse.json({ error: "AI planning is off. Set ANTHROPIC_API_KEY to enable it." }, { status: 503 });
  }

  const b = await req.json().catch(() => null);
  if (!b?.title) return NextResponse.json({ error: "title is required." }, { status: 400 });

  const { title, description = "", category = "General", timeframe_label = "custom",
    start_date, target_date, ai_context = "" } = b;

  const prompt = `Break this goal into a realistic, actionable plan of milestones, each with daily habits.

Goal: ${userInput(title, 300)}
Category: ${userInput(category, 60)}
Description: ${userInput(description, 2000)}
Timeline: ${String(timeframe_label).slice(0, 40)} (${String(start_date)} to ${target_date ? String(target_date) : "open-ended"})
Constraints from the user: ${userInput(ai_context || "none provided", 2000)}
Today's date: ${String(start_date)}

Guidelines:
- Milestone count by timeline: 3 months → 2-3, 6 months → 3-4, 1 year → 4-6, 3+ years → 5-8
- Each milestone has 2-4 habits
- Habits are concrete: "Solve 2 DSA problems", not "Practice coding"
- Milestones build in order; dependencies lists the order_index values a milestone needs (empty for the first)
- Spread target dates evenly across the timeline; use null only when there is no target date
- Everything must be specific to this goal, no generic advice`;

  let plan: z.infer<typeof PlanSchema>;
  try {
    plan = await generateObject(prompt, PlanSchema, { effort: "medium" });
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError("Planning failed. Try again.");
    return NextResponse.json({ error: err.message }, { status: err.status });
  }

  // Normalise and validate the plan
  const milestones: GeneratedMilestone[] = plan.milestones.map((ms, i) => ({
    title:              String(ms.title ?? `Milestone ${i + 1}`).slice(0, 150),
    explanation:        String(ms.explanation ?? "").slice(0, 500),
    estimated_duration: String(ms.estimated_duration ?? "").slice(0, 60),
    order_index:        Number(ms.order_index ?? i + 1),
    dependencies:       Array.isArray(ms.dependencies) ? ms.dependencies.map(Number) : [],
    success_criteria:   String(ms.success_criteria ?? "").slice(0, 400),
    target_date:        ms.target_date && /^\d{4}-\d{2}-\d{2}$/.test(String(ms.target_date)) ? String(ms.target_date) : null,
    habits: (Array.isArray(ms.habits) ? ms.habits : []).map((h) => ({
      title:         String(h.title ?? "Habit").slice(0, 120),
      frequency:     ["daily","weekdays","weekly"].includes(h.frequency) ? h.frequency : "daily",
      times_per_week: Number(h.times_per_week ?? 5),
      target:        Number(h.target ?? 1),
      unit:          String(h.unit ?? "time").slice(0, 40),
      why:           String(h.why ?? "").slice(0, 200),
    })),
  }));

  return NextResponse.json({ milestones });
}
