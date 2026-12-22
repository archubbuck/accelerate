import { createHash } from 'node:crypto';

const nist = (title, publication) => ({ title, url: `https://csrc.nist.gov/pubs/${publication}/final` });
const microsoft = (title, article) => ({ title, url: `https://learn.microsoft.com/en-us/${article}` });
const risk = nist('NIST guide to risk assessments', 'sp/800/30/r1');
const contingency = nist('NIST guide to contingency planning', 'sp/800/34/r1/upd1');
const controls = nist('NIST security and privacy controls', 'sp/800/53/r5/upd1');
const firewalls = nist('NIST guidelines on firewalls and firewall policy', 'sp/800/41/r1');
const riskFramework = nist('NIST Risk Management Framework', 'sp/800/37/r2');
const incidentResponse = nist('NIST incident response recommendations', 'sp/800/61/r3');
const cisaOutline = { title: 'ISACA CISA exam content outline', url: 'https://www.isaca.org/credentialing/cisa/cisa-exam-content-outline' };

const resources = {
  'isc2-cc': {
    'Security Principles': risk,
    'Business Continuity, Disaster Recovery and Incident Response': contingency,
    'Access Controls Concepts': controls,
    'Network Security': firewalls,
    'Security Operations': controls
  },
  'comptia-cloud': {
    'Cloud Architecture': microsoft('Availability zones in Azure', 'azure/reliability/availability-zones-overview'),
    Deployment: microsoft('Infrastructure as code', 'devops/deliver/what-is-infrastructure-as-code'),
    Security: controls,
    Operations: microsoft('Autoscale in Azure Monitor', 'azure/azure-monitor/autoscale/autoscale-overview'),
    'Cost Management': microsoft('Group and filter cloud costs by tag', 'azure/cost-management-billing/costs/group-filter')
  },
  'isc2-cissp': {
    'Security and Risk Management': risk,
    'Asset Security': controls,
    'Security Architecture and Engineering': controls,
    'Identity and Access Management': {
      title: 'NIST guide to identity federation and assertions',
      url: 'https://pages.nist.gov/800-63-4/sp800-63c.html'
    },
    'Software Development Security': nist('NIST Secure Software Development Framework', 'sp/800/218')
  },
  'isc2-cgrc': {
    Governance: riskFramework,
    'Risk Assessment': risk,
    'Control Selection': riskFramework,
    Authorization: riskFramework,
    'Continuous Monitoring': nist('NIST guide to continuous monitoring', 'sp/800/137')
  },
  'isaca-cisa': {
    'Audit Process': cisaOutline,
    Governance: cisaOutline,
    'Systems Implementation': cisaOutline,
    'Operations and Resilience': contingency,
    'Information Asset Protection': controls
  },
  'isaca-cism': {
    'Security Governance': { title: 'NIST Cybersecurity Framework', url: 'https://www.nist.gov/cyberframework' },
    'Risk Management': risk,
    'Security Program': { title: 'ISACA CISM exam content outline', url: 'https://www.isaca.org/credentialing/cism/cism-exam-content-outline' },
    'Incident Management': incidentResponse,
    'Incident Recovery': incidentResponse
  },
  'comptia-security': {
    'General Security Concepts': nist('NIST Digital Signature Standard', 'fips/186-5'),
    'Threats and Mitigations': {
      title: 'CISA guidance on MFA push fatigue and number matching',
      url: 'https://www.cisa.gov/sites/default/files/publications/fact-sheet-implement-number-matching-in-mfa-applications-508c.pdf'
    },
    'Security Architecture': firewalls,
    'Security Operations': controls,
    'Program Management': nist('NIST cybersecurity supply chain risk management practices', 'sp/800/161/r1/upd1')
  }
};

function studyResourceFor(track, { domain, reference }) {
  const domains = Object.hasOwn(resources, track) ? resources[track] : null;
  if (domains && Object.hasOwn(domains, domain)) return domains[domain];
  if (reference && URL.canParse(reference) && new URL(reference).protocol === 'https:') {
    return { title: `${domain} reference`, url: reference };
  }
}

export function reviewStudyResource(track, question, selected) {
  if (selected === question.correct) return undefined;
  const resource = studyResourceFor(track, question);
  if (!resource) return undefined;
  return { id: createHash('sha256').update(resource.url).digest('hex'), ...resource };
}
