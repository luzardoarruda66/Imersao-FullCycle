import type { Metadata } from "next";
import { Suspense } from "react";
import { ActivityPage } from "@/app/components/activity/activity-page";

export const metadata: Metadata = { title: "Atividade" };

export default function Page() {
  // A aba vem da URL, que só existe na requisição.
  return (
    <Suspense fallback={<div className="flex-1" aria-busy="true" />}>
      <ActivityPage />
    </Suspense>
  );
}
