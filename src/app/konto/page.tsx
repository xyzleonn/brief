import { getSessionUser } from "@/lib/auth/session";
import { TokenAuthCard } from "@/components/token-auth-card";

export const dynamic = "force-dynamic";

export default async function KontoPage() {
  const user = await getSessionUser();

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] px-4 py-10"
    >
      <TokenAuthCard
        initialMode="create"
        currentUser={
          user
            ? {
                name: user.name,
                role: user.role,
              }
            : null
        }
      />
    </main>
  );
}
