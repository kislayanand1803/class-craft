import type {
  CourseAllocation,
  Faculty,
  Institution,
  Room,
  StudentGroup,
  Subject,
} from "../types/database";
import { teachingSlots } from "./utils";

export type NavTab =
  | "overview"
  | "faculty"
  | "groups"
  | "rooms"
  | "subjects"
  | "allocations"
  | "timetable"
  | "proxies"
  | "settings";

export interface Issue {
  level: "error" | "warn" | "info";
  message: string;
  tab?: NavTab;
}

interface Data {
  institution: Institution;
  faculty: Faculty[];
  groups: StudentGroup[];
  rooms: Room[];
  subjects: Subject[];
  allocations: CourseAllocation[];
}

/**
 * Pre-flight checks: catches impossible inputs BEFORE the solver runs,
 * so the user gets a clear fix instead of "no solution found".
 */
export function preflight(d: Data): Issue[] {
  const { institution, faculty, groups, rooms, subjects, allocations } = d;
  const issues: Issue[] = [];
  const days = institution.working_days.length;
  const slotsPerDay = teachingSlots(institution).length;
  const weekSlots = days * slotsPerDay;
  const subj = new Map(subjects.map((s) => [s.id, s]));
  const fac = new Map(faculty.map((f) => [f.id, f]));
  const grp = new Map(groups.map((g) => [g.id, g]));

  if (groups.length === 0)
    issues.push({
      level: "error",
      message: "No classes/batches added yet.",
      tab: "groups",
    });
  if (faculty.length === 0)
    issues.push({
      level: "error",
      message: "No faculty/teachers added yet.",
      tab: "faculty",
    });
  if (subjects.length === 0)
    issues.push({
      level: "error",
      message: "No subjects/courses added yet.",
      tab: "subjects",
    });
  if (allocations.length === 0)
    issues.push({
      level: "error",
      message:
        "No course allocations — the solver needs to know who teaches what to which class.",
      tab: "allocations",
    });
  if (slotsPerDay === 0)
    issues.push({
      level: "error",
      message:
        "Every period is marked as a break. Unmark at least one in Settings.",
      tab: "settings",
    });

  // Per-group load
  const groupLoad = new Map<string, number>();
  const facLoad = new Map<string, number>();
  for (const a of allocations) {
    const s = subj.get(a.subject_id);
    if (!s) continue;
    groupLoad.set(
      a.group_id,
      (groupLoad.get(a.group_id) || 0) + s.weekly_hours,
    );
    facLoad.set(
      a.faculty_id,
      (facLoad.get(a.faculty_id) || 0) + s.weekly_hours,
    );
    if (s.consecutive_slots > 1 && s.weekly_hours % s.consecutive_slots !== 0)
      issues.push({
        level: "error",
        message: `"${s.name}" needs ${s.weekly_hours} hrs/week but blocks are ${s.consecutive_slots} slots — hours must be a multiple of the block size.`,
        tab: "subjects",
      });
    if (s.consecutive_slots > slotsPerDay)
      issues.push({
        level: "error",
        message: `"${s.name}" needs ${s.consecutive_slots} consecutive slots but a day only has ${slotsPerDay} teaching slots.`,
        tab: "subjects",
      });
  }

  for (const [gid, load] of groupLoad) {
    if (load > weekSlots)
      issues.push({
        level: "error",
        message: `${grp.get(gid)?.name || "A class"} has ${load} hrs/week but only ${weekSlots} teaching slots exist per week.`,
        tab: "allocations",
      });
  }
  for (const g of groups) {
    if (!groupLoad.has(g.id))
      issues.push({
        level: "warn",
        message: `${g.name} has no subjects allocated — its timetable will be empty.`,
        tab: "allocations",
      });
  }
  for (const [fid, load] of facLoad) {
    const f = fac.get(fid);
    if (!f) continue;
    const cap = f.max_daily_periods * days;
    if (load > cap)
      issues.push({
        level: "error",
        message: `${f.name} is allocated ${load} hrs/week but max ${f.max_daily_periods}/day × ${days} days = ${cap}. Raise "Max/Day" or reassign.`,
        tab: "faculty",
      });
    else if (load > weekSlots)
      issues.push({
        level: "error",
        message: `${f.name} is allocated ${load} hrs/week but only ${weekSlots} slots exist.`,
        tab: "allocations",
      });
  }

  // Room availability by type
  const roomTypes = new Set(rooms.map((r) => r.room_type));
  const missing = new Set<string>();
  for (const a of allocations) {
    if (a.preferred_room_type && !roomTypes.has(a.preferred_room_type))
      missing.add(a.preferred_room_type);
  }
  missing.forEach((t) =>
    issues.push({
      level: "error",
      message: `Allocations need a "${t}" room but none exist.`,
      tab: "rooms",
    }),
  );

  // Room pressure per type
  const demand = new Map<string, number>();
  for (const a of allocations) {
    const s = subj.get(a.subject_id);
    if (!s) continue;
    const t = a.preferred_room_type || "classroom";
    demand.set(t, (demand.get(t) || 0) + s.weekly_hours);
  }
  for (const [t, hrs] of demand) {
    const count = rooms.filter((r) => r.room_type === t).length;
    if (count > 0 && hrs > count * weekSlots)
      issues.push({
        level: "error",
        message: `${hrs} weekly ${t} hours but ${count} ${t}(s) provide only ${count * weekSlots}. Add more rooms.`,
        tab: "rooms",
      });
  }

  const noEmail = faculty.filter((f) => !f.email).length;
  if (noEmail > 0)
    issues.push({
      level: "info",
      message: `${noEmail} faculty have no e-mail, so they can't log in to see their schedule.`,
      tab: "faculty",
    });

  return issues;
}
