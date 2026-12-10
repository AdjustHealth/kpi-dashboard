-- Director-approved picks off the Clinical Training gap analysis — real
-- conditions with no existing topic anywhere in the curriculum, split
-- across Associate Physio (common/intermediate-advanced presentations,
-- same tier as the existing Hip & Pelvis/Upper Limb/Lower Limb topics they
-- sit alongside) and Senior Physio (rarer/higher-complexity presentations,
-- same tier as the existing Ankylosing Spondylitis/Concussion topics).
-- sort_order 200+/11+/41+ deliberately well past each category's existing
-- range — groupTopicsByCategory (lib/trainingData.ts) buckets by the
-- `category` string and only cares about each category's EARLIEST
-- sort_order for where the whole bucket lands, so these just land at the
-- end of their own category without disturbing anything else.
insert into training_topics (training_group, category, name, sort_order) values
('associate', 'Hip & Pelvis', 'Hip Dysplasia (DDH)', 200),
('associate', 'Upper Limb', 'Pectoralis Major Rupture', 201),
('associate', 'Upper Limb', 'Medial Elbow Pain (Golfer''s Elbow) — Advanced', 202),
('associate', 'Upper Limb', 'Mallet Finger & Boutonnière Deformity', 203),
('associate', 'Lower Limb', 'PCL / MCL / LCL Ligament Injuries', 204),
('associate', 'Lower Limb', 'Posterior Tibial Tendon Dysfunction / Adult-Acquired Flatfoot', 205),
('associate', 'Lower Limb', 'Morton''s Neuroma', 206),
('associate', 'Lower Limb', 'Tarsal Tunnel Syndrome', 207),
('associate', 'Lower Limb', 'Metatarsal Stress Fractures', 208),
('associate', 'Lower Limb', 'Hallux Valgus (Bunion) — Conservative & Post-Op', 209),

('senior_physio', 'Spine', 'Osteoporosis & Vertebral Compression Fracture', 11),
('senior_physio', 'Head & Complex', 'Complex Regional Pain Syndrome (CRPS)', 41),
('senior_physio', 'Head & Complex', 'Hypermobility Spectrum Disorder / Ehlers-Danlos Syndrome', 42);
