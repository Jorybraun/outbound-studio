import { z } from "zod";
import watch from "./steps/watch.step.json";
import verify from "./steps/verify.step.json";
import find from "./steps/find.step.json";
import filter from "./steps/filter.step.json";
import save from "./steps/save.step.json";
import draft from "./steps/draft.step.json";

// Ports name versioned records. Step files contain data, never executable code.
const value = z.string().min(1).max(220);
const opening = z.strictObject({
  eventId: value,
  company: value,
  role: value,
  location: value,
  held: z.boolean(),
});
const signal = opening.extend({ sources: z.array(value).max(4), team: value });
const qualified = signal.extend({ reason: value });
const contact = qualified.extend({
  contactId: value,
  person: value,
  title: value,
});
const person = contact.extend({ recordId: value });
const draftRecord = person.extend({
  body: z.string().min(1).max(700),
  status: z.literal("For review"),
});
export const ports = {
  opening,
  signal,
  qualified,
  contact,
  person,
  draft: draftRecord,
};
export type Opening = z.infer<typeof opening>;
export type Person = z.infer<typeof person>;
export type Draft = z.infer<typeof draftRecord>;
export type Payload = z.infer<(typeof ports)[keyof typeof ports]>;
export const portLabels = {
  opening: "Role update",
  signal: "Hiring signal",
  qualified: "Verified role",
  contact: "Contact match",
  person: "Saved person",
  draft: "Draft for review",
};

function definition<
  const A extends string,
  const I extends keyof typeof ports,
  const O extends keyof typeof ports,
  S extends z.ZodRawShape,
>(operation: A, input: I, output: O, settings: S) {
  return z.strictObject({
    format: z.literal("studio.step/v1"),
    operation: z.literal(operation),
    name: z.string().min(1).max(52).regex(/\S/),
    input: z.literal(input),
    output: z.literal(output),
    settings: z.strictObject(settings),
  });
}
export const stepSchema = z.discriminatedUnion("operation", [
  definition("watch", "opening", "signal", {
    location: z.enum(["London", "Any location"]),
  }),
  definition("verify", "signal", "qualified", {
    minSources: z.union([z.literal(1), z.literal(2)]),
  }),
  definition("find", "qualified", "contact", {}),
  definition("filter", "contact", "contact", {
    contains: z.string().min(1).max(60).regex(/\S/),
  }),
  definition("save", "contact", "person", { collection: z.literal("People") }),
  definition("draft", "person", "draft", {
    question: z.string().min(1).max(160).regex(/\S/),
  }),
]);
export type Step = z.infer<typeof stepSchema>;
export type Op = Step["operation"];
export const catalog = [watch, verify, find, filter, save, draft].map((s) =>
  stepSchema.parse(s),
);
export function template(op: Op) {
  return catalog.find((s) => s.operation === op)!;
}
export const planSchema = z
  .strictObject({
    format: z.literal("studio.loops/v1"),
    steps: z.array(stepSchema).min(3).max(5),
    trigger: z.enum(["person_added", "manual"]),
    review: stepSchema,
  })
  .superRefine((plan, ctx) => {
    let port: Step["input"] | Step["output"] = "opening";
    const seen = new Set<Op>();
    for (const step of plan.steps) {
      if (
        step.operation === "draft" ||
        seen.has(step.operation) ||
        step.input !== port
      ) {
        ctx.addIssue({
          code: "custom",
          message:
            "Connect matching outputs and inputs. Use each action once per loop.",
        });
        return;
      }
      seen.add(step.operation);
      port = step.output;
    }
    if (!seen.has("find") || plan.review.operation !== "draft")
      ctx.addIssue({
        code: "custom",
        message:
          "Keep the contact lookup and the draft review in their own loops.",
      });
  });
export type Plan = z.infer<typeof planSchema>;
export function initialPlan(): Plan {
  return planSchema.parse({
    format: "studio.loops/v1",
    steps: catalog.slice(0, 3),
    trigger: "person_added",
    review: template("draft"),
  });
}
export const storeSchema = z.strictObject({
  plan: planSchema,
  people: z.array(person).max(10),
  drafts: z.array(draftRecord).max(10),
});
export type Store = z.infer<typeof storeSchema>;
export function fresh(): Store {
  return { plan: initialPlan(), people: [], drafts: [] };
}

export function parseFile(body: string, expected?: Op) {
  if (body.length > 32000)
    throw Error("Choose a step or loop file smaller than 32 KB.");
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    throw Error("This file is not valid JSON. Check the brackets and quotes.");
  }
  if (expected) {
    const result = stepSchema.safeParse(data);
    if (!result.success)
      throw Error(
        "Invalid step. Check the format, action, input, output and settings against the schema.",
      );
    if (result.data.operation !== expected)
      throw Error(
        "This file belongs to a different step. Select the matching action first.",
      );
    return result.data;
  }
  const result = planSchema.safeParse(data);
  if (!result.success)
    throw Error(
      "Invalid loops. Check the step order, settings and input types. Saved records are unchanged.",
    );
  return result.data;
}

export function fileSchema() {
  const defs = Object.fromEntries(
    Object.entries(ports).map(([key, s]) => [key, z.toJSONSchema(s)]),
  );
  return {
    ...z.toJSONSchema(stepSchema),
    title: "Studio step v1",
    description: "Input and output values name the payload contracts in $defs.",
    $defs: defs,
  };
}
