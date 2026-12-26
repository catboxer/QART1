// src/studyInfo.js
//
// Fixed facts about the study that more than one screen shows: titles, who to contact,
// ethics and data-protection details, retention date, session lengths, and the consent-text
// version. Kept in one small file so a screen does not have to load the consent page just
// to read the study title. The consent wording itself is in ui/ConsentText.jsx.

import { pkConfig as C } from './config.js';

// Stored with each participant's record: a returning participant can skip the consent page
// only if their stored version equals this one.
export const CONSENT_VERSION = 'STUDY_2_CONSENT_V3_2026-12-05';

export const PI_NAME = 'Prof. Dr. Markus A. Maier';
export const PI_EMAIL = 'markus.maier@psy.lmu.de';
export const RESEARCHER_NAME = 'Andrea Campbell';
export const CONTACT_EMAIL = 'a.campbell@lmu.de';
export const DATA_PROTECTION_NAME = 'Prof. Dr. Nicolae Nistor';
export const DATA_PROTECTION_EMAIL = 'datenschutz.psychologie@psy.lmu.de';
// LMU-wide data protection officer and the supervisory authority for LMU (a Bavarian public body)
export const LMU_DPO_NAME = 'Dr. Marco Wehling';
export const LMU_DPO_PHONE = '+49 89 2180-2414';
export const SUPERVISORY_AUTHORITY_NAME = 'the Bavarian State Commissioner for Data Protection (Der Bayerische Landesbeauftragte für den Datenschutz)';
export const SUPERVISORY_AUTHORITY_URL = 'https://www.datenschutz-bayern.de';
export const ETHICS_REFERENCE =
  'Approved by the Ethics Committee of the Faculty of Psychology and Education, LMU Munich, on 30 November 2026';
// Number of blocks stated in the consent text: read from the config, so the text follows it.
// (Note: if BLOCKS_TOTAL is set to a small number for testing, the consent text shows that number.)
export const CONSENT_BLOCKS = C.BLOCKS_TOTAL;
export const FIRST_SESSION_MINUTES = 25;
export const LATER_SESSION_MINUTES = 5;
export const RETENTION_DEADLINE = 'December 30, 2028';
export const FRIENDLY_TITLE = 'Study 2 – Mind & Temporal Structure';
export const FORMAL_TITLE =
  'Paired-Delta Protocol: Study 2 - A Preregistered Replication and Extension of the Pilot Study';
