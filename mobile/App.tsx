import { useEffect, useRef, useState } from "react";
import * as Linking from "expo-linking";
import * as Notifications from "expo-notifications";
import { StatusBar } from "expo-status-bar";
import { AuthProvider, useAuth } from "./src/context/auth-context";
import { LoadingScreen } from "./src/components/loading-screen";
import { LoginScreen } from "./src/screens/auth/login-screen";
import { AppShell } from "./src/screens/app-shell";
import {
  parseDeepLinkTarget,
  readNotificationLink,
  type DeepLinkTarget,
} from "./src/lib/deep-links";
import {
  registerMobilePushSubscription,
} from "./src/lib/push-notifications";

function AuthenticatedRoot() {
  const { session, authorizedFetch } = useAuth();
  const [deepLinkTarget, setDeepLinkTarget] = useState<DeepLinkTarget | null>(null);
  const registeredUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    let mounted = true;

    if (!session?.user?.id) {
      registeredUserIdRef.current = null;
      return;
    }

    if (registeredUserIdRef.current === session.user.id) {
      return;
    }

    (async () => {
      const result = await registerMobilePushSubscription(authorizedFetch);
      if (!mounted) return;

      if (result.status === "registered") {
        registeredUserIdRef.current = session.user.id;
      }
    })();

    return () => {
      mounted = false;
    };
  }, [authorizedFetch, session?.user?.id]);

  useEffect(() => {
    let mounted = true;

    const applyDeepLink = (url: string) => {
      const target = parseDeepLinkTarget(url);
      if (target && mounted) {
        setDeepLinkTarget(target);
      }
    };

    Linking.getInitialURL().then((url: string | null) => {
      if (url) applyDeepLink(url);
    });

    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (!response) return;
      const link = readNotificationLink(response);
      if (link) applyDeepLink(link);
    });

    const linkingSubscription = Linking.addEventListener("url", ({ url }: { url: string }) => {
      applyDeepLink(url);
    });

    const notificationSubscription =
      Notifications.addNotificationResponseReceivedListener((response) => {
        const link = readNotificationLink(response);
        if (link) {
          applyDeepLink(link);
        }
      });

    return () => {
      mounted = false;
      linkingSubscription.remove();
      notificationSubscription.remove();
    };
  }, []);

  return (
    <>
      <StatusBar style="dark" />
      <AppShell
        deepLinkTarget={deepLinkTarget}
        onDeepLinkConsumed={() => setDeepLinkTarget(null)}
      />
    </>
  );
}

function Root() {
  const { status } = useAuth();

  if (status === "bootstrapping") {
    return <LoadingScreen label="Restoring secure session..." />;
  }

  if (status === "unauthenticated") {
    return (
      <>
        <StatusBar style="dark" />
        <LoginScreen />
      </>
    );
  }

  return <AuthenticatedRoot />;
}

export default function App() {
  return (
    <AuthProvider>
      <Root />
    </AuthProvider>
  );
}
