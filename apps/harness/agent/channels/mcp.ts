import { mcpChannel } from 'eve/channels/mcp';
import { oauthResource } from 'eve/channels/auth';
import { zukoAuth } from '../lib/auth';
import { issuer, mcpResource } from '../lib/backend';
import { ADVERTISED_SCOPES } from '../lib/scopes';

export default mcpChannel({
  tools: true,
  // The ingress terminates TLS and forwards plain HTTP, which eve's default
  // refuses from anything but loopback. Trust its X-Forwarded-Proto instead.
  plainHttp: 'forwarded-https',
  // Publish the funnel skills so external clients can read the procedures behind the tools.
  skills: true,
  auth: oauthResource(zukoAuth(false), {
    issuer,
    resource: mcpResource,
    metadataPath: '/eve/v1/mcp/metadata',
    // Was hardcoded to ['records:read'] and never updated as toolScopes grew: clients that do
    // proper OAuth discovery (reading scopes_supported to decide what to request) silently
    // never learned the other six scopes existed. This doesn't grant anything by itself —
    // the user still approves whatever a client ends up requesting on the consent page.
    // offline_access is not a tool scope, but clients request only what is listed here: without
    // it they get no refresh token and must sign in again in a browser every five minutes.
    scopes: [...ADVERTISED_SCOPES, 'offline_access'],
  }),
});
