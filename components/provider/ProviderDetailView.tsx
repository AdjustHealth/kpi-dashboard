import { MeetingNotesCard } from "@/components/provider/MeetingNotesCard";
import { ActionStepsCard } from "@/components/provider/ActionStepsCard";
import { WeeklyScorecardTable, WeekMetrics } from "@/components/provider/PerformanceTable";
import { KpaScorecardTable } from "@/components/provider/KpaScorecardTable";
import { AdminSharedComplianceTable } from "@/components/provider/AdminSharedComplianceTable";
import { CancellationsTable, CancellationEventRow } from "@/components/clinic/CancellationsTable";
import { Card } from "@/components/ui/Card";
import { NewPatientsCard } from "@/components/provider/NewPatientsCard";
import { ProviderCharts } from "@/components/provider/ProviderCharts";
import { AdminPerformanceCharts } from "@/components/provider/AdminPerformanceCharts";
import { SpecialtyKpiCard } from "@/components/provider/SpecialtyKpiCard";
import { ProgrammingPrepCard } from "@/components/provider/ProgrammingPrepCard";
import { BonusTierCard } from "@/components/provider/BonusTierCard";
import { ClinicAnalysisCard } from "@/components/provider/ClinicAnalysisCard";
import { SeniorHeroSummary } from "@/components/provider/SeniorHeroSummary";
import { GoalsCard } from "@/components/provider/GoalsCard";
import { WeeklyTrainingPlanCard } from "@/components/training/WeeklyTrainingPlanCard";
import { COMPLIANCE_FIELDS, metricFieldsForRole, kpaGroupsForRole, multiDiscKeysForRole, ProviderMeetingNotes } from "@/lib/providerSchema";
import { getEffectiveTargets } from "@/lib/defaultTargets";
import { computeSpecialtyCalcMetrics, turnoverWithAddition } from "@/lib/providerCalc";
import { Provider } from "@/lib/types";
import { ClinicWeekRow } from "@/lib/clinicData";
import { TrainingTopic } from "@/lib/trainingData";
import { TrainingPlanEntry } from "@/lib/trainingPlan";

function SectionLabel({ children }: { children: string }) {
  return <h2 className="text-sm font-semibold text-foreground">{children}</h2>;
}

export function ProviderDetailView({
  provider,
  week,
  history,
  currentMeetingNotes,
  previousMeetingNotes,
  sixWeekReviewNames,
  sixWeekReviewWeek,
  notRebookedClients,
  dropOutRateHistory,
  clinicHistory,
  seniorSince,
  roleTargets,
  adminCancellations,
  generalAgendaText,
  previousAgendaItems,
  previousGeneralAgendaText,
  trainingPlan,
  variant,
}: {
  provider: Provider;
  week: string;
  history: WeekMetrics[];
  currentMeetingNotes: ProviderMeetingNotes;
  /** Last week's meeting_notes — source for ActionStepsCard's/Action Plan's auto carry-forward. */
  previousMeetingNotes?: ProviderMeetingNotes;
  /** New patient names from exactly 6 weeks ago — due for a 6 week progress check-in. */
  sixWeekReviewNames?: string[];
  sixWeekReviewWeek?: string;
  /** This provider's own cancelled clients with no future booking at all — not scoped to this week. */
  notRebookedClients?: CancellationEventRow[];
  /** Weekly Drop Out Rate trend — see lib/clinicData.ts getDropOutRateHistory. */
  dropOutRateHistory?: { week_ending: string; value: number | null }[];
  clinicHistory?: ClinicWeekRow[];
  /** Only count weeks from this date forward toward bonus-tier cumulative turnover. */
  seniorSince?: string | null;
  /** Role-level target groups (Providers/Senior/Admin) — see lib/targetsSchema.ts. */
  roleTargets?: Record<string, Record<string, unknown>>;
  /** This admin's own cancellation/DNA rows for the week — variant "admin" only. */
  adminCancellations?: CancellationEventRow[];
  /** This week's shared "General" agenda text — same for every provider's meeting, see MeetingNotesCard. */
  generalAgendaText?: string;
  /** Most recent past week's "Individual Agenda Items" text, for auto carry-forward — see findPreviousAgendaItems. */
  previousAgendaItems?: string;
  /** Most recent past week's General Agenda text, only set when this week has no row of its own yet. */
  previousGeneralAgendaText?: string;
  /** This week's Training Plan, embedded directly on a senior physio's meeting sheet — variant "senior" only. Same underlying training_plan rows as the standalone /training/plan board, so an edit here or there shows up in both places. */
  trainingPlan?: {
    topics: TrainingTopic[];
    providers: { id: string; name: string }[];
    entries: TrainingPlanEntry[];
    canEdit: boolean;
    /** Topic ids their own group's whole roster has already ticked off — shown as a green dot in the picker. See lib/trainingData.ts's fullyCompletedTopicIds. */
    completedTopicIds?: Set<string>;
  };
  variant: "standard" | "senior" | "admin";
}) {
  const metricFields = metricFieldsForRole(provider.role, provider.targets);
  const effectiveTargets = getEffectiveTargets(provider, roleTargets);
  const kpaGroups = kpaGroupsForRole(provider.role);
  // Cumulative turnover must only count weeks since this senior physio
  // actually started the role, not the whole fetched history window.
  const bonusHistory = seniorSince ? history.filter((h) => h.week_ending >= seniorSince) : history;
  const bonusClinicHistory = seniorSince
    ? (clinicHistory ?? []).filter((h) => h.week_ending >= seniorSince)
    : (clinicHistory ?? []);
  const currentMetrics = history[history.length - 1]?.metrics ?? {};
  const newPatientNames = currentMetrics.new_patient_names;

  if (variant === "senior") {
    const rawWeeklyTurnover = bonusHistory.map((h) => (typeof h.metrics.turnover === "number" ? h.metrics.turnover : null));
    const weeklyTurnover = turnoverWithAddition(
      rawWeeklyTurnover,
      bonusHistory.map((h) => h.week_ending),
      typeof provider.targets.weekly_turnover_addition === "number" ? provider.targets.weekly_turnover_addition : undefined,
      provider.targets.weekly_turnover_one_off as Record<string, number> | undefined
    );
    const bonusMetricKey = typeof provider.targets.bonus_metric_key === "string" ? provider.targets.bonus_metric_key : null;
    // A calc-source specialty metric (e.g. Marcio's Headache Total = Init + Sub)
    // is never itself written to provider_weekly.metrics — only its manual
    // inputs are. Reading it straight off stored metrics would silently come
    // back null for every week, so recompute it per week the same way
    // SpecialtyKpiCard does for the current week.
    const bonusMetricIsCalc = provider.specialty_metrics?.some((m) => m.key === bonusMetricKey && m.source === "calc") ?? false;
    const bonusMetricHistory = bonusMetricKey
      ? bonusHistory.map((h) => {
          if (bonusMetricIsCalc) {
            const calc = computeSpecialtyCalcMetrics(provider.specialty_metrics ?? [], h.metrics);
            return typeof calc[bonusMetricKey] === "number" ? calc[bonusMetricKey] : null;
          }
          return typeof h.metrics[bonusMetricKey] === "number" ? (h.metrics[bonusMetricKey] as number) : null;
        })
      : undefined;
    return (
      <div className="flex flex-col gap-6 p-8">
        <MeetingNotesCard
          providerId={provider.id}
          week={week}
          initialNotes={currentMeetingNotes}
          discKeys={multiDiscKeysForRole(provider.role)}
          previousMultiDisc={previousMeetingNotes?.multi_disc_utilisation}
          initialGeneralAgendaText={generalAgendaText ?? ""}
          previousAgendaItems={previousAgendaItems}
          previousGeneralAgendaText={previousGeneralAgendaText}
        />

        <div className="flex flex-col gap-4">
          <SectionLabel>Action Plan</SectionLabel>
          <ActionStepsCard
            providerId={provider.id}
            week={week}
            initialNotes={currentMeetingNotes}
            size="large"
            categorized
            showGoals={false}
            previousActionPlan={previousMeetingNotes?.action_plan}
          />
        </div>

        {trainingPlan && (
          <WeeklyTrainingPlanCard
            week={week}
            topics={trainingPlan.topics}
            providers={trainingPlan.providers}
            entries={trainingPlan.entries}
            canEdit={trainingPlan.canEdit}
            completedTopicIds={trainingPlan.completedTopicIds}
            linkToFullPlan
          />
        )}

        {provider.targets.show_programming_prep === true && (
          <ProgrammingPrepCard providerId={provider.id} week={week} initialNotes={currentMeetingNotes} />
        )}

        <SeniorHeroSummary
          targets={provider.targets}
          weeklyTurnover={weeklyTurnover}
          currentMetrics={currentMetrics}
          effectiveTargets={effectiveTargets}
        />

        <div className="flex flex-col gap-4">
          <SectionLabel>Bonus &amp; Growth</SectionLabel>
          <BonusTierCard
            targets={provider.targets}
            weeklyTurnover={weeklyTurnover}
            weekLabels={bonusHistory.map((h) => h.week_ending)}
            jbvHistory={bonusClinicHistory.map((h) => (typeof h.jbv_total === "number" ? h.jbv_total : null))}
            bonusMetricHistory={bonusMetricHistory}
          />
        </div>

        <div className="flex flex-col gap-4">
          <SectionLabel>Specialty &amp; Clinic Context</SectionLabel>
          <SpecialtyKpiCard
            providerId={provider.id}
            week={week}
            specialtyMetrics={provider.specialty_metrics}
            targets={provider.targets}
            initialValues={currentMetrics}
            history={history}
            autoSyncedKeys={["memberships"]}
          />
          {clinicHistory && <ClinicAnalysisCard history={clinicHistory} roleTargets={roleTargets} />}
        </div>

        <div className="flex flex-col gap-4">
          <SectionLabel>KPI Scorecard</SectionLabel>
          <WeeklyScorecardTable
            title="KPI Scorecard"
            fields={metricFields}
            targets={effectiveTargets}
            providerId={provider.id}
            currentWeek={week}
            history={history}
            section="metrics"
          />
          <NewPatientsCard
            names={Array.isArray(newPatientNames) ? (newPatientNames as string[]) : []}
            sixWeekReviewNames={sixWeekReviewNames}
            sixWeekReviewWeek={sixWeekReviewWeek}
          />
          <Card
            title={`Unretained - No Future Booking${notRebookedClients && notRebookedClients.length > 0 ? ` (${notRebookedClients.length})` : ""}`}
          >
            {notRebookedClients && notRebookedClients.length > 0 ? (
              <CancellationsTable rows={notRebookedClients} hideProvider showResolveAction />
            ) : (
              <p className="text-xs text-muted">No clients currently sitting without a future booking.</p>
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <SectionLabel>Compliance &amp; Culture</SectionLabel>
          <WeeklyScorecardTable
            title="Compliance"
            fields={COMPLIANCE_FIELDS}
            targets={{}}
            providerId={provider.id}
            currentWeek={week}
            history={history}
            section="kpas"
          />
          {kpaGroups.map((group) => (
            <KpaScorecardTable
              key={group.title}
              title={group.title}
              fields={group.fields}
              providerId={provider.id}
              currentWeek={week}
              history={history}
              section="kpas"
            />
          ))}
        </div>

        <div className="flex flex-col gap-4">
          <SectionLabel>Performance Trends</SectionLabel>
          <ProviderCharts history={history} showTpr targets={effectiveTargets} dropOutRateHistory={dropOutRateHistory} />
        </div>

        <GoalsCard providerId={provider.id} initialGoals={provider.goals} />

        <div className="flex flex-col gap-4">
          <SectionLabel>Development</SectionLabel>
          <ActionStepsCard
            providerId={provider.id}
            week={week}
            initialNotes={currentMeetingNotes}
            showGoals={false}
            fieldKey="development_action_steps"
            cardTitle="Development Action Steps"
            previousItems={previousMeetingNotes?.development_action_steps}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 p-8">
      <MeetingNotesCard
        providerId={provider.id}
        week={week}
        initialNotes={currentMeetingNotes}
        showMultiDisc={variant !== "admin"}
        discKeys={multiDiscKeysForRole(provider.role)}
        adminMode={variant === "admin"}
        previousMultiDisc={previousMeetingNotes?.multi_disc_utilisation}
        initialGeneralAgendaText={generalAgendaText ?? ""}
        previousAgendaItems={previousAgendaItems}
        previousGeneralAgendaText={previousGeneralAgendaText}
      />

      <ActionStepsCard
        providerId={provider.id}
        week={week}
        initialNotes={currentMeetingNotes}
        showGoals={false}
        previousItems={previousMeetingNotes?.action_steps}
      />

      <WeeklyScorecardTable
        title="KPI Scorecard"
        fields={metricFields}
        targets={effectiveTargets}
        providerId={provider.id}
        currentWeek={week}
        history={history}
        section="metrics"
      />

      {variant !== "admin" && (
        <SpecialtyKpiCard
          providerId={provider.id}
          week={week}
          specialtyMetrics={provider.specialty_metrics}
          targets={provider.targets}
          initialValues={currentMetrics}
          history={history}
        />
      )}

      {variant !== "admin" && (
        <NewPatientsCard
          names={Array.isArray(newPatientNames) ? (newPatientNames as string[]) : []}
          sixWeekReviewNames={sixWeekReviewNames}
          sixWeekReviewWeek={sixWeekReviewWeek}
        />
      )}

      {variant !== "admin" && (
        <Card
          title={`Unretained - No Future Booking${notRebookedClients && notRebookedClients.length > 0 ? ` (${notRebookedClients.length})` : ""}`}
        >
          {notRebookedClients && notRebookedClients.length > 0 ? (
            <CancellationsTable rows={notRebookedClients} hideProvider showResolveAction />
          ) : (
            <p className="text-xs text-muted">No clients currently sitting without a future booking.</p>
          )}
        </Card>
      )}

      {variant === "admin" && clinicHistory && (
        <AdminSharedComplianceTable
          providerId={provider.id}
          currentWeek={week}
          clinicHistory={clinicHistory}
          history={history}
          targets={effectiveTargets}
        />
      )}

      {variant === "admin" && (
        <Card title="This Week's Cancellations Handled">
          {adminCancellations && adminCancellations.length > 0 ? (
            <CancellationsTable rows={adminCancellations} hideHandledBy />
          ) : (
            <p className="text-xs text-muted">No cancellations or DNAs handled by {provider.name} this week.</p>
          )}
        </Card>
      )}

      {variant !== "admin" && (
        <WeeklyScorecardTable
          title="Compliance"
          fields={COMPLIANCE_FIELDS}
          targets={{}}
          providerId={provider.id}
          currentWeek={week}
          history={history}
          section="kpas"
        />
      )}

      {kpaGroups.map((group) => (
        <KpaScorecardTable
          key={group.title}
          title={group.title}
          fields={group.fields}
          providerId={provider.id}
          currentWeek={week}
          history={history}
          section="kpas"
          showNotes={variant === "admin"}
        />
      ))}

      <GoalsCard providerId={provider.id} initialGoals={provider.goals} />

      {variant === "admin" ? (
        <AdminPerformanceCharts history={history} targets={effectiveTargets} />
      ) : (
        <ProviderCharts history={history} targets={effectiveTargets} dropOutRateHistory={dropOutRateHistory} />
      )}

      {variant !== "admin" && (
        <div className="flex flex-col gap-4">
          <SectionLabel>Development</SectionLabel>
          <ActionStepsCard
            providerId={provider.id}
            week={week}
            initialNotes={currentMeetingNotes}
            showGoals={false}
            fieldKey="development_action_steps"
            cardTitle="Development Action Steps"
            previousItems={previousMeetingNotes?.development_action_steps}
          />
        </div>
      )}
    </div>
  );
}
