import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@kaihle/auth";
import { CreateClassModal } from "@kaihle/ui";
import {
  useCreateClass,
  useGrades,
  useMySchoolCurricula,
  useSchoolStudents,
  useSubjects,
} from "@kaihle/api-client";
import type { LearnerNoun } from "@kaihle/types";

interface WorkspaceCreateClassModalProps {
  isOpen: boolean;
  onClose: () => void;
  learnerNoun: LearnerNoun;
}

// Supplies the workspace's data to the shared modal in @kaihle/ui (ADR-004). The owner is
// the workspace's only teacher, so there is no teacher list to load. Owns the selected
// curriculum because the grade and subject lists are loaded for it.
export function WorkspaceCreateClassModal({
  isOpen,
  onClose,
  learnerNoun,
}: WorkspaceCreateClassModalProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [curriculumId, setCurriculumId] = useState("");

  const { data: curricula, isLoading: curriculaLoading } =
    useMySchoolCurricula();
  const { data: grades, isLoading: gradesLoading } = useGrades(
    curriculumId || undefined,
  );
  const { data: subjects } = useSubjects(curriculumId || undefined);
  const { data: students, isLoading: studentsLoading } = useSchoolStudents();
  const createClass = useCreateClass();

  return (
    <CreateClassModal
      variant="teacher"
      ownerTeacherId={user?.id ?? ""}
      learnerNoun={learnerNoun}
      isOpen={isOpen}
      onClose={onClose}
      onCreated={() => {
        // useCreateClass refreshes the school-admin list; the teacher app has its own.
        void queryClient.invalidateQueries({ queryKey: ["teacher"] });
      }}
      curricula={curricula}
      curriculaLoading={curriculaLoading}
      curriculumId={curriculumId}
      onCurriculumChange={setCurriculumId}
      grades={grades}
      gradesLoading={gradesLoading}
      subjects={subjects}
      students={students}
      studentsLoading={studentsLoading}
      onSubmit={async (payload) => {
        await createClass.mutateAsync(payload);
      }}
    />
  );
}
