"use client";

import { ApolloProviderWrapper } from "@/providers/ApolloProviderWrapper";
import { PollarProvider } from "@/components/auth/pollar/PollarProvider";
import { usePollarWalletSync } from "@/components/auth/pollar/usePollarWalletSync";
import { useHotelAccountSync } from "@/lib/auth/use-hotel-account-sync";

function SessionSync({ children }: { children: React.ReactNode }) {
  usePollarWalletSync();
  useHotelAccountSync();
  return <>{children}</>;
}

interface ClientProvidersProps {
  children: React.ReactNode;
}

export function ClientProviders({ children }: ClientProvidersProps) {
  return (
    <ApolloProviderWrapper>
      <PollarProvider>
        <SessionSync>
          {children}
        </SessionSync>
      </PollarProvider>
    </ApolloProviderWrapper>
  );
}
