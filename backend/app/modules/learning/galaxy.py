"""Owner-scoped "knowledge galaxy" read model for the 3D galaxy scene.

One read-only aggregate: visible courses → chapters → knowledge points, each
with the student's own reading and trusted quiz facts. It never writes, never
projects, and deliberately carries **no mastery percentage**: a knowledge point
only gets one of the qualitative levels already used by the recommendation
rules (``INSUFFICIENT_EVIDENCE`` / ``EMERGING`` / ``CONSISTENT``) plus raw
counts. Quiz facts come straight from trusted scoring rows, so a fresh answer is
visible without waiting for the evidence projection.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal

from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.assessment.models import QuizAttempt, QuizHintEvent, QuizQuestion, QuizSession
from app.modules.content.models import KnowledgePoint, ReadingEvent, RevisionKnowledgePoint
from app.modules.content.schemas import ViewerScope
from app.modules.content.service import visible_courses
from app.modules.learning.models import CORRECT_OUTCOMES
from app.modules.memory.automatic import state_for, terms, utcnow
from app.modules.memory.automatic_models import PersonalMemoryItem
from app.modules.memory.layers import credibility_for
from app.modules.recommendation.interests import GENERIC_TERMS

GALAXY_RULE_VERSION = "k12.galaxy.v1"
GALAXY_NOTICE = "星星亮度表示你的学习记录，不是掌握度评分。"
LEVEL_RULE = (
    "作答 ≥2 次、答对 ≥2 次且没有未纠正的错题记为「较一致」；有作答但未达到记为「形成中」。"
)
MAX_ATTEMPTS = 5000
MAX_INTERESTS = 6

GalaxyLevel = Literal["INSUFFICIENT_EVIDENCE", "EMERGING", "CONSISTENT"]
LEVEL_NONE: GalaxyLevel = "INSUFFICIENT_EVIDENCE"
LEVEL_EMERGING: GalaxyLevel = "EMERGING"
LEVEL_CONSISTENT: GalaxyLevel = "CONSISTENT"


class GalaxyReadStateDTO(BaseModel):
    events: int
    first_at: str | None
    last_at: str | None


class GalaxyKnowledgePointDTO(BaseModel):
    slug: str
    name: str
    topic: str
    level: GalaxyLevel
    answered: int
    correct: int
    hints: int
    open_mistakes: int
    first_at: str | None
    last_at: str | None
    latest_mistake_quiz_id: str | None = None
    latest_mistake_position: int | None = None


class GalaxyChapterDTO(BaseModel):
    chapter_id: str
    slug: str
    title: str
    order_index: int
    revision: int
    is_test_fixture: bool
    read: GalaxyReadStateDTO
    level: GalaxyLevel
    answered: int
    correct: int
    hints: int
    open_mistakes: int
    first_at: str | None
    last_at: str | None
    latest_mistake_quiz_id: str | None = None
    latest_mistake_position: int | None = None
    knowledge_points: list[GalaxyKnowledgePointDTO]


class GalaxyCourseDTO(BaseModel):
    course_id: str
    slug: str
    title: str
    topic: str
    textbook: bool
    chapters: list[GalaxyChapterDTO]


class GalaxyInterestDTO(BaseModel):
    id: str
    label: str
    credibility: str
    related_chapter_ids: list[str]


class GalaxyMemoryDTO(BaseModel):
    use_enabled: bool
    categories: dict[str, int]
    interests: list[GalaxyInterestDTO]


class GalaxyTotalsDTO(BaseModel):
    courses: int
    chapters: int
    chapters_read: int
    knowledge_points: int
    points_consistent: int
    points_emerging: int
    answers: int
    open_mistakes: int
    unplaced_answers: int


class GalaxyDTO(BaseModel):
    owner_scoped: bool
    stage: str | None
    grade: int | None
    generated_at: str
    courses: list[GalaxyCourseDTO]
    memory: GalaxyMemoryDTO
    totals: GalaxyTotalsDTO
    rule_version: str
    level_rule: str
    notice: str


@dataclass
class _Facts:
    """Counts for one bucket (a knowledge point or a whole chapter)."""

    answered: int = 0
    correct: int = 0
    hints: int = 0
    first_at: datetime | None = None
    last_at: datetime | None = None
    # (quiz source, question_key) -> (created_at, attempt id, correct?, quiz_id, position)
    latest: dict[tuple[str, str], tuple[datetime, str, bool, str, int]] = field(
        default_factory=dict
    )

    def add_attempt(
        self,
        *,
        key: tuple[str, str],
        at: datetime,
        attempt_id: str,
        ok: bool,
        quiz_id: str,
        position: int,
    ) -> None:
        self.answered += 1
        self.correct += int(ok)
        self.first_at = at if self.first_at is None or at < self.first_at else self.first_at
        self.last_at = at if self.last_at is None or at > self.last_at else self.last_at
        current = self.latest.get(key)
        if current is None or (at, attempt_id) > (current[0], current[1]):
            self.latest[key] = (at, attempt_id, ok, quiz_id, position)

    @property
    def open_mistakes(self) -> int:
        # Same rule as the recommendation engine: a question is an open mistake
        # while its most recent real attempt is still wrong.
        return sum(1 for entry in self.latest.values() if not entry[2])

    @property
    def latest_mistake(self) -> tuple[str, int] | None:
        wrong = [entry for entry in self.latest.values() if not entry[2]]
        if not wrong:
            return None
        newest = max(wrong, key=lambda entry: (entry[0], entry[1]))
        return newest[3], newest[4]

    @property
    def level(self) -> GalaxyLevel:
        if self.answered <= 0:
            return LEVEL_NONE
        if self.correct >= 2 and self.open_mistakes == 0:
            return LEVEL_CONSISTENT
        return LEVEL_EMERGING

    def public_fields(self) -> dict[str, object]:
        mistake = self.latest_mistake
        return {
            "level": self.level,
            "answered": self.answered,
            "correct": self.correct,
            "hints": self.hints,
            "open_mistakes": self.open_mistakes,
            "first_at": _iso(self.first_at),
            "last_at": _iso(self.last_at),
            "latest_mistake_quiz_id": mistake[0] if mistake else None,
            "latest_mistake_position": mistake[1] if mistake else None,
        }


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value is not None else None


def _quiz_source(quiz: QuizSession) -> str:
    # Repeating a snapshot changes ids but keeps its source and question key.
    return str(quiz.draft_id or quiz.source_message_id or quiz.revision_id or quiz.id)


async def _knowledge_points(
    db: AsyncSession, revision_ids: Iterable[uuid.UUID]
) -> dict[uuid.UUID, list[KnowledgePoint]]:
    ids = list(set(revision_ids))
    if not ids:
        return {}
    rows = (
        await db.execute(
            select(RevisionKnowledgePoint.revision_id, KnowledgePoint)
            .join(KnowledgePoint, KnowledgePoint.id == RevisionKnowledgePoint.knowledge_point_id)
            .where(RevisionKnowledgePoint.revision_id.in_(ids))
            .order_by(RevisionKnowledgePoint.revision_id, RevisionKnowledgePoint.position)
        )
    ).all()
    result: dict[uuid.UUID, list[KnowledgePoint]] = {}
    for revision_id, point in rows:
        result.setdefault(revision_id, []).append(point)
    return result


async def _reading(
    db: AsyncSession, *, owner_user_id: uuid.UUID, chapter_ids: Iterable[uuid.UUID]
) -> dict[uuid.UUID, tuple[int, datetime, datetime]]:
    ids = list(set(chapter_ids))
    if not ids:
        return {}
    rows = (
        await db.execute(
            select(
                ReadingEvent.chapter_id,
                func.count(),
                func.min(ReadingEvent.created_at),
                func.max(ReadingEvent.created_at),
            )
            .where(ReadingEvent.user_id == owner_user_id, ReadingEvent.chapter_id.in_(ids))
            .group_by(ReadingEvent.chapter_id)
        )
    ).all()
    return {chapter_id: (int(count), first, last) for chapter_id, count, first, last in rows}


async def _interests(
    db: AsyncSession, *, owner_user_id: uuid.UUID
) -> tuple[bool, list[PersonalMemoryItem], dict[str, int]]:
    """Active, unexpired memories; interests honour the "use for tutoring" switch."""

    state = await state_for(db, owner_user_id, create=False)
    use_enabled = state is None or bool(state.use_enabled)
    now = utcnow()
    rows = (
        await db.scalars(
            select(PersonalMemoryItem)
            .where(
                PersonalMemoryItem.owner_user_id == owner_user_id,
                PersonalMemoryItem.status == "ACTIVE",
                (PersonalMemoryItem.valid_until.is_(None)) | (PersonalMemoryItem.valid_until > now),
            )
            .order_by(PersonalMemoryItem.observed_at.desc(), PersonalMemoryItem.id.desc())
        )
    ).all()
    categories: dict[str, int] = {}
    for row in rows:
        categories[row.category] = categories.get(row.category, 0) + 1
    interests = [row for row in rows if row.category == "INTEREST"] if use_enabled else []
    return use_enabled, interests[:MAX_INTERESTS], categories


async def build_galaxy(
    db: AsyncSession, *, owner_user_id: uuid.UUID, viewer: ViewerScope
) -> GalaxyDTO:
    stage = viewer.stage.value if viewer.stage is not None else None
    courses = await visible_courses(db, viewer)
    chapters = [chapter for course in courses for chapter in course.chapters]
    points_by_revision = await _knowledge_points(db, (c.revision_id for c in chapters))
    reading = await _reading(
        db, owner_user_id=owner_user_id, chapter_ids=(c.chapter_id for c in chapters)
    )

    chapter_points: dict[uuid.UUID, list[KnowledgePoint]] = {
        chapter.chapter_id: points_by_revision.get(chapter.revision_id, []) for chapter in chapters
    }
    # A conversation quiz has no chapter: place it by knowledge point instead.
    chapter_by_slug: dict[str, uuid.UUID] = {}
    for chapter in chapters:
        for point in chapter_points[chapter.chapter_id]:
            chapter_by_slug.setdefault(point.stable_slug, chapter.chapter_id)

    chapter_facts = {chapter.chapter_id: _Facts() for chapter in chapters}
    point_facts: dict[tuple[uuid.UUID, str], _Facts] = {
        (chapter_id, point.stable_slug): _Facts()
        for chapter_id, points in chapter_points.items()
        for point in points
    }

    unplaced_answers = 0
    if stage is not None and chapters:
        rows = (
            await db.execute(
                select(QuizAttempt, QuizQuestion, QuizSession)
                .join(QuizQuestion, QuizQuestion.id == QuizAttempt.question_id)
                .join(QuizSession, QuizSession.id == QuizAttempt.session_id)
                .where(
                    QuizAttempt.owner_user_id == owner_user_id,
                    QuizSession.owner_user_id == owner_user_id,
                    QuizSession.stage == stage,
                    QuizAttempt.outcome.in_(("CORRECT", "INCORRECT")),
                )
                .order_by(QuizAttempt.created_at.desc(), QuizAttempt.id.desc())
                .limit(MAX_ATTEMPTS)
            )
        ).all()
        hint_rows = (
            await db.execute(
                select(QuizHintEvent.session_id, QuizHintEvent.question_id, func.count())
                .where(QuizHintEvent.owner_user_id == owner_user_id)
                .group_by(QuizHintEvent.session_id, QuizHintEvent.question_id)
            )
        ).all()
        hints = {(session_id, question_id): int(n) for session_id, question_id, n in hint_rows}
        hinted: set[tuple[uuid.UUID, uuid.UUID]] = set()

        for attempt, question, quiz in rows:
            slugs = [str(slug) for slug in (quiz.knowledge_point_slugs or [])]
            chapter_id = quiz.chapter_id if quiz.chapter_id in chapter_facts else None
            if chapter_id is None:
                chapter_id = next((chapter_by_slug[s] for s in slugs if s in chapter_by_slug), None)
            if chapter_id is None:
                unplaced_answers += 1
                continue
            known = {point.stable_slug for point in chapter_points[chapter_id]}
            targets = [chapter_facts[chapter_id]] + [
                point_facts[(chapter_id, slug)] for slug in dict.fromkeys(slugs) if slug in known
            ]
            key = (_quiz_source(quiz), question.question_key)
            ok = attempt.outcome in CORRECT_OUTCOMES
            hint_key = (quiz.id, question.id)
            for facts in targets:
                facts.add_attempt(
                    key=key,
                    at=attempt.created_at,
                    attempt_id=str(attempt.id),
                    ok=ok,
                    quiz_id=str(quiz.id),
                    position=question.position,
                )
                if hint_key not in hinted:
                    facts.hints += hints.get(hint_key, 0)
            hinted.add(hint_key)

    use_enabled, interest_rows, memory_categories = await _interests(
        db, owner_user_id=owner_user_id
    )
    chapter_terms = {
        chapter.chapter_id: terms(
            " ".join(
                (
                    chapter.title,
                    chapter.course_title,
                    *(point.name for point in chapter_points[chapter.chapter_id]),
                )
            )
        )
        - GENERIC_TERMS
        for chapter in chapters
    }
    interests = []
    for row in interest_rows:
        overlap_terms = terms(row.statement) - GENERIC_TERMS
        related = [
            str(chapter_id) for chapter_id, words in chapter_terms.items() if overlap_terms & words
        ][:6]
        interests.append(
            GalaxyInterestDTO(
                id=str(row.id),
                label=row.statement[:60],
                credibility=credibility_for(row),
                related_chapter_ids=related,
            )
        )

    course_items: list[GalaxyCourseDTO] = []
    for course in courses:
        chapter_items: list[GalaxyChapterDTO] = []
        for chapter in sorted(
            course.chapters, key=lambda item: (item.order_index, item.chapter_slug)
        ):
            read = reading.get(chapter.chapter_id)
            facts = chapter_facts[chapter.chapter_id]
            chapter_items.append(
                GalaxyChapterDTO(
                    chapter_id=str(chapter.chapter_id),
                    slug=chapter.chapter_slug,
                    title=chapter.title,
                    order_index=chapter.order_index,
                    revision=chapter.revision,
                    is_test_fixture=chapter.is_test_fixture,
                    read=GalaxyReadStateDTO(
                        events=read[0] if read else 0,
                        first_at=_iso(read[1]) if read else None,
                        last_at=_iso(read[2]) if read else None,
                    ),
                    **facts.public_fields(),
                    knowledge_points=[
                        GalaxyKnowledgePointDTO(
                            slug=point.stable_slug,
                            name=point.name,
                            topic=point.topic,
                            **point_facts[(chapter.chapter_id, point.stable_slug)].public_fields(),
                        )
                        for point in chapter_points[chapter.chapter_id]
                    ],
                )
            )
        course_items.append(
            GalaxyCourseDTO(
                course_id=str(course.course_id),
                slug=course.slug,
                title=course.title,
                topic=course.topic,
                textbook=bool(course.textbook),
                chapters=chapter_items,
            )
        )

    all_chapters = [chapter for course in course_items for chapter in course.chapters]
    all_points = [point for chapter in all_chapters for point in chapter.knowledge_points]
    return GalaxyDTO(
        owner_scoped=True,
        stage=stage,
        grade=viewer.grade,
        generated_at=utcnow().isoformat(),
        courses=course_items,
        memory=GalaxyMemoryDTO(
            use_enabled=use_enabled,
            categories=memory_categories,
            interests=interests,
        ),
        totals=GalaxyTotalsDTO(
            courses=len(course_items),
            chapters=len(all_chapters),
            chapters_read=sum(1 for chapter in all_chapters if chapter.read.events),
            knowledge_points=len(all_points),
            points_consistent=sum(1 for p in all_points if p.level == LEVEL_CONSISTENT),
            points_emerging=sum(1 for p in all_points if p.level == LEVEL_EMERGING),
            answers=sum(chapter.answered for chapter in all_chapters),
            open_mistakes=sum(chapter.open_mistakes for chapter in all_chapters),
            unplaced_answers=unplaced_answers,
        ),
        rule_version=GALAXY_RULE_VERSION,
        level_rule=LEVEL_RULE,
        notice=GALAXY_NOTICE,
    )
