import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Users,
  BookOpen,
  DoorOpen,
  Layers,
  CalendarClock,
  UserCheck,
  LogOut,
  Link2,
  Settings,
  Menu,
  X,
  RefreshCw,
  type LucideIcon,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import { errMsg } from "../lib/utils";
import type { NavTab } from "../lib/validate";
import OnboardingWizard from "../components/OnboardingWizard";
import type { Institution } from "../types/database";
import FacultyManager from "../components/managers/FacultyManager";
import RoomsManager from "../components/managers/RoomsManager";
import GroupsManager from "../components/managers/GroupsManager";
import SubjectsManager from "../components/managers/SubjectsManager";
import AllocationsManager from "../components/managers/AllocationsManager";
import TimetableStudio from "../components/TimetableStudio";
import ProxyManager from "../components/ProxyManager";
import OverviewDashboard from "../components/OverviewDashboard";
import SettingsManager from "../components/SettingsManager";
import ThemeToggle from "../components/ThemeToggle";
import {
  Alert,
  BrandLogo,
  BrandName,
  PageLoader,
  Toaster,
} from "../components/ui";

const TAB_KEYS: NavTab[] = [
  "overview",
  "faculty",
  "groups",
  "rooms",
  "subjects",
  "allocations",
  "timetable",
  "proxies",
  "settings",
];

const readHashTab = (): NavTab => {
  const h = window.location.hash.replace("#", "") as NavTab;
  return TAB_KEYS.includes(h) ? h : "overview";
};

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState("");
  const [institution, setInstitution] = useState<Institution | null>(null);
  const [activeTab, setActiveTabState] = useState<NavTab>(readHashTab);
  const [menuOpen, setMenuOpen] = useState(false);

  const setActiveTab = useCallback((tab: NavTab) => {
    setActiveTabState(tab);
    setMenuOpen(false);
    history.replaceState(null, "", `#${tab}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        navigate("/login", { replace: true });
        return;
      }
      setUserId(session.user.id);
      setUserEmail(session.user.email || "");

      const { data: profile, error: pErr } = await supabase
        .from("profiles")
        .select("institution_id, role")
        .eq("id", session.user.id)
        .maybeSingle();
      if (pErr) throw pErr;

      // Faculty must never land in the admin area (onboarding would promote them to admin).
      const isFaculty =
        profile?.role === "faculty" ||
        (!profile && session.user.user_metadata?.role === "faculty");
      if (isFaculty) {
        navigate("/faculty/dashboard", { replace: true });
        return;
      }

      if (profile?.institution_id) {
        const { data: inst, error: iErr } = await supabase
          .from("institutions")
          .select("*")
          .eq("id", profile.institution_id)
          .single();
        if (iErr) throw iErr;
        setInstitution(inst as Institution);
      }
    } catch (err) {
      setLoadError(errMsg(err, "Could not load your workspace."));
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    loadWorkspace();
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") navigate("/login", { replace: true });
    });
    return () => sub.subscription.unsubscribe();
  }, [loadWorkspace, navigate]);

  useEffect(() => {
    const onHash = () => setActiveTabState(readHashTab());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate("/login", { replace: true });
  };

  if (loading) return <PageLoader label="Loading workspace…" />;

  if (loadError) {
    return (
      <div className="min-h-screen grid place-items-center p-4">
        <div className="card max-w-md w-full p-6 space-y-4 text-center">
          <Alert kind="error">{loadError}</Alert>
          <div className="flex gap-2 justify-center">
            <button className="btn btn-primary" onClick={loadWorkspace}>
              <RefreshCw className="w-4 h-4" /> Retry
            </button>
            <button className="btn btn-soft" onClick={handleLogout}>
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!institution && userId) {
    return (
      <OnboardingWizard
        userId={userId}
        userEmail={userEmail}
        onComplete={(i) => setInstitution(i)}
      />
    );
  }
  if (!institution) return null;

  const isSchool = institution.mode === "school";

  const groups: {
    title: string;
    items: { key: NavTab; label: string; icon: LucideIcon; hint: string }[];
  }[] = [
    {
      title: "Workspace",
      items: [
        {
          key: "overview",
          label: "Overview",
          icon: LayoutDashboard,
          hint: "Setup progress, health checks and shareable links.",
        },
      ],
    },
    {
      title: "Setup data",
      items: [
        {
          key: "faculty",
          label: isSchool ? "Teachers" : "Faculty",
          icon: Users,
          hint: "Manage staff, daily limits and availability.",
        },
        {
          key: "groups",
          label: isSchool ? "Classes & Sections" : "Batches & Semesters",
          icon: Layers,
          hint: "Create the groups that get a timetable.",
        },
        {
          key: "rooms",
          label: "Rooms & Labs",
          icon: DoorOpen,
          hint: "Classrooms, labs and halls with capacity.",
        },
        {
          key: "subjects",
          label: isSchool ? "Subjects" : "Courses & Labs",
          icon: BookOpen,
          hint: "Weekly hours, block sizes and colours.",
        },
        {
          key: "allocations",
          label: "Course Allocations",
          icon: Link2,
          hint: "Who teaches what to which class.",
        },
      ],
    },
    {
      title: "Schedule",
      items: [
        {
          key: "timetable",
          label: "Timetable Studio",
          icon: CalendarClock,
          hint: "Auto-generate, drag & drop, and export.",
        },
        {
          key: "proxies",
          label: "Daily Proxies",
          icon: UserCheck,
          hint: "Cover absent staff with free colleagues.",
        },
      ],
    },
    {
      title: "Configure",
      items: [
        {
          key: "settings",
          label: "Settings & Timings",
          icon: Settings,
          hint: "Working days, bell timings and breaks.",
        },
      ],
    },
  ];
  const current = groups
    .flatMap((g) => g.items)
    .find((n) => n.key === activeTab)!;

  return (
    <div className="min-h-screen flex">
      {menuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden anim-fade"
          onClick={() => setMenuOpen(false)}
        />
      )}

      {/* ───── Sidebar ───── */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 flex flex-col border-r border-line bg-surface/90 backdrop-blur-xl transition-transform duration-300 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          menuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="p-5 border-b border-line">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3 min-w-0">
              <BrandLogo size={38} />
              <BrandName className="text-xl" />
            </div>
            <button
              className="icon-btn lg:hidden"
              onClick={() => setMenuOpen(false)}
              aria-label="Close menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="mt-4 p-3 rounded-xl bg-surface-2 border border-line">
            <div className="font-semibold text-fg text-sm truncate">
              {institution.name}
            </div>
            <div className="flex items-center gap-2 mt-1.5">
              <span className="chip !text-brand !border-brand/30 !bg-brand/10 uppercase tracking-wider">
                {institution.mode}
              </span>
              <span className="text-[11px] text-faint font-mono truncate">
                /{institution.code}
              </span>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 overflow-y-auto space-y-4">
          {groups.map((g) => (
            <div key={g.title}>
              <div className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[.12em] text-faint">
                {g.title}
              </div>
              <div className="space-y-0.5">
                {g.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.key}
                      onClick={() => setActiveTab(item.key)}
                      className={`nav-link ${activeTab === item.key ? "active" : ""}`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-line space-y-1">
          <div className="flex items-center gap-2.5 px-3 py-2">
            <div
              className="w-7 h-7 rounded-full grid place-items-center text-xs font-bold text-white shrink-0"
              style={{ background: "var(--brand-grad)" }}
            >
              {(userEmail[0] || "A").toUpperCase()}
            </div>
            <div className="text-xs text-muted truncate">{userEmail}</div>
          </div>
          <ThemeToggle />
          <button
            onClick={handleLogout}
            className="nav-link !py-2 hover:!text-bad hover:!bg-bad/10"
          >
            <LogOut className="w-4 h-4" /> Sign Out
          </button>
        </div>
      </aside>

      {/* ───── Main ───── */}
      <main className="flex-1 min-w-0">
        <header className="lg:hidden sticky top-0 z-30 glass flex items-center justify-between px-4 py-3">
          <button
            className="icon-btn !w-9 !h-9"
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2">
            <BrandLogo size={28} />
            <BrandName className="text-base" />
          </div>
          <ThemeToggle variant="icon" />
        </header>

        <div className="max-w-6xl mx-auto p-4 sm:p-6 lg:p-8">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3 anim-fade-up">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-fg">
                {current.label}
              </h1>
              <p className="text-sm text-muted mt-1">{current.hint}</p>
            </div>
            <div className="hidden sm:flex items-center gap-1.5 flex-wrap">
              {institution.working_days.map((d) => (
                <span key={d} className="chip">
                  {d}
                </span>
              ))}
              <span className="chip !text-brand !border-brand/30 !bg-brand/10">
                {institution.periods_per_day} {isSchool ? "periods" : "slots"}
                /day
              </span>
            </div>
          </div>

          <div key={activeTab} className="anim-fade-up">
            {activeTab === "overview" && (
              <OverviewDashboard
                institution={institution}
                onNavigate={setActiveTab}
              />
            )}
            {activeTab === "faculty" && (
              <FacultyManager institution={institution} />
            )}
            {activeTab === "rooms" && (
              <RoomsManager institution={institution} />
            )}
            {activeTab === "groups" && (
              <GroupsManager institution={institution} />
            )}
            {activeTab === "subjects" && (
              <SubjectsManager institution={institution} />
            )}
            {activeTab === "allocations" && (
              <AllocationsManager institution={institution} />
            )}
            {activeTab === "timetable" && (
              <TimetableStudio
                institution={institution}
                onNavigate={setActiveTab}
              />
            )}
            {activeTab === "proxies" && (
              <ProxyManager institution={institution} />
            )}
            {activeTab === "settings" && (
              <SettingsManager
                institution={institution}
                onUpdate={setInstitution}
              />
            )}
          </div>
        </div>
      </main>
      <Toaster />
    </div>
  );
}
