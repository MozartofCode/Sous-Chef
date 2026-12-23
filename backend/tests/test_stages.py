from app.coach.stages import STAGE_IDS, STAGES

CONTRACT_ORDER = ["gather", "whisk", "move_phone", "melt_butter", "cook", "review"]
CONTRACT_TITLES = [
    "Gather",
    "Crack and whisk",
    "Move phone",
    "Melt butter",
    "Cook",
    "Plate and review",
]
CONTRACT_HEAT = [False, False, False, True, True, False]
STAGE_FIELDS = {
    "id": str,
    "order": int,
    "title": str,
    "phone_position": str,
    "user_hint": str,
    "checklist": list,
    "heat_on": bool,
    "next_label": str,
}


def test_stage_ids_match_contract():
    assert list(STAGE_IDS) == CONTRACT_ORDER
    assert [s.order for s in STAGES] == [1, 2, 3, 4, 5, 6]


def test_stages_response_matches_contract(client):
    r = client.get("/api/stages")
    assert r.status_code == 200
    body = r.json()
    assert set(body) == {"recipe", "stages"}

    assert body["recipe"] == {
        "title": "Fluffy scrambled eggs",
        "ingredients": ["2 eggs", "A pinch of salt", "1 tablespoon butter"],
        "tools": ["Nonstick pan", "Spatula", "Bowl", "Fork"],
        "heat": "Medium",
    }

    stages = body["stages"]
    assert [s["id"] for s in stages] == CONTRACT_ORDER
    assert [s["title"] for s in stages] == CONTRACT_TITLES
    assert [s["heat_on"] for s in stages] == CONTRACT_HEAT
    for stage in stages:
        assert set(stage) == set(STAGE_FIELDS)
        for field, kind in STAGE_FIELDS.items():
            assert type(stage[field]) is kind, (stage["id"], field)
        assert stage["title"] and stage["phone_position"] and stage["user_hint"]
        assert stage["next_label"]
        assert all(isinstance(item, str) for item in stage["checklist"])


def test_gather_matches_contract_example(client):
    gather = client.get("/api/stages").json()["stages"][0]
    assert gather == {
        "id": "gather",
        "order": 1,
        "title": "Gather",
        "phone_position": "On the counter, facing your workspace",
        "user_hint": "Put everything where the camera can see it.",
        "checklist": ["Eggs", "Butter", "Salt", "Bowl", "Pan", "Spatula", "Fork"],
        "heat_on": False,
        "next_label": "I have everything",
    }


def test_hints_do_not_repeat_fixed_safety_text(client):
    # The frontend shows the safety reminders as fixed text (TECH_SPEC.md section 6),
    # so the hints must not repeat them.
    stages = {s["id"]: s for s in client.get("/api/stages").json()["stages"]}
    for stage in stages.values():
        assert "splatter" not in stage["user_hint"]
        assert "liquid egg remains" not in stage["user_hint"]


def test_cook_label_does_not_declare_food_done(client):
    stages = {s["id"]: s for s in client.get("/api/stages").json()["stages"]}
    assert stages["cook"]["next_label"] == "No liquid egg left"
