"""College-wide rules from the client's November 2026 revisions.

- Facility types: a laboratory subject can need one kind of laboratory.
- NO_CLASS_PERIOD: no class crosses a period such as 12:00-13:00.
- YEAR_LEVEL_TIME_WINDOW: a year level's classes stay inside its hours.
- OVERFLOW_DAY: a day used only when the rest of the week is full.
- DAY_PAIRS: a class that meets twice a week meets Mon-Wed or Tue-Thu.
- Generic faculty labels (TBA, PE FACULTY) are not one person.
"""

from __future__ import annotations

from engine.domain.models import (
    ConstraintHardness,
    DirectiveModel,
    DirectiveType,
    HardConstraintCode,
    Problem,
    RoomModel,
    RoomType,
    ScheduledMeetingEntry,
    Weekday,
)
from engine.solver.cpsat_solver import solve_problem
from engine.validator.validator import validate_schedule
from tests.test_phase2_and_phase5 import _base_problem, _valid_entries


def _codes(problem: Problem, entries: list[ScheduledMeetingEntry]) -> list[HardConstraintCode]:
    return [v.code for v in validate_schedule(problem, entries).violations]


def _with_directives(problem: Problem, *directives: DirectiveModel) -> Problem:
    return problem.model_copy(update={"directives": [*problem.directives, *directives]})


def _no_mwf(problem: Problem) -> Problem:
    """The base CE lecture is MWF; free it so day rules can be tested."""
    return problem.model_copy(
        update={
            "offerings": [
                o.model_copy(update={"meeting_pattern": "ANY"}) for o in problem.offerings
            ]
        }
    )


# --- Facility types ---------------------------------------------------------


def _physics_lab_problem() -> Problem:
    prob = _base_problem()
    return prob.model_copy(
        update={
            "rooms": [
                RoomModel(
                    code="LEC-1", type=RoomType.LECTURE, facility_type="LECTURE_ROOM", capacity=45
                ),
                RoomModel(
                    code="LAB-1", type=RoomType.LAB, facility_type="COMPUTER_LAB", capacity=35
                ),
                RoomModel(
                    code="PHY-1", type=RoomType.LAB, facility_type="PHYSICS_LAB", capacity=35
                ),
            ],
            "offerings": [
                o.model_copy(update={"required_facility_type": "PHYSICS_LAB"})
                if o.code == "OFF-CPE201L"
                else o
                for o in prob.offerings
            ],
        }
    )


def test_a_lab_that_needs_a_facility_type_uses_only_that_type() -> None:
    prob = _physics_lab_problem()
    # The base schedule puts the lab in LAB-1, a computer lab.
    assert _codes(prob, _valid_entries()).count(HardConstraintCode.HC_05) == 2
    sol = solve_problem(prob, time_limit_seconds=5)
    lab_rooms = {e.room_code for e in sol.entries if e.offering_code == "OFF-CPE201L"}
    assert lab_rooms == {"PHY-1"}
    assert validate_schedule(prob, sol.entries).hard_violation_count == 0


def test_a_lab_without_a_facility_type_may_use_any_laboratory() -> None:
    prob = _physics_lab_problem().model_copy(update={"offerings": _base_problem().offerings})
    assert HardConstraintCode.HC_05 not in _codes(prob, _valid_entries())


# --- No-class period --------------------------------------------------------

LUNCH = DirectiveModel(
    id="DIR-LUNCH",
    type=DirectiveType.NO_CLASS_PERIOD,
    hardness=ConstraintHardness.HARD,
    start_min=720,
    end_min=780,
)


def test_no_class_crosses_the_no_class_period() -> None:
    base = _base_problem()
    prob = _with_directives(
        base.model_copy(update={"term": base.term.model_copy(update={"official_breaks": []})}),
        LUNCH,
    )
    crossing = [e.model_copy(update={"start_min": 690, "end_min": 780}) for e in _valid_entries()]
    assert _codes(prob, crossing).count(HardConstraintCode.HC_12) == 4
    sol = solve_problem(prob, time_limit_seconds=5)
    assert len(sol.entries) == 4
    assert all(e.end_min <= 720 or e.start_min >= 780 for e in sol.entries)


# --- Year-level hours -------------------------------------------------------


def test_a_year_level_stays_inside_its_hours() -> None:
    first_year_afternoon = DirectiveModel(
        id="DIR-Y1",
        type=DirectiveType.YEAR_LEVEL_TIME_WINDOW,
        hardness=ConstraintHardness.HARD,
        year_level=1,
        start_min=780,
        end_min=1050,
    )
    prob = _with_directives(_base_problem(), first_year_afternoon)
    # The base schedule has the year 1 lecture at 07:30; the year 2 lab is not affected.
    assert _codes(prob, _valid_entries()).count(HardConstraintCode.HC_12) == 2
    sol = solve_problem(prob, time_limit_seconds=5)
    year1 = [e for e in sol.entries if e.offering_code == "OFF-CE101"]
    assert len(year1) == 2
    assert all(e.start_min >= 780 and e.end_min <= 1050 for e in year1)


# --- Overflow day -----------------------------------------------------------


def test_the_overflow_day_is_used_only_when_needed() -> None:
    friday = DirectiveModel(
        id="DIR-FRI",
        type=DirectiveType.OVERFLOW_DAY,
        hardness=ConstraintHardness.SOFT,
        weekday=Weekday.FRIDAY,
        weight=10,
    )
    prob = _with_directives(_no_mwf(_base_problem()), friday)
    sol = solve_problem(prob, time_limit_seconds=5)
    assert len(sol.entries) == 4
    assert all(e.weekday != Weekday.FRIDAY for e in sol.entries)

    on_friday = [
        e.model_copy(update={"weekday": Weekday.FRIDAY}) if e.id == "E2" else e
        for e in _valid_entries()
    ]
    unmet = validate_schedule(prob, on_friday).quality.unmet_preferences
    assert any("overflow" in u.description for u in unmet)


# --- Monday-Wednesday / Tuesday-Thursday ------------------------------------

PAIRS = DirectiveModel(
    id="DIR-PAIRS", type=DirectiveType.DAY_PAIRS, hardness=ConstraintHardness.HARD
)


def test_twice_a_week_classes_meet_mon_wed_or_tue_thu() -> None:
    prob = _with_directives(_no_mwf(_base_problem()), PAIRS)
    assert HardConstraintCode.HC_12 not in _codes(prob, _valid_entries())
    mon_thu = [
        e.model_copy(update={"weekday": Weekday.THURSDAY}) if e.id == "E2" else e
        for e in _valid_entries()
    ]
    assert _codes(prob, mon_thu).count(HardConstraintCode.HC_12) == 1

    sol = solve_problem(prob, time_limit_seconds=5)
    assert len(sol.entries) == 4
    pairs = {(Weekday.MONDAY, Weekday.WEDNESDAY), (Weekday.TUESDAY, Weekday.THURSDAY)}
    for code in ("OFF-CE101", "OFF-CPE201L"):
        days = tuple(
            sorted(
                (e.weekday for e in sol.entries if e.offering_code == code),
                key=lambda d: list(Weekday).index(d),
            )
        )
        assert days in pairs


# --- Generic faculty labels -------------------------------------------------


def test_a_generic_faculty_label_is_not_one_person() -> None:
    base = _base_problem()
    prob = base.model_copy(
        update={
            "faculty": [
                f.model_copy(update={"generic": True}) if f.code == "FAC-1" else f
                for f in base.faculty
            ]
        }
    )
    # FAC-1 teaching two classes at once: a conflict for a person, not for "TBA".
    overlapping = [
        *_valid_entries(),
        _valid_entries()[0].model_copy(
            update={"id": "E5", "offering_code": "OFF-CE101-B", "room_code": "LAB-1"}
        ),
    ]
    assert HardConstraintCode.HC_01 in _codes(base, overlapping)
    assert HardConstraintCode.HC_01 not in _codes(prob, overlapping)
