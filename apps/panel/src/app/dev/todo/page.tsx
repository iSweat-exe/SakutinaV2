import type { Metadata } from "next";
import { Suspense } from "react";
import { getDevTodos } from "@/lib/panel-db/developer/developer";
import { DevPage, DevPageFallback } from "@/v2/dev-page";
import { TodoView } from "./todo-view";

export const metadata: Metadata = { title: "TODO · Developer" };

export default function TodoPage() {
  return (
    <Suspense fallback={<DevPageFallback />}>
      <DevPage ownHeader title="To-Do" description="Bugs to fix, ideas, and things to check before a release" load={getDevTodos}>
        {(todos) => <TodoView initial={todos} />}
      </DevPage>
    </Suspense>
  );
}
