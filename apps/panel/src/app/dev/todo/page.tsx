import type { Metadata } from "next";
import { DataUnavailable, DevPage } from "@/components/dev/dev-page";
import { TodoView } from "@/components/dev/todo-view";
import { getDevTodos } from "@/lib/panel-db/developer/developer";

export const metadata: Metadata = { title: "TODO · Developer" };

async function TodoData() {
  const todos = await getDevTodos().catch(() => null);

  if (!todos) {
    return <DataUnavailable />;
  }

  return <TodoView initial={todos} />;
}

export default function TodoPage() {
  return (
    <DevPage title="TODO">
      <TodoData />
    </DevPage>
  );
}
