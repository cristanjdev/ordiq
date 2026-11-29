"""Preferred (SOFT, approved) Dean directives count in the schedule.

A required directive removes choices; a preferred one costs the schedule a
penalty each time it is broken. The solver follows it whenever it can, still
places the class when it cannot, and the validator reports each breach as an
unmet preference, never as a hard violation.
"""

from __future__ import annotations

from engine.domain.models import (
    ConstraintHardness,
    DirectiveModel,
    DirectiveType,
    FacultyModel,
    Problem,
    QualificationModel,
    RoomModel,
    RoomType,
    ScheduledMeetingEntry,
    Weekday,
)
from engine.solver.cpsat_solver import solve_problem
from engine.validator.validator import validate_schedule
from tests.test_college_rules import _no_mwf, _with_directives
from tests.test_phase2_and_phase5 import _base_problem, _valid_entries

SOFT = ConstraintHardness.SOFT


def _preferred(**fields: object) -> DirectiveModel:
    return DirectiveModel(id="DIR-P", hardness=SOFT, weight=10, **fields)


def _no_breaks(problem: Problem) -> Problem:
    return problem.model_copy(
        update={"term": problem.term.model_copy(update={"official_breaks": []})}
    )


def _unmet(problem: Problem, entries: list[ScheduledMeetingEntry]) -> list[str]:
    result = validate_schedule(problem, entries)
    assert result.hard_violation_count == 0
    return [
        u.description
        for u in result.quality.unmet_preferences
        if u.description.startswith("Preferred directive not met")
    ]


def _ce101(entries: list[ScheduledMeetingEntry]) -> list[ScheduledMeetingEntry]:
    return [e for e in entries if e.offering_code == "OFF-CE101"]


def test_a_preferred_no_class_period_is_kept_free_when_possible() -> None:
    # 08:30-11:00, where the solver would otherwise put the CE lecture.
    morning = _preferred(type=DirectiveType.NO_CLASS_PERIOD, start_min=510, end_min=660)
    prob = _with_directives(_no_breaks(_base_problem()), morning)
    assert len(_unmet(prob, _valid_entries())) == 4

    sol = solve_problem(prob, time_limit_seconds=5)
    assert len(sol.entries) == 4
    assert all(e.end_min <= 510 or e.start_min >= 660 for e in sol.entries)
    assert _unmet(prob, sol.entries) == []


def test_a_preferred_rule_gives_way_when_it_cannot_be_met() -> None:
    # The whole teaching day is "preferred free": a required rule would leave
    # every class unscheduled; a preferred one still lets them all be placed.
    all_day = _preferred(type=DirectiveType.NO_CLASS_PERIOD, start_min=0, end_min=1440)
    prob = _with_directives(_base_problem(), all_day)
    sol = solve_problem(prob, time_limit_seconds=5)
    assert len(sol.entries) == 4
    assert len(_unmet(prob, sol.entries)) == 4


def test_a_preferred_year_level_window_is_followed() -> None:
    afternoons = _preferred(
        type=DirectiveType.YEAR_LEVEL_TIME_WINDOW, year_level=1, start_min=780, end_min=1050
    )
    prob = _with_directives(_base_problem(), afternoons)
    assert len(_unmet(prob, _valid_entries())) == 2  # the year 1 lecture is at 07:30
    sol = solve_problem(prob, time_limit_seconds=5)
    year1 = _ce101(sol.entries)
    assert len(year1) == 2
    assert all(e.start_min >= 780 and e.end_min <= 1050 for e in year1)


def test_a_preferred_faculty_day_off_is_followed() -> None:
    off_monday = _preferred(
        type=DirectiveType.FACULTY_NOT_ON_DAY, faculty_code="FAC-1", weekday=Weekday.MONDAY
    )
    prob = _with_directives(_no_mwf(_base_problem()), off_monday)
    assert len(_unmet(prob, _valid_entries())) == 1  # E1 is FAC-1 on Monday
    sol = solve_problem(prob, time_limit_seconds=5)
    assert len(_ce101(sol.entries)) == 2
    assert all(e.weekday != Weekday.MONDAY for e in _ce101(sol.entries))


def test_a_preferred_room_is_used() -> None:
    base = _base_problem()
    prob = _with_directives(
        base.model_copy(
            update={
                "rooms": [*base.rooms, RoomModel(code="LEC-2", type=RoomType.LECTURE, capacity=45)]
            }
        ),
        _preferred(type=DirectiveType.REQUIRE_ROOM, offering_code="OFF-CE101", room_code="LEC-2"),
    )
    assert len(_unmet(prob, _valid_entries())) == 2  # the base schedule uses LEC-1
    sol = solve_problem(prob, time_limit_seconds=5)
    assert {e.room_code for e in _ce101(sol.entries)} == {"LEC-2"}


def test_a_preferred_faculty_assignment_is_used() -> None:
    base = _base_problem()
    other = base.faculty[0].model_copy(update={"code": "FAC-3", "name": "Faculty Three"})
    prob = _with_directives(
        base.model_copy(
            update={
                "faculty": [*base.faculty, FacultyModel.model_validate(other.model_dump())],
                "qualifications": [
                    *base.qualifications,
                    QualificationModel(faculty_code="FAC-3", subject_code="CE101"),
                ],
            }
        ),
        _preferred(
            type=DirectiveType.ASSIGN_FACULTY, offering_code="OFF-CE101", faculty_code="FAC-3"
        ),
    )
    assert len(_unmet(prob, _valid_entries())) == 2  # the base schedule uses FAC-1
    sol = solve_problem(prob, time_limit_seconds=5)
    assert {e.faculty_code for e in _ce101(sol.entries)} == {"FAC-3"}


def test_preferred_day_pairs_are_followed_and_breaches_reported() -> None:
    prob = _with_directives(_no_mwf(_base_problem()), _preferred(type=DirectiveType.DAY_PAIRS))
    assert _unmet(prob, _valid_entries()) == []
    mon_thu = [
        e.model_copy(update={"weekday": Weekday.THURSDAY}) if e.id == "E2" else e
        for e in _valid_entries()
    ]
    assert len(_unmet(prob, mon_thu)) == 1

    sol = solve_problem(prob, time_limit_seconds=5)
    assert len(sol.entries) == 4
    assert _unmet(prob, sol.entries) == []


def test_an_unapproved_preferred_directive_does_not_count() -> None:
    lunch = _preferred(type=DirectiveType.NO_CLASS_PERIOD, start_min=720, end_min=780)
    prob = _with_directives(
        _no_breaks(_base_problem()), lunch.model_copy(update={"approved": False})
    )
    crossing = [e.model_copy(update={"start_min": 690, "end_min": 780}) for e in _valid_entries()]
    assert _unmet(prob, crossing) == []
