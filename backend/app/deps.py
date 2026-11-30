"""Shared FastAPI dependencies for the demo identity model."""

from __future__ import annotations

from typing import Annotated

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .database import get_session
from .models import User


async def get_current_user(
    session: Annotated[AsyncSession, Depends(get_session)],
    x_user_id: Annotated[int | None, Header(alias="X-User-Id")] = None,
) -> User:
    """The simulation uses a lightweight demo user switch, not real auth.

    The frontend stores a seed user id locally and sends it as X-User-Id.
    """
    if x_user_id is None:
        user = (
            await session.execute(select(User).order_by(User.id))
        ).scalars().first()
    else:
        user = await session.get(User, x_user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="模拟用户不存在，请重新选择体验用户",
        )
    return user
