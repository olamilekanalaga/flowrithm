import "server-only";

const reviewBranch = "preview/revised-operations";
export const registrationReviewWorkspacePath = "/app/projects";

const registrationRoutes = new Set([
  "/register",
  "/login",
  "/forgot-password",
  "/app",
  "/app/billing",
  "/profile",
  "/manifest.webmanifest",
  registrationReviewWorkspacePath,
]);

export function isRegistrationReview() {
  if (process.env.VERCEL) {
    return process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === reviewBranch;
  }
  return process.env.FLOWGRITHM_GUIDED_REVIEW === "registration";
}

export function isRegistrationReviewRoute(pathname: string) {
  return registrationRoutes.has(pathname)
    || /^\/app\/projects\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\/manage$/.test(pathname);
}
