from collections import defaultdict
from typing import Dict, List, Optional, Set, Tuple

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from ortools.sat.python import cp_model
from pydantic import BaseModel

app = FastAPI(title="ClassCraft Solver")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ───────────────────────── Input models ─────────────────────────
class RoomInput(BaseModel):
    id: str
    name: str
    room_type: str
    capacity: int = 60


class UnavailableSlot(BaseModel):
    day: str
    period: int  # 1-based, same numbering as period_index


class FacultyInput(BaseModel):
    id: str
    name: str
    max_daily_periods: int = 5
    unavailable_slots: Optional[List[UnavailableSlot]] = None


class GroupInput(BaseModel):
    id: str
    name: str
    student_count: int = 50
    homeroom_id: Optional[str] = None
    parent_group_id: Optional[str] = None


class SubjectInput(BaseModel):
    id: str
    name: str
    weekly_hours: int
    consecutive_slots: int = 1


class AllocationInput(BaseModel):
    id: str
    group_id: str
    subject_id: str
    faculty_id: str
    preferred_room_type: Optional[str] = "classroom"


class FixedEntry(BaseModel):
    """A manually placed (locked) slot the solver must keep and schedule around."""
    group_id: str
    subject_id: str
    faculty_id: str
    room_id: Optional[str] = None
    day_of_week: str
    period_index: int  # 1-based


class SolveRequest(BaseModel):
    working_days: List[str]
    periods_per_day: int
    break_slots: List[int] = []
    rooms: List[RoomInput]
    faculty: List[FacultyInput]
    groups: List[GroupInput]
    subjects: List[SubjectInput]
    allocations: List[AllocationInput]
    fixed_entries: List[FixedEntry] = []
    time_limit: float = 20.0


@app.get("/health")
def health():
    return {"status": "ok", "engine": "OR-Tools CP-SAT", "features": ["availability", "fixed_entries", "parallel_batches"]}


# ───────────────────────── Solver ─────────────────────────
@app.post("/solve")
def solve_timetable(req: SolveRequest):
    if not req.allocations:
        raise HTTPException(status_code=400, detail="No course allocations provided.")
    if not req.rooms:
        raise HTTPException(status_code=400, detail="Add at least one room/lab before generating.")
    if not req.working_days or req.periods_per_day < 1:
        raise HTTPException(status_code=400, detail="Working days / periods per day are not configured.")

    model = cp_model.CpModel()
    days = req.working_days
    num_days = len(days)
    num_periods = req.periods_per_day
    break_set = set(req.break_slots)
    day_idx = {d: i for i, d in enumerate(days)}

    room_map = {r.id: r for r in req.rooms}
    group_map = {g.id: g for g in req.groups}
    subj_map = {s.id: s for s in req.subjects}
    fac_map = {f.id: f for f in req.faculty}
    children_of: Dict[str, List[str]] = defaultdict(list)
    for g in req.groups:
        if g.parent_group_id and g.parent_group_id in group_map:
            children_of[g.parent_group_id].append(g.id)

    # ── Faculty unavailability: faculty_id -> {(day_idx, period0)}
    unavailable: Dict[str, Set[Tuple[int, int]]] = defaultdict(set)
    for f in req.faculty:
        for u in f.unavailable_slots or []:
            if u.day in day_idx and 1 <= u.period <= num_periods:
                unavailable[f.id].add((day_idx[u.day], u.period - 1))

    # ── Fixed (locked) entries pre-occupy resources
    blocked_room: Set[Tuple[str, int, int]] = set()
    blocked_fac: Set[Tuple[str, int, int]] = set()
    blocked_grp: Set[Tuple[str, int, int]] = set()
    fixed_load: Dict[Tuple[str, int], int] = defaultdict(int)
    fixed_count: Dict[Tuple[str, str, str], int] = defaultdict(int)
    for fe in req.fixed_entries:
        d = day_idx.get(fe.day_of_week)
        if d is None or not (1 <= fe.period_index <= num_periods) or fe.group_id not in group_map:
            continue
        p = fe.period_index - 1
        blocked_fac.add((fe.faculty_id, d, p))
        fixed_load[(fe.faculty_id, d)] += 1
        fixed_count[(fe.group_id, fe.subject_id, fe.faculty_id)] += 1
        if fe.room_id:
            blocked_room.add((fe.room_id, d, p))
        # A group occupies itself and its parent; a parent occupies all its batches.
        blocked_grp.add((fe.group_id, d, p))
        parent = group_map[fe.group_id].parent_group_id
        if parent:
            blocked_grp.add((parent, d, p))
        for c in children_of.get(fe.group_id, []):
            blocked_grp.add((c, d, p))

    # ── 1. Break allocations into sessions
    sessions = []
    skipped = []
    for alloc in req.allocations:
        subj = subj_map.get(alloc.subject_id)
        group = group_map.get(alloc.group_id)
        fac = fac_map.get(alloc.faculty_id)
        if not subj or not group or not fac:
            skipped.append(alloc.id)
            continue

        block = max(1, subj.consecutive_slots)
        total_blocks = max(1, subj.weekly_hours // block)
        already = -(-fixed_count.get((group.id, subj.id, fac.id), 0) // block)  # ceil
        num_blocks = max(0, total_blocks - already)
        if num_blocks == 0:
            continue

        valid_starts = [
            p for p in range(num_periods - block + 1)
            if not any((p + o + 1) in break_set for o in range(block))
        ]
        if not valid_starts:
            raise HTTPException(
                status_code=422,
                detail=f"No valid slot for '{subj.name}' ({block}-slot block) around your break slots.",
            )

        rtype = alloc.preferred_room_type or "classroom"
        valid_rooms = [r.id for r in req.rooms if r.room_type == rtype and r.capacity >= group.student_count]
        if not valid_rooms:
            valid_rooms = [r.id for r in req.rooms if r.room_type == rtype]
        if not valid_rooms:
            valid_rooms = [r.id for r in req.rooms]
        if group.homeroom_id and rtype == "classroom" and group.homeroom_id in room_map:
            valid_rooms = [group.homeroom_id]

        for b in range(num_blocks):
            sessions.append({
                "sid": f"{alloc.id}_{b}", "alloc": alloc, "subj": subj, "group": group, "fac": fac,
                "block": block, "starts": valid_starts, "rooms": valid_rooms, "vars": [],
            })

    # ── 2. Variables (only where resources are actually free) + occupancy maps
    room_occ: Dict[Tuple[str, int, int], list] = defaultdict(list)
    fac_occ: Dict[Tuple[str, int, int], list] = defaultdict(list)
    grp_occ: Dict[Tuple[str, int, int], list] = defaultdict(list)
    fac_day_load: Dict[Tuple[str, int], list] = defaultdict(list)

    for s in sessions:
        gid, fid, block = s["group"].id, s["fac"].id, s["block"]
        for d in range(num_days):
            for p in s["starts"]:
                cover = range(p, p + block)
                if any((d, q) in unavailable[fid] or (fid, d, q) in blocked_fac or (gid, d, q) in blocked_grp for q in cover):
                    continue
                for r_id in s["rooms"]:
                    if any((r_id, d, q) in blocked_room for q in cover):
                        continue
                    v = model.NewBoolVar(f"x_{s['sid']}_{d}_{p}_{r_id}")
                    s["vars"].append((d, p, r_id, v))
                    for q in cover:
                        room_occ[(r_id, d, q)].append(v)
                        fac_occ[(fid, d, q)].append(v)
                        grp_occ[(gid, d, q)].append(v)
                    fac_day_load[(fid, d)].append((v, block))

        if not s["vars"]:
            raise HTTPException(
                status_code=422,
                detail=(
                    f"'{s['subj'].name}' for {s['group'].name} (taught by {s['fac'].name}) has nowhere to go — "
                    "the teacher's blocked slots, breaks, locked classes or room availability leave no free time."
                ),
            )
        model.AddExactlyOne([v for _, _, _, v in s["vars"]])

    # ── 3. No double-booking
    for occ in (room_occ, fac_occ, grp_occ):
        for lst in occ.values():
            if len(lst) > 1:
                model.AddAtMostOne(lst)

    # Parent section <-> each lab batch clash (batches themselves may run in parallel)
    for parent_id, kids in children_of.items():
        for kid in kids:
            for d in range(num_days):
                for p in range(num_periods):
                    combined = grp_occ.get((parent_id, d, p), []) + grp_occ.get((kid, d, p), [])
                    if len(combined) > 1:
                        model.AddAtMostOne(combined)

    # ── 4. Faculty max periods per day (minus locked load)
    for (fid, d), items in fac_day_load.items():
        cap = max(0, fac_map[fid].max_daily_periods - fixed_load.get((fid, d), 0))
        model.Add(sum(v * b for v, b in items) <= cap)

    # ── 5. Soft: spread repeat sessions of one allocation across different days
    penalties = []
    by_alloc: Dict[str, list] = defaultdict(list)
    for s in sessions:
        by_alloc[s["alloc"].id].append(s)
    for aid, group_sessions in by_alloc.items():
        if len(group_sessions) < 2:
            continue
        for d in range(num_days):
            same_day = [v for s in group_sessions for (dd, _, _, v) in s["vars"] if dd == d]
            if len(same_day) > 1:
                excess = model.NewIntVar(0, len(group_sessions), f"excess_{aid}_{d}")
                model.Add(sum(same_day) - 1 <= excess)
                penalties.append(excess)
    if penalties:
        model.Minimize(sum(penalties))

    # ── 6. Solve
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = max(5.0, min(req.time_limit, 120.0))
    solver.parameters.num_search_workers = 8
    status = solver.Solve(model)

    if status == cp_model.INFEASIBLE:
        raise HTTPException(
            status_code=422,
            detail="No clash-free timetable exists with these constraints. Try adding rooms, raising faculty Max/Day, freeing blocked slots, unlocking manual classes, or reducing weekly hours.",
        )
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        raise HTTPException(
            status_code=422,
            detail="The solver ran out of time before finding a timetable. Try again, or simplify the data (fewer locked classes, more rooms).",
        )

    # ── 7. Output (new slots only; locked ones already exist in the database)
    entries = []
    for s in sessions:
        for d, p, r_id, v in s["vars"]:
            if solver.Value(v) == 1:
                for o in range(s["block"]):
                    entries.append({
                        "group_id": s["group"].id,
                        "subject_id": s["subj"].id,
                        "faculty_id": s["fac"].id,
                        "room_id": r_id,
                        "day_of_week": days[d],
                        "period_index": p + o + 1,
                        "is_locked": False,
                    })

    return {
        "status": "OPTIMAL" if status == cp_model.OPTIMAL else "FEASIBLE",
        "total_entries": len(entries),
        "kept_locked": len(req.fixed_entries),
        "skipped_allocations": skipped,
        "entries": entries,
    }
