-- Simplifies the Referral Tracker's follow-up fields into a plain
-- checklist, per the director's feedback right after shipping 0084: no
-- manual date-typing anywhere — ticking a step (Nookal client created,
-- phone call made, follow-up done) stamps today's date automatically
-- (handled in the app, not here), and that date is shown only as a
-- tooltip. follow_up_due_date is dropped entirely: "is this one overdue"
-- is now computed as a fixed number of days after phone_call_date (see
-- lib/referrals.ts) rather than admin-set, since nothing meaningful had
-- been entered into either column yet.
alter table referrals drop column follow_up_due_date;
alter table referrals drop column nookal_client_initials;
alter table referrals add column nookal_created_date date;
