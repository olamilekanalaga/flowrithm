import "server-only";

const reviewBranch = "preview/revised-operations";
export const registrationReviewLockedPath = "/review/locked";

const registrationRoutes = new Set([
  "/register",
  "/login",
  "/auth/confirm",
  "/forgot-password",
  "/reset-password",
  "/app",
  "/manifest.webmanifest",
  registrationReviewLockedPath,
]);

export function isRegistrationReview() {
  if (process.env.VERCEL) {
    return process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === reviewBranch;
  }
  return process.env.FLOWGRITHM_GUIDED_REVIEW === "registration";
}

export function isRegistrationReviewRoute(pathname: string) {
  return registrationRoutes.has(pathname);
}
