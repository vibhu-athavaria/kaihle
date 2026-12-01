import json
from pathlib import Path

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = ""
    redis_url: str = ""
    jwt_secret_key: str = ""
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 7
    resend_api_key: str = ""
    from_email: str = "no-reply@kaihle.com"
    openai_api_key: str = ""
    openrouter_api_key: str = ""
    anthropic_api_key: str = ""
    youtube_data_api_key: str = ""
    aws_access_key_id: str = ""
    aws_secret_access_key: str = ""
    aws_s3_bucket: str = "kaihle-assets"
    aws_region: str = "ap-southeast-1"
    celery_broker_url: str = ""
    celery_result_backend: str = ""
    environment: str = "development"
    log_level: str = "INFO"

    # Mastery model (MLH-T3). BOOTSTRAP DEFAULTS ONLY.
    #
    # These are the prior mastery_model.estimate() falls back to when no calibrated row
    # exists yet in mastery_priors for a subtopic — e.g. a fresh database before
    # scripts/calibrate_mastery_prior.py has ever run. In steady state, every active
    # subtopic has its own row in mastery_priors (always populated, resolved down to
    # GLOBAL when nothing more specific qualifies — see that table's docstring), and THAT
    # row's alpha/beta is what gap_service actually reads. These two settings are not the
    # single global prior; the hierarchical fit is.
    #
    # The values themselves are chosen ANALYTICALLY, not fitted, precisely because they
    # only matter before any fit has ever run:
    #
    #   prior mean 2/(2+3) = 0.4  — the Developing/Needs-Work boundary, the correct
    #                               neutral assumption for an unassessed student
    #   prior strength 2+3 = 5    — matches the intuition behind the retired
    #                               min(attempts/5, 1) confidence ramp
    #
    # Do not hand-tune these to "improve" a specific subject or subtopic — that is what
    # mastery_priors and its hierarchical backoff are for.
    mastery_prior_alpha: float = 2.0
    mastery_prior_beta: float = 3.0
    # Per-attempt recency weight. 1.0 pools all attempts equally, 0.0 keeps only the most
    # recent. 0.7 approximates the retired three-attempt 0.5/0.3/0.2 profile while
    # extending to any number of attempts.
    mastery_recency_decay: float = 0.7

    # LLM usage accounting (MLH-T2). Off by default so unit tests and offline scripts can
    # make LLM calls without a database.
    llm_usage_tracking_enabled: bool = False

    # Self-serve signup for teacher and family workspaces (POST /auth/signup/workspace).
    # Off by default: public signup must not go live before the children's-data (D2) and
    # billing (D8) tasks are done. When off, the endpoint returns 404.
    workspace_signup_enabled: bool = False
    # Abuse guards on that endpoint (plan slice S3c). Fixed-window counters in Redis: one per
    # client IP, one per email address. Over either limit the endpoint returns 429.
    signup_rate_limit_per_ip: int = Field(default=5, gt=0)
    signup_rate_limit_ip_window_seconds: int = Field(default=3600, gt=0)
    signup_rate_limit_per_email: int = Field(default=3, gt=0)
    signup_rate_limit_email_window_seconds: int = Field(default=86400, gt=0)
    # Per-IP limit on the public curriculum list the signup form loads (GET /auth/signup/curricula).
    # Generous: a real visitor loads it once or twice; this only stops a script hammering the DB.
    signup_curricula_rate_limit_per_ip: int = Field(default=60, gt=0)
    signup_curricula_rate_limit_window_seconds: int = Field(default=60, gt=0)
    # Cloudflare Turnstile secret, checked server-side on every signup. Required whenever
    # WORKSPACE_SIGNUP_ENABLED is true (see _validate_workspace_signup).
    turnstile_secret_key: str = ""
    turnstile_timeout_seconds: float = Field(default=5.0, gt=0)
    # How many reverse proxies in front of the app append to X-Forwarded-For. 0 = use the TCP
    # peer address. On Render set 1. Never trust the leftmost entry: the client writes it.
    trusted_proxy_hops: int = Field(default=0, ge=0)
    # Path to a JSON file mapping model string -> {"input_per_1k": float, "output_per_1k": float}.
    # The ONLY way a self-hosted endpoint gets a cost; LiteLLM has no prices for one. Empty by
    # default and never committed with contents — no model names live in this repo.
    llm_price_table_path: str = ""

    # LLM task routing — no defaults here; configure via environment variables
    llm_gap_classification_model: str = ""
    llm_gap_classification_api_base: str | None = None

    llm_study_plan_model: str = ""
    llm_study_plan_api_base: str | None = None

    llm_lesson_plan_model: str = ""
    llm_lesson_plan_api_base: str | None = None

    # Per-request timeout, in seconds, applied to every LiteLLM call in ai/providers/router.py.
    # LiteLLM's own default is 6000s with no retries, so an unset value lets a hung provider
    # stall the caller for ~100 minutes. For streaming calls it bounds the wait for the
    # response, not the total stream duration. On expiry the caller sees litellm.exceptions.Timeout.
    llm_request_timeout_seconds: float = Field(default=120.0, gt=0)

    llm_embeddings_model: str = "text-embedding-004"
    llm_embeddings_api_base: str | None = None
    # Requested output dimensionality. Must match the vector(N) columns on
    # subtopics.embedding and learning_objectives.embedding, or writes are rejected.
    # Models supporting Matryoshka truncation (the text-embedding-3 family) honour
    # this; for fixed-width models leave it unset and size the columns to the model.
    llm_embeddings_dimensions: int | None = 768

    llm_question_generation_model: str = ""
    llm_question_generation_api_base: str | None = None

    # Split from question_generation (2026-09-09) — study-plan/mastery-gap practice
    # quizzes are a different feature from question-bank generation, and sharing one
    # task key made them indistinguishable in cost reports and the LLM Logs viewer.
    # No hardcoded default: must be set explicitly, same as question_generation above.
    llm_quiz_generation_model: str = ""
    llm_quiz_generation_api_base: str | None = None

    # Adjudicates ambiguous curriculum-remap matches, where embedding similarity is
    # inconclusive and the decision needs the meaning of the objectives, not their
    # vector distance.
    llm_lo_matching_model: str = ""
    llm_lo_matching_api_base: str | None = None

    llm_question_quality_model: str = ""
    llm_question_quality_api_base: str | None = None

    # Used by KaihleAdmin content-seed endpoints (quiz + explanation regeneration)
    llm_content_seed_model: str = "openrouter/google/gemini-2.0-flash-001"
    llm_content_seed_api_base: str | None = None

    llm_student_pack_model: str = ""
    llm_student_pack_api_base: str | None = None

    llm_concept_guide_model: str = ""
    llm_concept_guide_api_base: str | None = None

    llm_explain_this_model: str = "openrouter/google/gemini-2.0-flash-001"
    llm_explain_this_api_base: str | None = None

    llm_mini_course_model: str = "openrouter/google/gemini-2.0-flash-001"
    llm_mini_course_api_base: str | None = None

    llm_transfer_question_model: str = "openrouter/google/gemini-2.0-flash-001"
    llm_transfer_question_api_base: str | None = None

    llm_grade_open_answer_model: str = "openrouter/google/gemini-2.0-flash-001"
    llm_grade_open_answer_api_base: str | None = None

    # Judge model for the offline DeepEval harness (backend/evals). Harness-only: the app never
    # calls it, so it is deliberately absent from _validate_llm_models. Empty means evals disabled.
    llm_eval_judge_model: str = ""
    llm_eval_judge_api_base: str | None = None
    # Production-output evaluation (MLH-T18): cost, in USD, charged against the monthly eval
    # budget for a judge call whose real cost is unknown (no price for the model). Unpriced is
    # never counted as free. The default is deliberately HIGH and conservative — set it from
    # your real judge cost in LLM Logs. Defined here; the budget guard that reads it lands later.
    eval_unpriced_call_cost_usd: float = Field(default=1.0, ge=0)
    # Directory holding the stored judge-rubric calibration results that production evaluation reads
    # (one <rubric_id>.json each). Default is the tracked app/ai/eval/calibration_data/ so it ships in the
    # image; the offline harness writes elsewhere (backend/evals/reports/calibration) and results reach
    # this directory only through the promotion command. A missing or empty directory means every rubric
    # is MISSING, so only deterministic checks run.
    eval_calibration_dir: Path = Path(__file__).resolve().parents[1] / "ai" / "eval" / "calibration_data"

    # Full-database export (POST /db-tools/export) dumps every table, including students' data.
    # Refused when ENVIRONMENT=production unless this is explicitly set true. Default OFF.
    db_export_allowed_in_production: bool = False

    # Notification recipients
    kaihle_admin_email: str = ""

    # Platform stats — overridable via environment variables
    platform_llm_provider: str = "openai"
    platform_runpod_status: str = "blocked"
    platform_trial_days: int = 14
    platform_trial_students_limit: int = 30
    platform_rate_limit_requests_per_minute: int = 100
    platform_rate_limit_concurrent_users: int = 50

    # Per-role frontend app URLs — used to build login/reset links in emails
    teacher_app_url: str = "http://localhost:3001"
    student_app_url: str = "http://localhost:3002"
    parent_app_url: str = "http://localhost:3003"
    school_admin_app_url: str = "http://localhost:3004"
    kaihle_admin_app_url: str = "http://localhost:3005"

    # Kaihle Admin impersonation ("log in as user")
    # Handoff token travels in a URL, so it is deliberately very short-lived and
    # single-use. The resulting session is bounded because impersonated sessions
    # are issued no refresh token — see AuthService.redeem_impersonation.
    impersonation_handoff_seconds: int = 60
    impersonation_session_minutes: int = 60

    @model_validator(mode="after")
    def _validate_llm_models(self) -> "Settings":
        """Fail fast if any task-critical LLM model is unconfigured outside test environments."""
        if self.environment not in ("staging", "production"):
            return self
        missing = [
            name
            for name, val in {
                "LLM_GAP_CLASSIFICATION_MODEL": self.llm_gap_classification_model,
                "LLM_STUDY_PLAN_MODEL": self.llm_study_plan_model,
                "LLM_LESSON_PLAN_MODEL": self.llm_lesson_plan_model,
                "LLM_STUDENT_PACK_MODEL": self.llm_student_pack_model,
                "LLM_QUESTION_QUALITY_MODEL": self.llm_question_quality_model,
                "KAIHLE_ADMIN_EMAIL": self.kaihle_admin_email,
            }.items()
            if not val
        ]
        if missing:
            raise ValueError(
                f"Required LLM model environment variables are not set: {', '.join(missing)}. "
                f"Configure them in your .env file or deployment environment."
            )
        return self

    @model_validator(mode="after")
    def _validate_workspace_signup(self) -> "Settings":
        """Fail fast if public signup is switched on without its CAPTCHA, in every environment."""
        if self.workspace_signup_enabled and not self.turnstile_secret_key:
            raise ValueError(
                "WORKSPACE_SIGNUP_ENABLED is true but TURNSTILE_SECRET_KEY is not set. "
                "For local development use Cloudflare's always-pass test secret."
            )
        return self

    @model_validator(mode="after")
    def _validate_production_app_urls(self) -> "Settings":
        """Fail fast at startup if any app URL still points to localhost in production."""
        if self.environment == "production":
            localhost_urls = [
                name
                for name, url in {
                    "TEACHER_APP_URL": self.teacher_app_url,
                    "STUDENT_APP_URL": self.student_app_url,
                    "PARENT_APP_URL": self.parent_app_url,
                    "SCHOOL_ADMIN_APP_URL": self.school_admin_app_url,
                    "KAIHLE_ADMIN_APP_URL": self.kaihle_admin_app_url,
                }.items()
                if "localhost" in url
            ]
            if localhost_urls:
                raise ValueError(
                    f"Production deployment has localhost app URLs — emails will contain broken links. "
                    f"Set these env vars to their public URLs: {', '.join(localhost_urls)}"
                )
        return self

    # CORS — stored as raw string, parsed at runtime via property
    # Set CORS_ORIGINS_RAW in Render as comma-separated:
    # https://teacher.kaihle.com,https://admin.kaihle.com,...
    cors_origins_raw: str = (
        "http://localhost:3001,http://localhost:3002,http://localhost:3003,http://localhost:3004,http://localhost:3005"
    )

    @property
    def cors_origins(self) -> list[str]:
        """Parse CORS origins from comma-separated string or JSON array."""
        v = self.cors_origins_raw.strip()
        if v.startswith("["):
            try:
                parsed = json.loads(v)
                if isinstance(parsed, list):
                    return [str(o).strip() for o in parsed]
            except json.JSONDecodeError:
                pass
        return [origin.strip() for origin in v.split(",") if origin.strip()]


settings = Settings()
