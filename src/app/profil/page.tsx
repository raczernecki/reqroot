import { Suspense } from "react";
import { getCvInfo } from "@/lib/cv-repo";
import { requireUser } from "@/lib/session";
import { CvPanel } from "./cv-panel";

export default function Page() {
  return (
    <main className="mx-auto w-full max-w-3xl p-6 space-y-6">
      <h1 className="pt-6 text-3xl font-light tracking-tight">Twój <b className="font-bold">profil</b></h1>
      <Suspense fallback={<p>Wczytuję…</p>}>
        <Content />
      </Suspense>
    </main>
  );
}

async function Content() {
  const user = await requireUser();
  const cv = await getCvInfo(user.id);
  return (
    <>
      <p className="text-sm text-muted-foreground">Zalogowano jako {user.email}</p>
      <CvPanel
        cv={cv && { fileName: cv.fileName, sizeBytes: cv.sizeBytes, uploadedAt: cv.uploadedAt.toISOString(), preview: cv.text.slice(0, 1500), chars: cv.text.length }}
      />
    </>
  );
}
