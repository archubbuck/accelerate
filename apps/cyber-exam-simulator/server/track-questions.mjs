// Original preview items. Keep the demo blueprints visibly labeled as samples.
const banks = {
  'comptia-cloud': [
    ['Cloud Architecture', 'A workload must tolerate the loss of one availability zone. Which placement addresses that requirement?', 'Deploy replicas in separate zones', 'Use two processes on the same host', 'Store backups on the same disk', 'Increase the local VM size'],
    ['Deployment', 'The operations team needs repeatable environment provisioning with reviewed changes. Which practice fits?', 'Version infrastructure definitions and deploy them through a pipeline', 'Provision each environment manually', 'Share one administrative password', 'Clone the production VM before every change'],
    ['Security', 'A scheduled job reads only one object storage prefix. How should its workload identity be scoped?', 'Grant read access to that prefix only', 'Grant access to every bucket', 'Use a permanent admin key', 'Disable identity controls for the job'],
    ['Operations', 'A service adds and removes instances as traffic changes. What keeps the policy tied to demand?', 'Autoscaling based on a workload metric', 'A fixed number of instances', 'Manual OS updates', 'Increasing backup retention'],
    ['Cost Management', 'A team wants to find unexpected charges for an idle environment. What helps attribute this spend?', 'Resource tags and cost reports grouped by environment', 'Change the DNS hostname', 'Rotate the deployment credentials', 'Disable monitoring labels']
  ],
  'isc2-cissp': [
    ['Security and Risk Management', 'Leadership wants to keep risk decisions consistent with business goals. Which document should guide those decisions?', 'The organization’s approved risk appetite statement', 'A list of workstation serial numbers', 'A weekly backup checklist', 'The network switch inventory'],
    ['Asset Security', 'Several teams handle sensitive investigation records. What defines the protection needed as those records move between systems?', 'Data classification and handling requirements', 'Processor architecture', 'The names of all network VLANs', 'A password change schedule alone'],
    ['Security Architecture and Engineering', 'A system uses multiple independent controls against the same threat. What principle does this demonstrate?', 'Defense in depth', 'Transitive trust', 'Risk avoidance', 'Open access'],
    ['Identity and Access Management', 'Two identity providers must share authentication assertions across organizational boundaries. What capability is needed?', 'Identity federation', 'Disk mirroring', 'Remote logging', 'File deduplication'],
    ['Software Development Security', 'A team wants to address design weaknesses before writing code. Which activity best fits?', 'Threat model the proposed design', 'Wait for the first production incident', 'Increase build machine memory', 'Archive source control history']
  ],
  'isc2-cgrc': [
    ['Governance', 'Different teams interpret the same security requirement inconsistently. What should governance establish first?', 'A documented policy with defined ownership and interpretation', 'A shared local administrator account', 'An additional reporting mailbox', 'A larger backup disk'],
    ['Risk Assessment', 'A control has been applied but a risk remains. What should the risk register capture?', 'Residual exposure and the responsible owner', 'Only the name of the software package', 'The number of monitors in use', 'A list of browser bookmarks'],
    ['Control Selection', 'A selected control is impractical because of a legacy system. What should the team evaluate?', 'An alternative control that meets the intent and is approved', 'Removing the risk from the register', 'Changing the audit dates', 'Adding unreviewed external access'],
    ['Authorization', 'An assessment has findings with owners and remediation dates. Which artifact most directly records this work?', 'A plan of action and milestones', 'A visitor badge log', 'A network hostname list', 'An employee directory'],
    ['Continuous Monitoring', 'A previously approved system adds a new external dependency. What should continuous monitoring trigger?', 'Review the change and reassess affected controls', 'Ignore it until the system is retired', 'Delete past assessment reports', 'Disable change logging']
  ],
  'isaca-cisa': [
    ['Audit Process', 'An auditor wants to verify that access reviews occurred for sampled periods. Which evidence is strongest?', 'Dated review records with identified reviewers and decisions', 'A verbal statement from a developer', 'A screenshot of the login page', 'The published email signature policy'],
    ['Governance', 'The audit function must avoid evaluating its own work. Which safeguard directly supports this?', 'Independent reporting and assignment of auditors', 'A faster ticket escalation procedure', 'Greater access to production passwords', 'Shared ownership of system delivery'],
    ['Systems Implementation', 'A migration must preserve all financial records. What assurance procedure best checks completeness?', 'Reconcile source and target record counts and control totals', 'Compare server CPU speeds', 'Ask whether the migration felt successful', 'Inspect destination folder names'],
    ['Operations and Resilience', 'Which evidence best verifies that disaster recovery procedures can meet service targets?', 'Recorded restore exercises with measured outcomes', 'A copy of the vendor contract', 'The number of backup jobs scheduled', 'An estimate from a support team'],
    ['Information Asset Protection', 'Users can grant themselves elevated access without approval. Which risk does this create?', 'Privilege changes without independent oversight', 'Data compression overhead', 'Longer report rendering times', 'A lower bandwidth ceiling']
  ],
  'isaca-cism': [
    ['Security Governance', 'A security program needs sustained business support. What should its strategy establish first?', 'Alignment with business objectives and accountable ownership', 'A list of software licenses only', 'A separate email client for executives', 'A monthly work-from-home schedule'],
    ['Risk Management', 'A business owner elects to retain residual risk within agreed tolerance. What should the program record?', 'The authorized decision and the conditions for review', 'Only the tool used for the assessment', 'The owner’s personal calendar', 'The number of notification messages sent'],
    ['Security Program', 'Management wants to know whether remediation is improving. Which metric is most useful?', 'Overdue high-risk findings and time to close them', 'Total number of email signatures', 'Number of folders in a file share', 'Percent of employees with laptops'],
    ['Incident Management', 'A serious incident affects multiple business units. What should guide stakeholder updates?', 'The approved incident communication and escalation plan', 'Individual chat preferences', 'The last network inventory', 'A vendor marketing guide'],
    ['Incident Recovery', 'An incident response exercise exposes unclear responsibilities. What should happen next?', 'Assign corrective actions and retest the revised plan', 'Keep the plan as written', 'Remove timing from future exercises', 'Archive the observations without review']
  ],
  'comptia-security': [
    ['General Security Concepts', 'Which control verifies the integrity and provenance of a published package?', 'A verified digital signature', 'A short URL', 'An encrypted backup alone', 'An online help page'],
    ['Threats and Mitigations', 'A user reports an unexpected request to approve a sign-in. Which response is most appropriate?', 'Deny it and report the request to security', 'Approve it to suppress future prompts', 'Forward approval to a coworker', 'Turn off multifactor authentication'],
    ['Security Architecture', 'A service should accept traffic only from an approved application tier. Where should that requirement be enforced?', 'At a network or service access control boundary', 'In end-user documentation', 'In backup job names', 'In the color of the deployment dashboard'],
    ['Security Operations', 'A central log source stopped receiving events yesterday. What should the team first verify?', 'The event collection path and last successful delivery', 'The total number of printers', 'The length of all user passwords', 'The order of application menu items'],
    ['Program Management', 'A third-party provider will handle sensitive records. What should security review before onboarding?', 'The provider’s data handling controls and contractual commitments', 'The provider’s office floor plan', 'The size of the company logo', 'The font in its marketing materials']
  ],
  'comptia-network': [
    ['Networking Concepts', 'Which service resolves a hostname to an IP address?', 'DNS', 'NTP', 'SNMP', 'SMTP'],
    ['Network Implementation', 'A switch port should carry several VLANs between two switches. Which port mode fits?', 'Trunk', 'Access-only', 'Loopback', 'Monitor-only'],
    ['Network Operations', 'A team needs to compare connectivity graphs consistently across devices. What keeps event timestamps aligned?', 'Use synchronized time sources', 'Rename the interfaces alphabetically', 'Assign the same IP to every device', 'Disable event timestamps'],
    ['Network Security', 'Guest devices should reach the internet without reaching internal endpoints. Which approach supports this?', 'Isolate guest traffic and restrict inter-network access', 'Place guests in the management network', 'Share administrative network credentials', 'Remove firewall rules between segments'],
    ['Troubleshooting', 'One endpoint cannot reach remote networks but can reach its local peers. Which setting is worth checking first?', 'The default gateway', 'The monitor resolution', 'The disk partition type', 'The email server port']
  ]
};

export const trackQuestions = Object.fromEntries(Object.entries(banks).map(([track, items]) => [
  track,
  items.map(([domain, prompt, answer, ...alternatives], index) => {
    const correct = index % 4;
    const options = [...alternatives];
    options.splice(correct, 0, answer);
    return { id: `${track}-sample-v1-${index + 1}`, domain, prompt, options, correct,
      explanation: `${answer}. This directly addresses the requirement in the scenario.` };
  })
]));
