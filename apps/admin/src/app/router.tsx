import { Spinner } from "@nextcupfree/ui";
import { createBrowserRouter, type RouteObject } from "react-router";
import { AccountPage } from "../features/account/index.ts";
import { lazyAccrualControlPage } from "../features/accrual-control/index.ts";
import { lazyCameBackPage } from "../features/came-back/index.ts";
import { InvitePage, SignInPage, SignUpPage } from "../features/auth/index.ts";
import { RegistersPage } from "../features/registers/index.ts";
import { lazyFeedbackPage, lazyFeedbackStatsPage } from "../features/feedback/index.ts";
import { lazyPacksPage } from "../features/packs/index.ts";
import { lazyQuickStartPage } from "../features/quick-start/index.ts";
import { RegisterPage } from "../features/scan-feed/index.ts";
import { lazySocialCallbackPage } from "../features/social/index.ts";
import { lazyUnsubscribePage } from "../features/weekly-email/index.ts";
import { ErrorBoundary } from "./ErrorBoundary.tsx";
import { RedirectSignedIn, RequireOwner, RequireSession } from "./guards.tsx";
import { HomeRedirect } from "./HomeRedirect.tsx";
import { Layout } from "./Layout.tsx";
import { NotFound } from "./NotFound.tsx";

/**
 * All admin routes. Pages come from the slices' public `index.ts` only.
 * Owner pages are split out of the main bundle (`lazy`): a Cashier never needs them.
 */
export const routes: RouteObject[] = [
  {
    element: <Layout />,
    errorElement: <ErrorBoundary />,
    // Shown only when the app opens directly on a lazy page, until its code arrives.
    hydrateFallbackElement: <Spinner />,
    children: [
      // Handles its own redirect: an emailed link must be verified even when someone is signed in.
      { path: "sign-in", element: <SignInPage /> },
      { element: <RedirectSignedIn />, children: [{ path: "sign-up", element: <SignUpPage /> }] },
      { path: "invite/:token", element: <InvitePage /> },
      // Handles the session itself: a signed-out Owner signs in and comes back here.
      { path: "partners/accept", lazy: async () => ({ Component: (await import("../features/partners/index.ts")).AcceptInvitePage }) },
      // The link of a Weekly email: no session needed.
      { path: "unsubscribe", lazy: lazyUnsubscribePage },
      // Sign-in, sign-up and linking all come back here; the server knows which.
      { path: "social/:provider", lazy: lazySocialCallbackPage },
      {
        element: <RequireSession />,
        children: [
          { index: true, element: <HomeRedirect /> },
          { path: "registers", element: <RegistersPage /> },
          { path: "registers/:registerId", element: <RegisterPage /> },
          { path: "account", element: <AccountPage /> },
          { path: "operations", lazy: async () => ({ Component: (await import("../features/operations/index.ts")).OperationsPage }) },
          {
            element: <RequireOwner />,
            children: [
              { path: "quick-start", lazy: lazyQuickStartPage },
              { path: "setup", lazy: async () => ({ Component: (await import("../features/business/index.ts")).SetupPage }) },
              { path: "registers/:registerId/print", lazy: async () => ({ Component: (await import("../features/business/index.ts")).PrintPage }) },
              { path: "programs", lazy: async () => ({ Component: (await import("../features/programs/index.ts")).ProgramsPage }) },
              { path: "programs/new", lazy: async () => ({ Component: (await import("../features/programs/index.ts")).ProgramEditorPage }) },
              { path: "programs/:programId", lazy: async () => ({ Component: (await import("../features/programs/index.ts")).ProgramEditorPage }) },
              { path: "card-imports", lazy: async () => ({ Component: (await import("../features/card-imports/index.ts")).CardImportsPage }) },
              { path: "bag-codes", lazy: async () => ({ Component: (await import("../features/bag-codes/index.ts")).BagCodesPage }) },
              { path: "packs", lazy: lazyPacksPage },
              { path: "staff", lazy: async () => ({ Component: (await import("../features/staff/index.ts")).StaffPage }) },
              { path: "broadcasts", lazy: async () => ({ Component: (await import("../features/broadcasts/index.ts")).BroadcastsPage }) },
              { path: "broadcasts/new", lazy: async () => ({ Component: (await import("../features/broadcasts/index.ts")).BroadcastEditorPage }) },
              { path: "broadcasts/:broadcastId", lazy: async () => ({ Component: (await import("../features/broadcasts/index.ts")).BroadcastEditorPage }) },
              { path: "surveys", lazy: async () => ({ Component: (await import("../features/surveys/index.ts")).SurveysPage }) },
              { path: "surveys/new", lazy: async () => ({ Component: (await import("../features/surveys/index.ts")).SurveyEditorPage }) },
              { path: "surveys/:surveyId", lazy: async () => ({ Component: (await import("../features/surveys/index.ts")).SurveyEditorPage }) },
              { path: "surveys/:surveyId/results", lazy: async () => ({ Component: (await import("../features/surveys/index.ts")).SurveyResultsPage }) },
              { path: "partners", lazy: async () => ({ Component: (await import("../features/partners/index.ts")).PartnersPage }) },
              { path: "reports", lazy: async () => ({ Component: (await import("../features/reports/index.ts")).ReportsPage }) },
              { path: "reports/accruals", lazy: lazyAccrualControlPage },
              { path: "reports/came-back", lazy: lazyCameBackPage },
              { path: "reports/builder", lazy: async () => ({ Component: (await import("../features/reports/index.ts")).ReportBuilderPage }) },
              { path: "reports/builder/:reportId", lazy: async () => ({ Component: (await import("../features/reports/index.ts")).ReportBuilderPage }) },
              { path: "feedback", lazy: lazyFeedbackPage },
              { path: "feedback/stats", lazy: lazyFeedbackStatsPage },
              { path: "plan", lazy: async () => ({ Component: (await import("../features/plan/index.ts")).PlanPage }) },
              { path: "segments", lazy: async () => ({ Component: (await import("../features/segments/index.ts")).SegmentsPage }) },
              { path: "segments/new", lazy: async () => ({ Component: (await import("../features/segments/index.ts")).SegmentEditorPage }) },
              { path: "segments/:segmentId", lazy: async () => ({ Component: (await import("../features/segments/index.ts")).SegmentEditorPage }) },
            ],
          },
        ],
      },
      { path: "*", element: <NotFound /> },
    ],
  },
];

export function createAppRouter() {
  return createBrowserRouter(routes);
}

export type AppRouter = ReturnType<typeof createAppRouter>;
