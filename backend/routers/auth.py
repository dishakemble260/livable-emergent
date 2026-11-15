"""The signed-in member and the owner's Team page (approve staff, change roles)."""

from fastapi import APIRouter, Depends, HTTPException

from lib.auth import IN_ENV, RANK, ROLES, current_member, effective_role, require_owner
from lib.db import db
from models.auth import Member, RoleIn, UsersList

router = APIRouter(tags=["team"])


def _member(doc: dict) -> Member:
    return Member(user_id=doc["user_id"], email=doc.get("email", ""), name=doc.get("name", ""), role=effective_role(doc.get("role")))


@router.get("/me", response_model=Member)
async def me(member: dict = Depends(current_member)):
    """Any signed-in person (even pending) may ask who they are."""
    return _member(member)


@router.get("/users", response_model=UsersList)
async def list_users(owner: dict = Depends(require_owner)):
    people = await db.users.find(IN_ENV, {"_id": 0}).sort("created_at", 1).to_list(1000)
    return UsersList(roles=[r for r in ROLES if RANK[r] <= RANK[owner["role"]]], users=[_member(p) for p in people])


@router.patch("/users/{user_id}/role", response_model=Member)
async def set_role(user_id: str, body: RoleIn, owner: dict = Depends(require_owner)):
    if body.role not in ROLES or RANK[body.role] > RANK[owner["role"]]:
        raise HTTPException(status_code=403, detail="Not allowed")
    target = await db.users.find_one({"user_id": user_id, **IN_ENV}, {"_id": 0})
    if target is None:
        raise HTTPException(status_code=404, detail="Not found")
    if (effective_role(target.get("role")) == "owner" and body.role != "owner"
            and await db.users.count_documents({"role": "owner", **IN_ENV}) <= 1):
        raise HTTPException(status_code=409, detail="Keep at least one owner")
    await db.users.update_one({"user_id": user_id}, {"$set": {"role": body.role}})
    return _member({**target, "role": body.role})
