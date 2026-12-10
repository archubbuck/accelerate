// Original practice fixtures. Each topic is tested in four different settings.
const contexts = [
  'A regional hospital',
  'A university research group',
  'A payroll provider',
  'A municipal services office'
];

const concepts = [
  ['Security Principles', 'needs to prevent unauthorized readers from viewing a copied backup. Which control directly addresses that goal?', 'Encrypt the backup with a separately managed key', 'Record restore duration', 'Duplicate the backup to another location', 'Increase disk capacity'],
  ['Security Principles', 'needs to detect whether a file changed after its approved release. Which artifact should reviewers compare?', 'A known-good cryptographic digest', 'The current network route', 'The file owner’s office location', 'The workstation uptime'],
  ['Security Principles', 'must keep a service available despite the loss of one server. Which design best supports that goal?', 'Redundant instances with failover', 'A longer password policy', 'A single shared application node', 'Offline encryption of user manuals'],
  ['Security Principles', 'cannot eliminate a low-impact risk and formally decides to retain it. Which treatment does this demonstrate?', 'Risk acceptance', 'Risk transfer', 'Risk avoidance', 'Risk identification'],
  ['Security Principles', 'needs a control that stops users from freely entering a restricted server room. Which control is preventive?', 'A badge-controlled lock', 'A daily log review', 'An incident report template', 'A post-incident meeting'],
  ['Business Continuity, Disaster Recovery and Incident Response', 'has a four-hour recovery time objective. What does that objective describe?', 'The target time to restore service', 'The maximum tolerable loss of recent data', 'The validity period of a certificate', 'The retention period for reports'],
  ['Business Continuity, Disaster Recovery and Incident Response', 'has a 30-minute recovery point objective. What should the recovery design target?', 'No more than 30 minutes of data loss', 'A 30-minute incident briefing', 'A 30-minute password reset window', 'A 30-minute network maintenance window'],
  ['Business Continuity, Disaster Recovery and Incident Response', 'wants to verify that a backup can be recovered. Which exercise provides the clearest evidence?', 'Restore it in an isolated environment and validate the data', 'Count the number of backup files', 'Review the backup vendor’s marketing material', 'Rename the backup archive'],
  ['Business Continuity, Disaster Recovery and Incident Response', 'discovers one compromised endpoint. Which immediate action limits spread while preserving investigative options?', 'Isolate the endpoint using the approved incident process', 'Erase every disk in the network', 'Publish a list of affected staff', 'Disable logging throughout the organization'],
  ['Business Continuity, Disaster Recovery and Incident Response', 'has recovered from an incident and wants to improve its response. What should the incident team do next?', 'Document lessons learned and assign follow-up actions', 'Discard the incident timeline', 'Remove all alerting rules', 'End communication with service owners'],
  ['Access Controls Concepts', 'needs to grant access based on a staff member’s job function. Which model best fits this requirement?', 'Role-based access control', 'Unrestricted anonymous access', 'Password sharing', 'Network address translation'],
  ['Access Controls Concepts', 'wants a new contractor to have only the access needed for their assignment. Which principle applies?', 'Least privilege', 'Open access', 'Full redundancy', 'Security by obscurity'],
  ['Access Controls Concepts', 'requires both a password and a hardware token. What are the two factors?', 'Knowledge and possession', 'Knowledge and knowledge', 'Possession and inherence', 'Location and inherence'],
  ['Access Controls Concepts', 'requires different staff members to request and approve a privileged change. Which concept does this apply?', 'Separation of duties', 'Single sign-on', 'Data deduplication', 'Risk acceptance'],
  ['Access Controls Concepts', 'needs to remove a departed employee’s access promptly. Which lifecycle event should trigger this action?', 'Offboarding', 'Data classification', 'Backup rotation', 'Capacity planning'],
  ['Network Security', 'wants to reduce the spread of an incident from guest devices to servers. Which architectural control helps?', 'Put guests and servers on separately controlled network segments', 'Connect guests and servers to the same unrestricted segment', 'Give guests shared server credentials', 'Disable inter-segment traffic logging'],
  ['Network Security', 'needs to limit which inbound ports reach an application server. Which control is designed for that purpose?', 'A firewall rule set', 'A file backup client', 'A time sync service', 'A ticketing system'],
  ['Network Security', 'needs to protect transmitted data between a browser and an internal web service. Which control is appropriate?', 'HTTPS with a valid TLS configuration', 'A read-only file archive', 'A password policy alone', 'A database index'],
  ['Network Security', 'wants to centrally correlate alerts from several sources. Which category of tool is most directly relevant?', 'Security information and event management', 'A disk defragmenter', 'A payroll dashboard', 'A building visitor log'],
  ['Network Security', 'wants to limit access to internal systems to approved encrypted remote connections. Which capability helps?', 'An authenticated remote access gateway', 'A public anonymous file share', 'A workstation password hint', 'Disabling endpoint updates'],
  ['Security Operations', 'wants to retain only necessary personal data. Which policy directly supports that goal?', 'A data minimization and retention policy', 'A requirement to retain all records forever', 'An unrestricted download policy', 'A rule to duplicate every record'],
  ['Security Operations', 'finds a missing security update on a production server. Which process should manage the fix?', 'Prioritized patch and change management', 'A blanket ban on software updates', 'Certificate renewal alone', 'Physical badge enrollment'],
  ['Security Operations', 'wants analysts to reconstruct changes to a sensitive system. Which data source should be retained?', 'Auditable logs with timestamps and actor identity', 'Unlabeled screenshots of the office', 'The building seating plan', 'An unsigned application icon'],
  ['Security Operations', 'needs to handle a suspicious email received by an employee. What should the employee do first?', 'Report it using the approved phishing reporting channel', 'Reply to confirm their account details', 'Forward the message to all coworkers', 'Open every attachment before reporting'],
  ['Security Operations', 'is disposing of a device that held sensitive data. What step best addresses residual data risk?', 'Sanitize or destroy the storage according to policy and record completion', 'Delete only the desktop shortcut', 'Rename the storage volume', 'Turn off the monitor']
];

const references = {
  'Security Principles': 'https://csrc.nist.gov/pubs/sp/800/30/r1/final',
  'Business Continuity, Disaster Recovery and Incident Response': 'https://csrc.nist.gov/pubs/sp/800/34/r1/upd1/final',
  'Access Controls Concepts': 'https://csrc.nist.gov/pubs/sp/800/53/r5/upd1/final',
  'Network Security': 'https://csrc.nist.gov/pubs/sp/800/41/r1/final',
  'Security Operations': 'https://csrc.nist.gov/pubs/sp/800/53/r5/upd1/final'
};

export const questions = contexts.flatMap((context, environment) =>
  concepts.map(([domain, scenario, answer, ...alternatives], topic) => {
    const correct = (environment + topic) % 4;
    const options = [...alternatives];
    options.splice(correct, 0, answer);
    return {
      id: `cc-v1-${environment + 1}-${topic + 1}`,
      domain,
      prompt: `${context} ${scenario}`,
      options,
      correct,
      explanation: `${answer}. This is the control or practice that directly addresses the requirement in this scenario.`,
      reference: references[domain]
    };
  })
);
