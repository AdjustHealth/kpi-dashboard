-- Second, complete pass over the Clinical Training gap analysis — the
-- first pass (0078) only covered the specific Associate/Senior items the
-- director picked out by name. This finishes the rest of that same
-- analysis across every group: New Grad, the remaining Associate/Senior
-- gaps, Exercise Physiology, and Massage Therapy.
--
-- sort_order ranges continue from where each group already left off
-- (Associate 210+ after 0078's 200-209, Senior 50+ after 0078's 11-42);
-- EP and Massage get fresh 200+ ranges of their own. As with 0078, these
-- numbers are deliberately well past each category's existing range —
-- groupTopicsByCategory (lib/trainingData.ts) buckets by the `category`
-- string and only cares about each category's EARLIEST sort_order for
-- where the whole bucket lands, so these just land at the end of their
-- own category.
insert into training_topics (training_group, category, name, sort_order) values
-- New Grad — foundational/cross-cutting safety topics, alongside the
-- existing Clinical Foundations trio (Outcome Measures, Exercise Rx
-- Fundamentals, Red Flag Screening). Condition-specific gaps (stenosis,
-- OA, etc.) don't fit New Grad's session-structured curriculum the way
-- they do Associate's condition-named topics, so those all landed below
-- instead.
('new_grad', 'Clinical Foundations', 'Pre-Manipulative / Cervical Arterial Dysfunction Screening', 400),
('new_grad', 'Clinical Foundations', 'Falls Risk & Balance Screening — Older Adults', 401),
('new_grad', 'Clinical Foundations', 'Pregnancy & Postnatal Considerations', 402),

-- Associate Physio — the rest of the original gap list the director
-- hadn't picked individually yet.
('associate', 'Spine & Jaw', 'Lumbar Spinal Stenosis / Neurogenic Claudication', 210),
('associate', 'Spine & Jaw', 'Spondylolysis', 211),
('associate', 'Spine & Jaw', 'Post-Spinal-Surgery Rehab (Microdiscectomy / Laminectomy / Fusion)', 212),
('associate', 'Upper Limb', 'Shoulder Instability / Dislocation (Bankart)', 213),
('associate', 'Upper Limb', 'Biceps Tendinopathy & Rupture', 214),
('associate', 'Hip & Pelvis', 'Hip Osteoarthritis — Conservative Management', 215),
('associate', 'Hip & Pelvis', 'Snapping Hip Syndrome', 216),
('associate', 'Lower Limb', 'Knee Osteoarthritis — Conservative Management', 217),
('associate', 'Lower Limb', 'Patellar / Quadriceps Tendon Rupture', 218),
('associate', 'Head & Vestibular', 'BPPV & Vestibular Differential Diagnosis', 219),
('associate', 'Head & Vestibular', 'Migraine vs Cervicogenic Headache Differential', 220),
('associate', 'Specialty Presentations', 'Scoliosis (Adolescent & Adult)', 221),

-- Senior Physio — the rest of the original gap list, plus Force Testing
-- in Rehab's own obvious hole (Ankle/Shoulder exist, Knee/Hip don't,
-- despite ACL Reconstruction Rehab being a major Associate topic needing
-- real return-to-sport testing).
('senior_physio', 'Upper Limb', 'Total / Reverse Shoulder Replacement — Post Op', 50),
('senior_physio', 'Upper Limb', 'Revision Joint Replacement Rehab', 51),
('senior_physio', 'Head & Complex', 'Vestibular Migraine & PPPD', 52),
('senior_physio', 'Force Testing in Rehab', 'Force Testing in Rehab — Knee', 53),
('senior_physio', 'Force Testing in Rehab', 'Force Testing in Rehab — Hip', 54),
('senior_physio', 'Clinical Frameworks', 'Tendinopathy Load Management — Synthesis Across Sites', 55),

-- Exercise Physiology — classic Medicare EPC/EP territory that had no
-- topic at all (falls prevention/older-adult strength training despite
-- Osteoporosis & Bone Health already being covered; pre-surgical
-- conditioning alongside the existing post-surgical topic; pelvic floor).
('ep', 'Injury Rehab & Return to Function', 'Falls Prevention & Older Adult Strength Training', 200),
('ep', 'Injury Rehab & Return to Function', 'Pre-Surgical Conditioning ("Prehab")', 201),
('ep', 'Chronic Disease Management', 'Pelvic Floor & Continence Exercise', 202),

-- Massage Therapy — scope-of-practice safety content (massage therapists
-- aren't diagnosing, so knowing what to refer back and what not to touch
-- matters as much as any technique), plus a named Myofascial Release/
-- Trigger Point topic — core massage scope that had no topic despite Dry
-- Needling, Neurodynamics and Joint Mobilisation all being covered.
('massage', 'Scope & Safety', 'Red Flags — When to Refer Back to a Physio', 200),
('massage', 'Scope & Safety', 'Contraindications & Precautions (Pregnancy, Cancer, Blood Thinners / DVT Risk)', 201),
('massage', 'Myofascial Technique', 'Myofascial Release & Trigger Point Therapy', 202);
