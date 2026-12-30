-- One-time cleanup: GoHighLevel also syncs in a "contact" for someone who
-- merely commented on or was tagged in a social media post, or who
-- subscribed to the email list — neither is an actual enquiry, and both
-- had been auto-created as ad_lead referral rows before the sync job
-- started filtering on source (see lib/highlevel/sync.ts). Confirmed live
-- this session: every genuine paid-ad enquiry's highlevel_leads.source
-- starts with "Google Ad" or "2-Step Funnel" (one GoHighLevel Survey per
-- ad campaign); anything else (source is null, "Adjust Email Subscriber
-- Form", etc.) was never a real lead.
delete from referrals
where category = 'ad_lead'
  and highlevel_lead_id in (
    select hl.id
    from highlevel_leads hl
    where hl.source is null
       or (hl.source not like 'Google Ad%' and hl.source not like '2-Step Funnel%')
  );
