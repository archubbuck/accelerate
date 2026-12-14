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

  async function read(path, { payload, query = {}, organizationScope = false, patch = false, identities = false } = {}) {
    const url = identities
      ? new URL('https://vssps.dev.azure.com/' + encodeURIComponent(organization) + '/_apis/identities')
      : new URL((organizationScope ? orgBase : projectBase) + '/_apis/wit/' + path);
    url.search = new URLSearchParams({ ...query, 'api-version': API_VERSION }).toString();
    for (let attempt = 0; attempt < 2; attempt++) {
      const wait = retryAt - Date.now();
      if (wait > 2000) throw new RequestError(429, 'azure_throttled');
      if (wait > 0) await delay(wait);
      let response;
      try {
        response = await fetcher(url, {
          method: patch ? 'PATCH' : payload ? 'POST' : 'GET',
          redirect: 'error',
          headers: { authorization, accept: 'application/json', ...(payload ? { 'content-type': patch ? 'application/json-patch+json' : 'application/json' } : {}) },
          body: payload ? JSON.stringify(payload) : undefined,
          signal: deadline,
        });
      } catch {
        if (!patch && !attempt && !deadline.aborted) continue;
        throw new RequestError(502, patch ? 'azure_save_uncertain' : 'azure_unavailable');
      }
      const retryAfter = response.headers.get('retry-after');
      if (!patch && !attempt && [429, 502, 503, 504].includes(response.status)) {
        const seconds = retryAfter === null ? 0.25 : retrySeconds(retryAfter);
        if (seconds <= 2) {
          await response.body?.cancel();
          await delay(seconds * 1000);
          continue;
        }
      }
      if (response.status === 401 || response.status === 403) {
        throw new RequestError(403, patch ? 'azure_write_access' : 'azure_access');
      }
      if (patch && [400, 409, 412, 422].includes(response.status)) {
        const body = await response.json().catch(() => null);
        if (response.status === 409 || response.status === 412 ||
            /RevisionMismatch|VersionConflict|TF401028/i.test(String(body?.typeKey ?? '') + ' ' + String(body?.message ?? ''))) {
          throw new RequestError(409, 'azure_revision_conflict');
        }
        throw new RequestError(422, 'azure_field_rules');
      }
      if (response.status === 404) throw new RequestError(404, 'azure_not_found');
      if (response.status === 429) throw new RequestError(429, 'azure_throttled');
      if (!response.ok) throw new RequestError(502, patch ? 'azure_save_uncertain' : 'azure_unavailable');
      if (!response.headers.get('content-type')?.includes('json')) {
        throw new RequestError(patch ? 502 : 403, patch ? 'azure_save_uncertain' : 'azure_access');
      }
      if (retryAfter) retryAt = Date.now() + retrySeconds(retryAfter) * 1000;
      try {
        return await response.json();
      } catch {
        throw new RequestError(502, patch ? 'azure_save_uncertain' : 'azure_unavailable');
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

  async function scopedItem(id) {
    if (!validId(id) || !(await ids(1, id)).includes(id)) throw new RequestError(404, 'azure_not_found');
    const item = await read('workitems/' + id);
    if (!inProject(item)) throw new RequestError(404, 'azure_not_found');
    return item;
  }

  async function fieldMetadata(item) {
    const type = item.fields['System.WorkItemType'];
    return Promise.all([
      typeof type === 'string' && type
        ? read('workitemtypes/' + encodeURIComponent(type) + '/fields', {
            query: { '$expand': 'AllowedValues' },
          }).then(result => result.value).catch(() => null)
        : null,
      read('fields').then(result => result.value).catch(() => null),
    ]);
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
    async tags() {
      const response = await read('tags');
      const definitions = Array.isArray(response) ? response : response?.value;
      if (!Array.isArray(definitions)) throw new RequestError(502, 'azure_unavailable');
      return { tags: [...new Set(definitions.map(tag => tag?.name).filter(name => typeof name === 'string' && name.trim()))] };
    },
    async assignees(search) {
      const query = typeof search === 'string' ? search.trim() : '';
      if (query.length < 2 || query.length > 128 || /[\u0000-\u001f]/.test(query)) {
        throw new RequestError(400, 'invalid_assignee_search');
      }
      let response;
      try {
        response = await read('identities', {
          identities: true,
          query: { searchFilter: 'General', filterValue: query, queryMembership: 'None' },
        });
      } catch (error) {
        if (error instanceof RequestError && error.code === 'azure_access') {
          throw new RequestError(403, 'azure_identity_access');
        }
        throw error;
      }
      if (!Array.isArray(response.value)) throw new RequestError(502, 'azure_unavailable');
      const identities = response.value.flatMap(identity => {
        const properties = identity?.properties;
        const kind = properties?.SchemaClassName?.$value;
        if (!identity || identity.isActive === false || identity.isContainer || (kind && kind !== 'User')) return [];
        return [{ displayName: identity.customDisplayName || identity.providerDisplayName,
          uniqueName: properties?.Account?.$value || properties?.Mail?.$value }];
      });
      return { assignees: assigneeOptions(identities).slice(0, 12) };
    },
    async details(id) {
      const item = await scopedItem(id);
      return { revision: item.rev ?? null, fields: detailFields(item, ...await fieldMetadata(item)) };
    },
    async update(id, body, beforeWrite) {
      if (!validId(body?.revision) || !Array.isArray(body.changes) ||
          body.changes.length < 1 || body.changes.length > 100) throw new RequestError(400, 'invalid_edit');
      const item = await scopedItem(id);
      if (item.rev !== body.revision) throw new RequestError(409, 'azure_revision_conflict');
      const [typeFields, projectFields] = await fieldMetadata(item);
      const fields = new Map(detailFields(item, typeFields, projectFields).map(field => [field.referenceName, field]));
      const patch = [{ op: 'test', path: '/rev', value: item.rev }];
      const seen = new Set();
      for (const change of body.changes) {
        const field = fields.get(change?.referenceName);
        if (!field?.edit || seen.has(field.referenceName)) throw new RequestError(400, 'invalid_edit');
        seen.add(field.referenceName);
        const value = patchValue(field.edit, change.value);
        const path = '/fields/' + field.referenceName;
        if (value === null) {
          if (Object.hasOwn(item.fields, field.referenceName)) patch.push({ op: 'remove', path });
        } else {
          patch.push({ op: 'add', path, value });
        }
      }

      await beforeWrite?.();
      const updated = patch.length === 1 ? item : await read('workitems/' + id, { patch: true, payload: patch });
      if (!inProject(updated) || updated.id !== id || !validId(updated.rev)) {
        throw new RequestError(502, 'azure_save_uncertain');
      }
      return {
        revision: updated.rev,
        fields: detailFields(updated, typeFields, projectFields),
        summary: {
          title: String(updated.fields['System.Title'] ?? ''),
          state: String(updated.fields['System.State'] ?? ''),
          priority: String(updated.fields['Microsoft.VSTS.Common.Priority'] ?? ''),
        },
      };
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
  const fields = new Map((Array.isArray(typeFields) ? typeFields : []).map(field => [field.referenceName, field]));
  const values = new Map(Object.entries(item.fields));
  if (!values.has('System.Id') && validId(item.id)) values.set('System.Id', item.id);
  if (!values.has('System.Rev') && validId(item.rev)) values.set('System.Rev', item.rev);
  for (const referenceName of values.keys()) {
    if (!fields.has(referenceName)) fields.set(referenceName, null);
  }
  const rows = Array.from(fields, ([referenceName, typeField]) => {
    const definition = definitions.get(referenceName);
    const label = typeField?.name || definition?.name || referenceName.split('.').at(-1).replace(/([a-z0-9])([A-Z])/g, '$1 $2');
    const html = definition?.type === 'html' || definition?.type === 'history' || HTML_FIELDS.has(referenceName);
    const raw = values.get(referenceName);
    const value = formatDetailValue(raw, html);
    const edit = editableField(referenceName, typeField, definition, raw, value);
    return { referenceName, label, value, ...(edit && { edit }) };
  });
  const order = new Map(PRIMARY_FIELDS.map((name, index) => [name, index]));
  return rows.sort((a, b) =>
    (order.get(a.referenceName) ?? order.size) - (order.get(b.referenceName) ?? order.size) ||
    a.label.localeCompare(b.label) || a.referenceName.localeCompare(b.referenceName));
}

const EDITABLE_STANDARD_FIELDS = new Set([
  'System.Title', 'System.State', 'System.Reason', 'System.AssignedTo', 'System.Description', 'System.Tags',
  'System.AreaPath', 'System.IterationPath', 'Microsoft.VSTS.Common.Priority', 'Microsoft.VSTS.Common.Severity',
  'Microsoft.VSTS.Common.AcceptanceCriteria', 'Microsoft.VSTS.Common.ValueArea', 'Microsoft.VSTS.Common.BusinessValue',
  'Microsoft.VSTS.Scheduling.Effort', 'Microsoft.VSTS.Scheduling.StoryPoints', 'Microsoft.VSTS.Scheduling.Size',
  'Microsoft.VSTS.Scheduling.OriginalEstimate', 'Microsoft.VSTS.Scheduling.RemainingWork',
  'Microsoft.VSTS.Scheduling.CompletedWork', 'Microsoft.VSTS.Scheduling.StartDate', 'Microsoft.VSTS.Scheduling.TargetDate',
  'Microsoft.VSTS.Scheduling.FinishDate', 'Microsoft.VSTS.TCM.ReproSteps', 'Microsoft.VSTS.TCM.SystemInfo',
]);
const EDITABLE_TYPES = new Map([
  ['string', 'text'], ['plaintext', 'multiline'], ['html', 'multiline'], ['integer', 'integer'], ['double', 'number'],
  ['boolean', 'boolean'], ['datetime', 'date'], ['identity', 'identity'], ['treepath', 'text'],
  ['pickliststring', 'text'], ['picklistinteger', 'integer'], ['picklistdouble', 'number'],
]);

function editableField(referenceName, typeField, definition, raw, value) {
  if (!typeField || !definition || definition.readOnly || !/^[a-zA-Z0-9_.]+$/.test(referenceName) ||
      (!EDITABLE_STANDARD_FIELDS.has(referenceName) && /^(?:System[.]|Microsoft[.]VSTS[.]|WEF_)/.test(referenceName))) return null;
  const identity = definition.isIdentity || referenceName === 'System.AssignedTo';
  const kind = identity ? 'identity' : EDITABLE_TYPES.get(String(definition.type).toLowerCase());
  if (!kind) return null;
  const choices = identity ? [] : (typeField.allowedValues ?? [])
    .filter(value => typeof value === 'string' || typeof value === 'number').map(String);
  return {
    kind, value: identity && typeof raw?.uniqueName === 'string' ? raw.uniqueName : value,
    required: typeField.alwaysRequired === true || referenceName === 'System.Title', choices: [...new Set(choices)],
    html: definition.type === 'html',
    ...(referenceName === 'System.AssignedTo' && { assignees: assigneeOptions(typeField.allowedValues) }),
  };
}

function assigneeOptions(identities) {
  const options = new Map();
  for (const identity of Array.isArray(identities) ? identities : []) {
    const account = typeof identity?.uniqueName === 'string' ? identity.uniqueName.trim() : '';
    if (!account || account.length > 256) continue;
    const name = typeof identity.displayName === 'string' ? identity.displayName.trim() : '';
    options.set(account.toLowerCase(), { account, name: name || account });
  }
  return Array.from(options.values());
}

function patchValue(edit, value) {
  if (value === null) {
    if (edit.required) throw new RequestError(400, 'invalid_edit');
    return null;
  }
  if (typeof value !== 'string' || value.length > 100_000 || !value.trim() ||
      (edit.choices.length && !edit.choices.includes(value))) throw new RequestError(400, 'invalid_edit');
  switch (edit.kind) {
    case 'integer':
    case 'number': {
      const number = Number(value);
      if (!Number.isFinite(number) || (edit.kind === 'integer' && !Number.isInteger(number))) {
        throw new RequestError(400, 'invalid_edit');
      }
      return number;
    }
    case 'boolean':
      if (value !== 'true' && value !== 'false') throw new RequestError(400, 'invalid_edit');
      return value === 'true';
    case 'date':
      if (!/^\d{4}-\d{2}-\d{2}(?:T.+)?$/.test(value) || !Number.isFinite(Date.parse(value))) {
        throw new RequestError(400, 'invalid_edit');
      }
      return new Date(value).toISOString();
    default:
      return edit.html ? value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/\r\n|\r|\n/g, '<br>') : value;
  }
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
