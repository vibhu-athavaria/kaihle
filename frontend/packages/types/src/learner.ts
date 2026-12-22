// What the teacher app calls a learner. A family workspace (workspaces plan, D1) is run by a
// parent with role TEACHER, who sees "child" where a teacher sees "student". Only the
// wording changes: routes, roles and data stay the same.
export type LearnerNoun = "student" | "child";

export interface LearnerTerms {
  one: string;
  many: string;
  One: string;
  Many: string;
}

const TERMS: Record<LearnerNoun, LearnerTerms> = {
  student: {
    one: "student",
    many: "students",
    One: "Student",
    Many: "Students",
  },
  child: { one: "child", many: "children", One: "Child", Many: "Children" },
};

export function getLearnerTerms(noun: LearnerNoun = "student"): LearnerTerms {
  return TERMS[noun];
}

/** "child" in a family workspace, "student" everywhere else (real schools included). */
export function learnerNounFor(
  workspaceType: string | null | undefined,
): LearnerNoun {
  return workspaceType === "FAMILY" ? "child" : "student";
}
