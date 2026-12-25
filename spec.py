"""Validated ordered paths. Only registered operations can run."""

import re
from typing import Literal
from pydantic import BaseModel, Field, ConfigDict, model_validator
from jsonschema import Draft202012Validator
from jsonschema.exceptions import SchemaError

BASE = [
    (
        "ingest_gate",
        "Ingest signal",
        "signal",
        "function",
        "Check the account and suppression list before processing.",
        ["suppression"],
        "GateResult",
    ),
    (
        "enrich_owner",
        "Find owner",
        "enrich",
        "agent",
        "Identify the primary contact. Use only the name and title on file.",
        ["master_accounts"],
        "OwnerCandidate",
    ),
    (
        "research_team",
        "Research team",
        "research",
        "agent",
        "Summarize the hiring evidence for {{company}}. Keep uncertainty explicit.",
        ["team_evidence", "role_board"],
        "TeamEvidence",
    ),
    (
        "draft_copy",
        "Draft copy",
        "draft",
        "agent",
        "Use the saved pilot copy when available. Keep the question specific and brief.\n\n# Subject\n{{subject}}\n# Email\n{{email}}\n# LinkedIn\n{{dm}}",
        ["pilot_copy", "compose"],
        "DraftPacket",
    ),
    (
        "lint_and_review",
        "Review draft",
        "review",
        "human_gate",
        "Check the copy, correct any errors and approve the exact draft.",
        ["check_slop"],
        "ReviewDecision",
    ),
    (
        "execute_or_stop",
        "Prepare handoff",
        "send",
        "function",
        "Release approved drafts locally. Never contact anyone.",
        ["draft_card"],
        "OutcomeEvent",
    ),
]
TOOLS = {
    "signal": ["suppression"],
    "enrich": ["master_accounts", "role_board"],
    "research": ["team_evidence", "role_board", "firecrawl"],
    "draft": ["pilot_copy", "compose"],
    "review": ["check_slop"],
    "send": ["draft_card"],
    "note": ["team_evidence", "role_board"],
}
LOCKS = {
    "signal": ["suppression"],
    "enrich": ["master_accounts"],
    "research": ["team_evidence"],
    "draft": ["compose"],
    "review": ["check_slop"],
    "send": ["draft_card"],
    "note": [],
}
MODELS = [
    "Pilot template",
    "Short template",
    "Apple Intelligence",
    "Ollama · qwen3:4b",
    "Ollama · llama3.2",
]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Draft(Strict):
    subject: str = Field(min_length=1, max_length=200, pattern=r"^[^\r\n]+$")
    email: str = Field(min_length=1, max_length=5000)
    dm: str = Field(min_length=1, max_length=3000)

    @model_validator(mode="after")
    def filled(self):
        if not all(v.strip() for v in self.model_dump().values()):
            raise ValueError("Fill in all draft fields.")
        return self


def schema(name):
    return {
        "type": "object",
        "required": ["type"],
        "properties": {"type": {"const": name}},
    }


class Node(Strict):
    id: str = Field(pattern=r"^[a-z][a-z0-9_]{0,48}$")
    name: str = Field(min_length=1, max_length=55)
    op: Literal["signal", "enrich", "research", "draft", "review", "send", "note"]
    kind: Literal["function", "agent", "human_gate"]
    model: str = "Pilot template"
    prompt: str = Field(min_length=1, max_length=6000)
    prompt_ver: int = Field(default=1, ge=1)
    tools: list[str]
    when: Literal["always", "missing_roles", "has_roles", "linkedin_only"] = "always"
    input_schema: dict
    output_schema: dict
    attempts: int = Field(default=2, ge=1, le=3)
    budget_usd: float = Field(default=0, ge=0, le=100, allow_inf_nan=False)
    x: float = Field(ge=-10000, le=10000, allow_inf_nan=False)
    y: float = Field(ge=-10000, le=10000, allow_inf_nan=False)

    @model_validator(mode="after")
    def validate_node(self):
        if self.op != "note" and self.when != "always":
            raise ValueError("Only extra steps can be conditional.")
        if self.model not in MODELS:
            raise ValueError("Choose a supported local model.")
        if not set(LOCKS[self.op]) <= set(self.tools) <= set(TOOLS[self.op]):
            raise ValueError("This step requires its safety and core tools.")
        required = {
            "review": "human_gate",
            "send": "function",
            "signal": "function",
        }.get(self.op)
        if (required and self.kind != required) or (
            not required and self.kind == "human_gate" and self.op != "note"
        ):
            raise ValueError(
                "The entry check, final review and draft-only handoff are fixed."
            )
        for s in [self.input_schema, self.output_schema]:
            # Restrict schema vocabulary. Never resolve references or run user regular expressions.
            def safe(obj):
                if not isinstance(obj, dict) or set(obj) - {
                    "type",
                    "properties",
                    "required",
                    "const",
                    "enum",
                    "maxLength",
                    "minLength",
                    "description",
                    "items",
                    "additionalProperties",
                }:
                    raise ValueError(
                        "Use a plain object schema without references or expressions."
                    )
                for value in obj.get("properties", {}).values():
                    safe(value)
                for k in ("items", "additionalProperties"):
                    if k in obj and not isinstance(obj[k], bool):
                        safe(obj[k])

            try:
                safe(s)
                Draft202012Validator.check_schema(s)
            except (SchemaError, AttributeError, TypeError):
                raise ValueError("Invalid JSON schema.")
        return self


class SystemSpec(Strict):
    workspace_id: str = Field(pattern=r"^[a-z0-9][a-z0-9_-]{0,45}$")
    name: str = Field(min_length=1, max_length=70)
    revision: int = Field(default=1, ge=1)
    nodes: list[Node] = Field(min_length=6, max_length=18)

    @model_validator(mode="after")
    def safe_path(self):
        core = [n for n in self.nodes if n.op != "note"]
        if [(n.id, n.op) for n in core] != [(r[0], r[2]) for r in BASE] or len(
            set(n.id for n in self.nodes)
        ) != len(self.nodes):
            raise ValueError("Use distinct steps and preserve the 00Q safety path.")
        if any(n.op == "note" and not n.id.startswith("custom_") for n in self.nodes):
            raise ValueError("Give additional steps a custom_ identifier.")
        if [n.op for n in self.nodes[:3]] != ["signal", "enrich", "research"] or [
            n.op for n in self.nodes[-3:]
        ] != ["draft", "review", "send"]:
            raise ValueError("Place custom steps between team research and drafting.")
        return self


def default_spec(workspace="pipey", name="PIPEY"):
    nodes = []
    last = "RawEvent"
    for i, (key, label, op, kind, prompt, tools, out) in enumerate(BASE):
        nodes.append(
            Node(
                id=key,
                name=label,
                kind=kind,
                op=op,
                prompt=prompt,
                tools=tools,
                x=(i if i < 3 else 5 - i) * 335,
                y=0 if i < 3 else 253,
                input_schema=schema(last),
                output_schema=schema(out),
            )
        )
        last = out
    return SystemSpec(workspace_id=workspace, name=name, nodes=nodes)


def add_step(spec, label, instructions, human=False):
    index = len(spec.nodes) - 3
    uid = next(
        k for k in range(1, 20) if not any(n.id == f"custom_{k}" for n in spec.nodes)
    )
    condition = "always"
    if re.search(
        r"(?:no |missing |without )(?:open |active )?(?:roles?|jobs?)|(?:roles?|jobs?) (?:are |is )?missing",
        instructions,
        re.I,
    ):
        condition = "missing_roles"
    elif re.search(r"linkedin[- ]only", instructions, re.I):
        condition = "linkedin_only"
    elif re.search(
        r"(if|when).*?(?:open roles|roles found|roles exist)", instructions, re.I
    ):
        condition = "has_roles"
    n = Node(
        id=f"custom_{uid}",
        when=condition,
        name=label[:55],
        kind="human_gate" if human else "agent",
        op="note",
        prompt=instructions,
        tools=["team_evidence"],
        x=670 + (index - 2) * 335,
        y=0,
        input_schema=schema("TeamEvidence"),
        output_schema=schema("TeamEvidence"),
    )
    spec.nodes.insert(index, n)
    return spec


def generate(spec: SystemSpec, motion: str):
    """Offline intent parser. It never grants a model a tool or removes a check."""
    draft = next(n for n in spec.nodes if n.op == "draft")
    research = next(n for n in spec.nodes if n.op == "research")
    if re.search(r"\b(short|shorter|brief|concise|compact)\b", motion, re.I):
        draft.model = "Short template"
    if re.search(r"\b(roles?|vacancies|openings|hiring|jobs?)\b", motion, re.I):
        research.tools = list(dict.fromkeys(research.tools + ["role_board"]))
    if re.search(
        r"\b(?:add|include|extra|second|another)\b.*\b(approval|review|checkpoint|gate)\b",
        motion,
        re.I,
    ):
        add_step(spec, "Review evidence", motion, True)
    elif re.search(
        r"\b(add|include|extra)\b.*\b(step|research|analysis|check)\b", motion, re.I
    ):
        add_step(spec, "Check evidence", motion)
    question = re.search(r"([^.!?\n]{3,120}\?)", motion)
    if question:
        draft.prompt = re.sub(
            r"# Email\n.*?(?=\n# LinkedIn)",
            lambda _: "# Email\nHi {{first}},\n\n" + question.group(1).strip(),
            draft.prompt,
            flags=re.S,
        )
    draft.prompt = "## Motion\n" + motion + "\n\n" + draft.prompt
    return SystemSpec.model_validate(spec.model_dump())
