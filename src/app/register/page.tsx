import { TokenAuthCard } from "@/components/token-auth-card";

export default function RegisterPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] px-4 py-10">
      <TokenAuthCard initialMode="create" />
    </div>
  );
}
