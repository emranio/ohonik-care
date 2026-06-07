import "@ohonik/design-system/styles";
import "./styles/app.css";
import {
  Badge,
  Button,
  Card,
  PlaceholderAsset,
  SafetyBanner,
  Spinner,
} from "@ohonik/design-system";
import { createI18n } from "@ohonik/i18n";
import type { Exercise, Food, Plan } from "@ohonik/types";
import { QueryClient, QueryClientProvider, useMutation, useQuery } from "@tanstack/react-query";
import {
  Activity,
  Apple,
  BarChart3,
  CreditCard,
  Dumbbell,
  Home,
  Library,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { db } from "./db";
import { api } from "./lib/api";
import { navigate, useHashRoute, useUrlState } from "./lib/url";
import { enqueueDevicePing, syncNow } from "./sync/engine";

const queryClient = new QueryClient();
const i18n = createI18n(localStorage.getItem("ohonik.locale") ?? "en");

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <Shell />
      </I18nextProvider>
    </QueryClientProvider>
  );
}

function Shell() {
  const route = useHashRoute();
  const token = localStorage.getItem("ohonik.token");
  const isAuth = route.path.startsWith("/auth");
  useEffect(() => {
    if (!token && !isAuth) navigate("/auth/login", undefined, true);
  }, [token, isAuth]);

  const screen = useMemo(() => {
    if (route.path === "/auth/register") return <Auth mode="register" />;
    if (route.path === "/auth/login") return <Auth mode="login" />;
    if (route.path === "/intake") return <Intake />;
    if (route.path === "/plan/diet") return <DietPlan />;
    if (route.path === "/plan/exercise") return <ExercisePlan />;
    if (route.path === "/track") return <Track />;
    if (route.path === "/progress") return <Progress />;
    if (route.path === "/community") return <Community />;
    if (route.path === "/library/foods") return <FoodLibrary />;
    if (route.path === "/library/exercises") return <ExerciseLibrary />;
    if (route.path === "/paywall") return <Paywall />;
    if (route.path === "/settings" || route.path === "/profile") return <SettingsScreen />;
    if (route.path === "/__dev") return <DevHarness />;
    return <Today />;
  }, [route.path]);

  if (!token && isAuth) return <div className="app-shell auth-bg">{screen}</div>;

  return (
    <div className="app-shell">
      <div className="mx-auto grid h-screen w-full max-w-[1180px] grid-cols-1 grid-rows-[1fr_auto] overflow-hidden md:h-auto md:min-h-screen md:grid-cols-[240px_1fr] md:grid-rows-none md:overflow-visible">
        <aside className="hidden border-r border-[var(--color-border)] bg-[var(--color-surface)]/70 p-4 md:block">
          <div className="mb-8 flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-[8px] bg-[var(--color-primary)] text-[var(--color-on-primary)]">
              <ShieldCheck size={21} />
            </div>
            <div>
              <strong>Ohonik Care</strong>
              <p className="m-0 text-sm text-[var(--color-muted)]">Safety-first coach</p>
            </div>
          </div>
          <Nav />
        </aside>
        <main className="overflow-y-auto pb-6 md:overflow-visible md:pb-8">{screen}</main>
        <nav className="grid grid-cols-5 border-t border-[var(--color-border)] bg-[var(--color-surface)] px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] md:hidden">
          <MobileLink href="#/" icon={<Home />} label="Today" />
          <MobileLink href="#/plan/diet" icon={<Apple />} label="Diet" />
          <MobileLink href="#/track" icon={<Activity />} label="Track" />
          <MobileLink href="#/progress" icon={<BarChart3 />} label="Progress" />
          <MobileLink href="#/settings" icon={<Settings />} label="Settings" />
        </nav>
      </div>
    </div>
  );
}

function Nav() {
  return (
    <div className="grid gap-1">
      <NavLink href="#/" icon={<Home />} label="Today" />
      <NavLink href="#/intake?step=goal" icon={<ShieldCheck />} label="Intake" />
      <NavLink href="#/plan/diet" icon={<Apple />} label="Diet plan" />
      <NavLink href="#/plan/exercise" icon={<Dumbbell />} label="Exercise" />
      <NavLink href="#/track" icon={<Activity />} label="Tracking" />
      <NavLink href="#/progress" icon={<BarChart3 />} label="Progress" />
      <NavLink href="#/library/foods" icon={<Library />} label="Libraries" />
      <NavLink href="#/community" icon={<Users />} label="Community" />
      <NavLink href="#/paywall" icon={<CreditCard />} label="Subscription" />
      <NavLink href="#/settings" icon={<Settings />} label="Settings" />
    </div>
  );
}

function NavLink({ href, icon, label }: { href: string; icon: ReactNode; label: string }) {
  return (
    <a
      className="flex items-center gap-3 rounded-[8px] px-3 py-2 text-sm font-bold text-[var(--color-muted)] hover:bg-[var(--color-surface-2)] hover:text-[var(--color-text)]"
      href={href}
    >
      {icon}
      {label}
    </a>
  );
}

function MobileLink({ href, icon, label }: { href: string; icon: ReactElement; label: string }) {
  return (
    <a
      className="grid place-items-center gap-1 text-[11px] font-bold text-[var(--color-muted)]"
      href={href}
    >
      {icon}
      {label}
    </a>
  );
}

function Page({
  title,
  eyebrow,
  children,
  action,
}: {
  title: string;
  eyebrow?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="mx-auto w-full max-w-[900px] px-4 py-5 md:px-8 md:py-8">
      <header className="mb-5 flex items-start justify-between gap-4">
        <div>
          {eyebrow ? (
            <p className="m-0 mb-1 text-sm font-bold uppercase tracking-[0.08em] text-[var(--color-primary)]">
              {eyebrow}
            </p>
          ) : null}
          <h1 className="m-0 text-[clamp(28px,4vw,42px)] font-black leading-tight">{title}</h1>
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

function Auth({ mode }: { mode: "login" | "register" }) {
  const [form, setForm] = useState({
    phone: "",
    name: "",
    password: "",
  });
  const [error, setError] = useState("");
  const mutation = useMutation({
    mutationFn: () => (mode === "register" ? api.auth.register(form) : api.auth.login(form)),
    onSuccess: (data) => {
      localStorage.setItem("ohonik.token", data.accessToken);
      queryClient.clear();
      navigate("/", undefined, true);
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Auth failed"),
  });
  return (
    <div className="grid min-h-screen place-items-center p-4">
      <Card className="w-full max-w-[420px] p-5">
        <div className="mb-5 flex items-center gap-3">
          <div className="grid h-12 w-12 place-items-center rounded-[8px] bg-[var(--color-primary)] text-[var(--color-on-primary)]">
            <ShieldCheck />
          </div>
          <div>
            <h1 className="m-0 text-2xl font-black">Ohonik Care</h1>
            <p className="m-0 text-sm text-[var(--color-muted)]">
              {mode === "register" ? "Create account" : "Welcome back"}
            </p>
          </div>
        </div>
        <div className="grid gap-3">
          <Input
            label="Phone"
            value={form.phone}
            onChange={(phone) => setForm({ ...form, phone })}
          />
          {mode === "register" ? (
            <Input label="Name" value={form.name} onChange={(name) => setForm({ ...form, name })} />
          ) : null}
          <Input
            label="Password"
            type="password"
            value={form.password}
            onChange={(password) => setForm({ ...form, password })}
          />
          {error ? <SafetyBanner tone="danger">{error}</SafetyBanner> : null}
          <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
            {mutation.isPending ? <Spinner /> : null}
            {mode === "register" ? "Create account" : "Sign in"}
          </Button>
          <Button
            variant="ghost"
            onClick={() => navigate(mode === "register" ? "/auth/login" : "/auth/register")}
          >
            {mode === "register" ? "I already have an account" : "Create a new account"}
          </Button>
        </div>
      </Card>
    </div>
  );
}

function Input({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
}) {
  return (
    <label className="grid gap-1 text-sm font-bold">
      <span>{label}</span>
      <input
        className="min-h-[44px] rounded-[8px] border border-[var(--color-border)] bg-[var(--color-surface-2)] px-3 text-[var(--color-text)]"
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function Today() {
  const plans = useQuery({ queryKey: ["plans"], queryFn: api.plans.active });
  const sub = useQuery({ queryKey: ["sub"], queryFn: api.subscriptions.me });
  return (
    <Page
      eyebrow="Daily loop"
      title="Today"
      action={<Button onClick={() => navigate("/intake?step=goal")}>Intake</Button>}
    >
      <div className="grid gap-4">
        <SafetyBanner>
          AI proposes; deterministic safety rules decide. Your plan never ignores allergies or red
          flags.
        </SafetyBanner>
        <div className="grid gap-4 md:grid-cols-3">
          <Metric label="Stage" value="Foundation" />
          <Metric label="Streak" value="3 days" />
          <Metric label="Tier" value={sub.data?.tier ?? "free"} />
        </div>
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="m-0 text-xl font-black">Build safe plans</h2>
              <p className="m-0 text-[var(--color-muted)]">
                Diet and exercise plans use local foods, home objects, and conservative mode.
              </p>
            </div>
            <div className="flex gap-2">
              <GenerateButton type="diet" />
              <GenerateButton type="exercise" />
            </div>
          </div>
        </Card>
        <div className="grid gap-4 md:grid-cols-2">
          {(plans.data ?? []).map((plan) => (
            <PlanPreview key={plan.id} plan={plan} />
          ))}
          {plans.isLoading ? <Spinner /> : null}
        </div>
      </div>
    </Page>
  );
}

function GenerateButton({ type }: { type: "diet" | "exercise" }) {
  const mutation = useMutation({
    mutationFn: () => api.plans.generate({ type, stage: "foundation" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["plans"] }),
  });
  return (
    <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
      {mutation.isPending ? <Spinner /> : type === "diet" ? "Diet plan" : "Exercise plan"}
    </Button>
  );
}

function PlanPreview({ plan }: { plan: Plan }) {
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <Badge tone={plan.safety.requiresDoctorConfirm ? "warning" : "info"}>{plan.stage}</Badge>
        <Badge>{plan.type}</Badge>
      </div>
      <h3 className="m-0 text-xl font-black">{plan.title}</h3>
      <p className="text-[var(--color-muted)]">{plan.summary}</p>
      {plan.safety.requiresDoctorConfirm ? (
        <SafetyBanner tone="warning">
          Doctor confirmation recommended for your safety context.
        </SafetyBanner>
      ) : null}
      <Button
        className="mt-3"
        variant="secondary"
        onClick={() => navigate(plan.type === "diet" ? "/plan/diet" : "/plan/exercise")}
      >
        Open
      </Button>
    </Card>
  );
}

function Intake() {
  const { params, set } = useUrlState();
  const step = params.get("step") ?? "goal";
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const mutation = useMutation({
    mutationFn: () => api.intake.save({ step, answers, completed: step === "home" }),
    onSuccess: () => {
      const order = ["goal", "body", "health", "food", "home"];
      const next = order[order.indexOf(step) + 1];
      if (next) set({ step: next });
      else navigate("/");
    },
  });
  return (
    <Page eyebrow="Intelligent intake" title="Tell us what keeps you safe">
      <div className="mb-4 flex gap-2 overflow-auto">
        {["goal", "body", "health", "food", "home"].map((item) => (
          <button
            type="button"
            key={item}
            className={`min-h-[40px] rounded-[8px] border px-3 font-bold ${step === item ? "bg-[var(--color-primary)] text-[var(--color-on-primary)]" : "border-[var(--color-border)]"}`}
            onClick={() => set({ step: item })}
          >
            {item}
          </button>
        ))}
      </div>
      <Card className="grid gap-4 p-4">
        {step === "goal" ? (
          <SelectGrid
            label="Goal"
            options={["lose_weight", "build_muscle", "manage_condition", "feel_better"]}
            onPick={(goal) => setAnswers({ ...answers, goal })}
          />
        ) : null}
        {step === "body" ? (
          <div className="grid gap-3 md:grid-cols-2">
            <Input
              label="Age"
              value={String(answers.age ?? "32")}
              onChange={(age) => setAnswers({ ...answers, age: Number(age) })}
            />
            <Input
              label="Height cm"
              value={String(answers.heightCm ?? "162")}
              onChange={(heightCm) => setAnswers({ ...answers, heightCm: Number(heightCm) })}
            />
            <Input
              label="Weight kg"
              value={String(answers.weightKg ?? "72")}
              onChange={(weightKg) => setAnswers({ ...answers, weightKg: Number(weightKg) })}
            />
          </div>
        ) : null}
        {step === "health" ? (
          <>
            <SafetyBanner>
              Pregnancy, CKD, heart disease, uncontrolled diabetes, severe hypertension, under-18,
              and eating-disorder history activate conservative mode.
            </SafetyBanner>
            <Multi
              label="Conditions"
              options={["prediabetes", "hypertension_severe", "ckd", "pregnancy", "knee_pain"]}
              onChange={(conditions) => setAnswers({ ...answers, conditions })}
            />
            <Multi
              label="Allergies"
              options={["fish", "egg", "dairy", "prawn", "peanut"]}
              onChange={(allergies) => setAnswers({ ...answers, allergies })}
            />
          </>
        ) : null}
        {step === "food" ? (
          <>
            <Multi
              label="Food likes"
              options={["rice", "dal", "fish", "egg", "vegetables", "yogurt"]}
              onChange={(foodLikes) => setAnswers({ ...answers, foodLikes })}
            />
            <Multi
              label="Food dislikes"
              options={["beef", "milk", "okra", "spicy"]}
              onChange={(foodDislikes) => setAnswers({ ...answers, foodDislikes })}
            />
            <SelectGrid
              label="Budget"
              options={["economy", "standard", "premium"]}
              onPick={(budgetTier) => setAnswers({ ...answers, budgetTier })}
            />
          </>
        ) : null}
        {step === "home" ? (
          <Multi
            label="Home objects"
            options={["chair", "wall", "towel", "water bottles", "stairs"]}
            onChange={(homeObjects) => setAnswers({ ...answers, homeObjects })}
          />
        ) : null}
        <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
          {step === "home" ? "Complete intake" : "Save and continue"}
        </Button>
      </Card>
    </Page>
  );
}

function SelectGrid({
  label,
  options,
  onPick,
}: {
  label: string;
  options: string[];
  onPick: (value: string) => void;
}) {
  return (
    <div>
      <h2 className="mt-0">{label}</h2>
      <div className="grid gap-2 md:grid-cols-2">
        {options.map((option) => (
          <button
            type="button"
            key={option}
            className="min-h-[58px] rounded-[8px] border border-[var(--color-border)] bg-[var(--color-surface-2)] px-3 text-left font-bold"
            onClick={() => onPick(option)}
          >
            {option.replaceAll("_", " ")}
          </button>
        ))}
      </div>
    </div>
  );
}

function Multi({
  label,
  options,
  onChange,
}: {
  label: string;
  options: string[];
  onChange: (value: string[]) => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <div>
      <h2>{label}</h2>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const active = selected.includes(option);
          return (
            <button
              type="button"
              key={option}
              className={`min-h-[40px] rounded-full border px-3 font-bold ${active ? "bg-[var(--color-primary)] text-[var(--color-on-primary)]" : "border-[var(--color-border)] bg-[var(--color-surface-2)]"}`}
              onClick={() => {
                const next = active
                  ? selected.filter((item) => item !== option)
                  : [...selected, option];
                setSelected(next);
                onChange(next);
              }}
            >
              {option.replaceAll("_", " ")}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function DietPlan() {
  const plans = useQuery({ queryKey: ["plans"], queryFn: api.plans.active });
  const plan = plans.data?.find((item) => item.type === "diet");
  return (
    <Page title="Diet plan" eyebrow="Bangladeshi food">
      {plan ? <DietPayload plan={plan} /> : <EmptyPlan type="diet" />}
    </Page>
  );
}

function DietPayload({ plan }: { plan: Plan }) {
  const days = (plan.payload.days as any[]) ?? [];
  return (
    <div className="grid gap-4">
      <SafetyBanner tone={plan.safety.requiresDoctorConfirm ? "warning" : "info"}>
        {plan.safety.adjustments.join(" ") || "Plan passed safety checks."}
      </SafetyBanner>
      <SafetyBanner>{plan.safety.disclaimer}</SafetyBanner>
      {days.slice(0, 3).map((day) => (
        <Card key={day.day} className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="m-0">Day {day.day}</h2>
            <Badge>{day.calories} kcal</Badge>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {day.meals.map((meal: any) => (
              <div key={meal.slot} className="rounded-[8px] bg-[var(--color-surface-2)] p-3">
                <strong>{meal.slot}</strong>
                <p>{meal.title}</p>
              </div>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}

function ExercisePlan() {
  const plans = useQuery({ queryKey: ["plans"], queryFn: api.plans.active });
  const plan = plans.data?.find((item) => item.type === "exercise");
  return (
    <Page title="Exercise plan" eyebrow="Home no-equipment">
      {plan ? <ExercisePayload plan={plan} /> : <EmptyPlan type="exercise" />}
    </Page>
  );
}

function ExercisePayload({ plan }: { plan: Plan }) {
  const sessions = (plan.payload.sessions as any[]) ?? [];
  return (
    <div className="grid gap-4">
      <SafetyBanner>
        Stop if chest pain, dizziness, severe breathlessness, or sharp joint pain appears.
      </SafetyBanner>
      <SafetyBanner tone={plan.safety.requiresDoctorConfirm ? "warning" : "info"}>
        {plan.safety.disclaimer}
      </SafetyBanner>
      {sessions.map((session) => (
        <Card key={session.day} className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="m-0">Session {session.day}</h2>
            <Badge>{session.minutes} min</Badge>
          </div>
          <p className="text-[var(--color-muted)]">{session.warmup}</p>
          <div className="grid gap-3 md:grid-cols-2">
            {session.blocks.map((move: any) => (
              <div key={move.name_en} className="rounded-[8px] bg-[var(--color-surface-2)] p-3">
                <PlaceholderAsset label={move.name_en} kind="video" prompt={move.prompt} />
                <strong>{move.name_en}</strong>
                <p className="m-0 text-sm text-[var(--color-muted)]">
                  {move.minutes} minutes, {move.equipment?.join(", ")}
                </p>
              </div>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}

function EmptyPlan({ type }: { type: "diet" | "exercise" }) {
  return (
    <Card className="p-4">
      <h2>No {type} plan yet</h2>
      <p className="text-[var(--color-muted)]">
        Complete intake or generate a safe foundation plan now.
      </p>
      <GenerateButton type={type} />
    </Card>
  );
}

function Track() {
  const logs = useQuery({ queryKey: ["tracking"], queryFn: api.tracking.list });
  const mutation = useMutation({
    mutationFn: (kind: "meal" | "workout" | "water" | "checkin") =>
      api.tracking.create({ kind, value: kind === "water" ? 250 : 1, note: `Quick ${kind}` }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["tracking"] }),
  });
  return (
    <Page title="Tracking" eyebrow="Offline-ready daily loop">
      <div className="mb-4 grid gap-2 md:grid-cols-4">
        {(["meal", "workout", "water", "checkin"] as const).map((kind) => (
          <Button key={kind} onClick={() => mutation.mutate(kind)}>
            {kind}
          </Button>
        ))}
      </div>
      <div className="grid gap-2">
        {(logs.data ?? []).map((log) => (
          <Card key={log.id} className="flex items-center justify-between p-3">
            <strong>{log.kind}</strong>
            <span className="text-sm text-[var(--color-muted)]">
              {new Date(log.loggedAt).toLocaleString()}
            </span>
          </Card>
        ))}
      </div>
    </Page>
  );
}

function Progress() {
  const progress = useQuery({
    queryKey: ["progress"],
    queryFn: async () =>
      (
        await fetch(
          `${import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8787"}/v1/progress/summary`,
          { headers: { authorization: `Bearer ${localStorage.getItem("ohonik.token")}` } },
        )
      ).json(),
  });
  return (
    <Page title="Progress" eyebrow="Adaptation engine">
      <div className="grid gap-4 md:grid-cols-3">
        <Metric label="Current stage" value={progress.data?.stage ?? "foundation"} />
        <Metric label="Streak" value={`${progress.data?.streak ?? 0} days`} />
        <Metric label="Readiness" value="Build soon" />
      </div>
      <Card className="mt-4 p-4">
        <h2 className="m-0">Stage path</h2>
        <div className="mt-4 grid grid-cols-3 gap-2">
          {["Foundation", "Build", "Sustain"].map((item, index) => (
            <div
              key={item}
              className={`rounded-[8px] p-4 text-center font-black ${index === 0 ? "bg-[var(--color-primary)] text-[var(--color-on-primary)]" : "bg-[var(--color-surface-2)]"}`}
            >
              {item}
            </div>
          ))}
        </div>
      </Card>
    </Page>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-4">
      <p className="m-0 text-sm font-bold text-[var(--color-muted)]">{label}</p>
      <strong className="text-2xl">{value}</strong>
    </Card>
  );
}

function FoodLibrary() {
  const foods = useQuery({ queryKey: ["foods"], queryFn: api.libraries.foods });
  return <LibraryPage title="Food library" items={(foods.data ?? []) as Food[]} kind="food" />;
}

function ExerciseLibrary() {
  const exercises = useQuery({ queryKey: ["exercises"], queryFn: api.libraries.exercises });
  return (
    <LibraryPage
      title="Exercise library"
      items={(exercises.data ?? []) as Exercise[]}
      kind="exercise"
    />
  );
}

function LibraryPage({
  title,
  items,
  kind,
}: {
  title: string;
  items: Array<Food | Exercise>;
  kind: "food" | "exercise";
}) {
  return (
    <Page title={title} eyebrow="Catalog">
      <div className="grid gap-3 md:grid-cols-2">
        {items.map((item: any) => (
          <Card key={item.id} className="p-3">
            <PlaceholderAsset
              label={item.nameEn}
              kind={kind === "food" ? "image" : "video"}
              prompt={item.prompt}
            />
            <h2>{item.nameEn}</h2>
            <p className="text-[var(--color-muted)]">
              {kind === "food"
                ? `${item.calories} kcal, ${item.budgetTier}`
                : `${item.difficulty}, ${item.minutes} min`}
            </p>
          </Card>
        ))}
      </div>
    </Page>
  );
}

function Community() {
  const posts = useQuery({
    queryKey: ["community"],
    queryFn: async () =>
      (
        await fetch(
          `${import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8787"}/v1/community/posts`,
        )
      ).json(),
  });
  return (
    <Page title="Community" eyebrow="Privacy-first">
      <div className="grid gap-3">
        {(posts.data ?? []).map((post: any) => (
          <Card key={post.id} className="p-4">
            <strong>{post.authorName}</strong>
            <p>{post.body}</p>
          </Card>
        ))}
      </div>
    </Page>
  );
}

function Paywall() {
  const mutation = useMutation({
    mutationFn: (tier: string) => api.subscriptions.checkout(tier),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["sub"] }),
  });
  return (
    <Page title="Subscription" eyebrow="Bangladesh-first payments">
      <div className="grid gap-4 md:grid-cols-3">
        {(
          [
            ["free", "৳0", "Safety floor, basic plans"],
            ["premium", "৳499", "Full library, adaptive replan"],
            ["premium_plus", "৳999", "Human coach escalation"],
          ] as const
        ).map(([tier, price, copy]) => (
          <Card key={tier} className="p-4">
            <Badge>{tier}</Badge>
            <h2 className="text-3xl">{price}</h2>
            <p>{copy}</p>
            <Button disabled={tier === "free"} onClick={() => mutation.mutate(tier)}>
              Choose
            </Button>
          </Card>
        ))}
      </div>
    </Page>
  );
}

function SettingsScreen() {
  return (
    <Page title="Settings" eyebrow="Privacy and account">
      <div className="grid gap-4">
        <SafetyBanner>
          Health data powers safety checks only. Export and delete hooks are scaffolded for privacy
          workflows.
        </SafetyBanner>
        <Card className="p-4">
          <h2>Theme</h2>
          <div className="flex gap-2">
            {["light", "dark", "system"].map((theme) => (
              <Button
                key={theme}
                variant="secondary"
                onClick={() => {
                  localStorage.setItem("ohonik.theme", theme);
                  const dark =
                    theme === "dark" ||
                    (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
                  document.documentElement.dataset.theme = dark ? "dark" : "light";
                }}
              >
                {theme}
              </Button>
            ))}
          </div>
        </Card>
        <Button
          variant="secondary"
          onClick={() => {
            localStorage.removeItem("ohonik.token");
            navigate("/auth/login", undefined, true);
          }}
        >
          Sign out
        </Button>
      </div>
    </Page>
  );
}

function DevHarness() {
  const [status, setStatus] = useState("idle");
  const [count, setCount] = useState(0);
  return (
    <Page title="Dev sync harness" eyebrow="Stage 0">
      <Card className="grid gap-3 p-4">
        <p>
          Device pings prove offline outbox, API sync push, Postgres persistence, and pull back into
          Dexie.
        </p>
        <Button
          onClick={async () => {
            await enqueueDevicePing(`Ping ${new Date().toLocaleTimeString()}`);
            setCount(await db.device_pings.count());
          }}
        >
          Write local ping
        </Button>
        <Button
          onClick={async () => {
            setStatus("syncing");
            await syncNow();
            setCount(await db.device_pings.count());
            setStatus("synced");
          }}
        >
          Sync now
        </Button>
        <p>
          Status: {status}. Local pings: {count}
        </p>
      </Card>
    </Page>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
