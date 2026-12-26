(function () {
  window.TPI_HELP_CENTER = {
    brand: "The Paranormal Initiative",
    email: "theparanormalinitiative@gmail.com",
    themes: [
      { id: "cryptid", label: "Cryptid & Folklore" },
      { id: "seance", label: "Gothic Séance" },
      { id: "cosmic", label: "Cosmic Horror" },
      { id: "asylum", label: "Asylum & Investigation" },
      { id: "fieldops", label: "Field Operations" },
      { id: "gothicnight", label: "Gothic Night" }
    ],
    categories: [
      {
        id: "getting-started",
        icon: "✦",
        label: "Getting started with TPI",
        shortLabel: "Getting started",
        description: "Find your way around the Initiative, from the public site to the member community.",
        tone: "green"
      },
      {
        id: "account-access",
        icon: "⌁",
        label: "Creating an account, login & security",
        shortLabel: "Account & security",
        description: "Sign in, create your member identity, recover access, and manage your preferences.",
        tone: "blue"
      },
      {
        id: "community",
        icon: "◌",
        label: "Home, friends & messaging",
        shortLabel: "Community",
        description: "Use the Community Feed, Messenger, Friends, notifications, and member profiles.",
        tone: "gold"
      },
      {
        id: "research-education",
        icon: "⌘",
        label: "Education, research & fieldwork",
        shortLabel: "Research & education",
        description: "Learn TPI methods, explore the Repository, and work responsibly in the field.",
        tone: "violet"
      },
      {
        id: "apps-studio",
        icon: "▣",
        label: "Apps, Creator Studio & Nova",
        shortLabel: "Apps & Studio",
        description: "Get oriented with TPI apps, StudioFlow, recordings, and the Nova editorial workspace.",
        tone: "cyan"
      },
      {
        id: "privacy-safety",
        icon: "◇",
        label: "Privacy, safety, policies & reporting",
        shortLabel: "Privacy & safety",
        description: "Understand TPI policies, privacy boundaries, community standards, abuse reporting, and safety-first escalation.",
        tone: "slate"
      },
      {
        id: "media-events",
        icon: "▶",
        label: "Photos, videos, Reels, Stories & events",
        shortLabel: "Photos & video",
        description: "Watch, save, share, and troubleshoot TPI video, creator media, livestream, and event experiences.",
        tone: "cyan"
      },
      {
        id: "teams-membership",
        icon: "⚑",
        label: "Teams, membership & participation",
        shortLabel: "Teams & membership",
        description: "Learn how teams, contributors, founding membership, applications, and participation fit together.",
        tone: "gold"
      },
      {
        id: "accessibility-help",
        icon: "◎",
        label: "Accessibility & supported browsers",
        shortLabel: "Accessibility & help",
        description: "Use TPI with assistive technology, smaller screens, supported browsers, and clear troubleshooting steps.",
        tone: "blue"
      }
    ],
    articles: [
      {
        id: "what-is-tpi",
        category: "getting-started",
        title: "What is The Paranormal Initiative?",
        excerpt: "A plain-language guide to TPI’s research, investigation, education, community, and technology work.",
        updated: "November 14, 2026",
        popular: true,
        body: [
          { type: "p", text: "The Paranormal Initiative is a research, investigation, education, community, and technology project for people who want to take unusual experiences seriously without rushing to easy answers." },
          { type: "h2", text: "Start with the path that fits you" },
          { type: "p", text: "Visitors can explore the Education Center, Repository, videos, haunted-location material, and standards without creating an account. Members add community discussion, profiles, Messenger, events, saved content, and other member tools." },
          { type: "ul", items: ["New to TPI? Begin with About and the Education Center.", "Investigators can use the Repository, Standards & Ethics, and field-safety guidance.", "Members can use the Community Feed, Messenger, Friends, and member profile tools.", "Creators and contributors can learn about Nova and Creator Studio from the Apps & Studio section."] },
          { type: "h2", text: "Evidence before certainty" },
          { type: "p", text: "TPI materials are built around documentation, context, source review, and honest uncertainty. An unexplained observation is worth documenting; it is not automatically proof of a paranormal cause." }
        ]
      },
      {
        id: "find-your-way-around",
        category: "getting-started",
        title: "Find your way around the TPI site",
        excerpt: "A map of the public site, member area, education resources, media, and research tools.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "The public site is organized around learning, research, media, community discovery, and responsible participation." },
          { type: "h2", text: "The main destinations" },
          { type: "ul", items: ["Education Center: lessons, field guides, Ghostology 101, and EVP/ITC study material.", "Repository: reference books, terminology, evidence, and investigation resources.", "Community: the member Feed, Messenger, Friends, profiles, and events.", "Our Apps: TPI tools, StudioFlow, and the Nova editorial workspace.", "Standards & Ethics: the conduct and evidence principles that guide TPI work."] },
          { type: "h2", text: "What is coming later" },
          { type: "p", text: "TPI Pages and Groups are planned for a later phase. They are intentionally not presented as available member features until their permissions, publishing rules, and support guides are ready." },
          { type: "h2", text: "When you need a person" },
          { type: "p", text: "Use the member support path when you cannot resolve an issue from an article. Include the page, feature, device, and what you expected to happen. Do not send a password or private recovery code." }
        ]
      },
      {
        id: "create-member-account",
        category: "account-access",
        title: "Creating an account",
        excerpt: "Join the TPI member community, understand what an account unlocks, and sign in safely.",
        updated: "November 14, 2026",
        popular: true,
        body: [
          { type: "p", text: "Community features are protected behind the TPI member login. You can explore the public site without signing in, then choose Join the Community or Sign In when you are ready." },
          { type: "h2", text: "To get started" },
          { type: "ol", items: ["Open Member Login from the site navigation or the Help Center header.", "Choose the registration option and complete the requested account fields.", "After registration, return to Member Login and sign in with your username and password.", "Open Member Home to reach your feed, profile, Messenger, saved content, and settings."] },
          { type: "h2", text: "Keep your account secure" },
          { type: "p", text: "Use a password that is unique to TPI. TPI staff will never need your password. If you suspect an account problem, use the recovery flow and contact member support without sharing credentials." }
        ]
      },
      {
        id: "public-feature-walkthroughs",
        category: "getting-started",
        title: "Public TPI feature walkthroughs",
        excerpt: "A practical tour of the public website, Member Home, community tools, media, research areas, StudioFlow, and Nova.",
        updated: "December 26, 2026",
        popular: true,
        body: [
          { type: "p", text: "Use this guide when you want to know exactly where a public TPI feature lives and what should happen after you select it. Each walkthrough follows the same pattern: where to go, what to click, what happens next, and what to do if the control is missing or fails." },
          { type: "h2", text: "Member Home and navigation" },
          { type: "walkthrough", title: "Open your member workspace", steps: [
            { where: "Member Login", action: "Sign in, then select Member Home from the member shell.", result: "Member Home opens with your feed, identity, activity, shortcuts, and community navigation.", fix: "If the page loops or looks stale, refresh once, then sign out and back in to the intended account." },
            { where: "Left navigation", action: "Choose a section under TPI, Video & Studio, Community, Content Tools, or You.", result: "The selected public feature opens in the same member session.", fix: "A missing link usually means the account does not have that feature entitlement or the feature is not live yet." }
          ] },
          { type: "h2", text: "Profile and account settings" },
          { type: "walkthrough", title: "Update your member identity", steps: [
            { where: "You → Profile", action: "Open Profile, choose Update Profile, and edit your name, bio, avatar, banner, or public details.", result: "Your public profile updates without changing your private account credentials.", fix: "If a photo does not save, keep the original file, note the format and browser, and use member support." },
            { where: "You → Settings", action: "Open Settings for password, theme, Messenger blocks, and account preferences.", result: "The preference is saved to your member account and may follow you across TPI pages.", fix: "Never send a password or recovery code to support; report only the visible message and account username." }
          ] },
          { type: "h2", text: "Community Feed" },
          { type: "walkthrough", title: "Create a useful post", steps: [
            { where: "Member Home → Feed", action: "Select the post composer, write the context, then use Photo, Video, File, or Link when you need an attachment.", result: "The selected media is staged for the post and a link may receive a preview when its source provides safe metadata.", fix: "If the picker does not open, refresh once and check browser permissions. If a preview is unavailable, keep the clickable URL and report the post URL." },
            { where: "Post actions", action: "Publish, then use Comment, Reaction, Share, or the post menu to participate or edit when available.", result: "The post appears in the feed and its activity remains connected to the original post.", fix: "Edit the original when possible instead of publishing a duplicate correction." }
          ] },
          { type: "h2", text: "Messenger, Friends, and notifications" },
          { type: "walkthrough", title: "Start and manage a private conversation", steps: [
            { where: "Community → Chat", action: "Open Messenger, select a friend or search for a member, and open the intended thread.", result: "The conversation opens in Chats and can be revisited later.", fix: "Confirm the avatar and username before sending anything private." },
            { where: "Thread controls", action: "Send text or approved attachments; use block, mute, leave, or report controls when needed.", result: "The selected boundary applies to that conversation or member relationship.", fix: "Do not paste passwords, recovery codes, or private client material into a message." },
            { where: "Community → Friends / Notifications", action: "Review requests, connections, and activity alerts from the member navigation.", result: "You can accept, decline, remove, or follow the linked activity without exposing private profile data.", fix: "Report suspicious or stale notifications with the text, time, and page link." }
          ] },
          { type: "h2", text: "Media, saved items, and files" },
          { type: "walkthrough", title: "Find, save, upload, and return to media", steps: [
            { where: "Video & Studio / Photos & video", action: "Open TPI Videos, Reels, ParaTube, or a post containing media and use the available player or preview controls.", result: "The media opens in its intended public or member-only context.", fix: "Use the direct fallback link when an external host blocks embedding; do not download from an unfamiliar destination." },
            { where: "You → Saved Items or Watch History", action: "Choose Save on supported content, then return through Saved Items or Watch History.", result: "Your return shortcut is stored separately from the original item’s visibility or permissions.", fix: "If the item is gone, the source may have changed or become unavailable; report the title and page." },
            { where: "Community composer / Messenger / Shared Files", action: "Choose Photo, Video, File, or Link and wait for the selected file or URL to appear before sending or posting.", result: "The attachment is associated with the post, message, or shared-file destination.", fix: "Check file type, size, permissions, and browser picker behavior before retrying." }
          ] },
          { type: "h2", text: "Events and live video" },
          { type: "walkthrough", title: "Find and evaluate an event", steps: [
            { where: "Community → Events", action: "Open Events, review the featured item or event cards, and use category, location, distance, and date information.", result: "The directory shows current event details and a source link when available.", fix: "If a date is invalid or stale, do not rely on the card; report the event title and source URL." },
            { where: "Event card or Live Video", action: "Select View Event or the live-video entry and read the access, time, and participation instructions before joining.", result: "You are taken to the event source or the current TPI live-video state.", fix: "Coming Soon is an availability state, not an invitation to bypass access controls." }
          ] },
          { type: "h2", text: "Research and education" },
          { type: "walkthrough", title: "Learn, search, and document responsibly", steps: [
            { where: "TPI → Education Center / Ghostology", action: "Choose a lesson or field guide and follow its reading, reflection, and safety sections in order.", result: "The lesson gives you terminology, method, context, and limits before field application.", fix: "Treat a lesson as method guidance, not as proof of a paranormal conclusion." },
            { where: "TPI → Repository / Haunted Locations / Search", action: "Search by source, title, location, or topic and compare the record with its context and date.", result: "You can open the supporting material and keep a traceable research path.", fix: "Separate an account, an analysis, and an unresolved question in your notes." },
            { where: "TPI → Paranormal Teams / Standards & Ethics", action: "Review team information, permissions, safety standards, and conduct expectations before participating.", result: "You understand the participation path without assuming a badge or listing grants authority.", fix: "Use member support for application questions and reporting for conduct or privacy concerns." }
          ] },
          { type: "h2", text: "StudioFlow Creator Studio" },
          { type: "walkthrough", title: "Open and use StudioFlow", steps: [
            { where: "Video & Studio → TPI Creator Studio", action: "Open Creator Studio with the eligible member account and choose a Studio or create one when prompted.", result: "StudioFlow opens with scenes, the program stage, production controls, and studio media.", fix: "If access is denied or a control is absent, verify the account entitlement; do not clear browser storage or delete a Studio." },
            { where: "Scenes and program stage", action: "Select a scene, add yourself or a guest, choose a layout, and use Edit layout for camera or media placement.", result: "The selected scene becomes the program view and saved layout geometry remains available after refresh.", fix: "Save the layout before switching Studios; report the visible state if a save fails." },
            { where: "Media assets / Voice FX / Recording", action: "Load intro/outro media, choose assets, test microphone and camera, then record or go live only after the stage preview is correct.", result: "The production uses the selected scene, media, audio settings, and destination state.", fix: "Keep recordings backed up and never troubleshoot a valuable Studio by deleting its data." }
          ] },
          { type: "h2", text: "Nova Editorial Workspace" },
          { type: "walkthrough", title: "Open Nova and begin editorial work", steps: [
            { where: "Member Home → Content Tools", action: "Select Nova Editorial Workspace in the left navigation.", result: "The standalone Nova application opens at nova.paranormalinitiative.com.", fix: "If the link or workspace is missing, the current account does not have contributor access or the session is stale." },
            { where: "Nova → Documents or Slides", action: "Choose New document, open an existing draft, or switch to Slides for presentation work.", result: "Nova stores structured editorial work in the selected workspace.", fix: "If Nova shows an access gate, sign in with the intended approved account and do not attempt to bypass it." },
            { where: "Editorial workflow", action: "Save a draft, follow the review path, and publish only when the content and destination are ready.", result: "The work moves through the available editorial state instead of being treated as an unreviewed public page.", fix: "Use the Nova Help guide for the exact editor workflow and member support for access problems." }
          ] },
          { type: "h2", text: "Groups, Pages, and staged features" },
          { type: "walkthrough", title: "Know what is actually available", steps: [
            { where: "Member navigation", action: "Use only controls that appear for the current account and release.", result: "Public help matches the live product instead of promising a feature that is still being designed.", fix: "If a guide says a feature is planned, do not look for a hidden route or try to create it through another tool." },
            { where: "Pages and Groups", action: "At present, TPI does not expose a live public Create Group or Create Page workflow.", result: "There is no honest step-by-step group creation process to follow yet.", fix: "When Groups are released, this section should be replaced with a real permission, creation, moderation, and deletion walkthrough." },
            { where: "Help Center → Member support", action: "Report a missing or confusing public control with the URL, account type, browser, visible message, and expected result.", result: "The issue can be routed without exposing credentials or private member data.", fix: "Do not use the protected Administration Center or Help Desk unless you are authorized staff." }
          ] }
        ]
      },
      {
        id: "recover-account",
        category: "account-access",
        title: "Login, recovery & security",
        excerpt: "Sign in, recover access, and protect your TPI account when something does not look right.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Start at Member Login for ordinary sign-in, password recovery, and account access help. The recovery flow is designed to avoid revealing whether an account exists to an unauthenticated visitor." },
          { type: "h2", text: "Keep the account secure" },
          { type: "ul", items: ["Use a unique password and never share it with another member or anyone claiming to be support.", "Review the browser address before entering credentials and sign out on shared devices.", "Treat unexpected password, recovery, or access messages as suspicious until verified through the TPI site."] },
          { type: "h2", text: "If recovery does not work" },
          { type: "p", text: "Open a member support request and include the username or email you used, the approximate time of the last successful sign-in, and the exact message you see. Never include your password, a recovery token, or a screenshot containing private credentials." },
          { type: "callout", tone: "warning", title: "Account safety", text: "TPI support will not ask you to send a password. If a message asks for one, treat it as suspicious and report it." }
        ]
      },
      {
        id: "manage-profile-theme",
        category: "account-access",
        title: "Your profile",
        excerpt: "Update your public member identity, short bio, avatar, background, and TPI theme settings.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Your Profile is where your member identity and public profile details live. Settings holds login preferences and the saved color theme used across the site." },
          { type: "h2", text: "Profile versus Settings" },
          { type: "ul", items: ["Profile: your display identity, bio, photo, honors, and member-facing details.", "Settings: username, password, account preferences, Messenger blocks, and Color Theme.", "Home: your member feed and the quickest route back to community activity."] },
          { type: "h2", text: "Theme support" },
          { type: "p", text: "TPI supports Cryptid & Folklore, Gothic Séance, Cosmic Horror, Asylum & Investigation, Field Operations, and Gothic Night. The Help Center follows the same saved theme preference." }
        ]
      },
      {
        id: "community-feed-messenger",
        category: "community",
        title: "Use the Community Feed and Messenger",
        excerpt: "Post, comment, react, and move into private conversations while keeping community boundaries in view.",
        updated: "November 14, 2026",
        popular: true,
        body: [
          { type: "p", text: "The Community Feed is TPI’s member discussion space. Messenger is available from the member shell and lets you move a conversation into a private thread when appropriate." },
          { type: "h2", text: "A good first post" },
          { type: "p", text: "Lead with context: what happened, where and when it happened, what was observed directly, and what remains uncertain. Avoid posting private client details, exact addresses, or claims that could put someone at risk." },
          { type: "h2", text: "When to use Messenger" },
          { type: "p", text: "Use Messenger for member-to-member coordination that does not belong in a public post. Keep the same consent, privacy, and conduct expectations in private conversations." },
          { type: "callout", tone: "info", title: "Need to report something?", text: "Use the Privacy, safety & reporting section for the right escalation path. Moderation and support are not the same as emergency services." }
        ]
      },
      {
        id: "friends-notifications",
        category: "community",
        title: "Find Friends, notifications, and saved activity",
        excerpt: "Understand the member tools that help you keep up with conversations and people you follow.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "The member shell groups social tools under Community and You. Friends helps you find and manage connections; Notifications keeps track of activity that needs your attention." },
          { type: "h2", text: "If a notification looks wrong" },
          { type: "p", text: "Open the linked activity first. If a link is missing, stale, or points to content you should not be able to view, report it through member support with the notification text and time." }
        ]
      },
      {
        id: "start-education-center",
        category: "research-education",
        title: "Start with the Education Center",
        excerpt: "Choose a learning path through Ghostology 101, research methods, equipment, documentation, and field safety.",
        updated: "November 14, 2026",
        popular: true,
        body: [
          { type: "p", text: "The Education Center is the best starting point for learning how TPI approaches paranormal investigation and research. It includes foundational lessons, equipment context, documentation, and responsible fieldwork." },
          { type: "h2", text: "Suggested first steps" },
          { type: "ol", items: ["Read What Is Paranormal Investigation?", "Review observation, note-taking, and professional documentation.", "Learn what common equipment actually measures.", "Read field safety, permission, and ethics guidance before planning an investigation."] },
          { type: "h2", text: "Research is a process" },
          { type: "p", text: "TPI resources are meant to improve questions, documentation, and review. They do not promise a paranormal explanation for every unusual experience." }
        ]
      },
      {
        id: "field-safety-permission",
        category: "research-education",
        title: "Follow field safety and permission standards",
        excerpt: "The non-negotiable basics for entering locations, working with witnesses, and protecting people during an investigation.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Never investigate a location without appropriate permission. Treat witnesses, residents, clients, and other investigators with dignity, and stop when a situation becomes unsafe or falls outside your role." },
          { type: "h2", text: "Pause the investigation when" },
          { type: "ul", items: ["There is a medical, mental-health, electrical, structural, environmental, or immediate personal-safety concern.", "A client is becoming more distressed because of the investigation.", "You do not have permission to enter, record, publish, or share the material.", "The team is being asked to diagnose, guarantee, or make a claim beyond its competence."] },
          { type: "callout", tone: "warning", title: "Safety comes first", text: "TPI is not an emergency service. Contact emergency services or an appropriate qualified professional when someone is in immediate danger." }
        ]
      },
      {
        id: "creator-studio-overview",
        category: "apps-studio",
        title: "Get oriented with Creator Studio",
        excerpt: "A first look at StudioFlow, programs, scenes, media, and the member access boundary.",
        updated: "November 14, 2026",
        popular: true,
        body: [
          { type: "p", text: "Creator Studio is TPI’s owner-facing broadcast and recording workspace. It brings together a studio, scenes, media, recording controls, and live-production tools for eligible members." },
          { type: "h2", text: "Before you open Studio" },
          { type: "ul", items: ["Use the same member account that has access to Creator Studio.", "Allow microphone or camera access only when the workflow calls for it.", "Keep important recordings backed up and do not use another member’s studio without permission.", "If a control is missing, confirm your role or entitlement before treating it as a bug."] },
          { type: "h2", text: "Report a Studio issue" },
          { type: "p", text: "Include the studio or project name, the control you used, what happened, browser/device details, and whether a recording or other data could be affected. Do not delete a studio or recording while troubleshooting." }
        ]
      },
      {
        id: "nova-editorial-workspace",
        category: "apps-studio",
        title: "Use the Nova Editorial Workspace",
        excerpt: "Open the Nova Editorial Workspace from Member Home and learn the contributor writing, review, and publishing path.",
        updated: "December 26, 2026",
        popular: true,
        body: [
          { type: "p", text: "The Nova editor is called the Nova Editorial Workspace. It is TPI’s contributor-oriented writing, review, and publishing workspace." },
          { type: "h2", text: "Open the Nova Editorial Workspace" },
          { type: "image", src: "/assets/help-center/nova/nova-member-home-content-tools.png", width: 270, height: 915, alt: "The TPI member navigation with Content Tools and Nova Editorial Workspace visible.", caption: "Where to go: in Member Home, scroll the left navigation to Content Tools.", callouts: [{ number: 1, x: 45, y: 63, labelX: 76, labelY: 61, text: "Select Nova Editorial Workspace under Content Tools." }] },
          { type: "ol", items: ["Sign in to the member account that has contributor access.", "Open Member Home and look at the left navigation.", "Under Content Tools, select Nova Editorial Workspace. This opens the standalone Nova application at nova.paranormalinitiative.com."] },
          { type: "image", src: "/assets/help-center/nova/nova-editorial-workspace.png", width: 1440, height: 915, alt: "The Nova Editorial Workspace Documents view.", caption: "What happens next: Nova opens to the Editorial Workspace, where Documents and Slides are available according to your access.", callouts: [{ number: 1, x: 9, y: 24, labelX: 24, labelY: 18, text: "Documents is the main writing workspace." }, { number: 2, x: 24, y: 24, labelX: 39, labelY: 31, text: "Slides opens the presentation workspace." }] },
          { type: "p", text: "Use the direct link below, or continue with the navigation steps above." },
          { type: "link", href: "https://nova.paranormalinitiative.com/", text: "Open Nova Editorial Workspace" },
          { type: "link", href: "/help-center-article.html?id=nova-editorial-workspace", text: "Read Nova Editorial Workspace Help" },
          { type: "link", href: "/help-center-category.html?id=apps-studio", text: "Browse Apps & Studio Help" },
          { type: "h2", text: "If you cannot open Nova" },
          { type: "image", src: "/assets/help-center/nova/nova-contributor-access-gate.png", width: 1440, height: 915, alt: "The Contributor Tools access gate with Sign In and Create Free Account options.", caption: "Common problem: this access gate means the current session is not authorized for the Editorial Workspace.", callouts: [{ number: 1, x: 50, y: 52, labelX: 72, labelY: 46, text: "Sign in with the member account that has contributor access." }, { number: 2, x: 50, y: 58, labelX: 72, labelY: 64, text: "Create Free Account is for new members, not an access bypass." }] },
          { type: "p", text: "Confirm that you are signed in to the intended member account and that your contributor access is active. If Content Tools or Nova Editorial Workspace is not visible, your account does not currently have the required contributor capability. Use member support and include the page URL and account username; never try to bypass the access gate." }
        ]
      },
      {
        id: "privacy-community-boundaries",
        category: "privacy-safety",
        title: "Protect privacy in TPI community spaces",
        excerpt: "What not to share in posts, profiles, Messenger, reports, and public research material.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "A paranormal story can involve a real home, family, client, witness, or vulnerable person. Protecting their privacy is part of responsible investigation and community participation." },
          { type: "h2", text: "Do not publish" },
          { type: "ul", items: ["Exact residential addresses, private contact information, or identifying client details without clear permission.", "Private messages, photos, recordings, or documents that another person shared with a reasonable expectation of privacy.", "Medical, mental-health, legal, or safety claims about another person.", "Passwords, recovery codes, session details, or screenshots that expose account access."] },
          { type: "h2", text: "When in doubt" },
          { type: "p", text: "Pause publication and ask for consent or contact member support. Removing identifying details is not always enough if the surrounding story still makes a person easy to recognize." }
        ]
      },
      {
        id: "report-bug-community-issue",
        category: "privacy-safety",
        title: "Reporting a bug or community issue",
        excerpt: "Choose the right route for a broken feature, harmful content, privacy concern, or account problem.",
        updated: "November 14, 2026",
        popular: true,
        body: [
          { type: "p", text: "Use Report a Bug for a broken button, page, layout, media control, or other product behavior. Use member support for account access, privacy, safety, or questions that need a human response." },
          { type: "h2", text: "Include useful evidence" },
          { type: "ul", items: ["The page or feature name and a link if possible.", "The steps that led to the problem.", "What you expected and what actually happened.", "Browser, device, and approximate time.", "A screenshot only after checking that it does not expose passwords, private messages, or unrelated personal information."] },
          { type: "callout", tone: "warning", title: "Urgent safety concerns", text: "TPI support is not emergency response. If someone is in immediate danger, contact emergency services or an appropriate qualified professional first." }
        ]
      },
      {
        id: "member-home-dashboard",
        category: "getting-started",
        title: "Home Page and Member Home",
        excerpt: "Use your TPI home page to reach the feed, activity, profile, saved content, settings, and community shortcuts.",
        updated: "December 26, 2026",
        body: [
          { type: "p", text: "Member Home is the signed-in starting point for your TPI activity. It keeps your community feed, recent activity, member identity, saved items, and key shortcuts in one place." },
          { type: "h2", text: "What lives where" },
          { type: "ul", items: ["Home: your member-facing activity and community starting point.", "Profile: your public member identity, bio, photo, and profile details.", "Saved and Watch History: your personal reading and viewing shortcuts.", "Content Tools: Nova Editorial Workspace, when contributor access is active.", "Settings: account, theme, privacy, Messenger blocks, and preferences.", "Help Center: member instructions, policies, and reporting routes."] },
          { type: "h2", text: "If something is missing" },
          { type: "p", text: "Check that you are signed in to the intended account, refresh once, and search the Help Center by the feature name. If the control is still missing, use member support rather than trying an administrative route." }
        ]
      },
      {
        id: "member-navigation-map",
        category: "getting-started",
        title: "Understand the member navigation",
        excerpt: "What the TPI left navigation means and which areas are public, member-only, contributor-only, or staff-only.",
        updated: "December 26, 2026",
        body: [
          { type: "p", text: "The left navigation is organized by the kind of task you are trying to do: learn about TPI, use media and apps, participate in the community, manage your own member space, or get help." },
          { type: "h2", text: "Navigation groups" },
          { type: "ul", items: ["TPI: public information, Education Center, Repository, Haunted Locations, teams, standards, and search.", "Video & Studio: TPI media, Reels, and Creator Studio when your account is eligible.", "Community: events, ParaNews, ParaTube, Chat, Friends, and reporting.", "Content Tools: Nova Editorial Workspace only when contributor access is active. To open it, go to Member Home, open the left navigation, and select Nova Editorial Workspace under Content Tools.", "You: Profile, Saved, Watch History, Settings, Help Center, and Log Out."] },
          { type: "p", text: "Some links are intentionally hidden until the server confirms the account’s access. That is expected and protects member and staff boundaries." }
        ]
      },
      {
        id: "change-member-password",
        category: "account-access",
        title: "Change your password safely",
        excerpt: "Use the account settings flow and protect your account when you believe someone else may know the password.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Change your password from the member account settings flow when you can still sign in. Use a unique password that you do not reuse on another service." },
          { type: "h2", text: "After a suspected compromise" },
          { type: "ol", items: ["Change the TPI password from a trusted device.", "Sign out of other sessions if the account flow offers that control.", "Review profile and contact details for changes you did not make.", "Report suspicious messages, posts, or profile changes through member support."] },
          { type: "callout", tone: "warning", title: "Never send the password", text: "TPI staff do not need your password to investigate an account issue. Do not email or message it." }
        ]
      },
      {
        id: "login-troubleshooting",
        category: "account-access",
        title: "Troubleshoot sign-in without weakening account security",
        excerpt: "A practical checklist for login errors, stale sessions, browser issues, and recovery loops.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Start with the exact message shown on Member Login. Do not repeatedly guess a password or use a different person’s account to test access." },
          { type: "h2", text: "Try these safe checks" },
          { type: "ul", items: ["Confirm the username spelling and use the supported Member Login page.", "Refresh the page and try a private browser window if the session appears stale.", "Disable an extension only if it is known to interfere with forms; do not install unknown software.", "Use password recovery rather than creating duplicate accounts.", "If the issue continues, send the route, time, browser, and exact error to member support without credentials."] }
        ]
      },
      {
        id: "community-posts-comments-reactions",
        category: "community",
        title: "Create, edit, and participate in Community Feed posts",
        excerpt: "Use posts, comments, and reactions to share useful observations without overwhelming or exposing other members.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "The Community Feed works best when posts give readers enough context to understand what was observed and what remains uncertain." },
          { type: "h2", text: "Before you publish" },
          { type: "ul", items: ["Choose a clear title and explain the time, place at a safe level of detail, and direct observation.", "Separate evidence from interpretation and label speculation as speculation.", "Check images, links, and attachments for private information before posting.", "Use comments for focused follow-up instead of repeating the entire post.", "Use reactions as lightweight acknowledgement; they are not evidence or endorsement."] },
          { type: "h2", text: "If you need to correct something" },
          { type: "p", text: "Edit the post when the feature allows it, add a clear correction, or report the issue if the content cannot be corrected. Do not publish a second copy that leaves the incorrect version circulating without context." }
        ]
      },
      {
        id: "messenger-blocks-and-boundaries",
        category: "community",
        title: "Manage Messenger boundaries and member blocks",
        excerpt: "Understand private conversations, member-to-member blocks, and when a concern belongs in a report.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Messenger is for private member-to-member conversation, not a replacement for emergency support or a private channel for bypassing community standards." },
          { type: "h2", text: "Use the right control" },
          { type: "ul", items: ["Mute or leave a conversation when you simply need less activity.", "Use the member-to-member block control when another member should not contact you.", "Report harassment, threats, non-consensual sharing, or other policy concerns through the reporting route.", "Do not forward private messages or screenshots without a clear safety or support reason."] },
          { type: "callout", tone: "info", title: "Privacy first", text: "When you contact support, describe the minimum necessary facts. Do not paste an entire private conversation unless the authorized support route specifically asks for a safe excerpt." }
        ]
      },
      {
        id: "repository-and-evidence-guides",
        category: "research-education",
        title: "Use the Repository and evidence resources",
        excerpt: "Find reference material, terminology, evidence guidance, and investigation context without treating a catalog as a conclusion.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "The Repository is a reference surface. Use it to compare terminology, methods, source material, and documentation approaches rather than to prove a preferred explanation." },
          { type: "h2", text: "Read critically" },
          { type: "ul", items: ["Check the source, date, author, and context of a claim.", "Separate an eyewitness account from an analysis or later retelling.", "Look for alternative explanations and missing data.", "Keep notes that allow another person to understand how you reached an interpretation."] }
        ]
      },
      {
        id: "equipment-and-documentation",
        category: "research-education",
        title: "Choose equipment and document an investigation",
        excerpt: "A grounded workflow for equipment, notes, timestamps, environmental context, and reviewable field records.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Equipment records a measurement or signal; it does not decide what caused that signal. Document the device, settings, environment, and limits along with the result." },
          { type: "h2", text: "A useful field record includes" },
          { type: "ul", items: ["Permission, location context, date, time, and team members.", "Device model, settings, calibration or baseline notes, and any known limitations.", "Environmental conditions and ordinary activity that could affect the observation.", "Original files and a clear chain of copies or edits.", "A review note that separates observation, analysis, and unresolved questions."] }
        ]
      },
      {
        id: "studio-scenes-recordings-backup",
        category: "apps-studio",
        title: "Work with Studio scenes, media, and recordings",
        excerpt: "Understand the Creator Studio workspace, scene order, media assignments, recordings, and backup expectations.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Creator Studio keeps the current studio configuration separate from your member account and from other studios. Scene order, media assignments, scripts, and recordings should be treated as intentional working data." },
          { type: "h2", text: "Before changing a Studio" },
          { type: "ul", items: ["Confirm the active Studio identity before editing scenes or media.", "Save before switching to another Studio.", "Use the maintained backup and restore flow before deleting or archiving a Studio.", "Verify the recording and media library after a significant change."] },
          { type: "callout", tone: "warning", title: "Do not troubleshoot destructively", text: "If a Studio looks wrong, stop and report the visible state. Do not delete scenes, recordings, or media to make the interface look clean." }
        ]
      },
      {
        id: "privacy-policy-and-community-standards",
        category: "privacy-safety",
        title: "Policies and community standards",
        excerpt: "How privacy, consent, evidence standards, and community conduct work together across TPI spaces.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Privacy and conduct are connected. A post can be on-topic and still be unsafe if it exposes a person, location, or private conversation without consent." },
          { type: "h2", text: "Use the standards before sharing" },
          { type: "ul", items: ["Get permission before recording, entering, naming, or publishing information about a private person or location.", "Avoid harassment, threats, targeted speculation, impersonation, and deliberate misinformation.", "Do not use paranormal language to diagnose or threaten a person.", "When a story involves a vulnerable person, reduce detail and seek appropriate qualified support."] }
        ]
      },
      {
        id: "report-abuse-and-appeal",
        category: "privacy-safety",
        title: "Report abuse, harmful content, or a privacy concern",
        excerpt: "Choose a report route, preserve only safe evidence, and understand what member support can and cannot do.",
        updated: "November 14, 2026",
        popular: true,
        body: [
          { type: "p", text: "Use the reporting route when content or conduct may violate TPI standards, expose private information, threaten someone, or create a safety concern. A report is reviewed; it is not a guarantee of a particular outcome." },
          { type: "h2", text: "Include" },
          { type: "ul", items: ["The account or content link when available.", "A short description of what happened and why it concerns you.", "The approximate time and whether the issue is ongoing.", "A safe screenshot only after removing passwords, private messages, recovery codes, and unrelated personal data."] },
          { type: "h2", text: "If you disagree with an outcome" },
          { type: "p", text: "Reply through the support route with the report reference and the new information that should be reviewed. Do not retaliate against the reported member or publish private moderation correspondence." }
        ]
      },
      {
        id: "watch-save-events",
        category: "media-events",
        title: "Watch, save, and return to TPI media",
        excerpt: "Use TPI Videos, Reels, ParaTube, Saved, and Watch History without losing track of what is public or member-only.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "TPI media appears in several experiences. Use Saved and Watch History for your own return path, and remember that a saved link does not change the access or privacy state of the original item." },
          { type: "h2", text: "If a video will not play" },
          { type: "ol", items: ["Check whether the item is public, member-only, or unavailable.", "Refresh once and confirm your browser allows the supported media controls.", "Try another supported browser or a stable connection.", "Report the title, page, time, device, and visible error instead of repeatedly refreshing a failing player."] }
        ]
      },
      {
        id: "events-and-live-video",
        category: "media-events",
        title: "Use Events and live-video pages",
        excerpt: "Find event details, understand Coming Soon states, and keep event participation separate from emergency communication.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Event pages explain the current schedule, participation details, and any access requirements. A Coming Soon page is an honest availability state, not a broken event registration." },
          { type: "h2", text: "Before joining" },
          { type: "ul", items: ["Read the event time, location or access instructions, and participation expectations.", "Do not share private access links publicly.", "Use the event contact route for event questions and the reporting route for conduct or safety concerns.", "If the event page conflicts with a message, save the page URL and time and contact support."] }
        ]
      },
      {
        id: "teams-and-participation",
        category: "teams-membership",
        title: "Find teams and understand participation paths",
        excerpt: "How Paranormal Teams, contributor work, applications, and member participation connect without granting automatic authority.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Paranormal Teams helps members discover approved team information. A listing, application, badge, or contributor relationship does not automatically grant staff, moderation, or administrative authority." },
          { type: "h2", text: "Choose the right path" },
          { type: "ul", items: ["Use team details and contact links for team-specific questions.", "Use contributor or editorial applications when you want to create TPI content.", "Use member support for an application status or access question.", "Use the safety and reporting route for conduct or privacy concerns involving a team."] }
        ]
      },
      {
        id: "founding-membership-and-applications",
        category: "teams-membership",
        title: "Understand memberships, applications, and entitlements",
        excerpt: "What a membership or approved application may provide, and why access is always checked server-side.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Membership programs and applications describe participation opportunities. They do not override account security, community standards, or a separate feature’s entitlement check." },
          { type: "h2", text: "If access does not match" },
          { type: "ol", items: ["Sign out and back in to the intended member account.", "Read the application or membership status shown in the relevant TPI surface.", "Do not create duplicate accounts or ask another person to share access.", "Send the account username, page, status, and time to member support without sending a password or payment information."] }
        ]
      },
      {
        id: "accessibility-and-supported-browsers",
        category: "accessibility-help",
        title: "Accessibility",
        excerpt: "Use TPI with keyboard navigation, zoom, contrast, mobile layouts, screen readers, and supported browsers.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "TPI pages are designed to remain usable across desktop, tablet, and mobile layouts. Use your browser and operating-system accessibility settings first; they are often more reliable than page-specific workarounds." },
          { type: "h2", text: "Helpful checks" },
          { type: "ul", items: ["Use keyboard focus indicators and the browser zoom control when text or controls are difficult to read.", "Keep the browser current and disable an extension only when it clearly interferes with a page.", "On mobile, open the navigation menu before assuming a link is missing.", "For media, check captions, controls, and the direct fallback link when available.", "Report the page, control name, viewport size, browser, and assistive technology when an accessibility barrier remains."] }
        ]
      },
      {
        id: "clear-cache-without-losing-data",
        category: "accessibility-help",
        title: "Troubleshoot a page without losing member data",
        excerpt: "A careful order of operations for stale pages, broken layouts, missing controls, and local browser state.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Troubleshooting should preserve drafts, recordings, saved preferences, and other member data. Do not clear all browser storage as a first step." },
          { type: "h2", text: "Use this order" },
          { type: "ol", items: ["Record the page URL, visible message, and the action that led to the problem.", "Refresh once and check the same page in a private window if no private draft or recording is at risk.", "Sign out and back in only when the issue is clearly session-related.", "Back up important Creator Studio data before any browser reset.", "Contact member support with the safe evidence and stop if the next suggested step could delete data."] }
        ]
      },
      {
        id: "friending-on-tpi",
        category: "community",
        title: "Friending",
        excerpt: "Send, accept, decline, and manage friend connections while keeping member boundaries clear.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Friends are member connections you have intentionally accepted. TPI uses that relationship to make community interaction and Messenger easier to understand." },
          { type: "h2", text: "Manage a friend request" },
          { type: "ol", items: ["Open the member’s profile or the Friends area from the member navigation.", "Send a request only when you have a legitimate reason to connect.", "Accept a request when you recognize the member and are comfortable connecting.", "Decline or remove a request when you do not want the connection."] },
          { type: "h2", text: "If a connection becomes unsafe" },
          { type: "p", text: "Remove the connection, use the member block control when needed, and report harassment, threats, impersonation, or privacy violations. You never owe another member a reply or a friendship." }
        ]
      },
      {
        id: "manage-account",
        category: "account-access",
        title: "Managing your account",
        excerpt: "Keep your username, password, profile preferences, theme, and sessions under your control.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Your account settings are for managing your own member identity and preferences. They do not grant access to staff tools, Creator Studio, Nova, or the Administration Center." },
          { type: "h2", text: "Account tasks" },
          { type: "ul", items: ["Use Profile for your public name, short bio, avatar, background, and member-facing details.", "Use Settings for your password, theme, Messenger blocks, and account preferences.", "Use Help Center for policies, reporting, and troubleshooting.", "Sign out when using a shared device and do not save credentials in a public browser."] },
          { type: "callout", tone: "info", title: "Access is intentional", text: "If a staff or creator control is missing, do not try to bypass the gate. Confirm the account you are using and contact member support." }
        ]
      },
      {
        id: "messaging-in-tpi",
        category: "community",
        title: "Messaging",
        excerpt: "Use Messenger for friend conversations, intentional direct chats, attachments, and respectful follow-up.",
        updated: "November 14, 2026",
        popular: true,
        body: [
          { type: "p", text: "Messenger is TPI’s private conversation space. The Friends list is the starting point, while a direct chat you intentionally begin with another member remains available in Chats so you can return to it later." },
          { type: "h2", text: "Start and revisit a conversation" },
          { type: "ol", items: ["Open Messenger from the member shell.", "Choose a friend, or search for a member when you have a specific reason to start a direct chat.", "Send the message and use the Chats area to return to that conversation later.", "Use the person’s avatar and name to confirm you are in the intended thread."] },
          { type: "h2", text: "Share safely" },
          { type: "p", text: "Messenger supports text and approved media attachments. Do not send passwords, recovery codes, private client material, or files you do not have permission to share. Use the block and report controls when a conversation crosses a boundary." }
        ]
      },
      {
        id: "tpi-reels",
        category: "media-events",
        title: "Reels",
        excerpt: "Watch short-form TPI video, understand the Reels experience, and report a problem with playback or context.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Reels are short-form video moments in the TPI media experience. They may be educational, investigative, community-focused, or a preview of longer work." },
          { type: "h2", text: "Use Reels responsibly" },
          { type: "ul", items: ["Read the title and description before treating a short clip as a complete account.", "Use Saved or Watch History when you want to return to a Reel.", "Share a Reel with the same privacy and consent expectations as any other TPI media.", "Report a broken player, misleading context, harassment, or privacy concern through the appropriate route."] },
          { type: "p", text: "Creator Studio is the production workspace; Reels is the member-facing viewing experience. A viewer does not need Creator Studio access to watch an available Reel." }
        ]
      },
      {
        id: "tpi-stories",
        category: "media-events",
        title: "Stories",
        excerpt: "Understand short-lived story updates, visibility, and what to do when Stories are not available to your account.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Stories are designed for brief updates that complement, rather than replace, a full Community Feed post. Treat every story as member content with its own privacy and consent considerations." },
          { type: "h2", text: "Before sharing" },
          { type: "ul", items: ["Do not include private addresses, client details, or another person’s image or voice without permission.", "Use a full post when the information needs lasting context, sources, or a detailed correction.", "Remember that a short-lived format is not a private format; share only what you are comfortable placing in the intended audience’s view."] },
          { type: "p", text: "If Stories are not visible in your current TPI account, the feature may be staged for a later release or limited by the current member experience. Do not treat that as permission to bypass an access control; check the Help Center or report the missing control." }
        ]
      },
      {
        id: "photos-on-tpi",
        category: "media-events",
        title: "Photos",
        excerpt: "Upload and share profile or community photos while protecting people, locations, and original evidence.",
        updated: "November 14, 2026",
        body: [
          { type: "p", text: "Photos can appear in your profile, Community Feed posts, comments, Messenger, and other TPI surfaces. Choose the destination deliberately because each surface has a different audience and purpose." },
          { type: "h2", text: "Before uploading" },
          { type: "ul", items: ["Use a supported image format and keep the file within the limit shown by the uploader.", "Check the image for addresses, license plates, documents, private messages, or people who did not consent.", "Keep an original evidence file separate from any cropped, compressed, or annotated sharing copy.", "If an upload previews but does not save, record the page, browser, file type, and visible message and report it."] },
          { type: "callout", tone: "warning", title: "Permission matters", text: "Having a photo does not automatically give you permission to publish it. When a real person or private location is recognizable, get consent or remove identifying detail." }
        ]
      },
      {
        id: "videos-and-external-links",
        category: "media-events",
        title: "Videos",
        excerpt: "Watch TPI, YouTube, and external videos with previews, direct links, and safe fallbacks when a source does not embed.",
        updated: "November 14, 2026",
        popular: true,
        body: [
          { type: "p", text: "TPI can present video from several sources: TPI-hosted media, YouTube, and direct or external links. A preview card helps you identify the source, but it does not guarantee that the source permits in-page playback." },
          { type: "h2", text: "When a video will not play" },
          { type: "ol", items: ["Open the preview details and confirm the source title and link.", "Use the direct fallback link when the external host blocks embedding or requires its own player.", "Refresh once, confirm the browser is current, and try another supported browser if the player remains blank.", "Report the post URL, source URL, browser, time, and visible error instead of repeatedly refreshing a failing player."] },
          { type: "h2", text: "External links" },
          { type: "p", text: "External link previews are convenience features, not endorsements. Check the destination before downloading anything, entering credentials, or sharing personal information." }
        ]
      },
      {
        id: "privacy-and-safety",
        category: "privacy-safety",
        title: "Privacy and safety",
        excerpt: "Protect your account, your community, and the real people behind paranormal stories and investigations.",
        updated: "November 14, 2026",
        popular: true,
        body: [
          { type: "p", text: "TPI brings together real people, unusual experiences, research, and public conversation. Privacy and safety are part of good investigation, not an optional extra." },
          { type: "h2", text: "Protect yourself" },
          { type: "ul", items: ["Use a unique password and keep recovery information private.", "Review the audience before posting, messaging, or uploading media.", "Block or report members who harass, threaten, impersonate, or repeatedly ignore a boundary.", "Do not meet someone in person or enter a location because of pressure from an online conversation."] },
          { type: "h2", text: "Protect other people" },
          { type: "p", text: "Do not publish exact addresses, private contact information, medical or mental-health claims, private recordings, or identifying client details without clear permission. TPI is not an emergency service; contact qualified local help when someone is in immediate danger." }
        ]
      },
    ]
  };
})();
