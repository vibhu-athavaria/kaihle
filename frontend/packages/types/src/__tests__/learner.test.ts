import { getLearnerTerms, learnerNounFor } from "../learner";

describe("getLearnerTerms", () => {
  test("test_get_learner_terms_when_no_noun_then_student_words", () => {
    expect(getLearnerTerms()).toEqual({
      one: "student",
      many: "students",
      One: "Student",
      Many: "Students",
    });
  });

  test("test_get_learner_terms_when_child_then_irregular_plural", () => {
    expect(getLearnerTerms("child")).toEqual({
      one: "child",
      many: "children",
      One: "Child",
      Many: "Children",
    });
  });
});

describe("learnerNounFor", () => {
  test("test_learner_noun_for_when_family_workspace_then_child", () => {
    expect(learnerNounFor("FAMILY")).toBe("child");
  });

  test("test_learner_noun_for_when_teacher_workspace_or_school_then_student", () => {
    expect(learnerNounFor("TEACHER_WORKSPACE")).toBe("student");
    expect(learnerNounFor(null)).toBe("student");
    expect(learnerNounFor(undefined)).toBe("student");
  });
});
