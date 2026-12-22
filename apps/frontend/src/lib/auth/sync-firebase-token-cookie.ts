type FirebaseTokenUser = {
  getIdToken: () => Promise<string>;
};

export async function syncFirebaseTokenCookie(
  user: FirebaseTokenUser | null,
  setToken: (token: string | null) => void,
): Promise<void> {
  if (!user) {
    setToken(null);
    return;
  }

  try {
    setToken(await user.getIdToken());
  } catch (error) {
    console.error('Unable to refresh the Firebase token cookie', error);
  }
}
