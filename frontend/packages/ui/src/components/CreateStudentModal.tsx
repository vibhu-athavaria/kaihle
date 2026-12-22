// Shared create-student form (ADR-004). Presentational: the caller supplies the grade list
// and the submit function, so this package stays free of data hooks. Used by the
// school-admin app and, in a workspace, by the owner in the teacher app
// (variant="teacher"), where the backend generates the student's username.
import { useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import {
  getLearnerTerms,
  type LearnerNoun,
  type LearnerTerms,
} from "@kaihle/types";
import { Modal } from "./Modal";
import { toast } from "../toast";

export interface CreateStudentGradeOption {
  id: string;
  name: string;
}

export interface CreateStudentPayload {
  first_name: string;
  last_name: string;
  email?: string;
  username?: string;
  password: string;
  role: "STUDENT";
  age: number;
  grade_id: string;
}

/** The created student, as returned by the create-user endpoint. */
export interface CreatedStudent {
  username: string | null;
}

export type CreateStudentModalVariant = "school-admin" | "teacher";

interface CreateStudentModalBaseProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  grades: CreateStudentGradeOption[];
  /** True while the caller's create request is in flight. */
  isSubmitting: boolean;
  /** "child" in a family workspace; the default "student" everywhere else. */
  learnerNoun?: LearnerNoun;
}

/**
 * onSubmit creates the student and rejects with the API error on failure.
 *
 * "teacher": a workspace owner in the teacher app. Gold actions (the teacher role
 * never uses green), no username field (the backend generates one and rejects an
 * owner-chosen one), and the login details are shown once after creation, so
 * onSubmit must return the created student.
 */
type CreateStudentSubmit =
  | {
      variant?: "school-admin";
      onSubmit: (payload: CreateStudentPayload) => Promise<void>;
    }
  | {
      variant: "teacher";
      onSubmit: (payload: CreateStudentPayload) => Promise<CreatedStudent>;
    };

export type CreateStudentModalProps = CreateStudentModalBaseProps &
  CreateStudentSubmit;

const VARIANT_STYLES: Record<
  CreateStudentModalVariant,
  { ring: string; submit: string; cancelBorder: string }
> = {
  "school-admin": {
    ring: "focus-visible:ring-brand-primary",
    submit: "bg-brand-primary hover:bg-brand-dark",
    cancelBorder: "border-role-school-border",
  },
  teacher: {
    ring: "focus-visible:ring-brand-gold",
    submit: "bg-brand-gold hover:bg-brand-gold-dark",
    cancelBorder: "border-brand-border",
  },
};

/** Shown once after a workspace student is created: the password is not stored readable. */
function LoginDetails({
  username,
  password,
  ring,
  submit,
  terms,
  onDone,
}: {
  username: string;
  password: string;
  ring: string;
  submit: string;
  terms: LearnerTerms;
  onDone: () => void;
}) {
  return (
    <div className="space-y-4 p-6">
      <p className="text-sm text-brand-body -mt-2">
        Give these login details to the {terms.one}. Write the password down
        now: it will not be shown again.
      </p>
      <dl className="rounded-lg border border-brand-gold-mid bg-brand-gold-light px-4 py-3 space-y-2">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-[11px] font-bold uppercase tracking-wide text-brand-ink">
            Username
          </dt>
          <dd className="font-mono text-sm text-brand-ink">{username}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-[11px] font-bold uppercase tracking-wide text-brand-ink">
            Password
          </dt>
          <dd className="font-mono text-sm text-brand-ink break-all">
            {password}
          </dd>
        </div>
      </dl>
      <div className="flex justify-end pt-2">
        <button
          type="button"
          onClick={onDone}
          className={`px-5 py-2 rounded-full text-xs font-bold text-white focus-visible:ring-2 focus-visible:ring-offset-2 ${submit} ${ring}`}
        >
          Done
        </button>
      </div>
    </div>
  );
}

interface FormErrors {
  first_name?: string;
  last_name?: string;
  email?: string;
  username?: string;
  password?: string;
  age?: string;
  grade_id?: string;
}

function getPasswordStrength(password: string): {
  score: number;
  label: string;
} {
  if (password.length < 8) return { score: 0, label: "Weak" };
  let types = 0;
  if (/[a-z]/.test(password)) types++;
  if (/[A-Z]/.test(password)) types++;
  if (/[0-9]/.test(password)) types++;
  if (/[^a-zA-Z0-9]/.test(password)) types++;
  if (types <= 1) return { score: 1, label: "Weak" };
  if (types === 2) return { score: 2, label: "Medium" };
  return { score: 3, label: "Strong" };
}

function PasswordStrengthBar({
  password,
  terms,
}: {
  password: string;
  terms: LearnerTerms;
}) {
  const { score, label } = getPasswordStrength(password);
  const colors = ["bg-gray-200", "bg-red-500", "bg-amber-500", "bg-green-600"];
  const activeColor = colors[score];

  return (
    <div className="space-y-1">
      <div className="flex gap-1">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className={`h-1 flex-1 rounded-full transition-colors ${
              i <= score ? activeColor : "bg-gray-200"
            }`}
          />
        ))}
      </div>
      <p className="text-xs text-brand-muted">
        {label} · share this password with the {terms.one}
      </p>
    </div>
  );
}

export function CreateStudentModal(props: CreateStudentModalProps) {
  const { open, onOpenChange, grades, isSubmitting } = props;
  const terms = getLearnerTerms(props.learnerNoun);
  // Read through props (not destructured) so the variant narrows onSubmit's return type.
  const isTeacher = props.variant === "teacher";
  const styles = VARIANT_STYLES[props.variant ?? "school-admin"];
  const inputClass = `w-full px-3 py-2.5 border border-brand-border rounded-lg text-sm focus-visible:ring-2 ${styles.ring} focus-visible:ring-offset-2 outline-none`;
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [age, setAge] = useState("");
  const [gradeId, setGradeId] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [created, setCreated] = useState<{
    username: string;
    password: string;
  } | null>(null);

  function validate(): FormErrors {
    const e: FormErrors = {};
    if (!firstName.trim()) e.first_name = "Required";
    if (!lastName.trim()) e.last_name = "Required";
    // Either email or username is required, except in a workspace, where the
    // backend always generates the username.
    const hasEmail = email.trim().length > 0;
    const hasUsername = username.trim().length > 0;
    if (!isTeacher && !hasEmail && !hasUsername) {
      e.email = "Either email or username is required";
    }
    if (hasEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      e.email = "Valid email required";
    }
    if (password.length < 8) e.password = "At least 8 characters";
    if (!age || isNaN(Number(age)) || Number(age) < 5 || Number(age) > 25)
      e.age = "Age between 5 and 25";
    if (!gradeId) e.grade_id = "Select a grade";
    return e;
  }

  function reset() {
    setFirstName("");
    setLastName("");
    setEmail("");
    setUsername("");
    setPassword("");
    setAge("");
    setGradeId("");
    setErrors({});
    setCreated(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }
    try {
      const payload: CreateStudentPayload = {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        password,
        role: "STUDENT",
        age: Number(age),
        grade_id: gradeId,
      };
      if (email.trim()) {
        payload.email = email.trim().toLowerCase();
      }
      if (!isTeacher && username.trim()) {
        payload.username = username.trim();
      }
      const name = `${firstName} ${lastName}`;
      if (props.variant === "teacher") {
        const result = await props.onSubmit(payload);
        if (result.username) {
          toast.success(`${terms.One} ${name} created`);
          setCreated({ username: result.username, password });
          return;
        }
        // The backend always generates a workspace username. If none came back, say so
        // and close: the learner exists, and leaving the form open invites a duplicate.
        toast.error(
          `${terms.One} ${name} was created, but their username was not returned. Contact support for their login details.`,
        );
      } else {
        await props.onSubmit(payload);
        toast.success(`${terms.One} ${name} created`);
      }
      reset();
      onOpenChange(false);
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })
        ?.response?.data?.detail;
      const msg = detail ?? `Failed to create ${terms.one}`;
      toast.error(msg);
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={(v) => {
        if (!v) reset();
        onOpenChange(v);
      }}
      title={`New ${terms.One}`}
    >
      {created ? (
        <LoginDetails
          username={created.username}
          password={created.password}
          ring={styles.ring}
          submit={styles.submit}
          terms={terms}
          onDone={() => {
            reset();
            onOpenChange(false);
          }}
        />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <p className="text-sm text-brand-body -mt-2">
            {isTeacher
              ? `Kaihle creates the ${terms.one}'s username. You will see it with the password after you save.`
              : `${terms.One} can log in immediately with the username/email and password below.`}
          </p>

          {/* Name row */}
          <div className="flex gap-3">
            <div className="flex-1 space-y-1">
              <label className="block text-[11px] font-bold uppercase tracking-wide text-brand-ink">
                First name
              </label>
              <input
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Aisha"
                className={inputClass}
              />
              {errors.first_name && (
                <p className="text-red-500 text-xs">{errors.first_name}</p>
              )}
            </div>
            <div className="flex-1 space-y-1">
              <label className="block text-[11px] font-bold uppercase tracking-wide text-brand-ink">
                Last name
              </label>
              <input
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Al-Rashid"
                className={inputClass}
              />
              {errors.last_name && (
                <p className="text-red-500 text-xs">{errors.last_name}</p>
              )}
            </div>
          </div>

          {/* Username: generated by the backend in a workspace */}
          {!isTeacher && (
            <div className="space-y-1">
              <label className="block text-[11px] font-bold uppercase tracking-wide text-brand-ink">
                Username
              </label>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="aisha.rashid"
                className={inputClass}
              />
              <p className="text-xs text-brand-muted">
                Either username or email is required
              </p>
            </div>
          )}

          {/* Email */}
          <div className="space-y-1">
            <label className="block text-[11px] font-bold uppercase tracking-wide text-brand-ink">
              Email address <span className="text-brand-muted">(optional)</span>
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="aisha@school.edu"
              className={inputClass}
            />
            {errors.email && (
              <p className="text-red-500 text-xs">{errors.email}</p>
            )}
          </div>

          {/* Password */}
          <div className="space-y-1">
            <label className="block text-[11px] font-bold uppercase tracking-wide text-brand-ink">
              Password
            </label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Set a temporary password"
                className={`${inputClass} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-brand-muted hover:text-brand-ink"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            {password.length > 0 && (
              <PasswordStrengthBar password={password} terms={terms} />
            )}
            {errors.password && (
              <p className="text-red-500 text-xs">{errors.password}</p>
            )}
          </div>

          <hr className="border-brand-border" />

          {/* Age + Grade row */}
          <div className="flex gap-3">
            <div className="flex-1 space-y-1">
              <label className="block text-[11px] font-bold uppercase tracking-wide text-brand-ink">
                Age
              </label>
              <input
                type="number"
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="13"
                min={5}
                max={25}
                className={inputClass}
              />
              {errors.age && (
                <p className="text-red-500 text-xs">{errors.age}</p>
              )}
            </div>
            <div className="flex-1 space-y-1">
              <label className="block text-[11px] font-bold uppercase tracking-wide text-brand-ink">
                Grade
              </label>
              <select
                value={gradeId}
                onChange={(e) => setGradeId(e.target.value)}
                className={`${inputClass} bg-white`}
              >
                <option value="">Select grade</option>
                {grades.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              {errors.grade_id && (
                <p className="text-red-500 text-xs">{errors.grade_id}</p>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                reset();
                onOpenChange(false);
              }}
              className={`px-5 py-2 rounded-full text-xs font-bold border ${styles.cancelBorder} text-brand-ink hover:bg-gray-50 focus-visible:ring-2 ${styles.ring} focus-visible:ring-offset-2`}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className={`px-5 py-2 rounded-full text-xs font-bold ${styles.submit} text-white disabled:opacity-60 focus-visible:ring-2 ${styles.ring} focus-visible:ring-offset-2 flex items-center gap-1.5`}
            >
              {isSubmitting ? (
                "Creating…"
              ) : (
                <>
                  <svg
                    className="w-3.5 h-3.5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={3}
                  >
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  Create {terms.one}
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
