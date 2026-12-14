export const PROFILE_SCOPE = "openid email profile";
export const YOUTUBE_READ_SCOPE = "https://www.googleapis.com/auth/youtube.readonly";

// Only pass these overrides when the user explicitly chooses library sync.
export const youtubeAuthorization = {
  scope: PROFILE_SCOPE + " " + YOUTUBE_READ_SCOPE,
  access_type: "offline",
  prompt: "select_account consent",
};
