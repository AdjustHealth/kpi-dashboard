import { AccessContext, Section } from "@/lib/auth/access";

export type NavItem = {
  label: string;
  href: string;
  /** One line shown as the tile's subtitle on the /home hub page — sidebar ignores this. */
  description?: string;
  /** Opens in a new tab instead of client-side routing — for any external link
   * (none currently; both other Adjust Health tools are now fully migrated in). */
  external?: boolean;
};

export type NavGroup = {
  label: string;
  items: NavItem[];
  /** Which business area this group's colour comes from (see SECTION_COLORS) — omitted for Overview and Configuration, which stay neutral. */
  colorKey?: Section;
};

/** One accent colour per grantable business area, so a director looking at
 * the full nav (or the Home hub, which shows every group at once) can tell
 * areas apart at a glance. Each is a stop along Adjust's own brand gradient
 * (lime --accent to mint --accent-secondary, the same one the marketing
 * site's "Get Better. Get Moving. Get Strong." headline uses) rather than
 * an arbitrary rainbow — every colour here is recognisably "an Adjust
 * colour". Overview and Configuration deliberately have none: Overview is
 * just "you, home", and Configuration is a system area, not a business one. */
export const SECTION_COLORS: Record<Section, string> = {
  data_entry: "#a6e22e",
  clinic_reports: "#8fdf43",
  meetings: "#78dc59",
  team: "#62d96e",
  adjust_gym: "#4bd684",
  assessment_tool: "#34d399",
  // Shares Clinic Reports' own colour — a specialty_services-only grant
  // still shows as a (narrower) Clinic Reports group, not a separate area.
  specialty_services: "#8fdf43",
  // Its own stop along the gradient, between Team and Adjust Gym — Clinical
  // Training is its own grantable area now (see TEAM_GROUP/CLINICAL_TRAINING_GROUP
  // below), not a narrower view of Team the way specialty_services is of
  // Clinic Reports, since a login can have one without the other either way.
  clinical_training: "#57d879",
  // Its own stop further along the gradient — marketing is run by the
  // director and his business partner, not clinical staff, so it doesn't
  // share a colour with any clinic/team area.
  marketing: "#2fd39e",
  // Never actually looked up — the Referral Tracker nav item nests inside
  // marketingGroup() below and uses Marketing's own colour, so the two
  // GoHighLevel-adjacent pages read as one area in the sidebar (per the
  // director's "too many side tabs" feedback) while staying independently
  // grantable sections underneath. Present only because SECTION_COLORS is
  // a Record over every Section.
  referrals: "#2fd39e",
};

const ADJUST_GYM_GROUP: NavGroup = {
  label: "Adjust Gym",
  colorKey: "adjust_gym",
  items: [
    { label: "Dashboard", href: "/gym/dashboard", description: "Paid members, what needs programming, coach workload" },
    { label: "My List", href: "/gym/mine", description: "Your week: overdue, due by Monday, holds ending" },
    { label: "Members", href: "/gym", description: "Everyone, plus on hold, cancelled and block history" },
    { label: "Meeting Notes", href: "/gym/meetings", description: "Weekly agenda and notes" },
    { label: "Rules", href: "/gym/rules", description: "Programming standards reference" },
  ],
};

const ASSESSMENT_TOOL_GROUP: NavGroup = {
  label: "Assessment Tool",
  colorKey: "assessment_tool",
  items: [{ label: "Assessments", href: "/assessments", description: "Start a new assessment or open a saved one" }],
};

/** Its own nav area per the clinic's own request — these aren't scored
 * assessments, they're consult documentation, so they don't belong under
 * "Assessment Tool" even though they share the same section grant (whoever
 * runs assessments is the same physio audience) and the same underlying
 * assessments table (a different assess_type, filtered out of the
 * Assessments list — see app/(app)/assessments/page.tsx). */
const CONSULTATION_TEMPLATES_GROUP: NavGroup = {
  label: "Consultation Templates",
  colorKey: "assessment_tool",
  items: [{ label: "Initial Consultation", href: "/consultation-templates", description: "Client-centred consult notes, patient reports and Nookal docs" }],
};

const DATA_ENTRY_GROUP: NavGroup = {
  label: "Data Entry",
  colorKey: "data_entry",
  items: [{ label: "Weekly Input", href: "/inputs", description: "Upload this week's Nookal reports" }],
};

const SPECIALTY_SERVICES_ITEM: NavItem = {
  label: "Specialty Services",
  href: "/clinic/specialty",
  description: "Specialty consults and JBV growth",
};

/**
 * Full "clinic_reports" unlocks every Clinic Reports page. A
 * specialty_services-only grant (no clinic_reports) unlocks just Specialty
 * Services on its own — same "one narrower grant carves a single page out
 * of a wider section" pattern as Marcio's physio/massage/ep-only Meetings
 * access below. See requireAnySection() in lib/auth/access.ts for the page
 * side of this.
 */
function clinicReportsGroup(access: AccessContext): NavGroup | null {
  if (hasSection(access, "clinic_reports")) {
    return {
      label: "Clinic Reports",
      colorKey: "clinic_reports",
      items: [
        { label: "Dashboard", href: "/dashboard", description: "Clinic-wide KPIs at a glance" },
        { label: "Revenue", href: "/clinic/revenue", description: "Trend, target and payer mix" },
        { label: "Clinic Health", href: "/clinic/health", description: "Activity, occupancy, retention" },
        SPECIALTY_SERVICES_ITEM,
        { label: "Cancellations", href: "/clinic/cancellations", description: "Every cancellation and DNA" },
        { label: "Quarterly Review", href: "/clinic/quarterly", description: "This quarter vs. last" },
      ],
    };
  }
  if (hasSection(access, "specialty_services")) {
    return { label: "Clinic Reports", colorKey: "clinic_reports", items: [SPECIALTY_SERVICES_ITEM] };
  }
  return null;
}

const TEAM_GROUP: NavGroup = {
  label: "Team",
  colorKey: "team",
  items: [{ label: "Performance Reviews", href: "/reviews", description: "Scheduled reviews and history" }],
};

/**
 * Split out from TEAM_GROUP into its own grantable section — Marcio and Sam
 * (senior physios) need Clinical Training on their own dashboards without
 * also seeing the whole team's Performance Reviews due-dates/history, which
 * used to come bundled together under one "Team" grant. See migration
 * 0052_clinical_training_own_section.sql.
 */
const CLINICAL_TRAINING_GROUP: NavGroup = {
  label: "Clinical Training",
  colorKey: "clinical_training",
  items: [{ label: "Clinical Training", href: "/training", description: "Topics by group, tracked per person" }],
};

/**
 * One "Marketing" nav group covering all three GoHighLevel/analysis pages,
 * so the sidebar doesn't grow a separate top-level entry per sub-feature
 * (per the director's own "don't want too many side tabs" request) — but
 * each item still shows up independently of the other's grant, since
 * "marketing" (ad spend, director/Anika's own analysis) and "referrals"
 * (admin's daily follow-up tracker) stay separately grantable sections,
 * same as how clinicReportsGroup below builds one group from more than one
 * grant. Data Analysis rides on the "marketing" grant too — it's the
 * director/Anika's own monthly ROI view (same audience as Overview), not a
 * third grantable section.
 */
function marketingGroup(access: AccessContext): NavGroup | null {
  const items: NavItem[] = [];
  if (hasSection(access, "marketing")) {
    items.push({ label: "Overview", href: "/marketing", description: "Leads and ad spend from GoHighLevel" });
  }
  if (hasSection(access, "referrals")) {
    items.push({ label: "Referral Tracker", href: "/referrals", description: "New leads and referrals, follow-up status" });
  }
  if (hasSection(access, "marketing")) {
    items.push({ label: "Data Analysis", href: "/marketing/analysis", description: "Leads, bookings, spend and profit by month" });
  }
  return items.length > 0 ? { label: "Marketing", colorKey: "marketing", items } : null;
}

const CONFIGURATION_GROUP: NavGroup = {
  label: "Configuration",
  items: [
    { label: "Targets", href: "/targets", description: "Clinic and role-level targets" },
    { label: "Settings", href: "/settings", description: "Clinic-wide setup" },
  ],
};

/** Meetings' three sub-pages are each gated by their own provider role
 * (Providers covers physio/massage/ep together, since that's always been
 * one page listing all three) rather than by the "meetings" section alone —
 * a login can have Marcio-style partial access (physio/massage/ep, not
 * senior_physio/admin) without full Meetings section access at all. */
function meetingsGroup(access: AccessContext): NavGroup | null {
  // Checked directly rather than trusting allowedProviderRoles to already be
  // pre-widened by getAccessContext() when "meetings" is granted — buildNav()
  // should give the right answer for any AccessContext it's handed, not just
  // ones that went through that one call path.
  const fullAccess = access.isDirector || access.allowedSections.includes("meetings");
  const roles = access.allowedProviderRoles;
  const items: NavItem[] = [];
  if (fullAccess || ["physio", "massage", "ep"].some((r) => roles.includes(r))) {
    items.push({ label: "Providers", href: "/providers", description: "Weekly meetings by provider" });
  }
  if (fullAccess || roles.includes("senior_physio")) {
    items.push({ label: "Senior Physio", href: "/senior", description: "Sam & Marcio - KPIs and bonus tracking" });
  }
  if (fullAccess || roles.includes("admin")) {
    items.push({ label: "Admin", href: "/admin", description: "Weekly meetings by admin staff" });
  }
  return items.length > 0 ? { label: "Meetings", colorKey: "meetings", items } : null;
}

function hasSection(access: AccessContext, section: Section): boolean {
  return access.isDirector || access.allowedSections.includes(section);
}

/** The nav this login actually sees — one source of truth for both the
 * Sidebar and the /home hub tiles. Every group beyond Overview is gated by
 * its own grantable business area (see migration 0039_section_level_access.sql)
 * instead of a single director/restricted split, so two restricted logins
 * can see entirely different sets of groups. Configuration never appears
 * for a non-director login — there's no grant that can unlock it. */
export function buildNav(access: AccessContext): NavGroup[] {
  const groups: NavGroup[] = [
    {
      label: "Overview",
      items: [
        { label: "Home", href: "/home", description: "Your Adjust Hub" },
        // Unconditional — this is identity-scoped (it resolves the login's
        // own provider/coach record), not gated by a grantable section, so
        // it shows for absolutely everyone the same way Home does.
        { label: "My Dashboard", href: "/me", description: "Your own stats, goals, and coaching load" },
      ],
    },
  ];

  if (hasSection(access, "data_entry")) groups.push(DATA_ENTRY_GROUP);
  const clinicReports = clinicReportsGroup(access);
  if (clinicReports) groups.push(clinicReports);

  const meetings = meetingsGroup(access);
  if (meetings) groups.push(meetings);

  if (hasSection(access, "team")) groups.push(TEAM_GROUP);
  if (hasSection(access, "clinical_training")) groups.push(CLINICAL_TRAINING_GROUP);
  if (hasSection(access, "adjust_gym")) groups.push(ADJUST_GYM_GROUP);
  if (hasSection(access, "assessment_tool")) groups.push(ASSESSMENT_TOOL_GROUP, CONSULTATION_TEMPLATES_GROUP);
  const marketing = marketingGroup(access);
  if (marketing) groups.push(marketing);
  if (access.isDirector) groups.push(CONFIGURATION_GROUP);

  return groups;
}
