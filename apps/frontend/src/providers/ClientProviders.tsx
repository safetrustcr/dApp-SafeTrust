"use client";

import { useEffect } from "react";
import { onIdTokenChanged } from "firebase/auth";

import { ApolloProviderWrapper } from "@/providers/ApolloProviderWrapper";
import { PollarProvider } from "@/components/auth/pollar/PollarProvider";
import { usePollarWalletSync } from "@/components/auth/pollar/usePollarWalletSync";
import { useHotelAccountSync } from "@/lib/auth/use-hotel-account-sync";
import { syncFirebaseTokenCookie } from "@/lib/auth/sync-firebase-token-cookie";
import { auth } from "@/lib/firebase";
import { useGlobalAuthenticationStore } from "@/core/store/data";

function SessionSync({ children }: { children: React.ReactNode }) {
  usePollarWalletSync();
  useHotelAccountSync();

  useEffect(() => {
    let revision = 0;
    return onIdTokenChanged(auth, (user) => {
      const currentRevision = ++revision;
      void syncFirebaseTokenCookie(user, (token) => {
        if (currentRevision === revision) {
          useGlobalAuthenticationStore.getState().setToken(token);
        }
      });
    });
  }, []);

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
