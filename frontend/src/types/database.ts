export type InstitutionMode = "school" | "college";

export interface PeriodTiming {
  slot: number;
  label: string;
  start: string;
  end: string;
  is_break: boolean;
}

export interface Institution {
  id: string;
  name: string;
  code: string;
  mode: InstitutionMode;
  working_days: string[];
  periods_per_day: number;
  period_timings: PeriodTiming[];
  created_by: string;
}

export interface Profile {
  id: string;
  institution_id: string | null;
  role: "admin" | "faculty";
  full_name: string | null;
  email: string;
}

export interface Faculty {
  id: string;
  institution_id: string;
  user_id?: string | null;
  name: string;
  short_code: string | null;
  email: string | null;
  department: string | null;
  max_daily_periods: number;
}

export type RoomType = "classroom" | "lab" | "hall" | "ground";

export interface Room {
  id: string;
  institution_id: string;
  name: string;
  room_type: RoomType;
  capacity: number;
}

export interface StudentGroup {
  id: string;
  institution_id: string;
  name: string;
  code: string;
  student_count: number;
  homeroom_id: string | null;
  parent_group_id: string | null;
}

export type SubjectType = "lecture" | "lab" | "tutorial" | "activity";

export interface Subject {
  id: string;
  institution_id: string;
  name: string;
  code: string | null;
  subject_type: SubjectType;
  weekly_hours: number;
  consecutive_slots: number;
  color_hex: string;
}

export interface CourseAllocation {
  id: string;
  institution_id: string;
  group_id: string;
  subject_id: string;
  faculty_id: string;
  preferred_room_type: RoomType;
}

export interface TimetableEntry {
  id: string;
  institution_id: string;
  group_id: string;
  subject_id: string;
  faculty_id: string;
  room_id: string | null;
  day_of_week: string;
  period_index: number;
  is_locked: boolean;
}
