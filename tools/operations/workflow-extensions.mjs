import { readFile, stat } from 'node:fs/promises';
import {
  authorizeHandler, inspectHandlerIntegrity, loadApprovedHandler,
} from '../../packages/tooling-registry/src/index.mjs';
import { EvidenceError } from './workflow-evidence.mjs';

export { inspectHandlerIntegrity };

export async function registerApprovedExtension(root, registry, file) {
  let approval;
  try {
    const info = await stat(file);
    if (!info.isFile() || info.size > 16384) throw Error('Invalid approval file');
    approval = JSON.parse(await readFile(file, 'utf8'));
  } catch {
    throw new EvidenceError('APPROVAL_UNREADABLE', 'Expected a local extension approval JSON file.');
  }
  try {
    const evidence = await inspectHandlerIntegrity(root, approval);
    if (!authorizeHandler(evidence, approval) || evidence.entry.manifest.mutatesProject
        || evidence.entry.manifest.modes.includes('apply')) {
      throw Error('Approval mismatch');
    }
    registry.register(evidence.entry.manifest, async request => {
      const loaded = await loadApprovedHandler(root, approval, approval);
      return loaded.status === 'loaded'
        ? loaded.handler(request)
        : { status: 'blocked', diagnostics: [{ code: loaded.code }] };
    });
    return new Map([[approval.id, {
      version: approval.operationVersion, handlerSha256: approval.sha256, manifestSha256: approval.manifestSha256,
    }]]);
  } catch {
    throw new EvidenceError('EXTENSION_NOT_AUTHORIZED', 'Exact approval is required for a read-only extension.');
  }
}
