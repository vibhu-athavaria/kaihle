import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@kaihle/auth";
import { PasswordSetupForm } from "@kaihle/ui";

const FALLBACK_ERROR = "Something went wrong. Please try again.";

// The API's `detail` says why (e.g. password already set); axios's own message does not.
function errorMessage(err: unknown): string {
  const detail = (err as { response?: { data?: { detail?: unknown } } })
    ?.response?.data?.detail;
  return typeof detail === "string" ? detail : FALLBACK_ERROR;
}

export function PasswordSetupPage() {
  const { setPassword } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (password: string) => {
    setIsLoading(true);
    setError(null);
    try {
      await setPassword(password);
      // setPassword() exchanges the scoped token for the full session in the token store
      navigate("/teacher/dashboard", { replace: true });
    } catch (err: unknown) {
      setError(errorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <PasswordSetupForm
      onSubmit={handleSubmit}
      isLoading={isLoading}
      error={error}
      logoLabel="Teacher Portal"
      buttonClassName="bg-brand-gold hover:bg-brand-gold-dark"
    />
  );
}
