"""Fictional data for Studio verification. Use only in an empty directory."""

import json
import shutil
from pathlib import Path


def make_fixture(root: Path) -> None:
    root.mkdir(parents=True, exist_ok=True)
    if any(root.iterdir()):
        raise ValueError("Use a new, empty directory for the synthetic studio.")
    handoff = root / "handoff"
    handoff.mkdir()
    from sources import source_root

    shutil.copyfile(
        source_root() / "handoff" / "check_slop.py", handoff / "check_slop.py"
    )

    def account(company, domain, person, inbox):
        return {
            "company": company,
            "domain": domain,
            "primary_contact": {
                "person": person,
                "title": "Engineering lead",
                "work_email": f"{inbox}@{domain}",
                "email_status": "verified",
                "linkedin_url": None,
            },
            "hiring_status": "Open role",
            "fit_note": "The team owns deployment tooling.",
            "source_url": f"https://{domain}/roles/1",
            "queue_bucket": "ready_email_and_li",
            "outreach_status": "never_sent",
        }

    northwind = account("Northwind", "northwind.example", "Ada Example", "ada")
    held = account("Held Labs", "held.example", "Lin Example", "lin")
    (handoff / "master-accounts.json").write_text(
        json.dumps({"accounts": [northwind, held]})
    )
    (handoff / "ab-founder-20-2026-12-25.json").write_text(
        json.dumps(
            [
                {
                    "company": "Northwind",
                    "person": "Ada Example",
                    "subject": "Northwind deployment role",
                    "email_body": "Hi Ada, how is the search for a deployment engineer going?",
                    "linkedin_dm": "Hi Ada, is the deployment role still open?",
                }
            ]
        )
    )
    (handoff / "suppression.md").write_text(
        "## Already sent\n\n"
        "## Active holds\n\n"
        "| Company | Reason |\n"
        "| --- | --- |\n"
        "| Held Labs | Do not contact |\n\n"
        "## Channel blockers\n\n"
        "## Generic inbox\n"
    )
    (root / "data.json").write_text(
        json.dumps(
            {
                "roles": [
                    {
                        "company": "Northwind",
                        "title": "Deployment Engineer",
                        "location": "London",
                        "url": northwind["source_url"],
                    }
                ]
            }
        )
    )
