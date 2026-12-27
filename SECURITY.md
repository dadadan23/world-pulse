# Security Policy

## Supported Versions

Only the latest release gets security fixes. Installed apps update to it by themselves.

## Reporting a Vulnerability

If you discover a security vulnerability, please **DO NOT** open a public issue.

If the repository's [Security tab](https://github.com/dadadan23/world-pulse/security) shows **Report a vulnerability**, use it. Otherwise open an issue that says only that you want to report a vulnerability privately, with no details, and the owner will arrange a private channel.

Include in the private report:
- Description of the vulnerability
- Steps to reproduce
- Potential impact
- Suggested fix (if any)

We will acknowledge receipt within 48 hours and provide a more detailed response within 7 days.

## Security Best Practices

This project follows these security practices:

1. **Dependency Management**
   - Automated weekly dependency updates via Dependabot
   - Security scanning with npm audit
   - High and critical vulnerabilities in production dependencies block CI

2. **Secrets Management**
   - API keys in environment variables only
   - No secrets committed to repository
   - `.env.local` gitignored

3. **Code Security**
   - TypeScript strict mode
   - CodeQL analysis on every pull request and weekly

4. **Supply Chain Security**
   - Lock files committed
   - Verified package sources
   - Minimal dependency footprint

## Security Features

- HTTPS for external API calls, except the fallback ISS source (Open Notify), which offers only HTTP
- Input validation on all external data
- Backoff on failing data sources, and a rate limit on weather lookups
- The Electron window has context isolation on and no Node access

## Known Exposure

The server has no sign-in. Anyone who can reach its port can read events and change the location used for
weather and headlines. Run it on a trusted network, not on the internet.

## Contact

For general security questions, open an issue. Never put vulnerability details in one.
