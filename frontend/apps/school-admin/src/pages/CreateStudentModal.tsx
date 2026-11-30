import { CreateStudentModal as SharedCreateStudentModal } from "@kaihle/ui";
import { useCreateUser, useGrades } from "../hooks/useSchoolAdmin";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

// Supplies the school's data to the shared modal in @kaihle/ui (ADR-004).
export default function CreateStudentModal({ open, onOpenChange }: Props) {
  const { data: grades = [] } = useGrades();
  const { mutateAsync: createUser, isPending } = useCreateUser();

  return (
    <SharedCreateStudentModal
      open={open}
      onOpenChange={onOpenChange}
      grades={grades}
      isSubmitting={isPending}
      onSubmit={async (payload) => {
        await createUser(payload);
      }}
    />
  );
}
