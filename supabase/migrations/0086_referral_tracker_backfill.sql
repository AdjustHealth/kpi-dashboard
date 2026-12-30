-- phone_normalized mirrors lib/highlevel/phone.ts's normalizePhone (digits only)
-- One-time backfill of the admin team's existing EPC/Workcover/DVA/NDIS/direct
-- referral rows (the "Referred From" = "Referral" rows, i.e. everything in the
-- old Google Sheet that GoHighLevel never saw) into the new Referral Tracker, so
-- it starts up to date instead of empty. Ad-sourced (Google/Meta) rows are never
-- backfilled here — those keep coming in automatically via the daily sync job.
insert into referrals
  (category, first_name, last_name, phone, phone_normalized, service, referral_type,
   referral_date, outcome, nookal_created_date, phone_call_date, follow_up_call_date, notes)
values
  ('other_referral', 'Robert', 'Gibson', '0434 715 282', '0434715282', 'Physio', 'Direct referral', '2026-11-05', 'booked', '2026-11-05', '2026-11-05', NULL, 'he was referred by NDIS support coordinator via email for help with him MS. lm for him to ring.- BOOKED IN'),
  ('other_referral', 'Kyle', 'Oehlers', NULL, NULL, 'Physio', 'Direct referral', '2026-11-08', 'no_answer', '2026-11-08', NULL, '2026-11-18', 'online enquiry. Hi, looking to improve my golf game and my couch recommend working with a physio, is there a physio that might best suit this? Cheers. Mobile: 0403 14 59 incomplete sent email instead — Phone call: emailed'),
  ('other_referral', 'Kyle', 'Paulsen', '0431 773 460', '0431773460', 'Physio', 'Direct referral', '2026-11-04', 'declined', '2026-11-04', '2026-11-11', NULL, 'knows pricing for regular and epc. offered to rebook, but he wants to ring back when he knows he has time. going to try and get EPC referral'),
  ('other_referral', 'Julie', 'Emerson', '0402 376 361', '0402376361', 'Podiatry', 'Direct referral', '2026-11-03', 'booked', '2026-11-03', '2026-11-13', NULL, 'Podiatry provider: Dr Platt'),
  ('other_referral', 'Kerri', 'Gray', '0416 578 025', '0416578025', 'Physio', 'EPC', '2026-11-12', 'booked', '2026-11-12', '2026-11-13', '2026-11-18', NULL),
  ('other_referral', 'Lindley', 'Watts', '0431 630 475', '0431630475', NULL, 'EPC', '2026-11-10', 'declined', '2026-11-10', '2026-11-13', NULL, 'can only use it in 2027. 13/11: doesn''t want to use EPC appts now, feeling really good from Imogen''s treatment earlier in the year, will call next year if needed'),
  ('other_referral', 'Cory', 'Schumacher', '0409 403 025', '0409403025', 'Physio', 'Workcover', '2026-11-10', 'booked', '2026-11-10', '2026-11-13', NULL, NULL),
  ('other_referral', 'Tayla', 'Hart', '0421 732 166', '0421732166', NULL, 'EPC', '2026-11-11', 'booked', '2026-11-11', '2026-11-13', '2026-11-16', NULL),
  ('other_referral', 'Glenys', 'Blake', '0412 281 123', '0412281123', 'Podiatry', 'EPC', '2026-11-12', 'no_answer', '2026-11-12', '2026-11-13', '2026-11-18', 'feel that this is a POD referral. referral is still in referral folder in google drive, until you find out if it is physio or pod referral. 13/11: didn''t pick up, sent sms in physio nookal — Podiatry provider: General'),
  ('other_referral', 'Barbara', 'Talbot', '0408 071 636', '0408071636', NULL, 'Direct referral', '2026-11-12', 'booked', '2026-11-12', '2026-11-13', NULL, NULL),
  ('other_referral', 'Omar', 'Elsayed', '0428 216 255', '0428216255', 'Podiatry', 'DVA', '2026-11-12', 'declined', '2026-11-12', '2026-11-13', NULL, 'Podiatry provider: BIO'),
  ('other_referral', 'Renee', 'Christie', '0414 451 759', '0414451759', 'Physio', 'EPC', '2026-11-26', 'booked', NULL, NULL, NULL, 'booked via phone'),
  ('other_referral', 'Stacey', 'Roach', '0406 456 319', '0406456319', 'Physio', 'Direct referral', '2026-11-13', 'booked', '2026-11-13', '2026-12-15', NULL, NULL),
  ('other_referral', 'Amandeep', 'Singh', '0450 517 171', '0450517171', 'Physio', 'EPC', '2026-11-15', 'booked', '2026-11-15', '2026-12-15', NULL, NULL),
  ('other_referral', 'Bronson', 'Brown', '0435 373 029', '0435373029', 'Physio', 'Direct referral', '2026-11-26', 'no_answer', '2026-11-26', '2026-12-10', '2026-12-23', 'R knee pain. 15/12: call back in a week to book in after chrissie, also wanted to get a care plan'),
  ('other_referral', 'Tommaso', 'Diluzio', '0407 230 999', '0407230999', 'Podiatry', 'Direct referral', '2026-12-11', 'declined', '2026-12-11', '2026-12-15', '2026-12-23', 'just had eye surgery, not organised right now. said they would call back but adding here in case they don''t. 23/12: wife will look into it and see whether they want to book or not in future — Podiatry provider: Dr Platt'),
  ('other_referral', 'Ebony', 'Baumann', '0478 511 095', '0478511095', 'Podiatry', 'Direct referral', '2026-12-11', 'booked', '2026-12-11', '2026-12-15', '2026-12-23', 'Podiatry provider: BIO'),
  ('other_referral', 'Nikki', 'Duncan', '0427 158 850', '0427158850', 'Physio', 'Direct referral', '2026-11-15', 'booked', '2026-11-15', '2026-12-15', '2026-12-23', NULL),
  ('other_referral', 'Erlinda', 'Fusarelli', '0424 245 006', '0424245006', 'Podiatry', 'Direct referral', '2026-12-15', 'no_answer', '2026-12-15', '2026-12-15', '2026-12-23', 'Podiatry provider: Dr Platt'),
  ('other_referral', 'Mary', 'Mccarthy', '0413 025 656', '0413025656', 'Podiatry', 'Direct referral', '2026-12-15', 'declined', '2026-12-15', '2026-12-15', '2026-12-23', 'Podiatry provider: Dr Platt'),
  ('other_referral', 'Magdalena', 'Wystepek', '0425 179 111', '0425179111', NULL, 'Direct referral', '2026-12-21', 'pending', '2026-12-21', '2026-12-21', NULL, NULL),
  ('other_referral', 'Peter', 'Vincetic', '0414 844 857', '0414844857', 'Physio', 'Direct referral', '2026-12-22', 'pending', NULL, '2026-12-22', NULL, 'previous client, used to be on DXC WC. contacting in new year'),
  ('other_referral', 'Prudence', 'Heffernan', '0431 085 980', '0431085980', 'Physio', 'EPC', '2026-12-15', 'pending', '2026-12-15', '2026-12-15', NULL, 'Going away for christmas would like a follow up call mid Jan'),
  ('other_referral', 'Margaret', 'Gregor', '0418 982 189', '0418982189', 'Physio', 'Direct referral', '2026-12-15', 'pending', '2026-12-15', '2026-12-15', NULL, 'has to wait till GP gets back from holidays to get a care plan'),
  ('other_referral', 'Giovanna', 'Fiorile', '0437 460 071', '0437460071', 'Physio', 'EPC', '2026-12-15', 'pending', '2026-12-15', '2026-12-15', NULL, 'putting here on here in case she doesn''t contact us once back from Melbourne in March');
