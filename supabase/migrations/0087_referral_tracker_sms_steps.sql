-- The director's real process has four steps, not two: Initial phone call,
-- SMS 1, Follow-up phone call, SMS 2 (matching the old sheet's "SMS 1 sent"
-- / "SMS 2 sent" columns that 0084's checklist redesign had dropped as
-- clutter — turns out they're an actual step admin ticks off, not
-- incidental detail). phone_call_date/follow_up_call_date already cover the
-- two phone call steps; this just adds the two SMS steps in between/after
-- them, same tick-the-box-and-it-dates-itself pattern as every other step.
alter table referrals add column sms_1_date date;
alter table referrals add column sms_2_date date;
