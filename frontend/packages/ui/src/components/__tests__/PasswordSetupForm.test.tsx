import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { PasswordSetupForm } from "../PasswordSetupForm";

const submitName = "Set password & continue";

test("test_password_setup_form_when_no_button_class_then_uses_brand_primary", () => {
  render(<PasswordSetupForm onSubmit={jest.fn()} />);

  expect(screen.getByRole("button", { name: submitName })).toHaveClass(
    "bg-brand-primary",
  );
});

test("test_password_setup_form_when_button_class_given_then_replaces_default_colour", () => {
  render(
    <PasswordSetupForm
      onSubmit={jest.fn()}
      buttonClassName="bg-brand-gold hover:bg-brand-gold-dark"
    />,
  );

  const button = screen.getByRole("button", { name: submitName });
  expect(button).toHaveClass("bg-brand-gold");
  expect(button).not.toHaveClass("bg-brand-primary");
});
