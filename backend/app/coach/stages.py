"""The six stages. Single source of truth.

The /api/stages response, the system prompt, the stage messages and the
next_stage enum are all generated from STAGES. See TECH_SPEC.md 4.7.
"""

from dataclasses import dataclass

RECIPE = {
    "title": "Fluffy scrambled eggs",
    "ingredients": ["2 eggs", "A pinch of salt", "1 tablespoon butter"],
    "tools": ["Nonstick pan", "Spatula", "Bowl", "Fork"],
    "heat": "Medium",
}


@dataclass(frozen=True)
class Stage:
    # UI fields (API_CONTRACT.md section 3)
    id: str
    order: int
    title: str
    phone_position: str
    user_hint: str
    checklist: tuple[str, ...]
    heat_on: bool
    next_label: str
    # Prompt-only fields
    coach_goal: str
    watch_for: str
    exit_condition: str
    common_mistakes: tuple[str, ...]

    def ui_dict(self) -> dict[str, object]:
        return {
            "id": self.id,
            "order": self.order,
            "title": self.title,
            "phone_position": self.phone_position,
            "user_hint": self.user_hint,
            "checklist": list(self.checklist),
            "heat_on": self.heat_on,
            "next_label": self.next_label,
        }


STAGES: tuple[Stage, ...] = (
    Stage(
        id="gather",
        order=1,
        title="Gather",
        phone_position="On the counter, facing your workspace",
        user_hint="Put everything where the camera can see it.",
        checklist=("Eggs", "Butter", "Salt", "Bowl", "Pan", "Spatula", "Fork"),
        heat_on=False,
        next_label="I have everything",
        coach_goal=(
            "Confirm that 2 eggs, butter, salt, a bowl, a nonstick pan, a spatula and a fork "
            "are all present."
        ),
        watch_for="Each of the seven items. Name what you can see and what is still missing.",
        exit_condition="You have seen all seven items.",
        common_mistakes=(
            "Items are outside the camera's view.",
            "A metal or scratched pan instead of a nonstick pan.",
            "A whisk or spoon instead of a fork; that is fine, say so and move on.",
        ),
    ),
    Stage(
        id="whisk",
        order=2,
        title="Crack and whisk",
        phone_position="On the counter, facing your workspace",
        user_hint="Crack both eggs into the bowl, add a pinch of salt, then whisk with the fork.",
        checklist=(),
        heat_on=False,
        next_label="Eggs are whisked",
        coach_goal=(
            "Have the user crack 2 eggs into the bowl, add a pinch of salt, "
            "and whisk with the fork."
        ),
        watch_for="Bits of shell in the bowl, and streaks of clear egg white.",
        exit_condition="The mixture looks evenly yellow with no clear streaks.",
        common_mistakes=(
            "Shell falls into the bowl; have them lift it out with a larger piece of shell.",
            "Stopping while streaks of clear white remain.",
            "Too much salt; a pinch is what fits between a thumb and one finger.",
        ),
    ),
    Stage(
        id="move_phone",
        order=3,
        title="Move phone",
        phone_position="Propped beside the stove, angled down into the pan",
        user_hint="Prop your phone beside the stove so the whole pan is in view. "
        "Keep it away from heat and splatter.",
        checklist=(),
        heat_on=False,
        next_label="Phone is in place",
        coach_goal=(
            "Have the user put the pan on the stove with the heat still off, then prop the phone "
            "beside the stove, angled down into the pan, away from heat and splatter."
        ),
        watch_for="Whether the whole pan is in view.",
        exit_condition="The user says the phone is in place and you can see the whole pan.",
        common_mistakes=(
            "The phone is too close to the burner.",
            "Only part of the pan is in view.",
            "The phone is likely to slide or fall.",
            "Turning the heat on before the phone is in place.",
        ),
    ),
    Stage(
        id="melt_butter",
        order=4,
        title="Melt butter",
        phone_position="Propped beside the stove, angled down into the pan",
        user_hint="Turn the heat to medium and add the butter.",
        checklist=(),
        heat_on=True,
        next_label="Butter is melted",
        coach_goal="Have the user set the pan on medium heat and add 1 tablespoon of butter.",
        watch_for="The butter melting, then foaming, and any browning.",
        exit_condition="The butter is fully melted and foaming.",
        common_mistakes=(
            "Heat is too high and the butter browns.",
            "Pouring the eggs in before the butter has melted.",
            "Waiting too long, so the butter turns brown.",
        ),
    ),
    Stage(
        id="cook",
        order=5,
        title="Cook",
        phone_position="Propped beside the stove, angled down into the pan",
        user_hint="Pour in the eggs and keep them moving. Check that no liquid egg remains.",
        checklist=(),
        heat_on=True,
        next_label="Eggs are cooked",
        coach_goal=(
            "Have the user pour in the eggs, push them gently from the edges with the spatula, "
            "and keep them moving."
        ),
        watch_for=(
            "Edges setting, eggs that need a stir, any browning, and liquid egg that is left."
        ),
        exit_condition=(
            "You can see no liquid egg. Tell the user to turn the heat off first, then call "
            "next_stage."
        ),
        common_mistakes=(
            "Leaving the eggs still, so the bottom browns.",
            "Stirring too hard and breaking the eggs into tiny pieces.",
            "Heat is too high.",
            "Leaving the pan on the heat after the eggs have set.",
        ),
    ),
    Stage(
        id="review",
        order=6,
        title="Plate and review",
        phone_position="Held over the plate",
        user_hint="Put the eggs on a plate and hold your phone over it. "
        "Check that no liquid egg remains.",
        checklist=(),
        heat_on=False,
        next_label="Finish",
        coach_goal=(
            "Have the user plate the eggs and hold the phone over the plate. Look at the color "
            "and texture, then give exactly one thing to try next time."
        ),
        watch_for="Brown spots, dryness, and wetness.",
        exit_condition="You have given exactly one thing to try next time.",
        common_mistakes=(
            "Brown spots: the heat was too high or the eggs sat still.",
            "Dry, crumbly eggs: they stayed on the heat too long.",
            "Wet eggs: they needed a little longer.",
        ),
    ),
)

STAGE_IDS: tuple[str, ...] = tuple(s.id for s in STAGES)
STAGES_BY_ID: dict[str, Stage] = {s.id: s for s in STAGES}
HEAT_STAGE_IDS: tuple[str, ...] = tuple(s.id for s in STAGES if s.heat_on)
