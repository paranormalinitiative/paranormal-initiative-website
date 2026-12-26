(function () {
  var publicData = window.TPI_HELP_CENTER || {};
  window.TPI_INTERNAL_HELP_CENTER = {
    title: "Help Desk",
    subtitle: "The Paranormal Initiative · Internal operations",
    email: publicData.email || "theparanormalinitiative@gmail.com",
    themes: publicData.themes || [
      { id: "cryptid", label: "Cryptid & Folklore" },
      { id: "seance", label: "Gothic Séance" },
      { id: "cosmic", label: "Cosmic Horror" },
      { id: "asylum", label: "Asylum & Investigation" },
      { id: "fieldops", label: "Field Operations" },
      { id: "gothicnight", label: "Gothic Night" }
    ],
    categories: [
      {
        id: "staff-start",
        icon: "✦",
        label: "Staff orientation & boundaries",
        shortLabel: "Start here",
        description: "Understand the Help Desk, staff roles, escalation, and the difference between member and operational tools.",
        tone: "green"
      },
      {
        id: "administration-center",
        icon: "⌑",
        label: "Administration Center",
        shortLabel: "Admin Center",
        description: "Navigate the protected dashboard, member directory, analytics, audit logs, health, and settings surfaces.",
        tone: "blue"
      },
      {
        id: "moderation-reports",
        icon: "⚖",
        label: "Moderation, abuse & reports",
        shortLabel: "Moderation",
        description: "Review reports, hide or remove community content, document decisions, and escalate safety concerns.",
        tone: "red"
      },
      {
        id: "members-permissions",
        icon: "◌",
        label: "Members, roles & restrictions",
        shortLabel: "Members & roles",
        description: "Find a member, block or restore account access, understand staff appointments, and protect role boundaries.",
        tone: "gold"
      },
      {
        id: "content-publishing",
        icon: "⌘",
        label: "Content, teams & publishing",
        shortLabel: "Content & publishing",
        description: "Work with contributors, editorial review, Education Center content, teams, events, and published media.",
        tone: "violet"
      },
      {
        id: "apps-operations",
        icon: "▣",
        label: "Creator Studio, Nova & events",
        shortLabel: "Apps & operations",
        description: "Understand access, support boundaries, and operational handoffs for Creator Studio, Nova, channels, and events.",
        tone: "cyan"
      },
      {
        id: "security-audit",
        icon: "◇",
        label: "Security, privacy & audit",
        shortLabel: "Security & audit",
        description: "Keep internal work safe, minimize private data exposure, and leave an accurate administrative record.",
        tone: "slate"
      },
      {
        id: "operations-workflow",
        icon: "⇄",
        label: "Daily operations & workflow",
        shortLabel: "Daily operations",
        description: "Use the internal work queue, hand off tasks, confirm outcomes, and keep operational work from getting lost.",
        tone: "green"
      },
      {
        id: "incidents-continuity",
        icon: "!",
        label: "Incidents, outages & continuity",
        shortLabel: "Incidents & outages",
        description: "Recognize a security or availability incident, preserve evidence, communicate clearly, and escalate safely.",
        tone: "red"
      },
      {
        id: "staff-reference",
        icon: "⌘",
        label: "Staff reference & training",
        shortLabel: "Reference & training",
        description: "Shared vocabulary, decision checklists, role handoffs, and practical training for new internal people.",
        tone: "violet"
      }
    ],
    articles: [
      {
        id: "internal-start-here",
        category: "staff-start",
        title: "Start here: how internal TPI work is organized",
        excerpt: "The operating map for admins, moderators, contributors, reviewers, and other credentialed staff.",
        updated: "November 15, 2026",
        popular: true,
        body: [
          { type: "p", text: "The internal Help Desk is for people with an active server-side staff appointment or another explicitly approved internal access path. It explains how the existing TPI tools work; it does not grant a role or bypass a server gate." },
          { type: "h2", text: "Choose the right surface" },
          { type: "ul", items: ["Administration Center: protected operations, member records, reports, content, governance, health, and audit views.", "Moderation: the focused queue for community posts and comments that need a Hide or Remove decision.", "Member Help Center: public-facing instructions, policies, privacy guidance, and abuse-reporting directions.", "Creator Studio and Nova: separate applications with their own entitlement and editorial boundaries."] },
          { type: "h2", text: "Work from the smallest authority needed" },
          { type: "p", text: "A staff title, badge, or visible menu item is not permission by itself. Use only the actions your appointment or capability allows. If a control is missing, ask for the correct escalation instead of trying a direct URL or a different account." },
          { type: "callout", tone: "warning", title: "Never share credentials", text: "Do not paste passwords, recovery codes, session cookies, stream keys, or private member data into a Help Center article, report, chat, or screenshot." }
        ]
      },
      {
        id: "admin-center-navigation",
        category: "administration-center",
        title: "Navigate the Administration Center",
        excerpt: "A map of the protected groups and the work each area is intended to support.",
        updated: "November 14, 2026",
        popular: true,
        body: [
          { type: "p", text: "Open Administration Center from the member shell or the protected /admin-panel route. The React Administration Center is the canonical current interface; old bookmarks should not be treated as a separate implementation." },
          { type: "h2", text: "Navigation groups" },
          { type: "ul", items: ["Dashboard: Overview, Analytics, and Activity.", "Members: Member Directory, Roles & Permissions, and Account Restrictions.", "Community: Community Overview, Posts & Comments, Reactions, Reports & Moderation, and Moderation History.", "Creators and Governance: creator records, Founding surfaces, leadership, board members, and Studio access.", "Content & Publishing: contributors, editorial review, teams, Education Center, comments, videos, and events.", "System: notifications, platform health, security, audit logs, and settings."] },
          { type: "h2", text: "If a page is unavailable" },
          { type: "p", text: "Confirm the account and its active staff appointment or capability. Do not infer that an unavailable view is broken: some controls are intentionally limited by role, ownership, or editorial authority." }
        ]
      },
      {
        id: "dashboard-health-audit",
        category: "administration-center",
        title: "Use the dashboard, health, and audit views",
        excerpt: "How to read operational signals without inventing history or treating a summary as the source of truth.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "The dashboard is an operational snapshot from the existing data sources. It is useful for orientation and triage, not a replacement for the underlying record or an authorization decision." },
          { type: "h2", text: "A safe review sequence" },
          { type: "ol", items: ["Start with Overview and choose the smallest useful time range.", "Open the relevant detail view rather than acting from a metric card alone.", "Use Platform Health or Security when the question concerns availability or a protected boundary.", "Open Audit Logs after an administrative action and confirm the actor, target, action, and time are recorded."] },
          { type: "h2", text: "Keep unavailable data unavailable" },
          { type: "p", text: "If the interface says a source is unavailable, do not fill the gap from memory, a screenshot, or a private database export. Escalate the missing source and preserve the boundary." }
        ]
      },
      {
        id: "review-abuse-report",
        category: "moderation-reports",
        title: "Review an abuse or community report",
        excerpt: "A consistent process for reports involving posts, comments, videos, Messenger metadata, or a possible safety concern.",
        updated: "November 14, 2026",
        popular: true,
        body: [
          { type: "p", text: "Reports are a protected operational queue. Treat the report as an allegation or signal to review, not as proof that the reported person or content violated a rule. The current Administration Center triage queue supports video reports, Messenger reports, and member bug reports." },
          { type: "h2", text: "Review sequence" },
          { type: "ol", items: ["Open Reports & Moderation and identify the report type, target, reason, status, and time.", "Open the protected detail only when your role permits it and only review the information needed for the decision.", "Compare the content with the applicable TPI policy or community standard; do not moderate disagreement merely because it is unpopular.", "Choose reviewed, dismissed, or actioned only after entering a concise triage note; reopening to open or pending is available when more review is needed.", "Confirm that the decision appears in moderation history, then escalate threats, doxxing, credible immediate danger, or matters outside TPI’s role to the appropriate safety or emergency channel."] },
          { type: "h2", text: "Privacy boundary" },
          { type: "p", text: "Do not copy private message bodies, residential addresses, recovery information, or sensitive media into a report note. Link to the protected record or describe the minimum necessary fact." }
        ]
      },
      {
        id: "moderate-post-or-comment",
        category: "moderation-reports",
        title: "Hide or remove a community post or comment",
        excerpt: "Use the focused Moderation queue when content needs a documented Hide or Remove decision.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "The focused Moderation surface is for community posts and comments. It is separate from member account blocking and from a report’s administrative status." },
          { type: "h2", text: "Steps" },
          { type: "ol", items: ["Open Moderation from the staff navigation.", "Read the item, its author context, and its current status.", "Enter a specific reason tied to the applicable conduct standard.", "Choose Hide for content that should be removed from normal visibility while the record remains available, or Remove when the supported workflow calls for permanent content removal.", "Refresh the queue and verify the action is reflected in the protected record."] },
          { type: "callout", tone: "info", title: "Use account action separately", text: "Hiding or removing content does not automatically block the member. If account access must change, follow the Member Directory procedure and use the smallest necessary action." }
        ]
      },
      {
        id: "block-or-restore-member",
        category: "members-permissions",
        title: "Block or restore a member account",
        excerpt: "How TPI’s current member action works when staff must stop login and posting access, and how to restore it.",
        updated: "November 14, 2026",
        popular: true,
        body: [
          { type: "p", text: "TPI’s current interface calls this action Block Member. It deactivates the account so the member cannot log in or post until an authorized staff member restores access. It is stronger than hiding one post and should be used only with a documented reason." },
          { type: "h2", text: "Block a member" },
          { type: "ol", items: ["Open Administration Center → Members → Member Directory.", "Search for the registered username and open the member record.", "Review the account, relevant report or moderation record, and your authority to act.", "Choose Block Member and confirm the action. Do not block your own account.", "Record or verify the reason in the appropriate protected audit or report record, then confirm the member status shows Blocked."] },
          { type: "h2", text: "Restore access" },
          { type: "ol", items: ["Open the member record for the blocked account.", "Review why the block was applied and whether the restoration condition has been met.", "Choose Unblock / Restore Member, then refresh the record and confirm Active status.", "If the reason or authority is unclear, escalate instead of restoring access speculatively."] },
          { type: "callout", tone: "warning", title: "Do not confuse controls", text: "Account blocking, capability restrictions, member-to-member blocking, and content moderation are different workflows. Use the procedure that matches the actual risk." }
        ]
      },
      {
        id: "staff-roles-and-appointments",
        category: "members-permissions",
        title: "Understand staff roles and appointments",
        excerpt: "Why staff authority is separate from membership, badges, titles, and ordinary contributor access.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Staff authority is recorded as a server-side appointment. The current catalog includes Executive, Full Administrator, Administrator, and Moderator. Owner and legacy administrator access remain supported by the existing authorization model." },
          { type: "h2", text: "Appointment rules" },
          { type: "ul", items: ["A profile title, honor, Founding Membership, or badge does not grant staff authority.", "Every staff change should have an accountable appointing actor and a reason.", "Owner and executive authority is broader than moderator authority; never use another role’s account to finish a task.", "Revoked or suspended appointments remain historical records and should not be recreated casually."] },
          { type: "h2", text: "Need a role change?" },
          { type: "p", text: "Escalate to the person authorized to appoint or change that role. Do not edit a display title as a substitute for a server-side appointment." }
        ]
      },
      {
        id: "administration-role-action-matrix",
        category: "members-permissions",
        title: "Match an Administration Center action to the correct role",
        excerpt: "Use the role boundary before opening a protected view or taking an account, content, governance, or entitlement action.",
        updated: "November 15, 2026",
        popular: true,
        body: [
          { type: "p", text: "The server-side effective appointment is the authority source. The Administration Center menu is only a navigation aid: a visible item never grants permission, and an unavailable item should not be bypassed with a direct URL." },
          { type: "h2", text: "Quick boundary" },
          { type: "ul", items: ["Owner and Executive can open the full Administration Center; staff appointment and product-capability rules still apply to individual actions.", "Full Administrator has broad operational access but not protected ownership, staffing, governance, entitlement, security, or settings areas.", "Administrator has allowlisted routine member, community, article, report, event, contributor, and team routes.", "Moderator uses the focused Moderation surface for community posts and comments and does not receive the full Administration Center.", "Member, Contributor, Creator, and Founding labels do not create staff authority by themselves."] },
          { type: "h2", text: "Before taking action" },
          { type: "ol", items: ["Confirm the active server-side role or appointment in the protected session.", "Open the narrowest section that answers the operational question.", "Check whether the action is a routine member/content action, a moderation action, a governance action, a staff appointment, or a separate product entitlement.", "Use the supported workflow, provide the required reason, and verify the audit record or resulting status."] },
          { type: "callout", tone: "warning", title: "Do not confuse authority", text: "A staff title, badge, membership, or client-side label cannot substitute for a server-side role or capability. If the action is unavailable, escalate to the role that owns it." },
          { type: "h2", text: "Protected applications" },
          { type: "p", text: "Administration Center work must not modify StudioFlow, Creator Studio, Nova, private recordings, stream credentials, or unpublished media. Those applications retain their own access and release boundaries." }
        ]
      },
      {
        id: "member-data-and-private-contact",
        category: "members-permissions",
        title: "Handle member records and private contact data",
        excerpt: "Use the Member Directory without turning operational access into unnecessary disclosure.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Member records can include private contact information and activity summaries. Access it only for a defined operational purpose and do not copy it into chat, screenshots, spreadsheets, or personal notes." },
          { type: "h2", text: "Minimum necessary handling" },
          { type: "ul", items: ["Search by the exact username when possible.", "Confirm the target before changing status or profile information.", "Use public profile fields for public identity questions; use private contact data only when the operational task requires it.", "Close or clear the record when the task is complete and report accidental disclosure immediately."] }
        ]
      },
      {
        id: "editorial-review-and-publish",
        category: "content-publishing",
        title: "Review and publish contributor content",
        excerpt: "Keep Editorial Review and Publication separate and work from the approved Nova version.",
        updated: "November 14, 2026",
        popular: true,
        body: [
          { type: "p", text: "Editorial Review and Editorial Publish are separate capabilities. A reviewer can evaluate a submitted item without publishing it, and a publisher must publish the exact approved version pinned by the server." },
          { type: "h2", text: "Review" },
          { type: "ol", items: ["Open Content & Publishing → Editorial Review.", "Choose the queue state and open the submitted item.", "Check destination, metadata, evidence-aware language, privacy, and policy fit.", "Request changes or approve according to the review workflow; approval is not publication."] },
          { type: "h2", text: "Publish" },
          { type: "ol", items: ["Open the Publication view only when your account has Editorial Publish.", "Read the server-provided publication details and confirm the approved version is still current.", "Do not paste replacement HTML or publish a stale submission.", "After publishing, verify the public destination and the audit event."] }
        ]
      },
      {
        id: "teams-events-and-media",
        category: "content-publishing",
        title: "Operate content, teams, events, and media queues",
        excerpt: "A quick map for bounded operational surfaces that are not member moderation.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Teams, events, videos, channels, Education Center records, and contributor management each have their own status and ownership rules. Open the matching section instead of using a general member action to solve a content problem." },
          { type: "h2", text: "Before changing a record" },
          { type: "ul", items: ["Confirm the record identity and current state.", "Check whether the action is owner-only, administrator-scoped, contributor-scoped, or editorial.", "Use a concise administrative note when the workflow supports one.", "Verify the resulting public or member-facing state and the audit record."] }
        ]
      },
      {
        id: "creator-studio-and-nova-access",
        category: "apps-operations",
        title: "Troubleshoot Creator Studio and Nova access",
        excerpt: "Use the correct entitlement and staff boundary when an internal or contributor app is unavailable.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Creator Studio, Nova, and the Administration Center are separate surfaces. A person may be authorized for one and not another. Do not solve an entitlement issue by changing an unrelated role." },
          { type: "h2", text: "Check in this order" },
          { type: "ol", items: ["Confirm the member is signed in to the intended account.", "Confirm the server-side staff appointment or Creator/Contributor capability that the feature requires.", "Check the app’s own access gate and the page URL.", "If access still looks wrong, record the username, route, time, and visible message in an escalation without including credentials or private media."] },
          { type: "h2", text: "Studio data safety" },
          { type: "p", text: "Do not delete a Studio, recording, scene, or media asset while troubleshooting. Use the approved backup and recovery guidance first." }
        ]
      },
      {
        id: "security-and-audit-practices",
        category: "security-audit",
        title: "Security and audit practices for internal work",
        excerpt: "The habits that protect members, staff, production systems, and the integrity of the operational record.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Internal access is a responsibility, not a general-purpose view of member life. Keep every action attributable, necessary, and proportionate." },
          { type: "h2", text: "Always" },
          { type: "ul", items: ["Use your own approved account and sign out of shared or temporary sessions.", "Verify the target before a destructive or access-changing action.", "Keep reasons factual, concise, and free of unnecessary private details.", "Check the audit record after a status, moderation, role, or publication change.", "Report suspected credential exposure or a security boundary failure immediately."] },
          { type: "h2", text: "Never" },
          { type: "ul", items: ["Share credentials or use someone else’s session.", "Bypass a server-side gate with a direct URL, browser storage edit, or copied token.", "Export member data to an unapproved location.", "Treat a screenshot, badge, or client-side label as proof of authority."] }
        ]
      },
      {
        id: "internal-escalation",
        category: "security-audit",
        title: "Escalate an internal issue",
        excerpt: "What to include when a staff workflow, authorization boundary, or production behavior needs review.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Use the internal escalation path when a procedure does not match the current interface, a role appears wrong, or an action may have affected member or production data." },
          { type: "h2", text: "Include" },
          { type: "ul", items: ["The route or Administration Center section.", "The action attempted and the visible result.", "The account role or appointment, described without sharing credentials.", "Approximate time, browser/device, and a safe reference to the affected record.", "Whether the issue is a privacy concern, security concern, availability issue, or ordinary product bug."] },
          { type: "h2", text: "Do not include" },
          { type: "p", text: "Passwords, recovery codes, session cookies, stream keys, private message bodies, exact residential addresses, or downloaded member exports." }
        ]
      },
      {
        id: "daily-operations-checklist",
        category: "operations-workflow",
        title: "Use the daily operations checklist",
        excerpt: "A repeatable start-to-finish routine for internal work that protects member data and keeps decisions attributable.",
        updated: "November 14, 2026",
        popular: true,
        body: [
          { type: "p", text: "Internal work is easier to audit and hand off when each task follows the same basic sequence." },
          { type: "h2", text: "Before you act" },
          { type: "ol", items: ["Sign in with your own approved account and confirm the active role or appointment.", "State the operational question before opening member records.", "Open the narrowest tool that can answer the question.", "Confirm the target record, current status, and supported action."] },
          { type: "h2", text: "After you act" },
          { type: "ol", items: ["Record a concise factual reason when the workflow requires one.", "Refresh the record and confirm the visible result.", "Check the audit entry or queue status.", "Hand off the safe reference and next action without exporting private data."] }
        ]
      },
      {
        id: "handoffs-and-ownership",
        category: "operations-workflow",
        title: "Hand off an internal task cleanly",
        excerpt: "What the next admin, moderator, reviewer, or owner needs to continue work without repeating risky access.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "A handoff should let the next authorized person understand the state without receiving your credentials or an unnecessary data export." },
          { type: "h2", text: "Include" },
          { type: "ul", items: ["The protected route or queue name.", "A safe record identifier or report reference.", "What has already been checked and what remains unresolved.", "The current status, time, and any visible error.", "The next decision needed and which role should make it."] },
          { type: "h2", text: "Do not hand off" },
          { type: "p", text: "Never hand off a live session, password, recovery code, copied token, downloaded member list, or private conversation transcript." }
        ]
      },
      {
        id: "security-incident-first-response",
        category: "incidents-continuity",
        title: "Respond to a suspected security incident",
        excerpt: "The first safe actions when credentials, private data, authorization, or a protected route may be compromised.",
        updated: "November 14, 2026",
        popular: true,
        body: [
          { type: "p", text: "Treat a suspected security incident as a preservation and escalation problem. Do not experiment in production or attempt to erase evidence." },
          { type: "h2", text: "First response" },
          { type: "ol", items: ["Stop the action and do not continue testing the boundary.", "Preserve the time, route, visible message, and safe technical context.", "Sign out of the affected session if it may be exposed; do not copy its credentials.", "Notify the authorized security or owner contact through the internal request path.", "Use only approved containment instructions from the person responsible for the incident."] },
          { type: "callout", tone: "warning", title: "Do not improvise", text: "Do not delete records, rotate production secrets, change roles, or publish an explanation unless the authorized incident owner directs that action." }
        ]
      },
      {
        id: "service-outage-and-degraded-mode",
        category: "incidents-continuity",
        title: "Handle an outage or degraded service",
        excerpt: "How to distinguish a local browser problem from a shared service issue and communicate without creating confusion.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "A blank page, failed API request, missing asset, or delayed queue can have different causes. Confirm the scope before asking other staff to repeat the same risky action." },
          { type: "h2", text: "Check in order" },
          { type: "ul", items: ["Record the affected route, browser, time, and exact visible error.", "Check the protected Platform Health and current status surfaces when your role permits it.", "Compare one safe public route and one affected protected route without using owner data.", "Do not create duplicate records, resend destructive actions, or repeatedly refresh a live production control.", "Escalate with the scope, evidence, and user impact."] }
        ]
      },
      {
        id: "moderation-decision-checklist",
        category: "staff-reference",
        title: "Use the moderation decision checklist",
        excerpt: "A concise reference for consistent decisions across reports, posts, comments, and account actions.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Moderation should be consistent, proportionate, and tied to an adopted standard. Disagreement, criticism, or unusual beliefs are not automatically violations." },
          { type: "h2", text: "Ask five questions" },
          { type: "ol", items: ["What exact content or conduct is being reviewed?", "Which standard or safety concern applies?", "What is the smallest effective action?", "What evidence is necessary for the decision?", "What should the member or next reviewer be able to understand from the record?"] },
          { type: "h2", text: "Separate the actions" },
          { type: "p", text: "Content visibility, report status, member-to-member blocking, account restriction, and staff appointment changes are separate actions. Never bundle them because one queue feels convenient." }
        ]
      },
      {
        id: "privacy-review-checklist",
        category: "staff-reference",
        title: "Run a privacy review before sharing or publishing",
        excerpt: "A practical internal check for member records, screenshots, reports, content drafts, media, and team information.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Internal access often makes it possible to see more than a task requires. A privacy review removes unnecessary exposure before a record moves to another person or a public surface." },
          { type: "h2", text: "Check the material" },
          { type: "ul", items: ["Does the recipient need this exact field, image, or message?", "Can a username, address, email, or location be removed or generalized?", "Does the screenshot reveal another tab, notification, token, or private conversation?", "Is the content covered by a consent, editorial, or publication condition?", "Is the destination approved for this type of information?"] }
        ]
      },
      {
        id: "new-staff-training-path",
        category: "staff-reference",
        title: "New staff training path",
        excerpt: "A recommended order for learning internal tools without starting with high-impact member actions.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "New internal people should learn the boundaries before operating the controls. Training should use disposable or approved records whenever possible." },
          { type: "h2", text: "Recommended order" },
          { type: "ol", items: ["Read Start here and the role and authorization guides.", "Practice navigation with read-only dashboard, health, and audit views.", "Review moderation and privacy examples with an authorized mentor.", "Learn the exact Member Directory and Help Desk handoff procedures.", "Only then perform a live action that your appointment explicitly permits, with a second-person review when required."] }
        ]
      },
      {
        id: "internal-policy-index",
        category: "security-audit",
        title: "Internal policy index and source-of-truth rules",
        excerpt: "Know which source answers what is allowed, which source explains how, and when to stop and escalate.",
        updated: "November 15, 2026",
        popular: true,
        body: [
          { type: "p", text: "The Internal Help Desk explains the current interface. TPI's Internal Policies reference explains authority, privacy, moderation, reports, protected applications, incident response, and documentation rules. Server-side authorization and current production behavior remain the final authority." },
          { type: "h2", text: "Use sources in this order" },
          { type: "ol", items: ["Server-side authorization and safety boundary.", "Current approved interface and supported workflow.", "Active Internal Policies and Help Desk guidance.", "Dated audits, completion records, and bug/repair records for history.", "Future-work proposals only as planning, never as permission to act."] },
          { type: "h2", text: "When sources disagree" },
          { type: "p", text: "Stop the action, preserve safe evidence, and escalate. Do not choose the most permissive interpretation, try another account, or use a direct URL to bypass a missing control." },
          { type: "callout", tone: "info", title: "NOVA boundary", text: "NOVA is available inside this protected Help Desk for authorized internal people. It explains approved Help Desk and policy guidance, but it cannot grant access, change roles, ban members, delete data, deploy releases, or bypass an authorization boundary. Escalate when the documented procedure does not answer the situation." }
        ]
      },
      {
        id: "staff-access-quick-check",
        category: "administration-center",
        title: "Check staff access before troubleshooting an Admin page",
        excerpt: "A safe access checklist for Owner, Executive, Administrator, Moderator, and other protected staff surfaces.",
        updated: "November 15, 2026",
        body: [
          { type: "p", text: "A missing Administration Center page can be an intentional role boundary, a signed-in identity problem, or a real application defect. Check the authority path before changing data or roles." },
          { type: "h2", text: "Check in order" },
          { type: "ol", items: ["Confirm the signed-in username without sharing the password or session material.", "Confirm the server-side staff appointment or supported legacy role.", "Confirm the exact route and visible access message.", "Check the supported identity and authorization response through the normal interface.", "If the account should have access but does not, record time, route, browser, role source, and safe screenshot, then escalate."] },
          { type: "h2", text: "Do not work around the boundary" },
          { type: "p", text: "A profile title, badge, membership, copied browser storage value, direct URL, or another person's account does not grant access. Never lower a role check to make a page load." }
        ]
      },
      {
        id: "reports-status-and-appeals",
        category: "moderation-reports",
        title: "Handle report status and appeal questions",
        excerpt: "What staff can document today, and what must remain clearly marked as unfinished until the workflow exists.",
        updated: "November 15, 2026",
        body: [
          { type: "p", text: "The current system now provides a protected metadata triage queue for video reports, Messenger reports, and member bug reports. A warning and temporary-restriction workflow, staff-suspension workflow, and formal appeals surface are not yet available as a complete product." },
          { type: "h2", text: "When an appeal or unresolved restriction question arrives" },
          { type: "ol", items: ["Keep the safe report or moderation reference.", "Record the date, time, concern, current visible status, and next owner.", "Do not promise a deadline, appeal status, or restriction type the interface does not show.", "Do not invent a database status or use an unrelated account action as a substitute.", "Escalate the decision to the authorized owner or designated decision-maker."] },
          { type: "callout", tone: "info", title: "Do not overclaim", text: "If the surface is not implemented and verified, say that it is not yet available. Preserve the member's concern and route it to an authorized decision-maker." }
        ]
      },
      {
        id: "bug-repair-and-release-records",
        category: "operations-workflow",
        title: "Create a complete bug, repair, and release record",
        excerpt: "Capture the date, time, symptom, fix, verification, deployment result, and safeguard so the next incident is easier to recognize.",
        updated: "November 15, 2026",
        popular: true,
        body: [
          { type: "p", text: "A meaningful repair belongs in the maintained Bug / Repair reference and, when appropriate, a dated completion record. A short note that says only 'fixed' is not enough for safe future diagnosis." },
          { type: "h2", text: "Required fields" },
          { type: "ul", items: ["Date, time, and time zone.", "Reporter and affected audience, without unnecessary private data.", "Environment, browser/device, route, and visible symptom.", "Scope, checks performed, confirmed cause or clearly labeled hypothesis.", "Exact fix and any intentional behavior change.", "Focused and regression verification evidence.", "Deployment or rollback result, if applicable.", "Safeguard that prevents recurrence and any remaining limitation."] },
          { type: "h2", text: "Release note language" },
          { type: "p", text: "Use precise status such as deployed and live verified, local only, blocked, rolled back, or not yet implemented. Never include passwords, cookies, tokens, private member records, or secret-bearing URLs." }
        ]
      },
      {
        id: "protected-application-release-boundary",
        category: "apps-operations",
        title: "Protect stable applications during unrelated releases",
        excerpt: "Keep StudioFlow, Nova Editor Workspace, Creator Studio, and other stable applications out of ordinary website changes.",
        updated: "November 15, 2026",
        popular: true,
        body: [
          { type: "p", text: "StudioFlow, Nova Editor Workspace, Creator Studio, and other explicitly stable applications are protected from unrelated Help Desk, policy, navigation, profile, feed, and ordinary Administration Center work." },
          { type: "h2", text: "What the release boundary means" },
          { type: "ul", items: ["Unrelated work must not modify, rebuild unnecessarily, or replace protected application bytes.", "An application change requires an explicit application scope and its source-to-live workflow.", "Shared Worker, authentication, binding, migration, dependency, or release-tool changes may require broader verification.", "The release process must classify impact, run the smallest safe relevant checks, compare protected bytes, and fail closed on unexpected changes."] },
          { type: "h2", text: "If an unrelated application check fails" },
          { type: "p", text: "Do not edit the stable application or its acceptance test merely to finish an unrelated release. Record the failure, identify the dependency, and use the protected application workflow or an explicitly authorized follow-up." },
          { type: "callout", tone: "warning", title: "Freshness rule", text: "Use the maintained local refresh and staging workflow. Never manually copy an old generated bundle or edit a hashed application asset to make a check pass." }
        ]
      }
    ]
  };
})();
