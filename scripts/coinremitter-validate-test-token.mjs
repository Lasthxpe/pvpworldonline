import {stableTunnelToken} from './coinremitter-webhook-tunnel.mjs';

// Local validation only: no provider calls, PostgreSQL, tunnel, files or secret output.
try {
  stableTunnelToken(process.env.COINREMITTER_TCN_TUNNEL_TOKEN,
    process.env.COINREMITTER_TCN_EXPECTED_TUNNEL_ID);
  console.log('TEST connector token format and tunnel identity verified locally.');
} catch {
  console.error('TEST connector token refused. Copy only the complete long encoded token after service install, not the Tunnel ID or the full command. Nothing was started.');
  process.exitCode = 1;
}
