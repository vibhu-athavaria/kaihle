import { useState } from "react";
import { Link } from "react-router-dom";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { TURNSTILE_SITE_KEY } from "../config";
import { TurnstileWidget } from "../components/signup/TurnstileWidget";
import {
  useSignupCurricula,
  useWorkspaceSignup,
  type WorkspaceKind,
} from "../hooks/useWorkspaceSignup";

// Mirrors the backend WorkspaceSignupRequest limits, so most mistakes show inline.
const signupSchema = z.object({
  kind: z.enum(["teacher", "family"]),
  first_name: z.string().trim().min(1, "Enter your first name").max(100),
  last_name: z.string().trim().min(1, "Enter your last name").max(100),
  email: z.string().trim().email("Enter a valid email address"),
  country: z.string().trim().min(2, "Enter your country").max(100),
  city: z.string().trim().max(100),
  curriculum_id: z.string().min(1, "Choose a curriculum"),
});

type SignupFields = z.infer<typeof signupSchema>;

const KIND_OPTIONS: { value: WorkspaceKind; label: string; hint: string }[] = [
  {
    value: "teacher",
    label: "I'm a teacher",
    hint: "Tutor or teach your own students",
  },
  {
    value: "family",
    label: "I'm a parent",
    hint: "Homeschool your children",
  },
];

const FALLBACK_ERROR =
  "Something went wrong. Please check the form and try again.";
const INPUT_CLASS =
  "w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary focus:border-transparent";
const LABEL_CLASS = "block text-sm font-medium text-gray-700 mb-1";

// 400 (CAPTCHA), 429 (rate limit) and 503 carry a sentence in `detail`; 422 carries a list.
function signupErrorMessage(err: unknown): string {
  const detail = (err as { response?: { data?: { detail?: unknown } } })
    ?.response?.data?.detail;
  return typeof detail === "string" ? detail : FALLBACK_ERROR;
}

function isNotFound(err: unknown): boolean {
  return (err as { response?: { status?: number } })?.response?.status === 404;
}

function detectedTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4 py-10">
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 w-full max-w-md p-8">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-12 h-12 bg-brand-gold rounded-xl mb-3">
            <span className="text-white font-bold text-xl">K</span>
          </div>
          <h1 className="font-display text-2xl font-bold text-brand-ink">
            Create your Kaihle account
          </h1>
        </div>
        {children}
      </div>
    </div>
  );
}

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <Card>
      <div className="text-center">
        <p className="text-sm font-semibold text-gray-900 mb-1">{title}</p>
        <p className="text-sm text-gray-500 mb-6">{body}</p>
        <Link
          to="/login"
          className="text-sm font-semibold text-brand-ink underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2"
        >
          Go to sign in
        </Link>
      </div>
    </Card>
  );
}

export function SignupPage() {
  const curricula = useSignupCurricula(!!TURNSTILE_SITE_KEY);
  const signup = useWorkspaceSignup();
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaFailed, setCaptchaFailed] = useState(false);
  const [captchaResetKey, setCaptchaResetKey] = useState(0);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [timezone] = useState(detectedTimezone);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupFields>({
    resolver: zodResolver(signupSchema),
    defaultValues: { kind: "teacher", city: "", curriculum_id: "" },
  });

  if (!TURNSTILE_SITE_KEY) {
    return (
      <Notice
        title="Sign-up is not available"
        body="Sign-up is not set up on this site yet. Please try again later."
      />
    );
  }

  if (curricula.isError) {
    return isNotFound(curricula.error) ? (
      <Notice
        title="Sign-up is not open yet"
        body="We are not taking new accounts at the moment. Please check back soon."
      />
    ) : (
      <Notice
        title="We could not load the sign-up form"
        body="Please refresh the page to try again."
      />
    );
  }

  if (sentTo) {
    return (
      <Card>
        <div className="text-center">
          <div className="w-12 h-12 bg-brand-gold-light rounded-full flex items-center justify-center mx-auto mb-3">
            <span className="text-2xl" aria-hidden="true">
              📧
            </span>
          </div>
          <p className="text-sm font-semibold text-gray-900 mb-1">
            Check your email
          </p>
          <p className="text-sm text-gray-500">
            If {sentTo} can be used, we have sent it a link to set up your
            account. The link works for 72 hours.
          </p>
        </div>
      </Card>
    );
  }

  const onSubmit = async (data: SignupFields) => {
    if (!captchaToken) return;
    setSubmitError(null);
    try {
      await signup.mutateAsync({
        kind: data.kind,
        first_name: data.first_name,
        last_name: data.last_name,
        email: data.email,
        country: data.country,
        city: data.city || undefined,
        timezone,
        curriculum_id: data.curriculum_id,
        captcha_token: captchaToken,
      });
      setSentTo(data.email);
    } catch (err: unknown) {
      setSubmitError(signupErrorMessage(err));
      // The token was spent on this attempt; the next one needs a fresh solve.
      setCaptchaResetKey((k) => k + 1);
    }
  };

  return (
    <Card>
      {submitError && (
        <div
          role="alert"
          className="mb-4 px-3 py-2 bg-red-50 border border-red-100 rounded-lg text-sm text-red-600"
        >
          {submitError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <fieldset className="mb-5">
          <legend className={LABEL_CLASS}>Who is signing up?</legend>
          <div className="grid grid-cols-2 gap-2">
            {KIND_OPTIONS.map((option) => (
              <label
                key={option.value}
                className="flex cursor-pointer flex-col rounded-lg border border-gray-200 p-3 has-[:checked]:border-brand-gold has-[:checked]:bg-brand-gold-light has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-primary"
              >
                <input
                  type="radio"
                  value={option.value}
                  {...register("kind")}
                  className="sr-only"
                />
                <span className="text-sm font-semibold text-gray-900">
                  {option.label}
                </span>
                <span className="text-xs text-gray-500">{option.hint}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="mb-4 grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="first_name" className={LABEL_CLASS}>
              First name
            </label>
            <input
              id="first_name"
              autoComplete="given-name"
              {...register("first_name")}
              className={INPUT_CLASS}
            />
            {errors.first_name && (
              <p className="mt-1 text-xs text-red-500">
                {errors.first_name.message}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="last_name" className={LABEL_CLASS}>
              Last name
            </label>
            <input
              id="last_name"
              autoComplete="family-name"
              {...register("last_name")}
              className={INPUT_CLASS}
            />
            {errors.last_name && (
              <p className="mt-1 text-xs text-red-500">
                {errors.last_name.message}
              </p>
            )}
          </div>
        </div>

        <div className="mb-4">
          <label htmlFor="email" className={LABEL_CLASS}>
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            {...register("email")}
            className={INPUT_CLASS}
          />
          {errors.email && (
            <p className="mt-1 text-xs text-red-500">{errors.email.message}</p>
          )}
        </div>

        <div className="mb-4 grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="country" className={LABEL_CLASS}>
              Country
            </label>
            <input
              id="country"
              autoComplete="country-name"
              {...register("country")}
              className={INPUT_CLASS}
            />
            {errors.country && (
              <p className="mt-1 text-xs text-red-500">
                {errors.country.message}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="city" className={LABEL_CLASS}>
              City <span className="font-normal text-gray-400">(optional)</span>
            </label>
            <input
              id="city"
              autoComplete="address-level2"
              {...register("city")}
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div className="mb-1">
          <label htmlFor="curriculum_id" className={LABEL_CLASS}>
            Curriculum
          </label>
          {curricula.isLoading ? (
            <div
              className="h-[38px] animate-pulse rounded-lg bg-brand-border"
              aria-label="Loading curricula"
            />
          ) : (
            <select
              id="curriculum_id"
              {...register("curriculum_id")}
              className={INPUT_CLASS}
            >
              <option value="">Choose a curriculum</option>
              {curricula.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          {errors.curriculum_id && (
            <p className="mt-1 text-xs text-red-500">
              {errors.curriculum_id.message}
            </p>
          )}
        </div>
        <p className="mb-5 text-xs text-gray-500">Time zone: {timezone}</p>

        <div className="mb-5">
          <TurnstileWidget
            siteKey={TURNSTILE_SITE_KEY}
            resetKey={captchaResetKey}
            onToken={setCaptchaToken}
            onError={() => setCaptchaFailed(true)}
          />
          {captchaFailed && (
            <p className="mt-1 text-xs text-red-500">
              The security check could not load. Refresh the page to try again.
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={!captchaToken || isSubmitting}
          className="w-full bg-brand-gold hover:bg-brand-gold-dark disabled:opacity-50 text-white font-medium py-2.5 px-4 rounded-lg text-sm transition-colors"
        >
          {isSubmitting ? "Creating account…" : "Create account"}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-gray-500">
        Already have an account?{" "}
        <Link
          to="/login"
          className="font-semibold text-brand-ink underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2"
        >
          Sign in
        </Link>
      </p>
    </Card>
  );
}
