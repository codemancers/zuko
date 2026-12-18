import { defineSandbox } from 'eve/sandbox';
import { DockerSandbox } from 'eve/sandbox/docker';

// Always a Docker container, never the automatic fallback to just-bash (which has no process
// isolation). Eve owns one container per session and resumes it across turns.
//
// idleTimeoutMs: 0 also stops a prewarmed session (one created without a first message, as Zuko's
// own chat-creation flow does) from starting its sandbox eagerly in the background: without it,
// prewarm and the real first message/attachment race to start the same container, and an attached
// file can lose that race ("no sandbox is available") if Docker is briefly slow.
export const environment = DockerSandbox.dockerfile({ idleTimeoutMs: 0 });

// No network: injected commands cannot send file contents out. Files enter the sandbox only
// through eve's attachment staging and leave only through Zuko's own file tools.
export default defineSandbox(() => environment.open({ networkPolicy: 'deny-all' }));
