// Shared create-class form (ADR-004). Presentational: the caller supplies every list and the
// submit function, so this package stays free of data hooks. Grades and subjects depend on
// the chosen curriculum, so the caller owns `curriculumId` and refetches when it changes.
// variant="teacher" is the workspace owner in the teacher app: gold accents and no teacher
// picker, because the owner is the only teacher a workspace can have.
import {
  useState,
  useMemo,
  useCallback,
  useRef,
  useEffect,
  type FormEvent,
  type ReactNode,
} from "react";
import { Search } from "lucide-react";
import {
  ACADEMIC_YEAR_REGEX,
  currentAcademicYear,
  getLearnerTerms,
  type LearnerNoun,
} from "@kaihle/types";
import { Button } from "./Button";
import { Modal } from "./Modal";

export interface CreateClassCurriculumOption {
  curriculum_id: string;
  curriculum_name: string;
}

export interface CreateClassGradeOption {
  id: string;
  name: string;
  level: number;
}

export interface CreateClassSubjectOption {
  id: string;
  name: string;
}

export interface CreateClassTeacherOption {
  id: string;
  first_name: string;
  last_name: string;
}

export interface CreateClassStudentOption {
  id: string;
  first_name: string;
  last_name: string;
  /** Null for a username-only student (e.g. a workspace student, decision D3). */
  email: string | null;
  username: string | null;
  grade_level: number | null;
  class_count: number;
}

export interface CreateClassPayload {
  name: string;
  subject_id: string;
  grade_id: string;
  curriculum_id: string;
  teacher_id: string;
  academic_year: string;
  student_ids?: string[];
}

interface CreateClassModalBaseProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
  /** Curricula the school subscribes to. `undefined` while loading. */
  curricula: CreateClassCurriculumOption[] | undefined;
  curriculaLoading: boolean;
  /** The selected curriculum, owned by the caller so it can load grades and subjects for it. */
  curriculumId: string;
  onCurriculumChange: (curriculumId: string) => void;
  grades: CreateClassGradeOption[] | undefined;
  gradesLoading: boolean;
  subjects: CreateClassSubjectOption[] | undefined;
  students: CreateClassStudentOption[] | undefined;
  studentsLoading: boolean;
  /** Creates the class. Rejects on failure; an Error whose message contains "409" means a duplicate name. */
  onSubmit: (payload: CreateClassPayload) => Promise<void>;
  /** "child" in a family workspace; the default "student" everywhere else. */
  learnerNoun?: LearnerNoun;
}

/** Who teaches the class: picked from a list (school), or always the owner (workspace). */
type CreateClassTeacherChoice =
  | {
      variant?: "school-admin";
      teachers: CreateClassTeacherOption[] | undefined;
      teachersLoading: boolean;
      ownerTeacherId?: never;
    }
  | {
      variant: "teacher";
      /** The workspace owner's user id; sent as `teacher_id`. */
      ownerTeacherId: string;
      teachers?: never;
      teachersLoading?: never;
    };

export type CreateClassModalProps = CreateClassModalBaseProps &
  CreateClassTeacherChoice;

export type CreateClassModalVariant = "school-admin" | "teacher";

// Teacher role: gold actions, never green (DESIGN_SYSTEM §5).
const VARIANT_STYLES: Record<
  CreateClassModalVariant,
  {
    field: string;
    ring: string;
    chipSelected: string;
    chipIdle: string;
    rowChecked: string;
    rowIdle: string;
    checkbox: string;
    accentText: string;
    hint: string;
    submit: string;
  }
> = {
  "school-admin": {
    field: "focus:ring-brand-primary/30 focus:border-brand-primary",
    ring: "focus-visible:ring-brand-primary",
    chipSelected: "bg-brand-primary text-white",
    chipIdle:
      "border border-role-school-border text-brand-body hover:border-brand-primary hover:text-brand-primary",
    rowChecked: "bg-brand-green-light border-brand-primary",
    rowIdle: "border-role-school-border hover:border-brand-primary/50",
    checkbox: "text-brand-primary focus:ring-brand-primary",
    accentText: "text-brand-primary",
    hint: "text-brand-primary bg-brand-green-light",
    submit: "",
  },
  teacher: {
    field: "focus:ring-brand-gold/30 focus:border-brand-gold",
    ring: "focus-visible:ring-brand-gold",
    chipSelected: "bg-brand-gold text-white",
    chipIdle:
      "border border-brand-border text-brand-body hover:border-brand-gold hover:text-brand-gold-dark",
    rowChecked: "bg-brand-gold-light border-brand-gold",
    rowIdle: "border-brand-border hover:border-brand-gold/50",
    checkbox: "text-brand-gold focus:ring-brand-gold",
    accentText: "text-brand-gold-dark",
    hint: "text-brand-gold-dark bg-brand-gold-light",
    submit: "bg-brand-gold hover:bg-brand-gold-dark",
  },
};

function SelectField({
  id,
  label,
  value,
  onChange,
  disabled,
  children,
  error,
  hint,
  fieldClass,
  hintClass,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  children: ReactNode;
  error?: string;
  hint?: string;
  fieldClass: string;
  hintClass: string;
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="block text-sm font-semibold text-brand-ink mb-1.5"
      >
        {label}
        {hint && (
          <span
            className={`ml-2 text-[10px] font-medium normal-case tracking-normal px-1.5 py-0.5 rounded-full ${hintClass}`}
          >
            {hint}
          </span>
        )}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className={`w-full px-4 py-2.5 rounded-xl border border-brand-border bg-white text-brand-ink font-sans text-sm focus:outline-none focus:ring-2 ${fieldClass} disabled:opacity-60`}
      >
        {children}
      </select>
      {error && <p className="mt-1 text-xs text-brand-red">{error}</p>}
    </div>
  );
}

export function CreateClassModal(props: CreateClassModalProps) {
  const {
    isOpen,
    onClose,
    onCreated,
    curricula: subscribedCurricula,
    curriculaLoading,
    curriculumId,
    onCurriculumChange,
    grades,
    gradesLoading,
    subjects: allSubjects,
    students: allStudents,
    studentsLoading,
    onSubmit,
  } = props;
  const isTeacher = props.variant === "teacher";
  const terms = getLearnerTerms(props.learnerNoun);
  const styles = VARIANT_STYLES[props.variant ?? "school-admin"];

  // Form fields
  const [name, setName] = useState("");
  const [gradeId, setGradeId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  // Picked from the list in a school; ignored in a workspace (see classTeacherId).
  const [teacherId, setTeacherId] = useState("");
  const classTeacherId = isTeacher ? props.ownerTeacherId : teacherId;
  const [academicYear, setAcademicYear] = useState(currentAcademicYear);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Student picker
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(
    new Set(),
  );
  const [studentSearch, setStudentSearch] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  // ── Derived grade level (to filter students) ────────────────────────────────

  const selectedGrade = useMemo(() => {
    if (!gradeId || !grades) return null;
    return grades.find((g) => g.id === gradeId) ?? null;
  }, [gradeId, grades]);

  const selectedGradeLevel = selectedGrade?.level ?? null;

  const gradeStudents = useMemo<CreateClassStudentOption[]>(() => {
    if (!allStudents) return [];
    if (selectedGradeLevel === null) return [];
    return allStudents.filter((s) => s.grade_level === selectedGradeLevel);
  }, [allStudents, selectedGradeLevel]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.toLowerCase();
    if (!q) return gradeStudents;
    return gradeStudents.filter(
      (s) =>
        `${s.first_name} ${s.last_name}`.toLowerCase().includes(q) ||
        (s.email ?? "").toLowerCase().includes(q),
    );
  }, [gradeStudents, studentSearch]);

  const allSelected =
    filteredStudents.length > 0 &&
    filteredStudents.every((s) => selectedStudentIds.has(s.id));
  const someSelected =
    filteredStudents.some((s) => selectedStudentIds.has(s.id)) && !allSelected;

  const selectAllRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected;
    }
  }, [someSelected]);

  // ── Handlers ────────────────────────────────────────────────────────────────

  const reset = useCallback(() => {
    setName("");
    onCurriculumChange("");
    setGradeId("");
    setSubjectId("");
    setTeacherId("");
    setAcademicYear(currentAcademicYear());
    setErrors({});
    setSelectedStudentIds(new Set());
    setStudentSearch("");
    setSubmitting(false);
    setSubmitError("");
  }, [onCurriculumChange]);

  function handleClose() {
    reset();
    onClose();
  }

  function toggleStudent(id: string) {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    if (allSelected) {
      setSelectedStudentIds((prev) => {
        const next = new Set(prev);
        filteredStudents.forEach((s) => next.delete(s.id));
        return next;
      });
    } else {
      setSelectedStudentIds((prev) => {
        const next = new Set(prev);
        filteredStudents.forEach((s) => next.add(s.id));
        return next;
      });
    }
  }

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = "Class name is required";
    if (!gradeId) errs.grade = "Grade is required";
    if (!curriculumId) errs.curriculum = "Curriculum is required";
    if (!subjectId) errs.subject = "Subject is required";
    if (!classTeacherId) errs.teacher = "Teacher is required";
    if (!ACADEMIC_YEAR_REGEX.test(academicYear))
      errs.academicYear = "Format: YYYY-YYYY";
    setErrors(errs);
    // A workspace owner has no teacher field to show the error under. The owner id is
    // only empty while the signed-in user is still loading.
    if (isTeacher && errs.teacher) {
      setSubmitError("Your account is still loading. Try again in a moment.");
    }
    return Object.keys(errs).length === 0;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!validate() || submitting) return;
    setSubmitError("");
    setSubmitting(true);
    try {
      await onSubmit({
        name: name.trim(),
        subject_id: subjectId,
        grade_id: gradeId,
        curriculum_id: curriculumId,
        teacher_id: classTeacherId,
        academic_year: academicYear,
        student_ids:
          selectedStudentIds.size > 0
            ? Array.from(selectedStudentIds)
            : undefined,
      });
      reset();
      onCreated();
      onClose();
    } catch (err: unknown) {
      const message =
        err instanceof Error && err.message.includes("409")
          ? "A class with this name already exists for this school year."
          : "Something went wrong. Please try again.";
      setSubmitError(message);
    } finally {
      setSubmitting(false);
    }
  }

  const noCurricula =
    !curriculaLoading &&
    subscribedCurricula !== undefined &&
    subscribedCurricula.length === 0;

  return (
    <Modal
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) handleClose();
      }}
      title="Create a New Class"
      maxWidth="lg"
    >
      {noCurricula ? (
        <div className="py-8 text-center space-y-3">
          <p className="text-sm font-semibold text-brand-ink">
            No curricula assigned to this school yet.
          </p>
          <p className="text-xs text-brand-body">
            Contact your Kaihle administrator to assign a curriculum before
            creating classes.
          </p>
          <Button
            type="button"
            variant="secondary"
            onClick={handleClose}
            className="mt-4"
          >
            Close
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-5">
          {/* Row 1: Class name + Curriculum */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="className"
                className="block text-sm font-semibold text-brand-ink mb-1.5"
              >
                Class name <span className="text-brand-red">*</span>
              </label>
              <input
                id="className"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value.slice(0, 100))}
                placeholder="e.g. Maths 9B"
                className={`w-full px-4 py-2.5 rounded-xl border border-brand-border bg-white text-brand-ink font-sans text-sm focus:outline-none focus:ring-2 ${styles.field}`}
              />
              {errors.name && (
                <p className="mt-1 text-xs text-brand-red">{errors.name}</p>
              )}
            </div>

            <SelectField
              id="curriculum"
              label="Curriculum *"
              value={curriculumId}
              onChange={(v) => {
                onCurriculumChange(v);
                setGradeId("");
                setSubjectId("");
                setSelectedStudentIds(new Set());
              }}
              disabled={curriculaLoading}
              error={errors.curriculum}
              fieldClass={styles.field}
              hintClass={styles.hint}
            >
              <option value="">
                {curriculaLoading ? "Loading…" : "Select curriculum"}
              </option>
              {subscribedCurricula?.map((c) => (
                <option key={c.curriculum_id} value={c.curriculum_id}>
                  {c.curriculum_name}
                </option>
              ))}
            </SelectField>
          </div>

          {/* Row 2: Grade + Subject */}
          <div className="grid grid-cols-2 gap-4">
            <SelectField
              id="grade"
              label="Grade *"
              value={gradeId}
              onChange={(v) => {
                setGradeId(v);
                setSubjectId("");
                setSelectedStudentIds(new Set());
              }}
              disabled={!curriculumId || gradesLoading}
              error={errors.grade}
              fieldClass={styles.field}
              hintClass={styles.hint}
              hint={gradeId ? `loads ${terms.many} below` : undefined}
            >
              <option value="">
                {!curriculumId
                  ? "Select curriculum first"
                  : gradesLoading
                    ? "Loading…"
                    : "Select grade"}
              </option>
              {grades?.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </SelectField>

            <div>
              <label className="block text-sm font-semibold text-brand-ink mb-1.5">
                Subject <span className="text-brand-red">*</span>
              </label>
              <div className="flex flex-wrap gap-2 min-h-[42px] items-center">
                {allSubjects?.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSubjectId(s.id)}
                    className={[
                      "px-3 py-1.5 rounded-full text-xs font-semibold font-sans transition-all",
                      `focus-visible:outline-none focus-visible:ring-2 ${styles.ring} focus-visible:ring-offset-2`,
                      subjectId === s.id
                        ? styles.chipSelected
                        : styles.chipIdle,
                    ].join(" ")}
                  >
                    {s.name}
                  </button>
                ))}
                {!allSubjects?.length && (
                  <span className="text-sm text-brand-muted">
                    {curriculumId
                      ? "No subjects for this curriculum"
                      : "Select curriculum first"}
                  </span>
                )}
              </div>
              {errors.subject && (
                <p className="mt-1 text-xs text-brand-red">{errors.subject}</p>
              )}
            </div>
          </div>

          {/* Row 3: Teacher + Academic Year. A workspace owner teaches every class. */}
          <div className="grid grid-cols-2 gap-4">
            {!isTeacher && (
              <SelectField
                id="teacher"
                label="Teacher *"
                value={teacherId}
                onChange={setTeacherId}
                disabled={props.teachersLoading}
                error={errors.teacher}
                fieldClass={styles.field}
                hintClass={styles.hint}
              >
                <option value="">
                  {props.teachersLoading ? "Loading…" : "Select teacher"}
                </option>
                {props.teachers?.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.first_name} {t.last_name}
                  </option>
                ))}
              </SelectField>
            )}

            <div>
              <label
                htmlFor="academicYear"
                className="block text-sm font-semibold text-brand-ink mb-1.5"
              >
                Academic Year
              </label>
              <input
                id="academicYear"
                type="text"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                pattern="^\d{4}-\d{4}$"
                className={`w-full px-4 py-2.5 rounded-xl border border-brand-border bg-white text-brand-ink font-sans text-sm focus:outline-none focus:ring-2 ${styles.field}`}
              />
              {errors.academicYear && (
                <p className="mt-1 text-xs text-brand-red">
                  {errors.academicYear}
                </p>
              )}
            </div>
          </div>

          {/* Student picker — only shown once a grade is selected */}
          {gradeId && (
            <div className="border border-role-school-border rounded-xl overflow-hidden">
              {/* Header */}
              <div className="flex items-center justify-between px-4 py-3 bg-gray-50 border-b border-role-school-border">
                <p className="text-xs font-bold text-role-school-muted uppercase tracking-wider">
                  {selectedGrade !== null
                    ? `${selectedGrade.name} ${terms.Many}`
                    : terms.Many}
                  {gradeStudents.length > 0 && (
                    <span className="ml-2 font-medium normal-case tracking-normal text-gray-400">
                      — {gradeStudents.length} available
                    </span>
                  )}
                </p>
                {selectedStudentIds.size > 0 && (
                  <span
                    className={`text-xs font-semibold ${styles.accentText}`}
                  >
                    {selectedStudentIds.size} selected
                  </span>
                )}
              </div>

              <div className="p-3 space-y-3">
                {/* Search */}
                <div className="relative">
                  <Search
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    placeholder={`Search ${terms.many}…`}
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    className={`w-full pl-9 pr-4 py-2 rounded-lg border border-brand-border bg-white text-brand-ink font-sans text-sm focus:outline-none focus:ring-2 ${styles.field}`}
                  />
                </div>

                {/* Select all */}
                {filteredStudents.length > 0 && (
                  <label className="flex items-center gap-2 cursor-pointer select-none px-1">
                    <input
                      ref={selectAllRef}
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      aria-label={`Select all ${filteredStudents.length} ${terms.many}`}
                      className={`w-4 h-4 rounded border-brand-border ${styles.checkbox}`}
                    />
                    <span className="text-xs font-semibold text-brand-ink">
                      Select all ({filteredStudents.length})
                    </span>
                  </label>
                )}

                {/* Student list */}
                <div className="space-y-1.5 max-h-52 overflow-y-auto">
                  {studentsLoading && (
                    <div className="space-y-2 p-1">
                      {[1, 2, 3].map((i) => (
                        <div
                          key={i}
                          className="h-10 rounded-lg bg-gray-100 animate-pulse"
                        />
                      ))}
                    </div>
                  )}

                  {!studentsLoading && gradeStudents.length === 0 && (
                    <p className="text-center py-6 text-xs text-brand-muted">
                      No {terms.many} at this grade level yet.
                    </p>
                  )}

                  {!studentsLoading &&
                    gradeStudents.length > 0 &&
                    filteredStudents.length === 0 && (
                      <p className="text-center py-4 text-xs text-brand-muted">
                        No {terms.many} match your search.
                      </p>
                    )}

                  {filteredStudents.map((s) => {
                    const checked = selectedStudentIds.has(s.id);
                    const inAnotherClass = s.class_count > 0;

                    return (
                      <label
                        key={s.id}
                        className={[
                          "flex items-center gap-3 px-3 py-2.5 rounded-lg border cursor-pointer transition-all",
                          checked ? styles.rowChecked : styles.rowIdle,
                        ].join(" ")}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleStudent(s.id)}
                          className={`w-4 h-4 rounded border-brand-border ${styles.checkbox}`}
                        />
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-sm text-brand-ink truncate">
                            {s.first_name} {s.last_name}
                          </p>
                          <p className="text-xs text-brand-muted truncate">
                            {s.email ?? s.username}
                          </p>
                        </div>
                        {inAnotherClass && (
                          <span className="flex-shrink-0 text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5">
                            In another class
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {submitError && (
            <div className="text-xs text-brand-red bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {submitError}
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-3 pt-1">
            <Button
              type="button"
              variant="secondary"
              onClick={handleClose}
              disabled={submitting}
              className="flex-1"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              disabled={submitting}
              className={`flex-1 ${styles.submit}`.trim()}
            >
              {selectedStudentIds.size > 0
                ? `Create Class (${selectedStudentIds.size} students)`
                : "Create Class"}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
