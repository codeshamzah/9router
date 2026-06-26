import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { killAppProcesses, spawnUpdaterAndExit } from "@/lib/appUpdater";
import { verifyDashboardAuthToken } from "@/lib/auth/dashboardSession";

export async function POST() {
  const token = cookies().get("auth_token")?.value;
  if (!(await verifyDashboardAuthToken(token))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (process.env.NODE_ENV !== "production") {
    return NextResponse.json(
      { success: false, message: "Update is only available in production build (9router CLI)" },
      { status: 403 }
    );
  }

  try {
    // Kill sibling processes (cloudflared, MITM, stray next-server) to release file locks on Windows
    await killAppProcesses();
  } catch { /* best effort */ }

  // Schedule detached updater then exit current server process
  spawnUpdaterAndExit();

  return NextResponse.json({ success: true, message: "Updater started. This app will exit shortly." });
}
