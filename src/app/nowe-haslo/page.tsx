import { Suspense } from "react";
import { NewPasswordForm } from "./new-password-form";

export default function Page() {
  return (
    <Suspense>
      <NewPasswordForm />
    </Suspense>
  );
}
