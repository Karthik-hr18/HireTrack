import asyncio

from app.ai import job_analyzer, matching_service, resume_parser


def test_resume_parser_validates_generated_json(monkeypatch) -> None:
    async def fake_generate_text(**_kwargs: object) -> str:
        return '{"skills":[{"name":"Python"}],"education":[],"experience":[],"projects":[],"certifications":[]}'

    monkeypatch.setattr(resume_parser, "generate_text", fake_generate_text)

    result = asyncio.run(resume_parser.parse_resume_text("Python developer"))

    assert result.skills[0].name == "Python"


def test_resume_parser_joins_list_descriptions(monkeypatch) -> None:
    async def fake_generate_text(**_kwargs: object) -> str:
        return (
            '{"skills":[],"education":[],"experience":[],"projects":['
            '{"name":"Project","description":["Built a web app","Added API tests"]}],'
            '"certifications":[]}'
        )

    monkeypatch.setattr(resume_parser, "generate_text", fake_generate_text)

    result = asyncio.run(resume_parser.parse_resume_text("Project experience"))

    assert result.projects[0].description == "Built a web app\nAdded API tests"


def test_job_analyzer_validates_generated_json(monkeypatch) -> None:
    async def fake_generate_text(*_args: object, **_kwargs: object) -> str:
        return (
            "Here is the analysis:\n"
            '{"skills":[{"name":"Python","importance":"HIGH","evidenceExpected":"Build APIs"}],'
            '"qualifications":[],"experienceRequirements":[]}\n'
        )

    monkeypatch.setattr(job_analyzer, "generate_text", fake_generate_text)

    result = asyncio.run(
        job_analyzer.analyze_job(
            title="Backend Engineer",
            description="Build APIs",
            requirements="Python",
            min_experience=1,
            max_experience=3,
        )
    )

    assert result.skills[0].importance == "HIGH"


def test_candidate_match_validates_generated_json(monkeypatch) -> None:
    async def fake_generate_text(*_args: object, **_kwargs: object) -> str:
        return (
            "Based on the provided job and resume, here is the JSON:\n"
            "```json\n"
            '{"matchedSkills":["Python"],"missingEvidence":[],'
            '"explanation":"Resume shows Python API experience."}'
            "\n```"
        )

    monkeypatch.setattr(matching_service, "generate_text", fake_generate_text)

    result = asyncio.run(
        matching_service.assess_candidate_match(
            resume_profile={"skills": ["Python"]},
            job_analysis={"skills": [{"name": "Python"}]},
            job_title="Backend Engineer",
        )
    )

    assert result.matchedSkills == ["Python"]
