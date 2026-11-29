"""Domain models and shared enums for the ORDIQ engine."""

import re
from enum import StrEnum
from typing import Any, Literal

from pydantic import BaseModel, Field


class Weekday(StrEnum):
    """Teaching days of the week (D-05)."""

    MONDAY = "MONDAY"
    TUESDAY = "TUESDAY"
    WEDNESDAY = "WEDNESDAY"
    THURSDAY = "THURSDAY"
    FRIDAY = "FRIDAY"
    SATURDAY = "SATURDAY"


WEEKDAY_ORDER: list[Weekday] = [
    Weekday.MONDAY,
    Weekday.TUESDAY,
    Weekday.WEDNESDAY,
    Weekday.THURSDAY,
    Weekday.FRIDAY,
    Weekday.SATURDAY,
]


class EmploymentType(StrEnum):
    """Faculty employment classifications from the manuscript."""

    FULL_TIME_PERMANENT = "FULL_TIME_PERMANENT"
    FULL_TIME_NON_PERMANENT = "FULL_TIME_NON_PERMANENT"
    PART_TIME = "PART_TIME"
    VISITING = "VISITING"


class RoomType(StrEnum):
    """Room classifications."""

    LECTURE = "LECTURE"
    LAB = "LAB"


class ComponentType(StrEnum):
    """Course offering component types."""

    LECTURE = "LECTURE"
    LAB = "LAB"


class ConstraintHardness(StrEnum):
    """Constraint hardness levels."""

    HARD = "HARD"
    SOFT = "SOFT"


class HardConstraintCode(StrEnum):
    """Catalogue codes for mandatory constraints (Section 6)."""

    HC_01 = "HC-01"
    HC_02 = "HC-02"
    HC_03 = "HC-03"
    HC_04 = "HC-04"
    HC_05 = "HC-05"
    HC_06 = "HC-06"
    HC_07 = "HC-07"
    HC_08 = "HC-08"
    HC_09 = "HC-09"
    HC_10 = "HC-10"
    HC_11 = "HC-11"
    HC_12 = "HC-12"
    HC_13 = "HC-13"
    HC_14 = "HC-14"
    HC_15 = "HC-15"
    HC_16 = "HC-16"


# HC-16: the college's rule 3(d) — lower-year sections have no evening classes.
# "Lower years" is first and second year (manuscript 5.1), and a class is in the
# evening when it ends after 6:00 PM. Kept here so the validator and the solver
# read the same definition without importing each other.
LOWER_YEAR_MAX_LEVEL = 2
EVENING_START_MIN = 18 * 60


def is_lower_year_evening(year_level: int, end_min: int) -> bool:
    """True when a meeting of a section at this year level would break HC-16."""
    return year_level <= LOWER_YEAR_MAX_LEVEL and end_min > EVENING_START_MIN


_TIME_WINDOW = re.compile(r"(\d{1,2}):?(\d{2})\s*-\s*(\d{1,2}):?(\d{2})")


def time_preference_met(value: str, start_min: int, end_min: int) -> bool | None:
    """Whether a meeting meets a faculty PREFERRED_TIME value (SC-01).

    Accepts MORNING (starts before noon), AFTERNOON (starts at noon or later) or a
    window such as "07:30-12:00" (the meeting fits inside it). Returns None when
    the value is not understood, so the preference is ignored rather than guessed.
    """
    val = value.strip().upper()
    if "MORNING" in val:
        return start_min < 720
    if "AFTERNOON" in val:
        return start_min >= 720
    m = _TIME_WINDOW.fullmatch(val)
    if not m:
        return None
    win_start = int(m[1]) * 60 + int(m[2])
    win_end = int(m[3]) * 60 + int(m[4])
    if win_end <= win_start:
        return None
    return win_start <= start_min and end_min <= win_end


def preferred_days_by_faculty(prefs: "list[FacultyPreferenceModel]") -> dict[str, set[str]]:
    """Approved PREFERRED_DAY rows merged per faculty member (SC-01).

    A faculty member may list several preferred days (one row each, or
    "MONDAY, WEDNESDAY"); a meeting meets the preference on any of them.
    """
    days: dict[str, set[str]] = {}
    for pref in prefs:
        if pref.approved and pref.type == "PREFERRED_DAY":
            names = {d.upper() for d in re.split(r"[\s,/]+", pref.value) if d}
            days.setdefault(pref.faculty_code, set()).update(names)
    return days


NEVER_WAIVABLE_CODES: set[HardConstraintCode] = {
    HardConstraintCode.HC_01,
    HardConstraintCode.HC_02,
    HardConstraintCode.HC_03,
}


class SoftConstraintCode(StrEnum):
    """Catalogue codes for soft preference objectives (Section 6)."""

    SC_01 = "SC-01"
    SC_02 = "SC-02"
    SC_03 = "SC-03"
    SC_04 = "SC-04"
    SC_05 = "SC-05"
    SC_06 = "SC-06"
    SC_07 = "SC-07"
    SC_08 = "SC-08"
    SC_09 = "SC-09"
    SC_10 = "SC-10"
    SC_11 = "SC-11"
    SC_12 = "SC-12"
    SC_13 = "SC-13"
    SC_14 = "SC-14"
    SC_15 = "SC-15"
    SC_16 = "SC-16"


class DirectiveType(StrEnum):
    """Closed set of chat-driven directive types (D-16)."""

    FACULTY_NOT_ON_DAY = "FACULTY_NOT_ON_DAY"
    FACULTY_TIME_WINDOW = "FACULTY_TIME_WINDOW"
    SECTION_TIME_WINDOW = "SECTION_TIME_WINDOW"
    AVOID_ROOM = "AVOID_ROOM"
    REQUIRE_ROOM = "REQUIRE_ROOM"
    PIN_MEETING = "PIN_MEETING"
    ASSIGN_FACULTY = "ASSIGN_FACULTY"
    SET_WEIGHT = "SET_WEIGHT"
    # College-wide rules (client revision, November 2026)
    NO_CLASS_PERIOD = "NO_CLASS_PERIOD"
    YEAR_LEVEL_TIME_WINDOW = "YEAR_LEVEL_TIME_WINDOW"
    OVERFLOW_DAY = "OVERFLOW_DAY"
    DAY_PAIRS = "DAY_PAIRS"


class UnscheduledReasonCode(StrEnum):
    """Reason codes for meetings left unscheduled (2C Diagnostics)."""

    NO_QUALIFIED_FACULTY = "NO_QUALIFIED_FACULTY"
    NO_ROOM_CAPACITY = "NO_ROOM_CAPACITY"
    FACULTY_LOAD_FULL = "FACULTY_LOAD_FULL"
    NO_COMMON_SLOT = "NO_COMMON_SLOT"


class ErrorDetail(BaseModel):
    """Structured error body."""

    code: str = Field(..., description="Stable machine-readable error code.")
    message: str = Field(..., description="Human-readable error summary.")
    details: dict[str, Any] = Field(
        default_factory=dict,
        description="Additional structured diagnostic details.",
    )


class ErrorEnvelope(BaseModel):
    """Standard error wrapper across web and engine APIs."""

    error: ErrorDetail


class HealthResponse(BaseModel):
    """Liveness and solver configuration payload returned by GET /healthz."""

    status: Literal["ok"] = "ok"
    service: Literal["ordiq-engine"] = "ordiq-engine"
    version: str = Field(..., description="Engine semantic version.")
    solver_time_limit_seconds: int = Field(
        ...,
        description="Configured CP-SAT time limit per candidate solve.",
    )
    solver_workers: int = Field(
        ...,
        description="Configured parallel worker count for CP-SAT.",
    )
    supported_hard_constraints: list[HardConstraintCode] = Field(
        default_factory=lambda: list(HardConstraintCode),
    )
    supported_soft_constraints: list[SoftConstraintCode] = Field(
        default_factory=lambda: list(SoftConstraintCode),
    )
    supported_directives: list[DirectiveType] = Field(
        default_factory=lambda: list(DirectiveType),
    )


# --- Problem Snapshot Models (Phase 2A) ---


class TermConfig(BaseModel):
    """Term slot grid and operating window configuration."""

    code: str
    slot_step_minutes: int = 30
    day_start_min: int = 450  # 07:30
    day_end_min: int = 1230  # 20:30
    allowed_weekdays: list[Weekday] = Field(default_factory=lambda: list(WEEKDAY_ORDER))
    official_breaks: list[tuple[int, int]] = Field(default_factory=list)


class FacultyModel(BaseModel):
    """Faculty member in problem snapshot."""

    code: str
    name: str = ""
    program_code: str | None = None
    employment_type: EmploymentType = EmploymentType.FULL_TIME_PERMANENT
    specialization: str = ""
    # A generic label such as TBA or PE FACULTY stands for whoever the other
    # department sends, not one person: no overlap or load limits apply.
    generic: bool = False
    max_load_units: float = 21.0
    max_load_hours: float = 24.0
    status: str = "ACTIVE"


class SubjectModel(BaseModel):
    """Course subject in problem snapshot."""

    code: str
    name: str = ""
    program_code: str | None = None
    year_level: int = 1
    category: str = "MAJOR"
    units: float = 3.0
    contact_hours: float = 3.0
    lecture_hours: float = 3.0
    lab_hours: float = 0.0


class SectionModel(BaseModel):
    """Student section in problem snapshot (section-level counts only, D-21)."""

    code: str
    program_code: str
    year_level: int = 1
    student_count: int


class RoomModel(BaseModel):
    """Room or laboratory in problem snapshot."""

    code: str
    name: str = ""
    type: RoomType = RoomType.LECTURE
    # One of the college's facility types (e.g. PHYSICS_LAB); None when not set.
    facility_type: str | None = None
    capacity: int
    status: str = "ACTIVE"


class OfferingModel(BaseModel):
    """Course offering requiring meetings in the term."""

    code: str
    section_code: str
    subject_code: str
    component: ComponentType = ComponentType.LECTURE
    meetings_per_week: int = 2
    minutes_per_meeting: int = 90
    meeting_pattern: str = "ANY"  # "MWF", "TTH", "SINGLE", "ANY"
    required_room_type: RoomType = RoomType.LECTURE
    # A laboratory that needs one facility type (e.g. PHYSICS_LAB); None = any.
    required_facility_type: str | None = None
    preassigned_faculty_code: str | None = None
    combined_class_group: str | None = None
    units_override: float | None = None


class AvailabilityWindow(BaseModel):
    """Faculty or room availability window."""

    entity_code: str
    weekday: Weekday
    start_min: int
    end_min: int
    status: Literal["AVAILABLE", "UNAVAILABLE", "PREFERRED"] = "AVAILABLE"


class QualificationModel(BaseModel):
    """Faculty qualification for a subject."""

    faculty_code: str
    subject_code: str


class FixedBlockModel(BaseModel):
    """Locked section block outside college control (PATHFIT, GenEd, D-23)."""

    section_code: str
    weekday: Weekday
    start_min: int
    end_min: int
    label: str = "Fixed Block"


class CalendarRestrictionModel(BaseModel):
    """Calendar or room maintenance restriction (HC-14)."""

    room_code: str | None = None
    weekday: Weekday
    start_min: int
    end_min: int
    reason: str = "Maintenance"


class DirectiveModel(BaseModel):
    """Dean directive or constraint record (HC-12 / D-16)."""

    id: str = "DIR-1"
    type: DirectiveType
    hardness: ConstraintHardness = ConstraintHardness.HARD
    approved: bool = True
    faculty_code: str | None = None
    section_code: str | None = None
    room_code: str | None = None
    offering_code: str | None = None
    year_level: int | None = None
    weekday: Weekday | None = None
    start_min: int | None = None
    end_min: int | None = None
    weight: float = 10.0


class FacultyPreferenceModel(BaseModel):
    """Faculty preference record (SC-01, SC-04)."""

    faculty_code: str
    type: str  # "PREFERRED_DAY", "PREFERRED_TIME", "PREFERRED_ROOM", "AVOID_DAY"
    value: str
    weight: float = 5.0
    approved: bool = True


class SoftWeightsConfig(BaseModel):
    """Configured weights for soft constraints SC-01 to SC-16."""

    weights: dict[SoftConstraintCode, float] = Field(
        default_factory=lambda: {
            SoftConstraintCode.SC_01: 10.0,
            SoftConstraintCode.SC_02: 8.0,
            SoftConstraintCode.SC_03: 8.0,
            SoftConstraintCode.SC_04: 5.0,
            SoftConstraintCode.SC_05: 6.0,
            SoftConstraintCode.SC_06: 12.0,
            SoftConstraintCode.SC_07: 8.0,
            SoftConstraintCode.SC_08: 6.0,
            SoftConstraintCode.SC_09: 10.0,
            SoftConstraintCode.SC_10: 7.0,
            SoftConstraintCode.SC_11: 8.0,
            SoftConstraintCode.SC_12: 6.0,
            SoftConstraintCode.SC_13: 5.0,
            SoftConstraintCode.SC_14: 6.0,
            SoftConstraintCode.SC_15: 4.0,
            SoftConstraintCode.SC_16: 7.0,
        }
    )


class ScheduledMeetingEntry(BaseModel):
    """A single scheduled class meeting in a candidate or existing schedule."""

    id: str = ""
    offering_code: str
    meeting_index: int = 0
    faculty_code: str
    room_code: str
    weekday: Weekday
    start_min: int
    end_min: int
    pinned: bool = False


class ExceptionWaiverModel(BaseModel):
    """Documented waiver for a waivable constraint (D-18)."""

    code: HardConstraintCode
    offering_code: str | None = None
    faculty_code: str | None = None
    room_code: str | None = None
    section_code: str | None = None
    reason: str
    approved_by: str = "dean"


class Problem(BaseModel):
    """Complete stateless problem snapshot sent to the engine."""

    term: TermConfig
    faculty: list[FacultyModel] = Field(default_factory=list)
    subjects: list[SubjectModel] = Field(default_factory=list)
    sections: list[SectionModel] = Field(default_factory=list)
    rooms: list[RoomModel] = Field(default_factory=list)
    offerings: list[OfferingModel] = Field(default_factory=list)
    faculty_availability: list[AvailabilityWindow] = Field(default_factory=list)
    room_availability: list[AvailabilityWindow] = Field(default_factory=list)
    qualifications: list[QualificationModel] = Field(default_factory=list)
    fixed_blocks: list[FixedBlockModel] = Field(default_factory=list)
    calendar_restrictions: list[CalendarRestrictionModel] = Field(default_factory=list)
    directives: list[DirectiveModel] = Field(default_factory=list)
    faculty_preferences: list[FacultyPreferenceModel] = Field(default_factory=list)
    soft_weights: SoftWeightsConfig = Field(default_factory=SoftWeightsConfig)
    ml_fit_scores: dict[str, float] = Field(
        default_factory=dict,
        description="Optional key 'facultyCode:subjectCode' -> [0, 1] fit score (SC-07).",
    )
    prior_entries: list[ScheduledMeetingEntry] = Field(
        default_factory=list,
        description="Optional baseline entries for regeneration (SC-06) or pinned entries.",
    )
    waivers: list[ExceptionWaiverModel] = Field(
        default_factory=list,
        description="Documented exceptions for waivable rules (D-18).",
    )


class Violation(BaseModel):
    """A single hard constraint violation detected by the independent validator."""

    code: HardConstraintCode
    message: str
    waivable: bool
    waived: bool = False
    waiver_reason: str | None = None
    entry_ids: list[str] = Field(default_factory=list)
    offering_codes: list[str] = Field(default_factory=list)
    faculty_codes: list[str] = Field(default_factory=list)
    room_codes: list[str] = Field(default_factory=list)
    section_codes: list[str] = Field(default_factory=list)
    weekday: Weekday | None = None
    start_min: int | None = None
    end_min: int | None = None


class UnmetPreference(BaseModel):
    """A soft preference or goal that incurred a penalty."""

    code: SoftConstraintCode
    description: str
    penalty: float
    faculty_code: str | None = None
    section_code: str | None = None
    offering_code: str | None = None


class QualityReport(BaseModel):
    """Detailed soft-constraint quality report for a schedule."""

    total_penalty: float
    quality_score: float = Field(
        ...,
        description="Normalized 0..100 quality score (higher is better).",
    )
    penalties_by_code: dict[SoftConstraintCode, float] = Field(default_factory=dict)
    unmet_preferences: list[UnmetPreference] = Field(default_factory=list)


class ValidationRequest(BaseModel):
    """Payload for POST /v1/validate."""

    problem: Problem
    entries: list[ScheduledMeetingEntry]


class ValidationResponse(BaseModel):
    """Response from POST /v1/validate."""

    valid: bool
    hard_violation_count: int
    waived_violation_count: int = 0
    violations: list[Violation]
    quality: QualityReport
    # Meetings that name no faculty or no room (blank in an imported schedule). Faculty and room
    # checks cannot apply to them; a generated schedule must always report zero.
    unassigned_faculty_count: int = 0
    unassigned_room_count: int = 0


class UnscheduledMeetingResult(BaseModel):
    """Diagnostic record for a meeting the solver left unscheduled (D-07, 2C)."""

    offering_code: str
    meeting_index: int
    reason_code: UnscheduledReasonCode
    reason_detail: str


class Solution(BaseModel):
    """Solver output containing scheduled entries, unscheduled diagnostics, and solver telemetry."""

    status: Literal["PROVEN_OPTIMAL", "BEST_FOUND", "INFEASIBLE", "CANCELLED"]
    profile_name: str = "BALANCED"
    entries: list[ScheduledMeetingEntry] = Field(default_factory=list)
    unscheduled: list[UnscheduledMeetingResult] = Field(default_factory=list)
    objective_value: float = 0.0
    best_bound: float = 0.0
    optimality_gap_pct: float = 0.0
    solve_time_ms: int = 0
    validation: ValidationResponse | None = None


class SolveRequest(BaseModel):
    """Payload for POST /v1/solve."""

    problem: Problem
    profile_name: str = "BALANCED"
    time_limit_seconds: int | None = None


class SolveJobResponse(BaseModel):
    """Response from POST /v1/solve and GET /v1/solve/{jobId}."""

    job_id: str
    status: Literal["QUEUED", "RUNNING", "DONE", "CANCELLED", "FAILED"]
    progress_pct: int = 0
    solution: Solution | None = None
    error: str | None = None


class AlternativeSlot(BaseModel):
    """A single feasible alternative slot and room ranked by quality impact."""

    weekday: Weekday
    start_min: int
    end_min: int
    room_code: str
    faculty_code: str
    quality_delta: float
    resulting_quality_score: float


class AlternativesRequest(BaseModel):
    """Payload for POST /v1/alternatives."""

    problem: Problem
    current_entries: list[ScheduledMeetingEntry]
    offering_code: str
    meeting_index: int = 0
    max_results: int = 5


class AlternativesResponse(BaseModel):
    """Response from POST /v1/alternatives."""

    offering_code: str
    meeting_index: int
    alternatives: list[AlternativeSlot]


# --- Machine Learning Models (Phase 5) ---


class HistoricalAssignmentSample(BaseModel):
    """Training sample linking a faculty member and subject with outcome weight."""

    faculty_code: str
    subject_code: str
    faculty_specialization: str = ""
    faculty_program_code: str = ""
    subject_name: str = ""
    subject_description: str = ""
    subject_program_code: str = ""
    subject_category: str = "MAJOR"
    qualified: bool = True
    preference_weight: float = 0.0
    historical_count: int = 1
    accepted_by_dean: bool = True


class MLTrainRequest(BaseModel):
    """Payload for POST /v1/ml/train."""

    samples: list[HistoricalAssignmentSample]


class MLModelMetrics(BaseModel):
    """Evaluation metrics for the trained faculty-subject fit model."""

    sample_count: int
    top1_accuracy: float
    top3_accuracy: float
    baseline_top1_accuracy: float
    feature_names: list[str]


class MLTrainResponse(BaseModel):
    """Response from POST /v1/ml/train storing parameters as JSON (D-11)."""

    model_kind: str = "logistic_regression_tfidf_v1"
    parameters: dict[str, Any]
    metrics: MLModelMetrics


class FacultySubjectPair(BaseModel):
    """Candidate pair to score in POST /v1/ml/recommend."""

    faculty_code: str
    subject_code: str
    faculty_specialization: str = ""
    faculty_program_code: str = ""
    subject_name: str = ""
    subject_description: str = ""
    subject_program_code: str = ""
    subject_category: str = "MAJOR"
    qualified: bool = True
    preference_weight: float = 0.0
    historical_count: int = 0


class FacultyRecommendationItem(BaseModel):
    """Ranked recommendation with score and top contributing factors."""

    faculty_code: str
    subject_code: str
    fit_score: float
    rank: int
    factors: list[str]


class MLRecommendRequest(BaseModel):
    """Payload for POST /v1/ml/recommend."""

    parameters: dict[str, Any] | None = None
    pairs: list[FacultySubjectPair]


class MLRecommendResponse(BaseModel):
    """Response from POST /v1/ml/recommend."""

    recommendations: list[FacultyRecommendationItem]


# --- Shared rule definitions --------------------------------------------------
# Read by both the solver and the validator, so neither imports the other.

# Penalty per meeting placed on an overflow day, per unit of directive weight.
# Weight 10 gives 1,000: far above any preference, far below an unscheduled
# meeting (100,000), so the day is used only when the week is otherwise full.
OVERFLOW_PENALTY_PER_WEIGHT = 100

# DAY_PAIRS: a class that meets twice a week does so Monday-Wednesday or
# Tuesday-Thursday.
DAY_PAIR_PARTNERS: dict[Weekday, Weekday] = {
    Weekday.MONDAY: Weekday.WEDNESDAY,
    Weekday.TUESDAY: Weekday.THURSDAY,
}


def room_fits_offering(room: RoomModel, off: OfferingModel) -> bool:
    """HC-05: lecture or laboratory as required, and the facility type when one is set."""
    if room.type != off.required_room_type:
        return False
    return off.required_facility_type is None or room.facility_type == off.required_facility_type


def _hard(d: DirectiveModel) -> bool:
    return d.approved and d.hardness == ConstraintHardness.HARD


def section_time_blocked(
    directives: list[DirectiveModel],
    year_level: int | None,
    day: Weekday,
    start_min: int,
    end_min: int,
) -> DirectiveModel | None:
    """The college-wide directive (no-class period or year-level hours) a meeting breaks."""
    for d in directives:
        if not _hard(d) or d.start_min is None or d.end_min is None:
            continue
        if d.weekday is not None and d.weekday != day:
            continue
        if d.type == DirectiveType.NO_CLASS_PERIOD:
            if start_min < d.end_min and d.start_min < end_min:
                return d
        elif (
            d.type == DirectiveType.YEAR_LEVEL_TIME_WINDOW
            and d.year_level is not None
            and year_level == d.year_level
            and (start_min < d.start_min or end_min > d.end_min)
        ):
            return d
    return None


def overflow_penalty(directives: list[DirectiveModel], day: Weekday) -> int:
    """Penalty for one meeting on `day` when an approved OVERFLOW_DAY names it."""
    return sum(
        round(max(d.weight, 1.0) * OVERFLOW_PENALTY_PER_WEIGHT)
        for d in directives
        if d.approved and d.type == DirectiveType.OVERFLOW_DAY and d.weekday == day
    )


def day_pairs_apply(directives: list[DirectiveModel], off: OfferingModel) -> bool:
    """Whether a twice-a-week offering must meet Monday-Wednesday or Tuesday-Thursday."""
    if off.meetings_per_week != 2 or off.meeting_pattern not in ("ANY", "TTH"):
        return False
    return any(
        _hard(d)
        and d.type == DirectiveType.DAY_PAIRS
        and (d.offering_code is None or d.offering_code == off.code)
        for d in directives
    )


# Preferred (SOFT, approved) Dean directives. A required directive removes
# choices; a preferred one only costs this much per meeting that breaks it, per
# unit of its weight, so the schedule follows it unless that would leave a
# class unscheduled (100,000) or break a required rule. Weight 10 gives 1,000,
# above any single faculty or spread preference.
PREFERRED_PENALTY_PER_WEIGHT = 100


def _preferred(d: DirectiveModel) -> bool:
    return d.approved and d.hardness == ConstraintHardness.SOFT


def preferred_cost(d: DirectiveModel) -> int:
    """Objective cost of breaking one preferred directive once."""
    return round(max(d.weight, 1.0) * PREFERRED_PENALTY_PER_WEIGHT)


def _outside(d: DirectiveModel, start_min: int, end_min: int) -> bool:
    return (
        d.start_min is not None
        and d.end_min is not None
        and (start_min < d.start_min or end_min > d.end_min)
    )


def preferred_time_breaches(
    directives: list[DirectiveModel],
    section_code: str,
    year_level: int | None,
    day: Weekday,
    start_min: int,
    end_min: int,
) -> list[DirectiveModel]:
    """Preferred no-class periods and section or year-level hours a meeting time breaks."""
    found: list[DirectiveModel] = []
    for d in directives:
        if not _preferred(d) or (d.weekday is not None and d.weekday != day):
            continue
        if d.type == DirectiveType.NO_CLASS_PERIOD:
            if (
                d.start_min is not None
                and d.end_min is not None
                and start_min < d.end_min
                and d.start_min < end_min
            ):
                found.append(d)
        elif d.type == DirectiveType.YEAR_LEVEL_TIME_WINDOW:
            if (
                d.year_level is not None
                and d.year_level == year_level
                and _outside(d, start_min, end_min)
            ):
                found.append(d)
        elif (
            d.type == DirectiveType.SECTION_TIME_WINDOW
            and d.section_code == section_code
            and _outside(d, start_min, end_min)
        ):
            found.append(d)
    return found


def preferred_room_breaches(
    directives: list[DirectiveModel], offering_code: str, room_code: str
) -> list[DirectiveModel]:
    """Preferred room directives (not tied to a faculty member) a room choice breaks."""
    return [
        d
        for d in directives
        if _preferred(d)
        and (
            (
                d.type == DirectiveType.AVOID_ROOM
                and d.faculty_code is None
                and d.room_code == room_code
                and (d.offering_code is None or d.offering_code == offering_code)
            )
            or (
                d.type == DirectiveType.REQUIRE_ROOM
                and d.offering_code == offering_code
                and d.room_code is not None
                and d.room_code != room_code
            )
        )
    ]


def preferred_faculty_breaches(
    directives: list[DirectiveModel], offering_code: str, faculty_code: str
) -> list[DirectiveModel]:
    """Preferred faculty assignments a faculty choice breaks."""
    return [
        d
        for d in directives
        if _preferred(d)
        and d.type == DirectiveType.ASSIGN_FACULTY
        and d.offering_code == offering_code
        and d.faculty_code is not None
        and d.faculty_code != faculty_code
    ]


def preferred_faculty_time_breaches(
    directives: list[DirectiveModel], faculty_code: str, day: Weekday, start_min: int, end_min: int
) -> list[DirectiveModel]:
    """Preferred faculty days off and teaching hours a (faculty, time) pair breaks."""
    found: list[DirectiveModel] = []
    for d in directives:
        if not _preferred(d) or d.faculty_code != faculty_code:
            continue
        if (d.type == DirectiveType.FACULTY_NOT_ON_DAY and d.weekday == day) or (
            d.type == DirectiveType.FACULTY_TIME_WINDOW
            and (d.weekday is None or d.weekday == day)
            and _outside(d, start_min, end_min)
        ):
            found.append(d)
    return found


def preferred_faculty_room_avoids(
    directives: list[DirectiveModel], offering_code: str
) -> list[DirectiveModel]:
    """Preferred AVOID_ROOM directives tied to a faculty member, for one offering."""
    return [
        d
        for d in directives
        if _preferred(d)
        and d.type == DirectiveType.AVOID_ROOM
        and d.faculty_code is not None
        and d.room_code is not None
        and (d.offering_code is None or d.offering_code == offering_code)
    ]


def preferred_day_pairs(
    directives: list[DirectiveModel], off: OfferingModel
) -> DirectiveModel | None:
    """The preferred DAY_PAIRS directive covering a twice-a-week offering, if any."""
    if off.meetings_per_week != 2 or off.meeting_pattern not in ("ANY", "TTH"):
        return None
    matches = [
        d
        for d in directives
        if _preferred(d)
        and d.type == DirectiveType.DAY_PAIRS
        and (d.offering_code is None or d.offering_code == off.code)
    ]
    return max(matches, key=lambda d: d.weight) if matches else None
