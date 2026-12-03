#!/usr/bin/env python3
"""Idempotently provision synthetic accounts. Never resets existing accounts."""

from __future__ import annotations

import argparse
import asyncio
import os

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import Settings
from app.core.database import get_engine
from app.modules.identity.models import LearnerProfile, PreferredStyle, Stage, User, UserRole
from app.modules.identity.schemas import DemoLoginAccount
from app.modules.identity.security import PasswordManager
from app.modules.identity.service import create_user, ensure_demo_user

QUICK_LOGIN_STUDENTS = (
    ("demo1", Stage.PRIMARY_LOWER, 2),
    ("demo2", Stage.PRIMARY_UPPER, 5),
    ("demo3", Stage.JUNIOR, 8),
    ("demo4", Stage.SENIOR, 11),
)


def quick_login_password(settings: Settings) -> str | None:
    secret = settings.demo_quick_login_password
    if settings.app_env == "development" and secret is not None:
        return secret.get_secret_value() or None
    return None


async def seed_quick_login_students(db: AsyncSession, settings: Settings) -> None:
    password = quick_login_password(settings)
    if not password:
        raise SystemExit("DEMO_QUICK_LOGIN_PASSWORD requires development mode and a value")
    manager = PasswordManager(settings)
    for username, stage, grade in QUICK_LOGIN_STUDENTS:
        user = await create_user(
            db,
            username=username,
            password=password,
            role=UserRole.STUDENT,
            stage=stage,
            grade=grade,
            settings=settings,
        )
        if (
            user.role != UserRole.STUDENT
            or not user.is_active
            or not manager.verify(user.password_hash, password)
        ):
            raise SystemExit(f"{username}: existing account does not match quick-login settings")


async def list_quick_login_students(db: AsyncSession, settings: Settings) -> list[DemoLoginAccount]:
    password = quick_login_password(settings)
    if not password:
        return []
    rows = await db.execute(
        select(User.username, LearnerProfile.stage, LearnerProfile.grade)
        .join(LearnerProfile)
        .where(
            User.username.in_([username for username, _, _ in QUICK_LOGIN_STUDENTS]),
            User.role == UserRole.STUDENT,
            User.is_active.is_(True),
            LearnerProfile.stage.is_not(None),
            LearnerProfile.grade.is_not(None),
        )
        .order_by(User.username)
    )
    return [
        DemoLoginAccount(username=username, password=password, stage=stage, grade=grade)
        for username, stage, grade in rows
    ]


def _required(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        raise SystemExit(f"{name} is required")
    return value


async def _run(quick_login: bool) -> int:
    settings = Settings()
    if settings.app_env == "production":
        raise SystemExit("demo accounts are disabled in production")
    engine = get_engine(settings.active_database_url, settings.app_env)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    if quick_login:
        try:
            async with factory.begin() as db:
                await seed_quick_login_students(db, settings)
        finally:
            await engine.dispose()
        print("Four student demo accounts are ready.")
        return 0
    accounts = [
        {
            "prefix": "T05_DEMO_STUDENT_A",
            "role": UserRole.STUDENT,
            "stage": "PRIMARY_LOWER",
            "grade": 2,
            "preferred_style": PreferredStyle.STORY,
            "interests": ["机器人", "绘画"],
        },
        {
            "prefix": "T05_DEMO_STUDENT_B",
            "role": UserRole.STUDENT,
            "stage": "JUNIOR",
            "grade": 8,
            "preferred_style": PreferredStyle.CODE,
            "interests": ["编程", "算法"],
        },
        {
            "prefix": "T05_DEMO_ADMIN",
            "role": UserRole.ADMIN,
            "stage": None,
            "grade": None,
            "preferred_style": PreferredStyle.AUTO,
            "interests": [],
        },
    ]
    async with factory() as db:
        for account in accounts:
            prefix = account.pop("prefix")
            username = _required(f"{prefix}_USERNAME")
            password = _required(f"{prefix}_PASSWORD")
            _, created = await ensure_demo_user(
                db,
                username=username,
                password=password,
                settings=settings,
                **account,
            )
            print(f"{username}: {'created' if created else 'preserved'}")
    await engine.dispose()
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="only validate environment")
    mode.add_argument("--quick-login", action="store_true", help="seed the quick-login students")
    args = parser.parse_args()
    if args.check:
        Settings()
        return 0
    return asyncio.run(_run(args.quick_login))


if __name__ == "__main__":
    raise SystemExit(main())
