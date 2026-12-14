import { parseFragment } from 'parse5';

const API_VERSION = '7.1';
const LIMIT = 250;
const HOST = 'https://dev.azure.com';

export class RequestError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export function connectionInput(body) {
  const organization = typeof body?.organization === 'string' ? body.organization.trim().toLowerCase() : '';
  const project = typeof body?.project === 'string' ? body.project.trim() : '';
  const pat = typeof body?.pat === 'string' ? body.pat.trim() : '';
  if (!/^[a-z0-9][a-z0-9-]{0,49}$/.test(organization) ||
      !/^[^/\\?#%\u0000-\u001f]{1,64}$/u.test(project) || project === '.' || project === '..' ||
      !/^[a-zA-Z0-9]{1,128}$/.test(pat)) {
    throw new RequestError(400, 'invalid_connection');
  }
  return { organization, project, pat };
}

export function createAzureClient({ organization, project, pat }, { fetcher = fetch, delay = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  const orgBase = HOST + '/' + encodeURIComponent(organization);
  const projectBase = orgBase + '/' + encodeURIComponent(project);
  const authorization = 'Basic ' + Buffer.from(':' + pat).toString('base64');
  const deadline = AbortSignal.timeout(12_000);
  let retryAt = 0;

  function retrySeconds(value) {
    if (value === null) return 0;
    if (/^\d+$/.test(value)) return Number(value);
    return Math.max(0, (Date.parse(value) - Date.now()) / 1000) || 0;
  }

  async function read(path, { payload, query = {}, organizationScope = false } = {}) {
    const url = new URL((organizationScope ? orgBase : projectBase) + '/_apis/wit/' + path);
    url.search = new URLSearchParams({ ...query, 'api-version': API_VERSION }).toString();
    for (let attempt = 0; attempt < 2; attempt++) {
      const wait = retryAt - Date.now();
      if (wait > 2000) throw new RequestError(429, 'azure_throttled');
      if (wait > 0) await delay(wait);
      let response;
      try {
        response = await fetcher(url, {
          method: payload ? 'POST' : 'GET',
          redirect: 'error',
          headers: { authorization, accept: 'application/json', ...(payload ? { 'content-type': 'application/json' } : {}) },
          body: payload ? JSON.stringify(payload) : undefined,
          signal: deadline,
        });
      } catch {
        if (!attempt && !deadline.aborted) continue;
        throw new RequestError(502, 'azure_unavailable');
      }
      const retryAfter = response.headers.get('retry-after');
      if (!attempt && [429, 502, 503, 504].includes(response.status)) {
        const seconds = retryAfter === null ? 0.25 : retrySeconds(retryAfter);
        if (seconds <= 2) {
          await response.body?.cancel();
          await delay(seconds * 1000);
          continue;
        }
      }
      if (response.status === 401 || response.status === 403) throw new RequestError(403, 'azure_access');
      if (response.status === 404) throw new RequestError(404, 'azure_not_found');
      if (response.status === 429) throw new RequestError(429, 'azure_throttled');
      if (!response.ok) throw new RequestError(502, 'azure_unavailable');
      if (!response.headers.get('content-type')?.includes('json')) throw new RequestError(403, 'azure_access');
      if (retryAfter) retryAt = Date.now() + retrySeconds(retryAfter) * 1000;
      try {
        return await response.json();
      } catch {
        throw new RequestError(502, 'azure_unavailable');
      }
    }
  }

  function queryItems(top, id) {
    const constraint = id ? ' AND [System.Id] = ' + id : '';
    return read('wiql', {
      query: { '$top': String(top) },
      payload: { query: 'SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project' +
        constraint + ' ORDER BY [System.ChangedDate] DESC, [System.Id] DESC' },
    });
  }

  async function ids(top, id) {
    const result = await queryItems(top, id);
    if (!Array.isArray(result.workItems)) throw new RequestError(502, 'azure_unavailable');
    return result.workItems.map(item => item.id).filter(validId);
  }

  function inProject(item) {
    return typeof item.fields?.['System.TeamProject'] === 'string' &&
      item.fields['System.TeamProject'].toLowerCase() === project.toLowerCase();
  }

  function relationId(relation) {
    if (!relation?.url) return null;
    try {
      const target = new URL(relation.url);
      const match = target.pathname.match(/^(.*)\/_apis\/wit\/workitems\/([1-9][0-9]*)\/?$/i);
      if (!match || target.username || target.password) return null;
      const scope = match[1].split('/').slice(1).map(decodeURIComponent);
      const id = Number(match[2]);
      if (!validId(id)) return null;
      if (target.origin === HOST && scope[0]?.toLowerCase() === organization && scope.length <= 2) return id;
      if (target.origin === 'https://' + organization + '.visualstudio.com' && scope.length <= 2) return id;
    } catch {
      return null;
    }
    return null;
  }

  return {
    async validate() {
      await ids(1);
    },
    async board() {
      const resultIds = await ids(LIMIT + 1);
      const metadata = await read('workitemtypes');
      if (!Array.isArray(metadata.value)) throw new RequestError(502, 'azure_unavailable');
      const selected = resultIds.slice(0, LIMIT);
      const items = [];
      for (let offset = 0; offset < selected.length; offset += 200) {
        const batch = await read('workitemsbatch', {
          organizationScope: true,
          payload: { ids: selected.slice(offset, offset + 200), '$expand': 'Relations', errorPolicy: 'Omit' },
        });
        if (!Array.isArray(batch.value)) throw new RequestError(502, 'azure_unavailable');
        const requested = new Set(selected.slice(offset, offset + 200));
        for (const item of batch.value) {
          if (!requested.has(item.id) || !inProject(item)) continue;
          const fields = item.fields;
          const relation = (item.relations ?? []).find(link => link.rel === 'System.LinkTypes.Hierarchy-Reverse');
          const parent = fields['System.Parent'];
          const parentId = validId(parent) ? parent : relationId(relation);
          items.push({
            id: item.id,
            title: String(fields['System.Title'] ?? ''),
            type: String(fields['System.WorkItemType'] ?? ''),
            state: String(fields['System.State'] ?? ''),
            priority: String(fields['Microsoft.VSTS.Common.Priority'] ?? ''),
            parentId,
            hasParent: parentId !== null || !!relation,
            url: projectBase + '/_workitems/edit/' + item.id,
          });
        }
      }
      const accessible = new Set(items.map(item => item.id));
      const order = new Map(selected.map((id, index) => [id, index]));
      items.sort((a, b) => order.get(a.id) - order.get(b.id));
      return {
        limit: LIMIT, limited: resultIds.length > LIMIT, omitted: items.length < selected.length,
        types: metadata.value.map(type => ({
          name: String(type.name ?? ''),
          states: (type.states ?? []).map(state => String(state.name ?? '')).filter(Boolean),
        })).filter(type => type.name),
        items: items.map(({ parentId, hasParent, ...item }) => {
          const parentVisible = parentId !== item.id && accessible.has(parentId);
          return { ...item, parentUnavailable: hasParent && !parentVisible,
            parentId: parentVisible ? parentId : null };
        }),
      };
    },
    async details(id) {
      if (!validId(id) || !(await ids(1, id)).includes(id)) throw new RequestError(404, 'azure_not_found');
      const item = await read('workitems/' + id);
      if (!inProject(item)) throw new RequestError(404, 'azure_not_found');

      const type = item.fields['System.WorkItemType'];
      const [typeFields, projectFields] = await Promise.all([
        typeof type === 'string' && type ? read('workitemtypes/' + encodeURIComponent(type) + '/fields').catch(() => null) : null,
        read('fields').catch(() => null),
      ]);
      return { fields: detailFields(item, typeFields?.value, projectFields?.value) };
    },
  };
}

function validId(id) {
  return Number.isSafeInteger(id) && id > 0 && id <= 2_147_483_647;
}

const PRIMARY_FIELDS = [
  'System.Id', 'System.Title', 'System.WorkItemType', 'System.State', 'System.Reason', 'System.AssignedTo',
  'Microsoft.VSTS.Common.Priority', 'System.Parent', 'System.AreaPath', 'System.IterationPath', 'System.Tags', 'System.Description',
];
const HTML_FIELDS = new Set([
  'System.Description', 'System.History', 'Microsoft.VSTS.Common.AcceptanceCriteria', 'Microsoft.VSTS.TCM.ReproSteps',
  'Microsoft.VSTS.TCM.SystemInfo',
]);

function detailFields(item, typeFields, projectFields) {
  const definitions = new Map((Array.isArray(projectFields) ? projectFields : []).map(field => [field.referenceName, field]));
  const fields = new Map((Array.isArray(typeFields) ? typeFields : []).map(field => [field.referenceName, field.name]));
  const values = new Map(Object.entries(item.fields));
  if (!values.has('System.Id') && validId(item.id)) values.set('System.Id', item.id);
  if (!values.has('System.Rev') && validId(item.rev)) values.set('System.Rev', item.rev);
  for (const referenceName of values.keys()) {
    if (!fields.has(referenceName)) fields.set(referenceName, definitions.get(referenceName)?.name);
  }
  const rows = Array.from(fields, ([referenceName, name]) => {
    const definition = definitions.get(referenceName);
    const label = name || definition?.name || referenceName.split('.').at(-1).replace(/([a-z0-9])([A-Z])/g, '$1 $2');
    const html = definition?.type === 'html' || definition?.type === 'history' || HTML_FIELDS.has(referenceName);
    return { referenceName, label, value: formatDetailValue(values.get(referenceName), html) };
  });
  const order = new Map(PRIMARY_FIELDS.map((name, index) => [name, index]));
  return rows.sort((a, b) =>
    (order.get(a.referenceName) ?? order.size) - (order.get(b.referenceName) ?? order.size) ||
    a.label.localeCompare(b.label) || a.referenceName.localeCompare(b.referenceName));
}

function formatDetailValue(value, html) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'string') return (html ? descriptionText(value) : value) || null;
  if (typeof value === 'object') {
    if (typeof value.displayName === 'string' && value.displayName) return value.displayName;
    return JSON.stringify(value, null, 2);
  }
  return String(value);
}

const OMITTED_TAGS = new Set(['script', 'style', 'template', 'noscript', 'svg', 'math']);
const BLOCK_TAGS = new Set(['address', 'blockquote', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'li', 'ol', 'p', 'pre', 'section', 'table', 'tr', 'ul']);

function descriptionText(html) {
  const chunks = [];
  const stack = [parseFragment(html)];
  while (stack.length) {
    const node = stack.pop();
    if (node === null) {
      chunks.push('\n');
      continue;
    }
    if (node.nodeName === '#text') {
      chunks.push(node.value.replace(/\s+/gu, ' '));
      continue;
    }
    if (OMITTED_TAGS.has(node.tagName)) continue;
    if (node.tagName === 'br') chunks.push('\n');
    if (BLOCK_TAGS.has(node.tagName)) {
      chunks.push('\n');
      stack.push(null);
    }
    if (node.childNodes) {
      for (let index = node.childNodes.length - 1; index >= 0; index--) stack.push(node.childNodes[index]);
    }
  }
  return chunks.join('').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
