import {
  ports,
  type Opening,
  type Step,
  type Payload,
  type Store,
  type Plan,
  type Person,
  type Draft,
} from "./contract";

export const samples = [
  {
    company: "Northwind",
    role: "Deployment engineer",
    team: "Deployment Engineering",
    person: "Ada Example",
    title: "Engineering manager",
    held: false,
    sources: ["Employer job listing", "Team directory"],
  },
  {
    company: "Birch Labs",
    role: "Product engineer",
    team: "Product",
    person: "Riley Sample",
    title: "Head of Product",
    held: false,
    sources: ["Employer job listing"],
  },
  {
    company: "Harbor",
    role: "Platform engineer",
    team: "Platform",
    person: "Morgan Demo",
    title: "Engineering lead",
    held: true,
    sources: ["Employer job listing", "Team directory"],
  },
  {
    company: "Juniper",
    role: "Systems engineer",
    team: "Systems",
    person: "Alex Sample",
    title: "Engineering director",
    held: false,
    sources: ["Employer job listing", "Team directory"],
  },
].map((s, i) => ({
  ...s,
  location: i === 3 ? "Berlin" : "London",
  eventId: "opening-" + (i + 1),
  contactId: "contact-" + (i + 1),
}));
export type Sample = (typeof samples)[number];
export type Outcome = {
  step: Step;
  input: Payload;
  output?: Payload;
  note: string;
  status: "ready" | "hold" | "review" | "skip";
};
type Result = { note: string; output?: Payload; status?: Outcome["status"] };

// The handlers have no access to browser storage, live records, mail or external tools.
function evaluate(step: Step, raw: Payload): Result {
  const input = ports[step.input].parse(raw);
  const source = samples.find((x) => x.eventId === input.eventId);
  if (!source) throw Error("Unknown sample. Reset the demo to continue.");
  if (source.held || input.held)
    return {
      note: "Active hold. No contact lookup or draft allowed.",
      status: "hold",
    };
  switch (step.operation) {
    case "watch": {
      const data = ports.opening.parse(input);
      if (
        step.settings.location !== "Any location" &&
        data.location !== step.settings.location
      )
        return { note: "Outside the selected location.", status: "skip" };
      return {
        note: data.location + " · " + data.role,
        output: { ...data, team: source.team, sources: source.sources },
      };
    }
    case "verify": {
      const data = ports.signal.parse(input);
      if (data.sources.length < step.settings.minSources)
        return {
          note: "Needs another source. Only the job listing is available.",
          status: "review",
        };
      const reason =
        data.sources.length === 1 ? "One source accepted" : "Two sources agree";
      return { note: reason, output: { ...data, reason } };
    }
    case "find": {
      const data = ports.qualified.parse(input);
      return {
        note: source.person + " · " + source.title,
        output: {
          ...data,
          person: source.person,
          title: source.title,
          contactId: source.contactId,
        },
      };
    }
    case "filter": {
      const data = ports.contact.parse(input);
      return data.title
        .toLowerCase()
        .includes(step.settings.contains.trim().toLowerCase())
        ? { note: "Title matches", output: data }
        : { note: "Title does not match the filter.", status: "skip" };
    }
    case "save": {
      const data = ports.contact.parse(input);
      return {
        note: "Save " + data.person + " to People",
        output: { ...data, recordId: "people/" + data.contactId },
      };
    }
    case "draft": {
      const data = ports.person.parse(input);
      return {
        note: "Ready for human review",
        output: {
          ...data,
          status: "For review",
          body:
            "Hi " +
            data.person.split(" ")[0] +
            ", I saw the " +
            data.role.toLowerCase() +
            " opening on your " +
            data.team +
            " team at " +
            data.company +
            ". " +
            step.settings.question,
        },
      };
    }
  }
}
export function evaluateStep(step: Step, input: Payload): Outcome {
  const result = evaluate(step, input);
  return {
    input,
    step,
    status: result.status ?? "ready",
    note: result.note,
    output: result.output ? ports[step.output].parse(result.output) : undefined,
  };
}
export function preview(plan: Plan, sample: Sample) {
  const { eventId, company, role, location, held } = sample;
  const start: Opening = { eventId, company, role, location, held };
  let next: Payload = start;
  const path: Outcome[] = [];
  for (const step of plan.steps) {
    const outcome = evaluateStep(step, next);
    path.push(outcome);
    if (!outcome.output) break;
    next = outcome.output;
  }
  return path;
}
export function reviewStep(step: Step, person: Person): Draft {
  return ports.draft.parse(evaluateStep(step, person).output);
}
export function validateRecords(store: Store) {
  const ids = new Set(store.people.map((p) => p.recordId));
  const reviewed = new Set(store.drafts.map((d) => d.recordId));
  if (
    ids.size !== store.people.length ||
    reviewed.size !== store.drafts.length ||
    store.people.some(
      (person) =>
        !samples.some(
          (s) =>
            !s.held &&
            !person.held &&
            person.role === s.role &&
            person.team === s.team &&
            person.location === s.location &&
            person.title === s.title &&
            person.recordId === "people/" + s.contactId &&
            s.eventId === person.eventId &&
            s.contactId === person.contactId &&
            s.person === person.person &&
            person.company === s.company,
        ),
    ) ||
    store.drafts.some(
      (d) =>
        !store.people.some(
          (p) =>
            !d.held &&
            p.recordId === d.recordId &&
            p.eventId === d.eventId &&
            p.person === d.person &&
            p.company === d.company,
        ),
    )
  )
    throw Error("Unknown preview record.");
  return store;
}
export function apply(store: Store, which: "discovery" | "review") {
  const people = [...store.people],
    drafts = [...store.drafts];
  const addDraft = (person: Person) => {
    if (!drafts.some((d) => d.recordId === person.recordId))
      drafts.push(reviewStep(store.plan.review, person));
  };
  if (which === "discovery") {
    for (const sample of samples) {
      const last = preview(store.plan, sample).at(-1)!;
      if (last.step.operation !== "save" || !last.output) continue;
      const person = ports.person.parse(last.output);
      if (people.some((p) => p.recordId === person.recordId)) continue;
      people.push(person);
      if (store.plan.trigger === "person_added") addDraft(person);
    }
  } else people.forEach(addDraft);
  return { ...store, people, drafts };
}
