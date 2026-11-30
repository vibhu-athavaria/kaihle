import { useState } from "react";
import { CreateClassModal as SharedCreateClassModal } from "@kaihle/ui";
import { UserRole } from "@kaihle/types";
import {
  useMySchoolCurricula,
  useGrades,
  useSubjects,
  useSchoolUsers,
  useSchoolStudents,
  useCreateClass,
} from "../hooks/useSchoolAdmin";

interface CreateClassModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
}

// Supplies the school's data to the shared modal in @kaihle/ui (ADR-004). Owns the selected
// curriculum because the grade and subject lists are loaded for it.
export function CreateClassModal({
  isOpen,
  onClose,
  onCreated,
}: CreateClassModalProps) {
  const [curriculumId, setCurriculumId] = useState("");

  const { data: curricula, isLoading: curriculaLoading } =
    useMySchoolCurricula();
  const { data: grades, isLoading: gradesLoading } = useGrades(
    curriculumId || undefined,
  );
  const { data: subjects } = useSubjects(curriculumId || undefined);
  const { data: teachers, isLoading: teachersLoading } = useSchoolUsers(
    UserRole.TEACHER,
  );
  const { data: students, isLoading: studentsLoading } = useSchoolStudents();
  const createClass = useCreateClass();

  return (
    <SharedCreateClassModal
      isOpen={isOpen}
      onClose={onClose}
      onCreated={onCreated}
      curricula={curricula}
      curriculaLoading={curriculaLoading}
      curriculumId={curriculumId}
      onCurriculumChange={setCurriculumId}
      grades={grades}
      gradesLoading={gradesLoading}
      subjects={subjects}
      teachers={teachers}
      teachersLoading={teachersLoading}
      students={students}
      studentsLoading={studentsLoading}
      onSubmit={async (payload) => {
        await createClass.mutateAsync(payload);
      }}
    />
  );
}
