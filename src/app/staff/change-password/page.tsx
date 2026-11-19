import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth/guards";
import { StaffAuthShell } from "@/components/staff/chrome";
import { ChangePasswordForm } from "@/components/staff/change-password-form";

export const metadata: Metadata = {
  title: "Change your password",
  robots: { index: false, follow: false },
};

export default async function ChangePasswordPage() {
  // Passing this path stops `requireStaff` bouncing us back here in a loop
  // when the account is flagged `must_change_password`.
  const session = await requireStaff("/staff/change-password");
  const forced = session.user.mustChangePassword;

  return (
    <StaffAuthShell
      title={forced ? "Choose your password" : "Change your password"}
      lead={
        forced
          ? "Your account was set up with a temporary password. Choose your own before going any further."
          : undefined
      }
    >
      <ChangePasswordForm />
    </StaffAuthShell>
  );
}
