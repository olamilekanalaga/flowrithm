# Figma implementation register

Approved visual source [Construction Operations — Master Design](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df).

The register matches all 120 desktop and mobile frame pairs to the frontend review surface. One responsive route serves both viewports. Routes shown here use fictional data and browser-local demonstration state. Coverage includes 67 route views, 44 shared states, 8 concept previews, and 1 partial design.

A **Route** has its own destination. A **Shared screen state** is shown within another page through a form submission, filter, record selection, or receipt of an action. **Concept preview** identifies a validation-labelled interface. **Partial** and **Not implemented** record the work remaining.

## Profile and onboarding refinement

[Profile desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=28-4278) · [Profile mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=28-4822) · [Invitation mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=28-3940) · [Document settings](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=28-3425)

| Interface | Frontend |
|---|---|
| Personal profile | Open the account icon from a workspace, or use `/demo/{role}/profile`. |
| Activity, submissions and approvals | `/demo/{role}/profile/activity`, `/demo/{role}/profile/submissions`, `/demo/{role}/profile/approvals` |
| Documents, settings and security | `/demo/{role}/profile/documents`, `/demo/{role}/profile/settings`, `/demo/{role}/profile/security` |
| Invitation registration | Account, personal details, employment and conditional placeholders follow the link created for the project. |
| Company document requirements and request review | `/demo/main-manager/settings` and the scoped approval queue. |

Dashboard captions now use functional labels in both layouts. Invitation status views require the applicant’s demo session or request continuation.

## 00 — Design System

The shared Flowgrithm shell, Inter typography, action pills, panels, data tables, inputs and responsive layout are implemented in `src/components` and `src/app/globals.css`. This foundation is outside the 120 screen pairs.

## 01 — Authentication and Registration

| Design screen | Figma | Review route | Implementation |
|---|---|---|---|
| Sign in | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-1811) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-2228) | `/access/login` | Route · Demo sign-in using the selected fictional identity. |
| Demo workspace launcher | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-1849) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-2264) | `/` | Route · Eight role entries with a shared demo scenario. |
| Register your company | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-1917) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-2329) | `/access/register` | Route · Start an independent fictional company session. |
| Company registered | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-1961) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-2370) | `/access/registered` | Shared screen state · Company registration redirects to this confirmation. |
| Join Northbank Works | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-1995) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-2403) | `/access/employee?project=project-northbank` | Route · Project-specific invitation and employee account entry. |
| Sign in to accept invitation | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-2042) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-2448) | `/access/employee-login?project=project-northbank` | Route · Sign-in entry for a known project invitation. |
| Request a project role | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-2079) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-2483) | `/access/role-request?project=project-northbank` | Shared screen state · Continue from the employee registration draft. |
| Awaiting approval | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-2121) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-2524) | `/access/pending?id=membership-jamie` | Route · Shows the current status from the manager’s persisted decision. |
| Project access approved | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-2158) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-2560) | `/access/approved?id=membership-riley` | Route · Open the approved role’s project workspace. |
| Project access declined | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-2195) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-2596) | `/access/rejected?id=membership-taylor` | Shared screen state · Decline the fictional request as a manager to see this status. |

## 02 — Company and Project Management

| Design screen | Figma | Review route | Implementation |
|---|---|---|---|
| Company workspace | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-6868) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-8124) | `/demo/main-manager/dashboard` | Route · Registered projects and operational overview. |
| Company workspace | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-6954) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-8207) | `/demo/main-manager/dashboard` | Shared screen state · Register a fictional company to start without projects. |
| Create your first project | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-6994) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-8244) | `/demo/main-manager/create-project` | Shared screen state · The same form serves the first and later projects. |
| Create project | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-7038) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-8284) | `/demo/main-manager/create-project` | Route · Create a project within the current company. |
| Activate project subscription | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-7082) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-8324) | `/demo/main-manager/subscriptions` | Shared screen state · Choose a created project with no subscription. |
| Company workspace | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-7137) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-8375) | `/demo/main-manager/dashboard` | Shared screen state · Shows the project after demo activation. |
| Activate project subscription | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-7203) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-8439) | `/demo/main-manager/subscriptions` | Route · Project subscription state changes persist in the demo. |
| Company workspace | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-7261) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-8493) | `/demo/main-manager/dashboard` | Shared screen state · Creating an additional project updates this same dashboard. |
| Northbank Works | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-7359) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-8589) | `/demo/main-manager/project?id=project-northbank` | Route · Northbank Works with its project records. |
| Site manager dashboard | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-7424) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-8652) | `/demo/site-manager/dashboard` | Route · Project-scoped site management, routing, and exception actions. |
| Mill Lane Depot | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-7579) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-8794) | `/demo/main-manager/project?id=project-mill-lane` | Route · Mill Lane Depot appears only when it exists in the selected scenario. |
| Employee registration link | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-7632) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-8845) | `/demo/main-manager/registration-link?id=project-northbank` | Route · Project-specific invitation. |
| Employee approval waiting list | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-7675) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-8885) | `/demo/main-manager/approvals?id=project-northbank` | Route · Project request list with review actions. |
| Review access request | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-7750) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-8956) | `/demo/main-manager/review-employee?id=membership-jamie` | Route · Jamie Reed’s seeded request. |
| Employee access approved | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-7810) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-9010) | `/demo/main-manager/review-employee?id=membership-jamie` | Shared screen state · Approve the request to view its updated status. |
| Change approved role | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-7862) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-9059) | `/demo/main-manager/review-employee?id=membership-riley` | Shared screen state · Edit the approved role on the shared review form. |
| Employee approval waiting list | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-7909) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-9103) | `/demo/main-manager/approvals?id=project-northbank` | Shared screen state · The queue reflects the saved decision. |
| Review access request | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-7969) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-9160) | `/demo/main-manager/review-employee?id=membership-taylor` | Shared screen state · Taylor Green’s seeded request on the review form. |
| Decline access request | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-8029) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-9214) | `/demo/main-manager/review-employee?id=membership-taylor` | Shared screen state · Select decline to see its confirmation. |
| Access request declined | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-8075) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-9257) | `/demo/main-manager/review-employee?id=membership-taylor` | Shared screen state · Saved rejection state on the review form. |
| Project dashboard — no activity | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=7-3349) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=7-3515) | `/demo/site-manager/dashboard` | Shared screen state · Select a created project with no operational records. |

## 03 — Procurement

| Design screen | Figma | Review route | Implementation |
|---|---|---|---|
| Purchase orders | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-2658) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-3584) | `/demo/procurement/orders` | Route · Searchable and sortable order directory with summary metrics. |
| Create purchase order | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-2755) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-3670) | `/demo/procurement/newOrder` | Route · Order entry with multiple material lines. |
| Schedule vehicle loads | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-2833) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-3742) | `/demo/procurement/schedule?id=po-1042` | Route · Individual load dates, quantities and locations. |
| Approve delivery routing | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-2944) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-3845) | `/demo/site-manager/routing?id=load-01` | Route · Review or update the approved routing for L-01. |
| Review routing for L-02 | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-3015) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-3910) | `/demo/site-manager/routing?id=load-02` | Route · Approve L-02’s own unloading point and marshal instructions. |
| Load schedule approved | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-3086) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-3975) | `/demo/procurement/scheduled?id=po-1042` | Shared screen state · Saved routing submission on the shared schedule. |
| Purchase order PO-1042 | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-3138) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-4024) | `/demo/procurement/orderDetail?id=po-1042` | Route · Order items, commitments and scheduled loads. |
| Outstanding orders | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-3283) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-4159) | `/demo/procurement/outstanding` | Route · Outstanding order view. |
| Suppliers | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-3352) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-4217) | `/demo/procurement/suppliers` | Route · Supplier directory. |
| Fenwick Aggregates Ltd | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-3428) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-4282) | `/demo/procurement/supplier?id=supplier-fenwick` | Route · Supplier contacts and linked orders. |
| Add supplier | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-3491) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-4338) | `/demo/procurement/supplierNew` | Route · Add a fictional supplier. |
| Supplier saved | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-3547) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-4389) | `/demo/procurement/supplierSaved?id=supplier-fenwick` | Shared screen state · Uses the same supplier detail with save confirmation. |
| Procurement — no orders | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=7-3668) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=7-3776) | `/demo/procurement/orders` | Shared screen state · Select an empty project or filter out all orders. |

## 04 — Gate and Logistics Operations

| Design screen | Figma | Review route | Implementation |
|---|---|---|---|
| Gate and logistics | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-4547) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-5678) | `/demo/traffic-marshal/gate` | Route · Marshal dashboard with expected, on-site and departed counts. |
| Expected load L-01 | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-4700) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-5820) | `/demo/traffic-marshal/load?id=load-01` | Route · Expected details and instructions addressed to the marshal. |
| Scan number plate | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-4770) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-5884) | `/demo/traffic-marshal/scan?id=:loadId` | Shared screen state · Open an expected, approved load in the replay. ANPR is simulated. |
| Number plate matched | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-4819) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-5930) | `/demo/traffic-marshal/matched?id=:loadId` | Shared screen state · Choose a successful plate read in replay. |
| Number plate not read | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-4883) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-5991) | `/demo/traffic-marshal/noRead?id=:loadId` | Shared screen state · Choose no read and enter registration manually. |
| Record vehicle arrival | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-4920) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-6025) | `/demo/traffic-marshal/arrival?id=:loadId` | Shared screen state · Record the arrival for a replay load after routing approval. |
| Arrival recorded | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-5007) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-6106) | `/demo/traffic-marshal/arrivalSaved?id=:visitId` | Shared screen state · Arrival opens the saved visit. |
| Log unexpected vehicle | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-5056) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-6152) | `/demo/traffic-marshal/unexpected` | Route · Log an operational arrival and send it for routing review. |
| Routing review pending | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-5132) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-6222) | `/demo/traffic-marshal/reviewPending` | Shared screen state · Log an unexpected vehicle to produce a pending review. |
| Review unexpected arrival | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-5184) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-6271) | `/demo/site-manager/exceptions?id=visit-0463` | Route · Manager approves unloading for the seeded unexpected vehicle. |
| Routing approved | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-5249) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-6330) | `/demo/traffic-marshal/reviewSaved?id=visit-0463` | Shared screen state · Review result appears after manager approval. |
| Record vehicle departure | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-5292) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-6370) | `/demo/traffic-marshal/onSite?id=:visitId` | Shared screen state · Select an active visit from Vehicles on site. |
| Departure recorded | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-5367) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-6439) | `/demo/traffic-marshal/departureSaved?id=visit-0462` | Shared screen state · Saved visit shows departure and turnaround. |
| Vehicle history | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-5419) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-6488) | `/demo/traffic-marshal/history` | Route · Operational visits with date, purpose and status filters. |
| Vehicle history | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-5543) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-6605) | `/demo/traffic-marshal/historyEmpty` | Shared screen state · The same history view with an empty date filter. |
| Vehicle record G-0462 | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-5593) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-6651) | `/demo/traffic-marshal/historyRecord?id=visit-0462` | Route · Recorded gate visit with linked load. |
| Gate dashboard — no visits | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=7-3873) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=7-4037) | `/demo/traffic-marshal/gate` | Shared screen state · Choose a date or project without scheduled load records. |

## 05 — Supervisor and Goods Receiving

| Design screen | Figma | Review route | Implementation |
|---|---|---|---|
| Goods receiving | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-12303) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-12805) | `/demo/supervisor/dashboard` | Route · Awaiting-confirmation queue and receipt history entry. |
| Approve goods receipt | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-12402) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-12886) | `/demo/supervisor/approve?record=:visitId` | Shared screen state · Record an arrival in replay to open receipt approval. |
| Supporting evidence | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-12487) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-12964) | `/demo/supervisor/approve?record=:visitId` | Shared screen state · Evidence picker inside receipt approval. |
| Evidence attached | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-12544) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-13018) | `/demo/supervisor/approve?record=:visitId` | Shared screen state · The selected file name is stored locally with the receipt. |
| Review shortage exception | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-12575) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-13046) | `/demo/supervisor/approve?record=:visitId` | Shared screen state · Record a shortage, damage or rejection within receipt approval. |
| Goods receipt approved | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-12628) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-13096) | `/demo/supervisor/receipt?record=receipt-0291` | Shared screen state · Approved receipt detail is reused after saving. |
| Approved receipt GR-0291 | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-12659) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-13124) | `/demo/supervisor/receipt?record=receipt-0291` | Route · Approved receipt and trace links. |
| Approved receipt history | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-12743) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-13201) | `/demo/supervisor/history` | Route · Searchable receipt history. |
| Goods receiving — queue clear | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=7-4190) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=7-4300) | `/demo/supervisor/dashboard` | Shared screen state · Shown when the assigned project's queue has no arrived deliveries awaiting approval. |

## 06 — Plant and Services

| Design screen | Figma | Review route | Implementation |
|---|---|---|---|
| Plant and services | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=6-3058) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=6-3706) | `/demo/traffic-marshal/plant` | Route · Project plant register with planned movements and recorded visits. |
| Equipment PL-014 | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=6-3170) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=6-3804) | `/demo/traffic-marshal/equipment?id=load-plant` | Route · Scoped PL-014 equipment movement detail. Equipment hire records link to the same detail route by hire ID. |
| Create plant hire | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=6-3252) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=6-3873) | `/demo/traffic-marshal/hire` | Route · Enter supplier, hire dates and weekly rate with an estimated cost. |
| Hire record saved | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=6-3319) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=6-3934) | `/demo/traffic-marshal/hireSaved?id=:hireId` | Shared screen state · The hire form opens the shared detail and save confirmation. |
| Record plant movement | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=6-3350) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=6-3962) | `/demo/traffic-marshal/movement` | Route · Schedule a plant delivery or collection. |
| Plant movement saved | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=6-3417) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=6-4023) | `/demo/traffic-marshal/load?id=:loadId` | Shared screen state · Saved movement opens its scheduled load. |
| Service records | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=6-3454) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=6-4057) | `/demo/traffic-marshal/services` | Route · Project service register with scheduled and completed vehicle visits. |
| Service visit SV-019 | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=6-3523) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=6-4115) | `/demo/traffic-marshal/load?id=load-service` | Route · Scheduled service visit detail. |
| Schedule a service | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=6-3581) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=6-4167) | `/demo/traffic-marshal/serviceForm` | Route · Schedule a service visit. |
| Service scheduled | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=6-3635) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=6-4216) | `/demo/traffic-marshal/load?id=:loadId` | Shared screen state · The service form opens the saved scheduled load. |
| Service completed | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=6-3666) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=6-4244) | `/demo/traffic-marshal/historyRecord?id=:visitId` | Partial · Completion is represented by gate departure. Separate service completion and cost records are deferred. |
| Plant and services — no records | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=7-4392) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=7-4512) | `/demo/traffic-marshal/plant` | Shared screen state · Select a project with no planned or recorded plant movements. |

## 07 — Material Inventory

| Design screen | Figma | Review route | Implementation |
|---|---|---|---|
| Material inventory | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-9459) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-9937) | `/demo/commercial/inventory` | Concept preview · Read-only inventory discovery. |
| Material receipts | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-9545) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-10016) | `/demo/commercial/inventory/receipts` | Concept preview · Accepted receipts provide evidenced quantities; stock is not inferred. |
| Consumption and remaining stock | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-9631) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-10089) | `/demo/commercial/inventory/consumption` | Concept preview · Usage, waste and reconciliation require on-site validation. |
| Transfers, waste and returns | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-9715) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-10167) | `/demo/commercial/inventory/movements` | Concept preview · Transfer, waste and return processes require validation. |
| Outstanding material requirements | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-9808) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-10255) | `/demo/commercial/inventory/requirements` | Concept preview · Remaining requirements are an open discovery question. |
| Inventory validation notes | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-9874) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-10318) | `/demo/commercial/inventory/validation` | Concept preview · Inventory validation notes and assumptions. |

## 08 — Finance and Commercial Management

| Design screen | Figma | Review route | Implementation |
|---|---|---|---|
| Finance overview | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-2) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-896) | `/demo/finance/dashboard` | Route · Finance overview, invoice statuses and expenditure. |
| Supplier invoices | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-92) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-974) | `/demo/finance/invoices` | Route · Supplier invoice queue with filters and search. |
| Supplier invoices | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-179) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-1049) | `/demo/finance/invoices` | Shared screen state · Clear the project’s queue or select filters with no matches. |
| Register supplier invoice | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-215) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-1081) | `/demo/finance/register` | Route · Enter supplier invoice and match to order and accepted receipt. |
| Three-way invoice match | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-316) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-1175) | `/demo/finance/reconcile?record=invoice-2081` | Route · Three-way match with £50 variance in the seeded review. |
| Source record trace | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-435) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-1286) | `/demo/finance/trace?record=invoice-2081` | Route · Order, visit and receipt references with unit prices. |
| Record discrepancy resolution | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-554) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-1397) | `/demo/finance/resolve?record=invoice-2081` | Route · Record discrepancy resolution and credit. |
| Discrepancy resolved | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-634) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-1471) | `/demo/finance/resolved?record=invoice-2081` | Shared screen state · Shows the saved resolution after posting the demo credit. |
| Supplier payment status | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-692) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-1526) | `/demo/finance/payment?record=invoice-2081` | Route · Record a demo payment against an authorised invoice. |
| Payment recorded | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-756) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-1584) | `/demo/finance/paid?record=invoice-2081` | Shared screen state · Shows updated status after recording the demo payment. |
| Budget vs actual | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-808) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-1633) | `/demo/finance/budget` | Route · Approved spend and fictional budget baseline. |

## 09 — Management Intelligence

| Design screen | Figma | Review route | Implementation |
|---|---|---|---|
| Project overview | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-13300) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-14242) | `/demo/commercial/management` | Route · Selected-project operational report. |
| Material delivery analytics | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-13418) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-14351) | `/demo/commercial/delivery` | Route · Material delivery report driven by project receipts. |
| Supplier performance | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-13507) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-14428) | `/demo/commercial/suppliers` | Route · Project supplier performance report. |
| Vehicle turnaround | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-13593) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-14502) | `/demo/commercial/turnaround` | Route · Gate turnaround reporting from recorded timestamps. |
| Outstanding orders | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-13678) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-14575) | `/demo/commercial/commitments` | Route · Outstanding purchasing commitments from project orders. |
| Project expenditure | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-13767) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-14652) | `/demo/commercial/expenditure` | Route · Project budget and expenditure. |
| Cross-project comparison | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-13876) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-14748) | `/demo/main-manager/company-overview` | Route · Company-scoped chart and project records compare explicitly created projects. |
| Commercial and QS dashboard | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-13958) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-14820) | `/demo/commercial/forecast` | Concept preview · Commercial forecasting remains a validation-labelled preview. |
| Predictive intelligence | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-14067) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-14923) | `/demo/commercial/predictive` | Concept preview · Candidate intelligence signals are illustrative. |
| Northbank Works reporting | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-14158) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-15011) | `/demo/commercial/site-overview` | Route · Northbank Works reporting for the selected project. |
| Commercial concept — no budget baseline | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=7-4618) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=7-4735) | `/demo/commercial/forecast` | Shared screen state · Choose a project without a baseline to review the empty forecasting state. |

## 10 — Platform Owner Dashboard

| Design screen | Figma | Review route | Implementation |
|---|---|---|---|
| Platform owner dashboard | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-10418) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-11342) | `/demo/platform-owner/dashboard` | Route · Private SaaS overview with companies, subscriptions and recurring revenue. |
| Companies and subscriptions | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-10529) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-11446) | `/demo/platform-owner/companies` | Route · Companies and subscription status filters. |
| Alderfield Civils Ltd | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-10639) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-11546) | `/demo/platform-owner/company/company-alderfield` | Route · Company contacts, subscriptions and renewal history. |
| Payment history | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-10769) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-11662) | `/demo/platform-owner/payments/company-alderfield` | Route · Company payment history. |
| Payment failed | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-10865) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-11750) | `/demo/platform-owner/payment-failure/payment-bramble-dec` | Route · Seeded failed payment detail. |
| Cancellation scheduled | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-10935) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-11814) | `/demo/platform-owner/cancel/sub-mill-lane` | Route · Scheduled cancellation detail and demo effective-date action. |
| Cancellation effective | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-11033) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-11906) | `/demo/platform-owner/cancel-effective/sub-mill-lane` | Shared screen state · Apply the cancellation in the demo to show its effective state. |
| Notification centre | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-11127) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-11994) | `/demo/platform-owner/notifications` | Route · Centre with read status and links to event records. |
| Company registered | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-11235) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-12092) | `/demo/platform-owner/registration/company-tealford` | Route · Company registration notification detail. |
| Subscription activated | [PC](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-11287) · [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-12141) | `/demo/platform-owner/activation/sub-loambridge-1` | Route · Project subscription activation detail. |
