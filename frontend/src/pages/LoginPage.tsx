import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ShieldCheck,
  GraduationCap,
  Users,
  Mail,
  Lock,
  ArrowRight,
  KeyRound,
  Eye,
  EyeOff,
  Sparkles,
  Zap,
  QrCode,
  UserCheck,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import { errMsg, escapeLike } from "../lib/utils";
import { Alert, BrandLogo, BrandName, Spinner } from "../components/ui";
import ThemeToggle from "../components/ThemeToggle";

type RoleTab = "admin" | "faculty" | "student";

const ROLES: { key: RoleTab; label: string; icon: typeof Users }[] = [
  { key: "admin", label: "Admin", icon: ShieldCheck },
  { key: "faculty", label: "Faculty", icon: Users },
  { key: "student", label: "Student", icon: GraduationCap },
];

const PREVIEW_COLORS = [
  "#6366f1",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#ec4899",
  "#8b5cf6",
];
// deterministic pseudo-random mini timetable for the hero art
const PREVIEW = Array.from({ length: 30 }, (_, i) => {
  const v = (i * 7 + (i % 4) * 3) % 11;
  return v < 2 ? null : PREVIEW_COLORS[v % PREVIEW_COLORS.length];
});

export default function LoginPage() {
  const navigate = useNavigate();
  const [role, setRole] = useState<RoleTab>("admin");

  const [isAdminSignup, setIsAdminSignup] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);

  const [facultyUsePassword, setFacultyUsePassword] = useState(false);
  const [facultyFirstTime, setFacultyFirstTime] = useState(false);

  const [institutionCode, setInstitutionCode] = useState(
    () => localStorage.getItem("classcraft_last_inst") || "",
  );
  const [classCode, setClassCode] = useState(
    () => localStorage.getItem("classcraft_last_class") || "",
  );

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Already signed in? Skip the form.
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) return;
      const r = session.user.user_metadata?.role;
      navigate(r === "faculty" ? "/faculty/dashboard" : "/admin/dashboard", {
        replace: true,
      });
    });
  }, [navigate]);

  const resetFeedback = () => {
    setError(null);
    setMessage(null);
  };

  const handleRoleSwitch = (next: RoleTab) => {
    setRole(next);
    resetFeedback();
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();
    setLoading(true);
    try {
      if (isAdminSignup) {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { role: "admin" } },
        });
        if (signUpError) throw signUpError;
        if (data.user && data.user.identities?.length === 0) {
          throw new Error(
            "An account with this email already exists. Please sign in.",
          );
        }
        if (data.session) {
          navigate("/admin/dashboard");
          return;
        }
        setMessage(
          "Account created! Check your email to verify, then sign in to set up your institution.",
        );
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) throw signInError;
        navigate("/admin/dashboard");
      }
    } catch (err) {
      setError(errMsg(err, "Authentication failed."));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    resetFeedback();
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/admin/dashboard` },
    });
    if (oauthError) setError(oauthError.message);
  };

  const handleFacultySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();
    setLoading(true);
    try {
      const cleanEmail = email.trim().toLowerCase();

      // `_` and `%` are LIKE wildcards — escape them so john_doe@x.com matches exactly.
      const { data: found, error: lookupErr } = await supabase
        .from("faculty")
        .select("id, institution_id")
        .ilike("email", escapeLike(cleanEmail))
        .limit(1);
      if (lookupErr) throw lookupErr;

      if (!found || found.length === 0) {
        throw new Error(
          "Email not registered. Ask your timetable coordinator to add your email under Faculty first.",
        );
      }

      if (facultyUsePassword) {
        if (facultyFirstTime) {
          const { data: signUpData, error: signUpError } =
            await supabase.auth.signUp({
              email: cleanEmail,
              password,
              options: { data: { role: "faculty" } },
            });
          if (signUpError) throw signUpError;

          if (signUpData.user && signUpData.user.identities?.length === 0) {
            setFacultyFirstTime(false);
            throw new Error(
              "This email is already activated — untick “First time” and sign in.",
            );
          }
          if (signUpData.session) {
            navigate("/faculty/dashboard");
            return;
          }
          setMessage(
            "Account activated! Check your email to confirm, then sign in with your password.",
          );
          setFacultyFirstTime(false);
        } else {
          const { error: signInError } = await supabase.auth.signInWithPassword(
            {
              email: cleanEmail,
              password,
            },
          );
          if (signInError) throw signInError;
          navigate("/faculty/dashboard");
        }
      } else {
        const { error: otpError } = await supabase.auth.signInWithOtp({
          email: cleanEmail,
          options: {
            shouldCreateUser: true,
            data: { role: "faculty" },
            emailRedirectTo: `${window.location.origin}/faculty/dashboard`,
          },
        });
        if (otpError) throw otpError;
        setMessage(
          "Login link sent! Open it from your inbox to see your schedule.",
        );
      }
    } catch (err) {
      setError(errMsg(err, "Unable to log in."));
    } finally {
      setLoading(false);
    }
  };

  const handleStudentView = (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();
    const inst = institutionCode.trim().toLowerCase();
    const cls = classCode.trim().toLowerCase();
    if (!inst || !cls) {
      setError("Enter both your Institution Code and Class/Section.");
      return;
    }
    localStorage.setItem("classcraft_last_inst", inst);
    localStorage.setItem("classcraft_last_class", cls);
    navigate(`/t/${encodeURIComponent(inst)}/${encodeURIComponent(cls)}`);
  };

  const roleIndex = ROLES.findIndex((r) => r.key === role);
  const accent = role === "student" ? "ok" : "brand";

  return (
    <div className="min-h-screen grid lg:grid-cols-[1.1fr_1fr]">
      {/* ── Hero panel ── */}
      <section
        className="hidden lg:flex relative overflow-hidden flex-col justify-between p-12 text-white"
        style={{ background: "var(--brand-grad)" }}
      >
        <div className="absolute -top-32 -left-24 w-[28rem] h-[28rem] rounded-full bg-white/10 blur-3xl" />
        <div className="absolute -bottom-40 right-0 w-[32rem] h-[32rem] rounded-full bg-cyan-300/20 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur grid place-items-center border border-white/30">
            <Sparkles className="w-5 h-5" />
          </div>
          <span className="font-display text-2xl font-extrabold tracking-tight">
            ClassCraft
          </span>
        </div>

        <div className="relative space-y-8 max-w-lg">
          <div>
            <h2 className="font-display text-4xl xl:text-5xl font-extrabold leading-[1.1]">
              Timetables that build themselves.
            </h2>
            <p className="mt-4 text-white/80 text-base leading-relaxed">
              Clash-free schedules for schools and colleges in minutes — with
              labs, rooms, faculty limits and daily proxies handled for you.
            </p>
          </div>

          {/* animated mini timetable */}
          <div className="anim-float rounded-2xl bg-white/12 backdrop-blur-md border border-white/25 p-4 shadow-2xl">
            <div className="grid grid-cols-6 gap-1.5">
              {PREVIEW.map((c, i) => (
                <div
                  key={i}
                  className="h-9 rounded-lg"
                  style={{
                    background: c ? `${c}` : "rgba(255,255,255,.14)",
                    opacity: c ? 0.92 : 1,
                    animation: `pop-in .5s ${0.05 * i}s both`,
                  }}
                />
              ))}
            </div>
          </div>

          <ul className="grid grid-cols-2 gap-3 text-sm">
            {[
              [Zap, "One-click auto scheduling"],
              [UserCheck, "Smart daily proxies"],
              [QrCode, "Shareable QR timetables"],
              [Users, "Faculty & student portals"],
            ].map(([Icon, text], i) => {
              const I = Icon as typeof Zap;
              return (
                <li
                  key={i}
                  className="flex items-center gap-2.5 bg-white/10 border border-white/20 rounded-xl px-3 py-2.5 backdrop-blur-sm"
                >
                  <I className="w-4 h-4 shrink-0" />
                  {text as string}
                </li>
              );
            })}
          </ul>
        </div>

        <p className="relative text-xs text-white/60">
          © {new Date().getFullYear()} ClassCraft — Smart scheduling for Schools
          & Colleges
        </p>
      </section>

      {/* ── Form panel ── */}
      <section className="relative flex items-center justify-center p-4 sm:p-8">
        <div className="absolute top-4 right-4">
          <ThemeToggle variant="icon" />
        </div>

        <div className="w-full max-w-md anim-fade-up">
          <div className="flex flex-col items-center text-center mb-6">
            <BrandLogo size={52} />
            <h1 className="mt-4 text-3xl">
              <BrandName />
            </h1>
            <p className="text-sm text-muted mt-1">
              Smart scheduling for Schools & Colleges
            </p>
          </div>

          <div className="card overflow-hidden shadow-[var(--shadow-lg)]">
            {/* role switcher with sliding pill */}
            <div className="p-4 pb-0">
              <div className="relative grid grid-cols-3 p-1 rounded-xl bg-surface-2 border border-line">
                <span
                  className="absolute top-1 bottom-1 rounded-lg shadow transition-all duration-300 ease-out"
                  style={{
                    width: "calc((100% - 0.5rem) / 3)",
                    left: `calc(0.25rem + ${roleIndex} * (100% - 0.5rem) / 3)`,
                    background:
                      role === "student"
                        ? "linear-gradient(135deg,#059669,#10b981)"
                        : "var(--brand-grad)",
                  }}
                />
                {ROLES.map(({ key, label, icon: Icon }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleRoleSwitch(key)}
                    className={`relative z-10 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      role === key ? "text-white" : "text-muted hover:text-fg"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-6 space-y-4" key={role}>
              {error && <Alert kind="error">{error}</Alert>}
              {message && <Alert kind="ok">{message}</Alert>}

              {/* ADMIN */}
              {role === "admin" && (
                <form
                  onSubmit={handleAdminSubmit}
                  className="space-y-4 anim-fade"
                >
                  <div>
                    <label className="label">
                      Coordinator / Principal Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-faint absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="admin@institution.edu"
                        className="input input-icon"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="label">Password</label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-faint absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPw ? "text" : "password"}
                        required
                        minLength={6}
                        autoComplete={
                          isAdminSignup ? "new-password" : "current-password"
                        }
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="input input-icon pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPw((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-faint hover:text-fg cursor-pointer"
                        aria-label="Toggle password visibility"
                      >
                        {showPw ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="btn btn-primary w-full !py-3"
                  >
                    {loading ? <Spinner /> : null}
                    {loading
                      ? "Please wait…"
                      : isAdminSignup
                        ? "Register Institution"
                        : "Sign In as Admin"}
                    {!loading && <ArrowRight className="w-4 h-4" />}
                  </button>

                  <div className="relative my-1">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-line" />
                    </div>
                    <div className="relative flex justify-center text-[11px]">
                      <span className="bg-surface px-3 text-faint uppercase tracking-wider">
                        or
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogleLogin}
                    className="btn btn-soft w-full"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 48 48">
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.2C12.4 13.6 17.7 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.5 28.6A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.1.8-4.6l-7.9-6.2A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.9-6.2z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.9l-7.9 6.2C6.5 42.6 14.6 48 24 48z"
                      />
                    </svg>
                    Continue with Google
                  </button>

                  <p className="text-center text-xs text-muted">
                    {isAdminSignup
                      ? "Already registered?"
                      : "New school or college?"}{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setIsAdminSignup(!isAdminSignup);
                        resetFeedback();
                      }}
                      className="text-brand hover:underline font-semibold cursor-pointer"
                    >
                      {isAdminSignup ? "Sign In" : "Create Workspace"}
                    </button>
                  </p>
                </form>
              )}

              {/* FACULTY */}
              {role === "faculty" && (
                <form
                  onSubmit={handleFacultySubmit}
                  className="space-y-4 anim-fade"
                >
                  <div className="p-3 rounded-xl bg-surface-2 border border-line text-xs text-muted leading-relaxed">
                    {facultyUsePassword
                      ? "Use the email registered by your coordinator to activate or sign in with a password."
                      : "Enter the email registered by your coordinator and we'll send a one-click sign-in link — no password needed."}
                  </div>
                  <div>
                    <label className="label">Faculty Email</label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-faint absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="faculty@institution.edu"
                        className="input input-icon"
                      />
                    </div>
                  </div>

                  {facultyUsePassword && (
                    <>
                      <div>
                        <label className="label">
                          {facultyFirstTime ? "Create Password" : "Password"}
                        </label>
                        <div className="relative">
                          <KeyRound className="w-4 h-4 text-faint absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type={showPw ? "text" : "password"}
                            required
                            minLength={6}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="••••••••"
                            className="input input-icon pr-10"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPw((v) => !v)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-faint hover:text-fg cursor-pointer"
                            aria-label="Toggle password visibility"
                          >
                            {showPw ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>
                      <label className="flex items-center gap-2 text-xs text-muted cursor-pointer">
                        <input
                          type="checkbox"
                          checked={facultyFirstTime}
                          onChange={(e) =>
                            setFacultyFirstTime(e.target.checked)
                          }
                          className="accent-[var(--brand-strong)] w-4 h-4"
                        />
                        First time logging in? Create my password
                      </label>
                    </>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="btn btn-primary w-full !py-3"
                  >
                    {loading ? <Spinner /> : null}
                    {loading
                      ? "Please wait…"
                      : facultyUsePassword
                        ? facultyFirstTime
                          ? "Activate Faculty Account"
                          : "Sign In"
                        : "Send Magic Login Link"}
                    {!loading && <ArrowRight className="w-4 h-4" />}
                  </button>

                  <p className="text-center text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setFacultyUsePassword(!facultyUsePassword);
                        setFacultyFirstTime(false);
                        resetFeedback();
                      }}
                      className="text-brand hover:underline cursor-pointer"
                    >
                      {facultyUsePassword
                        ? "Use passwordless email link instead"
                        : "Prefer a password? Sign in or activate with password"}
                    </button>
                  </p>
                </form>
              )}

              {/* STUDENT */}
              {role === "student" && (
                <form
                  onSubmit={handleStudentView}
                  className="space-y-4 anim-fade"
                >
                  <div className="alert alert-ok !text-xs">
                    <Sparkles className="w-4 h-4 shrink-0" />
                    No login required — enter your institution code and class to
                    see your live timetable.
                  </div>
                  <div>
                    <label className="label">Institution Code</label>
                    <input
                      type="text"
                      required
                      value={institutionCode}
                      onChange={(e) => setInstitutionCode(e.target.value)}
                      placeholder="e.g., dps-gzb or aktu-cse"
                      className="input"
                    />
                  </div>
                  <div>
                    <label className="label">
                      Class / Section / Batch Code
                    </label>
                    <input
                      type="text"
                      required
                      value={classCode}
                      onChange={(e) => setClassCode(e.target.value)}
                      placeholder="e.g., 10-a or cse-5a"
                      className="input"
                    />
                  </div>
                  <button
                    type="submit"
                    className="btn w-full !py-3 text-white"
                    style={{
                      background: "linear-gradient(135deg,#059669,#10b981)",
                      boxShadow: "0 10px 28px -8px rgba(16,185,129,.55)",
                    }}
                  >
                    View Class Timetable <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              )}
            </div>
          </div>
          <p
            className="text-center text-[11px] text-faint mt-5"
            data-accent={accent}
          >
            Secure sign-in powered by Supabase
          </p>
        </div>
      </section>
    </div>
  );
}
