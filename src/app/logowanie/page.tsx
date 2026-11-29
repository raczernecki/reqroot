import { Suspense } from "react";
import { LoginForm } from "./login-form";

// useSearchParams w kliencie wymaga granicy <Suspense> (inaczej cała strona staje się dynamiczna / błąd buildu).
export default function Page() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
