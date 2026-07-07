import { NextResponse } from "next/server";

import {
  createAdminClient,
  localDevelopmentUser,
} from "@/utils/supabase/admin";
import { createClient } from "@/utils/supabase/server";

export async function POST() {
  if (
    process.env.NODE_ENV === "production" ||
    process.env.DEMO_MODE !== "false"
  ) {
    return NextResponse.json({ error: "Development sessions are disabled" }, { status: 404 });
  }

  const admin = createAdminClient();
  const email = localDevelopmentUser.email;
  const password = localDevelopmentUser.password();
  const { data: listed, error: listError } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 100,
  });
  if (listError) {
    return NextResponse.json({ error: listError.message }, { status: 500 });
  }

  let user = listed.users.find((candidate) => candidate.email === email);
  if (!user) {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: "Local Developer" },
    });
    if (error || !data.user) {
      return NextResponse.json(
        { error: error?.message ?? "Could not create the development user" },
        { status: 500 },
      );
    }
    user = data.user;
  } else {
    const { error } = await admin.auth.admin.updateUserById(user.id, { password });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
  }

  const { data: existingMembership } = await admin
    .from("workspace_members")
    .select("workspace_id")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (!existingMembership) {
    const { data: workspace, error: workspaceError } = await admin
      .from("workspaces")
      .insert({ name: "Note Tool Workspace" })
      .select("id")
      .single();
    if (workspaceError) {
      return NextResponse.json({ error: workspaceError.message }, { status: 500 });
    }

    const { error: membershipError } = await admin.from("workspace_members").insert({
      workspace_id: workspace.id,
      user_id: user.id,
      role: "owner",
    });
    if (membershipError) {
      return NextResponse.json({ error: membershipError.message }, { status: 500 });
    }

    const { error: courseError } = await admin.from("courses").insert({
      workspace_id: workspace.id,
      title: "Deep Learning",
      code: "CS230",
      term: "Product Demo",
    });
    if (courseError) {
      return NextResponse.json({ error: courseError.message }, { status: 500 });
    }
  }

  const supabase = await createClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  if (signInError) {
    return NextResponse.json({ error: signInError.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
