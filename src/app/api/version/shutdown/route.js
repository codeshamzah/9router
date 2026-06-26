import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { killAppProcesses } from "@/lib/appUpdater";
import { verifyDashboardAuthToken } from "@/lib/auth/dashboardSession";

// Shutdown app to release file locks for manual update
export async function POST() {
  const token = cookies().get("auth_token")?.value;
  if (!(await verifyDashboardAuthToken(token))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await killAppProcesses();
  } catch { /* best effort */ }

  const response = NextResponse.json({ success: true, message: "Shutting down for manual update..." });

  setTimeout(() => process.exit(0), 500);

  return response;
}
