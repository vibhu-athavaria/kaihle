/**
 * Kaihle API client.
 * Re-exports the shared Axios instance from @kaihle/auth, plus typed React Query hooks
 * shared by more than one app.
 */
export { apiClient } from "@kaihle/auth";
export {
  useSchoolStudents,
  useSchoolUsers,
  useMySchoolCurricula,
  useGrades,
  useSubjects,
  useCreateUser,
  useCreateClass,
  type SchoolUser,
  type StudentListItem,
  type Grade,
  type Subject,
  type SchoolCurriculumItem,
  type UserDirectCreatePayload,
  type CreatedUser,
  type CreateClassPayload,
} from "./schoolOperations";
