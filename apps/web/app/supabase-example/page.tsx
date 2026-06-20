import { createClient } from "@/utils/supabase/server";

type Todo = {
  id: string | number;
  name: string;
};

export default async function SupabaseExamplePage() {
  const supabase = await createClient();
  const { data: todos, error } = await supabase.from("todos").select("id, name");

  if (error) {
    return (
      <main>
        <h1>Supabase example</h1>
        <p>Unable to load todos: {error.message}</p>
      </main>
    );
  }

  return (
    <main>
      <h1>Supabase todos</h1>
      {todos?.length ? (
        <ul>
          {(todos as Todo[]).map((todo) => (
            <li key={todo.id}>{todo.name}</li>
          ))}
        </ul>
      ) : (
        <p>No todos yet.</p>
      )}
    </main>
  );
}
