import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { apiMutate } from "../utils/apiCache";
import { Link } from "react-router-dom";
import {
  AtSign,
  CalendarDays,
  Compass,
  Lock,
  Pencil,
  Phone,
  User as UserIcon,
} from "lucide-react";

import { useAuth, useToast } from "../Context";
import { toISODate } from "../utils/date";
import type { User } from "../Context/Auth/authContextInstance";
import { Card } from "../Components/UI/Card";
import { DatePicker } from "../Components/Form/DatePicker";
import { Button } from "../Components/UI/Button";

// Same rule the register form and the backend enforce.
const USERNAME_PATTERN = /^[A-Za-z0-9_-]+$/;

interface ProfileForm {
  username: string;
  first_name: string;
  last_name: string;
  dob: string;
  phone: string;
}

const emptyForm: ProfileForm = {
  username: "",
  first_name: "",
  last_name: "",
  dob: "",
  phone: "",
};

function toForm(user: User | null): ProfileForm {
  if (!user) return emptyForm;
  return {
    username: user.username ?? "",
    first_name: user.first_name ?? "",
    last_name: user.last_name ?? "",
    // The column is a DATE, but a full timestamp still slices cleanly.
    dob: user.dob ? user.dob.slice(0, 10) : "",
    phone: user.phone ?? "",
  };
}

interface FieldBoxProps {
  id: string;
  label: string;
  icon: ReactNode;
  value: string;
  /** Locked fields stay read-only even while the rest of the form is open. */
  locked?: boolean;
  editable: boolean;
  required?: boolean;
  error?: string;
  /** Shown on hover once editing starts, to explain why this box stayed grey. */
  lockedHint?: string;
  type?: string;
  autoComplete?: string;
  placeholder?: string;
  onChange?: (value: string) => void;
  /** Replaces the plain input, for fields that need their own control. */
  control?: ReactNode;
}

/**
 * One boxed field. The same box carries the value in both modes, so switching
 * into editing lights the box up instead of relaying the page out.
 */
function FieldBox({
  id,
  label,
  icon,
  value,
  locked = false,
  editable,
  required,
  error,
  lockedHint,
  type = "text",
  autoComplete,
  placeholder,
  onChange,
  control,
}: FieldBoxProps) {
  const isOpen = editable && !locked;
  // Only worth explaining once the other boxes have lit up around it.
  const showLockedHint = Boolean(locked && editable && lockedHint);

  const boxClass = isOpen
    ? "border-white/[0.10] bg-white/[0.06] text-[#efedf3] hover:bg-white/[0.08] focus-within:border-[#8d74ff]/45 focus-within:bg-white/[0.09] focus-within:ring-4 focus-within:ring-[#8d74ff]/[0.10]"
    : "border-white/[0.06] bg-white/[0.025] text-[#c6c4d2]";

  return (
    <div className="space-y-2">
      <label
        htmlFor={id}
        className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#8f93a3]"
      >
        <span>{label}</span>
        {required && isOpen && <span className="font-bold text-[#ff7b92]">*</span>}
      </label>

      <div
        className={`group relative flex items-center gap-3.5 rounded-xl border px-4.5 py-4 transition ${boxClass} ${
          error ? "border-red-400/45" : ""
        } ${showLockedHint ? "cursor-not-allowed" : ""}`}
      >
        <span className={isOpen ? "text-[#b6a0ff]" : "text-[#6f7482]"}>{icon}</span>

        {control ?? (
          <input
            id={id}
            type={type}
            autoComplete={autoComplete}
            value={value}
            readOnly={!isOpen}
            disabled={!isOpen}
            placeholder={placeholder ?? (isOpen ? "optional" : "Not set")}
            onChange={(event) => onChange?.(event.target.value)}
            // A disabled input swallows mouse events in some browsers, so hover
            // has to reach the box itself for the tooltip to trigger.
            className={`w-full min-w-0 bg-transparent text-base outline-none placeholder:text-[#5f6472] ${
              isOpen ? "text-[#efedf3]" : "pointer-events-none text-[#d8d6e2]"
            }`}
          />
        )}

        {locked && <Lock className="h-4 w-4 shrink-0 text-[#6f7482]" />}

        {showLockedHint && (
          <div
            role="tooltip"
            className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 -translate-x-1/2 translate-y-1 whitespace-nowrap rounded-lg border border-white/[0.12] bg-[#191d29] px-3 py-1.5 text-xs font-medium text-[#d9d6e4] opacity-0 shadow-[0_10px_30px_rgba(0,0,0,0.55)] transition-all duration-150 group-hover:translate-y-0 group-hover:opacity-100"
          >
            {lockedHint}
            <span className="absolute left-1/2 top-full -ml-1 -mt-1 h-2 w-2 rotate-45 border-b border-r border-white/[0.12] bg-[#191d29]" />
          </div>
        )}
      </div>

      {error && <p className="text-xs font-medium text-[#ff8080]">{error}</p>}
    </div>
  );
}

export default function ProfilePage() {
  const { user, setUserSession, refreshUser } = useAuth();
  const { showToast } = useToast();

  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [form, setForm] = useState<ProfileForm>(() => toForm(user));
  const [errors, setErrors] = useState<Partial<Record<keyof ProfileForm, string>>>({});

  // The cached user in localStorage predates some fields, so pull a fresh copy.
  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const initial = (user?.username?.charAt(0) ?? "?").toUpperCase();

  // Outside editing the boxes mirror the server; inside, they mirror the draft.
  const shown = isEditing ? form : toForm(user);

  const setField = (field: keyof ProfileForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const startEditing = () => {
    setForm(toForm(user));
    setErrors({});
    setIsEditing(true);
  };

  const cancelEditing = () => {
    setForm(toForm(user));
    setErrors({});
    setIsEditing(false);
  };

  const validate = (draft: ProfileForm, changed: Set<keyof ProfileForm>): boolean => {
    const next: Partial<Record<keyof ProfileForm, string>> = {};

    // Registering without a username stores the email address as one, which
    // the naming rule rejects. Only judge the name if they actually retyped it,
    // so those accounts can still edit everything else.
    if (changed.has("username")) {
      const { username } = draft;
      if (!username) {
        next.username = "Username cannot be empty.";
      } else if (!USERNAME_PATTERN.test(username)) {
        next.username = "Username can only use letters, numbers, - and _.";
      } else if (username.length > 32) {
        next.username = "Username must be at most 32 characters.";
      }
    }

    if (draft.dob) {
      const dob = new Date(`${draft.dob}T00:00:00`);
      if (Number.isNaN(dob.getTime())) {
        next.dob = "Enter a valid date.";
      } else if (dob > new Date()) {
        next.dob = "Date of birth cannot be in the future.";
      }
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    const draft: ProfileForm = {
      username: form.username.trim(),
      first_name: form.first_name.trim(),
      last_name: form.last_name.trim(),
      dob: form.dob,
      phone: form.phone.trim(),
    };

    const original = toForm(user);
    const fields = Object.keys(draft) as (keyof ProfileForm)[];
    const changed = new Set(fields.filter((field) => draft[field] !== original[field]));

    if (!validate(draft, changed)) {
      return;
    }

    if (changed.size === 0) {
      setIsEditing(false);
      return;
    }

    setIsSaving(true);

    // PATCH is partial, so untouched fields are left out entirely rather than
    // rewritten with the value they already hold.
    const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";
    const payload: Partial<Record<keyof ProfileForm, string | null>> = {};
    for (const field of changed) {
      payload[field] = field === "username" ? draft.username : draft[field] || null;
    }

    try {
      const response = await apiMutate(`${API_URL}/users/me`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });

      const data = await response
        .json()
        .catch(() => ({ message: "Could not save your profile." }));

      if (!response.ok) {
        if (data?.field && data.field in emptyForm) {
          setErrors({ [data.field as keyof ProfileForm]: data.message });
        } else {
          showToast(data?.message ?? "Could not save your profile.", "error");
        }
        return;
      }

      if (data?.user) {
        setUserSession(data.user);
      }
      setIsEditing(false);
      showToast("Profile updated.", "success");
    } catch (error) {
      console.error("Profile update failed:", error);
      showToast("Could not reach the server. Try again.", "error");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#090c12] pb-24 text-[#ececf2]">
      {/* Background ambient lighting */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute left-[12%] top-[10%] h-96 w-96 rounded-full bg-[#8a52ff]/[0.08] blur-[120px]" />
        <div className="absolute right-[14%] top-[34%] h-[420px] w-[420px] rounded-full bg-[#00b4d8]/[0.06] blur-[140px]" />
      </div>

      <div className="relative mx-auto max-w-3xl px-6 pt-10 lg:px-8">
        {/* Identity header */}
        <div className="mb-8 flex items-center justify-between gap-4 border-b border-white/[0.08] pb-8">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-[#4e89ff]/40 bg-gradient-to-tr from-[#254ea3] to-[#3b72de] text-2xl font-black text-white shadow-[0_8px_28px_rgba(59,114,222,0.35)]">
              {initial}
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                {user?.username ?? "My Profile"}
              </h1>
              <p className="mt-1 truncate text-sm text-[#959aa9]">{user?.email}</p>
            </div>
          </div>

          {/* The public counterpart of this page: what everyone else sees. */}
          {user?.user_id && (
            <Link
              to={`/users/${user.user_id}`}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-white/[0.10] bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-[#d4d1e0] transition hover:border-[#8d74ff]/50 hover:bg-white/[0.08] hover:text-white"
            >
              <Compass className="h-3.5 w-3.5 text-[#b6a0ff]" />
              <span className="hidden sm:inline">My creator profile</span>
              <span className="sm:hidden">Profile</span>
            </Link>
          )}
        </div>

        <form onSubmit={handleSubmit}>
          <Card
            title="Account information"
            icon={<UserIcon className="h-[18px] w-[18px]" />}
            action={
              isEditing ? (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={cancelEditing}
                    disabled={isSaving}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" size="sm" isLoading={isSaving}>
                    Confirm
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={startEditing}
                  leftIcon={<Pencil className="h-3.5 w-3.5 text-[#b6a0ff]" />}
                >
                  Edit
                </Button>
              )
            }
          >
            <div className="space-y-6">
              <FieldBox
                id="username"
                label="Username"
                icon={<UserIcon className="h-[18px] w-[18px]" />}
                value={shown.username}
                editable={isEditing}
                required
                error={errors.username}
                placeholder={isEditing ? "your_handle" : "Not set"}
                onChange={(value) => setField("username", value)}
              />

              <FieldBox
                id="email"
                label="Email"
                icon={<AtSign className="h-[18px] w-[18px]" />}
                value={user?.email ?? ""}
                locked
                editable={isEditing}
                type="email"
                lockedHint="Your email can't be changed — it identifies your account."
              />

              <FieldBox
                id="firstName"
                label="First name"
                icon={<UserIcon className="h-[18px] w-[18px]" />}
                value={shown.first_name}
                editable={isEditing}
                error={errors.first_name}
                autoComplete="given-name"
                onChange={(value) => setField("first_name", value)}
              />

              <FieldBox
                id="lastName"
                label="Last name"
                icon={<UserIcon className="h-[18px] w-[18px]" />}
                value={shown.last_name}
                editable={isEditing}
                error={errors.last_name}
                autoComplete="family-name"
                onChange={(value) => setField("last_name", value)}
              />

              <FieldBox
                id="dob"
                label="Date of birth"
                icon={<CalendarDays className="h-[18px] w-[18px]" />}
                value={shown.dob}
                editable={isEditing}
                error={errors.dob}
                control={
                  <DatePicker
                    id="dob"
                    value={shown.dob}
                    disabled={!isEditing}
                    max={toISODate(new Date())}
                    onChange={(value) => setField("dob", value)}
                  />
                }
              />

              <FieldBox
                id="phone"
                label="Phone number"
                icon={<Phone className="h-[18px] w-[18px]" />}
                value={shown.phone}
                editable={isEditing}
                error={errors.phone}
                type="tel"
                autoComplete="tel"
                onChange={(value) => setField("phone", value)}
              />
            </div>
          </Card>
        </form>
      </div>
    </div>
  );
}
