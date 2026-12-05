import { useState, useMemo } from "react";
import {
  useTeacherStudents,
  TeacherStudent,
} from "../hooks/useTeacherStudents";
import { Plus } from "lucide-react";
import { StudentListTable } from "../components/students/StudentListTable";
import { WorkspaceCreateStudentModal } from "../components/workspace/WorkspaceCreateStudentModal";
import { useWorkspace } from "../hooks/useWorkspace";
import { useAuth } from "@kaihle/auth";
import { getLearnerTerms } from "@kaihle/types";

export function MyStudentsPage() {
  const { user } = useAuth();
  const schoolId = user?.school_id || null;
  const { data: teacherStudents, isLoading: studentsLoading } =
    useTeacherStudents(schoolId);

  const [filterClassId, setFilterClassId] = useState<string | null>(null);
  // In a workspace the owner adds students; in a school the school admin does.
  const { isOwner, learnerNoun } = useWorkspace();
  const terms = getLearnerTerms(learnerNoun);
  const [addOpen, setAddOpen] = useState(false);

  const allClassIds = useMemo(() => {
    if (!teacherStudents) return [];
    return [...new Set(teacherStudents.flatMap((s) => s.class_ids))];
  }, [teacherStudents]);

  const classIdNameMap = useMemo(() => {
    if (!teacherStudents) return new Map<string, string>();
    const map = new Map<string, string>();
    for (const student of teacherStudents) {
      for (let i = 0; i < student.class_ids.length; i++) {
        map.set(student.class_ids[i], student.class_names[i]);
      }
    }
    return map;
  }, [teacherStudents]);

  const allStudents = useMemo(() => {
    if (!teacherStudents) return [];
    return teacherStudents.map((s: TeacherStudent) => ({
      id: s.id,
      name: `${s.first_name} ${s.last_name}`.trim(),
      // Username-based students have no email — show the username instead.
      email: s.email ?? s.username ?? "",
      gradeName: s.grade_name ?? null,
      classIds: s.class_ids,
      classNames: s.class_names,
    }));
  }, [teacherStudents]);

  const filteredStudents = useMemo(() => {
    if (filterClassId === null) return allStudents;
    return allStudents.filter((s) => s.classIds?.includes(filterClassId));
  }, [allStudents, filterClassId]);

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-2xl text-brand-ink">
            {terms.Many}
          </h1>
          <p className="text-sm text-brand-muted">
            {isOwner
              ? `${terms.Many} in your classes. A new ${terms.one} appears here once you add them to a class.`
              : "View student roster across all your classes"}
          </p>
        </div>
        {isOwner && (
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="flex-shrink-0 inline-flex items-center gap-1.5 bg-brand-gold text-white rounded-full px-[18px] py-2 text-xs font-bold hover:bg-brand-gold-dark transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold focus-visible:ring-offset-2"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add {terms.one}
          </button>
        )}
      </div>

      {allClassIds.length > 1 && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setFilterClassId(null)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
              filterClassId === null
                ? "bg-brand-gold text-white"
                : "bg-white border border-brand-border text-brand-muted hover:text-brand-ink"
            }`}
          >
            All ({allStudents.length})
          </button>
          {allClassIds.map((classId) => (
            <button
              key={classId}
              type="button"
              onClick={() => setFilterClassId(classId)}
              className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                filterClassId === classId
                  ? "bg-brand-gold text-white"
                  : "bg-white border border-brand-border text-brand-muted hover:text-brand-ink"
              }`}
            >
              {classIdNameMap.get(classId)}
            </button>
          ))}
        </div>
      )}

      <StudentListTable
        students={filteredStudents}
        isLoading={studentsLoading}
        learnerNoun={learnerNoun}
      />

      {isOwner && (
        <WorkspaceCreateStudentModal
          open={addOpen}
          onOpenChange={setAddOpen}
          learnerNoun={learnerNoun}
        />
      )}
    </div>
  );
}
