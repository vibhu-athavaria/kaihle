import { useQueryClient } from "@tanstack/react-query";
import { CreateStudentModal } from "@kaihle/ui";
import { useCreateUser, useGrades } from "@kaihle/api-client";
import type { LearnerNoun } from "@kaihle/types";

interface WorkspaceCreateStudentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  learnerNoun: LearnerNoun;
}

// Supplies the workspace's data to the shared modal in @kaihle/ui (ADR-004). Only the
// workspace owner sees the entry point; the backend generates the student's username.
export function WorkspaceCreateStudentModal({
  open,
  onOpenChange,
  learnerNoun,
}: WorkspaceCreateStudentModalProps) {
  const queryClient = useQueryClient();
  const { data: grades = [] } = useGrades();
  const { mutateAsync: createUser, isPending } = useCreateUser();

  return (
    <CreateStudentModal
      variant="teacher"
      learnerNoun={learnerNoun}
      open={open}
      onOpenChange={onOpenChange}
      grades={grades}
      isSubmitting={isPending}
      onSubmit={async (payload) => {
        const created = await createUser(payload);
        // useCreateUser refreshes the school-admin lists; the teacher app has its own.
        await queryClient.invalidateQueries({
          queryKey: ["teacher", "students"],
        });
        return { username: created.username };
      }}
    />
  );
}
