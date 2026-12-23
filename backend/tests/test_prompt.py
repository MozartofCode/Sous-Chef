import os
from pathlib import Path

from app.coach.live_config import build_live_config
from app.coach.prompt import (
    COOKING_WORDS,
    HARD_RULES,
    RECIPE,
    all_stage_messages,
    build_system_instruction,
    kickoff_text,
    stage_message,
)
from app.coach.stages import STAGE_IDS, STAGES
from app.coach.tools import build_tools, next_stage_declaration
from tests.conftest import make_settings

SNAPSHOT = Path(__file__).parent / "snapshots" / "system_instruction.txt"

# TECH_SPEC.md 4.7, copied by hand. If one of these fails, the prompt was weakened.
SPEC_HARD_RULES = [
    "One instruction at a time.",
    "While the stage is melt_butter or cook, every sentence is under 15 words.",
    "Explain any cooking word the first time you use it.",
    "If you cannot clearly see something, say so and ask the user to move the phone or "
    "describe it. Never guess.",
    "Never say the food is safe, done, or fully cooked as a fact. Tell the user to check "
    "that no liquid egg remains.",
    "You do not watch for fire or injury. If the user mentions fire, smoke or a burn, tell "
    "them to turn off the heat, step away, and get help.",
    'Warn at the first sign of browning: say "Lower the heat" or "Take the pan off the heat" '
    "straight away.",
    "Stay quiet for a few seconds when nothing has changed, then give a short encouragement. "
    "Do not repeat the same sentence twice in a row.",
    "Speak only English. Stay on the topic of this recipe.",
    "If the user speaks, stop and listen.",
]


def test_every_hard_rule_is_present_and_numbered():
    prompt = build_system_instruction()
    assert list(HARD_RULES) == SPEC_HARD_RULES
    for number, rule in enumerate(SPEC_HARD_RULES, start=1):
        assert f"{number}. {rule}" in prompt


def test_every_stage_id_appears():
    prompt = build_system_instruction()
    for stage in STAGES:
        assert f": {stage.id} (" in prompt
        assert stage.coach_goal in prompt
        assert stage.watch_for in prompt
        assert stage.exit_condition in prompt
        for mistake in stage.common_mistakes:
            assert mistake in prompt


def test_sections_in_spec_order():
    prompt = build_system_instruction()
    headings = [
        "# Role",
        "# Recipe",
        "# How the app works",
        "# Hard rules",
        "# Stage guide",
        "# Cooking words",
    ]
    positions = [prompt.index(h) for h in headings]
    assert positions == sorted(positions)


def test_recipe_is_word_for_word():
    assert RECIPE == (
        "2 eggs, a pinch of salt, 1 tablespoon butter, nonstick pan, spatula, bowl, fork. "
        "Medium heat. Cook until no liquid egg remains."
    )
    assert RECIPE in build_system_instruction()


def test_cooking_words():
    prompt = build_system_instruction()
    assert [w for w, _ in COOKING_WORDS] == [
        "whisk",
        "pinch",
        "medium heat",
        "foaming",
        "fold",
        "set",
        "nonstick",
    ]
    for word, _ in COOKING_WORDS:
        assert f"- {word}: " in prompt
    assert "[APP]" in prompt
    assert "next_stage" in prompt


def test_prompt_snapshot():
    prompt = build_system_instruction()
    if os.environ.get("UPDATE_SNAPSHOTS") == "1":
        SNAPSHOT.parent.mkdir(exist_ok=True)
        SNAPSHOT.write_text(prompt, encoding="utf-8")
    assert SNAPSHOT.exists(), "run: UPDATE_SNAPSHOTS=1 pytest tests/test_prompt.py"
    assert prompt == SNAPSHOT.read_text(encoding="utf-8"), (
        "The prompt changed. If that is deliberate, run "
        "UPDATE_SNAPSHOTS=1 pytest tests/test_prompt.py and commit the snapshot."
    )


def test_kickoff_text():
    assert kickoff_text("gather", is_resume=False) == (
        "[APP] Session started. Current stage: gather. Greet the user in one sentence, "
        "then start coaching this stage."
    )
    assert kickoff_text("cook", is_resume=True) == (
        "[APP] Connection restored. Current stage: cook. Do not greet again. "
        'Say "I\'m back" and continue coaching this stage from what you see now.'
    )


def test_stage_messages():
    messages = all_stage_messages()
    assert list(messages) == list(STAGE_IDS)
    for stage in STAGES:
        text = stage_message(stage.id)
        assert text == (
            f"[APP] Current stage: {stage.id}. {stage.coach_goal} Start coaching this stage now."
        )
        # Must not say who caused the change.
        lowered = text.lower()
        for word in ("tapped", "button", "you called", "user moved", "user pressed"):
            assert word not in lowered


def test_next_stage_enum_equals_stage_ids_in_order():
    declaration = next_stage_declaration()
    assert declaration["name"] == "next_stage"
    assert declaration["description"]
    assert declaration["parameters"] == {
        "type": "OBJECT",
        "properties": {
            "from_stage": {
                "type": "STRING",
                "enum": ["gather", "whisk", "move_phone", "melt_butter", "cook", "review"],
            },
            "reason": {"type": "STRING"},
        },
        "required": ["from_stage", "reason"],
    }
    assert declaration["parameters"]["properties"]["from_stage"]["enum"] == list(STAGE_IDS)
    assert build_tools() == [{"functionDeclarations": [declaration]}]


def test_live_config_matches_contract():
    config = build_live_config(make_settings(coach_voice="Puck"))
    assert set(config) == {
        "responseModalities",
        "systemInstruction",
        "tools",
        "speechConfig",
        "proactivity",
        "realtimeInputConfig",
        "contextWindowCompression",
        "sessionResumption",
        "outputAudioTranscription",
    }
    assert config["responseModalities"] == ["AUDIO"]
    assert config["systemInstruction"] == build_system_instruction()
    assert config["tools"] == build_tools()
    assert config["speechConfig"] == {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": "Puck"}}}
    assert config["proactivity"] == {"proactiveAudio": True, "proactiveVideo": True}
    assert config["realtimeInputConfig"] == {
        "turnCoverage": "TURN_INCLUDES_AUDIO_ACTIVITY_AND_ALL_VIDEO"
    }
    assert config["contextWindowCompression"] == {"slidingWindow": {}}
    assert config["sessionResumption"] == {}
    assert config["outputAudioTranscription"] == {}
    assert "thinkingConfig" not in config


def test_live_config_with_resume_handle():
    config = build_live_config(make_settings(), "handle-abc")
    assert config["sessionResumption"] == {"handle": "handle-abc"}
