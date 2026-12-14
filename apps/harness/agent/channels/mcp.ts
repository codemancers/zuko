import { mcpChannel } from 'eve/channels/mcp';
import { oauthResource } from 'eve/channels/auth';
import { zukoAuth } from '../lib/auth';
import { issuer, mcpResource } from '../lib/backend';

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
    scopes: ['records:read'],
  }),
});
