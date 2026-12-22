import { useState } from "react";
import { Plus } from "lucide-react";
import { useAuth } from "@kaihle/auth";
import { useTeacherClasses } from "../../hooks/useTeacherClasses";
import { useWorkspace } from "../../hooks/useWorkspace";
import { WorkspaceCreateClassModal } from "../../components/workspace/WorkspaceCreateClassModal";
import { ClassCard, ClassCardSkeleton } from "../dashboard/ClassCard";

export function ClassesPage() {
  const { user } = useAuth();
  const schoolId = user?.school_id ?? null;
  const { data, isLoading } = useTeacherClasses(schoolId, true);
  // In a workspace the owner creates classes; in a school the school admin does.
  const { isOwner, learnerNoun } = useWorkspace();
  const [createOpen, setCreateOpen] = useState(false);

  const createButton = (
    <button
      type="button"
      onClick={() => setCreateOpen(true)}
      className="flex-shrink-0 inline-flex items-center gap-1.5 bg-brand-gold text-white rounded-full px-[18px] py-2 text-xs font-bold hover:bg-brand-gold-dark transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold focus-visible:ring-offset-2"
    >
      <Plus className="w-4 h-4" aria-hidden="true" />
      Create class
    </button>
  );

  return (
    <div className="p-6">
      <div className="flex items-center justify-between gap-4 mb-6">
        <h1 className="font-display font-bold text-2xl text-brand-ink">
          Classes
        </h1>
        {isOwner && data && data.length > 0 && createButton}
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <ClassCardSkeleton key={i} />
          ))}
        </div>
      ) : !data || data.length === 0 ? (
        <div className="bg-white rounded-2xl border border-brand-border p-12 text-center">
          <div className="text-4xl mb-3" role="img" aria-label="books">
            📚
          </div>
          <h3 className="font-display font-semibold text-brand-ink mb-1">
            No classes yet
          </h3>
          <p className="text-sm text-brand-muted">
            {isOwner
              ? "Create your first class to start setting assessments."
              : "Classes will appear here once your school admin creates them."}
          </p>
          {isOwner && (
            <div className="mt-6 flex justify-center">{createButton}</div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {data.map((cls) => (
            <ClassCard
              key={cls.id}
              classId={cls.id}
              className={cls.name}
              subjectName={cls.subjectName}
              gradeName={cls.gradeName}
              studentCount={cls.studentCount}
              avgMastery={cls.avgMastery}
            />
          ))}
        </div>
      )}

      {isOwner && (
        <WorkspaceCreateClassModal
          isOpen={createOpen}
          onClose={() => setCreateOpen(false)}
          learnerNoun={learnerNoun}
        />
      )}
    </div>
  );
}
